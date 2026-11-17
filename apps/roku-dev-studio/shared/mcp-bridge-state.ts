/**
 * MCP loopback bridge: device + App Connector shapes pushed from renderer → main.
 * Use `import type` from the renderer so legacy transpile emits no runtime import.
 */

/**
 * `local`: a physical Roku on this LAN, ECP'd directly by the main process.
 * `remote`: a physical Roku reachable through an RDS Relay server at another location.
 * `rce`: a Roku Cloud Emulator (cloud-hosted virtual device) — no real IP; `ip` above is a
 * serial/synthetic stand-in. Every main-direct device-control tool (keypress/launch_app/
 * ecp_query/ecp_post/input_text/deep_link/get_app_icon/test_connection/screenshot/sideload/
 * delete_sideload) works against an `rce` device — `main/mcp-bridge.ts`'s `runOpForRce` detects
 * it via this `source` field and dials the RCE Device API directly instead of a real `ip:8060`
 * (sideload goes through `main/ipc/rce-handlers.ts`'s `sideloadToRceInstance`, the Dev App
 * tab's own implementation).
 * `unknown`: the renderer didn't tag a source (shouldn't happen in practice).
 */
import type { RsgAppSnapshot } from './platform/rsg-app-info';

export type McpBridgeDeviceSource = 'local' | 'remote' | 'rce' | 'unknown';

/** One device row (connected tab, discovered, or known from list). */
export type McpBridgeDeviceSnapshot = {
  ip: string | null;
  serial: string | null;
  modelName?: string | null;
  modelNumber?: string | null;
  friendlyDeviceName?: string | null;
  softwareVersion?: string | null;
  /** Where the device is connected: local network, or a remote relay location id. */
  source?: McpBridgeDeviceSource;
  remoteLocationId?: string | null;
  /** Whether this is the device tab the user currently has focused. */
  isTabFocused?: boolean;
  /** Whether the device has an open tab in Dev Studio (vs just discovered) — a session existing,
   *  not a live reachability check. A device can have an open tab and still be unreachable
   *  (powered off, off-network); see `isReachable`. */
  isTabOpen?: boolean;
  /** Whether the device actually answered the last reachability check (ECP ping / connection-check
   *  poll). Only tracked for devices with an open tab (`isTabOpen`); devices merely discovered or
   *  remembered are always `false` here since there's no live session to probe. This is the flag
   *  to gate a live command on — `isTabOpen` alone does not mean the device will respond right now. */
  isReachable?: boolean;
  /** Whether the app on this device is RSG 2.0 (TypeScript / Hermes) rather than classic BrightScript —
   *  true from the live Hermes-inspector probe (local) or the persisted install manifest (`ts_path` /
   *  `rsg_version`, local + remote). Only meaningful for a connected device; `false`/absent on a
   *  discovered-not-connected device just means undetermined, not "BrightScript". It tells an agent which
   *  debugger to use — `ts_debugger_*` (port 9999) when true, `debugger_*` (8081) when false. */
  rsg2?: boolean;
  /** The installed RSG 2.0 package (manifest title / ts_path / rsg_version / source-map sha, whether a source map
   *  is on record) — served from main's persisted record for every open tab. `null` = no RSG 2.0 package on record
   *  (a BrightScript-only package, or nothing installed through RDS); absent = not a connected tab. */
  rsgApp?: RsgAppSnapshot | null;
  /** A Hermes inspector answered on 9999 at the last probe — a TypeScript app is running NOW (vs merely installed). */
  tsRunning?: boolean;
  /** Per-device Auto Connect flags: BrightScript "Enable Debugger" (sideloads open 8081 and main reattaches) and the
   *  TypeScript Debugger (installs / dev launches carry `inspect`, main auto-attaches on 9999). */
  debuggerEnabled?: boolean;
  tsDebuggerEnabled?: boolean;
  /** Present only when FALSE: a relay device whose relay build lacks the `/ts-debugger/*` routes (every
   *  `ts_debugger_*` call answers 503 there). Local and RCE connections, and current relays, always support a TS
   *  session, so the field is omitted for them. */
  tsDebuggerSupported?: boolean;
};

export type McpBridgeSelectedDeviceSnapshot = (McpBridgeDeviceSnapshot & { observedAt: string }) | null;

export type McpBridgeAppConnectorStatus =
  | 'connected'
  | 'available-not-connected'
  | 'not-applicable'
  | 'unknown';

export type McpBridgeAppConnectorState = {
  status: McpBridgeAppConnectorStatus;
  /**
   * Live App Connector Function list pushed from renderer. `description` is
   * optional — surfaced when the channel includes one in
   * `GetExternalControlFunctions`.
   */
  functions: Array<{
    name: string;
    params: Array<{ name: string; type?: string }>;
    description?: string;
  }>;
  fetchedAt?: string;
};
