/**
 * Sideload Relay fan-out engine.
 *
 * Given a saved package and the set of enabled targets, per device (all in
 * parallel, best-effort — one failure never blocks peers): open the telnet
 * console FIRST, then install, then (local targets) re-dial the console so the
 * new channel's output lands on it. The channel auto-launches on install, so the
 * relay never issues an explicit launch. Each step's outcome is streamed back
 * through the listener as a `RelayDeviceResult` so the renderer can render live
 * per-device status — and open every target's tab at run start (first result),
 * so a target whose install fails is still connected and visible.
 *
 * No "primary device" — each target that opted into "Enable Debugger"
 * (or whose build carries STOP breakpoints) additionally gets `remotedebug=1` so
 * its real debug protocol port (8081) opens, local or remote alike (see
 * `FanoutTarget.remoteDebug`). 8081 attaches AFTER install: the port only opens
 * on a debug launch.
 */

import type {
  RelayDeviceResult,
  RelayListener,
  RelayStepResult,
  RelayStepState
} from '../../shared/sideload-relay/types';
import type { SideloadChannelOpts } from 'roku-dev-studio-api/lib/plugin-install';

// `roku-dev-studio-api`'s root is a CJS `module.exports` (its .d.ts is `export {}`), so this one
// member stays hand-typed against the api's own exported opts type.
const rokuApi = require('roku-dev-studio-api') as {
  sideloadChannel: (opts: SideloadChannelOpts) => Promise<{ success: boolean; error?: string; message?: string }>;
  testConnection: (ip: string, opts?: { timeout?: number }) => Promise<{ success: boolean; error?: string }>;
};

/** ECP device-info probe cap for a local target before its first result. A LAN device answers in
 *  tens of ms; a powered-off one either fails instantly (EHOSTDOWN) or would otherwise sit through
 *  a TCP connect timeout — twice, with the retry. */
const LOCAL_PROBE_TIMEOUT_MS = 3000;
const { ensureDebugTelnetConnected, bounceDebugTelnet } = require('../ipc/telnet-handlers') as typeof import('../ipc/telnet-handlers');
const { ensureRceDebugTelnetConnected } = require('../ipc/rce-handlers') as typeof import('../ipc/rce-handlers');
const { resolveRceDeviceBySerial, resolveRceInstanceBySerial } = require('../rce-device-registry') as typeof import('../rce-device-registry');
const { rceSideload } = require('roku-dev-studio-rce') as typeof import('roku-dev-studio-rce');
// A debug-enabled install just (re)opened the target's debug protocol port (8081) — tell the
// Telnet debug sidebar to reattach, the same event every other sideload entry point
// (dev-app-handlers.ts / bs-fiddle-handlers.ts / rce-handlers.ts) already fires. Fan-out never did
// this, so a fleet target with an already-open device panel never picked up its fresh debug
// session automatically. Harmless no-op if no panel is open for that target.
import { notifyDebuggerReattach } from '../ipc/debugger-handlers';
// TypeScript (9999) analog of the reattach above for `inspect` targets — same call the single-device
// paths make after install (dev-app-handlers.ts / rce-handlers.ts). Local + RCE only: a remote
// location's relay attaches its own TS session.
import { attachTsDebuggerWhenUp } from '../ipc/ts-debugger-handlers';
import type { RceLiveInstance } from '../rce-device-registry';
const fs = require('fs');
const path = require('path');
const { mainLog, mainWarn } = require('../log');

/** A target with its credentials already resolved by the service. */
export interface FanoutTarget {
  id: string;
  ip: string;
  /** Device serial when known — the identity key for per-device settings ("Enable Debugger"). */
  serial?: string;
  name: string;
  password: string;
  /** True for a remote-location device — install/console route through its server. */
  remote?: boolean;
  /** Human location label (e.g. "Local" or a remote location name). */
  location?: string;
  /** Remote server base URL (remote targets only). */
  serverUrl?: string;
  /** Remote location id (remote targets only) — passed through to the renderer's result stream. */
  locationId?: string;
  /**
   * Per-device opt-in (persisted from the Dev App "Enable Debugger"
   * checkbox): fan out this target's install with `remotedebug=1` so its real
   * debug protocol port (8081) opens for the BrightScript debugger. Honored for
   * both local targets (`rokuApi.sideloadChannel`) and remote targets (the
   * remote server's own `DebugSessionController` attaches over its own network
   * access to the device — see `RemoteFanoutOps.sideload`'s 5th param).
   */
  remoteDebug?: boolean;
  /**
   * RSG 2.0 build AND the device's "TypeScript Debugger" flag is on: install with the OS 16 `inspect`
   * field (+ `/launch/dev?inspect=true`) so the launch holds the TypeScript program for the Hermes
   * inspector on 9999, then auto-attach (local/RCE here; a remote location's relay attaches itself).
   */
  inspect?: boolean;
}

/** Remote-server operations injected by the Electron layer for remote-target fan-out. */
export interface RemoteFanoutOps {
  sideload: (serverUrl: string, ip: string, filePath: string, password: string, remoteDebug?: boolean, opts?: { inspect?: boolean }) => Promise<{ success: boolean; error?: string }>;
  ensureConsole: (serverUrl: string, ip: string) => Promise<{ success: boolean; error?: string }>;
  /** Quick liveness probe of a relay server (a few seconds at most). Absent = assume reachable. */
  isReachable?: (serverUrl: string) => Promise<boolean>;
}

export interface FanoutOptions {
  runId: string;
  packagePath: string;
  targets: FanoutTarget[];
  autoConsole: boolean;
  /** Retry a failed install once before reporting failure (P5). */
  retryOnFailure: boolean;
  /** Remote-server ops for remote targets; absent = remote targets error out. */
  remoteOps?: RemoteFanoutOps;
}

// Step messages are developer output: their only sink is the emulated Roku 8085 console streamed to
// the IDE (service.ts `stepWord`, an English line like `install FAILED (<message>)`) — no renderer
// surface renders `RelayStepResult.message`. Deliberately plain English, not `S.*` (a localized
// fragment inside that English line was worse). 'skipped' messages are informational in the IPC
// payload only; `stepWord` prints just the state for them.
const CONSOLE_SKIPPED_INSTALL_FAILED = 'install failed';

function step(state: RelayStepState, message?: string, durationMs?: number): RelayStepResult {
  return { state, ...(message ? { message } : {}), ...(durationMs != null ? { durationMs } : {}) };
}

/** Run the fan-out. Resolves once every target's chain has settled. */
export async function runFanout(opts: FanoutOptions, listener: RelayListener): Promise<void> {
  const { runId, packagePath, targets, autoConsole, retryOnFailure } = opts;

  await Promise.all(
    targets.map(async (target) => {
      // RCE targets are identified by serial, not IP (design doc / [[device-identity-key-rule]]) —
      // `target.ip` already *is* the serial for an RCE device (see `normalizeRceDevice` in
      // renderer/app.ts; `resolveDeviceIp`/`resolveRemoteDeviceIp` above never touch it, since a
      // synthetic RCE identifier is never in either physical registry, so it always falls through
      // to the saved value unchanged). Checked first, cheaply and synchronously, so a genuine
      // physical/remote target's dispatch below is completely unaffected. Computed up front (not
      // inline below) so the initial `result` can carry the RCE identity fields the renderer's
      // auto-connect needs to route through `connectRceDevice` instead of the local-only
      // `connectDevice` — without it, a relay install to an already-open RCE tab opened a second,
      // duplicate one every time.
      const rceKnown = resolveRceDeviceBySerial(target.ip);
      const result: RelayDeviceResult = {
        runId,
        targetId: target.id,
        ip: target.ip,
        name: target.name,
        install: step('pending'),
        console: step('pending'),
        done: false,
        // Lets the renderer's auto-connect flow route through `connectRemoteDevice` for a
        // remote target instead of the local-only `connectDevice` (see RelayDeviceResult).
        ...(target.remote ? { remote: true, serverUrl: target.serverUrl, locationId: target.locationId } : {}),
        ...(rceKnown ? { rce: true, rceAccountName: rceKnown.accountName, rceDeviceId: rceKnown.deviceId } : {})
      };
      const emit = () => {
        try {
          listener.onDeviceResult({ ...result });
        } catch {
          /* listener best-effort */
        }
      };

      // A remote target whose relay server doesn't answer a quick health probe gets ONE result —
      // done + install error — instead of the usual pending→running stream. The renderer opens a
      // target's tab on its first result, and a location that's offline has no device to show (it
      // would sit there as "Device Offline"); the install itself would otherwise wait out a ~75 s
      // TCP connect timeout, then do it again for the retry.
      if (target.remote && target.serverUrl && opts.remoteOps?.isReachable) {
        const reachable = await opts.remoteOps.isReachable(target.serverUrl);
        if (!reachable) {
          const where = target.location || target.serverUrl;
          mainWarn(`[SideloadRelay] relay server ${where} is unreachable — skipping ${target.name}`);
          result.install = step('error', `Relay server ${where} is unreachable`);
          result.console = step('skipped', 'remote unreachable');
          result.done = true;
          emit();
          return;
        }
      }
      // And a local target: one ECP probe. Unreachable (powered off, left the network) → one final
      // result instead of a pending one that opens a "Device Offline" tab, then console + install
      // attempts that can only fail.
      if (!target.remote && !rceKnown) {
        const probe = await rokuApi.testConnection(target.ip, { timeout: LOCAL_PROBE_TIMEOUT_MS });
        if (!probe.success) {
          mainWarn(`[SideloadRelay] ${target.name} (${target.ip}) is unreachable — skipping (${probe.error || 'no response'})`);
          result.install = step('error', `Device is unreachable: ${probe.error || 'no response'}`);
          result.console = step('skipped', 'device unreachable');
          result.done = true;
          emit();
          return;
        }
      }
      // Same for an RCE target: its live instance (running + a current instanceApiUrl) is resolved
      // from the Core API up front — a stopped emulator, or an API we can't reach, is this target's
      // one and only result rather than a pending one the renderer would open a tab for.
      let rceLive: RceLiveInstance | null = null;
      if (rceKnown) {
        const rceInstance = await resolveRceInstanceBySerial(target.ip);
        if (!rceInstance.success) {
          mainWarn(`[SideloadRelay] RCE ${target.name} unavailable — skipping (${rceInstance.error})`);
          result.install = step('error', rceInstance.error);
          result.console = step('skipped', CONSOLE_SKIPPED_INSTALL_FAILED);
          result.done = true;
          emit();
          return;
        }
        rceLive = rceInstance.instance;
      }
      emit();
      if (target.inspect) mainLog(`[SideloadRelay ${target.ip}]`, 'inspect=1 — RSG 2.0 build + TypeScript Debugger on; the launch holds for the inspector on 9999');

      /** Console step — runs BEFORE install so the tab's Console (and the relay's device tap) is
       *  already listening when the channel compiles/launches, and so a failed install still
       *  leaves the target connected. */
      const connectConsole = async (open: () => Promise<{ success: boolean; error?: string }>): Promise<void> => {
        if (!autoConsole) {
          result.console = step('skipped', 'auto-console off');
          return;
        }
        result.console = step('running');
        emit();
        const consoleStart = Date.now();
        try {
          const cr = await open();
          result.console = step(cr.success ? 'ok' : 'error', cr.success ? undefined : cr.error || 'Console connect failed', Date.now() - consoleStart);
        } catch (e) {
          result.console = step('error', (e as Error)?.message || String(e), Date.now() - consoleStart);
        }
        emit();
      };

      if (rceKnown && rceLive) {
        const { accountName, instanceApiUrl, token } = rceLive;
        // RCE connects its console AFTER install (like remote targets): there is no rebind path for
        // the tunnel, so a pre-install socket could stay bound to the old channel instance.
        result.install = step('running');
        emit();
        const installStart = Date.now();
        let zipData: Buffer;
        try {
          zipData = fs.readFileSync(packagePath);
        } catch (e) {
          result.install = step('error', (e as Error)?.message || 'Could not read package', Date.now() - installStart);
          result.console = step('skipped', CONSOLE_SKIPPED_INSTALL_FAILED);
          result.done = true;
          emit();
          return;
        }
        // Honor the per-device "Enable Debugger" preference here too — same
        // `remotedebug=1` field the local/remote branches below pass, just via rceSideload's own
        // parameter instead of an extraFields array (see rceSideload's doc comment).
        const rceOpts = { instanceApiUrl, rceToken: token, devPassword: target.password, log: (m: string) => mainLog(`[SideloadRelay ${target.name}]`, m) };
        const rceInstall = () => rceSideload(rceOpts, zipData, path.basename(packagePath), target.remoteDebug, { inspect: target.inspect });
        let r = await rceInstall();
        if (!r.success && retryOnFailure) {
          mainWarn(`[SideloadRelay] RCE install failed on ${target.name} (${r.error}); retrying once`);
          r = await rceInstall();
        }
        result.install = step(r.success ? 'ok' : 'error', r.success ? undefined : r.error || 'Install failed', Date.now() - installStart);
        emit();
        if (!r.success) {
          result.console = step('skipped', CONSOLE_SKIPPED_INSTALL_FAILED);
          result.done = true;
          emit();
          return;
        }
        mainLog(`[SideloadRelay] installed on ${target.name} (RCE)`);
        await connectConsole(() => ensureRceDebugTelnetConnected(accountName, instanceApiUrl, target.ip));
        if (target.remoteDebug) {
          try {
            notifyDebuggerReattach(target.ip);
          } catch {
            /* best-effort */
          }
        }
        if (target.inspect) void attachTsDebuggerWhenUp(target.ip);
        result.done = true;
        emit();
        return;
      }

      // Pick local (direct-IP) or remote (via the location's RDS server) transport.
      // A remote target with no server/ops available can't be reached — error out
      // clearly instead of attempting a direct-IP install (which could hit a
      // different device sharing that IP on the local network).
      const isRemote = !!target.remote;
      if (isRemote && (!target.serverUrl || !opts.remoteOps)) {
        result.install = step('error', `Remote location for ${target.name} is unavailable`);
        result.console = step('skipped', 'remote unavailable');
        result.done = true;
        emit();
        return;
      }
      // Honor the per-device "Enable Debugger" preference so the fleet's debug-enabled devices open
      // port 8081, and the RSG 2.0 + "TypeScript Debugger" combo so the launch holds for 9999.
      const extraFields = [
        ...(target.remoteDebug ? [{ name: 'remotedebug', value: '1' }] : []),
        ...(target.inspect ? [{ name: 'inspect', value: '1' }] : [])
      ];
      const doInstall = () =>
        isRemote
          ? opts.remoteOps!.sideload(target.serverUrl!, target.ip, packagePath, target.password, target.remoteDebug, { inspect: target.inspect })
          : rokuApi.sideloadChannel({
              ip: target.ip,
              filePath: packagePath,
              password: target.password,
              log: (m: string) => mainLog(`[SideloadRelay ${target.ip}]`, m),
              ...(extraFields.length ? { extraFields } : {}),
              // An identical build relaunches instead of reinstalling — with the TypeScript flag on, hold it for 9999.
              ...(target.inspect ? { launchPath: '/launch/dev?inspect=true' } : {})
            });
      // Courtesy pre-open with NO lease holder: the renderer's relay auto-connect
      // (registerRelayAutoConnect → panel.connectTelnet in renderer/app.ts) claims the 'main-ui'
      // lease on `done`, so the user's Disconnect / tab close really closes 8085 afterwards. A
      // 'sideload-relay' holder here was never released, which kept the device's single-client
      // console port held by RDS (and the panel's Disconnect a no-op) until the app quit.
      const doConsole = () =>
        isRemote
          ? opts.remoteOps!.ensureConsole(target.serverUrl!, target.ip)
          : ensureDebugTelnetConnected(target.ip);
      const where = isRemote ? `${target.name} via ${target.location || 'remote'}` : `${target.name} (${target.ip})`;

      // --- Console first (LOCAL) --- the socket is listening when the channel compiles/launches and a
      // failed install still leaves the target connected; re-dialed after install (below). REMOTE
      // targets connect AFTER install instead: the lab server owns the device socket, shares it across
      // its clients and has no rebind, so a pre-install socket could stay bound to the old channel on
      // affected firmware. 8081 stays post-install for both: the debug port only opens on a debug launch.
      if (!isRemote) await connectConsole(doConsole);

      // --- Install ---
      result.install = step('running');
      emit();
      const installStart = Date.now();
      let installOk = false;
      let installErr = '';
      try {
        let r = await doInstall();
        if (!r.success && retryOnFailure) {
          mainWarn(`[SideloadRelay] install failed on ${where} (${r.error}); retrying once`);
          r = await doInstall();
        }
        installOk = !!r.success;
        installErr = r.error || (installOk ? '' : 'Install failed');
      } catch (e) {
        installErr = (e as Error)?.message || String(e);
      }
      result.install = step(installOk ? 'ok' : 'error', installOk ? undefined : installErr, Date.now() - installStart);
      emit();
      if (installOk) {
        mainLog(`[SideloadRelay] installed on ${where}`);
        if (isRemote) {
          await connectConsole(doConsole);
        } else {
          // On some firmware `plugin_install` unbinds whichever 8085 client was connected beforehand
          // (see the post-sideload bounce in bs-fiddle-handlers.ts). Re-dial whatever socket main
          // holds for this device — the fan-out's pre-open or the tab's own run-start connect (the
          // renderer connects even with auto-console off) — transparently, so the panel never flips.
          try {
            const b = await bounceDebugTelnet(target.ip, { onlyIfOpen: true });
            if (!b.success) result.console = step('error', b.error || 'Console reconnect failed');
          } catch (e) {
            result.console = step('error', (e as Error)?.message || String(e));
          }
        }
        if (target.remoteDebug) {
          try {
            notifyDebuggerReattach(target.ip, isRemote && target.serverUrl ? { isRemote: true, serverUrl: target.serverUrl } : undefined);
          } catch {
            /* best-effort */
          }
        }
        if (target.inspect && !isRemote) void attachTsDebuggerWhenUp(target.ip, target.serial);
      } else if (isRemote) {
        result.console = step('skipped', CONSOLE_SKIPPED_INSTALL_FAILED);
      }

      result.done = true;
      emit();
    })
  );
}
