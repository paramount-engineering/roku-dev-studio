/**
 * RSG 2.0 state as properties of the live device object: `device.rsgApp` (what the last installed
 * package's manifest said, plus the project it came from — persisted per device by main, see
 * shared/platform/rsg-app-info.ts) and `device.tsAppRunning` (a TypeScript app is in the foreground
 * right now — the Hermes inspector on port 9999 answered).
 *
 * Same shape as device-debugger-flag.ts: resolve once, stamp on the device the panel modules already
 * hold, announce changes on the tab panel ({@link RSG_APP_CHANGED_EVENT}). A package RDS did not install
 * is learned the first time it runs (the probe answers) and persisted by {@link markRsgAppDetected} so the
 * chip and the TS knob stay once it exits; {@link clearRsgAppInfo} drops the record when the dev slot
 * holds a different app or none. The running probe rides
 * the panel's shared active-app poller (`dev-app-active-polled` fires on change plus a 30 s
 * heartbeat), so it costs one small read-only request per change of foreground app. Local devices
 * probe 9999 directly, Cloud Emulator devices through the instance's ports bridge (main tunnels it),
 * relay devices through the relay's `/ts-debugger/probe` route.
 */
import { RSG_APP_INFO_KEY, getRsgAppInfo, withRsgAppInfo, type RsgAppInfo } from '@shared/platform/rsg-app-info.js';
import { onRsgProjectLinkingChanged } from './rsg-switches.js';

export const RSG_APP_CHANGED_EVENT = 'rsg-app-changed';

export interface RsgAppDevice {
  ip: string;
  serialNumber?: string;
  /** Stamped by this module; read it, don't compute it. `null` = known BrightScript-only package. */
  rsgApp?: RsgAppInfo | null;
  /** Stamped by this module; read it, don't compute it. */
  tsAppRunning?: boolean;
  /** Relay device: probe 9999 through the relay's /ts-debugger/probe instead of a direct dial. */
  serverUrl?: string | null;
}

interface Binding {
  device: RsgAppDevice;
  probe: boolean;
  resolvedForSerial: string;
  probing: boolean;
  /** Dev app name from the last active-app poll (null when the dev app is not in front) — what a detection is named after. */
  activeDevAppName: string | null;
}

const bindings = new WeakMap<Element, Binding>();
/** Bound panels, for main's "a project record changed" push (a link made in Settings, an install main recorded). */
const panels = new Set<HTMLElement>();
let pushSubscribed = false;
function subscribeProjectPush(): void {
  if (pushSubscribed) return;
  pushSubscribed = true;
  const refreshAll = (): void => {
    for (const p of panels) {
      if (!p.isConnected) panels.delete(p); // a closed tab
      else void refreshRsgAppInfo(p);
    }
  };
  const on = (window as unknown as { roku?: { onRsgProjectsChanged?: (cb: () => void) => () => void } }).roku?.onRsgProjectsChanged;
  on?.(refreshAll);
  // Settings → RSG 2.0 → "Link Project Folders": every panel re-announces so the project line and the Console TS
  // source-map row follow the switch. An announce, not a refresh — the record itself may be unchanged (main forgets
  // the stored links when the switch goes off, and that push already refreshed), and refresh dedupes on it.
  onRsgProjectLinkingChanged(() => {
    for (const p of panels) {
      const b = bindings.get(p);
      if (!p.isConnected || !b) panels.delete(p);
      else announce(p, b);
    }
  });
}

/** Attach the tab's device object, resolve the persisted info once, and start the live probe. Idempotent. */
export function bindRsgAppPanel(panel: HTMLElement, device: RsgAppDevice, opts: { probe: boolean }): void {
  if (bindings.has(panel)) return;
  const b: Binding = { device, probe: opts.probe, resolvedForSerial: device.serialNumber || '', probing: false, activeDevAppName: null };
  bindings.set(panel, b);
  panels.add(panel);
  subscribeProjectPush();
  void refreshRsgAppInfo(panel);
  // A tab opened from a minimal fallback object learns its serial a moment later — the lookup key changes.
  panel.addEventListener('device-info-refreshed', () => {
    const serial = b.device.serialNumber || '';
    if (serial === b.resolvedForSerial) return;
    b.resolvedForSerial = serial;
    void refreshRsgAppInfo(panel);
  });
  if (!opts.probe) return;
  panel.addEventListener('dev-app-active-polled', (e: Event) => {
    const detail = (e as CustomEvent<{ ok?: boolean; active?: boolean; name?: string | null }>).detail;
    if (!detail) return;
    if (detail.ok === false) {
      stampRunning(panel, b, false);
      return;
    }
    b.activeDevAppName = detail.active === true ? detail.name ?? null : null;
    void followRecord(panel, b, b.activeDevAppName);
    void probe(panel, b);
  });
}

/** The stamped persisted info (undefined until the first resolution lands or when nothing is known). */
export function getPanelRsgApp(panel: Element): RsgAppInfo | undefined {
  return bindings.get(panel)?.device.rsgApp ?? undefined;
}

/** The stamped live state (false until the first probe answers). */
export function isPanelTsAppRunning(panel: Element): boolean {
  return !!bindings.get(panel)?.device.tsAppRunning;
}

/** Re-read the persisted per-device info (after an install), stamp it, announce a change. */
export async function refreshRsgAppInfo(panel: HTMLElement): Promise<void> {
  const b = bindings.get(panel);
  if (!b) return;
  let info: RsgAppInfo | undefined;
  try {
    const res = await window.roku.getSetting(RSG_APP_INFO_KEY);
    info = getRsgAppInfo(res?.value, { serial: b.device.serialNumber, ip: b.device.ip });
  } catch {
    /* unreadable setting resolves like an empty one */
  }
  const next = info ?? null;
  if (JSON.stringify(b.device.rsgApp ?? null) === JSON.stringify(next)) return;
  b.device.rsgApp = next;
  announce(panel, b);
}

/**
 * Persist that this device's dev slot holds an RSG 2.0 app — for a package installed outside RDS, learned
 * when the Hermes inspector answered while `title` was the active dev app. No-op when something is known.
 */
export async function markRsgAppDetected(panel: HTMLElement, title: string): Promise<void> {
  const b = bindings.get(panel);
  if (!b || b.device.rsgApp) return;
  // The main-process install path records the package before this tab's stamp catches up (the Dev App card
  // re-renders and the 9999 probe answers first) — re-read before writing, or a bare detection record
  // (title + rsgVersion only) overwrites the full one and loses the source-map binding.
  await refreshRsgAppInfo(panel);
  if (b.device.rsgApp) return;
  // The poll's name is fresher than the Dev App card's: after an install outside RDS the card still shows the previous
  // package until its next apps fetch, and a record under that name is retired by the next poll and re-stamped here —
  // forever. The inspector only answers while the TypeScript app is in front, so the poll saw its name.
  await writeInfo(panel, b, { title: b.activeDevAppName || title, rsgVersion: '2.0', at: Date.now() });
}

/**
 * Forget the persisted record (the dev slot now holds a different app, or none). With `installedTitle` the
 * record is kept when it names that app — the dev slot still holds the recorded package. Re-reads the
 * persisted record first for the same reason as `markRsgAppDetected`. No-op when nothing is known.
 */
export async function clearRsgAppInfo(panel: HTMLElement, installedTitle?: string): Promise<void> {
  const b = bindings.get(panel);
  if (!b) return;
  await refreshRsgAppInfo(panel);
  const known = b.device.rsgApp;
  if (!known) return;
  if (installedTitle !== undefined && (!known.title || known.title === installedTitle)) return;
  await writeInfo(panel, b, null);
}

/**
 * Keep the stamp honest on the poll cadence. Main rewrites the record on installs this tab never sees (Sideload Relay,
 * MCP, Try Demo App, Fiddle, Relaunch), so re-read it; and when the dev slot is in front under a name the record does
 * not carry, the TypeScript package was replaced outside RDS (an IDE deploy, the device's installer page) — retire the
 * record right there instead of waiting for the Dev App card's next apps fetch. The JS charts and the TypeScript tab
 * follow the announce.
 */
async function followRecord(panel: HTMLElement, b: Binding, activeDevAppName: string | null): Promise<void> {
  await refreshRsgAppInfo(panel);
  const known = b.device.rsgApp;
  if (!known?.title || !activeDevAppName || known.title === activeDevAppName) return;
  await writeInfo(panel, b, null);
}

async function writeInfo(panel: HTMLElement, b: Binding, info: RsgAppInfo | null): Promise<void> {
  try {
    const res = await window.roku.getSetting(RSG_APP_INFO_KEY);
    const ref = { serial: b.device.serialNumber, ip: b.device.ip };
    await window.roku.setSetting(RSG_APP_INFO_KEY, withRsgAppInfo(res?.value, ref, info));
  } catch {
    /* best-effort persistence; the stamp below still drives this session */
  }
  b.device.rsgApp = info;
  announce(panel, b);
}

async function probe(panel: HTMLElement, b: Binding): Promise<void> {
  if (b.probing) return;
  b.probing = true;
  try {
    const sv = b.device.serverUrl;
    let running = false;
    if (sv) {
      const remoteProbe = (window as unknown as { roku?: { remoteTsDebuggerProbe?: (s: string, ip: string) => Promise<{ data?: { running?: boolean } }> } }).roku?.remoteTsDebuggerProbe;
      const r = remoteProbe ? await remoteProbe(sv, b.device.ip) : undefined;
      running = !!r?.data?.running;
    } else {
      const r = (await window.roku.tsAppProbe(b.device.ip)) as { running?: boolean } | undefined;
      running = !!r?.running;
    }
    stampRunning(panel, b, running);
  } catch {
    stampRunning(panel, b, false);
  } finally {
    b.probing = false;
  }
}

function stampRunning(panel: HTMLElement, b: Binding, running: boolean): void {
  if (!!b.device.tsAppRunning === running) return;
  b.device.tsAppRunning = running;
  announce(panel, b);
}

function announce(panel: HTMLElement, b: Binding): void {
  panel.dispatchEvent(
    new CustomEvent(RSG_APP_CHANGED_EVENT, {
      detail: { rsgApp: b.device.rsgApp ?? null, tsAppRunning: !!b.device.tsAppRunning }
    })
  );
}
