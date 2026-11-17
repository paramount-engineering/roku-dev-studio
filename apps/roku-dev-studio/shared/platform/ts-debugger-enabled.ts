/**
 * "Auto Connect → TS" — the per-device flag behind the Dev App card's third toggle: install RSG 2.0
 * (TypeScript) packages with the installer's `inspect=1` field, so the app holds its program at launch
 * until a debugger connects to the Hermes inspector on port 9999 (the `[tse.cdp.cdp.wait]` cue), and —
 * once the TypeScript Debugger lands — attach to it automatically, the way `debuggerEnabled` does for 8081.
 *
 * Same persistence model as shared/platform/debugger-enabled.ts: a list of `deviceKey()`s under
 * {@link TS_DEBUGGER_ENABLED_DEVICES_KEY}; the ONE predicate + mutator are that module's identity-key
 * list rules, re-exported under this flag's names. Consumers read the stamped `device.tsDebuggerEnabled`
 * (renderer/modules/utils/device-debugger-flag.ts) rather than re-deriving it.
 */
import { isDeviceListed, withDeviceListed, type DeviceListRef } from './debugger-enabled';

/** App-settings key holding the list. */
export const TS_DEBUGGER_ENABLED_DEVICES_KEY = 'ts-debugger-enabled-devices';

export type TsDebuggerEnabledRef = DeviceListRef;
export const isTsDebuggerEnabled: (value: unknown, ref: TsDebuggerEnabledRef) => boolean = isDeviceListed;
export const withTsDebuggerEnabled: (value: unknown, ref: TsDebuggerEnabledRef, enabled: boolean) => string[] =
  withDeviceListed;
