/**
 * Electron wiring for the TypeScript (RSG 2.0) debugger. The session controller itself is the shared,
 * transport-agnostic {@link TsDebugSessionController} in `roku-dev-studio-api/lib/ts-debugger` (the same
 * code the RDS Relay server runs) — this file only constructs it with the app's seams (IPC event sink,
 * local/RCE transport, settings-backed source-map + heap-poll, Downloads dir) and registers the IPC
 * handlers. Mirrors `debugger-handlers.ts` for the BrightScript 8081 debugger. Also used by the MCP bridge
 * so agent tools act on the SAME session as the window.
 */
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { IPC } from '../../shared/ipc/channels';
import { mainError, mainLog } from '../log.js';
import { broadcastToPortTerminals } from '../port-terminal-broadcast';
import {
  TsDebugSessionController,
  TS_DEBUGGER_EVENTS,
  type TsDebuggerEventKind
} from 'roku-dev-studio-api/lib/ts-debugger/ts-debug-session-controller';
import { SourceMapDecoder } from 'roku-dev-studio-api/lib/ts-debugger/source-map-decode';
import type { HermesCreateConnection } from 'roku-dev-studio-api/lib/ts-debugger/hermes-cdp-client';
import { attachTsDebuggerWhenUp as sharedAttachTsDebuggerWhenUp } from 'roku-dev-studio-api/lib/ts-debugger/auto-attach';
import { hermesCreateConnection, probeTsApp } from './ts-app-handlers';
import { resolveRemoteDeviceSerial } from '../remote-device-registry';
import { RSG_APP_INFO_KEY, getRsgAppInfo, type RsgAppInfo } from '../../shared/platform/rsg-app-info';
import { S } from '../../shared/strings/index';
import { RSG_TS_DEBUGGER_KEY, rsgTsDebuggerEnabledFrom } from '../../shared/platform/rsg-settings';

export { TsDebugSessionController };
export type {
  TsDebuggerStatus,
  TsBreakpoint,
  TsExceptionBreakpoints,
  TsDebuggerState,
  TsDebuggerReason,
  TsConsoleLine,
  TsExceptionLine,
  DecodedCallFrame
} from 'roku-dev-studio-api/lib/ts-debugger/ts-debug-session-controller';

/** Maps the controller's transport-agnostic event kinds onto this app's concrete IPC channels. */
const EVENT_TO_IPC_CHANNEL: Record<TsDebuggerEventKind, string> = {
  [TS_DEBUGGER_EVENTS.State]: IPC.TsDebuggerState,
  [TS_DEBUGGER_EVENTS.Perf]: IPC.TsDebuggerPerf,
  [TS_DEBUGGER_EVENTS.Console]: IPC.TsDebuggerConsoleEvent,
  [TS_DEBUGGER_EVENTS.Exception]: IPC.TsDebuggerExceptionEvent,
  [TS_DEBUGGER_EVENTS.Heap]: IPC.TsDebuggerHeap,
  [TS_DEBUGGER_EVENTS.Wire]: IPC.TsDebuggerWire
};

/** Settings → RSG 2.0 → TypeScript Heap Poll (compile default in shared-constants). Also sent to a
 *  relay on attach / perf-start so a relay-hosted session polls at the desktop's cadence. */
export function tsHeapPollMs(): number {
  const { getPersistedTimingValue } = require('../settings') as { getPersistedTimingValue: (key: string) => number };
  const v = getPersistedTimingValue('TS_DEBUGGER_HEAP_POLL_MS');
  return v > 0 ? v : 2000;
}

/** Reads the persisted per-device RSG record (main/settings.ts) so the controller can resolve a device's map. */
function lookupRsgInfo(ref: { ip: string; serial?: string }): RsgAppInfo | undefined {
  try {
    const { loadSettings } = require('../settings') as { loadSettings: () => Record<string, unknown> };
    return getRsgAppInfo(loadSettings()[RSG_APP_INFO_KEY], ref);
  } catch {
    return undefined;
  }
}

let mainWindowRef: BrowserWindow | undefined;
let controllerSingleton: TsDebugSessionController | null = null;

function broadcast(channel: string, payload: unknown): void {
  if (mainWindowRef && !mainWindowRef.isDestroyed()) mainWindowRef.webContents.send(channel, payload);
  // Perf samples feed only the main window's Device Performance cards — no Ports tab subscribes.
  if (channel !== IPC.TsDebuggerPerf) broadcastToPortTerminals(channel, payload);
}

/**
 * The desktop's source-map decoder for a device, from the persisted RSG record (serial-keyed; a caller that
 * only knows the ip gets the serial from the discovery registry). Needs no session — used by the local
 * controller, the relay proxy (pre-resolving breakpoint positions the relay cannot) and the MCP bridge.
 */
export function resolveLocalDecoder(ip: string, serial?: string): SourceMapDecoder | null {
  // Local devices: the discovery registry knows the serial; relay devices: the remote-location registry does.
  const known = serial ?? deviceSerialFor(ip) ?? resolveRemoteDeviceSerial(ip);
  return SourceMapDecoder.forInfo(lookupRsgInfo({ ip, serial: known }));
}

/** Save-dialog for a `.heapsnapshot` (shared by the local and relay handlers). Null when the user cancels. */
export async function pickHeapSnapshotPath(event: IpcMainInvokeEvent, ip: string, dialogTitle?: string): Promise<string | null> {
  const { dialog, BrowserWindow } = require('electron') as typeof import('electron');
  const win = BrowserWindow.fromWebContents(event.sender);
  const opts = {
    title: dialogTitle || S.portTerminal.tsHeapSnapshot,
    defaultPath: getTsDebugSessionController().defaultHeapSnapshotPath(ip),
    filters: [{ name: S.portTerminal.tsHeapSnapshotFilter, extensions: ['heapsnapshot'] }, { name: S.common.allFiles, extensions: ['*'] }]
  };
  const r = await (win ? dialog.showSaveDialog(win, opts) : dialog.showSaveDialog(opts));
  return r.canceled || !r.filePath ? null : r.filePath;
}

/** The shared controller — also used by the MCP bridge and the Ports window's info call. Constructed with
 *  the app's seams: IPC event fan-out, local/RCE transport, settings-backed source-map + heap-poll, Downloads. */
export function getTsDebugSessionController(): TsDebugSessionController {
  if (!controllerSingleton) {
    controllerSingleton = new TsDebugSessionController({
      emit: (kind, payload) => broadcast(EVENT_TO_IPC_CHANNEL[kind], payload),
      createConnection: (ip) => hermesCreateConnection(ip),
      resolveSourceMap: (ref) => resolveLocalDecoder(ref.ip, ref.serial),
      heapPollMs: tsHeapPollMs,
      attachGate: (owner) => (owner === 'debugger' ? tsDebuggerOffRefusal() : undefined),
      downloadsDir: () => (require('electron') as typeof import('electron')).app.getPath('downloads'),
      log: (msg) => mainLog(msg)
    });
  }
  return controllerSingleton;
}

/**
 * Auto Connect → TS, main's half (the BrightScript analog is `notifyDebuggerReattach`): after RDS installs or
 * launches an RSG 2.0 app with the TypeScript flag on, wait for the Hermes inspector on 9999 to answer and
 * attach — no console connection or `[tse.cdp.cdp.wait]` line needed. The waiter itself is the shared
 * `lib/ts-debugger/auto-attach` (the relay runs the same one for its own devices); this wrapper supplies the
 * desktop's transport: `hermesCreateConnection` resolved once per wait, not per 500 ms probe — for an RCE device
 * it is a Core API lookup, and its rejection ends the wait.
 */
export function attachTsDebuggerWhenUp(ip: string, serial?: string, timeoutMs = 20_000): Promise<void> {
  if (tsDebuggerOffRefusal()) {
    mainLog(`[ts-debugger] auto-attach skipped for ${ip}: the TypeScript Debugger is off (Settings → RSG 2.0)`);
    return Promise.resolve();
  }
  let conn: Promise<HermesCreateConnection | undefined> | undefined;
  return sharedAttachTsDebuggerWhenUp(getTsDebugSessionController(), ip, {
    serial: serial ?? deviceSerialFor(ip),
    probe: (target) => (conn ??= hermesCreateConnection(target)).then((c) => probeTsApp(target, 800, c)),
    log: mainLog,
    timeoutMs
  });
}

function deviceSerialFor(ip: string): string | undefined {
  try {
    const { resolveDeviceSerial } = require('roku-dev-studio-api') as { resolveDeviceSerial: (ip: string) => string | undefined };
    return resolveDeviceSerial(ip);
  } catch {
    return undefined;
  }
}

/**
 * Should a `launch/dev` from RDS carry `inspect=true`? Yes when the device's TypeScript flag is on and its dev
 * app is a known RSG 2.0 package — the launch then holds the program for the debugger (like `remotedebug` holds
 * BrightScript on 8081) and `attachTsDebuggerWhenUp` takes it. `serial` defaults to the local discovery
 * registry's; a relay device is not in it, so that caller passes `resolveRemoteDeviceSerial(ip)`.
 */
export function devLaunchInspect(ip: string, serial = deviceSerialFor(ip)): { inspect: boolean; serial?: string } {
  try {
    const { loadSettings } = require('../settings') as { loadSettings: () => Record<string, unknown> };
    const { isTsDebuggerEnabled, TS_DEBUGGER_ENABLED_DEVICES_KEY } = require('../../shared/platform/ts-debugger-enabled') as typeof import('../../shared/platform/ts-debugger-enabled');
    const settings = loadSettings();
    const ref = { ip, serial };
    const on = rsgTsDebuggerEnabledFrom(settings[RSG_TS_DEBUGGER_KEY]) && isTsDebuggerEnabled(settings[TS_DEBUGGER_ENABLED_DEVICES_KEY], ref) && !!getRsgAppInfo(settings[RSG_APP_INFO_KEY], ref);
    return { inspect: on, serial };
  } catch {
    return { inspect: false };
  }
}

/**
 * The one rule for a dev-app launch's `inspect`, shared by the Dev App tab's launch IPCs (local / RCE / relay) and
 * the MCP `launch_app` op: an explicit choice wins — `inspect: true` on the call, or an `inspect` launch param the
 * caller set themselves (then they attach, not main) — otherwise a `dev` launch follows {@link devLaunchInspect}.
 * Non-dev app ids never carry it.
 */
export function launchInspectFor(appId: string, ip: string, serial?: string, explicit?: boolean, launchParams?: unknown): { inspect: boolean; serial?: string } {
  if (explicit === true) return { inspect: true, serial };
  const callerChose = !!launchParams && typeof launchParams === 'object' && 'inspect' in (launchParams as Record<string, unknown>);
  if (appId !== 'dev' || callerChose) return { inspect: false, serial };
  return devLaunchInspect(ip, serial);
}

/** Called by the Settings save path when timing overrides change (lazy-required there to avoid a cycle). */
export function refreshTsHeapPolling(): void {
  controllerSingleton?.refreshHeapPolling();
}

/** Settings → RSG 2.0 → "Enable TypeScript Debugger" off → the refusal every debugger-owner attach gets (the local
 *  controller's gate, the relay driver, auto-attach); undefined while on. Lazy settings read: that module loads this one. */
export function tsDebuggerOffRefusal(): string | undefined {
  try {
    const { loadSettings } = require('../settings') as { loadSettings: () => Record<string, unknown> };
    return rsgTsDebuggerEnabledFrom(loadSettings()[RSG_TS_DEBUGGER_KEY]) ? undefined : S.debugger.runtimeTsMasterOffHint;
  } catch {
    return undefined;
  }
}

/** The switch turned off: drop the debugger's leases everywhere; Device Performance's `perf` lease keeps its sessions. */
export function releaseTsDebuggerSessions(): void {
  if (controllerSingleton) void controllerSingleton.detachOwner('debugger');
}

export function teardownTsDebuggerSessions(): void {
  if (controllerSingleton) void controllerSingleton.detachAll();
}

type Result = { ok: true; data?: unknown } | { ok: false; error: string };
interface IpPayload { ip?: string }

function reqIp(payload: { ip?: string }): string {
  const ip = (payload?.ip || '').trim();
  if (!ip) throw new Error('A device IP is required.');
  return ip;
}

export function setupTsDebuggerHandlers(mainWindow: BrowserWindow | undefined): void {
  const { ipcMain } = require('electron') as typeof import('electron');
  mainWindowRef = mainWindow;
  const controller = getTsDebugSessionController();
  const guard = <P extends IpPayload>(label: string, fn: (payload: P, event: IpcMainInvokeEvent) => Promise<unknown> | unknown) =>
    async (event: IpcMainInvokeEvent, payload: P): Promise<Result> => {
      try {
        return { ok: true, data: await fn(payload, event) };
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        mainError(`[ts-debugger] ${label} failed:`, error);
        return { ok: false, error };
      }
    };
  ipcMain.handle(IPC.TsDebuggerAttach, guard('attach', (p: IpPayload & { serial?: string }) => controller.attach(reqIp(p), typeof p.serial === 'string' ? p.serial : undefined)));
  ipcMain.handle(IPC.TsDebuggerSetBreakpoint, guard('setBreakpoint', (p: IpPayload & { file?: string; line?: number; condition?: string }) => {
    const file = String(p.file ?? '').trim();
    const line = Number(p.line);
    if (!file || !(line > 0)) throw new Error('A file and a 1-based line are required.');
    return controller.setBreakpoint(reqIp(p), file, Math.floor(line), typeof p.condition === 'string' ? p.condition : undefined);
  }));
  ipcMain.handle(IPC.TsDebuggerVariables, guard('variables', (p: IpPayload & { objectId?: string }) => {
    const objectId = String(p.objectId ?? '');
    if (!objectId) throw new Error('An objectId is required.');
    return controller.variables(reqIp(p), objectId);
  }));
  ipcMain.handle(IPC.TsDebuggerSetExceptionBreakpoints, guard('setExceptionBreakpoints', (p: IpPayload & { caught?: boolean; uncaught?: boolean }) =>
    controller.setExceptionBreakpoints(reqIp(p), { caught: !!p.caught, uncaught: !!p.uncaught })));
  ipcMain.handle(IPC.TsDebuggerSetWatches, guard('setWatches', (p: IpPayload & { watches?: unknown }) =>
    controller.setWatches(reqIp(p), Array.isArray(p.watches) ? p.watches.filter((w): w is string => typeof w === 'string') : [])));
  ipcMain.handle(IPC.TsDebuggerRemoveBreakpoint, guard('removeBreakpoint', (p: IpPayload & { id?: string }) => controller.removeBreakpoint(reqIp(p), String(p.id ?? ''))));
  ipcMain.handle(IPC.TsDecodeFrames, guard('decodeFrames', (p: IpPayload & { serial?: string; frames?: unknown }) => {
    const frames = Array.isArray(p.frames)
      ? p.frames
          .filter((f): f is { url?: string; line: number; column: number } => !!f && typeof f === 'object' && typeof (f as { line?: unknown }).line === 'number')
          .map((f) => ({ url: f.url, line: f.line, column: typeof f.column === 'number' ? f.column : 1 }))
      : [];
    return controller.decodeForDevice(reqIp(p), typeof p.serial === 'string' ? p.serial : undefined, frames);
  }));
  ipcMain.handle(IPC.TsDebuggerDetach, guard('detach', (p: IpPayload) => controller.detach(reqIp(p))));
  ipcMain.handle(IPC.TsDebuggerStatus, guard('status', (p: IpPayload) => controller.status(reqIp(p))));
  ipcMain.handle(IPC.TsDebuggerEvaluate, guard('evaluate', (p: IpPayload & { expression?: string; frameIndex?: number }) =>
    controller.evaluate(reqIp(p), String(p.expression ?? ''), typeof p.frameIndex === 'number' ? p.frameIndex : undefined)));
  ipcMain.handle(IPC.TsDebuggerPause, guard('pause', (p: IpPayload) => controller.pause(reqIp(p))));
  ipcMain.handle(IPC.TsDebuggerResume, guard('resume', (p: IpPayload) => controller.resume(reqIp(p))));
  ipcMain.handle(IPC.TsDebuggerStepOver, guard('stepOver', (p: IpPayload) => controller.stepOver(reqIp(p))));
  ipcMain.handle(IPC.TsDebuggerStepIn, guard('stepIn', (p: IpPayload) => controller.stepIn(reqIp(p))));
  ipcMain.handle(IPC.TsDebuggerStepOut, guard('stepOut', (p: IpPayload) => controller.stepOut(reqIp(p))));
  ipcMain.handle(IPC.TsDebuggerConsole, guard('console', (p: IpPayload & { afterCursor?: number }) =>
    controller.console(reqIp(p), typeof p.afterCursor === 'number' ? p.afterCursor : 0)));
  ipcMain.handle(IPC.TsDebuggerHeapSnapshot, guard('heapSnapshot', async (p: IpPayload & { dialogTitle?: string }, event) => {
    // The sidebars' button: the user picks the file first — the snapshot itself can take a few seconds.
    const ip = reqIp(p);
    const filePath = await pickHeapSnapshotPath(event, ip, p.dialogTitle);
    if (!filePath) return { canceled: true };
    return controller.heapSnapshot(ip, filePath);
  }));
  ipcMain.handle(IPC.TsDebuggerPerfStart, guard('perfStart', (p: IpPayload & { serial?: string }) => controller.perfStart(reqIp(p), typeof p.serial === 'string' ? p.serial : undefined)));
  ipcMain.handle(IPC.TsDebuggerPerfStop, guard('perfStop', (p: IpPayload) => controller.perfStop(reqIp(p))));
  ipcMain.handle(IPC.TsDebuggerCollectGarbage, guard('collectGarbage', (p: IpPayload) => controller.collectGarbage(reqIp(p))));
}
