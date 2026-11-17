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
 *   - Read-only by design. The only "write" is `send_script_to_builder` which
 *     opens a modal; the human still presses Run.
 *   - For password-bearing ops, an omitted `password` is filled from the same
 *     per-serial localStorage the device panel uses (Remember); only the active
 *     renderer receives the lookup — never written to disk by the bridge.
 */

import type { App, IpcMain, WebContents } from 'electron';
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
import { loadSettings, ACTION_SCRIPTS_AGENT_RUN_KEY } from './settings';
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
import { attachTsDebuggerWhenUp, devLaunchInspect, getTsDebugSessionController, resolveLocalDecoder } from './ipc/ts-debugger-handlers';
import { sideloadToRelayDevice, streamRemoteTsHeapSnapshot } from './ipc/remote-handlers';
import { resolveRemoteDeviceSerial } from './remote-device-registry';
import { readRemoteLocations } from './remote-locations';
import { remoteHttpRequest } from './remote-http';
import type { TsDebugSessionController, TsDebuggerStatus, TsExceptionLine, DecodedCallFrame } from 'roku-dev-studio-api/lib/ts-debugger/ts-debug-session-controller';
import { SourceMapDecoder, parseHermesStackTrace, formatDecodedFrame } from 'roku-dev-studio-api/lib/ts-debugger/source-map-decode';
import { detectRsgProject } from './rsg-project-detect';
import type { DebugSessionController } from 'roku-dev-studio-api/lib/debugger/debug-session-controller';
import { RceEcpClient, rceCaptureScreenshot, rceDeleteSideload } from 'roku-dev-studio-rce';
import { resolveRceInstanceBySerial } from './rce-device-registry';
import { sideloadToRceInstance } from './ipc/rce-handlers';
import { approveSideloadPath, sideloadPackageFile } from './ipc/dev-app-handlers';
import type { SideloadChannelOpts } from 'roku-dev-studio-api/lib/plugin-install';

const rokuApi = require('roku-dev-studio-api') as {
  query: (ip: string, endpoint: string) => Promise<unknown>;
  keypress: (ip: string, key: string) => Promise<unknown>;
  launch: (ip: string, appId: string, params?: Record<string, string>) => Promise<unknown>;
  post: (ip: string, endpoint: string) => Promise<unknown>;
  inputText: (ip: string, text: string) => Promise<unknown>;
  deeplink: (ip: string, appId: string, contentId?: string, mediaType?: string) => Promise<unknown>;
  testConnection: (ip: string) => Promise<unknown>;
  getIcon: (ip: string, appId: string) => Promise<unknown>;
  computeInputTextRelayHttpTimeoutMs: (text: string) => number;
  sideloadChannel: (opts: SideloadChannelOpts) => Promise<{ success: boolean; error?: string }>;
  deleteSideload: (opts: { ip: string; password: string; log?: (m: string) => void }) => Promise<{ success: boolean; error?: string }>;
  captureRokuScreenshot: (opts: {
    ip: string;
    password: string;
    waitAfterTriggerMs?: number;
  }) => Promise<{ success: boolean; imageBuffer?: Buffer; buffer?: Buffer; filename?: string; error?: string }>;
  ssdpDiscover: (opts?: { timeoutMs?: number }) => Promise<Array<Record<string, unknown>>>;
  subnetScan: (opts?: { concurrency?: number; timeoutMs?: number }) => Promise<Array<Record<string, unknown>>>;
  // Operations framework (canonical source of truth for device ops).
  findOp: (id: string) => RokuOp | undefined;
  runOpForHttp: (op: RokuOp, body: unknown) => Promise<{ status: number; body: Record<string, unknown> }>;
  ALL_OPS: ReadonlyArray<RokuOp>;
};

type RokuOp = {
  id: string;
  title: string;
  description: string;
  runIn: 'main' | 'renderer';
  destructive: boolean;
  inputSchema: Record<string, unknown>;
};

const ecpQueryDirect = rokuApi.query;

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

type PendingDrop = {
  resolve: (r: DropResult) => void;
  timer: NodeJS.Timeout;
};

type RaleResult = { ok: boolean; data?: unknown; error?: string };

type PendingRale = {
  resolve: (r: RaleResult) => void;
  timer: NodeJS.Timeout;
};

type FunctionsResult = {
  ok: boolean;
  status?: AppConnectorState['status'];
  functions?: AppConnectorState['functions'];
  error?: string;
};

type PendingFunctions = {
  resolve: (r: FunctionsResult) => void;
  timer: NodeJS.Timeout;
};

type ConnectResult = {
  ok: boolean;
  device?: { ip: string | null; serial: string | null };
  error?: string;
};

type PendingConnect = {
  resolve: (r: ConnectResult) => void;
  timer: NodeJS.Timeout;
};

type ToolResult = { ok: boolean; data?: unknown; error?: string };
type PendingTool = {
  resolve: (r: ToolResult) => void;
  timer: NodeJS.Timeout;
};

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
  IPC.McpBridgeRaleResult,
  IPC.McpBridgeFunctionsResult,
  IPC.McpBridgeToolResult,
  IPC.McpBridgeConnectResult,
  IPC.McpBridgeStoredPasswordResult,
];

const pendingDrops = new Map<string, PendingDrop>();
let dropCorrelationCounter = 0;

const pendingRale = new Map<string, PendingRale>();
let raleCorrelationCounter = 0;

const pendingFunctions = new Map<string, PendingFunctions>();
let functionsCorrelationCounter = 0;
/** Hard ceiling on a borrow-fetch — TrackerTask init can be slow. */
const FUNCTIONS_REQUEST_TIMEOUT_MS = 20000;

const pendingConnect = new Map<string, PendingConnect>();
let connectCorrelationCounter = 0;
/** Connects that involve real device handshakes can take a moment. */
const CONNECT_REQUEST_TIMEOUT_MS = 30000;

const pendingTool = new Map<string, PendingTool>();
let toolCorrelationCounter = 0;
/** Generic renderer tools inherit the same timeout as connect. */
const TOOL_REQUEST_TIMEOUT_MS = 30000;

type PendingStoredPassword = { resolve: (password: string | null) => void; timer: NodeJS.Timeout };
const pendingStoredPassword = new Map<string, PendingStoredPassword>();
let storedPasswordCorrelationCounter = 0;
const STORED_PASSWORD_REQUEST_TIMEOUT_MS = 3000;

/** Minimum gap between scan-devices calls to prevent LAN flooding by a looping agent. */
const SCAN_DEVICES_COOLDOWN_MS = 10000;
let lastScanDevicesAt = 0;

function serialForConnectedIp(ip: string): string | null {
  const row = connectedDevices().find((d) => d.ip === ip);
  if (row?.serial) return row.serial;
  if (state.selectedDevice?.ip === ip && state.selectedDevice.serial) return state.selectedDevice.serial;
  return null;
}

async function requestStoredDevPassword(serial: string): Promise<string | null> {
  const sender = getRendererSender();
  if (!sender) return null;
  const correlationId = `mcp-pw-${++storedPasswordCorrelationCounter}-${Date.now()}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingStoredPassword.delete(correlationId);
      resolve(null);
    }, STORED_PASSWORD_REQUEST_TIMEOUT_MS);
    pendingStoredPassword.set(correlationId, { resolve, timer });
    try {
      sender.send(IPC.McpBridgeStoredPasswordRequest, { correlationId, serial });
    } catch (e) {
      clearTimeout(timer);
      pendingStoredPassword.delete(correlationId);
      resolve(null);
    }
  });
}

/** Per-device "what is installed" stamp (RSG 2.0 or not), keyed like every other per-device setting; null = BrightScript-only. */
function recordRsgStamp(ip: string, zipPath: string | null): void {
  const { recordRsgAppInfo } = require('./rsg-project-detect') as typeof import('./rsg-project-detect');
  recordRsgAppInfo(ip, serialForConnectedIp(ip) ?? undefined, zipPath);
}

/**
 * `sideload` stamps the record inside its own install on every surface (sideloadPackageFile / sideloadToRelayDevice /
 * sideloadToRceInstance) and an RCE delete inside `runOpForRce`; a LAN / relay `delete_sideload` clears it here.
 */
function recordRsgStampForOp(opId: string, ip: string): void {
  if (opId !== 'delete_sideload') return;
  if (connectedDevices().some((d) => d.ip === ip && d.source === 'rce')) return;
  recordRsgStamp(ip, null);
}

const MISSING_PASSWORD_ERROR =
  'Missing `password`. Save the developer password for this device in Roku Dev Studio (device tab, verify with Remember checked), or pass `password` in the request.';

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
  install: (filePath: string) => Promise<unknown>
): Promise<{ status: number; body: Record<string, unknown> }> {
  const hasFilePath = typeof params.filePath === 'string' && params.filePath.trim() !== '';
  const hasBase64 = typeof params.contentBase64 === 'string' && params.contentBase64.trim() !== '';
  if (hasFilePath === hasBase64) {
    return {
      status: 400,
      body: {
        error: 'sideload requires exactly one of `filePath` (absolute path on the same machine as Roku Dev Studio) or `contentBase64` + `filename` (zip bytes encoded as base64).',
        code: 'invalid_arg'
      }
    };
  }
  let tempDir = '';
  let filePath = hasFilePath ? (params.filePath as string).trim() : '';
  if (hasBase64) {
    const bytes = Buffer.from((params.contentBase64 as string).trim(), 'base64');
    if (bytes.length === 0) {
      return { status: 400, body: { error: 'sideload `contentBase64` decoded to zero bytes.', code: 'invalid_arg' } };
    }
    const base = (typeof params.filename === 'string' ? params.filename : '')
      .replace(/\\/g, '/').split('/').pop()!.trim().replace(/[^A-Za-z0-9._\- ]+/g, '_').slice(0, 120);
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rds-sideload-'));
    filePath = path.join(tempDir, /\.(zip|pkg)$/i.test(base) ? base : 'agent-upload.zip');
    fs.writeFileSync(filePath, bytes);
  } else if (!fs.existsSync(filePath)) {
    return { status: 400, body: { error: `sideload \`filePath\` not found: ${filePath}`, code: 'invalid_arg' } };
  }
  try {
    approveSideloadPath(filePath);
    const result = ((await install(filePath)) ?? {}) as { success?: boolean; error?: string; authFailed?: boolean };
    if (result.success === false) return opFailure(result, 'Sideload failed.');
    return { status: 200, body: { ...result } };
  } finally {
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

/**
 * `launch_app`: should this launch carry `inspect=true` (and main attach the TypeScript Debugger)? The agent's own
 * choice wins — `inspect: true` on the op, or an `inspect` launch param either way; otherwise a `dev` launch follows
 * the app's rule (`devLaunchInspect`: TS flag on + a known RSG 2.0 dev app), exactly like the Dev App tab's Launch.
 * `serial` is the device's identity for those records (relay devices: `resolveRemoteDeviceSerial`).
 */
function launchInspectFor(params: Record<string, unknown>, ip: string, serial?: string): { inspect: boolean; serial?: string } {
  if (params.inspect === true) return { inspect: true, serial };
  const launchParams = params.params;
  const agentChose = !!launchParams && typeof launchParams === 'object' && 'inspect' in launchParams;
  if (params.appId !== 'dev' || agentChose) return { inspect: false, serial };
  return devLaunchInspect(ip, serial);
}

/**
 * When the MCP agent omits `password`, use the value remembered in the
 * renderer for this device's serial (same storage as the device panel).
 */
async function fillPasswordFromDevStudioIfNeeded(opId: string, params: Record<string, unknown>): Promise<void> {
  if (opId !== 'screenshot' && opId !== 'sideload' && opId !== 'delete_sideload') return;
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

async function runFunctionsFetch(target: TargetRef | null): Promise<FunctionsResult> {
  const sender = getRendererSender();
  if (!sender) {
    return { ok: false, error: 'No active Roku Dev Studio window to fetch functions.' };
  }
  const correlationId = `mcp-fn-${++functionsCorrelationCounter}-${Date.now()}`;
  return new Promise<FunctionsResult>((resolve) => {
    const timer = setTimeout(() => {
      pendingFunctions.delete(correlationId);
      resolve({ ok: false, error: 'Timed out waiting for App Connector fetch.' });
    }, FUNCTIONS_REQUEST_TIMEOUT_MS);
    pendingFunctions.set(correlationId, { resolve, timer });
    try {
      sender.send(IPC.McpBridgeFunctionsRequest, { correlationId, ...(target || {}) });
    } catch (e) {
      clearTimeout(timer);
      pendingFunctions.delete(correlationId);
      resolve({ ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  });
}

/**
 * Generic round-trip for renderer-owned tools: RALE writes (full surface),
 * App Connector connect/disconnect, telnet send. The renderer dispatches by
 * tool name and returns { ok, data?, error? }.
 */
async function runRendererTool(
  tool: string,
  args: unknown,
  target: TargetRef | null,
  timeoutMs = TOOL_REQUEST_TIMEOUT_MS
): Promise<ToolResult> {
  const sender = getRendererSender();
  if (!sender) {
    return { ok: false, error: 'No active Roku Dev Studio window to run the tool.' };
  }
  const correlationId = `mcp-tool-${++toolCorrelationCounter}-${Date.now()}`;
  return new Promise<ToolResult>((resolve) => {
    const timer = setTimeout(() => {
      pendingTool.delete(correlationId);
      resolve({ ok: false, error: `Timed out running renderer tool "${tool}".` });
    }, timeoutMs);
    pendingTool.set(correlationId, { resolve, timer });
    try {
      sender.send(IPC.McpBridgeToolRequest, { correlationId, tool, args, ...(target || {}) });
    } catch (e) {
      clearTimeout(timer);
      pendingTool.delete(correlationId);
      resolve({ ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  });
}

/**
 * Settings → Action Scripts → "Let AI Agents Run Action Scripts". Read from disk per call (a few
 * KB of JSON) so a Save in the Settings window applies to the very next tool call.
 */
function isAgentRunEnabled(): boolean {
  try {
    return loadSettings()[ACTION_SCRIPTS_AGENT_RUN_KEY] === true;
  } catch {
    return false;
  }
}

/**
 * Broadcast an agent-initiated action to the renderer for toast surfacing.
 * Non-blocking; agent proceeds while the user sees it.
 */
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
        const ts = launchInspectFor(params, ip);
        const launchParams: Record<string, string> = {
          ...(params.params && typeof params.params === 'object' ? (params.params as Record<string, string>) : {}),
          ...(ts.inspect ? { inspect: 'true' } : {})
        };
        const query = Object.keys(launchParams).length ? new URLSearchParams(launchParams).toString() : undefined;
        const r = await client.launch(appId, query);
        if (ts.inspect) void attachTsDebuggerWhenUp(ip);
        return { status: 200, body: { ...r } };
      }
      case 'ecp_query':
        return { status: 200, body: { ...(await client.query(endpoint)) } };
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
        const password = typeof params.password === 'string' ? params.password.trim() : '';
        if (!password) return { status: 400, body: { error: MISSING_PASSWORD_ERROR, code: 'invalid_arg' } };
        if (opId === 'delete_sideload') {
          const result = await rceDeleteSideload({ instanceApiUrl, rceToken: token, devPassword: password });
          if (!result.success) return opFailure(result, 'Delete failed.');
          recordRsgStamp(ip, null);
          return { status: 200, body: { ...result } };
        }
        return withSideloadFile(params, (filePath) =>
          sideloadToRceInstance({ instanceApiUrl, token, ip, filePath, password, remoteDebug: params.remoteDebug === true }));
      }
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
  if (!password && (opId === 'screenshot' || opId === 'sideload' || opId === 'delete_sideload')) {
    return { status: 400, body: { error: MISSING_PASSWORD_ERROR, code: 'invalid_arg' } };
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
      const { inspect } = launchInspectFor(params, ip, resolveRemoteDeviceSerial(ip));
      return wrap(await remoteHttpRequest(serverUrl, route(`/launch/${appId}`), 'POST', { params: params.params, ...(inspect ? { inspect: true } : {}) }));
    }
    case 'ecp_query':
      return wrap(await remoteHttpRequest(serverUrl, route(str('endpoint'))));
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
    case 'delete_sideload':
      return wrap(await remoteHttpRequest(serverUrl, route('/delete-sideload'), 'POST', { password }));
    case 'sideload':
      // The Dev App tab's relay install (debug flags, RSG record, reattach) — not a bare upload.
      return withSideloadFile(params, (filePath) =>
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
    const password = typeof params.password === 'string' ? params.password.trim() : '';
    if (!password) return { status: 400, body: { error: MISSING_PASSWORD_ERROR, code: 'invalid_arg' } };
    return withSideloadFile(params, (filePath) =>
      sideloadPackageFile({ ip, filePath, password, remoteDebug: params.remoteDebug === true, serial: serialForConnectedIp(ip) ?? undefined }));
  }
  const ts = opId === 'launch_app' ? launchInspectFor(params, ip) : { inspect: false, serial: undefined };
  if (ts.inspect) params.params = { ...(params.params as Record<string, string> | undefined), inspect: 'true' };
  const result = await rokuApi.runOpForHttp(op, params);
  if (ts.inspect && result.status >= 200 && result.status < 300) void attachTsDebuggerWhenUp(ip, ts.serial);
  return result;
}

async function runConnectDevice(target: TargetRef): Promise<ConnectResult> {
  const sender = getRendererSender();
  if (!sender) {
    return { ok: false, error: 'No active Roku Dev Studio window to connect a device.' };
  }
  if (!target.targetSerial && !target.targetIp) {
    return { ok: false, error: 'connect_device requires a `device` (IP or serial).' };
  }
  const correlationId = `mcp-connect-${++connectCorrelationCounter}-${Date.now()}`;
  return new Promise<ConnectResult>((resolve) => {
    const timer = setTimeout(() => {
      pendingConnect.delete(correlationId);
      resolve({ ok: false, error: 'Timed out waiting for device connect.' });
    }, CONNECT_REQUEST_TIMEOUT_MS);
    pendingConnect.set(correlationId, { resolve, timer });
    try {
      sender.send(IPC.McpBridgeConnectRequest, { correlationId, ...target });
    } catch (e) {
      clearTimeout(timer);
      pendingConnect.delete(correlationId);
      resolve({ ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  });
}

async function runRaleCommand(command: string, args: unknown, target: TargetRef | null): Promise<RaleResult> {
  const sender = getRendererSender();
  if (!sender) {
    return { ok: false, error: 'No active Roku Dev Studio window to handle the request.' };
  }
  const correlationId = `mcp-rale-${++raleCorrelationCounter}-${Date.now()}`;
  return new Promise<RaleResult>((resolve) => {
    const timer = setTimeout(() => {
      pendingRale.delete(correlationId);
      resolve({ ok: false, error: 'Timed out waiting for renderer to ack the RALE command.' });
    }, DROP_REQUEST_TIMEOUT_MS);
    pendingRale.set(correlationId, { resolve, timer });
    try {
      sender.send(IPC.McpBridgeRaleRequest, { correlationId, command, args, ...(target || {}) });
    } catch (e) {
      clearTimeout(timer);
      pendingRale.delete(correlationId);
      resolve({ ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  });
}

async function handleDropScript(payload: unknown): Promise<DropResult> {
  const sender = getRendererSender();
  if (!sender) {
    return { ok: false, error: 'No active Roku Dev Studio window to receive the script.' };
  }
  const body = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const script = body.script ?? null;
  if (script == null) return { ok: false, error: 'Missing `script` in request body.' };
  const target = resolveTarget(typeof body.device === 'string' ? body.device : undefined);

  const correlationId = `mcp-drop-${++dropCorrelationCounter}-${Date.now()}`;
  return new Promise<DropResult>((resolve) => {
    const timer = setTimeout(() => {
      pendingDrops.delete(correlationId);
      resolve({ ok: false, error: 'Timed out waiting for renderer to ack the drop.' });
    }, DROP_REQUEST_TIMEOUT_MS);
    pendingDrops.set(correlationId, { resolve, timer });
    try {
      sender.send(IPC.McpBridgeDropScript, { correlationId, script, ...(target || {}) });
    } catch (e) {
      clearTimeout(timer);
      pendingDrops.delete(correlationId);
      resolve({ ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  });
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
const ALIAS_AUDIT_MAP: Record<string, { op: string; destructive: boolean }> = {
  '/keypress': { op: 'keypress', destructive: false },
  '/launch': { op: 'launch_app', destructive: false },
  '/input-text': { op: 'input_text', destructive: false },
  '/deep-link': { op: 'deep_link', destructive: false },
  '/ecp-query': { op: 'ecp_query', destructive: false },
  '/ecp-post': { op: 'ecp_post', destructive: true },
  '/test-connection': { op: 'test_connection', destructive: false },
  '/sideload': { op: 'sideload', destructive: true },
  '/delete-sideload': { op: 'delete_sideload', destructive: true },
  '/screenshot': { op: 'screenshot', destructive: true },
  '/scan-devices': { op: 'scan_devices', destructive: false },
  '/get-app-icon': { op: 'get_app_icon', destructive: false },
  '/rale/get-node-by-id': { op: 'rale_get_node_by_id', destructive: false },
  '/decode-stack-trace': { op: 'decode_stack_trace', destructive: false }
};

function seedAuditFromPath(audit: AuditDraft, method: string, pathname: string): void {
  if (method === 'GET') {
    if (pathname === '/app-connector/functions') {
      audit.enabled = true;
      audit.op = 'list_app_connector_functions';
      audit.destructive = false;
    }
    return;
  }
  if (method !== 'POST') return;
  if (pathname.startsWith('/op/')) {
    const opId = pathname.slice('/op/'.length);
    const op = rokuApi.findOp(opId);
    audit.enabled = true;
    audit.op = opId;
    audit.destructive = op ? op.destructive : true;
    return;
  }
  if (pathname === '/tool') {
    // `op` is refined to `tool:<name>` later when the body is parsed.
    audit.enabled = true;
    audit.op = 'tool';
    audit.destructive = true;
    return;
  }
  if (pathname === '/connect-device') {
    audit.enabled = true;
    audit.op = 'connect_device';
    audit.destructive = false;
    return;
  }
  if (pathname === '/builder/drop-script') {
    audit.enabled = true;
    audit.op = 'send_script_to_builder';
    audit.destructive = true;
    return;
  }
  if (pathname.startsWith('/ts-debugger/')) {
    // TypeScript (Hermes CDP) debugger verbs: reads observe; attach/detach/pause/step/evaluate change state
    // or run arbitrary JavaScript in the app, so those are destructive.
    const verb = pathname.slice('/ts-debugger/'.length);
    const readOnly = new Set(['status', 'console', 'errors']);
    audit.enabled = true;
    audit.op = `ts-debugger:${verb}`;
    audit.destructive = !readOnly.has(verb);
    return;
  }
  if (pathname.startsWith('/debugger/')) {
    // Audit every debugger verb — the handler already fills params + device. Read-only
    // verbs just observe; everything else changes device/session state, and `evaluate`
    // runs arbitrary BrightScript in the halted frame, so those are destructive.
    const verb = pathname.slice('/debugger/'.length);
    const readOnly = new Set(['status', 'wait-for-stop', 'callstack', 'variables', 'list-breakpoints']);
    audit.enabled = true;
    audit.op = `debugger:${verb}`;
    audit.destructive = !readOnly.has(verb);
    return;
  }
  const m = ALIAS_AUDIT_MAP[pathname];
  if (m) {
    audit.enabled = true;
    audit.op = m.op;
    audit.destructive = m.destructive;
  }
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

/** The slice of `TsDebugSessionController` the TS verbs drive. Local + RCE devices pass main's own controller;
 *  a relay device passes `relayTsDebugDriver` (its session is relay-hosted — 9999 is single-client and the relay
 *  server runs the same controller, so the desktop never dials a relay device's port itself). */
type TsDebugDriver = {
  [K in 'attach' | 'detach' | 'status' | 'evaluate' | 'console' | 'errors' | 'pause' | 'resume' | 'stepIn' | 'stepOut' | 'stepOver' | 'heapSnapshot']: (
    ...args: Parameters<TsDebugSessionController[K]>
  ) => ReturnType<TsDebugSessionController[K]> | Promise<Awaited<ReturnType<TsDebugSessionController[K]>>>;
};

/** Forward each verb to the relay's `/device/<ip>/ts-debugger/*` routes (`{ success, data?, error? }` envelope;
 *  the heap snapshot streams raw JSON and is saved into Downloads exactly like the local verb). */
function relayTsDebugDriver(serverUrl: string): TsDebugDriver {
  const route = (ip: string, sub: string): string => `/device/${encodeURIComponent(ip)}/ts-debugger/${sub}`;
  // `any`: wire data serialized by the relay's own controller — the same shapes the local driver returns.
  const call = async (ip: string, sub: string, method: 'GET' | 'POST', body: Record<string, unknown> | null = null, timeout?: number): Promise<any> => {
    const r = (await remoteHttpRequest(serverUrl, route(ip, sub), method, body, timeout)) as { success?: boolean; data?: unknown; error?: string } | null;
    if (!r?.success) throw new Error(r?.error || 'Request failed.');
    return r.data;
  };
  // The relay has no developer project, so its controller reports `sourceMap: null` and leaves frames undecoded.
  // Decode with the desktop's own per-device map — what the window does through `IPC.TsDecodeFrames`.
  const decodeFrames = <T extends DecodedCallFrame>(d: SourceMapDecoder, frames: T[]): T[] =>
    frames.map((f) => (f.original ? f : { ...f, original: d.decode(f) }));
  const decodeStatus = (ip: string, st: TsDebuggerStatus): TsDebuggerStatus => {
    const d = resolveLocalDecoder(ip, serialForConnectedIp(ip) ?? undefined);
    if (!d) return st;
    return { ...st, sourceMap: st.sourceMap ?? d.mapPath, ...(st.callFrames ? { callFrames: decodeFrames(d, st.callFrames) } : {}) };
  };
  const decodeErrors = (ip: string, errors: TsExceptionLine[]): TsExceptionLine[] => {
    const d = resolveLocalDecoder(ip, serialForConnectedIp(ip) ?? undefined);
    return d ? errors.map((e) => ({ ...e, frames: decodeFrames(d, e.frames) })) : errors;
  };
  return {
    attach: async (ip) => decodeStatus(ip, await call(ip, 'attach', 'POST', {}, 30_000)),
    detach: (ip) => call(ip, 'detach', 'POST', {}),
    status: async (ip) => decodeStatus(ip, await call(ip, 'status', 'GET')),
    evaluate: (ip, expression, frameIndex) => call(ip, 'evaluate', 'POST', { expression, frameIndex }),
    console: (ip, afterCursor) => call(ip, 'console', 'POST', { afterCursor }),
    errors: async (ip) => decodeErrors(ip, await call(ip, 'errors', 'GET')),
    pause: (ip) => call(ip, 'pause', 'POST', {}),
    resume: (ip) => call(ip, 'continue', 'POST', {}),
    stepOver: (ip) => call(ip, 'step', 'POST', { kind: 'over' }),
    stepIn: (ip) => call(ip, 'step', 'POST', { kind: 'in' }),
    stepOut: (ip) => call(ip, 'step', 'POST', { kind: 'out' }),
    heapSnapshot: async (ip) => {
      const target = getTsDebugSessionController().defaultHeapSnapshotPath(ip);
      return { path: target, bytes: await streamRemoteTsHeapSnapshot(serverUrl, ip, target) };
    }
  };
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
      const r = await c.heapSnapshot(ip);
      notifyAgentAction({ level: 'info', summary: `AI agent saved a Hermes heap snapshot from ${deviceLabel(ip)}`, ip });
      return { data: { ip, ...r } };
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
    case 'pause':
      await c.pause(ip);
      return { data: await c.status(ip) };
    case 'continue':
      await c.resume(ip);
      return { data: await c.status(ip) };
    case 'step': {
      const kind = typeof body.kind === 'string' ? body.kind : 'over';
      if (kind === 'in') await c.stepIn(ip);
      else if (kind === 'out') await c.stepOut(ip);
      else await c.stepOver(ip);
      return { data: await c.status(ip) };
    }
    default:
      return { unknownVerb: true };
  }
}

/** The slice of `DebugSessionController` the BrightScript verbs drive — same shape as `TsDebugDriver`. Local + RCE
 *  devices pass `localBrsDebugDriver` (main's controller); a relay device passes `relayBrsDebugDriver` (its session is
 *  relay-hosted — 8081 is single-client and the Console attached through the relay, so a second session from here
 *  would either fight it or report "not attached"). The controller's sync reads (`status`/`getStop`/`getBreakpoints`)
 *  become async over HTTP, so the verbs `await` all of them. */
type BrsDebugDriver = {
  [K in 'attach' | 'detach' | 'status' | 'getStop' | 'getBreakpoints' | 'continue' | 'pause' | 'stepOver' | 'stepIn' | 'stepOut'
    | 'stackTrace' | 'variables' | 'execute' | 'addBreakpoints' | 'removeBreakpointsByLocation' | 'setExceptionBreakpoints']: (
    ...args: Parameters<DebugSessionController[K]>
  ) => ReturnType<DebugSessionController[K]> | Promise<Awaited<ReturnType<DebugSessionController[K]>>>;
};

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
function relayBrsDebugDriver(serverUrl: string): BrsDebugDriver {
  const route = (ip: string, sub: string): string => `/device/${encodeURIComponent(ip)}/debugger/${sub}`;
  // `any`: wire data serialized by the relay's own controller — the same shapes the local driver returns.
  const call = async (ip: string, sub: string, method: 'GET' | 'POST', body: Record<string, unknown> | null = null, timeout?: number): Promise<any> => {
    const r = (await remoteHttpRequest(serverUrl, route(ip, sub), method, body, timeout)) as { success?: boolean; data?: unknown; error?: string } | null;
    if (!r?.success) throw new Error(r?.error || 'Request failed.');
    return r.data;
  };
  // An unknown route on the relay is `sendError(res, 'Not Found', 404)` → `call` throws exactly that message.
  const isMissingRoute = (e: unknown): boolean => e instanceof Error && /not found/i.test(e.message);
  return {
    // Same `{ ok, error? }` contract as the controller's attach; 25 s matches the Console's own relay attach timeout.
    attach: (ip) => call(ip, 'attach', 'POST', {}, 25_000).then(() => ({ ok: true }), (e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : String(e) })),
    detach: (ip) => call(ip, 'detach', 'POST', {}),
    status: (ip) => call(ip, 'status', 'GET'),
    // `data: null` until the relay controller retains a snapshot (same as the local `getStop`), so
    // wait-for-stop keeps polling. Older relay (no route) → the on-demand partial stop.
    getStop: (ip) => call(ip, 'stop', 'GET').catch(async (e: unknown) => {
      if (!isMissingRoute(e)) throw e;
      return {
        ip,
        stackFrames: await call(ip, 'stack-trace', 'POST', {}).catch(() => undefined),
        variables: await call(ip, 'variables', 'POST', {}).catch(() => undefined),
        partial: true
      };
    }),
    getBreakpoints: (ip) => call(ip, 'breakpoints', 'GET').catch((e: unknown) => {
      if (!isMissingRoute(e)) throw e;
      throw new Error('Breakpoint listing is not available on this RDS Relay server — it predates GET /device/:ip/debugger/breakpoints; update the relay. debugger_set_breakpoints / debugger_remove_breakpoints return the affected entries.');
    }),
    continue: (ip) => call(ip, 'continue', 'POST', {}),
    pause: (ip) => call(ip, 'pause', 'POST', {}),
    stepOver: (ip, threadIndex) => call(ip, 'step-over', 'POST', { threadIndex }),
    stepIn: (ip, threadIndex) => call(ip, 'step-in', 'POST', { threadIndex }),
    stepOut: (ip, threadIndex) => call(ip, 'step-out', 'POST', { threadIndex }),
    stackTrace: (ip, threadIndex) => call(ip, 'stack-trace', 'POST', { threadIndex }),
    variables: (ip, opts) => call(ip, 'variables', 'POST', { ...opts }),
    execute: (ip, sourceCode, opts) => call(ip, 'execute', 'POST', { sourceCode, ...opts }),
    addBreakpoints: (ip, breakpoints) => call(ip, 'add-breakpoints', 'POST', { breakpoints }),
    removeBreakpointsByLocation: (ip, locations) => call(ip, 'remove-breakpoints-by-location', 'POST', { locations }),
    setExceptionBreakpoints: (ip, filters) => call(ip, 'set-exception-breakpoints', 'POST', { filters })
  };
}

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
    case 'variables':
      return {
        data: {
          variables: await controller.variables(ip, {
            threadIndex: num(body.threadIndex),
            stackFrameIndex: num(body.stackFrameIndex),
            variablePath: Array.isArray(body.variablePath) ? (body.variablePath as string[]) : undefined
          })
        }
      };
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
  // `mcp-rate-limit.ts`; read-state GETs and `/scan-devices` (own cooldown)
  // return null and bypass this check.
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
    sendJson(res, 200, state.selectedDevice);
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
      devices: state.knownDevices,
      observedAt: state.knownDevicesObservedAt,
      selectedSerial: state.selectedDevice?.serial || null
    });
    return;
  }

  if (method === 'POST' && pathname === '/ecp-query') {
    let body: { endpoint?: unknown; device?: unknown };
    try {
      body = (await readJsonBody(req)) as { endpoint?: unknown; device?: unknown };
    } catch (e) {
      sendJson(res, 400, { error: e instanceof Error ? e.message : 'Invalid JSON body' });
      return;
    }
    audit.params = body;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    if (!endpoint) {
      sendJson(res, 400, { error: 'Missing required `endpoint`.' });
      return;
    }
    const target = resolveTarget(typeof body.device === 'string' ? body.device : undefined);
    let ip: string | null = null;
    if (target) {
      if (!isTargetReachable(target)) {
        sendJson(res, 409, notReachableError(target));
        return;
      }
      // Find the connected entry with matching serial or ip to get its IP.
      const match = connectedDevices().find(
        (d) =>
          (target.targetSerial && d.serial === target.targetSerial) ||
          (target.targetIp && d.ip === target.targetIp)
      );
      ip = match?.ip || null;
    } else {
      ip = state.selectedDevice?.ip || null;
    }
    if (!ip) {
      sendJson(res, 409, {
        error:
          'No device specified and none is currently selected in Dev Studio. Pass `device` or open a device tab.'
      });
      return;
    }
    audit.device = ip;
    try {
      // RCE has no ip:8060 and a relay device's LAN may be unroutable — same per-device routing as
      // `/op/ecp_query` (query_app_ui lands here).
      const routed = (await runOpForRce('ecp_query', { ip, endpoint })) ?? (await runOpForRemote('ecp_query', { ip, endpoint }));
      if (routed && routed.status >= 400) {
        sendJson(res, routed.status, routed.body);
        return;
      }
      const result = routed ? routed.body : await ecpQueryDirect(ip, endpoint);
      sendJson(res, 200, { ip, endpoint, result });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      sendJson(res, 502, { error: `ECP query failed: ${msg}`, ip, endpoint });
    }
    return;
  }

  if (method === 'POST' && pathname === '/rale/get-node-by-id') {
    let body: { path?: unknown; id?: unknown; device?: unknown };
    try {
      body = (await readJsonBody(req)) as { path?: unknown; id?: unknown; device?: unknown };
    } catch (e) {
      sendJson(res, 400, { error: e instanceof Error ? e.message : 'Invalid JSON body' });
      return;
    }
    audit.params = body;
    const idStr = typeof body.id === 'string' ? body.id.trim() : '';
    if (!idStr) {
      sendJson(res, 400, { error: 'Missing required `id`.' });
      return;
    }
    const target = resolveTarget(typeof body.device === 'string' ? body.device : undefined);
    audit.device = resolveIp(target);
    if (target && !isTargetReachable(target)) {
      sendJson(res, 409, notReachableError(target));
      return;
    }
    const args = { path: Array.isArray(body.path) ? body.path : [], id: idStr };
    const result = await runRaleCommand('getNodeById', args, target);
    if (result.ok) sendJson(res, 200, result.data);
    else sendJson(res, 502, { error: result.error || 'RALE command failed' });
    return;
  }

  // ============================================================
  // Main-direct device control endpoints. All accept an optional
  // `device` (IP or serial) in the body; fall back to focused device.
  // ============================================================

  if (method === 'POST' && pathname === '/keypress') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    const key = typeof body.key === 'string' ? body.key.trim() : '';
    if (!key) {
      sendJson(res, 400, { error: 'Missing required `key`.' });
      return;
    }
    const ctx = resolveIpForConnectedDevice(res, body);
    if (!ctx) return;
    const { ip } = ctx;
    audit.device = ip;
    try {
      const result = await rokuApi.keypress(ip, key);
      sendJson(res, 200, { ip, key, result });
    } catch (e) {
      sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }

  if (method === 'POST' && pathname === '/launch') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    const appId = typeof body.appId === 'string' ? body.appId.trim() : '';
    if (!appId) return void sendJson(res, 400, { error: 'Missing required `appId`.' });
    const ctx = resolveIpForConnectedDevice(res, body, 'No device selected.');
    if (!ctx) return;
    const { ip } = ctx;
    audit.device = ip;
    const params =
      body.params && typeof body.params === 'object' && !Array.isArray(body.params)
        ? (body.params as Record<string, string>)
        : undefined;
    try {
      const result = await rokuApi.launch(ip, appId, params);
      notifyAgentAction({
        level: 'info',
        summary: `AI agent launched app \`${appId}\` on ${deviceLabel(ip)}`,
        ip
      });
      sendJson(res, 200, { ip, appId, result });
    } catch (e) {
      sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }

  if (method === 'POST' && pathname === '/input-text') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    const text = typeof body.text === 'string' ? body.text : '';
    if (!text) return void sendJson(res, 400, { error: 'Missing required `text`.' });
    const ctx = resolveIpForConnectedDevice(res, body, 'No device selected.');
    if (!ctx) return;
    const { ip } = ctx;
    audit.device = ip;
    try {
      const result = await rokuApi.inputText(ip, text);
      sendJson(res, 200, { ip, result });
    } catch (e) {
      sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }

  if (method === 'POST' && pathname === '/deep-link') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    const appId = typeof body.appId === 'string' ? body.appId.trim() : '';
    if (!appId) return void sendJson(res, 400, { error: 'Missing required `appId`.' });
    const contentId = typeof body.contentId === 'string' ? body.contentId : undefined;
    const mediaType = typeof body.mediaType === 'string' ? body.mediaType : undefined;
    const ctx = resolveIpForConnectedDevice(res, body, 'No device selected.');
    if (!ctx) return;
    const { ip } = ctx;
    audit.device = ip;
    try {
      const result = await rokuApi.deeplink(ip, appId, contentId, mediaType);
      notifyAgentAction({
        level: 'info',
        summary: `AI agent deep-linked \`${appId}\` on ${deviceLabel(ip)}`,
        ip
      });
      sendJson(res, 200, { ip, appId, contentId, mediaType, result });
    } catch (e) {
      sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }

  if (method === 'POST' && pathname === '/ecp-post') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    if (!endpoint) return void sendJson(res, 400, { error: 'Missing required `endpoint`.' });
    const ctx = resolveIpForConnectedDevice(res, body, 'No device selected.');
    if (!ctx) return;
    const { ip } = ctx;
    audit.device = ip;
    try {
      const result = await rokuApi.post(ip, endpoint);
      notifyAgentAction({
        level: 'destructive',
        summary: `AI agent POSTed \`${endpoint}\` to ${deviceLabel(ip)}`,
        ip
      });
      sendJson(res, 200, { ip, endpoint, result });
    } catch (e) {
      sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }

  if (method === 'POST' && pathname === '/test-connection') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    const ip = typeof body.ip === 'string' ? body.ip.trim() : '';
    if (!ip) return void sendJson(res, 400, { error: 'Missing required `ip`.' });
    audit.device = ip;
    try {
      const result = await rokuApi.testConnection(ip);
      sendJson(res, 200, { ip, result });
    } catch (e) {
      sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }

  if (method === 'POST' && pathname === '/sideload') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    const filePath = typeof body.filePath === 'string' ? body.filePath.trim() : '';
    if (!filePath) return void sendJson(res, 400, { error: 'Missing required `filePath`.' });
    const ctx = resolveIpForConnectedDevice(res, body, 'No device selected.');
    if (!ctx) return;
    const { ip } = ctx;
    audit.device = ip;
    const params: Record<string, unknown> = {
      ip,
      filePath,
      password: typeof body.password === 'string' ? body.password : ''
    };
    await fillPasswordFromDevStudioIfNeeded('sideload', params);
    const password = typeof params.password === 'string' ? params.password.trim() : '';
    if (!password) {
      return void sendJson(res, 400, {
        error:
          'Missing `password` and no remembered Dev Password for this device. Save it in the device panel (Remember) or pass `password`.'
      });
    }
    try {
      const result = await rokuApi.sideloadChannel({ ip, filePath, password });
      if (result.success) recordRsgStamp(ip, filePath);
      notifyAgentAction({
        level: 'destructive',
        summary: `AI agent sideloaded \`${path.basename(filePath)}\` on ${deviceLabel(ip)}`,
        ip
      });
      sendJson(res, result.success ? 200 : 502, { ip, filePath, ...result });
    } catch (e) {
      sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }

  if (method === 'POST' && pathname === '/delete-sideload') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    const ctx = resolveIpForConnectedDevice(res, body, 'No device selected.');
    if (!ctx) return;
    const { ip } = ctx;
    audit.device = ip;
    const params: Record<string, unknown> = { ip, password: typeof body.password === 'string' ? body.password : '' };
    await fillPasswordFromDevStudioIfNeeded('delete_sideload', params);
    const password = typeof params.password === 'string' ? params.password.trim() : '';
    if (!password) {
      return void sendJson(res, 400, {
        error:
          'Missing `password` and no remembered Dev Password for this device. Save it in the device panel (Remember) or pass `password`.'
      });
    }
    try {
      const result = await rokuApi.deleteSideload({ ip, password });
      notifyAgentAction({
        level: 'destructive',
        summary: `AI agent removed the sideloaded channel on ${deviceLabel(ip)}`,
        ip
      });
      sendJson(res, result.success ? 200 : 502, { ip, ...result });
    } catch (e) {
      sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }

  if (method === 'POST' && pathname === '/screenshot') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    const ctx = resolveIpForConnectedDevice(res, body, 'No device selected.');
    if (!ctx) return;
    const { ip } = ctx;
    audit.device = ip;
    const params: Record<string, unknown> = { ip, password: typeof body.password === 'string' ? body.password : '' };
    await fillPasswordFromDevStudioIfNeeded('screenshot', params);
    const password = typeof params.password === 'string' ? params.password.trim() : '';
    if (!password) {
      return void sendJson(res, 400, {
        error:
          'Missing `password` and no remembered Dev Password for this device. Save it in the device panel (Remember) or pass `password`.'
      });
    }
    const waitAfterTriggerMs =
      typeof body.waitAfterTriggerMs === 'number' ? body.waitAfterTriggerMs : undefined;
    const returnImageBase64 = body.returnImageBase64 !== false;
    try {
      const result = await rokuApi.captureRokuScreenshot({ ip, password, waitAfterTriggerMs });
      const imageBuf =
        result && typeof result === 'object' && 'imageBuffer' in result && Buffer.isBuffer((result as { imageBuffer: Buffer }).imageBuffer)
          ? (result as { imageBuffer: Buffer }).imageBuffer
          : 'buffer' in (result as object) && Buffer.isBuffer((result as { buffer: Buffer }).buffer)
            ? (result as { buffer: Buffer }).buffer
            : null;
      const bufBytes = imageBuf ? imageBuf.length : 0;
      notifyAgentAction({
        level: 'info',
        summary: `AI agent captured a screenshot from ${deviceLabel(ip)}`,
        ip
      });
      const payload: Record<string, unknown> = {
        ip,
        success: result.success,
        filename: result.filename || 'dev.jpg',
        bytes: bufBytes,
        imageMimeType: 'image/jpeg',
        error: result.error
      };
      if (returnImageBase64 && result.success && imageBuf) {
        payload.imageBase64 = imageBuf.toString('base64');
      }
      if (result.success && imageBuf) {
        // Mirror to the renderer's device-tab screenshot pane regardless of
        // whether the agent asked for base64 in the response.
        notifyAgentScreenshot({
          ip,
          dataUrl: `data:image/jpeg;base64,${imageBuf.toString('base64')}`,
          filename: (result.filename as string) || 'dev.jpg',
          bytes: bufBytes,
          mimeType: 'image/jpeg'
        });
      }
      sendJson(res, result.success ? 200 : 502, payload);
    } catch (e) {
      sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }

  if (method === 'POST' && pathname === '/scan-devices') {
    const now = Date.now();
    const msSinceLast = now - lastScanDevicesAt;
    if (lastScanDevicesAt > 0 && msSinceLast < SCAN_DEVICES_COOLDOWN_MS) {
      sendJson(res, 429, {
        error: `scan_devices is rate-limited. Wait ${Math.ceil((SCAN_DEVICES_COOLDOWN_MS - msSinceLast) / 1000)}s before retrying.`,
        retryAfterMs: SCAN_DEVICES_COOLDOWN_MS - msSinceLast
      });
      return;
    }
    lastScanDevicesAt = now;
    const body = (await readJsonBody(req).catch(() => ({}))) as {
      includeSubnetScan?: unknown;
      timeoutMs?: unknown;
    };
    audit.params = body;
    const wantSubnet = !!body.includeSubnetScan;
    const timeoutMs = typeof body.timeoutMs === 'number' ? body.timeoutMs : 4000;
    try {
      const ssdp = await rokuApi.ssdpDiscover({ timeoutMs });
      const subnet = wantSubnet ? await rokuApi.subnetScan({ timeoutMs }) : [];
      sendJson(res, 200, { ssdp, subnet });
    } catch (e) {
      sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }

  if (method === 'POST' && pathname === '/get-app-icon') {
    const body = await readJsonLoose(req);
    if (!send400IfJsonErr(res, body)) return;
    audit.params = body;
    const appId = typeof body.appId === 'string' ? body.appId.trim() : '';
    if (!appId) return void sendJson(res, 400, { error: 'Missing required `appId`.' });
    const ctx = resolveIpForConnectedDevice(res, body, 'No device selected.');
    if (!ctx) return;
    const { ip } = ctx;
    audit.device = ip;
    try {
      const result = await rokuApi.getIcon(ip, appId);
      sendJson(res, 200, { ip, appId, result });
    } catch (e) {
      sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }

  // ============================================================
  // Renderer-routed generic tools (RALE writes, telnet, App Connector).
  // ============================================================

  // ============================================================
  // Generic op-descriptor endpoint. Single handler for every main-direct
  // op; transports (MCP tools, future remote server) POST here with the
  // op id as the path segment and the op's params in the body. Replaces
  // the per-op routes (/keypress, /launch, ...) which are kept as
  // back-compat aliases above.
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
    if (result.status >= 200 && result.status < 300 && typeof params.ip === 'string') recordRsgStampForOp(opId, params.ip);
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
    } else if (result.status >= 200 && result.status < 300 && !op.destructive) {
      // Silent for read-only; no toast.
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
      // Renderer-routed tools are generally destructive (rale writes, telnet
      // send, app connector control). Toast them after success — except the
      // run-status poll, which an agent calls every few seconds.
      if (tool !== 'get_action_script_run') {
        notifyAgentAction({
          level: 'destructive',
          summary: `AI agent ran \`${tool}\` on ${deviceLabel(resolveIp(target))}`,
          ip: resolveIp(target)
        });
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

  if (method === 'GET' && pathname === '/health') {
    sendJson(res, 200, { ok: true, pid: process.pid, actionScriptAgentRun: isAgentRunEnabled() });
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
    rsg2: d.rsg2 == null ? undefined : !!d.rsg2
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
    IPC.McpBridgeRaleResult,
    (_event, payload: { correlationId?: string; ok?: boolean; data?: unknown; error?: string }) => {
      completeCorrelation(pendingRale, payload?.correlationId, {
        ok: !!payload?.ok,
        data: payload?.data,
        error: payload?.error
      });
    }
  );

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
  rejectAllPending(pendingRale, { ok: false, error: 'Bridge shutting down' });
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

/**
 * Test/debug accessor — returns the descriptor path (only after start).
 */
export function getMcpBridgeDescriptorPath(): string {
  return descriptorPath;
}
