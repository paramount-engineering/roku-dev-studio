/**
 * Per-device launch flags as properties of the live device: `device.debuggerEnabled` ("Enable
 * Debugger") and `device.consoleAutoConnect` ("Auto Connect → Console/8085").
 *
 * The persisted truth is a serial-keyed list in app settings per flag (shared/platform/
 * debugger-enabled.ts and console-auto-connect.ts own the ONE predicate + mutator each). This module
 * resolves them for a device tab, stamps the result onto the device object every panel module already
 * holds, and announces changes on the tab panel ({@link DEBUGGER_ENABLED_CHANGED_EVENT},
 * {@link CONSOLE_AUTO_CONNECT_CHANGED_EVENT}) — so the Dev App checkboxes, the debug sidebar and
 * anything else read the stamped property / listen for the event instead of each re-deriving the
 * lookup (which is how the debugger flag ended up matching by IP in one place, by serial in another,
 * and via a DOM element that didn't exist in a third).
 *
 * `bindPanelDevice` is called once by createDevicePanel; the device object is the same reference
 * the connection holds and that enrichment mutates in place, so a late-arriving serial is seen.
 */
import {
  DEBUGGER_ENABLED_DEVICES_KEY,
  isDebuggerEnabled,
  withDebuggerEnabled,
  type DeviceListRef
} from '@shared/platform/debugger-enabled.js';
import {
  CONSOLE_AUTO_CONNECT_OFF_DEVICES_KEY,
  isConsoleAutoConnect,
  withConsoleAutoConnect
} from '@shared/platform/console-auto-connect.js';
import {
  TS_DEBUGGER_ENABLED_DEVICES_KEY,
  isTsDebuggerEnabled,
  withTsDebuggerEnabled
} from '@shared/platform/ts-debugger-enabled.js';

export const DEBUGGER_ENABLED_CHANGED_EVENT = 'debugger-enabled-changed';
export const CONSOLE_AUTO_CONNECT_CHANGED_EVENT = 'console-auto-connect-changed';
export const TS_DEBUGGER_ENABLED_CHANGED_EVENT = 'ts-debugger-enabled-changed';

export interface DebuggerFlagDevice {
  ip: string;
  serialNumber?: string;
  /** Stamped by this module; read it, don't compute it. */
  debuggerEnabled?: boolean;
  /** Stamped by this module; read it, don't compute it. Defaults to on. */
  consoleAutoConnect?: boolean;
  /** Stamped by this module; read it, don't compute it. Auto Connect → TS (install RSG 2.0 packages with inspect=1). */
  tsDebuggerEnabled?: boolean;
}

type FlagName = 'debuggerEnabled' | 'consoleAutoConnect' | 'tsDebuggerEnabled';

interface FlagSpec {
  key: string;
  is: (value: unknown, ref: DeviceListRef) => boolean;
  with: (value: unknown, ref: DeviceListRef, enabled: boolean) => string[];
  event: string;
}

const FLAGS: Record<FlagName, FlagSpec> = {
  debuggerEnabled: {
    key: DEBUGGER_ENABLED_DEVICES_KEY,
    is: isDebuggerEnabled,
    with: withDebuggerEnabled,
    event: DEBUGGER_ENABLED_CHANGED_EVENT
  },
  consoleAutoConnect: {
    key: CONSOLE_AUTO_CONNECT_OFF_DEVICES_KEY,
    is: isConsoleAutoConnect,
    with: withConsoleAutoConnect,
    event: CONSOLE_AUTO_CONNECT_CHANGED_EVENT
  },
  tsDebuggerEnabled: {
    key: TS_DEBUGGER_ENABLED_DEVICES_KEY,
    is: isTsDebuggerEnabled,
    with: withTsDebuggerEnabled,
    event: TS_DEBUGGER_ENABLED_CHANGED_EVENT
  }
};
const FLAG_NAMES = Object.keys(FLAGS) as FlagName[];

interface Binding {
  device: DebuggerFlagDevice;
  /** Serial the flags were last resolved for — a change means the lookup key changed. */
  resolvedForSerial: string;
}

const bindings = new WeakMap<Element, Binding>();

/** Attach the tab's device object and resolve both flags once (async). Idempotent per panel. */
export function bindPanelDevice(panel: HTMLElement, device: DebuggerFlagDevice): void {
  if (bindings.has(panel)) return;
  bindings.set(panel, { device, resolvedForSerial: device.serialNumber || '' });
  FLAG_NAMES.forEach((name) => void refreshPanelFlag(panel, name));
  // A tab opened from a minimal fallback object (Sideload Relay auto-connect) learns its serial a
  // moment later via enrichment — the lookup key changes, so re-resolve then (and only then).
  panel.addEventListener('device-info-refreshed', () => {
    const b = bindings.get(panel);
    if (!b) return;
    const serial = b.device.serialNumber || '';
    if (serial === b.resolvedForSerial) return;
    b.resolvedForSerial = serial;
    FLAG_NAMES.forEach((name) => void refreshPanelFlag(panel, name));
  });
}

/** The device object bound to this tab panel (live — enrichment mutates it in place). */
export function getPanelDevice(panel: Element): DebuggerFlagDevice | undefined {
  return bindings.get(panel)?.device;
}

/** The stamped value (false until the first resolution lands). */
export function isPanelDebuggerEnabled(panel: HTMLElement): boolean {
  return !!bindings.get(panel)?.device.debuggerEnabled;
}

/** The stamped value (on until the first resolution lands — on is the default). */
export function isPanelConsoleAutoConnect(panel: HTMLElement): boolean {
  return bindings.get(panel)?.device.consoleAutoConnect ?? true;
}

/** The stamped value (false until the first resolution lands). */
export function isPanelTsDebuggerEnabled(panel: HTMLElement): boolean {
  return !!bindings.get(panel)?.device.tsDebuggerEnabled;
}

/** Re-read the persisted list, stamp, and announce a change. Resolves to the flag. */
export function refreshPanelDebuggerEnabled(panel: HTMLElement): Promise<boolean> {
  return refreshPanelFlag(panel, 'debuggerEnabled');
}

export function refreshPanelConsoleAutoConnect(panel: HTMLElement): Promise<boolean> {
  return refreshPanelFlag(panel, 'consoleAutoConnect');
}

/** Persist a toggle for the tab's device, then stamp + announce. */
export function setPanelDebuggerEnabled(panel: HTMLElement, enabled: boolean): Promise<void> {
  return setPanelFlag(panel, 'debuggerEnabled', enabled);
}

export function setPanelConsoleAutoConnect(panel: HTMLElement, enabled: boolean): Promise<void> {
  return setPanelFlag(panel, 'consoleAutoConnect', enabled);
}

export function setPanelTsDebuggerEnabled(panel: HTMLElement, enabled: boolean): Promise<void> {
  return setPanelFlag(panel, 'tsDebuggerEnabled', enabled);
}

async function refreshPanelFlag(panel: HTMLElement, name: FlagName): Promise<boolean> {
  const b = bindings.get(panel);
  if (!b) return false;
  const spec = FLAGS[name];
  const ref = { serial: b.device.serialNumber, ip: b.device.ip };
  // An unreadable setting resolves like an empty one: off for the debugger, on for the console.
  let enabled = spec.is(undefined, ref);
  try {
    const res = await window.roku.getSetting(spec.key);
    enabled = spec.is(res?.value, ref);
  } catch {
    /* default */
  }
  return apply(panel, b, name, enabled);
}

async function setPanelFlag(panel: HTMLElement, name: FlagName, enabled: boolean): Promise<void> {
  const b = bindings.get(panel);
  if (!b) return;
  const spec = FLAGS[name];
  const res = await window.roku.getSetting(spec.key);
  const ref = { serial: b.device.serialNumber, ip: b.device.ip };
  await window.roku.setSetting(spec.key, spec.with(res?.value, ref, enabled));
  apply(panel, b, name, enabled);
}

function apply(panel: HTMLElement, b: Binding, name: FlagName, enabled: boolean): boolean {
  if (b.device[name] !== enabled) {
    b.device[name] = enabled;
    panel.dispatchEvent(new CustomEvent(FLAGS[name].event, { detail: { enabled } }));
  }
  return enabled;
}
