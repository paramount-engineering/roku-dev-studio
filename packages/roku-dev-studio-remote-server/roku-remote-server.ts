/**
 * Roku Remote Server
 * 
 * This server runs on a machine at a remote location (macOS, Linux, or Windows)
 * and provides a REST API to control Roku devices on the local network. It
 * acts as a bridge between the Roku Dev Studio desktop app and Roku devices
 * at a remote location.
 * 
 * Usage:
 *   node roku-remote-server.js [port]
 *   Default port: 4951
 * 
 * API Endpoints:
 *   GET  /health              - Server health check
 *   GET  /capabilities        - Get server capabilities/features
 *   GET  /devices             - Discover all Roku devices
 *   GET  /device/:ip/info     - Get device info
 *   POST /device/:ip/keypress/:key  - Send key press
 *   POST /device/:ip/launch/:appId  - Launch an app
 *   GET  /device/:ip/query/*  - Query endpoint (device-info, apps, etc.)
 *   POST /device/:ip/post/*   - POST endpoint (sgrendezvous, etc.)
 *   POST /device/:ip/input-text     - Send text input
 *   POST /device/:ip/deeplink       - Deep link to content
 *   GET  /device/:ip/icon/:appId    - Get app icon
 *   GET  /device/:ip/hardware-image - Roku hardware image (UPnP icon, proxied)
 *   POST /device/:ip/sideload       - Sideload a channel (multipart)
 *   POST /device/:ip/delete-sideload - Delete sideloaded channel
 *   POST /device/:ip/verify-dev-auth - Check developer password (Digest, port 80)
 *   POST /device/:ip/screenshot     - Take screenshot
 *   POST /device/:ip/rale/wake      - Wake RALE TrackerTask
 *   POST /device/:ip/rale/connect   - Connect to RALE
 *   POST /device/:ip/rale/command   - Send RALE command
 *   POST /device/:ip/rale/disconnect - Disconnect RALE
 */

const http = require('http');
const os = require('os');
const nodeCrypto = require('crypto');
const { exec } = require('child_process');
const { promisify } = require('util');
const fs = require('fs');
const path = require('path');
const { resolveUnderBase, isPathUnderOneOf } = require('roku-dev-studio-platform/path-safe');
const { serverLog } = require('./log');
import { TtlCache } from 'roku-dev-studio-platform/ttl-cache';
import { SERVER_PACKAGE_VERSION } from './package-version';

const execPromise = promisify(exec);

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
const api = require('roku-dev-studio-api');
// The desktop's Application Packager / MCP `create_package` run roku-dev-studio-api's signing code locally and
// reach this device's developer web (port 80) through POST /device/:ip/dev-web below.
const { httpDigestRequest } = require('roku-dev-studio-api/lib/http-digest');
/** The only developer-web pages that proxy exposes: Roku's packager, the rekey form and the signed-package download. */
const DEV_WEB_PROXY_PATHS = /^\/(plugin_package|plugin_inspect|pkgs\/[\w.-]+\.pkg)$/;
const DEV_WEB_PROXY_MAX_RESPONSE_BYTES = 1024 * 1024 * 1024;
const {
  ssdpDiscover,
  subnetScan,
  getDeviceInfo: fetchDeviceInfoFromPackage,
  getDeviceId,
  fetchDeviceHardwareImage,
  isValidIp,
  ecpRequest,
  keypress,
  inputText,
  launch,
  query,
  post,
  deeplink,
  getIcon,
  captureRokuScreenshot,
  verifyDeveloperDigestAuth,
  sideloadChannel,
  deleteSideload,
  raleWake,
  raleConnect,
  raleCommand,
  raleDisconnect,
  raleDisconnectAll,
  connectRokuDebugTelnet,
  connectRokuTcp,
  writeRokuTelnetLine,
  DEVICE_METRICS_SAMPLE_INTERVAL_MIN_MS
} = api;

/** GET `/query/*` cache TTL — matches Dev Studio minimum Device Performance sampling interval (ms). */
const RELAY_QUERY_CACHE_TTL_MS = DEVICE_METRICS_SAMPLE_INTERVAL_MIN_MS;

/** Coalesces concurrent Dev Studio pollers (chanperf, active-app, object-counts, …) into one ECP hit per TTL. */
const relayQueryCache = new TtlCache<string, unknown>({
  ttlMs: RELAY_QUERY_CACHE_TTL_MS,
  pruneThreshold: 400,
  maxSize: 600
});

function relayQueryCacheKey(ip: string, endpoint: string): string {
  return `${ip}\u0000${endpoint}`;
}

function cloneJson<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

function tryRelayQueryCache(ip: string, endpoint: string): unknown | null {
  const hit = relayQueryCache.get(relayQueryCacheKey(ip, endpoint));
  // Return a defensive copy so callers can't mutate the cached payload.
  return hit === undefined ? null : cloneJson(hit);
}

function storeRelayQueryCache(ip: string, endpoint: string, result: unknown): void {
  const r = result as { success?: boolean } | null;
  if (!r || r.success !== true) return;
  relayQueryCache.set(relayQueryCacheKey(ip, endpoint), cloneJson(result));
}

// Configuration
const PORT = parseInt(process.argv[2], 10) || 4951;

// Optional shared-secret authentication. This relay is designed to be reachable over
// the network and exposes full device control (keypress, sideload, telnet, capture).
// CORS is NOT authentication — it only constrains browsers, not curl/scripts/other hosts.
// If RDS_RELAY_TOKEN is set, every route (except /health) and the WebSocket upgrade
// require `Authorization: Bearer <token>` or `?token=<token>`. If unset, the server
// stays open for backward compatibility but logs a prominent startup warning.
const RELAY_TOKEN = (process.env.RDS_RELAY_TOKEN || '').trim();

/** Constant-time check that the request carries the configured bearer token. */
function isAuthorized(req, parsedUrl?: URL): boolean {
  if (!RELAY_TOKEN) return true; // auth disabled
  const header = String(req.headers['authorization'] || '');
  const m = /^Bearer\s+(.+)$/i.exec(header);
  let provided = m ? m[1].trim() : '';
  // Browsers can't set an Authorization header on a WebSocket upgrade, so also accept ?token=.
  if (!provided && parsedUrl) provided = parsedUrl.searchParams.get('token') || '';
  if (provided.length === 0) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(RELAY_TOKEN);
  return a.length === b.length && nodeCrypto.timingSafeEqual(a, b);
}

// ============================================
// Network Inspector (capture + MITM) — engine integration
// ============================================
// Raw packet capture (BPF on macOS / AF_PACKET on Linux) requires root on a headless server —
// there's no GUI to show an elevation prompt the way the desktop app does. So the feature is only
// advertised as supported when the server process is running as root.
function isRunningAsRoot(): boolean {
  try {
    return typeof process.getuid === 'function' && process.getuid() === 0;
  } catch {
    return false;
  }
}

// The /network/* endpoints below are wired to the engine, so the feature is available (gated on
// root via `/capabilities`).
const NETWORK_INSPECTOR_ENDPOINTS_AVAILABLE = true;

// Default MITM proxy port the engine binds for Roku devices on the server's shared network.
const NETWORK_INSPECTOR_MITM_PORT = 8888;

// The engine is transport-agnostic: it pushes events/status into a NetworkInspectorListener. Here
// the listener fans out to Server-Sent-Events subscribers (the desktop app's remote view) and
// keeps the latest status for new subscribers.
const networkInspectorPkg =
  require('roku-dev-studio-network-inspector') as typeof import('roku-dev-studio-network-inspector');
const { NetworkInspectorService, initCaStore } = networkInspectorPkg;
// Shared with the Electron app's main/ipc/network-inspector-handlers.ts so a validation change
// (a new allowed field, a tighter cap) can't silently drift between the two transports.
const inputSanitizePkg =
  require('roku-dev-studio-network-inspector/input-sanitize') as typeof import('roku-dev-studio-network-inspector/input-sanitize');
const { sanitizeFindOptions, sanitizeReplayInput, MAX_REPLAY_TIMEOUT_MS } = inputSanitizePkg;

const networkSseClients = new Set<any>();
let latestNetworkStatus: unknown = null;

function networkBroadcast(type: string, payload: unknown): void {
  const line = `data: ${JSON.stringify({ type, payload })}\n\n`;
  for (const client of networkSseClients) {
    try {
      client.write(line);
    } catch {
      /* drop dead subscribers on next close event */
    }
  }
}

const networkListener: import('roku-dev-studio-network-inspector').NetworkInspectorListener = {
  onEvents: (batch) => networkBroadcast('events', batch),
  onStatus: (status) => {
    latestNetworkStatus = status;
    networkBroadcast('status', status);
  },
  onDeviceJoined: (payload) => networkBroadcast('device-joined', payload),
  onDeviceLeft: (payload) => networkBroadcast('device-left', payload),
  onDeviceDiscovered: (device) => networkBroadcast('device-discovered', device),
  onClientsCleared: () => networkBroadcast('clients-cleared', {})
};

const networkInspector = new NetworkInspectorService(networkListener);

// The BrightScript socket debugger (control port 8081) is transport-agnostic the same way — one
// controller instance manages every device's session, and its emitted events fan out to SSE
// subscribers here (the desktop app's remote view), mirroring the Network Inspector wiring above.
// This server has real network access to the device, so the session itself (and its single-client
// 8081 lease) lives here rather than being relayed byte-for-byte to the Electron host.
//
// Guarded (unlike NETWORK_INSPECTOR_ENDPOINTS_AVAILABLE above, which is a static marker — those
// routes are always wired in whenever this file is): the debug-session-controller module CAN fail
// to load/construct on a broken or partial install, and `DEBUGGER_ENDPOINTS_AVAILABLE` is what
// `/capabilities` reports as `capabilities.debugger` — the desktop app depends on that flag to
// decide whether to even offer the BrightScript Debugger UI for a device managed by this server
// (see `capabilities.debugger` handling in the app's `main/ipc/remote-handlers.ts`).
let debugSessionController: any = null;
/** Same `filters` parser the Electron IPC handler uses (assigned with the controller below). */
let normalizeExceptionFilters: typeof import('roku-dev-studio-api/lib/debugger/debug-session-controller')['normalizeExceptionFilters'] = () => [];
let DEBUGGER_ENDPOINTS_AVAILABLE = false;
const debuggerSseClients = new Set<any>();

function debuggerBroadcast(type: string, payload: unknown): void {
  const line = `data: ${JSON.stringify({ type, payload })}\n\n`;
  for (const client of debuggerSseClients) {
    try {
      client.write(line);
    } catch {
      /* drop dead subscribers on next close event */
    }
  }
}

try {
  const debugControllerPkg =
    require('roku-dev-studio-api/lib/debugger/debug-session-controller') as typeof import('roku-dev-studio-api/lib/debugger/debug-session-controller');
  debugSessionController = new debugControllerPkg.DebugSessionController((event, payload) => debuggerBroadcast(event, payload));
  normalizeExceptionFilters = debugControllerPkg.normalizeExceptionFilters;
  DEBUGGER_ENDPOINTS_AVAILABLE = true;
} catch (e) {
  log(`[Debugger] Init failed — BrightScript Debugger routes disabled: ${errMsg(e)}`);
}

// The TypeScript (RSG 2.0 / Hermes) debugger on CDP port 9999 — the same shared-controller shape as the
// BrightScript one above (shared from `roku-dev-studio-api/lib/ts-debugger`, the identical code the
// Electron app runs). One session per device runs HERE (the server has LAN access to 9999) and its events
// fan out over /ts-debugger/stream, so several desktop clients watching the same device share one
// single-client inspector session instead of displacing each other. `TS_DEBUGGER_ENDPOINTS_AVAILABLE`
// gates `capabilities.tsDebugger`, which the desktop app reads to decide whether to offer the UI.
let tsDebugSessionController: any = null;
let TS_DEBUGGER_ENDPOINTS_AVAILABLE = false;
let tsFetchHermesTargets: ((ip: string, timeoutMs?: number) => Promise<Array<{ id: string; title: string }> | null>) | null = null;
let tsAttachWhenUp: typeof import('roku-dev-studio-api/lib/ts-debugger/auto-attach').attachTsDebuggerWhenUp | null = null;
const tsDebuggerSseClients = new Set<any>();
// Heap-poll cadence per device: the relay has no Settings of its own, so the desktop sends its Settings → Timing
// value on /ts-debugger/attach and /ts-debugger/perf-start (validated in tsNoteHeapPollMs); 2 s until it does.
const tsHeapPollOverrides = new Map<string, number>();

function tsNoteHeapPollMs(ip: string, v: unknown): void {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 500 || v > 60000) return;
  if (tsHeapPollOverrides.get(ip) === v) return;
  tsHeapPollOverrides.set(ip, v);
  tsDebugSessionController?.refreshHeapPolling(); // re-arms a live session's timer; a fresh attach reads the map itself
}

/** Auto Connect → TS after an `inspect` install/launch: the shared waiter polls 9999 and attaches HERE (the
 *  desktop never dials a relay device's 9999 — the session is relay-hosted and fans out over the stream). */
function tsAutoAttach(ip: string): void {
  if (!TS_DEBUGGER_ENDPOINTS_AVAILABLE || !tsAttachWhenUp || !tsFetchHermesTargets) return;
  const probe = tsFetchHermesTargets;
  void tsAttachWhenUp(tsDebugSessionController, ip, {
    probe: async (target) => ({ running: !!(await probe(target, 800))?.[0] }),
    log: (m: string) => log(`[TS Debugger] ${m}`)
  });
}

function tsDebuggerBroadcast(type: string, payload: unknown): void {
  const line = `data: ${JSON.stringify({ type, payload })}\n\n`;
  for (const client of tsDebuggerSseClients) {
    try {
      client.write(line);
    } catch {
      /* drop dead subscribers on next close event */
    }
  }
}

try {
  const tsControllerPkg =
    require('roku-dev-studio-api/lib/ts-debugger/ts-debug-session-controller') as typeof import('roku-dev-studio-api/lib/ts-debugger/ts-debug-session-controller');
  tsFetchHermesTargets = (
    require('roku-dev-studio-api/lib/ts-debugger/hermes-cdp-client') as typeof import('roku-dev-studio-api/lib/ts-debugger/hermes-cdp-client')
  ).fetchHermesTargets;
  tsAttachWhenUp = (
    require('roku-dev-studio-api/lib/ts-debugger/auto-attach') as typeof import('roku-dev-studio-api/lib/ts-debugger/auto-attach')
  ).attachTsDebuggerWhenUp;
  tsDebugSessionController = new tsControllerPkg.TsDebugSessionController({
    emit: (kind, payload) => tsDebuggerBroadcast(kind, payload),
    // The server is on the device's LAN — dial 9999 directly (no tunnel like the Electron app's RCE path).
    createConnection: async () => undefined,
    // A relay has no developer project, so no source map: frames stay as compiled positions; the desktop
    // app decodes them against its own copy of the project when it has one.
    resolveSourceMap: () => null,
    heapPollMs: (ip: string) => tsHeapPollOverrides.get(ip) ?? 2000,
    downloadsDir: () => os.tmpdir(),
    log: (m: string) => log(`[TS Debugger] ${m}`)
  });
  TS_DEBUGGER_ENDPOINTS_AVAILABLE = true;
} catch (e) {
  log(`[TS Debugger] Init failed — TypeScript Debugger routes disabled: ${errMsg(e)}`);
}

// Persist enable/port config on the server so it survives restarts (the systemd/launchd service
// re-reads it on boot), mirroring how the desktop app persists Network Inspector settings.
const NETWORK_DATA_DIR = path.join(os.homedir(), '.roku-dev-studio-remote');
const NETWORK_CONFIG_FILE = path.join(NETWORK_DATA_DIR, 'network-inspector.json');

type NetworkRemoteConfig = {
  enabled?: boolean;
  mitmEnabled?: boolean;
  mitmPort?: number;
  maxRawPacketsPerDevice?: number;
};

function loadNetworkConfig(): NetworkRemoteConfig {
  try {
    if (fs.existsSync(NETWORK_CONFIG_FILE)) {
      const raw = JSON.parse(fs.readFileSync(NETWORK_CONFIG_FILE, 'utf8'));
      if (raw && typeof raw === 'object') return raw as NetworkRemoteConfig;
    }
  } catch {
    /* fall through to defaults */
  }
  return {};
}

function saveNetworkConfig(cfg: NetworkRemoteConfig): void {
  try {
    fs.mkdirSync(NETWORK_DATA_DIR, { recursive: true });
    fs.writeFileSync(NETWORK_CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
  } catch (e) {
    log(`[Network Inspector] Could not persist config: ${errMsg(e)}`);
  }
}

function sanitizeNetworkConfig(input: Record<string, unknown>): NetworkRemoteConfig {
  const out: NetworkRemoteConfig = {};
  if (typeof input.enabled === 'boolean') out.enabled = input.enabled;
  if (typeof input.mitmEnabled === 'boolean') out.mitmEnabled = input.mitmEnabled;
  if (typeof input.mitmPort === 'number' && input.mitmPort > 0 && input.mitmPort < 65536) {
    out.mitmPort = Math.floor(input.mitmPort);
  }
  if (typeof input.maxRawPacketsPerDevice === 'number') {
    out.maxRawPacketsPerDevice = input.maxRawPacketsPerDevice;
  }
  return out;
}

function applyNetworkConfig(cfg: NetworkRemoteConfig): void {
  if (typeof cfg.mitmPort === 'number') networkInspector.setMitmPort(cfg.mitmPort);
  if (typeof cfg.maxRawPacketsPerDevice === 'number') {
    networkInspector.setMaxRawPacketsPerDevice(cfg.maxRawPacketsPerDevice);
  }
  // MITM defaults on (matches the desktop app); capture only runs when explicitly enabled.
  networkInspector.setMitmEnabled(cfg.mitmEnabled !== false);
  networkInspector.setEnabled(cfg.enabled === true);
}

try {
  initCaStore(NETWORK_DATA_DIR);
  networkInspector.setUserDataPath(NETWORK_DATA_DIR);
  applyNetworkConfig(loadNetworkConfig());
  // Unambiguous startup signal: whether MITM actually binds a moment later is confirmed by
  // NetworkInspectorService's own "MITM proxy listening on ..." log, but if capture is off
  // altogether that async confirmation never comes — silence here otherwise reads as a hang.
  const niBoot = networkInspector.getStatus();
  if (!niBoot.enabled) {
    log('[Network Inspector] Disabled for this server. Enable it from RDS Settings → Network Inspector for this location to start MITM capture.');
  } else if (!niBoot.mitmEnabled) {
    log('[Network Inspector] Enabled, but MITM capture is off (metadata-only). Enable "MITM Proxy" too if you need to decrypt HTTPS.');
  } else {
    log(`[Network Inspector] Enabled — binding MITM proxy on port ${niBoot.mitmPort ?? NETWORK_INSPECTOR_MITM_PORT}...`);
  }
} catch (e) {
  log(`[Network Inspector] Init failed: ${errMsg(e)}`);
}

// Store active Telnet sessions: sessionId -> { socket, wsClients, deviceIP, buffer, lastActivity }
const telnetSessions = new Map();

// Store active Telnet System connections: `${deviceIP}:${port}` -> { socket, buffer, listeners, lastActivity }
const telnetSystemConnections = new Map();
/** Roku text consoles the /telnet-system/* routes will dial: 8080 (SceneGraph) and 8087 (Screensaver). */
const TELNET_SYSTEM_PORTS = [8080, 8087];
function telnetSystemKey(deviceIP, port) {
  return `${deviceIP}:${port}`;
}
/** `?port=` from the request, default 8080; null when outside the allowlist. */
function parseTelnetSystemPort(parsedUrl) {
  const raw = parsedUrl.searchParams.get('port');
  if (raw === null || raw === '') return 8080;
  const port = parseInt(raw, 10);
  return TELNET_SYSTEM_PORTS.includes(port) ? port : null;
}

// Cached devices (refreshed on discovery)
let cachedDevices = new Map();

// ============================================
// Utility Functions
// ============================================

/**
 * Return a safe CORS Origin for the request (no wildcard).
 * Allows same-origin, localhost, and 127.0.0.1 to satisfy browsers without using *.
 */
function getAllowedOrigin(req) {
  const origin = req && req.headers && req.headers.origin;
  if (!origin || typeof origin !== 'string') return null;
  try {
    const u = new URL(origin);
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') return origin;
    const requestHost = (req.headers.host || '').split(':')[0].toLowerCase();
    if (host === requestHost) return origin;
    return null;
  } catch {
    return null;
  }
}

function log(message, ...args) {
  // Route through the shared logger (adds the `[Remote Server]` prefix + ISO timestamp).
  serverLog(message, ...args);
}

function parseJson(str) {
  try {
    return JSON.parse(str);
  } catch (e) {
    return null;
  }
}

// Parse form-urlencoded data
function parseFormUrlEncoded(str) {
  const params = {};
  const pairs = str.split('&');
  for (const pair of pairs) {
    const [key, value] = pair.split('=');
    if (key) {
      params[decodeURIComponent(key)] = value ? decodeURIComponent(value.replace(/\+/g, ' ')) : '';
    }
  }
  return params;
}

// Parse body based on content type
function parseBody(body, contentType) {
  if (!body || !body.trim()) return null;
  
  if (contentType && contentType.includes('application/x-www-form-urlencoded')) {
    return parseFormUrlEncoded(body);
  }
  
  // Try JSON first; fall back to form-urlencoded ONLY on a real parse error.
  // (Don't use `parseJson() || fallback`: valid JSON `0`, `false`, `""`, `null`
  //  are falsy and would be wrongly re-parsed as a form body.)
  try {
    return JSON.parse(body);
  } catch {
    return parseFormUrlEncoded(body);
  }
}

function sendJson(res, data, statusCode = 200) {
  const corsOrigin = (res && res._corsOrigin) || null;
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };
  if (corsOrigin) headers['Access-Control-Allow-Origin'] = corsOrigin;
  res.writeHead(statusCode, headers);
  res.end(JSON.stringify(data));
}

function sendError(res, message, statusCode = 500) {
  sendJson(res, { success: false, error: message }, statusCode);
}

// Max body size for non-upload JSON/form bodies. Prevents a rogue client from
// growing the relay's memory without bound via a single request.
const MAX_TEXT_BODY_BYTES = 1 * 1024 * 1024; // 1 MB
// Max body size for sideload uploads (.pkg / .zip). Covers typical Roku packages.
const MAX_UPLOAD_BODY_BYTES = 256 * 1024 * 1024; // 256 MB

// Read request body
function readBody(req, maxBytes: number = MAX_TEXT_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error(`Request body exceeds ${maxBytes} bytes`));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

// Read request body as buffer (for binary data)
function readBodyBuffer(req, maxBytes: number = MAX_UPLOAD_BODY_BYTES): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error(`Request body exceeds ${maxBytes} bytes`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Parse multipart form data - robust implementation
function parseMultipart(buffer, boundary) {
  const parts = {};
  
  // Clean boundary (remove quotes if present)
  boundary = boundary.replace(/^["']|["']$/g, '').trim();
  
  const boundaryStr = `--${boundary}`;
  const bufferStr = buffer.toString('binary');
  
  // Split by boundary
  const rawParts = bufferStr.split(boundaryStr);
  
  for (let i = 1; i < rawParts.length; i++) {
    const part = rawParts[i];
    
    // Skip the closing boundary marker
    if (part.trim() === '--' || part.startsWith('--')) continue;
    
    // Find the double CRLF that separates headers from body
    const headerEndIndex = part.indexOf('\r\n\r\n');
    if (headerEndIndex === -1) continue;
    
    const headerSection = part.substring(0, headerEndIndex);
    let bodySection = part.substring(headerEndIndex + 4);
    
    // Remove trailing \r\n
    if (bodySection.endsWith('\r\n')) {
      bodySection = bodySection.slice(0, -2);
    }
    
    // Parse Content-Disposition header
    const nameMatch = headerSection.match(/name="([^"]+)"/i);
    const filenameMatch = headerSection.match(/filename="([^"]+)"/i);
    
    if (nameMatch) {
      const fieldName = nameMatch[1];
      
      if (filenameMatch) {
        // This is a file field - convert back to buffer
        const fileBuffer = Buffer.from(bodySection, 'binary');
        const contentTypeMatch = headerSection.match(/Content-Type:\s*([^\r\n]+)/i);
        
        parts[fieldName] = {
          filename: filenameMatch[1],
          data: fileBuffer,
          contentType: contentTypeMatch ? contentTypeMatch[1].trim() : 'application/octet-stream'
        };
        
        log(`Parsed file field '${fieldName}': ${filenameMatch[1]} (${fileBuffer.length} bytes)`);
      } else {
        // This is a regular field
        parts[fieldName] = bodySection.trim();
        log(`Parsed field '${fieldName}': ${bodySection.trim()}`);
      }
    }
  }
  
  return parts;
}

// Temp directory for the pcap / CA-cert exports (path under tmp only; sideload uploads no longer
// touch the disk). Re-ensured before every write: the host's tmp cleaner can prune it while the
// server is up (it sits empty between requests), after which every write failed with a bare
// `ENOENT … open '/tmp/roku-relay-uploads/…'` until the process was restarted.
const TEMP_DIR = resolveUnderBase(os.tmpdir(), 'roku-relay-uploads') || path.join(os.tmpdir(), 'roku-relay-uploads');
function ensureTempDir(): void {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}
ensureTempDir();

/**
 * The network-inspector export APIs are disk-oriented (matching the desktop app's native
 * save-dialog flow): run `fn` against a fresh temp path, read the bytes back, always delete the
 * file. `buf` is null when the export reported failure or wrote nothing.
 */
async function withTempExport<R extends { success: boolean }>(
  prefix: string,
  ext: string,
  fn: (tempPath: string) => R | Promise<R>
): Promise<{ result: R; buf: Buffer | null }> {
  const tempPath =
    resolveUnderBase(TEMP_DIR, `${prefix}-${nodeCrypto.randomUUID()}.${ext}`) || path.join(TEMP_DIR, `${prefix}-${Date.now()}.${ext}`);
  try {
    ensureTempDir();
    const result = await fn(tempPath);
    return { result, buf: result.success && fs.existsSync(tempPath) ? fs.readFileSync(tempPath) : null };
  } finally {
    try { fs.unlinkSync(tempPath); } catch { /* best-effort */ }
  }
}

// ============================================
// Roku Device Discovery + ECP (roku-dev-studio-api)
// ============================================

// Get device info from a Roku (sameSubnet omitted on relay host)
async function getDeviceInfo(ip) {
  return fetchDeviceInfoFromPackage(ip, { includeSameSubnet: false });
}

// Combined discovery
async function discoverDevices() {
  log('Starting device discovery...');

  let devices;
  try {
    devices = await ssdpDiscover({
      log: (msg) => log(msg),
      timeout: 6000,
      earlyFinishMs: 2500
    });
  } catch (err) {
    log('SSDP discovery error:', errMsg(err));
    devices = [];
  }

  if (devices.length === 0) {
    log('SSDP found no devices, trying subnet scan...');
    try {
      devices = await subnetScan({
        log: (msg) => log(msg),
        requestTimeout: 500,
        concurrency: 50
      });
    } catch (err) {
      log('Subnet scan error:', errMsg(err));
    }
  }

  cachedDevices.clear();
  devices.forEach(d => {
    if (!d || !d.ip) {
      log('Warning: Skipping invalid device in cache:', d);
      return;
    }
    const deviceId = getDeviceId(d) || d.ip;
    cachedDevices.set(deviceId, d);
    log(`Cached device: ${d.deviceName || 'Unknown'} (${d.ip}), ID: ${deviceId}`);
  });

  log(`Discovery complete. Found ${devices.length} device(s)`);
  return devices;
}

// ============================================
// Telnet Debug Console (Port 8085) — TCP via roku-dev-studio-api
// ============================================

/**
 * Connect to Roku telnet debug console
 * @param {string} deviceIP - Roku device IP
 * @returns {Promise<{success: boolean, sessionId?: string, error?: string}>}
 */
async function telnetConnect(deviceIP) {
  for (const [existingId, session] of telnetSessions.entries()) {
    if (session.deviceIP === deviceIP && session.socket && !session.socket.destroyed) {
      log(`Telnet: Reusing existing session ${existingId} for ${deviceIP}`);
      return { success: true, sessionId: existingId, reused: true };
    }
  }

  const sessionId = nodeCrypto.randomUUID();
  log(`Telnet: Creating new session ${sessionId} for ${deviceIP}`);

  const conn = await connectRokuDebugTelnet(deviceIP);
  if (!conn.success) {
    return { success: false, error: conn.error };
  }

  const socket = conn.socket;
  log(`Telnet: Connected to ${deviceIP}:8085`);

  const session = {
    socket,
    wsClients: new Set(),
    deviceIP,
    buffer: '',
    lineBuffer: '',
    lastActivity: Date.now()
  };

  telnetSessions.set(sessionId, session);

  socket.on('data', (data) => {
    const text = data.toString();
    const s = telnetSessions.get(sessionId);

    if (s) {
      s.lastActivity = Date.now();
      s.lineBuffer = (s.lineBuffer || '') + text;
      const lines = s.lineBuffer.split(/\r?\n/);
      s.lineBuffer = lines.pop() || '';

      if (lines.length > 0) {
        const completeText = lines.join('\n') + '\n';
        if (s.wsClients.size > 0) {
          const message = JSON.stringify({ type: 'log', data: completeText });
          s.wsClients.forEach((ws) => {
            if (ws.readyState === 1) {
              ws.send(message);
            }
          });
        } else {
          s.buffer = (s.buffer || '') + completeText;
          if (s.buffer.length > 100000) {
            s.buffer = s.buffer.slice(-50000);
          }
        }
      }
    }
  });

  socket.on('error', (error) => {
    log(`Telnet: Socket error for ${deviceIP}: ${errMsg(error)}`);
    telnetSessionClose(sessionId);
  });

  socket.on('close', (hadError) => {
    log(`Telnet: Socket closed for ${deviceIP}, hadError: ${hadError}`);
    const s = telnetSessions.get(sessionId);
    if (s) {
      if (s.lineBuffer && s.lineBuffer.length > 0) {
        const message = JSON.stringify({ type: 'log', data: s.lineBuffer });
        s.wsClients.forEach((ws) => {
          if (ws.readyState === 1) {
            ws.send(message);
          }
        });
      }
      const disconnectMsg = JSON.stringify({ type: 'disconnected', hadError });
      s.wsClients.forEach((ws) => {
        if (ws.readyState === 1) {
          ws.send(disconnectMsg);
          ws.close();
        }
      });
      telnetSessions.delete(sessionId);
    }
  });

  return { success: true, sessionId };
}

/**
 * Close a telnet session
 */
function telnetSessionClose(sessionId) {
  const session = telnetSessions.get(sessionId);
  if (session) {
    log(`Telnet: Closing session ${sessionId}`);
    if (session.socket && !session.socket.destroyed) {
      session.socket.destroy();
    }
    session.wsClients.forEach(ws => {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'disconnected' }));
        ws.close();
      }
    });
    telnetSessions.delete(sessionId);
  }
}

/**
 * Drop in-memory log buffer for a device's active 8085 session without
 * closing the Roku socket. Used when the Dev Studio user clears the relay
 * buffer from a remote Console tab.
 */
function telnetClearBuffer(deviceIP) {
  for (const [sessionId, session] of telnetSessions.entries()) {
    if (session.deviceIP === deviceIP && session.socket && !session.socket.destroyed) {
      const clearedBytes = (session.buffer?.length || 0) + (session.lineBuffer?.length || 0);
      session.buffer = '';
      session.lineBuffer = '';
      session.lastActivity = Date.now();
      log(`Telnet: Cleared buffer for ${deviceIP} (${clearedBytes} bytes)`);
      return { success: true, sessionId, clearedBytes };
    }
  }
  return { success: true, message: 'No active session for this device', clearedBytes: 0 };
}

/**
 * Get telnet session status
 */
function telnetStatus(sessionId) {
  const session = telnetSessions.get(sessionId);
  if (!session) {
    return { connected: false };
  }
  return {
    connected: session.socket && !session.socket.destroyed,
    deviceIP: session.deviceIP,
    clients: session.wsClients.size,
    lastActivity: session.lastActivity
  };
}

/**
 * Handle WebSocket upgrade for telnet streaming.
 * @param {{ skipBuffer?: boolean }} [opts] When true, do not replay the relay's
 *   in-memory gap buffer on attach (live-only tail). The buffer is left intact
 *   for a later Connect with replay or until the user clears it explicitly.
 */
function handleTelnetWebSocket(req, socket, head, sessionId, opts: { skipBuffer?: boolean } = {}) {
  const session = telnetSessions.get(sessionId);
  
  if (!session) {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }

  // Perform WebSocket handshake (RFC 6455). Sec-WebSocket-Accept is a hash of the
  // client key—not user-controlled HTML; safe to send in response header.
  const key = req.headers['sec-websocket-key'];
  if (typeof key !== 'string' || key.length === 0) {
    // A missing key would otherwise hash `undefined` into a bogus-but-"successful"
    // handshake. Reject per RFC 6455.
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return;
  }
  const acceptKey = nodeCrypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${acceptKey}\r\n` +
    '\r\n'
  );

  log(`Telnet: WebSocket client connected to session ${sessionId}`);
  
  // Create a simple WebSocket wrapper
  const ws = {
    readyState: 1, // OPEN
    send: (data) => {
      if (ws.readyState !== 1) return;
      const buffer = Buffer.from(data);
      const frame = createWebSocketFrame(buffer);
      socket.write(frame);
    },
    close: () => {
      ws.readyState = 3; // CLOSED
      socket.end();
    }
  };

  session.wsClients.add(ws);
  session.lastActivity = Date.now();

  // Replay the gap buffer by default. skipBuffer leaves it on the server for
  // a later replay Connect or an explicit Clear relay buffer action.
  if (!opts.skipBuffer && session.buffer && session.buffer.length > 0) {
    ws.send(JSON.stringify({ type: 'log', data: session.buffer }));
    session.buffer = '';
  }

  // Handle incoming WebSocket frames
  let frameBuffer = Buffer.alloc(0);
  
  socket.on('data', (data) => {
    frameBuffer = Buffer.concat([frameBuffer, data]);

    // Guard against a client that streams bytes but never completes a frame (OOM DoS).
    if (frameBuffer.length > MAX_WS_BUFFER_BYTES) {
      log(`Telnet: WS buffer exceeded ${MAX_WS_BUFFER_BYTES} bytes for session ${sessionId}, closing`);
      ws.readyState = 3;
      session.wsClients.delete(ws);
      socket.destroy();
      return;
    }

    while (frameBuffer.length >= 2) {
      const frame = parseWebSocketFrame(frameBuffer);
      if (!frame) break;

      if (frame.protocolError) {
        log(`Telnet: WS protocol error (${frame.protocolError}) for session ${sessionId}, closing`);
        ws.readyState = 3;
        session.wsClients.delete(ws);
        socket.destroy();
        return;
      }

      frameBuffer = frameBuffer.slice(frame.totalLength);
      
      if (frame.opcode === 0x8) {
        // Close frame
        ws.readyState = 3;
        session.wsClients.delete(ws);
        socket.end();
        return;
      }
      
      if (frame.opcode === 0x1 && frame.payload) {
        session.lastActivity = Date.now();
        try {
          const msg = JSON.parse(frame.payload);
          if (msg && typeof msg.command === 'string') {
            if (session.socket && !session.socket.destroyed) {
              const w = writeRokuTelnetLine(session.socket, msg.command);
              if (!w.success) {
                ws.send(JSON.stringify({ type: 'error', error: w.error || 'Send failed' }));
              }
            } else {
              ws.send(JSON.stringify({ type: 'error', error: 'Not connected to device telnet' }));
            }
          }
        } catch {
          /* non-JSON client frames are ignored */
        }
      }
    }
  });

  socket.on('close', () => {
    ws.readyState = 3;
    session.wsClients.delete(ws);
    log(`Telnet: WebSocket client disconnected from session ${sessionId}`);
  });

  socket.on('error', (err) => {
    log(`Telnet: WebSocket error: ${errMsg(err)}`);
    ws.readyState = 3;
    session.wsClients.delete(ws);
  });
}

/**
 * Create a WebSocket frame for sending data
 */
function createWebSocketFrame(data) {
  const length = data.length;
  let header;

  if (length < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81; // FIN + text frame
    header[1] = length;
  } else if (length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(length), 2);
  }

  return Buffer.concat([header, data]);
}

/** Hard cap on a single inbound WS frame's declared payload (control commands are tiny). */
const MAX_WS_FRAME_BYTES = 1 * 1024 * 1024; // 1 MB
/** Hard cap on the accumulation buffer while waiting for a full frame (frame + partial next). */
const MAX_WS_BUFFER_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Parse an incoming WebSocket frame.
 * Returns `null` when more bytes are needed, `{ protocolError }` on a fatal violation
 * (caller must close the socket), or a parsed frame otherwise.
 */
function parseWebSocketFrame(buffer) {
  if (buffer.length < 2) return null;

  const firstByte = buffer[0];
  const secondByte = buffer[1];
  const opcode = firstByte & 0x0f;
  const isMasked = (secondByte & 0x80) !== 0;
  let payloadLength = secondByte & 0x7f;
  let offset = 2;

  if (payloadLength === 126) {
    if (buffer.length < 4) return null;
    payloadLength = buffer.readUInt16BE(2);
    offset = 4;
  } else if (payloadLength === 127) {
    if (buffer.length < 10) return null;
    const big = buffer.readBigUInt64BE(2);
    // Bound before Number() so a huge declared length can't drive unbounded buffering.
    if (big > BigInt(MAX_WS_FRAME_BYTES)) return { protocolError: 'frame too large' };
    payloadLength = Number(big);
    offset = 10;
  }

  if (payloadLength > MAX_WS_FRAME_BYTES) return { protocolError: 'frame too large' };
  // RFC 6455 §5.1: client→server frames MUST be masked. Reject unmasked frames.
  if (!isMasked) return { protocolError: 'unmasked client frame' };

  const maskOffset = offset;
  offset += 4;

  const totalLength = offset + payloadLength;
  if (buffer.length < totalLength) return null;

  let payload = buffer.slice(offset, totalLength);

  const mask = buffer.slice(maskOffset, maskOffset + 4);
  for (let i = 0; i < payload.length; i++) {
    payload[i] ^= mask[i % 4];
  }

  return { opcode, payload: payload.toString(), totalLength };
}

// Cleanup stale telnet sessions every 5 minutes. Handle kept so shutdown can clear it.
const staleSessionCleanupInterval = setInterval(() => {
  const now = Date.now();
  const TIMEOUT = 30 * 60 * 1000; // 30 minutes
  
  for (const [sessionId, session] of telnetSessions.entries()) {
    if (now - session.lastActivity > TIMEOUT) {
      log(`Telnet: Cleaning up stale session ${sessionId}`);
      telnetSessionClose(sessionId);
    }
  }
  
  // Cleanup stale telnet system connections
  for (const [deviceIP, conn] of telnetSystemConnections.entries()) {
    if (now - conn.lastActivity > TIMEOUT) {
      log(`Telnet System: Cleaning up stale connection for ${deviceIP}`);
      if (conn.socket && !conn.socket.destroyed) {
        conn.socket.destroy();
      }
      telnetSystemConnections.delete(deviceIP);
    }
  }
}, 5 * 60 * 1000);

// ============================================
// Telnet System Commands (Port 8080)
// ============================================

/**
 * Connect to Roku telnet system console (port 8080)
 * @param {string} deviceIP - Roku device IP
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function telnetSystemConnect(deviceIP, port = 8080) {
  if (telnetSystemConnections.has(telnetSystemKey(deviceIP, port))) {
    log(`Telnet System: Closing existing connection for ${deviceIP}`);
    const oldConn = telnetSystemConnections.get(telnetSystemKey(deviceIP, port));
    if (oldConn.socket && !oldConn.socket.destroyed) {
      oldConn.socket.destroy();
    }
    telnetSystemConnections.delete(telnetSystemKey(deviceIP, port));
  }

  log(`Telnet System: Connecting to ${deviceIP}:${port}`);

  const conn = await connectRokuTcp(deviceIP, port);
  if (!conn.success) {
    return { success: false, error: conn.error };
  }

  const socket = conn.socket;
  log(`Telnet System: Connected to ${deviceIP}:${port}`);

  const connection = {
    socket,
    buffer: '',
    listeners: new Set(),
    lastActivity: Date.now()
  };

  telnetSystemConnections.set(telnetSystemKey(deviceIP, port), connection);

  socket.on('data', (data) => {
    const text = data.toString();
    const c = telnetSystemConnections.get(telnetSystemKey(deviceIP, port));
    if (c) {
      c.lastActivity = Date.now();
      c.buffer += text;
      // Bound the buffer like the 8085 path (line ~570). Without listeners draining it,
      // a chatty device console would otherwise grow this string without limit.
      if (c.buffer.length > 100000) {
        c.buffer = c.buffer.slice(-50000);
      }
      c.listeners.forEach((listener) => {
        try {
          listener({ ip: deviceIP, data: text });
        } catch (e) {
          log(`Telnet System: Error in listener: ${errMsg(e)}`);
        }
      });
    }
  });

  socket.on('error', (error) => {
    log(`Telnet System: Socket error for ${deviceIP}: ${errMsg(error)}`);
    telnetSystemDisconnect(deviceIP, port);
  });

  socket.on('close', (hadError) => {
    log(`Telnet System: Socket closed for ${deviceIP}, hadError: ${hadError}`);
    telnetSystemConnections.delete(telnetSystemKey(deviceIP, port));
  });

  return { success: true };
}

/**
 * Disconnect from Roku telnet system console
 * @param {string} deviceIP - Roku device IP
 * @returns {Promise<{success: boolean}>}
 */
function telnetSystemDisconnect(deviceIP, port = 8080) {
  const connection = telnetSystemConnections.get(telnetSystemKey(deviceIP, port));
  if (connection) {
    log(`Telnet System: Disconnecting from ${deviceIP}`);
    if (connection.socket && !connection.socket.destroyed) {
      connection.socket.destroy();
    }
    telnetSystemConnections.delete(telnetSystemKey(deviceIP, port));
  }
  return Promise.resolve({ success: true });
}

/**
 * Send command to telnet system console
 * @param {string} deviceIP - Roku device IP
 * @param {string} command - Command to send
 * @returns {Promise<{success: boolean, error?: string}>}
 */
function telnetSystemSend(deviceIP, command, port = 8080) {
  const connection = telnetSystemConnections.get(telnetSystemKey(deviceIP, port));
  
  if (!connection || !connection.socket || connection.socket.destroyed) {
    return Promise.resolve({ success: false, error: 'Not connected' });
  }

  log(`Telnet System: Sending command '${command}' to ${deviceIP}`);

  const w = writeRokuTelnetLine(connection.socket, command, { lineEnding: '\n' });
  if (w.success) {
    connection.lastActivity = Date.now();
  } else {
    log(`Telnet System: Error sending command: ${w.error}`);
  }
  return Promise.resolve(w);
}

/**
 * Get telnet system connection status
 * @param {string} deviceIP - Roku device IP
 * @returns {Promise<{connected: boolean}>}
 */
function telnetSystemStatus(deviceIP, port = 8080) {
  const connection = telnetSystemConnections.get(telnetSystemKey(deviceIP, port));
  if (!connection) {
    return Promise.resolve({ connected: false });
  }
  return Promise.resolve({
    connected: connection.socket && !connection.socket.destroyed,
    lastActivity: connection.lastActivity
  });
}

/**
 * Register a listener for telnet system data
 * Note: This is a simplified approach - in a real implementation, you might want
 * to use WebSockets or Server-Sent Events for real-time streaming.
 * For now, we'll use polling via status endpoint or return buffered data.
 * @param {string} deviceIP - Roku device IP
 * @param {Function} listener - Callback function(data)
 * @returns {Function} Cleanup function
 */
function telnetSystemAddListener(deviceIP, listener, port = 8080) {
  const connection = telnetSystemConnections.get(telnetSystemKey(deviceIP, port));
  if (connection) {
    connection.listeners.add(listener);
    return () => {
      connection.listeners.delete(listener);
    };
  }
  return () => {};
}

// ============================================
// HTTP Server Request Handler
// ============================================

async function handleRequest(req, res) {
  res._corsOrigin = getAllowedOrigin(req);

  // Use WHATWG URL API instead of deprecated url.parse()
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;
  const method = req.method;

  // CORS preflight
  if (method === 'OPTIONS') {
    const corsHeaders = {
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    };
    if (res._corsOrigin) corsHeaders['Access-Control-Allow-Origin'] = res._corsOrigin;
    res.writeHead(204, corsHeaders);
    res.end();
    return;
  }

  // Optional shared-secret gate (see RELAY_TOKEN). /health stays open for uptime probes.
  if (RELAY_TOKEN && pathname !== '/health' && !isAuthorized(req, parsedUrl)) {
    return sendError(res, 'Unauthorized', 401);
  }

  log(`${method} ${pathname}`);

  try {
    // Swagger UI
    if ((pathname === '/api-docs' || pathname === '/api-docs/') && method === 'GET') {
      const swaggerHtmlPath = resolveUnderBase(__dirname, 'swagger-ui.html') || path.join(__dirname, 'swagger-ui.html');
      try {
        const html = fs.readFileSync(swaggerHtmlPath, 'utf8');
        const swaggerHeaders = { 'Content-Type': 'text/html' };
        if (res._corsOrigin) swaggerHeaders['Access-Control-Allow-Origin'] = res._corsOrigin;
        res.writeHead(200, swaggerHeaders);
        res.end(html);
        return;
      } catch (e) {
        return sendError(res, 'Swagger UI not found', 404);
      }
    }

    // Swagger JSON spec - dynamically set server URL based on request host
    if (pathname === '/api-docs/swagger.json' && method === 'GET') {
      const swaggerJsonPath = resolveUnderBase(__dirname, 'swagger.json') || path.join(__dirname, 'swagger.json');
      try {
        let spec = fs.readFileSync(swaggerJsonPath, 'utf8');
        
        // Replace localhost URL with the actual host from the request
        const host = req.headers.host || `localhost:${PORT}`;
        const protocol = req.headers['x-forwarded-proto'] || 'http';
        const serverUrl = `${protocol}://${host}`;
        
        // Parse and update the server URL dynamically
        const specObj = JSON.parse(spec);
        if (specObj.servers && specObj.servers.length > 0) {
          specObj.servers[0].url = serverUrl;
        }
        
        const specHeaders = { 'Content-Type': 'application/json' };
        if (res._corsOrigin) specHeaders['Access-Control-Allow-Origin'] = res._corsOrigin;
        res.writeHead(200, specHeaders);
        res.end(JSON.stringify(specObj));
        return;
      } catch (e) {
        return sendError(res, 'Swagger spec not found', 404);
      }
    }

    // Health check
    if (pathname === '/health' && method === 'GET') {
      return sendJson(res, {
        success: true,
        status: 'ok',
        apiVersion: api.PACKAGE_VERSION || 'unknown',
        // This server's own release version — distinct from `apiVersion` (the roku-dev-studio-api
        // version it bundles), which can differ from this on its own release cadence.
        serverVersion: SERVER_PACKAGE_VERSION || 'unknown',
        hostname: os.hostname(),
        platform: os.platform(),
        uptime: process.uptime(),
        deviceCount: cachedDevices.size,
        telnetSessions: telnetSessions.size
      });
    }

    // Server capabilities - advertise what features this server supports
    if (pathname === '/capabilities' && method === 'GET') {
      return sendJson(res, {
        success: true,
        // Kept for backward compatibility — this is actually the roku-dev-studio-api version this
        // server bundles, not the server's own release version. See `serverVersion` for that.
        version: api.PACKAGE_VERSION || 'unknown',
        serverVersion: SERVER_PACKAGE_VERSION || 'unknown',
        capabilities: {
          // Core features
          remote: true,           // Remote control (keypress, text input)
          apps: true,             // App listing and launching
          query: true,            // Device queries (info, apps, etc.)
          
          // Development features
          devApp: true,           // Dev app sideloading
          screenshot: true,       // Screenshot capture
          verifyDevAuth: true,    // Digest auth check (port 80)
          // POST /device/:ip/dev-web — the developer-web proxy the desktop's Application Packager and MCP
          // `create_package` sign / rekey through. The desktop reports a relay without it instead of guessing.
          devWeb: true,
          
          // Debug features
          console: true,          // Telnet debug console (port 8085)
          // Text consoles the /telnet-system/* routes will dial (`?port=`; 8080 when absent). The
          // desktop app hides ports missing here (an older server that predates this key → 8080 only).
          telnetSystemPorts: TELNET_SYSTEM_PORTS,
          // BrightScript socket debugger (control port 8081) — a REAL check (unlike the other
          // booleans here): false when debug-session-controller failed to load/construct at
          // startup (see DEBUGGER_ENDPOINTS_AVAILABLE above), so an older/reduced-build server
          // correctly tells the app it can't offer the debugger for devices managed here.
          debugger: DEBUGGER_ENDPOINTS_AVAILABLE,
          // TypeScript (RSG 2.0 / Hermes) debugger on port 9999 — same real check as `debugger`.
          tsDebugger: TS_DEBUGGER_ENDPOINTS_AVAILABLE,

          // Advanced features
          appConnector: true,     // RALE App Connector / Inspector
          deepLink: true,         // Deep linking support

          // Network Inspector (capture + MITM). `supported` is a STATIC capability check (root +
          // endpoints wired in) — the app uses it to enable/disable the Remote entry in the Network
          // Inspector place dropdown and to show the "run the server as root" remediation. The
          // fields below it are the LIVE state (same source as GET /network/status) so a single
          // capabilities check also answers "is it actually on and listening right now" without a
          // second request — `supported: true` does NOT imply capture is enabled or bound.
          networkInspector: {
            supported: isRunningAsRoot() && NETWORK_INSPECTOR_ENDPOINTS_AVAILABLE,
            requiresRoot: true,
            isRoot: isRunningAsRoot(),
            mitmPort: NETWORK_INSPECTOR_MITM_PORT,
            ...(() => {
              const s = networkInspector.getStatus();
              return {
                enabled: s.enabled,
                mitmEnabled: s.mitmEnabled,
                mitmActive: s.mitmActive,
                ...(s.mitmLastError ? { mitmLastError: s.mitmLastError } : {})
              };
            })()
          },
        },
        serverInfo: {
          hostname: os.hostname(),
          platform: os.platform(),
          nodeVersion: process.version
        }
      });
    }

    // ============================================
    // Network Inspector Endpoints
    // ============================================
    if (pathname === '/network/status' && method === 'GET') {
      return sendJson(res, { success: true, status: networkInspector.getStatus() });
    }

    if (pathname === '/network/config' && method === 'GET') {
      return sendJson(res, {
        success: true,
        config: loadNetworkConfig(),
        status: networkInspector.getStatus()
      });
    }

    if (pathname === '/network/config' && (method === 'PUT' || method === 'POST')) {
      const body = await readBody(req);
      const params = (parseBody(body as string, req.headers['content-type']) || {}) as Record<string, unknown>;
      const merged = { ...loadNetworkConfig(), ...sanitizeNetworkConfig(params) };
      saveNetworkConfig(merged);
      applyNetworkConfig(merged);
      return sendJson(res, { success: true, config: merged, status: networkInspector.getStatus() });
    }

    if (pathname === '/network/events' && method === 'GET') {
      const deviceIp = parsedUrl.searchParams.get('deviceIp') || '';
      const limitRaw = parseInt(parsedUrl.searchParams.get('limit') || '500', 10);
      const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 500;
      if (!deviceIp) return sendError(res, 'deviceIp query param required', 400);
      return sendJson(res, { success: true, events: networkInspector.getEventsForDevice(deviceIp, limit) });
    }

    const networkEventMatch = pathname.match(/^\/network\/event\/(.+)$/);
    if (networkEventMatch && method === 'GET') {
      const event = await networkInspector.getEventDetail(decodeURIComponent(networkEventMatch[1]));
      return sendJson(res, { success: true, event });
    }

    if (pathname === '/network/clear' && method === 'POST') {
      const body = await readBody(req);
      const params = (parseBody(body as string, req.headers['content-type']) || {}) as { deviceIps?: unknown };
      const deviceIps = Array.isArray(params.deviceIps)
        ? params.deviceIps.filter((ip: unknown): ip is string => typeof ip === 'string')
        : undefined;
      const result = networkInspector.clearEventsForDevices(deviceIps);
      return sendJson(res, { success: true, ...result });
    }

    // Best-effort capture-access grant. On a root server capture already works, so this is mostly a
    // no-op; on a non-root Linux server it returns structured remediation the app surfaces.
    if (pathname === '/network/setup-capture' && method === 'POST') {
      const result = await networkInspector.installCaptureAccess();
      return sendJson(res, result);
    }

    // Per-event annotation (session-scoped, not persisted across restarts — matches the local engine).
    const networkEventNoteMatch = pathname.match(/^\/network\/event\/(.+)\/note$/);
    if (networkEventNoteMatch && method === 'POST') {
      const body = await readBody(req);
      const params = (parseBody(body as string, req.headers['content-type']) || {}) as { note?: unknown };
      const note = typeof params.note === 'string' ? params.note.slice(0, 4000) : '';
      networkInspector.setEventNote(decodeURIComponent(networkEventNoteMatch[1]), note);
      return sendJson(res, { success: true });
    }

    // Per-device MITM block/throttle/rewrite/mock rules.
    if (pathname === '/network/traffic-rules' && method === 'GET') {
      return sendJson(res, { success: true, rules: networkInspector.getTrafficRules() });
    }

    const deviceTrafficRulesMatch = pathname.match(/^\/network\/device\/([^\/]+)\/traffic-rules$/);
    if (deviceTrafficRulesMatch && (method === 'PUT' || method === 'POST')) {
      const deviceIp = decodeURIComponent(deviceTrafficRulesMatch[1]);
      if (!isValidIp(deviceIp)) return sendError(res, 'Invalid device IP', 400);
      const body = await readBody(req);
      const params = (parseBody(body as string, req.headers['content-type']) || {}) as { rules?: unknown };
      networkInspector.setDeviceTrafficRules(deviceIp, (params.rules as never) || undefined);
      return sendJson(res, { success: true, rules: networkInspector.getDeviceTrafficRules(deviceIp) });
    }

    // Replay / Edit-&-Resend — re-issue a request from THIS host, optionally through a device's
    // traffic rules. Validation is shared with the local NetworkInspectorReplayRequest handler
    // (roku-dev-studio-network-inspector/input-sanitize) so the two transports can't drift.
    if (pathname === '/network/replay' && method === 'POST') {
      const body = await readBody(req);
      const params = (parseBody(body as string, req.headers['content-type']) || {}) as {
        deviceIp?: unknown;
        input?: unknown;
        applyTrafficRules?: unknown;
        timeoutMs?: unknown;
      };
      const input = sanitizeReplayInput(params.input);
      if (!input) return sendError(res, 'invalid url', 400);
      const deviceIp = typeof params.deviceIp === 'string' ? params.deviceIp.trim() : '';
      const applyTrafficRules = params.applyTrafficRules === true;
      const timeoutMs =
        typeof params.timeoutMs === 'number' && Number.isFinite(params.timeoutMs)
          ? Math.min(MAX_REPLAY_TIMEOUT_MS, Math.max(1000, Math.floor(params.timeoutMs)))
          : undefined;
      const result = await networkInspector.replayRequest({ deviceIp, input, applyTrafficRules, timeoutMs });
      return sendJson(res, result);
    }

    // "Find in content" — cross-request search across URL/headers/bodies for one device.
    if (pathname === '/network/find' && method === 'POST') {
      const body = await readBody(req);
      const params = (parseBody(body as string, req.headers['content-type']) || {}) as {
        deviceIp?: unknown;
        options?: unknown;
      };
      const deviceIp = typeof params.deviceIp === 'string' ? params.deviceIp.trim() : '';
      if (!deviceIp) return sendError(res, 'deviceIp required', 400);
      const options = sanitizeFindOptions(params.options);
      if (!options) return sendJson(res, { success: true, matches: [] });
      const matches = await networkInspector.searchEvents(deviceIp, options);
      return sendJson(res, { success: true, matches });
    }

    // Pause/resume capture for specific devices without disconnecting.
    if (pathname === '/network/recording' && method === 'POST') {
      const body = await readBody(req);
      const params = (parseBody(body as string, req.headers['content-type']) || {}) as {
        deviceIps?: unknown;
        recording?: unknown;
      };
      const deviceIps = Array.isArray(params.deviceIps)
        ? params.deviceIps.filter((ip: unknown): ip is string => typeof ip === 'string' && !!ip.trim())
        : [];
      networkInspector.setRecordingForDevices(deviceIps, params.recording === true);
      return sendJson(res, { success: true });
    }

    // Raw-packet export — written to a temp file and streamed back (see withTempExport).
    if (pathname === '/network/export-pcap' && method === 'GET') {
      const deviceIpsRaw = parsedUrl.searchParams.get('deviceIps') || '';
      const deviceIps = deviceIpsRaw.split(',').map((ip) => ip.trim()).filter(Boolean);
      const { result, buf } = await withTempExport('pcap', 'pcap', (tempPath) =>
        networkInspector.exportPcap(tempPath, deviceIps.length > 0 ? deviceIps : undefined)
      );
      if (!buf) return sendError(res, result.error || 'Export failed', 400);
      const pcapHeaders: Record<string, string> = {
        'Content-Type': 'application/vnd.tcpdump.pcap',
        'Content-Disposition': 'attachment; filename="capture.pcap"',
        'X-Packets-Written': String(result.packetsWritten ?? 0)
      };
      if (res._corsOrigin) pcapHeaders['Access-Control-Allow-Origin'] = res._corsOrigin;
      res.writeHead(200, pcapHeaders);
      res.end(buf);
      return;
    }

    // MITM CA certificate — metadata, then downloadable PEM/CRT so a Roku (or a browser) can trust
    // THIS server's proxy cert. There's no native save dialog on a headless server, so these just
    // serve the bytes directly (a temp file is still the engine's only export API — withTempExport,
    // same as the pcap route above).
    if (pathname === '/network/ca/info' && method === 'GET') {
      return sendJson(res, {
        success: true,
        caInfo: networkInspector.getCaInfo(),
        proxyHostPort: networkInspector.getMitmProxyHostPort()
      });
    }

    if (pathname === '/network/ca/pem' && method === 'GET') {
      const { result, buf } = await withTempExport('ca', 'pem', (tempPath) => networkInspector.exportCaPem(tempPath));
      if (!buf) return sendError(res, result.error || 'Export failed', 400);
      const pemHeaders: Record<string, string> = {
        'Content-Type': 'application/x-pem-file',
        'Content-Disposition': 'attachment; filename="rds-network-inspector-ca.pem"'
      };
      if (res._corsOrigin) pemHeaders['Access-Control-Allow-Origin'] = res._corsOrigin;
      res.writeHead(200, pemHeaders);
      res.end(buf);
      return;
    }

    if (pathname === '/network/ca/cert' && method === 'GET') {
      const { result, buf } = await withTempExport('ca', 'crt', (tempPath) => networkInspector.exportCaCert(tempPath));
      if (!buf) return sendError(res, result.error || 'Export failed', 400);
      const crtHeaders: Record<string, string> = {
        'Content-Type': 'application/x-x509-ca-cert',
        'Content-Disposition': 'attachment; filename="rds-network-inspector-ca.crt"'
      };
      if (res._corsOrigin) crtHeaders['Access-Control-Allow-Origin'] = res._corsOrigin;
      res.writeHead(200, crtHeaders);
      res.end(buf);
      return;
    }

    // Live event/status stream (Server-Sent Events). The app subscribes here for the remote
    // Network Inspector view; only lightweight summaries cross the wire (bodies are fetched on
    // demand via /network/event/:id).
    if (pathname === '/network/stream' && method === 'GET') {
      const sseHeaders: Record<string, string> = {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      };
      if (res._corsOrigin) sseHeaders['Access-Control-Allow-Origin'] = res._corsOrigin;
      res.writeHead(200, sseHeaders);
      const initial = latestNetworkStatus ?? networkInspector.getStatus();
      res.write(`data: ${JSON.stringify({ type: 'status', payload: initial })}\n\n`);
      networkSseClients.add(res);
      const heartbeat = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          /* ignore */
        }
      }, 25000);
      // Clear the heartbeat on ANY end event, not just req 'close'. If the response
      // socket errors, req 'close' may not fire and the interval would leak forever.
      let sseCleaned = false;
      const cleanupSse = () => {
        if (sseCleaned) return;
        sseCleaned = true;
        clearInterval(heartbeat);
        networkSseClients.delete(res);
      };
      req.on('close', cleanupSse);
      res.on('close', cleanupSse);
      res.on('error', cleanupSse);
      return;
    }

    // ============================================
    // BrightScript Debugger — live SSE event stream (per-device REST routes
    // live under /device/:ip/debugger/* further below)
    // ============================================
    if (pathname === '/ts-debugger/stream' && method === 'GET') {
      if (!TS_DEBUGGER_ENDPOINTS_AVAILABLE) {
        return sendError(res, 'TypeScript Debugger is not available on this server', 503);
      }
      const sseHeaders: Record<string, string> = {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      };
      if (res._corsOrigin) sseHeaders['Access-Control-Allow-Origin'] = res._corsOrigin;
      res.writeHead(200, sseHeaders);
      tsDebuggerSseClients.add(res);
      const heartbeat = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          /* ignore */
        }
      }, 25000);
      let sseCleaned = false;
      const cleanupSse = () => {
        if (sseCleaned) return;
        sseCleaned = true;
        clearInterval(heartbeat);
        tsDebuggerSseClients.delete(res);
      };
      req.on('close', cleanupSse);
      res.on('close', cleanupSse);
      res.on('error', cleanupSse);
      return;
    }

    if (pathname === '/debugger/stream' && method === 'GET') {
      if (!DEBUGGER_ENDPOINTS_AVAILABLE) {
        return sendError(res, 'BrightScript Debugger is not available on this server', 503);
      }
      const sseHeaders: Record<string, string> = {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      };
      if (res._corsOrigin) sseHeaders['Access-Control-Allow-Origin'] = res._corsOrigin;
      res.writeHead(200, sseHeaders);
      debuggerSseClients.add(res);
      const heartbeat = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          /* ignore */
        }
      }, 25000);
      let sseCleaned = false;
      const cleanupSse = () => {
        if (sseCleaned) return;
        sseCleaned = true;
        clearInterval(heartbeat);
        debuggerSseClients.delete(res);
      };
      req.on('close', cleanupSse);
      res.on('close', cleanupSse);
      res.on('error', cleanupSse);
      return;
    }

    // ============================================
    // Telnet Debug Console Endpoints
    // ============================================
    
    // Connect to telnet - new path with device IP
    const telnetConnectMatch = pathname.match(/^\/device\/([^\/]+)\/telnet\/connect$/);
    if (telnetConnectMatch && method === 'POST') {
      const deviceIP = telnetConnectMatch[1];
      // Prevent SSRF: telnet* functions eventually call net.Socket.connect, which would
      // DNS-resolve arbitrary hostnames. Match the same guard the /device/:ip/* ECP routes use.
      if (!isValidIp(deviceIP)) {
        return sendError(res, 'Invalid device IP', 400);
      }
      const result = await telnetConnect(deviceIP);
      return sendJson(res, result);
    }
    
    // Connect to telnet — JSON body (deviceIP)
    if (pathname === '/telnet/connect' && method === 'POST') {
      const body = await readBody(req);
      const params = parseBody(body, req.headers['content-type']);
      
      if (!params || !params.deviceIP) {
        return sendError(res, 'Missing deviceIP parameter', 400);
      }
      if (!isValidIp(params.deviceIP)) {
        return sendError(res, 'Invalid device IP', 400);
      }
      
      const result = await telnetConnect(params.deviceIP);
      return sendJson(res, result);
    }
    
    // Disconnect telnet - new path with device IP
    const telnetDisconnectMatch = pathname.match(/^\/device\/([^\/]+)\/telnet\/disconnect$/);
    if (telnetDisconnectMatch && method === 'POST') {
      const deviceIP = telnetDisconnectMatch[1];
      if (!isValidIp(deviceIP)) {
        return sendError(res, 'Invalid device IP', 400);
      }
      // Find session by device IP and close it
      for (const [sessionId, session] of telnetSessions.entries()) {
        if (session.deviceIP === deviceIP) {
          telnetSessionClose(sessionId);
          return sendJson(res, { success: true });
        }
      }
      return sendJson(res, { success: true, message: 'No active session for this device' });
    }

    // Clear in-memory relay buffer without closing the Roku telnet socket
    const telnetClearBufferMatch = pathname.match(/^\/device\/([^\/]+)\/telnet\/clear-buffer$/);
    if (telnetClearBufferMatch && method === 'POST') {
      const deviceIP = telnetClearBufferMatch[1];
      if (!isValidIp(deviceIP)) {
        return sendError(res, 'Invalid device IP', 400);
      }
      return sendJson(res, telnetClearBuffer(deviceIP));
    }
    
    // Disconnect telnet — JSON body (sessionId)
    if (pathname === '/telnet/disconnect' && method === 'POST') {
      const body = await readBody(req);
      const params = parseBody(body, req.headers['content-type']);
      
      if (!params || !params.sessionId) {
        return sendError(res, 'Missing sessionId parameter', 400);
      }
      
      telnetSessionClose(params.sessionId);
      return sendJson(res, { success: true });
    }
    
    // Get telnet session status
    const telnetStatusMatch = pathname.match(/^\/telnet\/status\/([^\/]+)$/);
    if (telnetStatusMatch && method === 'GET') {
      const sessionId = telnetStatusMatch[1];
      return sendJson(res, telnetStatus(sessionId));
    }
    
    // List all telnet sessions
    if (pathname === '/telnet/sessions' && method === 'GET') {
      const sessions: Array<{
        sessionId: string;
        deviceIP: unknown;
        connected: boolean;
        clients: number;
        lastActivity: unknown;
      }> = [];
      for (const [sessionId, session] of telnetSessions.entries()) {
        sessions.push({
          sessionId,
          deviceIP: session.deviceIP,
          connected: session.socket && !session.socket.destroyed,
          clients: session.wsClients.size,
          lastActivity: session.lastActivity
        });
      }
      return sendJson(res, { sessions });
    }

    // ============================================
    // Telnet System Commands Endpoints (Port 8080)
    // ============================================
    
    // Connect to telnet system (port 8080)
    const telnetSystemConnectMatch = pathname.match(/^\/device\/([^\/]+)\/telnet-system\/connect$/);
    if (telnetSystemConnectMatch && method === 'POST') {
      const deviceIP = telnetSystemConnectMatch[1];
      if (!isValidIp(deviceIP)) {
        return sendError(res, 'Invalid device IP', 400);
      }
      const port = parseTelnetSystemPort(parsedUrl);
      if (port === null) return sendError(res, 'Unsupported port', 400);
      const result = await telnetSystemConnect(deviceIP, port);
      return sendJson(res, result);
    }
    
    // Disconnect telnet system
    const telnetSystemDisconnectMatch = pathname.match(/^\/device\/([^\/]+)\/telnet-system\/disconnect$/);
    if (telnetSystemDisconnectMatch && method === 'POST') {
      const deviceIP = telnetSystemDisconnectMatch[1];
      if (!isValidIp(deviceIP)) {
        return sendError(res, 'Invalid device IP', 400);
      }
      const port = parseTelnetSystemPort(parsedUrl);
      if (port === null) return sendError(res, 'Unsupported port', 400);
      const result = await telnetSystemDisconnect(deviceIP, port);
      return sendJson(res, result);
    }
    
    // Send command to telnet system
    const telnetSystemSendMatch = pathname.match(/^\/device\/([^\/]+)\/telnet-system\/send$/);
    if (telnetSystemSendMatch && method === 'POST') {
      const deviceIP = telnetSystemSendMatch[1];
      if (!isValidIp(deviceIP)) {
        return sendError(res, 'Invalid device IP', 400);
      }
      const body = await readBody(req);
      const params = parseBody(body, req.headers['content-type']);
      
      if (!params || !params.command) {
        return sendError(res, 'Missing command parameter', 400);
      }
      
      const port = parseTelnetSystemPort(parsedUrl);
      if (port === null) return sendError(res, 'Unsupported port', 400);
      const result = await telnetSystemSend(deviceIP, params.command, port);
      return sendJson(res, result);
    }
    
    // Get telnet system status
    const telnetSystemStatusMatch = pathname.match(/^\/device\/([^\/]+)\/telnet-system\/status$/);
    if (telnetSystemStatusMatch && method === 'GET') {
      const deviceIP = telnetSystemStatusMatch[1];
      if (!isValidIp(deviceIP)) {
        return sendError(res, 'Invalid device IP', 400);
      }
      const port = parseTelnetSystemPort(parsedUrl);
      if (port === null) return sendError(res, 'Unsupported port', 400);
      const result = await telnetSystemStatus(deviceIP, port);
      return sendJson(res, result);
    }
    
    // Get buffered data from telnet system (for polling-based approach)
    const telnetSystemDataMatch = pathname.match(/^\/device\/([^\/]+)\/telnet-system\/data$/);
    if (telnetSystemDataMatch && method === 'GET') {
      const deviceIP = telnetSystemDataMatch[1];
      const port = parseTelnetSystemPort(parsedUrl);
      if (port === null) return sendError(res, 'Unsupported port', 400);
      const connection = telnetSystemConnections.get(telnetSystemKey(deviceIP, port));
      
      if (!connection) {
        return sendJson(res, { success: false, error: 'Not connected' });
      }
      
      // Return buffered data and clear buffer
      const data = connection.buffer;
      connection.buffer = '';
      return sendJson(res, { success: true, data });
    }

    // Discover devices
    if (pathname === '/devices' && method === 'GET') {
      const devices = await discoverDevices();
      return sendJson(res, { success: true, devices });
    }

    // Get cached devices (fast)
    if (pathname === '/devices/cached' && method === 'GET') {
      return sendJson(res, { success: true, devices: Array.from(cachedDevices.values()) });
    }

    // Device-specific endpoints
    const deviceMatch = pathname.match(/^\/device\/([^\/]+)(.*)$/);
    if (deviceMatch) {
      const ip = deviceMatch[1];
      const subPath = deviceMatch[2];
      if (!isValidIp(ip)) {
        return sendError(res, 'Invalid device IP', 400);
      }

      // Every /device/:ip/debugger/* route below assumes `debugSessionController` is real —
      // fail clearly here instead of every individual handler throwing on a null dereference.
      if (subPath.startsWith('/debugger/') && !DEBUGGER_ENDPOINTS_AVAILABLE) {
        return sendError(res, 'BrightScript Debugger is not available on this server', 503);
      }

      if (subPath.startsWith('/ts-debugger/') && !TS_DEBUGGER_ENDPOINTS_AVAILABLE) {
        return sendError(res, 'TypeScript Debugger is not available on this server', 503);
      }

      // Get device info
      if (subPath === '/info' && method === 'GET') {
        try {
          const deviceInfo = await getDeviceInfo(ip);
          return sendJson(res, { success: true, deviceInfo });
        } catch (error) {
          return sendError(res, errMsg(error));
        }
      }

      // Key press
      const keypressMatch = subPath.match(/^\/keypress\/(.+)$/);
      if (keypressMatch && method === 'POST') {
        const key = decodeURIComponent(keypressMatch[1]);
        const result = await keypress(ip, key);
        return sendJson(res, result);
      }

      // Launch app
      const launchMatch = subPath.match(/^\/launch\/(.+)$/);
      if (launchMatch && method === 'POST') {
        const appId = launchMatch[1];
        const body = await readBody(req);
        const params = parseJson(body);
        // `launch()` in roku-dev-studio-api only appends query params when they are a
        // string. If the client sent `{ params: { contentId: '…' } }` we'd otherwise
        // silently drop them and launch the app with no parameters.
        let launchParams: string | undefined;
        if (params && params.params != null) {
          if (typeof params.params === 'string') {
            launchParams = params.params;
          } else if (typeof params.params === 'object') {
            launchParams = Object.entries(params.params)
              .map(
                ([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`
              )
              .join('&');
          }
        }
        // Auto Connect → TS: `{ inspect: true }` on a dev launch adds `inspect=true` (the OS 16 launch then holds
        // the program for the Hermes inspector) and this server attaches its own TS session once 9999 answers.
        const inspect = appId === 'dev' && params?.inspect === true && TS_DEBUGGER_ENDPOINTS_AVAILABLE;
        if (inspect) {
          const q = new URLSearchParams(launchParams);
          q.set('inspect', 'true');
          launchParams = q.toString();
        }
        const result = await launch(ip, appId, launchParams);
        if (inspect && result.success) {
          log(`[TS Debugger] launch/dev?inspect=true on ${ip} — waiting for the inspector`);
          tsAutoAttach(ip);
        }
        return sendJson(res, result);
      }

      // Query endpoints (short-TTL cache — same TTL as minimum Device Performance sample interval)
      if (subPath.startsWith('/query/') && method === 'GET') {
        // `subPath` comes from `pathname`, so a query string (e.g. app-object-counts'
        // `?format=app-and-group-totals`) must be re-attached or the device never sees it.
        const endpoint = subPath + parsedUrl.search;
        const cached = tryRelayQueryCache(ip, endpoint);
        if (cached != null) {
          return sendJson(res, cached);
        }
        const result = await query(ip, endpoint);
        storeRelayQueryCache(ip, endpoint, result);
        return sendJson(res, result);
      }

      // POST endpoints (sgrendezvous, fwbeacons, etc.)
      if (subPath.startsWith('/post/') && method === 'POST') {
        const endpoint = subPath.replace('/post', '');
        const result = await post(ip, endpoint);
        return sendJson(res, result);
      }

      // Input text (shared implementation with roku-dev-studio-api — Lit_ keypress sequence)
      if (subPath === '/input-text' && method === 'POST') {
        const body = await readBody(req);
        const params = parseJson(body);
        if (!params || !params.text) {
          return sendError(res, 'Missing text parameter', 400);
        }

        const result = await inputText(ip, params.text, { timeout: 2000, inputKeyDelayMs: 100 });
        return sendJson(res, {
          success: result.success,
          results: result.results,
          ...(result.error && { error: result.error }),
          ...(result.index != null && { index: result.index })
        });
      }

      // Deep link
      if (subPath === '/deeplink' && method === 'POST') {
        const body = await readBody(req);
        const params = parseJson(body);
        if (!params || !params.appId) {
          return sendError(res, 'Missing appId parameter', 400);
        }

        const result = await deeplink(ip, params.appId, params.contentId, params.mediaType, { extraParams: params.params });
        return sendJson(res, result);
      }

      // Get app icon
      const iconMatch = subPath.match(/^\/icon\/(.+)$/);
      if (iconMatch && method === 'GET') {
        const appId = decodeURIComponent(iconMatch[1]);
        const result = await getIcon(ip, appId);
        return sendJson(res, result);
      }

      // Roku hardware image (UPnP device-image / iconList)
      if (subPath === '/hardware-image' && method === 'GET') {
        const imgResult = await fetchDeviceHardwareImage(ip);
        if (!imgResult.success) {
          const errStatus =
            typeof imgResult.statusCode === 'number' && imgResult.statusCode >= 400
              ? imgResult.statusCode
              : 502;
          return sendError(res, imgResult.error || 'Image fetch failed', errStatus);
        }
        const binHeaders = {
          'Content-Type': imgResult.contentType || 'image/png',
          'Cache-Control': 'public, max-age=3600',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization'
        };
        if (res._corsOrigin) binHeaders['Access-Control-Allow-Origin'] = res._corsOrigin;
        res.writeHead(200, binHeaders);
        res.end(imgResult.buffer);
        return;
      }

      // Sideload (requires password) — multipart upload only (the .zip bytes go straight to the device)
      if (subPath === '/sideload' && method === 'POST') {
        const contentType = req.headers['content-type'] || '';
        let zipData: Buffer | null = null;
        let uploadName = '';
        let password = null;
        let remoteDebugFlag = false;
        let inspectFlag = false;

        if (contentType.includes('multipart/form-data')) {
          const boundaryMatch = contentType.match(/boundary=([^;]+)/);
          if (!boundaryMatch) {
            log(`Sideload: No boundary found in content-type: ${contentType}`);
            return sendError(res, 'Invalid multipart boundary', 400);
          }

          const boundary = boundaryMatch[1].trim();
          log(`Sideload: Processing multipart upload with boundary: ${boundary}`);

          const buffer = await readBodyBuffer(req);
          log(`Sideload: Received ${buffer.length} bytes`);

          const parts = parseMultipart(buffer, boundary) as Record<string, any>;
          log(`Sideload: Parsed fields: ${Object.keys(parts).join(', ')}`);

          password = parts.password;
          remoteDebugFlag = parts.remotedebug === '1' || parts.remotedebug === 'true';
          // RSG 2.0 + TypeScript flag on the desktop. Without a TS controller here nobody could attach, and an
          // `inspect` launch would hold the app for a debugger that never comes — so the flag is dropped.
          inspectFlag = (parts.inspect === '1' || parts.inspect === 'true') && TS_DEBUGGER_ENDPOINTS_AVAILABLE;
          if (!inspectFlag && (parts.inspect === '1' || parts.inspect === 'true')) log(`Sideload: inspect=1 ignored — TypeScript Debugger unavailable on this server`);

          if (parts.file && parts.file.data) {
            // Forward the uploaded bytes straight to the device. They used to be written under
            // TEMP_DIR only so the path-based sideloadChannel could read them back (then deleted) —
            // a disk round-trip that failed every sideload with ENOENT once the host's tmp cleaner
            // had pruned the directory.
            const uploaded: Buffer = parts.file.data;
            zipData = uploaded;
            uploadName = String(parts.file.filename || '');
            log(`Sideload: Received upload ${uploadName || '(unnamed)'} (${uploaded.length} bytes)`);
          } else {
            log(`Sideload: No file data found. Parts: ${JSON.stringify(Object.keys(parts))}`);
          }
        }

        if (!zipData || !password) {
          return sendError(res, 'Missing file or password', 400);
        }

        try {
          // remotedebug=1 / inspect=1 ride on the Replace; the chain closes the running channel first so the
          // flags are honored without a Delete (which wipes the dev channel's registry). An identical build
          // is relaunched with `?inspect=true` so the TS debugger still gets its hold.
          const extraFields = [
            ...(remoteDebugFlag ? [{ name: 'remotedebug', value: '1' }] : []),
            ...(inspectFlag ? [{ name: 'inspect', value: '1' }] : [])
          ];
          const result = await sideloadChannel({
            ip,
            zipData,
            filename: uploadName,
            password,
            log: (msg) => log(msg),
            ...(extraFields.length ? { extraFields } : {}),
            ...(inspectFlag ? { launchPath: '/launch/dev?inspect=true' } : {})
          });
          if (inspectFlag && result.success) {
            log(`[TS Debugger] inspect install on ${ip} — waiting for the inspector`);
            tsAutoAttach(ip);
          }
          return sendJson(res, result);
        } catch (error) {
          return sendJson(res, { success: false, error: `Upload failed: ${errMsg(error)}` });
        }
      }

      // Delete sideloaded channel (shared logic in lib/roku-plugin-install.js)
      if (subPath === '/delete-sideload' && method === 'POST') {
        const body = await readBody(req);
        const contentType = req.headers['content-type'] || '';
        const params = parseBody(body, contentType);
        if (!params || !params.password) {
          return sendError(res, 'Missing password', 400);
        }
        try {
          const result = await deleteSideload({ ip, password: params.password, log: (msg) => log(msg) });
          return sendJson(res, result);
        } catch (error) {
          return sendJson(res, { success: false, error: `Delete failed: ${errMsg(error)}` });
        }
      }

      // Developer password: Digest GET http://device/ (no screenshot)
      if (subPath === '/verify-dev-auth' && method === 'POST') {
        const body = await readBody(req);
        const contentType = req.headers['content-type'] || '';
        const params = parseBody(body, contentType);
        if (!params || !params.password) {
          return sendError(res, 'Missing password', 400);
        }
        try {
          const result = await verifyDeveloperDigestAuth({ ip, password: params.password });
          return sendJson(res, result);
        } catch (error) {
          return sendJson(res, { success: false, error: `Verify failed: ${errMsg(error)}` });
        }
      }

      // Developer-web proxy for the desktop's Application Packager / MCP `create_package`: roku-dev-studio-api's
      // lib/package-signing.ts runs on the desktop with this route as its DevWebTransport — one Digest round to the
      // device's port 80 per call, request and reply bodies base64 in JSON. Only Roku's signing pages and their
      // package downloads (DEV_WEB_PROXY_PATHS); not a general proxy. Advertised as capabilities.devWeb.
      if (subPath === '/dev-web' && method === 'POST') {
        let params;
        try {
          params = parseJson(await readBody(req, MAX_UPLOAD_BODY_BYTES));
        } catch (error) {
          return sendError(res, errMsg(error), 413);
        }
        if (!params || !params.password) return sendError(res, 'Missing password', 400);
        const devPath = typeof params.path === 'string' ? params.path : '';
        if (!DEV_WEB_PROXY_PATHS.test(devPath)) return sendError(res, 'Path not allowed', 400);
        const timeoutMs = Number(params.timeoutMs);
        try {
          const reply = await httpDigestRequest({
            ip,
            password: params.password,
            path: devPath,
            method: params.method === 'POST' ? 'POST' : 'GET',
            ...(typeof params.body === 'string' ? { body: Buffer.from(params.body, 'base64') } : {}),
            ...(typeof params.contentType === 'string' ? { headers: { 'Content-Type': params.contentType } } : {}),
            timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 120000,
            maxResponseBytes: DEV_WEB_PROXY_MAX_RESPONSE_BYTES
          });
          return sendJson(res, { success: true, statusCode: reply.statusCode, body: reply.body.toString('base64') });
        } catch (error) {
          return sendJson(res, { success: false, error: `Developer web request failed: ${errMsg(error)}` });
        }
      }

      // Screenshot (single implementation in lib/roku-screenshot.js; same as Dev App / Action Executor)
      if (subPath === '/screenshot' && method === 'POST') {
        const body = await readBody(req);
        const contentType = req.headers['content-type'] || '';
        const params = parseBody(body, contentType);
        log(`Screenshot request - body: "${body}", contentType: "${contentType}", parsed params:`, params);
        
        if (!params || !params.password) {
          return sendError(res, 'Missing password', 400);
        }

        try {
          let waitAfterTriggerMs: number | undefined;
          if (params.waitAfterTriggerMs != null && params.waitAfterTriggerMs !== '') {
            const parsed = parseInt(String(params.waitAfterTriggerMs), 10);
            if (Number.isFinite(parsed) && parsed >= 0) waitAfterTriggerMs = parsed;
          }
          const result = await captureRokuScreenshot({
            ip,
            password: params.password,
            waitAfterTriggerMs,
            log: (msg) => log(msg)
          });
          if (result.success) {
            return sendJson(res, {
              success: true,
              url: `data:image/jpeg;base64,${result.imageBuffer.toString('base64')}`,
              message: 'Screenshot captured!'
            });
          }
          return sendJson(res, { success: false, error: result.error });
        } catch (error) {
          log(`Screenshot error: ${errMsg(error)}`);
          return sendJson(res, { success: false, error: `Screenshot failed: ${errMsg(error)}` });
        }
      }

      // RALE endpoints
      if (subPath === '/rale/wake' && method === 'POST') {
        const body = await readBody(req);
        const params = parseJson(body);
        const port = params?.port || 49200;
        const result = await raleWake(ip, port);
        return sendJson(res, result);
      }

      if (subPath === '/rale/connect' && method === 'POST') {
        const body = await readBody(req);
        const params = parseJson(body);
        const port = params?.port || 49200;
        log(`RALE: Connecting to ${ip}:${port}...`);
        const result = await raleConnect(ip, port, {
          onClose: (cid) => log(`RALE: Socket closed for ${cid}`)
        });
        if (result.success) {
          log(`RALE: Connected to ${result.connectionId}`);
        }
        return sendJson(res, result);
      }

      if (subPath === '/rale/command' && method === 'POST') {
        const body = await readBody(req);
        const params = parseJson(body);
        if (!params || !params.connectionId || !params.command) {
          return sendError(res, 'Missing connectionId or command', 400);
        }
        log(`RALE: Sending command '${params.command}' to ${params.connectionId}`);
        const result = await raleCommand(params.connectionId, params.command, params.args, {
          timeoutMs: params.timeoutMs
        });
        if (result.success) {
          log(`RALE: Complete response received for command '${params.command}'`);
        }
        return sendJson(res, result);
      }

      if (subPath === '/rale/disconnect' && method === 'POST') {
        const body = await readBody(req);
        const params = parseJson(body);
        if (!params || !params.connectionId) {
          return sendError(res, 'Missing connectionId', 400);
        }
        const result = raleDisconnect(params.connectionId);
        return sendJson(res, result);
      }

      // BrightScript Debugger (control port 8081). The session runs on this server (real
      // network access to the device); events fan out over /debugger/stream. Every route
      // wraps the controller call so a rejection (e.g. "No debug session for X. Attach
      // first.") becomes a normal { success: false } response instead of a 500.
      if (subPath === '/debugger/attach' && method === 'POST') {
        try {
          const attachResult = await debugSessionController.attach(ip);
          return sendJson(res, attachResult.ok ? { success: true } : { success: false, error: attachResult.error || 'Attach failed.' });
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) });
        }
      }

      if (subPath === '/debugger/detach' && method === 'POST') {
        try {
          await debugSessionController.detach(ip);
          return sendJson(res, { success: true });
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) });
        }
      }

      if (subPath === '/debugger/status' && method === 'GET') {
        return sendJson(res, { success: true, data: debugSessionController.status(ip) });
      }

      // Read-only views for pollers (the desktop's MCP bridge): the retained stop snapshot the SSE
      // stream already carried (null while running / since resumed) and the client-owned breakpoint
      // cache. Sync controller reads — no session required, nothing to reject.
      if (subPath === '/debugger/stop' && method === 'GET') {
        return sendJson(res, { success: true, data: debugSessionController.getStop(ip) });
      }

      if (subPath === '/debugger/breakpoints' && method === 'GET') {
        return sendJson(res, { success: true, data: debugSessionController.getBreakpoints(ip) });
      }

      if (subPath === '/debugger/continue' && method === 'POST') {
        try {
          await debugSessionController.continue(ip);
          return sendJson(res, { success: true });
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) });
        }
      }

      if (subPath === '/debugger/pause' && method === 'POST') {
        try {
          await debugSessionController.pause(ip);
          return sendJson(res, { success: true });
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) });
        }
      }

      const debugStepMatch = subPath.match(/^\/debugger\/(step-over|step-in|step-out)$/);
      if (debugStepMatch && method === 'POST') {
        try {
          const body = await readBody(req);
          const params = parseJson(body) || {};
          const threadIndex = typeof params.threadIndex === 'number' ? params.threadIndex : undefined;
          if (debugStepMatch[1] === 'step-over') await debugSessionController.stepOver(ip, threadIndex);
          else if (debugStepMatch[1] === 'step-in') await debugSessionController.stepIn(ip, threadIndex);
          else await debugSessionController.stepOut(ip, threadIndex);
          return sendJson(res, { success: true });
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) });
        }
      }

      if (subPath === '/debugger/stack-trace' && method === 'POST') {
        try {
          const body = await readBody(req);
          const params = parseJson(body) || {};
          const threadIndex = typeof params.threadIndex === 'number' ? params.threadIndex : undefined;
          const data = await debugSessionController.stackTrace(ip, threadIndex);
          return sendJson(res, { success: true, data });
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) });
        }
      }

      if (subPath === '/debugger/variables' && method === 'POST') {
        try {
          const body = await readBody(req);
          const params = parseJson(body) || {};
          const data = await debugSessionController.variables(ip, {
            threadIndex: params.threadIndex,
            stackFrameIndex: params.stackFrameIndex,
            variablePath: params.variablePath
          });
          return sendJson(res, { success: true, data });
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) });
        }
      }

      if (subPath === '/debugger/execute' && method === 'POST') {
        const body = await readBody(req);
        const params = parseJson(body);
        if (!params || typeof params.sourceCode !== 'string') {
          return sendError(res, 'Missing sourceCode', 400);
        }
        try {
          const data = await debugSessionController.execute(ip, params.sourceCode, {
            threadIndex: params.threadIndex,
            stackFrameIndex: params.stackFrameIndex
          });
          return sendJson(res, { success: true, data });
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) });
        }
      }

      if (subPath === '/debugger/add-breakpoints' && method === 'POST') {
        try {
          const body = await readBody(req);
          const params = parseJson(body) || {};
          const data = await debugSessionController.addBreakpoints(ip, params.breakpoints);
          return sendJson(res, { success: true, data });
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) });
        }
      }

      // Exception breakpoints (Roku OS 14.1+, protocol 3.3): `filters` = [{ filter: 'caught'|'uncaught', conditionExpression? }].
      if (subPath === '/debugger/set-exception-breakpoints' && method === 'POST') {
        try {
          const body = await readBody(req);
          const params = parseJson(body) || {};
          const data = await debugSessionController.setExceptionBreakpoints(ip, normalizeExceptionFilters(params.filters));
          return sendJson(res, { success: true, data });
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) });
        }
      }

      if (subPath === '/debugger/remove-breakpoints-by-location' && method === 'POST') {
        try {
          const body = await readBody(req);
          const params = parseJson(body) || {};
          const data = await debugSessionController.removeBreakpointsByLocation(
            ip,
            Array.isArray(params.locations) ? params.locations : []
          );
          return sendJson(res, { success: true, data });
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) });
        }
      }

      // TypeScript (RSG 2.0 / Hermes) debugger on CDP port 9999 — the server owns one shared session per
      // device and fans events over /ts-debugger/stream. Every route wraps the shared controller call so a
      // rejection ("Attach first." etc.) becomes a normal { success: false } instead of a 500.
      if (subPath === '/ts-debugger/attach' && method === 'POST') {
        try {
          tsNoteHeapPollMs(ip, (parseJson(await readBody(req)) || {}).heapPollMs);
          const st = await tsDebugSessionController.attach(ip);
          if (st.state === 'error') return sendJson(res, { success: false, error: st.error || 'Attach failed.', data: st });
          return sendJson(res, { success: true, data: st });
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) });
        }
      }

      if (subPath === '/ts-debugger/detach' && method === 'POST') {
        try {
          await tsDebugSessionController.detach(ip);
          return sendJson(res, { success: true });
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) });
        }
      }

      if (subPath === '/ts-debugger/status' && method === 'GET') {
        return sendJson(res, { success: true, data: tsDebugSessionController.status(ip) });
      }

      if (subPath === '/ts-debugger/probe' && method === 'GET') {
        try {
          const targets = tsFetchHermesTargets ? await tsFetchHermesTargets(ip, 1500) : null;
          const first = targets && targets[0];
          return sendJson(res, { success: true, data: first ? { running: true, ...first } : { running: false } });
        } catch (error) {
          return sendJson(res, { success: true, data: { running: false, error: errMsg(error) } });
        }
      }

      if (subPath === '/ts-debugger/pause' && method === 'POST') {
        try { await tsDebugSessionController.pause(ip); return sendJson(res, { success: true }); }
        catch (error) { return sendJson(res, { success: false, error: errMsg(error) }); }
      }

      if (subPath === '/ts-debugger/continue' && method === 'POST') {
        try { await tsDebugSessionController.resume(ip); return sendJson(res, { success: true }); }
        catch (error) { return sendJson(res, { success: false, error: errMsg(error) }); }
      }

      if (subPath === '/ts-debugger/step' && method === 'POST') {
        try {
          const kind = (parseJson(await readBody(req)) || {}).kind;
          if (kind === 'in') await tsDebugSessionController.stepIn(ip);
          else if (kind === 'out') await tsDebugSessionController.stepOut(ip);
          else await tsDebugSessionController.stepOver(ip);
          return sendJson(res, { success: true });
        } catch (error) { return sendJson(res, { success: false, error: errMsg(error) }); }
      }

      if (subPath === '/ts-debugger/evaluate' && method === 'POST') {
        try {
          const params = parseJson(await readBody(req)) || {};
          const data = await tsDebugSessionController.evaluate(ip, String(params.expression || ''), typeof params.frameIndex === 'number' ? params.frameIndex : undefined);
          return sendJson(res, { success: true, data });
        } catch (error) { return sendJson(res, { success: false, error: errMsg(error) }); }
      }

      if (subPath === '/ts-debugger/variables' && method === 'POST') {
        try {
          const params = parseJson(await readBody(req)) || {};
          const data = await tsDebugSessionController.variables(ip, String(params.objectId || ''));
          return sendJson(res, { success: true, data });
        } catch (error) { return sendJson(res, { success: false, error: errMsg(error) }); }
      }

      if (subPath === '/ts-debugger/console' && method === 'POST') {
        try {
          const params = parseJson(await readBody(req)) || {};
          const data = tsDebugSessionController.console(ip, typeof params.afterCursor === 'number' ? params.afterCursor : 0);
          return sendJson(res, { success: true, data });
        } catch (error) { return sendJson(res, { success: false, error: errMsg(error) }); }
      }

      if (subPath === '/ts-debugger/errors' && method === 'GET') {
        return sendJson(res, { success: true, data: tsDebugSessionController.errors(ip) });
      }

      if (subPath === '/ts-debugger/set-breakpoint' && method === 'POST') {
        try {
          const params = parseJson(await readBody(req)) || {};
          // The desktop pre-resolves the compiled position from its own source map (the relay has none).
          const g = params.generated;
          const generated = g && typeof g === 'object' && typeof g.line === 'number' && typeof g.column === 'number' ? { line: g.line, column: g.column } : undefined;
          const data = await tsDebugSessionController.setBreakpoint(ip, String(params.file || ''), Number(params.line), typeof params.condition === 'string' ? params.condition : undefined, generated);
          return sendJson(res, { success: true, data });
        } catch (error) { return sendJson(res, { success: false, error: errMsg(error) }); }
      }

      if (subPath === '/ts-debugger/remove-breakpoint' && method === 'POST') {
        try {
          const params = parseJson(await readBody(req)) || {};
          await tsDebugSessionController.removeBreakpoint(ip, String(params.id || ''));
          return sendJson(res, { success: true });
        } catch (error) { return sendJson(res, { success: false, error: errMsg(error) }); }
      }

      if (subPath === '/ts-debugger/set-exception-breakpoints' && method === 'POST') {
        try {
          const params = parseJson(await readBody(req)) || {};
          const data = await tsDebugSessionController.setExceptionBreakpoints(ip, { caught: !!params.caught, uncaught: !!params.uncaught });
          return sendJson(res, { success: true, data });
        } catch (error) { return sendJson(res, { success: false, error: errMsg(error) }); }
      }

      if (subPath === '/ts-debugger/set-watches' && method === 'POST') {
        try {
          const params = parseJson(await readBody(req)) || {};
          const data = tsDebugSessionController.setWatches(ip, Array.isArray(params.watches) ? params.watches.filter((w: unknown): w is string => typeof w === 'string') : []);
          return sendJson(res, { success: true, data });
        } catch (error) { return sendJson(res, { success: false, error: errMsg(error) }); }
      }

      if (subPath === '/ts-debugger/perf-start' && method === 'POST') {
        try {
          const params = parseJson(await readBody(req)) || {};
          tsNoteHeapPollMs(ip, params.heapPollMs);
          const data = await tsDebugSessionController.perfStart(ip, typeof params.serial === 'string' ? params.serial : undefined);
          return sendJson(res, { success: true, data });
        } catch (error) { return sendJson(res, { success: false, error: errMsg(error) }); }
      }

      if (subPath === '/ts-debugger/perf-stop' && method === 'POST') {
        try { await tsDebugSessionController.perfStop(ip); return sendJson(res, { success: true }); }
        catch (error) { return sendJson(res, { success: false, error: errMsg(error) }); }
      }

      if (subPath === '/ts-debugger/collect-garbage' && method === 'POST') {
        try {
          const data = await tsDebugSessionController.collectGarbage(ip);
          return sendJson(res, { success: true, data });
        } catch (error) { return sendJson(res, { success: false, error: errMsg(error) }); }
      }

      // Heap snapshot: streamed as the raw .heapsnapshot JSON body (it can be 100+ MB — never wrap it in
      // the { success, data } envelope). The desktop app pipes this straight to a file the user picked.
      if (subPath === '/ts-debugger/heap-snapshot' && method === 'GET') {
        try {
          const snap = await tsDebugSessionController.heapSnapshotJson(ip);
          res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(snap.json) });
          return res.end(snap.json);
        } catch (error) {
          return sendJson(res, { success: false, error: errMsg(error) }, 500);
        }
      }
    }

    // 404 for unknown routes
    return sendError(res, 'Not Found', 404);

  } catch (error) {
    log('Error handling request:', error);
    return sendError(res, errMsg(error));
  }
}

// ============================================
// Start Server
// ============================================

const server = http.createServer(handleRequest);

// Handle WebSocket upgrade for telnet streaming
server.on('upgrade', (req, socket, head) => {
  // The raw upgrade socket can emit 'error' (client abort during handshake) with no
  // listener → uncaughtException → process crash. Attach one before any other work.
  socket.on('error', () => socket.destroy());

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return;
  }
  const pathname = parsedUrl.pathname;

  if (RELAY_TOKEN && !isAuthorized(req, parsedUrl)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }

  // Check if this is a telnet stream request: /telnet/stream/{sessionId}
  const match = pathname.match(/^\/telnet\/stream\/([^\/]+)$/);
  if (match) {
    const sessionId = match[1];
    const skipBuffer = parsedUrl.searchParams.get('skipBuffer') === '1';
    handleTelnetWebSocket(req, socket, head, sessionId, { skipBuffer });
  } else {
    // Not a telnet WebSocket, reject
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
  }
});

server.listen(PORT, '0.0.0.0', () => {
  log(`==============================================`);
  log(`Roku Remote Server started`);
  log(`Port: ${PORT}`);
  log(`Hostname: ${os.hostname()}`);
  log(`==============================================`);
  log(`📚 Swagger API Docs: http://localhost:${PORT}/api-docs`);
  log(`==============================================`);
  log(`API Endpoints:`);
  log(`  GET  /health              - Server health check`);
  log(`  GET  /capabilities        - Get server capabilities`);
  log(`  GET  /api-docs            - Swagger UI documentation`);
  log(`  GET  /devices             - Discover all Roku devices`);
  log(`  GET  /devices/cached      - Get cached devices (fast)`);
  log(`  GET  /device/:ip/info     - Get device info`);
  log(`  POST /device/:ip/keypress/:key - Send key press`);
  log(`  POST /device/:ip/launch/:appId - Launch an app`);
  log(`  GET  /device/:ip/query/*  - Query endpoint`);
  log(`  POST /device/:ip/post/*   - POST endpoint`);
  log(`  POST /device/:ip/dev-web  - Developer-web proxy (Application Packager: package / rekey)`);
  log(`==============================================`);
  log(`Telnet Debug Console (Port 8085):`);
  log(`  POST /device/:ip/telnet/connect    - Start telnet session`);
  log(`  POST /device/:ip/telnet/disconnect - End telnet session`);
  log(`  POST /device/:ip/telnet/clear-buffer - Clear relay log buffer (keep socket)`);
  log(`  GET  /telnet/sessions              - List all sessions`);
  log(`  GET  /telnet/status/:sessionId     - Check session status`);
  log(`  WSS  /telnet/stream/:sessionId     - WebSocket log stream`);
  log(`==============================================`);
  log(`Telnet System Commands (Port 8080):`);
  log(`  POST /device/:ip/telnet-system/connect    - Connect to system console`);
  log(`  POST /device/:ip/telnet-system/disconnect - Disconnect from system console`);
  log(`  POST /device/:ip/telnet-system/send        - Send command`);
  log(`  GET  /device/:ip/telnet-system/status      - Check connection status`);
  log(`  GET  /device/:ip/telnet-system/data       - Get buffered data`);
  log(`==============================================`);
  if (RELAY_TOKEN) {
    log(`🔒 Auth: shared-secret token REQUIRED (Authorization: Bearer … or ?token=…)`);
  } else {
    log(`⚠️  Auth: DISABLED — anyone who can reach this port can fully control every`);
    log(`⚠️  Roku on the network (keypress, sideload, telnet, capture). CORS is NOT auth.`);
    log(`⚠️  Set RDS_RELAY_TOKEN=<secret> to require a bearer token on all routes.`);
  }
  log(`==============================================`);

  // Initial device discovery
  discoverDevices()
    .then(devices => {
      log(`Initial discovery found ${devices.length} device(s)`);
    })
    .catch(err => {
      log(`Initial discovery failed: ${errMsg(err)}`);
    });
});

// Handle graceful shutdown. `server.close()` alone waits for all keep-alive/WS/SSE
// sockets to drain, which never happens for a long-lived telnet stream — so the process
// would hang forever. Force-close active connections and add a hard-exit backstop.
let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  log(`Received ${signal}, shutting down...`);
  clearInterval(staleSessionCleanupInterval);
  raleDisconnectAll();
  void debugSessionController.detachAll().catch(() => { /* best-effort */ });
  telnetSessions.forEach((_, id) => telnetSessionClose(id));
  telnetSystemConnections.forEach((connection) => {
    if (connection.socket && !connection.socket.destroyed) {
      connection.socket.destroy();
    }
  });
  telnetSystemConnections.clear();
  server.close(() => {
    log('Server stopped');
    process.exit(0);
  });
  // Node 18.2+: drop lingering keep-alive/upgrade sockets so close() can fire.
  if (typeof (server as { closeAllConnections?: () => void }).closeAllConnections === 'function') {
    (server as { closeAllConnections: () => void }).closeAllConnections();
  }
  // Backstop: exit even if a socket refuses to close. unref() so it can't keep us alive.
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

