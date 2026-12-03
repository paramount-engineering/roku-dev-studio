/**
 * Loopback HTTP bridge that the bundled MCP server (`roku-dev-studio-mcp`)
 * uses to call into the running Dev Studio process for live tools.
 *
 * Lifecycle:
 *   - Started on app ready, regardless of whether any client is currently
 *     enabled — keeps the descriptor file in sync with the running process.
 *   - Listens on 127.0.0.1 only, on a random port.
 *   - Per-launch bearer token, written to `<userData>/mcp-bridge.json`.
 *   - Stopped (and descriptor removed) when the app is about to quit.
 *
 * State:
 *   - The renderer is the source of truth for selected-device and the App
 *     Connector function list. It pushes a snapshot here whenever those
 *     change (`McpBridgeReportState`). The bridge serves the latest snapshot.
 *   - `send_script_to_builder` is a fire-and-acknowledge round-trip: bridge →
 *     renderer (drop) → renderer → bridge (result). A correlation id pairs
 *     the request with the result.
 *
 * Security:
 *   - Bound to 127.0.0.1; not reachable from the network.
 *   - Per-launch bearer token, compared in constant time
 *     (`crypto.timingSafeEqual`) on every request.
 *   - DNS-rebinding mitigation: requests must carry a loopback `Host` header
 *     (`127.0.0.1:<port>` or `localhost:<port>`); when an `Origin` header is
 *     present it must also be loopback (or the opaque `null` origin). A
 *     malicious page on a domain that briefly resolves to 127.0.0.1 reaches
 *     the socket but carries the attacker's domain in `Host` / `Origin` and
 *     is rejected before the bearer check.
 *   - Every state-changing call is rate-limited, audit-logged and toasted in the
 *     app; Action Scripts only run when the user opted in (Settings → Action Scripts).
 *   - For password-bearing ops, an omitted `password` is filled from the same
 *     per-serial localStorage the device panel uses (Remember); only the active
 *     renderer receives the lookup — never written to disk by the bridge.
 */

import type { App, IpcMain, WebContents } from 'electron';
import { getLanHealth, recordLanResult } from './lan-health';
import * as http from 'http';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { IPC } from '../shared/ipc/channels';
import { parseDeviceRef, deviceMatches, findDevice } from 'roku-dev-studio-platform/device-ref';
import type {
  McpBridgeAppConnectorState,
  McpBridgeDeviceSnapshot,
  McpBridgeSelectedDeviceSnapshot
} from '../shared/mcp-bridge-state';
import { mainLog, mainWarn } from './log.js';
import { loadSettings, ACTION_SCRIPTS_AGENT_RUN_KEY, RSG_AGENT_RK_TOOLS_KEY } from './settings';
import { anyMcpClientEnabled } from './mcp-clients';
import { RSG_PROJECT_LINKING_KEY, rsgProjectLinkingEnabledFrom } from '../shared/platform/rsg-settings';
import { hashParamsForAudit, recordMcpAudit, setMcpAuditLogDir } from './mcp-audit-log';
import { rateBudgetForRequest, take as takeRateToken } from './mcp-rate-limit';
import {
  getNetworkInspectorService,
  filterEventSummaries,
  analyzeEventSummaries,
  type NetworkInspectorService,
  type NetworkInspectorStatus,
  type NetworkEventQuery,
  type ParsedNetworkEvent
} from './network-inspector/index';
import { sanitizeFindOptions } from 'roku-dev-studio-network-inspector/input-sanitize';
import { S } from '../shared/strings/index';
import { TOOL_REQUEST_CATEGORIES, TOOL_REQUEST_LIMITS, type AgentCallContext, type ListToolRequestsFilter, type ToolRequestCategory } from '../shared/tool-requests-types';
import { REASON as TOOL_REQUESTS_REASON } from './tool-requests/constants';
import { TOOL_NAME_RE, findSensitivePattern, isPlainObject, normalizeText } from './tool-requests/sanitize';
import type { ToolRequestsService } from './tool-requests/service';
import { attachDebuggerForDevice, getDebugSessionController } from './ipc/debugger-handlers';
import { attachTsDebuggerWhenUp, getTsDebugSessionController, launchInspectFor, resolveLocalDecoder, tsHeapPollMs } from './ipc/ts-debugger-handlers';
import { classifyMcpRoute } from './mcp-route-class';
import { relayBrsDebugDriver, relayTsDebugDriver, type BrsDebugDriver, type TsDebugDriver } from './relay-debug-client';
import { deleteFromRelayDevice, runRemoteSystemTelnetCommandOnce, sideloadToRelayDevice, streamRemoteTsHeapSnapshot } from './ipc/remote-handlers';
import { resolveRemoteDeviceSerial } from './remote-device-registry';
import { readRemoteLocations } from './remote-locations';
import { remoteHttpRequest } from './remote-http';
import type { TsDebugSessionController, TsDebuggerStatus, TsExceptionLine, DecodedCallFrame } from 'roku-dev-studio-api/lib/ts-debugger/ts-debug-session-controller';
import { SourceMapDecoder, parseHermesStackTrace, formatDecodedFrame } from 'roku-dev-studio-api/lib/ts-debugger/source-map-decode';
import { runSystemTelnetCommandOnce } from './ipc/telnet-handlers';
import { detectRsgProject, readPkgDirManifestInfo, readRsgAppInfo, recordRsgAppInfo } from './rsg-project-detect';
import { callRkTool, listRkTools, stopRkProxy, type RkBinding } from './rk-mcp-proxy';
import { isHermesBytecodeTsPath, toRsgAppSnapshot } from '../shared/platform/rsg-app-info';
import type { DebugSessionController } from 'roku-dev-studio-api/lib/debugger/debug-session-controller';
import { RceEcpClient, rceCaptureScreenshot } from 'roku-dev-studio-rce';
import { resolveRceInstanceBySerial } from './rce-device-registry';
import { deleteFromRceInstance, runRceSystemTelnetCommandOnce, sideloadToRceInstance } from './ipc/rce-handlers';
import { approveSideloadPath, deleteSideloadFromDevice, sideloadPackageFile } from './ipc/dev-app-handlers';
import { createPackageWithSavedKey } from './ipc/packager-handlers';

/** The op framework (canonical source of truth for device ops) plus the argument checks the bridge shares with it. */
const rokuApi = require('roku-dev-studio-api') as {
  computeInputTextRelayHttpTimeoutMs: (text: string) => number;
  telnetCommandForQueryEndpoint: (endpoint: unknown) => string | null;
  TELNET_COMMANDS: ReadonlyArray<{ command: string; label: string }>;
  findOp: (id: string) => RokuOp | undefined;
  runOpForHttp: (op: RokuOp, body: unknown) => Promise<{ status: number; body: Record<string, unknown> }>;
  resolveSideloadSource: (p: Record<string, unknown>) => { filePath: string; cleanup: () => void };
  requireDevPasswordParam: (value: unknown) => string;
  toRokuOpError: (e: unknown) => { toHttpStatus(): number; toWire(): Record<string, unknown> };
};

type RokuOp = {
  id: string;
  title: string;
  description: string;
  runIn: 'main' | 'renderer';
  destructive: boolean;
  readOnly?: boolean;
  inputSchema: Record<string, unknown>;
};


const BRIDGE_FILE_NAME = 'mcp-bridge.json';
const DROP_REQUEST_TIMEOUT_MS = 15000;

type DeviceSnapshot = McpBridgeDeviceSnapshot;
type SelectedDeviceSnapshot = McpBridgeSelectedDeviceSnapshot;
type AppConnectorState = McpBridgeAppConnectorState;

type BridgeState = {
  selectedDevice: SelectedDeviceSnapshot;
  /** All known devices (connected + discovered on LAN + remote-location devices the user has seen).
   *  Each entry's own `isTabOpen`/`isReachable` says whether it's connected — use `connectedDevices()`
   *  below rather than re-filtering inline. */
  knownDevices: DeviceSnapshot[];
  /** ISO time the renderer last pushed `knownDevices`. */
  knownDevicesObservedAt: string | null;
  appConnector: AppConnectorState;
};

type DropResult = { ok: boolean; error?: string };

/** One in-flight renderer round-trip, keyed by correlation id (see `rendererRoundTrip`). */
type Pending<T> = { resolve: (r: T) => void; timer: NodeJS.Timeout };

type FunctionsResult = {
  ok: boolean;
  status?: AppConnectorState['status'];
  functions?: AppConnectorState['functions'];
  error?: string;
};

type ConnectResult = {
  ok: boolean;
  device?: { ip: string | null; serial: string | null };
  error?: string;
};

type ToolResult = { ok: boolean; data?: unknown; error?: string };

type TargetRef = { targetSerial?: string; targetIp?: string };

/**
 * Resolve a caller-supplied `device` string to the known-devices entry so we
 * can forward consistent serial + ip fields to the renderer regardless of
 * which the agent passed. Returns the target even if the device isn't
 * connected, so "known but not connected" can be handled explicitly.
 */
function resolveTarget(deviceArg: string | undefined): TargetRef | null {
  // Parse + match via the shared device-ref helpers (single source of truth for
  // "what did the caller mean and which device is it?").
  const ref = parseDeviceRef(deviceArg);
  if (!ref) return null;
  // findDevice() matches serial before IP, so a match normalizes serial + ip together.
  // Every device — connected or not — appears exactly once in knownDevices (the renderer
  // never double-lists a connected device under "discovered" too), so one search suffices.
  const match = findDevice(state.knownDevices, ref);
  if (match) return { targetSerial: match.serial || undefined, targetIp: match.ip || undefined };
  // Nothing matched — still forward whatever the caller typed so the renderer
  // can produce a clear error.
  return { targetSerial: ref.serial, targetIp: ref.ip };
}

/**
 * Whether the resolved target already has an open tab in Dev Studio — a session existing, not a
 * live reachability check. Used only by `connect_device`'s own idempotency shortcut (open a tab
 * once, don't reopen); everything that's about to forward a live command should use
 * `isTargetReachable` instead.
 */
function isTargetTabOpen(target: TargetRef | null): boolean {
  if (!target) return connectedDevices().length > 0;
  const ref = { serial: target.targetSerial, ip: target.targetIp };
  return connectedDevices().some((d) => deviceMatches(d, ref));
}

/**
 * Whether the resolved target has an open tab AND answered its last reachability check. When
 * false, the bridge can short-circuit with a clear error instead of forwarding a command that
 * will fail late (timeout) against a powered-off/off-network device.
 */
function isTargetReachable(target: TargetRef | null): boolean {
  if (!target) return connectedDevices().some((d) => d.isReachable !== false);
  const ref = { serial: target.targetSerial, ip: target.targetIp };
  return connectedDevices().some((d) => deviceMatches(d, ref) && d.isReachable !== false);
}

function notReachableError(target: TargetRef): { error: string; suggestion: string } {
  const label = target.targetSerial || target.targetIp || '(unspecified)';
  const ref = { serial: target.targetSerial, ip: target.targetIp };
  const hasOpenTab = connectedDevices().some((d) => deviceMatches(d, ref));
  if (hasOpenTab) {
    return {
      error: `Device "${label}" has an open tab in Dev Studio but isn't responding right now (unreachable).`,
      suggestion:
        'Check it\'s powered on and on the network, then retry; `list_devices` reports its current `isReachable` state.'
    };
  }
  return {
    error: `Device "${label}" is not connected in Dev Studio.`,
    suggestion:
      'Call `connect_device({ device: "..." })` to open a tab, or `list_devices` to see what\'s available.'
  };
}

let server: http.Server | null = null;
let bridgePort = 0;
let bridgeToken = '';
let descriptorPath = '';
/** Primary heal path — near-instant, event-driven (see `startDescriptorWatch`). */
let descriptorWatcher: fs.FSWatcher | null = null;
/** Backstop for `fs.watch`'s known cross-platform flakiness (missed events, network filesystems,
 *  or the watch failing to set up at all) — same guarantee as the old 2s poll, ~30x less often. */
let descriptorFallbackInterval: NodeJS.Timeout | null = null;
let getRendererSender: (() => WebContents | null) = () => null;
// Kept so stopMcpBridge can remove the result-channel listeners registered in
// startMcpBridge. Without this, a restart-in-process stacks a second set of listeners
// on top of the old (MaxListenersExceededWarning + every result processed twice).
let bridgeIpcMain: IpcMain | null = null;
// The renderer→main result channels this bridge owns exclusively. Registered in
// startMcpBridge, removed in stopMcpBridge.
const BRIDGE_RESULT_CHANNELS: string[] = [
  IPC.McpBridgeReportState,
  IPC.McpBridgeDropScriptResult,
  IPC.McpBridgeFunctionsResult,
  IPC.McpBridgeToolResult,
  IPC.McpBridgeConnectResult,
  IPC.McpBridgeStoredPasswordResult,
];

const pendingDrops = new Map<string, Pending<DropResult>>();
const pendingFunctions = new Map<string, Pending<FunctionsResult>>();
/** Hard ceiling on a borrow-fetch — TrackerTask init can be slow. */
const FUNCTIONS_REQUEST_TIMEOUT_MS = 20000;
const pendingConnect = new Map<string, Pending<ConnectResult>>();
/** Connects that involve real device handshakes can take a moment. */
const CONNECT_REQUEST_TIMEOUT_MS = 30000;
const pendingTool = new Map<string, Pending<ToolResult>>();
/** Generic renderer tools inherit the same timeout as connect. */
const TOOL_REQUEST_TIMEOUT_MS = 30000;
const pendingStoredPassword = new Map<string, Pending<string | null>>();
const STORED_PASSWORD_REQUEST_TIMEOUT_MS = 3000;
let correlationCounter = 0;

/**
 * One renderer round-trip: send `payload` on `channel` tagged with a fresh correlation id, resolve with what the
 * matching result listener (`completeCorrelation`) delivers, or with `onTimeout` after `timeoutMs`; `onFail` shapes
 * the result when there is no window or the send throws. Every renderer-routed bridge feature (tool dispatch,
 * App Connector fetch, connect, Builder drop, stored password) is this one function with different payloads.
 */
function rendererRoundTrip<T>(
  pending: Map<string, Pending<T>>,
  prefix: string,
  channel: string,
  payload: Record<string, unknown>,
  timeoutMs: number,
  onTimeout: T,
  onFail: (message: string) => T
): Promise<T> {
  const sender = getRendererSender();
  if (!sender) return Promise.resolve(onFail('No active Roku Dev Studio window to handle the request.'));
  const correlationId = `${prefix}-${++correlationCounter}-${Date.now()}`;
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(correlationId);
      resolve(onTimeout);
    }, timeoutMs);
    pending.set(correlationId, { resolve, timer });
    try {
      sender.send(channel, { correlationId, ...payload });
    } catch (e) {
      clearTimeout(timer);
      pending.delete(correlationId);
      resolve(onFail(e instanceof Error ? e.message : String(e)));
    }
  });
}

function serialForConnectedIp(ip: string): string | null {
  const row = connectedDevices().find((d) => d.ip === ip);
  if (row?.serial) return row.serial;
  if (state.selectedDevice?.ip === ip && state.selectedDevice.serial) return state.selectedDevice.serial;
  return null;
}

function requestStoredDevPassword(serial: string): Promise<string | null> {
  return rendererRoundTrip(pendingStoredPassword, 'mcp-pw', IPC.McpBridgeStoredPasswordRequest, { serial }, STORED_PASSWORD_REQUEST_TIMEOUT_MS, null, () => null);
}

/** Anything the op framework's own checks throw → the op-error wire shape, same mapping as `runOpForHttp`. */
function opErrorResponse(e: unknown): { status: number; body: Record<string, unknown> } {
  const err = rokuApi.toRokuOpError(e);
  return { status: err.toHttpStatus(), body: err.toWire() };
}

/** The op's own Dev Password rule (`requireDevPasswordParam`: present after the Dev Studio fill, and valid) or its wire error. */
function devPasswordOr400(params: Record<string, unknown>): { password: string } | { status: number; body: Record<string, unknown> } {
  try {
    return { password: rokuApi.requireDevPasswordParam(params.password) };
  } catch (e) {
    return opErrorResponse(e);
  }
}

/** A sideload-chain style `{ success: false, error, authFailed? }` → the op-error wire shape. */
function opFailure(r: { error?: string; authFailed?: boolean }, fallback: string): { status: number; body: Record<string, unknown> } {
  return {
    status: r.authFailed ? 401 : 502,
    body: { error: r.error || fallback, code: r.authFailed ? 'dev_auth_failed' : 'device_error' }
  };
}

/**
 * The `sideload` op's payload (`filePath` XOR `contentBase64` + `filename`) resolved to one on-disk path for
 * `install` — the per-surface installs (Dev App tab / relay / RCE) all take a path. Inline bytes live in a temp
 * dir only for the upload and are removed in `finally` — RDS keeps no copy of a loaded app (CLAUDE.md). The agent
 * is the same trust boundary as the local op (any readable path on this machine), so the path goes through the
 * Dev App tab's gate as an approved one rather than a home-dir-only one.
 */
async function withSideloadFile(
  params: Record<string, unknown>,
  ident: { ip: string; serial?: string },
  install: (filePath: string) => Promise<unknown>
): Promise<{ status: number; body: Record<string, unknown> }> {
  let src: { filePath: string; cleanup: () => void };
  try {
    // The op's own argument checks — filePath XOR contentBase64, agent-sandbox-path detection, readability
    // preflight, filename sanitising — so an agent gets the same precise errors as `op.execute` would give.
    src = rokuApi.resolveSideloadSource(params);
  } catch (e) {
    return opErrorResponse(e);
  }
  try {
    approveSideloadPath(src.filePath);
    const result = ((await install(src.filePath)) ?? {}) as { success?: boolean; error?: string; authFailed?: boolean };
    if (result.success === false) return opFailure(result, 'Sideload failed.');
    // What the Dev App card knows after this install, so the agent does not have to re-read list_devices:
    // the RSG 2.0 record (null = BrightScript-only package) and the Hermes-bytecode launch warning.
    const rsg = readRsgAppInfo(ident.ip, ident.serial);
    return {
      status: 200,
      body: {
        ...result,
        rsgApp: rsg ? toRsgAppSnapshot(rsg) : null,
        ...(isHermesBytecodeTsPath(rsg?.tsPath) ? { warning: HBC_INSTALL_WARNING } : {})
      }
    };
  } finally {
    src.cleanup();
  }
}

const HBC_INSTALL_WARNING =
  'This package\'s ts_path is Hermes bytecode (index.hbc): a device without the rsg_typescript token installs it but refuses to launch it ("Compiled hbc not permitted"). Build with ts_path=index.js for such devices.';

/**
 * When the MCP agent omits `password`, use the value remembered in the
 * renderer for this device's serial (same storage as the device panel).
 */
async function fillPasswordFromDevStudioIfNeeded(opId: string, params: Record<string, unknown>): Promise<void> {
  if (opId !== 'screenshot' && opId !== 'sideload' && opId !== 'delete_sideload' && opId !== 'create_package') return;
  const pw = params.password;
  if (typeof pw === 'string' && pw.trim().length > 0) return;
  const ip = typeof params.ip === 'string' ? params.ip.trim() : '';
  if (!ip) return;
  const serial = serialForConnectedIp(ip);
  if (!serial) return;
  const stored = await requestStoredDevPassword(serial);
  if (stored && stored.trim()) params.password = stored.trim();
}

const state: BridgeState = {
  selectedDevice: null,
  knownDevices: [],
  knownDevicesObservedAt: null,
  appConnector: { status: 'unknown', functions: [] }
};

/** Agent Tool Requests service (main/tool-requests/service.ts); set by startMcpBridge. */
let toolRequestsService: ToolRequestsService | null = null;
/** The MCP server's live tool list, as last reported on a /tool-requests/* call. */
let lastKnownToolNames: string[] = [];

/** Known-context (sanitizer) input: friendly names of every device the renderer has reported. */
export function getBridgeKnownDeviceNames(): string[] {
  return state.knownDevices.map((d) => d.friendlyDeviceName).filter((n): n is string => typeof n === 'string' && n.length > 0);
}

/** Known-context input: serial numbers of every known device (agents see them in list_devices). */
export function getBridgeKnownDeviceSerials(): string[] {
  return state.knownDevices.map((d) => d.serial).filter((s): s is string => typeof s === 'string' && s.length >= 4);
}

/** Known-context input: connected + reachable devices that a direct ECP query can reach (not RCE). */
export function getBridgeReachableLocalIps(): string[] {
  return state.knownDevices.filter((d) => d.isTabOpen && d.isReachable && d.source !== 'rce' && typeof d.ip === 'string').map((d) => d.ip as string);
}

/** Live MCP tool names — empty until an agent has called a tool-requests route this session. */
export function getBridgeKnownToolNames(): string[] {
  return lastKnownToolNames;
}

/** Tool names the MCP server reports: only snake_case names are trusted (they are stored verbatim
 *  as `existing_tools_considered` and published in the issue body). */
const toolNameList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && TOOL_NAME_RE.test(s)) : []);

/** `agent_client.name` / `.version` are printed on the issue's **Agent:** line, so they go through
 *  the same normalization, length cap and pattern check as `reported_model`; a failing name drops the
 *  whole client (→ "unknown"), a failing version drops just the version. */
function cleanAgentField(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const text = normalizeText(v);
  if (!text || text.length > TOOL_REQUEST_LIMITS.reportedModel || findSensitivePattern(text)) return null;
  return text;
}

function toolRequestsCallContext(body: JsonObject): AgentCallContext {
  const c = isPlainObject(body.agent_client) ? body.agent_client : null;
  const name = c ? cleanAgentField(c.name) : null;
  const agent_client = name ? { name, version: cleanAgentField(c?.version) } : null;
  return { agent_client, session_id: typeof body.session_id === 'string' && body.session_id ? body.session_id : 'unknown' };
}

function toolRequestsListFilter(raw: unknown): ListToolRequestsFilter {
  const f = isPlainObject(raw) ? raw : {};
  const out: ListToolRequestsFilter = {};
  if (typeof f.category === 'string' && (TOOL_REQUEST_CATEGORIES as ReadonlyArray<string>).includes(f.category)) out.category = f.category as ToolRequestCategory;
  if (typeof f.include_archived === 'boolean') out.include_archived = f.include_archived;
  if (typeof f.query === 'string') out.query = f.query;
  return out;
}

/** Devices with an open tab in the running Dev Studio — a filtered view of `knownDevices`, not a
 *  separately maintained list (both are pushed from the same renderer snapshot, so nothing can
 *  drift between them). */
function connectedDevices(): DeviceSnapshot[] {
  return state.knownDevices.filter((d) => d.isTabOpen);
}

/** Serial of a device the renderer has reported (sidebar or tab), for main-side callers that only hold an ip —
 *  e.g. the RSG 2.0 record of a Cloud Emulator device, whose ip the local discovery registry never sees. */
export function knownDeviceSerial(ip: string): string | undefined {
  return state.knownDevices.find((d) => d.ip === ip && d.serial)?.serial ?? undefined;
}


function logInfo(message: string, ...rest: unknown[]): void {
  mainLog(`[mcp-bridge] ${message}`, ...rest);
}

function logWarn(message: string, ...rest: unknown[]): void {
  mainWarn(`[mcp-bridge] ${message}`, ...rest);
}

function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Cached payload for the descriptor so we can rewrite it without recomputing
 * — needed by `descriptorWatcher` below, which heals an externally-deleted
 * file as long as the bridge is still alive.
 */
let descriptorPayload: {
  port: number;
  token: string;
  pid: number;
  startedAt: string;
} | null = null;

function writeDescriptor(userData: string): void {
  const file = path.join(userData, BRIDGE_FILE_NAME);
  const payload = {
    port: bridgePort,
    token: bridgeToken,
    pid: process.pid,
    startedAt: new Date().toISOString()
  };
  try {
    fs.mkdirSync(userData, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(payload, null, 2), { encoding: 'utf-8', mode: 0o600 });
    descriptorPath = file;
    descriptorPayload = payload;
    logInfo(`bridge descriptor at ${file} (port ${bridgePort})`);
  } catch (e) {
    logWarn('failed to write bridge descriptor', e);
  }
}

async function rewriteDescriptorIfMissing(): Promise<void> {
  if (!descriptorPath || !descriptorPayload) return;
  // Async fs so a check never blocks the main thread for the app's lifetime.
  try {
    await fs.promises.access(descriptorPath);
    return; // descriptor present — nothing to do
  } catch {
    /* missing — fall through and rewrite */
  }
  try {
    await fs.promises.mkdir(path.dirname(descriptorPath), { recursive: true });
    await fs.promises.writeFile(descriptorPath, JSON.stringify(descriptorPayload, null, 2), {
      encoding: 'utf-8',
      mode: 0o600
    });
    logInfo(`bridge descriptor was missing — rewrote at ${descriptorPath} (port ${bridgePort})`);
  } catch (e) {
    logWarn('failed to rewrite bridge descriptor', e);
  }
}

const DESCRIPTOR_FALLBACK_INTERVAL_MS = 60_000;

/**
 * Defense-in-depth: an external delete or a partial-quit sequence (the `before-quit` →
 * `stopMcpBridge` → window-close-prevented path documented in
 * `.discussion-docs/mcp-flows-test-report.md`) can leave the bridge alive while the descriptor
 * file disappears. Heals it two ways: an `fs.watch` on the containing directory reacts to a
 * delete near-instantly, backstopped by an infrequent poll in case the watch misses an event
 * (known `fs.watch` flakiness on some filesystems) or never set up at all.
 */
function startDescriptorWatch(userDataDir: string): void {
  if (!descriptorWatcher) {
    try {
      descriptorWatcher = fs.watch(userDataDir, (_event, filename) => {
        if (filename && filename !== BRIDGE_FILE_NAME) return;
        void rewriteDescriptorIfMissing();
      });
      descriptorWatcher.on('error', (e) => {
        logWarn('descriptor watcher error — relying on the fallback poll only', e);
        try {
          descriptorWatcher?.close();
        } catch {
          /* ignore */
        }
        descriptorWatcher = null;
      });
    } catch (e) {
      logWarn('fs.watch unavailable for descriptor dir — relying on the fallback poll only', e);
    }
  }
  if (descriptorFallbackInterval == null) {
    descriptorFallbackInterval = setInterval(() => {
      if (!server) return;
      void rewriteDescriptorIfMissing();
    }, DESCRIPTOR_FALLBACK_INTERVAL_MS);
    // Don't keep the event loop alive just for this watcher; if the process is otherwise idle and
    // quitting, let it.
    if (typeof descriptorFallbackInterval.unref === 'function') {
      descriptorFallbackInterval.unref();
    }
  }
}

function stopDescriptorWatch(): void {
  if (descriptorWatcher) {
    try {
      descriptorWatcher.close();
    } catch {
      /* ignore */
    }
    descriptorWatcher = null;
  }
  if (descriptorFallbackInterval) {
    try {
      clearInterval(descriptorFallbackInterval);
    } catch {
      /* ignore */
    }
    descriptorFallbackInterval = null;
  }
}

function removeDescriptor(): void {
  if (!descriptorPath) return;
  try {
    fs.rmSync(descriptorPath, { force: true });
  } catch {
    /* ignore */
  }
  descriptorPayload = null;
}

/**
 * Constant-time string compare. Length-mismatched inputs are rejected up
 * front (the token length is fixed and well-known anyway — 64 hex chars
 * for a 32-byte secret — so leaking length here doesn't reveal anything).
 * For equal-length inputs we use `crypto.timingSafeEqual` so the byte-by-
 * byte compare doesn't short-circuit on the first mismatch.
 */
function safeStringEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf-8');
  const bBuf = Buffer.from(b, 'utf-8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

/**
 * Reject requests whose Host or Origin doesn't look like a legitimate
 * loopback caller. Defends against DNS rebinding: a page on a domain
 * that resolves (briefly) to 127.0.0.1 still reaches our socket, but
 * carries the attacker's hostname in the `Host` header (and, if it's a
 * cross-origin fetch from a browser, in `Origin` too).
 *
 * Allowed:
 *   - `Host: 127.0.0.1:<port>` or `Host: localhost:<port>`
 *   - `Origin` absent (our own bridge-client / curl / Postman) OR
 *     loopback (`http://127.0.0.1[:port]`, `http://localhost[:port]`,
 *     or the opaque `null` origin some local file:// pages emit).
 */
function isLoopbackRequest(req: http.IncomingMessage): boolean {
  const host = typeof req.headers.host === 'string' ? req.headers.host : '';
  if (!host) return false;
  const lastColon = host.lastIndexOf(':');
  const hostname = lastColon >= 0 ? host.slice(0, lastColon) : host;
  if (hostname !== '127.0.0.1' && hostname !== 'localhost') return false;

  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (origin === '') return true;
  if (origin === 'null') return true;
  return (
    origin === 'http://localhost' ||
    origin.startsWith('http://localhost:') ||
    origin === 'http://127.0.0.1' ||
    origin.startsWith('http://127.0.0.1:')
  );
}

function isAuthorized(req: http.IncomingMessage): boolean {
  if (bridgeToken.length === 0) return false;
  const auth = req.headers['authorization'];
  if (typeof auth !== 'string') return false;
  const space = auth.indexOf(' ');
  if (space < 0) return false;
  const scheme = auth.slice(0, space);
  const token = auth.slice(space + 1);
  if (scheme !== 'Bearer') return false;
  return safeStringEqual(token, bridgeToken);
}

function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    const max = 1024 * 1024; // 1 MB cap; scripts are small.
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > max) {
        req.destroy();
        reject(new Error('Request body too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf-8');
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

type JsonObject = Record<string, unknown>;
type JsonRead = JsonObject & { __err?: string };

/** POST body read that maps JSON parse errors to `{ __err }` instead of throwing. */
async function readJsonLoose(req: http.IncomingMessage): Promise<JsonRead> {
  try {
    const body = await readJsonBody(req);
    if (body && typeof body === 'object' && !Array.isArray(body)) return body as JsonRead;
    return {};
  } catch (e) {
    return { __err: e instanceof Error ? e.message : String(e) };
  }
}

function send400IfJsonErr(res: http.ServerResponse, body: JsonRead): body is JsonObject {
  if (typeof body.__err === 'string') {
    sendJson(res, 400, { error: body.__err });
    return false;
  }
  return true;
}

/**
 * From a POST body with optional `device`, require a connected tab and resolved IP.
 * Sends 409 and returns null when the target is missing, not connected, or has no IP.
 */
function resolveIpForConnectedDevice(
  res: http.ServerResponse,
  body: JsonObject,
  noIpMessage = 'No device selected. Pass `device` or open a device tab.'
): { target: TargetRef | null; ip: string } | null {
  const target = resolveTarget(typeof body.device === 'string' ? body.device : undefined);
  if (target && !isTargetReachable(target)) {
    sendJson(res, 409, notReachableError(target));
    return null;
  }
  const ip = resolveIp(target);
  if (!ip) {
    sendJson(res, 409, { error: noIpMessage });
    return null;
  }
  return { target, ip };
}

function completeCorrelation<T>(
  map: Map<string, { resolve: (r: T) => void; timer: NodeJS.Timeout }>,
  correlationId: unknown,
  value: T
): void {
  if (typeof correlationId !== 'string') return;
  const pending = map.get(correlationId);
  if (!pending) return;
  map.delete(correlationId);
  clearTimeout(pending.timer);
  pending.resolve(value);
}

function rejectAllPending<T>(
  map: Map<string, { resolve: (r: T) => void; timer: NodeJS.Timeout }>,
  value: T
): void {
  for (const pending of map.values()) {
    clearTimeout(pending.timer);
    pending.resolve(value);
  }
  map.clear();
}

function runFunctionsFetch(target: TargetRef | null): Promise<FunctionsResult> {
  return rendererRoundTrip(pendingFunctions, 'mcp-fn', IPC.McpBridgeFunctionsRequest, { ...(target || {}) }, FUNCTIONS_REQUEST_TIMEOUT_MS,
    { ok: false, error: 'Timed out waiting for App Connector fetch.' }, (error) => ({ ok: false, error }));
}

/**
 * Generic round-trip for renderer-owned tools: RALE writes (full surface),
 * App Connector connect/disconnect, telnet send. The renderer dispatches by
 * tool name and returns { ok, data?, error? }.
 */
function runRendererTool(
  tool: string,
  args: unknown,
  target: TargetRef | null,
  timeoutMs = TOOL_REQUEST_TIMEOUT_MS
): Promise<ToolResult> {
  return rendererRoundTrip(pendingTool, 'mcp-tool', IPC.McpBridgeToolRequest, { tool, args, ...(target || {}) }, timeoutMs,
    { ok: false, error: `Timed out running renderer tool "${tool}".` }, (error) => ({ ok: false, error }));
}

/**
 * Settings → Action Scripts → "Let AI Agents Run Action Scripts". Read from disk per call (a few
 * KB of JSON) so a Save in the Settings window applies to the very next tool call.
 */
function isAgentRunEnabled(): boolean {
  try {
    // Same precursor as the Settings row: the toggle keeps its saved value while no MCP client is
    // enabled, but nothing may run until one is (a manually configured host can still reach the bridge).
    const s = loadSettings();
    return s[ACTION_SCRIPTS_AGENT_RUN_KEY] === true && anyMcpClientEnabled(s);
  } catch {
    return false;
  }
}

/**
 * Broadcast an agent-initiated action to the renderer for toast surfacing.
 * Non-blocking; agent proceeds while the user sees it.
 */
/** Last `info` toast per read-only renderer tool + device, so an agent polling `get_telnet_log` every few seconds
 *  announces itself once a minute instead of on every call (the audit log still records each call). */
const recentReadOnlyToasts = new Map<string, number>();
const READ_ONLY_TOAST_INTERVAL_MS = 60_000;

function notifyAgentAction(payload: {
  level: 'info' | 'destructive';
  summary: string;
  /** Device the action targeted (ip, or an RCE serial) — the renderer heads the toast with that device's panel identity. */
  ip?: string | null;
  details?: Record<string, unknown>;
}): void {
  const sender = getRendererSender();
  if (!sender) return;
  try {
    sender.send(IPC.McpBridgeAgentAction, payload);
  } catch (e) {
    logWarn('agent-action broadcast failed', e);
  }
}

/**
 * Broadcast an agent-captured screenshot to the renderer so the matching
 * device tab's screenshot pane can display it. Sent regardless of whether
 * the agent asked the MCP response to include base64 (`returnImageBase64`).
 */
function notifyAgentScreenshot(payload: {
  ip: string;
  dataUrl: string;
  filename: string;
  bytes: number;
  mimeType: string;
}): void {
  const sender = getRendererSender();
  if (!sender) return;
  try {
    sender.send(IPC.McpBridgeAgentScreenshot, payload);
  } catch (e) {
    logWarn('agent-screenshot broadcast failed', e);
  }
}

/**
 * Resolve the IP of a device from a target (or fall back to the focused
 * device's IP). Used by main-direct ECP/sideload endpoints.
 */
function resolveIp(target: TargetRef | null): string | null {
  if (target) {
    const match = findDevice(connectedDevices(), { serial: target.targetSerial, ip: target.targetIp });
    return match?.ip || null;
  }
  return state.selectedDevice?.ip || null;
}

/**
 * Human-friendly device label for toasts ("Roku Ultra (192.168.1.164)").
 */
function deviceLabel(ip: string | null): string {
  if (!ip) return 'selected device';
  const match = state.knownDevices.find((d) => d.ip === ip);
  const name = match?.friendlyDeviceName || match?.modelName || 'device';
  return `${name} (${ip})`;
}

/**
 * `runOpForHttp` dials a real `ip:8060` — it cannot work for an RCE device, whose `ip` among
 * connected devices is a serial/synthetic stand-in with no real network address (see
 * `shared/mcp-bridge-state.ts`'s `rce` source doc). For those, run the equivalent RCE Device API
 * call directly in THIS (main) process instead: `resolveRceInstanceBySerial` is the same
 * account-token + live-instance-URL resolution `main/ipc/rce-handlers.ts`'s own IPC handlers use,
 * so this needs no renderer round-trip (unlike rale_command/app_function, which genuinely need
 * renderer-owned session state) and works even with no Dev Studio window open.
 *
 * Returns `null` when `params.ip` isn't a currently-connected RCE device, so the `/op/<id>`
 * handler falls through to the existing `rokuApi.runOpForHttp` local/LAN path unchanged.
 */
/**
 * `create_package` for any device kind: the Application Packager's flow with the user's saved signing password
 * (packager-handlers.ts picks the transport from `target`); a missing key / app / saved password is a 409 with an
 * actionable `code`, device failures keep the op-error shape.
 */
async function createPackageOp(params: Record<string, unknown>, target: { ip: string; serverUrl?: string | null }): Promise<{ status: number; body: Record<string, unknown> }> {
  const pw = devPasswordOr400(params);
  if ('status' in pw) return pw;
  const r = await createPackageWithSavedKey({ ...target, password: pw.password, fileName: typeof params.fileName === 'string' ? params.fileName : '' });
  if (r.success) return { status: 200, body: { ...r } };
  return r.code ? { status: 409, body: { error: r.error, code: r.code } } : opFailure(r, 'Create Package failed.');
}

/** `ecp_query` with a `telnet:` endpoint → the 8080 command to run, the 400 naming the presets, or null (a plain ECP query). */
function consoleQueryOp(params: Record<string, unknown>): { command: string } | { status: 400; body: Record<string, unknown> } | null {
  if (!(typeof params.endpoint === 'string' && params.endpoint.trim().startsWith('telnet:'))) return null;
  const command = rokuApi.telnetCommandForQueryEndpoint(params.endpoint);
  if (command) return { command };
  return {
    status: 400,
    body: { error: `Unknown console command "${params.endpoint}". Allowed: ${rokuApi.TELNET_COMMANDS.map((c) => `telnet:${c.command}`).join(', ')}.` }
  };
}
const consoleReply = (r: { success: boolean; data?: string; error?: string }): { status: number; body: Record<string, unknown> } =>
  r.success ? { status: 200, body: { ...r } } : { status: 502, body: { ...r } };

async function runOpForRce(
  opId: string,
  params: Record<string, unknown>
): Promise<{ status: number; body: Record<string, unknown> } | null> {
  const ip = typeof params.ip === 'string' ? params.ip : '';
  if (!ip || !connectedDevices().some((d) => d.ip === ip && d.source === 'rce')) return null;

  const resolved = await resolveRceInstanceBySerial(ip);
  if (!resolved.success) return { status: 409, body: { error: resolved.error } };
  const { instanceApiUrl, token } = resolved.instance;
  const client = new RceEcpClient(instanceApiUrl, token);
  const appId = typeof params.appId === 'string' ? params.appId : '';
  const endpoint = typeof params.endpoint === 'string' ? params.endpoint : '';

  try {
    switch (opId) {
      case 'keypress':
        return { status: 200, body: { ...(await client.keypress(typeof params.key === 'string' ? params.key : '')) } };
      case 'launch_app': {
        // Auto Connect → TS, same as the Dev App tab's RCE launch (rce-handlers.ts); `ip` is the serial stand-in.
        const ts = launchInspectFor(appId, ip, undefined, params.inspect === true, params.params);
        const launchParams: Record<string, string> = {
          ...(params.params && typeof params.params === 'object' ? (params.params as Record<string, string>) : {}),
          ...(ts.inspect ? { inspect: 'true' } : {})
        };
        const query = Object.keys(launchParams).length ? new URLSearchParams(launchParams).toString() : undefined;
        const r = await client.launch(appId, query);
        if (ts.inspect) void attachTsDebuggerWhenUp(ip);
        return { status: 200, body: { ...r } };
      }
      case 'ecp_query': {
        // `telnet:` presets run on the cloud device's 8080 console through the held pool (a Ports window's socket is reused).
        const q = consoleQueryOp(params);
        if (q) return 'command' in q ? consoleReply(await runRceSystemTelnetCommandOnce({ instanceApiUrl, token, ip }, q.command)) : q;
        return { status: 200, body: { ...(await client.query(endpoint)) } };
      }
      case 'ecp_post':
        return { status: 200, body: { ...(await client.post(endpoint)) } };
      case 'input_text':
        return { status: 200, body: { ...(await client.inputText(params.text)) } };
      case 'deep_link':
        return {
          status: 200,
          body: {
            ...(await client.deeplink(
              appId,
              typeof params.contentId === 'string' ? params.contentId : undefined,
              typeof params.mediaType === 'string' ? params.mediaType : undefined,
              params.params && typeof params.params === 'object' ? (params.params as Record<string, string>) : undefined
            ))
          }
        };
      case 'get_app_icon':
        return { status: 200, body: { ...(await client.getIcon(appId)) } };
      case 'test_connection':
        // A resolved, running instance already proves reachability — RCE has no ip:8060 to probe.
        return { status: 200, body: { success: true, deviceInfo: { instanceApiUrl, status: 'running' } } };
      case 'screenshot': {
        const password = typeof params.password === 'string' ? params.password : '';
        const waitAfterTriggerMs = typeof params.waitAfterTriggerMs === 'number' ? params.waitAfterTriggerMs : undefined;
        const shot = await rceCaptureScreenshot({
          instanceApiUrl,
          rceToken: token,
          devPassword: password,
          waitAfterTriggerMs
        });
        if (!shot.success || !shot.imageBuffer) {
          return { status: 200, body: { success: false, error: shot.error || 'Screenshot failed' } };
        }
        return {
          status: 200,
          body: {
            success: true,
            filename: 'dev.jpg',
            bytes: shot.imageBuffer.length,
            imageMimeType: 'image/jpeg',
            imageBase64: shot.imageBuffer.toString('base64')
          }
        };
      }
      case 'sideload':
      case 'delete_sideload': {
        // Same contract as the local op (operations.ts SIDELOAD / DELETE_SIDELOAD): password required
        // (fillPasswordFromDevStudioIfNeeded ran first), 2xx body is the chain's own result object,
        // failures carry the op-error `code`. The install itself is the Dev App tab's one implementation.
        const pw = devPasswordOr400(params);
        if ('status' in pw) return pw;
        const { password } = pw;
        if (opId === 'delete_sideload') {
          const result = await deleteFromRceInstance({ instanceApiUrl, token, ip, password });
          if (!result.success) return opFailure(result, 'Delete failed.');
          return { status: 200, body: { ...result } };
        }
        return withSideloadFile(params, { ip }, (filePath) =>
          sideloadToRceInstance({ instanceApiUrl, token, ip, filePath, password, remoteDebug: params.remoteDebug === true }));
      }
      case 'create_package':
        // `ip` is the serial; packager-handlers.ts resolves the instance and signs through its dev-web gateway.
        return createPackageOp(params, { ip });
      default:
        return { status: 501, body: { error: `"${opId}" is not supported for RCE devices via MCP.`, code: 'unsupported' } };
    }
  } catch (e) {
    return { status: 502, body: { error: e instanceof Error ? e.message : String(e) } };
  }
}

/**
 * Same per-device routing as {@link runOpForRce}, for a device connected through an RDS Relay location: the
 * desktop may not reach that LAN at all, so every op goes to the relay's `/device/:ip/*` routes — the same ones
 * the Dev App tab's `Remote*` IPC handlers use. The relay runs the same roku-dev-studio-api helpers as the local
 * op, so the bodies already match; only `/screenshot` (a data URL) is reshaped to the local op's output.
 *
 * Returns `null` when `params.ip` isn't a currently-connected relay device, so the caller falls through unchanged.
 */
async function runOpForRemote(
  opId: string,
  params: Record<string, unknown>
): Promise<{ status: number; body: Record<string, unknown> } | null> {
  const ip = typeof params.ip === 'string' ? params.ip : '';
  const dev = ip ? connectedDevices().find((d) => d.ip === ip && d.source === 'remote') : undefined;
  if (!dev) return null;
  const serverUrl = relayServerUrlFor(dev);
  if (!serverUrl) {
    return { status: 409, body: { error: `The RDS Relay location for ${ip} could not be resolved — reconnect the device in Roku Dev Studio and retry.` } };
  }
  const str = (k: string): string => (typeof params[k] === 'string' ? (params[k] as string) : '');
  const route = (suffix: string): string => `/device/${encodeURIComponent(ip)}${suffix}`;
  const appId = encodeURIComponent(str('appId'));
  const password = str('password');
  if (opId === 'screenshot' || opId === 'sideload' || opId === 'delete_sideload') {
    const pw = devPasswordOr400(params);
    if ('status' in pw) return pw;
  }
  /** Relay `{ success: false, error }` → 502; anything else is already the local op's body. */
  const wrap = (r: Record<string, unknown>): { status: number; body: Record<string, unknown> } =>
    r && r.success === false
      ? { status: 502, body: { error: typeof r.error === 'string' ? r.error : 'Relay request failed' } }
      : { status: 200, body: r };

  switch (opId) {
    case 'keypress':
      return wrap(await remoteHttpRequest(serverUrl, route(`/keypress/${encodeURIComponent(str('key'))}`), 'POST'));
    case 'launch_app': {
      // Auto Connect → TS for a relay device (same as IPC.RemoteLaunch): the relay adds `inspect=true` and attaches
      // its own session — 9999 is single-client and relay-hosted, so nothing is dialed from here.
      const { inspect } = launchInspectFor(str('appId'), ip, resolveRemoteDeviceSerial(ip), params.inspect === true, params.params);
      return wrap(await remoteHttpRequest(serverUrl, route(`/launch/${appId}`), 'POST', { params: params.params, ...(inspect ? { inspect: true } : {}) }));
    }
    case 'ecp_query': {
      // `telnet:` presets run on the relay device's 8080 console through the held pool (a Ports window's socket is reused).
      const q = consoleQueryOp(params);
      if (q) return 'command' in q ? consoleReply(await runRemoteSystemTelnetCommandOnce(serverUrl, ip, q.command)) : q;
      return wrap(await remoteHttpRequest(serverUrl, route(str('endpoint'))));
    }
    case 'ecp_post':
      return wrap(await remoteHttpRequest(serverUrl, route(`/post${str('endpoint')}`), 'POST'));
    case 'input_text': {
      const text = str('text');
      return wrap(await remoteHttpRequest(serverUrl, route('/input-text'), 'POST', { text }, rokuApi.computeInputTextRelayHttpTimeoutMs(text)));
    }
    case 'deep_link':
      return wrap(
        await remoteHttpRequest(serverUrl, route('/deeplink'), 'POST', {
          appId: str('appId'),
          contentId: params.contentId,
          mediaType: params.mediaType,
          params: params.params
        })
      );
    case 'test_connection':
      return wrap(await remoteHttpRequest(serverUrl, route('/info')));
    case 'get_app_icon':
      return wrap(await remoteHttpRequest(serverUrl, route(`/icon/${appId}`)));
    case 'screenshot': {
      const r = wrap(await remoteHttpRequest(serverUrl, route('/screenshot'), 'POST', { password, waitAfterTriggerMs: params.waitAfterTriggerMs }));
      if (r.status !== 200) return r;
      const m = /^data:([^;]+);base64,(.+)$/.exec(typeof r.body.url === 'string' ? r.body.url : '');
      if (!m) return { status: 502, body: { error: 'Relay returned no screenshot image' } };
      return {
        status: 200,
        body: { success: true, filename: 'dev.jpg', bytes: Buffer.from(m[2], 'base64').length, imageMimeType: m[1], imageBase64: m[2] }
      };
    }
    case 'create_package':
      // The Packager's flow through the relay's dev-web proxy (an older relay without it reports that, not a 501).
      return createPackageOp(params, { ip, serverUrl });
    case 'delete_sideload':
      // The Dev App tab's relay delete (clears the device's RSG 2.0 record too) — not a bare request.
      return wrap(await deleteFromRelayDevice({ serverUrl, ip, serial: resolveRemoteDeviceSerial(ip), password }));
    case 'sideload':
      // The Dev App tab's relay install (debug flags, RSG record, reattach) — not a bare upload.
      return withSideloadFile(params, { ip, serial: resolveRemoteDeviceSerial(ip) }, (filePath) =>
        sideloadToRelayDevice({ serverUrl, ip, serial: resolveRemoteDeviceSerial(ip), filePath, password, remoteDebug: params.remoteDebug === true }));
    default:
      return null;
  }
}

/**
 * The LAN path (neither {@link runOpForRce} nor {@link runOpForRemote} claimed the device). `sideload` is the Dev
 * App tab's own install (`sideloadPackageFile`: persisted "Enable Debugger" / STOP auto-detect → `remotedebug=1`,
 * RSG 2.0 `inspect=1`, the RSG record, the debug-zip memory, the debugger reattach and the TypeScript auto-attach)
 * rather than the raw api op, which installs with no debug flags. `launch_app` of `dev` gets the app's `inspect`
 * rule (roku-commands.ts). Everything else is the api op unchanged.
 */
async function runOpForLocal(
  opId: string,
  op: RokuOp,
  params: Record<string, unknown>
): Promise<{ status: number; body: Record<string, unknown> }> {
  const ip = typeof params.ip === 'string' ? params.ip : '';
  if (opId === 'sideload') {
    const pw = devPasswordOr400(params);
    if ('status' in pw) return pw;
    const { password } = pw;
    return withSideloadFile(params, { ip, serial: serialForConnectedIp(ip) ?? undefined }, (filePath) =>
      sideloadPackageFile({ ip, filePath, password, remoteDebug: params.remoteDebug === true, serial: serialForConnectedIp(ip) ?? undefined }));
  }
  if (opId === 'delete_sideload') {
    // The Dev App tab's Delete (clears the device's RSG 2.0 record too), not the bare op.
    const pw = devPasswordOr400(params);
    if ('status' in pw) return pw;
    const result = await deleteSideloadFromDevice({ ip, password: pw.password, serial: serialForConnectedIp(ip) ?? undefined });
    if (result.success === false) return opFailure(result, 'Delete failed.');
    return { status: 200, body: { ...result } };
  }
  if (opId === 'create_package') return createPackageOp(params, { ip });
  if (opId === 'ecp_query') {
    // The 8080 console is single-client: go through the held pool so a Ports window's socket is reused.
    const q = consoleQueryOp(params);
    if (q) return 'command' in q ? consoleReply(await runSystemTelnetCommandOnce(ip, q.command)) : q;
  }
  const ts = opId === 'launch_app'
    ? launchInspectFor(typeof params.appId === 'string' ? params.appId : '', ip, undefined, params.inspect === true, params.params)
    : { inspect: false, serial: undefined };
  if (ts.inspect) params.params = { ...(params.params as Record<string, string> | undefined), inspect: 'true' };
  const result = await rokuApi.runOpForHttp(op, params);
  if (ts.inspect && result.status >= 200 && result.status < 300) void attachTsDebuggerWhenUp(ip, ts.serial);
  return result;
}

function runConnectDevice(target: TargetRef): Promise<ConnectResult> {
  if (!target.targetSerial && !target.targetIp) {
    return Promise.resolve({ ok: false, error: 'connect_device requires a `device` (IP or serial).' });
  }
  return rendererRoundTrip(pendingConnect, 'mcp-connect', IPC.McpBridgeConnectRequest, { ...target }, CONNECT_REQUEST_TIMEOUT_MS,
    { ok: false, error: 'Timed out waiting for device connect.' }, (error) => ({ ok: false, error }));
}

function handleDropScript(payload: unknown): Promise<DropResult> {
  const body = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const script = body.script ?? null;
  if (script == null) return Promise.resolve({ ok: false, error: 'Missing `script` in request body.' });
  const target = resolveTarget(typeof body.device === 'string' ? body.device : undefined);
  return rendererRoundTrip(pendingDrops, 'mcp-drop', IPC.McpBridgeDropScript, { script, ...(target || {}) }, DROP_REQUEST_TIMEOUT_MS,
    { ok: false, error: 'Timed out waiting for renderer to ack the drop.' }, (error) => ({ ok: false, error }));
}

/**
 * Per-request audit accumulator. Each branch in `handleRequest` populates
 * the fields it knows (`op`, `device`, `destructive`, `params`) and sets
 * `enabled = true` to opt this request into the audit log. The
 * `res.on('finish')` hook below writes the final record once the response
 * has flushed (so we capture the real status + duration, not what we
 * intended).
 */
type AuditDraft = {
  enabled: boolean;
  op: string;
  device: string | null;
  destructive: boolean;
  params: unknown;
  /** When set, written verbatim into the audit `error` field. */
  errorOverride?: string;
};

/**
 * Seed audit defaults from the request method + path. Skips read-only
 * state queries (`/health`, `/selected-device`, `/devices`) — those are
 * served from in-memory snapshots and don't need an audit trail. Branches
 * that handle the request later refine `device` and `params` (and, for
 * `/tool`, the actual tool name).
 */
function seedAuditFromPath(audit: AuditDraft, method: string, pathname: string): void {
  const cls = classifyMcpRoute(method, pathname, (id) => rokuApi.findOp(id));
  if (!cls || !cls.audited) return;
  audit.enabled = true;
  audit.op = cls.op;
  audit.destructive = cls.destructive;
}

/**
 * Bridge-side accessor for the Network Inspector singleton. The service is constructed at app
 * startup by `setupNetworkInspectorHandlers` (which runs before `startMcpBridge`), so passing this
 * forwarding `safeSend` just returns the existing instance — it never clobbers the renderer wiring.
 */
function networkInspectorService(): NetworkInspectorService {
  return getNetworkInspectorService((channel, data) => {
    const wc = getRendererSender();
    if (!wc) return;
    try {
      wc.send(channel, data);
    } catch {
      /* renderer gone; drop */
    }
  });
}

/**
 * Resolve an agent-supplied `device` (IP or serial) to the IP the Network Inspector keys captured
 * traffic under (a Roku's hotspot lease IP == its ECP IP). Returns undefined when no device was
 * supplied (caller treats that as "all connected Rokus"). Falls back to a raw IP literal so capture
 * still works for a device that has traffic but no open Dev Studio tab.
 */
function resolveNetworkInspectorDeviceIp(deviceArg: unknown): string | undefined {
  if (typeof deviceArg !== 'string') return undefined;
  const s = deviceArg.trim();
  if (!s) return undefined;
  const ip = resolveIp(resolveTarget(s));
  if (ip) return ip;
  return s.includes('.') ? s : undefined;
}

/**
 * Where a Network Inspector read is served from — the ONE decision every `/network-inspector/*` route
 * shares. A connected RDS-Relay device's capture lives on its relay server (the app's Network tab reads
 * the relay's `/network/*` routes, never main's service), an RCE device has no Network Inspector
 * anywhere, and everything else is main's own service (`deviceIp` undefined = every local Roku). With
 * no `deviceArg` the focused tab decides, exactly like the Network tab the user is looking at. Sends
 * the 409 itself and returns null when the target can't be served.
 */
type NetworkInspectorTarget =
  | { kind: 'local'; deviceIp: string | undefined }
  | { kind: 'remote'; serverUrl: string; ip: string };
function networkInspectorTargetFor(res: http.ServerResponse, deviceArg: unknown): NetworkInspectorTarget | null {
  const named = typeof deviceArg === 'string' && deviceArg.trim() ? deviceArg.trim() : null;
  const deviceIp = resolveNetworkInspectorDeviceIp(deviceArg);
  if (named && !deviceIp) {
    // A serial (or anything that is not a bare IP) that matches no connected tab: say so, rather than silently
    // answering for the focused tab or for "every local Roku".
    const target = resolveTarget(named);
    sendJson(res, 409, target ? notReachableError(target) : { error: `Unknown device "${named}".` });
    return null;
  }
  const dev = deviceIp ? connectedDevices().find((d) => d.ip === deviceIp) : state.selectedDevice;
  if (dev?.source === 'rce') {
    sendJson(res, 409, {
      error: `${deviceLabel(dev.ip)} is a Roku Cloud Emulator — it has no Network Inspector (its traffic never crosses a hotspot or RDS Relay capture). Pass \`device\` for a physical Roku instead.`,
      code: 'network-inspector-unsupported'
    });
    return null;
  }
  if (dev?.source === 'remote' && dev.ip) {
    const serverUrl = relayServerUrlFor(dev);
    if (!serverUrl) {
      sendJson(res, 409, { error: `The RDS Relay location for ${dev.ip} could not be resolved — reconnect the device in Roku Dev Studio and retry.` });
      return null;
    }
    return { kind: 'remote', serverUrl, ip: dev.ip };
  }
  return { kind: 'local', deviceIp };
}

/** One of the relay's top-level `/network/*` routes — the same paths/bodies `main/ipc/remote-handlers.ts`
 *  forwards for the Network tab. The relay answers `{ success, ...fields }`; a failed hop throws (the
 *  bridge's top-level catch turns that into a 500 carrying the message). `any`: wire data serialized by
 *  the relay's own `NetworkInspectorService` — the same shapes the local service returns. */
async function relayNetwork(serverUrl: string, pathStr: string, method: 'GET' | 'POST' = 'GET', body: Record<string, unknown> | null = null): Promise<any> {
  const r = await remoteHttpRequest(serverUrl, pathStr, method, body);
  if (!r?.success) throw new Error(`RDS Relay ${serverUrl}: ${r?.error || 'request failed'}`);
  return r;
}

/** The relay's most-recent summary window for one device (the relay filters by device only; the shared
 *  `filterEventSummaries` / `analyzeEventSummaries` apply the rest of the query locally). */
async function relayDeviceEvents(t: { serverUrl: string; ip: string }): Promise<ParsedNetworkEvent[]> {
  const r = await relayNetwork(t.serverUrl, `/network/events?deviceIp=${encodeURIComponent(t.ip)}&limit=2000`);
  return Array.isArray(r.events) ? r.events : [];
}

/** Relay twin of `networkInspectorGate`: the relay's `/network/status` says whether ITS capture is on.
 *  Off → the same structured 409 (`network-inspector-disabled`) with the relay-side remediation. */
const RELAY_WHERE = 'the relay server';
function relayNiDisabled(serverUrl: string): { error: string; code: string; remediation: string[] } {
  return {
    error: `Network Inspector is disabled on the RDS Relay server at ${serverUrl}.`,
    code: 'network-inspector-disabled',
    remediation: [
      'In Roku Dev Studio open Settings → Network Inspector and pick that Remote Location in the location selector.',
      'Enable Network Inspector there (the relay server needs capture access — root on Linux).',
      'Make sure the Roku is on the relay machine\'s hotspot / shared connection so its traffic is captured.',
      'Return and retry. Call network_inspector_status to confirm capture is active before reading events.'
    ]
  };
}
async function relayNetworkInspectorGate(res: http.ServerResponse, t: { serverUrl: string }): Promise<NetworkInspectorStatus | null> {
  const status = (await relayNetwork(t.serverUrl, '/network/status')).status as NetworkInspectorStatus;
  if (!status?.enabled) {
    sendJson(res, 409, relayNiDisabled(t.serverUrl));
    return null;
  }
  return status;
}

/** A single value or an array of them, from JSON body input — used for the OR-within-a-field
 *  filters (`status`, `statusClass`, `contentType`) on network_inspector_list_events/analyze. */
function parseFilterValues<T>(value: unknown, coerce: (v: unknown) => T | undefined): T | T[] | undefined {
  if (Array.isArray(value)) {
    const list = value.map(coerce).filter((v): v is T => v !== undefined);
    return list.length > 0 ? list : undefined;
  }
  return coerce(value);
}
const toStatusCode = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : undefined;
const toNonEmptyString = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** Build the shared `NetworkEventQuery` filter fields from a request body — used by both
 *  `/network-inspector/events` and `/network-inspector/analyze` so the two stay in lockstep. */
function networkEventQueryFilters(body: Record<string, unknown>): Omit<NetworkEventQuery, 'deviceIp' | 'limit'> {
  return {
    host: typeof body.host === 'string' ? body.host : undefined,
    method: typeof body.method === 'string' ? body.method : undefined,
    type: typeof body.type === 'string' ? (body.type as NetworkEventQuery['type']) : undefined,
    status: parseFilterValues(body.status, toStatusCode),
    statusClass: parseFilterValues(body.statusClass, toNonEmptyString),
    contentType: parseFilterValues(body.contentType, toNonEmptyString),
    errorsOnly: body.errorsOnly === true,
    mitmOnly: body.mitmOnly === true
  };
}

/**
 * Gate every Network Inspector read on the feature being enabled. When disabled we return a
 * structured 409 with copy-pasteable remediation (per the permission-remediation UX rule) so the
 * agent can tell the user exactly how to turn it on rather than reporting an opaque empty result.
 */
function networkInspectorGate(res: http.ServerResponse): NetworkInspectorService | null {
  const svc = networkInspectorService();
  if (!svc.isEnabled()) {
    sendJson(res, 409, {
      error: 'Network Inspector is disabled in Roku Dev Studio.',
      code: 'network-inspector-disabled',
      remediation: [
        'In Roku Dev Studio open Settings → Network Inspector.',
        'Enable Network Inspector. Keep the HTTPS proxy (MITM) on so request/response bodies from sideloaded dev channels are decrypted; otherwise only HTTP plus DNS/TLS metadata is visible.',
        'Make sure the Roku is on this machine\'s hotspot / shared connection so its traffic is captured.',
        'Return and retry. Call network_inspector_status to confirm capture is active before reading events.'
      ]
    });
    return null;
  }
  return svc;
}

/** Status fields most relevant to an agent deciding whether reads will return anything useful. */
function networkInspectorReadiness(status: NetworkInspectorStatus, where = 'this machine'): {
  ready: boolean;
  notice?: string;
  remediation?: string[];
} {
  if (status.captureToolAvailable === false) {
    const prereq = (status.prerequisites || []).find((p) => !p.ok);
    return {
      ready: false,
      notice: prereq?.message || status.capturePermissionHint || 'Packet capture is not available.',
      remediation: prereq?.remediation
    };
  }
  if (!status.captureActive && !status.mitmActive) {
    return {
      ready: false,
      notice:
        `Network Inspector is enabled but not capturing yet — no active hotspot/shared connection was detected. Connect the Roku to ${where}'s hotspot or Internet Sharing.`,
      remediation: status.capturePermissionHint ? [status.capturePermissionHint] : undefined
    };
  }
  return { ready: true };
}

/** Cap large request/response bodies on a detail read so a single entry can't blow the agent's context. */
function sanitizeEventDetail(
  event: ParsedNetworkEvent | null,
  opts: { includeFullBody: boolean; maxBodyChars: number }
): { event: ParsedNetworkEvent | null; warnings: string[] } {
  if (!event) return { event, warnings: [] };
  const warnings: string[] = [];
  const clone: ParsedNetworkEvent = { ...event };
  const trimSide = (side: 'httpRequest' | 'httpResponse'): void => {
    const msg = event[side];
    if (!msg) return;
    const next = { ...msg };
    if (!opts.includeFullBody && typeof next.body === 'string' && next.body.length > opts.maxBodyChars) {
      next.body = next.body.slice(0, opts.maxBodyChars);
      next.bodyTruncated = true;
      warnings.push(
        `${side} body truncated to ${opts.maxBodyChars} chars. Pass includeFullBody=true (or a larger maxBodyChars) to read the rest.`
      );
    }
    clone[side] = next;
  };
  trimSide('httpRequest');
  trimSide('httpResponse');
  return { event: clone, warnings };
}

// ============================================================
// BrightScript socket debugger (control port 8081) — bespoke
// main-direct verbs over the SHARED DebugSessionController (the
// same one the Telnet debug sidebar drives). The op framework
// can't reach that main-process singleton, and the debugger is
// stateful/event-driven, so these are hand-written routes.
// ============================================================

/** Default / hard-max wait for `wait-for-stop`; kept under the client's 35s request timeout. */
const DEBUGGER_WAIT_DEFAULT_MS = 15000;
const DEBUGGER_WAIT_MAX_MS = 30000;

function debuggerDelay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Coerce an agent breakpoint list to the controller's spec shape (accepting
 *  `path`/`line`/`condition` aliases and defaulting a bare path to `pkg:/`). */
function normalizeBridgeBreakpoints(input: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(input)) return [];
  const out: Array<Record<string, unknown>> = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const b = raw as Record<string, unknown>;
    let filePath = typeof b.filePath === 'string' ? b.filePath : typeof b.path === 'string' ? b.path : '';
    const line = Number(b.lineNumber ?? b.line);
    if (!filePath || !Number.isFinite(line) || line <= 0) continue;
    if (!/^(pkg|lib):\//i.test(filePath)) filePath = 'pkg:/' + filePath.replace(/^\/+/, '');
    const cond = typeof b.conditionalExpression === 'string' ? b.conditionalExpression : typeof b.condition === 'string' ? b.condition : '';
    const hit = Number(b.hitCount);
    out.push({
      filePath,
      lineNumber: line,
      ...(cond.trim() ? { conditionalExpression: cond.trim() } : {}),
      ...(Number.isFinite(hit) && hit > 0 ? { hitCount: hit } : {})
    });
  }
  return out;
}

/** Relay server URL for a connected remote device — its `remoteLocationId` resolved against the persisted
 *  `remote-locations` setting (the renderer saves that list on every add, so a live tab's location is there). */
function relayServerUrlFor(device: DeviceSnapshot): string | null {
  return readRemoteLocations(loadSettings()).find((l) => l.id === device.remoteLocationId)?.serverUrl ?? null;
}

/** TypeScript (RSG 2.0) debugger verbs — one session per device, shared with the Ports window's 9999 tab. */
async function runTsDebuggerVerb(c: TsDebugDriver, verb: string, ip: string, body: JsonObject): Promise<{ data?: unknown; unknownVerb?: boolean }> {
  switch (verb) {
    case 'attach': {
      const st = await c.attach(ip, serialForConnectedIp(ip) ?? undefined);
      if (st.state === 'error') throw new Error(st.error || 'Attach failed.');
      notifyAgentAction({ level: 'info', summary: `AI agent attached the TypeScript debugger to ${deviceLabel(ip)}`, ip });
      return { data: st };
    }
    case 'heap-snapshot': {
      // Optional GC first (the Console's "Collect Garbage" button), so the snapshot shows what is really retained.
      const gc = body.collectGarbage === true ? await c.collectGarbage(ip) : undefined;
      const r = await c.heapSnapshot(ip);
      notifyAgentAction({ level: 'info', summary: `AI agent saved a Hermes heap snapshot from ${deviceLabel(ip)}`, ip });
      return { data: { ip, ...r, ...(gc ? { gc } : {}) } };
    }
    case 'detach':
      await c.detach(ip);
      notifyAgentAction({ level: 'info', summary: `AI agent detached the TypeScript debugger from ${deviceLabel(ip)}`, ip });
      return { data: { ip, detached: true } };
    case 'status':
      return { data: await c.status(ip) };
    case 'evaluate': {
      const expression = typeof body.expression === 'string' ? body.expression : '';
      if (!expression.trim()) throw new Error('`expression` is required.');
      const frameIndex = typeof body.frameIndex === 'number' ? body.frameIndex : undefined;
      return { data: { ip, ...(await c.evaluate(ip, expression, frameIndex)) } };
    }
    case 'console': {
      const after = typeof body.afterCursor === 'number' ? body.afterCursor : 0;
      return { data: { ip, ...(await c.console(ip, after)) } };
    }
    case 'errors':
      return { data: { ip, errors: await c.errors(ip) } };
    case 'pause': {
      await c.pause(ip);
      // Hermes acknowledges `Debugger.pause` before the program actually stops — the `paused` event lands on the
      // next JS activity — so give the stop up to `waitMs` (default 2 s) to arrive before answering with the status.
      const waitMs = Math.min(Math.max(0, typeof body.waitMs === 'number' ? body.waitMs : 2000), 10_000);
      const deadline = Date.now() + waitMs;
      let st = await c.status(ip);
      while (st.state !== 'paused' && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 100));
        st = await c.status(ip);
      }
      return { data: st };
    }
    case 'continue': {
      await c.resume(ip);
      // Same acknowledge-before-event lag as pause: the `resumed` event lands a beat later, so don't report a stale
      // `paused` (up to ~1 s).
      const deadline = Date.now() + 1000;
      let st = await c.status(ip);
      while (st.state === 'paused' && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 100));
        st = await c.status(ip);
      }
      return { data: st };
    }
    case 'step': {
      const kind = typeof body.kind === 'string' ? body.kind : 'over';
      const before = (await c.status(ip)).pauseSeq;
      if (kind === 'in') await c.stepIn(ip);
      else if (kind === 'out') await c.stepOut(ip);
      else await c.stepOver(ip);
      // Hermes acknowledges the step before the program re-pauses; answering right away hands back the frames the step
      // started from. Wait (≤ 1.5 s) for the next `paused` — a step out of a long native wait may take longer, then the
      // caller sees `attached` and follows with wait-for-stop.
      const deadline = Date.now() + 1500;
      let st = await c.status(ip);
      while (!(st.state === 'paused' && st.pauseSeq !== before) && st.state !== 'disconnected' && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 50));
        st = await c.status(ip);
      }
      return { data: st };
    }
    // --- parity with the BrightScript verbs (the Console's TS sidebar has had these all along) ---
    case 'wait-for-stop': {
      const timeoutMs = Math.min(Math.max(0, typeof body.timeoutMs === 'number' ? body.timeoutMs : 15_000), 30_000);
      const deadline = Date.now() + timeoutMs;
      let st = await c.status(ip);
      while (st.state !== 'paused' && st.state !== 'disconnected' && st.state !== 'error' && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 150));
        st = await c.status(ip);
      }
      const stopped = st.state === 'paused';
      // Lean on purpose: the frames only when it stopped; `ts_debugger_status` has the rest.
      return { data: { ip, stopped, state: st.state, ...(stopped ? { pausedReason: st.pausedReason, callFrames: st.callFrames ?? [] } : {}) } };
    }
    case 'callstack': {
      const st = await c.status(ip);
      return { data: { ip, state: st.state, ...(st.pausedReason ? { pausedReason: st.pausedReason } : {}), callFrames: st.callFrames ?? [] } };
    }
    case 'variables': {
      const objectId = typeof body.objectId === 'string' ? body.objectId.trim() : '';
      if (!objectId) throw new Error('`objectId` is required — a `scopeChain[].objectId` or `thisObjectId` from a paused call frame (ts_debugger_get_callstack), or an object returned by ts_debugger_evaluate.');
      return { data: { ip, objectId, properties: await c.variables(ip, objectId) } };
    }
    case 'set-breakpoints': {
      const list = Array.isArray(body.breakpoints) ? body.breakpoints : [];
      if (!list.length) throw new Error('`breakpoints` must be a non-empty array of { file, line, condition? }.');
      const breakpoints = [];
      for (const raw of list) {
        const b = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
        const file = typeof b.file === 'string' ? b.file.trim() : '';
        const line = Number(b.line);
        if (!file || !(line > 0)) throw new Error('Each breakpoint needs a `file` (project path such as src/app.tsx) and a 1-based `line`.');
        breakpoints.push(await c.setBreakpoint(ip, file, Math.floor(line), typeof b.condition === 'string' && b.condition.trim() ? b.condition : undefined));
      }
      return { data: { ip, breakpoints } };
    }
    case 'remove-breakpoints': {
      const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [];
      if (!ids.length) throw new Error('`ids` must be a non-empty array of breakpoint ids (from ts_debugger_set_breakpoints / ts_debugger_list_breakpoints).');
      for (const id of ids) await c.removeBreakpoint(ip, id);
      return { data: { ip, removed: ids.length } };
    }
    case 'list-breakpoints': {
      const st = await c.status(ip);
      return { data: { ip, breakpoints: st.breakpoints ?? [], exceptions: st.exceptions } };
    }
    case 'set-exception-breakpoints': {
      const exceptions = await c.setExceptionBreakpoints(ip, { caught: body.caught === true, uncaught: body.uncaught === true });
      return { data: { ip, exceptions } };
    }
    default:
      return { unknownVerb: true };
  }
}

/** Main's own controller; `attach` goes through the RCE-aware helper the Console's IPC attach uses (an RCE device's
 *  "ip" is its serial and must be tunnelled through the instance's ports-bridge, never dialed). */
function localBrsDebugDriver(): BrsDebugDriver {
  const c = getDebugSessionController();
  return {
    attach: attachDebuggerForDevice,
    detach: (ip) => c.detach(ip),
    status: (ip) => c.status(ip),
    getStop: (ip) => c.getStop(ip),
    getBreakpoints: (ip) => c.getBreakpoints(ip),
    continue: (ip) => c.continue(ip),
    pause: (ip) => c.pause(ip),
    stepOver: (ip, threadIndex) => c.stepOver(ip, threadIndex),
    stepIn: (ip, threadIndex) => c.stepIn(ip, threadIndex),
    stepOut: (ip, threadIndex) => c.stepOut(ip, threadIndex),
    stackTrace: (ip, threadIndex) => c.stackTrace(ip, threadIndex),
    variables: (ip, opts) => c.variables(ip, opts),
    execute: (ip, sourceCode, opts) => c.execute(ip, sourceCode, opts),
    addBreakpoints: (ip, breakpoints) => c.addBreakpoints(ip, breakpoints),
    removeBreakpointsByLocation: (ip, locations) => c.removeBreakpointsByLocation(ip, locations),
    setExceptionBreakpoints: (ip, filters) => c.setExceptionBreakpoints(ip, filters)
  };
}

/** Forward each verb to the relay's `/device/<ip>/debugger/*` routes (`{ success, data?, error? }` envelope) — the
 *  same bodies `main/ipc/remote-handlers.ts`'s RemoteDebugger* handlers send for the Console. `getStop` and
 *  `getBreakpoints` read the relay controller's retained stop snapshot / breakpoint cache (GET `stop` /
 *  `breakpoints`) — the same payloads the local driver returns. A relay predating those routes answers 404
 *  "Not Found": `getStop` then assembles a `partial: true` stop from stack-trace + variables (reason/detail/threads
 *  only travel that relay's SSE stream) and `getBreakpoints` explains the gap. */
/**
 * Execute one debugger verb against the shared controller. Returns `{ data }`
 * (already IPC-plain JSON) for a known verb, or `{ unknownVerb: true }`. Most
 * verbs require an attached session (the controller throws "Attach first.")
 * and are only meaningful while the target is HALTED: breakpoints added while
 * running are queued (returned with `pending:true`) until the next stop.
 */
async function runDebuggerVerb(
  controller: BrsDebugDriver,
  verb: string,
  ip: string,
  body: JsonObject
): Promise<{ data?: unknown; unknownVerb?: boolean }> {
  const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  switch (verb) {
    case 'attach': {
      const r = await controller.attach(ip);
      if (!r.ok) throw new Error(r.error || 'Attach failed.');
      notifyAgentAction({ level: 'info', summary: `AI agent attached the debugger to ${deviceLabel(ip)}`, ip });
      return { data: { ...(await controller.status(ip)), attached: true } };
    }
    case 'detach': {
      await controller.detach(ip);
      notifyAgentAction({ level: 'info', summary: `AI agent detached the debugger from ${deviceLabel(ip)}`, ip });
      return { data: { ip, detached: true } };
    }
    case 'status':
      return { data: await controller.status(ip) };
    case 'wait-for-stop': {
      const timeoutMs = Math.min(num(body.timeoutMs) ?? DEBUGGER_WAIT_DEFAULT_MS, DEBUGGER_WAIT_MAX_MS);
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const st = await controller.status(ip);
        if (st.state === 'stopped') {
          // The device flips to `stopped` synchronously, but the snapshot (threads/stack/
          // variables — 3 device round-trips) lands a beat later; `getStop` returns null until
          // then. Keep polling rather than handing back `stopped:true, stop:null` — the snapshot
          // is always the very next thing the controller assigns, so this never waits long
          // (bounded by the same overall `timeoutMs` deadline as everything else here).
          // Over a relay `getStop` reads the relay controller's retained snapshot — same null-until-landed
          // contract (an older relay without that route assembles a partial stop on demand instead).
          const stop = await controller.getStop(ip);
          if (stop) return { data: { stopped: true, state: st.state, stop } };
        } else if (st.state === 'disconnected' || st.state === 'error') {
          return { data: { stopped: false, state: st.state } };
        }
        if (Date.now() >= deadline) return { data: { stopped: false, state: st.state, timedOut: true } };
        await debuggerDelay(300);
      }
    }
    case 'continue':
      await controller.continue(ip);
      return { data: { ip, state: (await controller.status(ip)).state } };
    case 'pause':
      await controller.pause(ip);
      return { data: { ip, requested: 'pause' } };
    case 'step': {
      const kind = str(body.kind) || 'over';
      const ti = num(body.threadIndex);
      if (kind === 'in') await controller.stepIn(ip, ti);
      else if (kind === 'out') await controller.stepOut(ip, ti);
      else await controller.stepOver(ip, ti);
      return { data: { ip, stepped: kind } };
    }
    case 'callstack':
      return { data: { frames: await controller.stackTrace(ip, num(body.threadIndex)) } };
    case 'variables': {
      if (body.allFrames === true) {
        // One snapshot of every frame's locals (what an agent wants when the app halts) instead of one
        // round-trip per frame. A frame whose read fails reports its error inline so the rest still land.
        const threadIndex = num(body.threadIndex);
        const stack = await controller.stackTrace(ip, threadIndex);
        const frames: unknown[] = Array.isArray(stack) ? stack : [];
        const all: Array<{ stackFrameIndex: number; frame: unknown; variables: unknown }> = [];
        for (let i = 0; i < frames.length; i++) {
          let variables: unknown;
          try {
            variables = await controller.variables(ip, { threadIndex, stackFrameIndex: i });
          } catch (e) {
            variables = { error: e instanceof Error ? e.message : String(e) };
          }
          all.push({ stackFrameIndex: i, frame: frames[i], variables });
        }
        return { data: { variables: [], frames: all } };
      }
      return {
        data: {
          variables: await controller.variables(ip, {
            threadIndex: num(body.threadIndex),
            stackFrameIndex: num(body.stackFrameIndex),
            variablePath: Array.isArray(body.variablePath) ? (body.variablePath as string[]) : undefined
          })
        }
      };
    }
    case 'evaluate': {
      const expression = str(body.expression);
      if (!expression.trim()) throw new Error('Missing required `expression`.');
      const result = await controller.execute(ip, expression, {
        threadIndex: num(body.threadIndex),
        stackFrameIndex: num(body.stackFrameIndex)
      });
      return { data: { result } };
    }
    case 'set-breakpoints':
      return { data: { breakpoints: await controller.addBreakpoints(ip, normalizeBridgeBreakpoints(body.breakpoints)) } };
    case 'remove-breakpoints': {
      const locations = Array.isArray(body.locations)
        ? (body.locations as Array<Record<string, unknown>>)
            .map((l) => ({ filePath: str(l.filePath || l.path), lineNumber: num(l.lineNumber ?? l.line) ?? 0 }))
            .filter((l) => l.filePath && l.lineNumber > 0)
        : [];
      return { data: await controller.removeBreakpointsByLocation(ip, locations) };
    }
    case 'list-breakpoints':
      return { data: { breakpoints: await controller.getBreakpoints(ip) } };
    case 'set-exception-breakpoints': {
      // Roku OS 14.1+ (protocol 3.3): break where an exception is thrown — caught by try/catch and/or uncaught.
      const condition = str(body.condition).trim();
      const filters = (['caught', 'uncaught'] as const)
        .filter((k) => body[k] === true)
        .map((filter) => ({ filter, ...(condition ? { conditionExpression: condition } : {}) }));
      const result = await controller.setExceptionBreakpoints(ip, filters);
      return { data: { filters, result: result ?? null, supported: result !== undefined } };
    }
    default:
      return { unknownVerb: true };
  }
}

async function handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  // Origin/Host check runs before the bearer check so a DNS-rebinding
  // attempt is rejected without the attacker getting a 401-vs-403 oracle
  // that confirms the bearer token is set.
  if (!isLoopbackRequest(req)) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }
  if (!isAuthorized(req)) {
    sendJson(res, 401, { error: 'Unauthorized' });
    return;
  }
  const url = req.url || '';
  const method = req.method || 'GET';
  // Strip query string for routing.
  const pathname = url.split('?')[0];

  // Rate-limit live op endpoints. The map of pathname → bucket lives in
  // `mcp-rate-limit.ts`; read-state GETs return null and bypass this check.
  const budget = rateBudgetForRequest(method, pathname, (id) => rokuApi.findOp(id));
  if (budget) {
    const decision = takeRateToken(budget.key, budget.capacity, budget.windowMs);
    if (!decision.allowed) {
      const retryAfterS = Math.max(1, Math.ceil(decision.retryAfterMs / 1000));
      try {
        res.setHeader('Retry-After', String(retryAfterS));
      } catch {
        /* headers may already be sent in pathological cases */
      }
      sendJson(res, 429, {
        error: `Rate limit exceeded for ${budget.key}. Retry in ${retryAfterS}s.`,
        retryAfterMs: decision.retryAfterMs
      });
      return;
    }
  }

  // Audit hook: every branch that handles a live op sets these fields
  // before sending the response; `res.on('finish')` writes the record.
  const requestStartedAt = Date.now();
  const audit: AuditDraft = {
    enabled: false,
    op: '',
    device: null,
    destructive: false,
    params: undefined
  };
  seedAuditFromPath(audit, method, pathname);
  res.on('finish', () => {
    if (!audit.enabled) return;
    const status = res.statusCode || 0;
    const ok = status >= 200 && status < 300;
    let error: string | undefined = audit.errorOverride;
    if (!ok && !error) error = `HTTP ${status}`;
    recordMcpAudit({
      ts: new Date().toISOString(),
      op: audit.op || pathname,
      device: audit.device,
      durationMs: Date.now() - requestStartedAt,
      status,
      ok,
      destructive: audit.destructive,
      error,
      paramsHash: audit.params != null ? hashParamsForAudit(audit.params) : undefined
    });
  });

  if (method === 'GET' && pathname === '/selected-device') {
    if (!state.selectedDevice) {
      sendJson(res, 404, { error: 'No device is currently selected in Dev Studio.' });
      return;
    }
    sendJson(res, 200, withAuthoritativeRsgApp(state.selectedDevice));
    return;
  }

  if (method === 'GET' && pathname === '/app-connector/functions') {
    // Trigger a fresh fetch through the renderer (same "borrow" pattern the
    // Action Scripts Builder uses). Optional `device` query param routes the
    // request to a specific device; omit to use the focused one.
    const qIdx = url.indexOf('?');
    const qs = qIdx >= 0 ? new URLSearchParams(url.slice(qIdx + 1)) : new URLSearchParams();
    audit.params = qs.get('device') ? { device: qs.get('device') } : {};
    const target = resolveTarget(qs.get('device') || undefined);
    audit.device = resolveIp(target);
    if (target && !isTargetReachable(target)) {
      const info = notReachableError(target);
      sendJson(res, 409, { ...info });
      return;
    }
    const fetched = await runFunctionsFetch(target);
    if (fetched.ok && fetched.status) {
      // Return the live result directly. Do not mutate bridge state here —
      // state.appConnector is renderer-driven (McpBridgeReportState); a write
      // from a GET handler would create a second source of truth and could
      // overwrite fresher renderer-pushed data.
      sendJson(res, 200, {
        status: fetched.status,
        functions: fetched.functions || [],
        fetchedAt: new Date().toISOString()
      });
      return;
    }
    // Fetch failed — return cached if we have any, with a warning field.
    sendJson(res, 200, {
      ...state.appConnector,
      warning: fetched.error || 'Live fetch failed; returning last cached snapshot.',
      cached: true
    });
    return;
  }

  if (method === 'GET' && pathname === '/devices') {
    sendJson(res, 200, {
      devices: state.knownDevices.map(withAuthoritativeRsgApp),
      observedAt: state.knownDevicesObservedAt,
      lanHealth: getLanHealth(),
      selectedSerial: state.selectedDevice?.serial || null
    });
    return;
  }

  // ============================================================
  // Generic op-descriptor endpoint. Single handler for every main-direct
  // op; transports (MCP tools, future remote server) POST here with the
  // op id as the path segment and the op's params in the body. The old
  // per-op routes (/keypress, /launch, ...) are gone: every op, every
  // surface (local / relay / RCE) goes through here.
  // ============================================================

  if (method === 'POST' && pathname.startsWith('/op/')) {
    const opId = pathname.slice('/op/'.length);
    const op = rokuApi.findOp(opId);
    if (!op) {
      sendJson(res, 404, { error: `Unknown op "${opId}". Call list_devices / tools/list for available ops.` });
      return;
    }
    if (op.runIn !== 'main') {
      sendJson(res, 400, {
        error: `Op "${opId}" runs only in the Electron renderer. Use POST /tool for renderer-routed ops.`
      });
      return;
    }
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    // Resolve `device` (agent-friendly) into `ip` that the op expects.
    // Connected-only for ops that will actually communicate with a device;
    // scan-style ops (no device param) pass through unchanged.
    const params: Record<string, unknown> = { ...body };
    if (typeof params.device === 'string' && !params.ip) {
      const target = resolveTarget(params.device);
      if (target && !isTargetReachable(target)) {
        sendJson(res, 409, notReachableError(target));
        return;
      }
      const ip = resolveIp(target);
      if (ip) params.ip = ip;
      delete params.device;
    }
    // For ops that need an ip and none was resolved, fall back to the
    // focused device. `test_connection` ships its own ip, so this only
    // kicks in when the op declared ip in its schema but the caller left
    // it out.
    const schema = op.inputSchema as { required?: string[] };
    if (Array.isArray(schema.required) && schema.required.includes('ip') && !params.ip) {
      const fallbackIp = state.selectedDevice?.ip;
      if (!fallbackIp) {
        sendJson(res, 409, {
          error:
            'Op requires `ip` but none provided and no device is currently focused in Dev Studio. Pass `device` or open a device tab.'
        });
        return;
      }
      params.ip = fallbackIp;
    }
    if (typeof params.ip === 'string') audit.device = params.ip;
    await fillPasswordFromDevStudioIfNeeded(opId, params);
    /**
     * For the screenshot op specifically, force the underlying API call to
     * always produce the base64 image so we can mirror it to the renderer's
     * device-tab screenshot pane — regardless of whether the agent passed
     * `returnImageBase64: false`. We still honor the agent's flag for the
     * MCP response (strip the bytes from the body before replying when the
     * agent opted out).
     */
    const isScreenshot = opId === 'screenshot';
    const agentWantsImage = isScreenshot ? params.returnImageBase64 !== false : true;
    if (isScreenshot) params.returnImageBase64 = true;
    const result =
      (await runOpForRce(opId, params)) ?? (await runOpForRemote(opId, params)) ?? (await runOpForLocal(opId, op, params));
    // scan_devices: a found device is a LAN success for the health classifier, and the verdict rides along so an
    // agent can tell "nothing on the network" from "this computer blocks the app" (main/lan-health.ts).
    if (opId === 'scan_devices' && result.status >= 200 && result.status < 300 && result.body && typeof result.body === 'object') {
      const body = result.body as { ssdp?: unknown; subnet?: unknown; lanHealth?: unknown };
      for (const list of [body.ssdp, body.subnet]) {
        if (Array.isArray(list)) for (const d of list) recordLanResult((d as { ip?: unknown })?.ip, true);
      }
      body.lanHealth = getLanHealth();
    }
    if (
      isScreenshot &&
      result.status >= 200 &&
      result.status < 300 &&
      result.body &&
      typeof result.body === 'object'
    ) {
      const body = result.body as Record<string, unknown>;
      const base64 = typeof body.imageBase64 === 'string' ? (body.imageBase64 as string) : '';
      const ip = typeof params.ip === 'string' ? (params.ip as string) : '';
      if (base64 && ip) {
        const mimeType = typeof body.imageMimeType === 'string' ? (body.imageMimeType as string) : 'image/jpeg';
        const filename = typeof body.filename === 'string' ? (body.filename as string) : 'dev.jpg';
        const bytes = typeof body.bytes === 'number' ? (body.bytes as number) : 0;
        notifyAgentScreenshot({
          ip,
          dataUrl: `data:${mimeType};base64,${base64}`,
          filename,
          bytes,
          mimeType
        });
      }
      if (!agentWantsImage) {
        // Agent asked for metadata only; remove the base64 we forced on for
        // the renderer push so the MCP response stays small.
        delete body.imageBase64;
      }
    }
    if (result.status >= 200 && result.status < 300 && op.destructive) {
      notifyAgentAction({
        level: 'destructive',
        summary: `AI agent ran ${op.title} on ${deviceLabel((params.ip as string) || null)}`,
        ip: (params.ip as string) || null
      });
    }
    sendJson(res, result.status, result.body);
    return;
  }

  if (method === 'POST' && pathname === '/tool') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    const tool = typeof body.tool === 'string' ? body.tool.trim() : '';
    if (!tool) return void sendJson(res, 400, { error: 'Missing required `tool`.' });
    audit.op = `tool:${tool}`;
    if (tool === 'run_action_script') {
      // Like /builder/drop-script: audit the shape, not the (possibly large) script itself.
      const steps = (body.args as { script?: { steps?: unknown[] } } | undefined)?.script?.steps;
      audit.params = { device: body.device, scriptStepsCount: Array.isArray(steps) ? steps.length : null };
      if (!isAgentRunEnabled()) {
        sendJson(res, 403, {
          error:
            'AI agents are not allowed to run Action Scripts on this machine. Ask the user to turn on ' +
            'Settings → Action Scripts → "Let AI Agents Run Action Scripts", or use send_script_to_builder ' +
            'so they can review and run it themselves.',
          code: 'agent_run_disabled'
        });
        return;
      }
    }
    const renderOp = rokuApi.findOp(tool);
    if (renderOp) audit.destructive = renderOp.destructive;
    const target = resolveTarget(typeof body.device === 'string' ? body.device : undefined);
    audit.device = resolveIp(target);
    if (target && !isTargetReachable(target)) {
      sendJson(res, 409, notReachableError(target));
      return;
    }
    const result = await runRendererTool(tool, body.args, target);
    if (result.ok) {
      // Toast after success so the user sees what the agent did. State-changing tools (RALE writes, telnet
      // connect, app connector control) toast red every time; read-only ones (`get_telnet_log`,
      // `console_monitor_findings`, `device_performance_metrics`) are polled, so they toast `info` at most
      // once a minute per device. The run-status poll never toasts.
      if (tool !== 'get_action_script_run') {
        const readOnly = rokuApi.findOp(tool)?.readOnly === true;
        const ip = resolveIp(target);
        const key = `${tool}@${ip ?? ''}`;
        const now = Date.now();
        if (!readOnly || now - (recentReadOnlyToasts.get(key) ?? 0) >= READ_ONLY_TOAST_INTERVAL_MS) {
          if (readOnly) recentReadOnlyToasts.set(key, now);
          notifyAgentAction({
            level: readOnly ? 'info' : 'destructive',
            summary: `AI agent ran \`${tool}\` on ${deviceLabel(ip)}`,
            ip
          });
        }
      }
      sendJson(res, 200, result.data ?? {});
    } else {
      sendJson(res, 502, { error: result.error || 'Tool failed' });
    }
    return;
  }

  if (method === 'POST' && pathname === '/connect-device') {
    let body: { device?: unknown };
    try {
      body = (await readJsonBody(req)) as { device?: unknown };
    } catch (e) {
      sendJson(res, 400, { error: e instanceof Error ? e.message : 'Invalid JSON body' });
      return;
    }
    audit.params = body;
    const target = resolveTarget(typeof body.device === 'string' ? body.device : undefined);
    audit.device = target?.targetIp ?? null;
    if (!target) {
      sendJson(res, 400, {
        error: 'connect_device requires a `device` (IP or serial).'
      });
      return;
    }
    // Already connected → short-circuit as a no-op success.
    if (isTargetTabOpen(target)) {
      sendJson(res, 200, {
        already: true,
        device: { ip: target.targetIp || null, serial: target.targetSerial || null }
      });
      return;
    }
    const result = await runConnectDevice(target);
    if (result.ok) sendJson(res, 200, { already: false, device: result.device });
    else sendJson(res, 502, { error: result.error || 'Connect failed' });
    return;
  }

  if (method === 'POST' && pathname === '/builder/drop-script') {
    let body: unknown;
    try {
      body = await readJsonBody(req);
    } catch (e) {
      sendJson(res, 400, { error: e instanceof Error ? e.message : 'Invalid JSON body' });
      return;
    }
    // Don't store the full script in audit params (could be large + may
    // contain user-supplied prose); record only the device target + a
    // shape summary so the audit log says "drop-script for device X".
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      const b = body as Record<string, unknown>;
      const stepsCount =
        b.script && typeof b.script === 'object' && Array.isArray((b.script as { steps?: unknown[] }).steps)
          ? (b.script as { steps: unknown[] }).steps.length
          : null;
      audit.params = {
        device: b.device,
        scriptStepsCount: stepsCount
      };
      const target = resolveTarget(typeof b.device === 'string' ? b.device : undefined);
      audit.device = resolveIp(target);
    }
    const result = await handleDropScript(body);
    if (result.ok) sendJson(res, 200, { delivered: true });
    else sendJson(res, 502, { error: result.error || 'Drop failed' });
    return;
  }

  // ============================================================
  // Network Inspector (read-only). Whole-hotspot capture lives in the main
  // process, so these are bespoke main-direct routes (not /op/<id>): the
  // op framework can't reach the Electron-main NetworkInspectorService
  // singleton. Every route is gated on the feature being enabled. A
  // connected RDS-Relay device is served from ITS relay's /network/* routes
  // instead (networkInspectorTargetFor decides; same response shapes, plus
  // `relayServerUrl`).
  // ============================================================

  if (method === 'GET' && pathname === '/network-inspector/status') {
    const qIdx = url.indexOf('?');
    const t = networkInspectorTargetFor(res, qIdx >= 0 ? new URLSearchParams(url.slice(qIdx + 1)).get('device') : undefined);
    if (!t) return;
    if (t.kind === 'remote') {
      const status = (await relayNetwork(t.serverUrl, '/network/status')).status as NetworkInspectorStatus;
      const readiness = status?.enabled
        ? networkInspectorReadiness(status, RELAY_WHERE)
        : { ready: false, notice: relayNiDisabled(t.serverUrl).error, remediation: relayNiDisabled(t.serverUrl).remediation };
      sendJson(res, 200, { status, ready: readiness.ready, notice: readiness.notice, remediation: readiness.remediation, deviceIp: t.ip, relayServerUrl: t.serverUrl });
      return;
    }
    const svc = networkInspectorService();
    const status = svc.getStatus();
    const readiness = networkInspectorReadiness(status);
    sendJson(res, 200, { status, ready: readiness.ready, notice: readiness.notice, remediation: readiness.remediation });
    return;
  }

  if (method === 'POST' && pathname === '/network-inspector/events') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    const t = networkInspectorTargetFor(res, body.device);
    if (!t) return;
    const filters: Omit<NetworkEventQuery, 'deviceIp'> = {
      ...networkEventQueryFilters(body),
      limit: typeof body.limit === 'number' ? body.limit : undefined
    };
    if (t.kind === 'remote') {
      const status = await relayNetworkInspectorGate(res, t);
      if (!status) return;
      const events = filterEventSummaries(await relayDeviceEvents(t), filters);
      const readiness = networkInspectorReadiness(status, RELAY_WHERE);
      const payload: Record<string, unknown> = { events, count: events.length, deviceIp: t.ip, relayServerUrl: t.serverUrl };
      if (events.length === 0 && !readiness.ready) {
        payload.notice = readiness.notice;
        payload.remediation = readiness.remediation;
      }
      sendJson(res, 200, payload);
      return;
    }
    const svc = networkInspectorGate(res);
    if (!svc) return;
    const deviceIp = t.deviceIp;
    const events = svc.queryEventSummaries({ deviceIp, ...filters });
    const readiness = networkInspectorReadiness(svc.getStatus());
    const payload: Record<string, unknown> = { events, count: events.length, deviceIp: deviceIp ?? null };
    if (events.length === 0 && !readiness.ready) {
      payload.notice = readiness.notice;
      payload.remediation = readiness.remediation;
    }
    sendJson(res, 200, payload);
    return;
  }

  if (method === 'POST' && pathname === '/network-inspector/event-detail') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    const t = networkInspectorTargetFor(res, body.device);
    if (!t) return;
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) return void sendJson(res, 400, { error: 'Missing required `id` (from network_inspector_list_events).' });
    const includeFullBody = body.includeFullBody === true;
    const maxBodyChars =
      typeof body.maxBodyChars === 'number' && body.maxBodyChars > 0 ? Math.floor(body.maxBodyChars) : 4096;
    let detail: ParsedNetworkEvent | null;
    if (t.kind === 'remote') {
      if (!(await relayNetworkInspectorGate(res, t))) return;
      detail = ((await relayNetwork(t.serverUrl, `/network/event/${encodeURIComponent(id)}`)).event as ParsedNetworkEvent | null) ?? null;
    } else {
      const svc = networkInspectorGate(res);
      if (!svc) return;
      detail = await svc.getEventDetail(id);
    }
    if (!detail) {
      sendJson(res, 404, {
        error: `No stored detail for event "${id}". It may be a DNS/TLS event (no body), or it was evicted from the buffer. Re-list events and use a current id.`
      });
      return;
    }
    const { event, warnings } = sanitizeEventDetail(detail, { includeFullBody, maxBodyChars });
    sendJson(res, 200, t.kind === 'remote' ? { event, warnings, relayServerUrl: t.serverUrl } : { event, warnings });
    return;
  }

  if (method === 'POST' && pathname === '/network-inspector/analyze') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    const t = networkInspectorTargetFor(res, body.device);
    if (!t) return;
    if (t.kind === 'remote') {
      const status = await relayNetworkInspectorGate(res, t);
      if (!status) return;
      // Same aggregation as the local branch (shared pure function), over the relay's summary window.
      const analysis = analyzeEventSummaries(await relayDeviceEvents(t), networkEventQueryFilters(body));
      const readiness = networkInspectorReadiness(status, RELAY_WHERE);
      const payload: Record<string, unknown> = { analysis, deviceIp: t.ip, relayServerUrl: t.serverUrl };
      if (analysis.totalMatched === 0 && !readiness.ready) {
        payload.notice = readiness.notice;
        payload.remediation = readiness.remediation;
      }
      sendJson(res, 200, payload);
      return;
    }
    const svc = networkInspectorGate(res);
    if (!svc) return;
    const deviceIp = t.deviceIp;
    const analysis = svc.analyzeEvents({ deviceIp, ...networkEventQueryFilters(body) });
    const readiness = networkInspectorReadiness(svc.getStatus());
    const payload: Record<string, unknown> = { analysis, deviceIp: deviceIp ?? null };
    if (analysis.totalMatched === 0 && !readiness.ready) {
      payload.notice = readiness.notice;
      payload.remediation = readiness.remediation;
    }
    sendJson(res, 200, payload);
    return;
  }

  if (method === 'POST' && pathname === '/network-inspector/find') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    const t = networkInspectorTargetFor(res, body.device);
    if (!t) return;
    const query = typeof body.query === 'string' ? body.query : '';
    if (!query.trim()) {
      sendJson(res, 400, { error: 'Missing required `query` (the text or regex to search for).' });
      return;
    }
    const options = sanitizeFindOptions({
      terms: [
        {
          id: 'q1',
          query,
          scopes: Array.isArray(body.scopes) ? body.scopes : undefined,
          caseSensitive: body.caseSensitive === true,
          regex: body.regex === true
        }
      ]
    });
    const limit =
      typeof body.limit === 'number' && body.limit > 0 ? Math.min(Math.floor(body.limit), 500) : 50;
    if (t.kind === 'remote') {
      const status = await relayNetworkInspectorGate(res, t);
      if (!status) return;
      // Same enrichment as the local branch: the relay's /network/find returns {id, total, scopes}
      // for ONE device; cross-reference against that device's summary window for host/url/method/status.
      const matches: Array<{ id: string }> = options
        ? (await relayNetwork(t.serverUrl, '/network/find', 'POST', { deviceIp: t.ip, options })).matches ?? []
        : [];
      const byId = new Map((await relayDeviceEvents(t)).map((e) => [e.id, e]));
      const enriched = matches.map((m) => ({ ...m, event: byId.get(m.id) ?? null })).slice(0, limit);
      const readiness = networkInspectorReadiness(status, RELAY_WHERE);
      const payload: Record<string, unknown> = { matches: enriched, count: enriched.length, deviceIp: t.ip, relayServerUrl: t.serverUrl };
      if (enriched.length === 0 && !readiness.ready) {
        payload.notice = readiness.notice;
        payload.remediation = readiness.remediation;
      }
      sendJson(res, 200, payload);
      return;
    }
    const svc = networkInspectorGate(res);
    if (!svc) return;
    const deviceIp = t.deviceIp;
    // Find only returns {id, total, scopes} — cross-reference against the summary buffer so the
    // agent gets host/url/method/status back in one call instead of a get_event_detail per hit.
    const summaries = svc.queryEventSummaries({ deviceIp, limit: 2000 });
    const byId = new Map(summaries.map((e) => [e.id, e]));
    // Unlike queryEventSummaries/analyzeEvents, searchEvents takes one EXACT deviceIp — no "all
    // devices" mode. Fan out over every distinct device already present in `summaries` (or just the
    // requested one) so an omitted `device` still searches everything with captured traffic.
    const targetIps = deviceIp ? [deviceIp] : Array.from(new Set(summaries.map((e) => e.deviceIp)));
    const perDevice = options ? await Promise.all(targetIps.map((ip) => svc.searchEvents(ip, options, limit))) : [];
    const enriched = perDevice
      .flat()
      .map((m) => ({ ...m, event: byId.get(m.id) ?? null }))
      .slice(0, limit);
    const readiness = networkInspectorReadiness(svc.getStatus());
    const payload: Record<string, unknown> = { matches: enriched, count: enriched.length, deviceIp: deviceIp ?? null };
    if (enriched.length === 0 && !readiness.ready) {
      payload.notice = readiness.notice;
      payload.remediation = readiness.remediation;
    }
    sendJson(res, 200, payload);
    return;
  }

  if (method === 'GET' && pathname === '/network-inspector/ca-info') {
    const qIdx = url.indexOf('?');
    const t = networkInspectorTargetFor(res, qIdx >= 0 ? new URLSearchParams(url.slice(qIdx + 1)).get('device') : undefined);
    if (!t) return;
    if (t.kind === 'remote') {
      // The relay's CA, not the desktop's — a Roku behind that relay must trust the relay's proxy cert.
      const [ca, st] = await Promise.all([relayNetwork(t.serverUrl, '/network/ca/info'), relayNetwork(t.serverUrl, '/network/status')]);
      const status = st.status as NetworkInspectorStatus;
      sendJson(res, 200, {
        caInfo: ca.caInfo,
        mitmEnabled: status?.mitmEnabled === true,
        mitmActive: status?.mitmActive === true,
        mitmListenAddress: status?.mitmListenAddress,
        deviceIp: t.ip,
        relayServerUrl: t.serverUrl
      });
      return;
    }
    const svc = networkInspectorService();
    const status = svc.getStatus();
    sendJson(res, 200, {
      caInfo: svc.getCaInfo(),
      mitmEnabled: status.mitmEnabled === true,
      mitmActive: status.mitmActive === true,
      mitmListenAddress: status.mitmListenAddress
    });
    return;
  }

  // Hermes stack trace → `.tsx` lines. Map comes from the device's installed package (its RDS-detected
  // project) or an explicit `projectRoot` (newest dist-*/bundle map there). No device call is made.
  if (method === 'POST' && pathname === '/decode-stack-trace') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = { ...body, stackTrace: typeof body.stackTrace === 'string' ? `${body.stackTrace.length} chars` : body.stackTrace };
    const stackTrace = typeof body.stackTrace === 'string' ? body.stackTrace : '';
    const frames = parseHermesStackTrace(stackTrace);
    if (frames.length === 0) {
      sendJson(res, 400, { error: 'No Hermes frames found in `stackTrace` (expected lines like `at fn (/source/compiled/index.js:LINE:COL)`).' });
      return;
    }
    let decoder: SourceMapDecoder | null = null;
    let source: string | null = null;
    const projectRoot = typeof body.projectRoot === 'string' ? body.projectRoot.trim() : '';
    if (projectRoot) {
      const info = detectRsgProject(path.join(projectRoot, 'roku-config.ts'));
      decoder = SourceMapDecoder.forInfo(info ? { ...info, projectRoot } : { projectRoot });
      source = decoder ? 'projectRoot' : null;
    } else {
      const target = resolveTarget(typeof body.device === 'string' ? body.device : undefined);
      const ip = resolveIp(target) || state.selectedDevice?.ip || '';
      const serial = target?.targetSerial || connectedDevices().find((d) => d.ip === ip)?.serial || undefined;
      decoder = resolveLocalDecoder(ip, serial);
      source = decoder ? 'device' : null;
      audit.device = ip || null;
    }
    const decoded = frames.map((f) => ({ ...f, original: decoder ? decoder.decode(f) : null }));
    sendJson(res, 200, {
      sourceMap: decoder?.mapPath ?? null,
      sourceMapFrom: source,
      frames: decoded,
      text: decoded.map((f) => formatDecodedFrame(f, f.original)).join('\n'),
      ...(decoder ? {} : { warning: 'No source map known. Install the package from its project folder in Roku Dev Studio, or pass `projectRoot`.' })
    });
    return;
  }

  if (method === 'POST' && pathname.startsWith('/ts-debugger/')) {
    const verb = pathname.slice('/ts-debugger/'.length);
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    const ctx = resolveIpForConnectedDevice(res, body);
    if (!ctx) return;
    const { ip } = ctx;
    audit.device = ip;
    // A relay device's TS session is owned by its relay server (9999 is single-client) — forward the verb to
    // the relay's routes; local + RCE devices drive main's own controller.
    const dev = connectedDevices().find((d) => d.ip === ip);
    let driver: TsDebugDriver = getTsDebugSessionController();
    if (dev?.source === 'remote') {
      const serverUrl = relayServerUrlFor(dev);
      if (!serverUrl) {
        sendJson(res, 409, { error: `The RDS Relay location for ${ip} could not be resolved — reconnect the device in Roku Dev Studio and retry.` });
        return;
      }
      driver = relayTsDebugDriver(serverUrl);
    }
    try {
      const result = await runTsDebuggerVerb(driver, verb, ip, body);
      if (result.unknownVerb) {
        sendJson(res, 404, { error: `Unknown ts-debugger verb "${verb}".` });
        return;
      }
      sendJson(res, 200, result.data);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      sendJson(res, /attach first|not attached/i.test(msg) ? 409 : 502, { error: msg });
    }
    return;
  }

  // BrightScript socket debugger — one dispatcher for every `/debugger/<verb>` route
  // (attach, detach, status, wait-for-stop, continue, pause, step, callstack, variables,
  // evaluate, set-/remove-/list-breakpoints). See runDebuggerVerb.
  // Three device sources, one verb runner: a LOCAL device drives main's own controller (8081 dialed
  // directly); an RCE device drives that same controller through the instance's ports-bridge socket
  // factory (`attachDebuggerForDevice`, shared with the Console's IPC attach — its "ip" is the serial);
  // a RELAY device's session is relay-hosted (8081 is single-client and the Console attached through
  // the relay), so every verb is forwarded to the relay's `/device/<ip>/debugger/*` routes instead.
  if (method === 'POST' && pathname.startsWith('/debugger/')) {
    const verb = pathname.slice('/debugger/'.length);
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    const ctx = resolveIpForConnectedDevice(res, body);
    if (!ctx) return;
    const { ip } = ctx;
    audit.device = ip;
    const dev = connectedDevices().find((d) => d.ip === ip);
    let driver: BrsDebugDriver = localBrsDebugDriver();
    if (dev?.source === 'remote') {
      const serverUrl = relayServerUrlFor(dev);
      if (!serverUrl) {
        sendJson(res, 409, { error: `The RDS Relay location for ${ip} could not be resolved — reconnect the device in Roku Dev Studio and retry.` });
        return;
      }
      driver = relayBrsDebugDriver(serverUrl);
    }
    try {
      const result = await runDebuggerVerb(driver, verb, ip, body);
      if (result.unknownVerb) {
        sendJson(res, 404, { error: `Unknown debugger verb "${verb}".` });
        return;
      }
      sendJson(res, 200, result.data);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // "Attach first." → no session yet; 409 tells the agent to call debugger_attach.
      sendJson(res, /attach first/i.test(msg) ? 409 : 502, { error: msg });
    }
    return;
  }

  // Agent Tool Requests (shared/tool-requests-types.ts "Bridge wire contract"): every route answers
  // 200 with the result code in the body. No audit (no device op) and the default path bucket.
  if (toolRequestsService && pathname.startsWith('/tool-requests/')) {
    const svc = toolRequestsService;
    if (method === 'GET' && pathname === '/tool-requests/status') {
      sendJson(res, 200, { enabled: svc.isEnabled() });
      return;
    }
    if (method === 'POST' && pathname === '/tool-requests/list') {
      const body = await readJsonLoose(req);
      if (!send400IfJsonErr(res, body)) return;
      if (!svc.isEnabled()) return void sendJson(res, 200, { result: 'disabled', reason: TOOL_REQUESTS_REASON.disabled });
      const knownToolNames = toolNameList(body.known_tool_names);
      if (knownToolNames.length) lastKnownToolNames = knownToolNames;
      sendJson(res, 200, { requests: svc.list(toolRequestsListFilter(body.filter), knownToolNames) });
      return;
    }
    if (method === 'POST' && pathname === '/tool-requests/request') {
      const body = await readJsonLoose(req);
      if (!send400IfJsonErr(res, body)) return;
      const knownTools = (Array.isArray(body.known_tools) ? body.known_tools : [])
        .filter(
          (t: unknown): t is { name: string; description: string } =>
            isPlainObject(t) && typeof t.name === 'string' && TOOL_NAME_RE.test(t.name) && typeof t.description === 'string'
        )
        .map((t) => ({ name: t.name, description: t.description }));
      if (knownTools.length) lastKnownToolNames = knownTools.map((t) => t.name);
      const result = await svc.request(isPlainObject(body.input) ? body.input : {}, knownTools, toolRequestsCallContext(body));
      if (result.result === 'created') {
        const summary = svc.getAll().find((r) => r.id === result.id)?.summary ?? '';
        notifyAgentAction({ level: 'info', summary: S.toolRequests.agentRequestedToast(summary), details: { toolRequestId: result.id } });
      }
      sendJson(res, 200, result);
      return;
    }
    if (method === 'POST' && pathname === '/tool-requests/context') {
      const body = await readJsonLoose(req);
      if (!send400IfJsonErr(res, body)) return;
      sendJson(res, 200, await svc.addContext(body.id, body.note, body.reported_model, toolRequestsCallContext(body)));
      return;
    }
  }

  // Roku SDK (rk) tools, forwarded. GET lists what the child offers (spawning it on first use); POST runs one.
  if (method === 'GET' && pathname === '/rk/tools') {
    const b = await rkBinding();
    if ('error' in b) {
      sendJson(res, 200, { enabled: b.enabled, project: null, ip: null, reason: b.error, tools: [] });
      return;
    }
    try {
      const tools = await listRkTools(b.binding);
      sendJson(res, 200, { enabled: true, project: b.binding.projectRoot, ip: b.binding.ip, tools });
    } catch (e) {
      sendJson(res, 200, { enabled: true, project: b.binding.projectRoot, ip: b.binding.ip, reason: e instanceof Error ? e.message : String(e), tools: [] });
    }
    return;
  }
  if (method === 'POST' && pathname === '/rk/call') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const args = body.arguments && typeof body.arguments === 'object' && !Array.isArray(body.arguments) ? (body.arguments as Record<string, unknown>) : {};
    audit.op = `rk:${name || '?'}`;
    audit.params = args;
    if (!name) {
      sendJson(res, 400, { error: '`name` (the rk tool) is required.' });
      return;
    }
    const b = await rkBinding();
    if ('error' in b) {
      sendJson(res, 409, { error: b.error });
      return;
    }
    audit.device = b.binding.ip;
    try {
      const result = await callRkTool(b.binding, name, args);
      if (RK_INSTALL_TOOLS.has(name) && !result.isError) recordRkInstall(b.binding);
      sendJson(res, 200, { result });
    } catch (e) {
      sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }

  if (method === 'GET' && pathname === '/health') {
    const sel = state.selectedDevice;
    const linked = sel?.ip ? readRsgAppInfo(sel.ip, sel.serial ?? undefined)?.projectRoot ?? null : null;
    sendJson(res, 200, {
      ok: true,
      pid: process.pid,
      actionScriptAgentRun: isAgentRunEnabled(),
      // Settings → RSG 2.0 → "Link Project Folders" + "Let AI Agents Use rk MCP Tools": rk tools ride this server while
      // both are on and a project is linked.
      rkTools: { enabled: rkToolsEnabled(), ...(linked ? { project: linked } : {}) },
      // This machine refusing local network access to the app (blocked: true) explains empty scans and
      // unreachable devices at once — agents should tell the user instead of retrying.
      lanHealth: getLanHealth()
    });
    return;
  }

  sendJson(res, 404, { error: `Unknown bridge endpoint: ${method} ${pathname}` });
}

/**
 * Sanitize the renderer-supplied state push: copy only known fields.
 */
function sanitizeOneDevice(d: Record<string, unknown>): DeviceSnapshot {
  const sourceRaw = typeof d.source === 'string' ? d.source : 'unknown';
  const source: DeviceSnapshot['source'] =
    sourceRaw === 'local' || sourceRaw === 'remote' || sourceRaw === 'rce' ? sourceRaw : 'unknown';
  return {
    ip: typeof d.ip === 'string' ? d.ip : null,
    serial: typeof d.serial === 'string' ? d.serial : null,
    modelName: typeof d.modelName === 'string' ? d.modelName : null,
    modelNumber: typeof d.modelNumber === 'string' ? d.modelNumber : null,
    friendlyDeviceName: typeof d.friendlyDeviceName === 'string' ? d.friendlyDeviceName : null,
    softwareVersion: typeof d.softwareVersion === 'string' ? d.softwareVersion : null,
    source,
    remoteLocationId: typeof d.remoteLocationId === 'string' ? d.remoteLocationId : null,
    isTabFocused: !!d.isTabFocused,
    isTabOpen: d.isTabOpen == null ? undefined : !!d.isTabOpen,
    isReachable: d.isReachable == null ? undefined : !!d.isReachable,
    rsg2: d.rsg2 == null ? undefined : !!d.rsg2,
    rsgApp: sanitizeRsgApp(d.rsgApp),
    tsRunning: d.tsRunning == null ? undefined : !!d.tsRunning,
    debuggerEnabled: d.debuggerEnabled == null ? undefined : !!d.debuggerEnabled,
    tsDebuggerEnabled: d.tsDebuggerEnabled == null ? undefined : !!d.tsDebuggerEnabled,
    tsDebuggerSupported: d.tsDebuggerSupported == null ? undefined : !!d.tsDebuggerSupported
  };
}

/**
 * The persisted RSG 2.0 record is main's; the renderer's `rsgApp` stamp is a cache that lags a main-side install
 * (debugger-sidebar Relaunch, a fan-out, an agent sideload) until the Dev App card refreshes. Serve the record
 * itself for every open tab so `list_devices` / `get_selected_device` never show a package that is no longer there.
 */
// ── Roku SDK (rk) tools forwarded through RDS (main/rk-mcp-proxy.ts) ─────────────────────────────────────────
/** rk tools whose success means the project's build is now on the device. */
const RK_INSTALL_TOOLS: ReadonlySet<string> = new Set(['deploy_app', 'sideload_app']);

/** Settings → RSG 2.0: "Link Project Folders" AND "Let AI Agents Use rk MCP Tools" — the rk tools need both on. */
function rkToolsEnabled(): boolean {
  const s = loadSettings();
  return rsgProjectLinkingEnabledFrom(s[RSG_PROJECT_LINKING_KEY]) && s[RSG_AGENT_RK_TOOLS_KEY] === true && anyMcpClientEnabled(s);
}

/** The project + device the rk child binds to: the device selected in RDS and the project linked to it. */
async function rkBinding(): Promise<{ binding: RkBinding } | { enabled: boolean; error: string }> {
  if (!rkToolsEnabled()) {
    stopRkProxy();
    const s = loadSettings();
    const linking = rsgProjectLinkingEnabledFrom(s[RSG_PROJECT_LINKING_KEY]);
    return {
      enabled: false,
      error: !anyMcpClientEnabled(s)
        ? 'rk MCP tools are off: no MCP client is enabled under Settings → MCP Server in Roku Dev Studio.'
        : linking
          ? 'rk MCP tools are off: turn on Settings → RSG 2.0 → "Let AI Agents Use rk MCP Tools" in Roku Dev Studio.'
          : 'Project folders are off: turn on Settings → RSG 2.0 → "Link Project Folders", then "Let AI Agents Use rk MCP Tools", in Roku Dev Studio.'
    };
  }
  const sel = state.selectedDevice;
  if (!sel?.ip) return { enabled: true, error: 'No device is selected in Roku Dev Studio — connect the device the agent should work on.' };
  const rec = readRsgAppInfo(sel.ip, sel.serial ?? undefined);
  if (!rec?.projectRoot) {
    return { enabled: true, error: `No project folder is linked for ${sel.ip}: on its Dev App tab in Roku Dev Studio use "Link Project Folder…" to pick the SDK project (the folder holding roku-config.ts).` };
  }
  const serial = sel.serial ?? serialForConnectedIp(sel.ip);
  const password = serial ? await requestStoredDevPassword(serial) : null;
  return { binding: { projectRoot: rec.projectRoot, ip: sel.ip, ...(password ? { password } : {}) } };
}

/** An rk deploy through RDS put the project's build on the device: record it like RDS's own install would, so
 *  the RSG chip, the project link and the source map stay in step instead of being retired as a foreign install. */
function recordRkInstall(b: RkBinding): void {
  try {
    const { findPkgDir } = require('./ipc/rsg-rebuild-handlers') as typeof import('./ipc/rsg-rebuild-handlers');
    const rec = readRsgAppInfo(b.ip, serialForConnectedIp(b.ip) ?? undefined);
    const pkgDir = findPkgDir(b.projectRoot, rec?.bundleDir);
    if (!pkgDir) return;
    const bundleDir = path.join(path.dirname(pkgDir), 'bundle');
    recordRsgAppInfo(b.ip, serialForConnectedIp(b.ip) ?? undefined, pkgDir, readPkgDirManifestInfo(pkgDir), {
      projectRoot: b.projectRoot,
      bundleDir: fs.existsSync(bundleDir) ? bundleDir : rec?.bundleDir
    });
  } catch (e) {
    mainWarn('[rk-mcp] record install', e instanceof Error ? e.message : String(e));
  }
}

function withAuthoritativeRsgApp<T extends DeviceSnapshot>(d: T): T {
  if (!d.isTabOpen || !d.ip) return d;
  const rec = readRsgAppInfo(d.ip, d.serial ?? undefined);
  return { ...d, rsgApp: rec ? toRsgAppSnapshot(rec) : null, rsg2: d.tsRunning === true || !!rec };
}

/** `rsgApp` as pushed by the renderer: `null` = BrightScript-only package, an object = the installed RSG 2.0 package. */
function sanitizeRsgApp(v: unknown): DeviceSnapshot['rsgApp'] {
  if (v === null) return null;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const s = (k: string): string | undefined => (typeof o[k] === 'string' ? (o[k] as string) : undefined);
  return {
    ...(s('title') ? { title: s('title') } : {}),
    ...(s('tsPath') ? { tsPath: s('tsPath') } : {}),
    ...(s('rsgVersion') ? { rsgVersion: s('rsgVersion') } : {}),
    ...(s('sourceMapSha') ? { sourceMapSha: s('sourceMapSha') } : {}),
    bytecode: o.bytecode === true,
    hasSourceMap: o.hasSourceMap === true,
    ...(typeof o.installedAt === 'number' ? { installedAt: o.installedAt } : {})
  };
}

function sanitizeStatePush(raw: unknown): Partial<BridgeState> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Partial<BridgeState> = {};
  const o = raw as Record<string, unknown>;

  if (Array.isArray(o.knownDevices)) {
    out.knownDevices = o.knownDevices
      .filter((d): d is Record<string, unknown> => d != null && typeof d === 'object' && !Array.isArray(d))
      .map(sanitizeOneDevice);
    out.knownDevicesObservedAt = new Date().toISOString();
  }

  if (o.selectedDevice != null && typeof o.selectedDevice === 'object' && !Array.isArray(o.selectedDevice)) {
    const d = o.selectedDevice as Record<string, unknown>;
    const incoming = sanitizeOneDevice(d);
    // Two independent renderer producers push `selectedDevice` — app.ts's full device-list
    // snapshot (always has serial/name once a device is known at all) and the Action Scripts
    // panel's own leaner snapshot (built from its local `device` object, which can genuinely not
    // know serial/friendlyDeviceName yet — e.g. a Sideload Relay auto-connected tab, before its
    // first health check resolves). Whichever pushes last wins, so a leaner push could regress an
    // already-known serial to null. Backfill missing fields from the previous snapshot only when
    // it's for the SAME device (matched by ip, falling back to serial) — a genuine focus switch to
    // a different device must never inherit the old device's data.
    const prev = state.selectedDevice;
    const sameDevice =
      !!prev && ((!!incoming.ip && prev.ip === incoming.ip) || (!!incoming.serial && prev.serial === incoming.serial));
    // The panel's device object also has no `remoteLocationId` (it lives on the tab) and, for a relay tab, often
    // no serial — but the device-list snapshot for the same ip has both, and every focused-device route that
    // resolves a relay URL or a serial-keyed record reads them from here. Fill from that entry.
    const known = incoming.ip ? (out.knownDevices ?? state.knownDevices).find((d) => d.ip === incoming.ip) : undefined;
    out.selectedDevice = {
      ...incoming,
      ...(sameDevice
        ? {
            serial: incoming.serial ?? prev!.serial,
            friendlyDeviceName: incoming.friendlyDeviceName ?? prev!.friendlyDeviceName,
            modelName: incoming.modelName ?? prev!.modelName,
            modelNumber: incoming.modelNumber ?? prev!.modelNumber,
            softwareVersion: incoming.softwareVersion ?? prev!.softwareVersion,
            // The Action Scripts panel's leaner push doesn't carry rsg2 — don't let it clobber a known value.
            rsg2: incoming.rsg2 ?? prev!.rsg2
          }
        : {}),
      ...(known
        ? {
            serial: incoming.serial ?? (sameDevice ? prev!.serial : null) ?? known.serial,
            remoteLocationId: incoming.remoteLocationId ?? known.remoteLocationId,
            source: incoming.source === 'unknown' ? known.source : incoming.source,
            friendlyDeviceName: incoming.friendlyDeviceName ?? (sameDevice ? prev!.friendlyDeviceName : null) ?? known.friendlyDeviceName
          }
        : {}),
      observedAt: new Date().toISOString()
    };
  } else if (o.selectedDevice === null) {
    out.selectedDevice = null;
  }

  if (o.appConnector != null && typeof o.appConnector === 'object' && !Array.isArray(o.appConnector)) {
    const a = o.appConnector as Record<string, unknown>;
    const status = typeof a.status === 'string' ? a.status : 'unknown';
    const allowed = ['connected', 'available-not-connected', 'not-applicable', 'unknown'];
    out.appConnector = {
      status: (allowed.includes(status) ? status : 'unknown') as AppConnectorState['status'],
      functions: Array.isArray(a.functions)
        ? a.functions
            .filter((f): f is Record<string, unknown> => f != null && typeof f === 'object' && !Array.isArray(f))
            .map((f) => ({
              name: typeof f.name === 'string' ? f.name : '',
              params: Array.isArray(f.params)
                ? f.params
                    .filter(
                      (p): p is Record<string, unknown> => p != null && typeof p === 'object' && !Array.isArray(p)
                    )
                    .map((p) => ({
                      name: typeof p.name === 'string' ? p.name : '',
                      type: typeof p.type === 'string' ? p.type : undefined
                    }))
                : []
            }))
            .filter((f) => f.name !== '')
        : [],
      fetchedAt: typeof a.fetchedAt === 'string' ? a.fetchedAt : new Date().toISOString()
    };
  }

  return out;
}

/**
 * Public entry point. Call once on app ready.
 */
export type BridgeDeps = {
  app: App;
  ipcMain: IpcMain;
  /**
   * Returns the WebContents to send "drop script" requests to. Caller is
   * responsible for picking the active main window.
   */
  getActiveWebContents: () => WebContents | null;
  /** Agent Tool Requests — serves the /tool-requests/* routes. */
  toolRequests: ToolRequestsService;
};

export function startMcpBridge(deps: BridgeDeps): void {
  if (server) return;
  const { app, ipcMain } = deps;
  getRendererSender = deps.getActiveWebContents;
  toolRequestsService = deps.toolRequests;
  bridgeToken = generateToken();
  setMcpAuditLogDir(app.getPath('userData'));

  server = http.createServer((req, res) => {
    handleRequest(req, res).catch((e) => {
      logWarn('request handler threw', e);
      try {
        sendJson(res, 500, { error: e instanceof Error ? e.message : 'Internal error' });
      } catch {
        /* ignore */
      }
    });
  });

  server.listen(0, '127.0.0.1', () => {
    const addr = server!.address();
    if (addr && typeof addr !== 'string') {
      bridgePort = addr.port;
      writeDescriptor(app.getPath('userData'));
      startDescriptorWatch(app.getPath('userData'));
    }
  });

  server.on('error', (err) => {
    logWarn('server error', err);
  });

  // Store for teardown, and defensively clear any prior registrations so a
  // restart-in-process can't stack duplicate listeners on these bridge-only channels.
  bridgeIpcMain = ipcMain;
  for (const ch of BRIDGE_RESULT_CHANNELS) ipcMain.removeAllListeners(ch);

  ipcMain.on(IPC.McpBridgeReportState, (_event, payload: unknown) => {
    const sanitized = sanitizeStatePush(payload);
    if (sanitized.selectedDevice !== undefined) state.selectedDevice = sanitized.selectedDevice;
    if (sanitized.appConnector !== undefined) state.appConnector = sanitized.appConnector;
    if (sanitized.knownDevices !== undefined) state.knownDevices = sanitized.knownDevices;
    if (sanitized.knownDevicesObservedAt !== undefined) {
      state.knownDevicesObservedAt = sanitized.knownDevicesObservedAt;
    }
  });

  ipcMain.on(IPC.McpBridgeDropScriptResult, (_event, payload: { correlationId?: string; ok?: boolean; error?: string }) => {
    completeCorrelation(pendingDrops, payload?.correlationId, {
      ok: !!payload?.ok,
      error: payload?.error
    });
  });

  ipcMain.on(
    IPC.McpBridgeFunctionsResult,
    (
      _event,
      payload: {
        correlationId?: string;
        ok?: boolean;
        status?: AppConnectorState['status'];
        functions?: AppConnectorState['functions'];
        error?: string;
      }
    ) => {
      completeCorrelation(pendingFunctions, payload?.correlationId, {
        ok: !!payload?.ok,
        status: payload?.status,
        functions: payload?.functions,
        error: payload?.error
      });
    }
  );

  ipcMain.on(
    IPC.McpBridgeToolResult,
    (_event, payload: { correlationId?: string; ok?: boolean; data?: unknown; error?: string }) => {
      completeCorrelation(pendingTool, payload?.correlationId, {
        ok: !!payload?.ok,
        data: payload?.data,
        error: payload?.error
      });
    }
  );

  ipcMain.on(
    IPC.McpBridgeConnectResult,
    (
      _event,
      payload: {
        correlationId?: string;
        ok?: boolean;
        device?: { ip?: string | null; serial?: string | null };
        error?: string;
      }
    ) => {
      completeCorrelation(pendingConnect, payload?.correlationId, {
        ok: !!payload?.ok,
        device: payload?.device
          ? {
              ip: payload.device.ip == null ? null : payload.device.ip,
              serial: payload.device.serial == null ? null : payload.device.serial
            }
          : undefined,
        error: payload?.error
      });
    }
  );

  ipcMain.on(
    IPC.McpBridgeStoredPasswordResult,
    (_event, payload: { correlationId?: string; password?: string }) => {
      const pw =
        typeof payload?.password === 'string' && payload.password.trim() ? payload.password.trim() : null;
      completeCorrelation(pendingStoredPassword, payload?.correlationId, pw);
    }
  );

  // Tear down on `will-quit`, **not** `before-quit`. `before-quit` fires
  // earlier in the quit sequence and is preventable — Electron may still
  // cancel the quit if a window's `close` handler calls
  // `event.preventDefault()` (we have one in `settings-dialog.ts` for the
  // settings window, plus various menu / app-update flows). When that
  // happens, `before-quit` already fired but the app stays alive — and
  // calling `stopMcpBridge` here deletes the descriptor file even though
  // the bridge keeps listening on its port. The MCP server then can't
  // discover it, and the agent reports "live: false" while the app is
  // still up. `will-quit` fires *after* all windows have actually closed,
  // i.e. the app is committed to terminating; safe to release resources
  // there. See `.discussion-docs/mcp-flows-test-report.md` Issue #3 for
  // the original observation.
  app.on('will-quit', () => {
    stopRkProxy();
    stopMcpBridge();
  });
}

/**
 * Tear down the MCP bridge. Production call site is the `will-quit` hook
 * above — **not** `before-quit`, which any window's `close` handler can
 * cancel (see `engineering-principles.md` §19 "Resource ownership: release
 * on commitment"). If you're adding a new caller and the app isn't about
 * to terminate, reconsider — `stopMcpBridge` releases the port, descriptor
 * file, token, and all pending bridge IPC, and the heal watcher exits with it.
 */
export function stopMcpBridge(): void {
  if (bridgeIpcMain) {
    for (const ch of BRIDGE_RESULT_CHANNELS) {
      try {
        bridgeIpcMain.removeAllListeners(ch);
      } catch {
        /* ignore */
      }
    }
    bridgeIpcMain = null;
  }
  stopDescriptorWatch();
  if (server) {
    try {
      server.close();
    } catch {
      /* ignore */
    }
    server = null;
  }
  removeDescriptor();
  bridgePort = 0;
  bridgeToken = '';
  rejectAllPending(pendingDrops, { ok: false, error: 'Bridge shutting down' });
  rejectAllPending(pendingFunctions, { ok: false, error: 'Bridge shutting down' });
  rejectAllPending(pendingConnect, { ok: false, error: 'Bridge shutting down' });
  rejectAllPending(pendingTool, { ok: false, error: 'Bridge shutting down' });
  rejectAllPending(pendingStoredPassword, null);
  // Reset the renderer-driven snapshot so a hypothetical bridge restart
  // inside the same process (hot-reload, restart-on-error, future
  // tooling) starts from a clean slate. In the normal `before-quit` →
  // `stopMcpBridge` path the whole renderer is gone right after, so this
  // is belt-and-suspenders rather than load-bearing today.
  state.selectedDevice = null;
  state.knownDevices = [];
  state.knownDevicesObservedAt = null;
  state.appConnector = { status: 'unknown', functions: [] };
}
