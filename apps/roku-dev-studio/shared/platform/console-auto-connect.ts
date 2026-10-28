/**
 * "Auto Connect → Console/8085" — the per-device flag behind the Dev App card checkbox: open the
 * Console (telnet 8085) when the Dev App is installed or launched, unless it is connected already.
 * ON by default, so the persisted list is the OPT-OUT list: a device is in it only while the user has
 * unticked the box. Same identity-key rules as Enable Debugger (shared/platform/debugger-enabled.ts)
 * and the same consumer contract: resolve once, stamp on the live device (`device.consoleAutoConnect`,
 * renderer/modules/utils/device-debugger-flag.ts) and listen for its change event.
 */
import { isDeviceListed, withDeviceListed, type DeviceListRef } from './debugger-enabled.js';

/** App-settings key holding the opt-OUT list (device keys with the box unticked). */
export const CONSOLE_AUTO_CONNECT_OFF_DEVICES_KEY = 'console-auto-connect-off-devices';

export type ConsoleAutoConnectRef = DeviceListRef;

/** True unless the device opted out. `undefined` / garbage setting → on (the default). */
export function isConsoleAutoConnect(value: unknown, ref: ConsoleAutoConnectRef): boolean {
  return !isDeviceListed(value, ref);
}

/** The opt-out list with the device switched on/off. Returns a NEW array. */
export function withConsoleAutoConnect(value: unknown, ref: ConsoleAutoConnectRef, enabled: boolean): string[] {
  return withDeviceListed(value, ref, !enabled);
}
