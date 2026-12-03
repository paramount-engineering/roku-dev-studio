// Remote server handlers (all remote:* IPC handlers)

import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import type { IncomingMessage } from 'http';
import type {
  RemoteAppIdPayload,
  RemoteDevicePayload,
  RemoteDeeplinkPayload,
  RemoteEndpointPayload,
  RemoteKeypressPayload,
  RemoteLaunchPayload,
  RemoteRaleCommandPayload,
  RemoteRaleDisconnectPayload,
  RemoteRaleWakePayload,
  RemoteScreenshotPayload,
  RemoteVerifyDevAuthPayload,
  RemoteSideloadPayload,
  RemoteTextPayload,
  ServerUrlPayload,
  SafeSendFn
} from '../../shared/ipc/payloads';
import { IPC } from '../../shared/ipc/channels';
import { debugTelnetConnectionId } from '../../shared/ipc/debug-telnet-connection-id';
import {
  appendCoalescedText,
  createTelnetIpcCoalesceState,
  flushCoalescedMapNow,
  scheduleCoalescedMapFlush,
  type TelnetIpcCoalesceState
} from './telnet-log-ipc-coalesce.js';
import { mainLog } from '../log.js';
import { isSafeRelayUrl, remoteHttpRequest, remoteHttpRequestBinary } from '../remote-http';
import { recordRemoteDeviceSeen, resolveRemoteDeviceSerial } from '../remote-device-registry';
import { S } from '../../shared/strings/index';
import { notifyDebuggerReattach } from './debugger-handlers';
import { relayBrsDebugDriver, relayTsDebugDriver, type BrsDebugDriver } from '../relay-debug-client';
import { SYSTEM_TELNET_DEFAULT_PORT, normalizeSystemTelnetPort, systemTelnetConnectionId } from './telnet-handlers';
import { createHeldPool, type SystemTelnetConnectResult, type SystemTelnetHolder } from './held-console-pool';
import { createConsoleTaps, runConsoleCommandOnce } from './console-command-once';
import type { DevWebTransport } from 'roku-dev-studio-api/lib/dev-web-transport';
import { broadcastToPortTerminals } from '../port-terminal-broadcast';
import { recallDebugZip, rememberDebugZip } from '../debug-sideload-memory';

const { computeInputTextRelayHttpTimeoutMs } = require('roku-dev-studio-api');
const WebSocket = require('ws');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');
const { resolveUserPathUnderOneOf } = require('roku-dev-studio-platform/path-safe');
const { userProfileDirectories } = require('roku-dev-studio-platform/node');

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Build a `/device/<ip>...` path with the IP encoded as a single path segment
 * so addresses containing reserved characters can't break out of the segment. */
function devicePath(ip: string, suffix = ''): string {
  return `/device/${encodeURIComponent(ip)}${suffix}`;
}

/**
 * Reference-count `holder` strings (a device panel's tabId, a Fiddle window key, …) against a
 * resource key (a serverUrl, a `${serverUrl}:${ip}` connection id, …). `onEmpty` runs once the
 * last holder for a key releases it — the caller decides what "closing" the resource means.
 * Shared by every relay below (remote telnet, the remote Network Inspector stream, the remote
 * debugger stream) so this bookkeeping isn't hand-rolled three times over.
 */
function createHolderRefCount(onEmpty: (key: string) => void | Promise<void>) {
  const holdersByKey = new Map<string, Set<string>>();

  function add(key: string, holder: string): void {
    let set = holdersByKey.get(key);
    if (!set) {
      set = new Set();
      holdersByKey.set(key, set);
    }
    set.add(holder);
  }

  function remove(key: string, holder: string): void | Promise<void> {
    const set = holdersByKey.get(key);
    if (!set) return;
    set.delete(holder);
    if (set.size === 0) {
      holdersByKey.delete(key);
      return onEmpty(key);
    }
  }

  return { holdersByKey, add, remove };
}

type RemoteTelnetConn = {
  ws: import('ws').WebSocket;
  sessionId: string;
  serverUrl: string;
  ip: string;
  isRemote: boolean;
  ipcCoalesce: TelnetIpcCoalesceState;
  openedAtMs: number;
  bytesReceived: number;
  /** Set when the relay reports Roku socket closed with hadError. */
  relayCloseHadError?: boolean;
};

// Module-scoped state shared with non-IPC callers (e.g. Fiddle run flow, which
// needs to open the relay WebSocket before sideloading a remote device so
// telnet logs start streaming even if the user hasn't manually opened the
// remote Console panel).
const remoteTelnetConnections = new Map<string, RemoteTelnetConn>();
/** Same lease model as `debugTelnetHoldersByIp` in telnet-handlers.ts (a separate map there —
 *  that one tracks the LOCAL debug telnet session, a different module/concern). `closeRemoteTelnetConnection`
 *  is a hoisted function declaration, so referencing it here (before its own definition further
 *  down this file) is safe. */
const remoteTelnetHolders = createHolderRefCount((connectionId) => closeRemoteTelnetConnection(connectionId));
/** Raw per-connectionId holder sets, for the two spots below that need to enumerate/inspect them
 *  directly rather than add/remove a single holder. */
const remoteTelnetHoldersByConnId = remoteTelnetHolders.holdersByKey;

function fiddleRemoteTelnetHolderKey(fiddleWindowId: number): string {
  return `fiddle:${fiddleWindowId}`;
}

// ============================================
// Remote live SSE relays — Network Inspector capture + BrightScript Debugger
// ============================================
//
// Both features run entirely server-side (capture is server-wide; the debug session has real
// network access only from the remote server), so both need the same thing here: one
// reference-counted SSE relay per remote server, forwarding frames onto the matching local push
// channel. `createSseRelay` below is that shared plumbing; the two features just supply their own
// path + event-channel map and get their own independent connection/holder state back.

/** Belt-and-suspenders bound above the debugger controller's own 20s post-sideload attach retry budget. */
const DEBUGGER_ATTACH_TIMEOUT_MS = 25000;

type SseRelayConn = {
  req: import('http').ClientRequest;
  serverUrl: string;
  /** Unconsumed bytes from the SSE response, held until a full `\n\n`-terminated record arrives. */
  buffer: string;
};

/**
 * Map Network Inspector's SSE frame `type`s to the local push channel the renderer already
 * listens on. `device-joined`/`device-left`/`device-discovered` are deliberately NOT included
 * yet: their renderer handlers (app.ts's `setupNetworkInspectorListeners`) unconditionally write
 * into hotspotSerialsActive/hotspotSerialIps — local-hotspot-only state — before deferring to
 * `applyNetworkTabForSerial`'s own `isRemote` skip, so relaying them today would pollute that
 * state with remote-origin entries even though the visible effect stays correctly scoped. Revisit
 * once those handlers are made origin-aware the same way onStatus/onCaptureEvents/onClientsCleared
 * are here.
 */
const NETWORK_STREAM_EVENT_CHANNEL: Record<string, string> = {
  status: IPC.NetworkInspectorStatus,
  events: IPC.NetworkInspectorCaptureEvents,
  'clients-cleared': IPC.NetworkInspectorClientsCleared
};

/** Maps a debugger SSE frame's `type` (DEBUGGER_EVENTS values) onto the same local push
 *  channel the renderer already listens on for a local session. */
const DEBUGGER_STREAM_EVENT_CHANNEL: Record<string, string> = {
  state: IPC.DebuggerState,
  stopped: IPC.DebuggerStopped,
  output: IPC.DebuggerOutput,
  'runtime-error': IPC.DebuggerRuntimeError,
  'compile-errors': IPC.DebuggerCompileErrors,
  breakpoints: IPC.DebuggerBreakpoints
};

/** Maps a TypeScript (Hermes 9999) debugger SSE frame's `type` (TS_DEBUGGER_EVENTS kinds) onto the same
 *  local push channel the renderer already listens on for a local session. `wire` is ports-only (handled
 *  in the relay's onFrame), like the BrightScript map. */
const TS_DEBUGGER_STREAM_EVENT_CHANNEL: Record<string, string> = {
  state: IPC.TsDebuggerState,
  perf: IPC.TsDebuggerPerf,
  console: IPC.TsDebuggerConsoleEvent,
  exception: IPC.TsDebuggerExceptionEvent,
  heap: IPC.TsDebuggerHeap
};

/**
 * Extract every complete `\n\n`-terminated SSE record from `buffer`, returning the parsed
 * `{type, payload}` frames (malformed/comment-only records — e.g. the server's `: ping`
 * heartbeat — are skipped) plus whatever partial bytes remain for the next chunk.
 */
function drainSseRecords(buffer: string): { frames: Array<{ type: string; payload: unknown }>; rest: string } {
  const frames: Array<{ type: string; payload: unknown }> = [];
  let rest = buffer;
  let idx: number;
  while ((idx = rest.indexOf('\n\n')) !== -1) {
    const record = rest.slice(0, idx);
    rest = rest.slice(idx + 2);
    const dataLines = record.split('\n').filter((line) => line.startsWith('data:'));
    if (dataLines.length === 0) continue; // heartbeat (`: ping`) or other comment-only record
    try {
      const parsed = JSON.parse(dataLines.map((line) => line.slice(5).trimStart()).join('\n'));
      if (parsed && typeof parsed.type === 'string') frames.push(parsed);
    } catch {
      /* malformed frame — drop it, the next one still parses independently */
    }
  }
  return { frames, rest };
}

/**
 * Tag a parsed SSE frame's payload with `{ isRemote: true, serverUrl }` so the renderer's global
 * push fan-out can route it to the right panels instead of applying one server's event to every
 * open device/session. "events" (Network Inspector's batched capture frame) is the one frame type
 * that carries an ARRAY — spreading the tag onto the array itself would turn it into a
 * numeric-keyed object and break every consumer that expects a real array, so each element is
 * tagged instead; every other frame type's payload (including every debugger frame) is a plain
 * object and gets tagged directly.
 */
function tagSseFramePayload(payload: unknown, tag: { isRemote: true; serverUrl: string }): unknown {
  if (Array.isArray(payload)) {
    return payload.map((item) => (item && typeof item === 'object' ? { ...(item as Record<string, unknown>), ...tag } : item));
  }
  return payload && typeof payload === 'object' ? { ...(payload as Record<string, unknown>), ...tag } : { value: payload, ...tag };
}

/**
 * Build one reference-counted SSE relay to `{serverUrl}{path}`: `establish` opens the connection
 * (idempotent — a second call for an already-connected serverUrl is a no-op success) and forwards
 * every frame onto `eventChannelMap[frame.type]` (frames with no mapped channel are dropped),
 * tagged via {@link tagSseFramePayload}. Holder lease-tracking (the connection closes once every
 * holder — a device panel's tabId — has released it) reuses {@link createHolderRefCount}, the
 * same primitive `remoteTelnetHolders` above is built on. `connections`/`close` are exposed
 * directly too since the two IPC handler pairs below each have their own slightly different
 * holder-vs-no-holder semantics.
 */
function createSseRelay(
  path: string,
  eventChannelMap: Record<string, string>,
  logLabel: string,
  onFrame?: (frame: { type: string; payload: unknown }, serverUrl: string) => void
) {
  const connections = new Map<string, SseRelayConn>();
  // Server URLs that should stay connected: `establish` adds, `close` removes. A stream the SERVER
  // ends (redeploy / restart) is re-opened with a capped backoff while its URL is still wanted —
  // without this, one lab-server restart froze every open remote tab's debugger sidebar at
  // "Connecting…" until RDS itself was restarted. The server re-sends a state snapshot on connect,
  // so reconnecting is all it takes to resync.
  const wantOpen = new Set<string>();
  const reconnectAttempts = new Map<string, number>();
  const reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();

  function scheduleReconnect(serverUrl: string): void {
    if (!wantOpen.has(serverUrl) || reconnectTimers.has(serverUrl)) return;
    const attempt = reconnectAttempts.get(serverUrl) ?? 0;
    reconnectAttempts.set(serverUrl, attempt + 1);
    const delay = Math.min(30_000, 1000 * 2 ** attempt);
    mainLog(`${logLabel} stream ${serverUrl} reconnecting in ${delay}ms`);
    reconnectTimers.set(
      serverUrl,
      setTimeout(() => {
        reconnectTimers.delete(serverUrl);
        if (wantOpen.has(serverUrl)) establish(serverUrl);
      }, delay)
    );
  }

  function close(serverUrl: string): void {
    wantOpen.delete(serverUrl);
    reconnectAttempts.delete(serverUrl);
    const timer = reconnectTimers.get(serverUrl);
    if (timer) {
      clearTimeout(timer);
      reconnectTimers.delete(serverUrl);
    }
    const conn = connections.get(serverUrl);
    if (!conn) return;
    connections.delete(serverUrl);
    try {
      conn.req.destroy();
    } catch {
      /* best-effort */
    }
  }

  const holders = createHolderRefCount(close);

  function establish(serverUrl: string): { success: boolean; error?: string } {
    if (!isSafeRelayUrl(serverUrl)) return { success: false, error: 'Invalid relay server URL' };
    wantOpen.add(serverUrl);
    if (connections.has(serverUrl)) return { success: true };

    const safeSendToRenderer: SafeSendFn = (channel, payload) =>
      moduleSafeSendToRenderer ? moduleSafeSendToRenderer(channel, payload) : false;

    const url = new URL(path, serverUrl);
    const isHttps = url.protocol === 'https:';
    const httpModule = isHttps ? require('https') : require('http');

    const req = httpModule.request(
      {
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: url.pathname,
        method: 'GET',
        headers: { Accept: 'text/event-stream' }
      },
      (res: IncomingMessage) => {
        if ((res.statusCode ?? 0) >= 400) {
          mainLog(`${logLabel} stream ${serverUrl} responded ${res.statusCode}`);
          connections.delete(serverUrl); // the server refused — no reconnect loop against a 4xx/5xx
          req.destroy();
          return;
        }
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          const conn = connections.get(serverUrl);
          if (!conn) return; // holder released mid-flight; drop stray data
          const { frames, rest } = drainSseRecords(conn.buffer + chunk);
          conn.buffer = rest;
          if (frames.length > 0) reconnectAttempts.delete(serverUrl); // live again — reset the backoff
          for (const frame of frames) {
            onFrame?.(frame, serverUrl);
            const channel = eventChannelMap[frame.type];
            if (!channel) continue;
            safeSendToRenderer(channel, tagSseFramePayload(frame.payload, { isRemote: true, serverUrl }));
          }
        });
        res.on('end', () => {
          mainLog(`${logLabel} stream ${serverUrl} ended`);
          connections.delete(serverUrl);
          scheduleReconnect(serverUrl);
        });
      }
    );
    req.on('error', (err: Error) => {
      mainLog(`${logLabel} stream ${serverUrl} error:`, errMsg(err));
      connections.delete(serverUrl);
      scheduleReconnect(serverUrl);
    });
    req.end();

    connections.set(serverUrl, { req, serverUrl, buffer: '' });
    return { success: true };
  }

  return { connections, establish, addHolder: holders.add, removeHolder: holders.remove, close };
}

const networkStreamRelay = createSseRelay('/network/stream', NETWORK_STREAM_EVENT_CHANNEL, '[Remote Network Inspector]');
// While a debugger is attached, Roku routes the channel's print output to the debugger's IO port
// instead of 8085 — the Fiddle terminal (fed from telnet chunks) went blank the moment its run
// attached. Fan a remote session's `output` frames out to Fiddle windows as terminal data, tagged
// with the remote connectionId the Fiddle already filters on. Lazy require: fiddle-window imports
// this module (holder release on window close), so a top-level import would be a cycle.
const debuggerStreamRelay = createSseRelay('/debugger/stream', DEBUGGER_STREAM_EVENT_CHANNEL, '[Remote Debugger]', (frame, serverUrl) => {
  // The Ports window's read-only 8081 tab: every decoded control-port frame, plus session state so
  // the tab can say attached / not attached. Neither is in DEBUGGER_STREAM_EVENT_CHANNEL for `wire`
  // (the main window has no use for per-frame traffic).
  // The Ports window's 8081 tab hosts the Console tab's debugger sidebar plus a protocol trace, so
  // it gets every mapped frame (the main window has no listener for `wire`, hence not in the map).
  const portsChannel = frame.type === 'wire' ? IPC.DebuggerWire : DEBUGGER_STREAM_EVENT_CHANNEL[frame.type];
  if (portsChannel) broadcastToPortTerminals(portsChannel, tagSseFramePayload(frame.payload, { isRemote: true, serverUrl }));
  if (frame.type !== 'output') return;
  const p = frame.payload as { ip?: unknown; text?: unknown } | null;
  if (!p || typeof p.ip !== 'string' || typeof p.text !== 'string') return;
  (require('../fiddle-window') as typeof import('../fiddle-window')).broadcastFiddleTerminalData({
    ip: p.ip,
    data: p.text,
    isRemote: true,
    connectionId: debugTelnetConnectionId({ ip: p.ip, isRemote: true, serverUrl })
  });
});

// TypeScript (Hermes 9999) debugger event stream — same shape as the BrightScript relay above, feeding
// the main window (TS sidebar + JS charts) and Ports windows (9999 tab). Each frame is tagged
// { isRemote, serverUrl } so the renderer's debugEventTargetsDevice filter routes it to the right panel.
const tsDebuggerStreamRelay = createSseRelay('/ts-debugger/stream', TS_DEBUGGER_STREAM_EVENT_CHANNEL, '[Remote TS Debugger]', (frame, serverUrl) => {
  const portsChannel = frame.type === 'wire' ? IPC.TsDebuggerWire : TS_DEBUGGER_STREAM_EVENT_CHANNEL[frame.type];
  if (portsChannel) broadcastToPortTerminals(portsChannel, tagSseFramePayload(frame.payload, { isRemote: true, serverUrl }));
});

/** Translate the remote server's `{ success, data, error }` envelope to the `{ ok, data,
 *  error }` shape the renderer's debug sidebar already expects from the local IPC surface
 *  (mirrors debugger-handlers.ts's `guard()` wrapper). */
/** Stream a relay device's Hermes heap snapshot (raw JSON, can be 100+ MB) straight to a local file —
 *  never buffered in main/renderer. Resolves to the byte count written. */
function streamRemoteTsHeapSnapshot(serverUrl: string, ip: string, filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    if (!isSafeRelayUrl(serverUrl)) return reject(new Error('Invalid relay server URL'));
    const url = new URL(devicePath(ip, '/ts-debugger/heap-snapshot'), serverUrl);
    const isHttps = url.protocol === 'https:';
    const mod = isHttps ? require('https') : require('http');
    const fs = require('fs') as typeof import('fs');
    const req = mod.get(
      { hostname: url.hostname, port: url.port || (isHttps ? 443 : 80), path: url.pathname, timeout: 300_000 },
      (res: IncomingMessage) => {
        if ((res.statusCode ?? 0) !== 200) {
          let body = '';
          res.setEncoding('utf8');
          res.on('data', (c: string) => { body += c; });
          res.on('end', () => {
            let msg = `HTTP ${res.statusCode}`;
            try { msg = (JSON.parse(body) as { error?: string }).error || msg; } catch { /* keep status */ }
            reject(new Error(msg));
          });
          return;
        }
        const ws = fs.createWriteStream(filePath);
        let bytes = 0;
        res.on('data', (c: Buffer) => { bytes += c.length; });
        res.pipe(ws);
        ws.on('finish', () => resolve(bytes));
        ws.on('error', reject);
        res.on('error', reject);
      }
    );
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Heap snapshot timed out')); });
  });
}

function toDebuggerOkEnvelope(r: { success?: boolean; data?: unknown; error?: string } | null): { ok: boolean; data?: unknown; error?: string } {
  if (r && r.success) return { ok: true, data: r.data };
  return { ok: false, error: (r && r.error) || 'Request failed.' };
}

function addRemoteTelnetHolder(connectionId: string, holder: string): void {
  remoteTelnetHolders.add(connectionId, holder);
}

async function closeRemoteTelnetConnection(connectionId: string): Promise<void> {
  const connection = remoteTelnetConnections.get(connectionId);
  if (!connection) return;
  const safeSendToRenderer: SafeSendFn = (channel, payload) => {
    return moduleSafeSendToRenderer ? moduleSafeSendToRenderer(channel, payload) : false;
  };
  flushCoalescedMapNow(remoteTelnetConnections, connectionId, (live, slice) => {
    safeSendToRenderer(IPC.TelnetData, {
      ip: live.ip,
      connectionId,
      data: slice,
      isRemote: true
    });
  });
  const { serverUrl, ip, sessionId } = connection;
  try {
    const url = new URL('/telnet/disconnect', serverUrl);
    const isHttps = url.protocol === 'https:';
    const httpModule = isHttps ? require('https') : require('http');
    const postData = JSON.stringify({ sessionId });
    const req = httpModule.request({
      hostname: url.hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      },
      timeout: 5000
    });
    // Fire-and-forget, but bound it: swallow errors and destroy on timeout so a
    // dead relay can't leak a hung socket on every disconnect.
    req.on('error', () => { /* ignore */ });
    req.on('timeout', () => req.destroy());
    req.write(postData);
    req.end();
  } catch (e: unknown) {
    mainLog('[Remote Telnet] Error notifying relay of disconnect:', errMsg(e));
  }
  try {
    if (connection.ws) connection.ws.close();
  } catch { /* ignore */ }
  remoteTelnetConnections.delete(connectionId);
}

async function removeRemoteTelnetHolder(connectionId: string, holder: string): Promise<void> {
  await remoteTelnetHolders.remove(connectionId, holder);
}

export async function releaseAllRemoteTelnetHoldersForFiddleWindow(
  fiddleWindowId: number
): Promise<void> {
  const key = fiddleRemoteTelnetHolderKey(fiddleWindowId);
  const connIds = [...remoteTelnetHoldersByConnId.entries()]
    .filter(([, holders]) => holders.has(key))
    .map(([connId]) => connId);
  await Promise.all(connIds.map((connId) => removeRemoteTelnetHolder(connId, key)));
}

export async function disconnectRemoteTelnetIfUnheld(
  serverUrl: string,
  ip: string
): Promise<void> {
  const connectionId = `${serverUrl}:${ip}`;
  const holders = remoteTelnetHoldersByConnId.get(connectionId);
  if (holders && holders.size > 0) return;
  if (!remoteTelnetConnections.has(connectionId)) return;
  remoteTelnetHoldersByConnId.delete(connectionId);
  await closeRemoteTelnetConnection(connectionId);
}

let moduleMainWindow: BrowserWindow | undefined;
let moduleSafeSendToRenderer: SafeSendFn | null = null;

/**
 * Low-level relay WebSocket establish. Requests a session from the relay,
 * opens the streaming WebSocket, and wires incoming log frames into
 * `IPC.TelnetData` so every listener (main Console, Fiddle windows, etc.) sees
 * the stream. Replaces any pre-existing connection for the same device.
 */
function establishRemoteTelnetConnection(
  serverUrl: string,
  ip: string,
  options?: { skipRelayBuffer?: boolean }
): Promise<{ success: boolean; error?: string; connectionId?: string; sessionId?: string }> {
  const connectionId = `${serverUrl}:${ip}`;
  const safeSendToRenderer: SafeSendFn = (channel, payload) => {
    return moduleSafeSendToRenderer ? moduleSafeSendToRenderer(channel, payload) : false;
  };
  const mainWindow = moduleMainWindow;

  // Close any existing connection so we don't duplicate stream handlers.
  if (remoteTelnetConnections.has(connectionId)) {
    const existing = remoteTelnetConnections.get(connectionId)!;
    flushCoalescedMapNow(remoteTelnetConnections, connectionId, (live, slice) => {
      safeSendToRenderer(IPC.TelnetData, {
        ip: live.ip,
        connectionId,
        data: slice,
        isRemote: true
      });
    });
    try { if (existing.ws) existing.ws.close(); } catch { /* ignore */ }
    remoteTelnetConnections.delete(connectionId);
  }

  return (async () => {
    try {
      if (!isSafeRelayUrl(serverUrl)) {
        return { success: false, error: 'Invalid relay server URL' };
      }
      const response = await new Promise<{ success?: boolean; error?: string; sessionId?: string }>((resolve, reject) => {
        const url = new URL('/telnet/connect', serverUrl);
        const isHttps = url.protocol === 'https:';
        const httpModule = isHttps ? require('https') : require('http');
        const postData = JSON.stringify({ deviceIP: ip });
        const req = httpModule.request({
          hostname: url.hostname,
          port: url.port || (isHttps ? 443 : 80),
          path: url.pathname,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(postData)
          },
          timeout: 15000
        }, (res: IncomingMessage) => {
          let data = '';
          res.on('data', (chunk: Buffer | string) => { data += chunk; });
          res.on('end', () => {
            try { resolve(JSON.parse(data)); }
            catch { reject(new Error('Invalid response from relay server')); }
          });
        });
        req.on('error', reject);
        req.on('timeout', () => { req.destroy(); reject(new Error('Relay server request timed out')); });
        req.write(postData);
        req.end();
      });

      if (!response.success) {
        return { success: false, error: response.error || 'Failed to connect via relay' };
      }

      const sessionId = response.sessionId;
      if (!sessionId) {
        return { success: false, error: 'Relay did not return sessionId' };
      }

      const wsUrl = serverUrl.replace('https://', 'wss://').replace('http://', 'ws://');
      const streamQuery = options?.skipRelayBuffer ? '?skipBuffer=1' : '';
      const ws = new WebSocket(`${wsUrl}/telnet/stream/${sessionId}${streamQuery}`);

      return await new Promise<{ success: boolean; error?: string; connectionId?: string; sessionId?: string }>((resolve) => {
        let resolved = false;
        let wsCloseHadError = false;

        ws.on('open', () => {
          mainLog('[Remote Telnet] WebSocket connected to relay');
          remoteTelnetConnections.set(connectionId, {
            ws,
            sessionId,
            serverUrl,
            ip,
            isRemote: true,
            ipcCoalesce: createTelnetIpcCoalesceState(),
            openedAtMs: Date.now(),
            bytesReceived: 0
          });
          if (!resolved) {
            resolved = true;
            resolve({ success: true, connectionId, sessionId });
          }
          if (mainWindow && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
            mainWindow.webContents.send(IPC.TelnetConnected, { ip, connectionId, isRemote: true, sessionId });
          }
        });

        ws.on('message', (data: Buffer | ArrayBuffer | Buffer[]) => {
          const chunkText = Buffer.isBuffer(data)
            ? data.toString('utf8')
            : Array.isArray(data)
              ? Buffer.concat(data).toString('utf8')
              : Buffer.from(data).toString('utf8');
          try {
            const parsed = JSON.parse(chunkText);
            if (parsed.type === 'log') {
              const rt = remoteTelnetConnections.get(connectionId);
              if (rt && typeof parsed.data === 'string') {
                rt.bytesReceived += Buffer.byteLength(parsed.data, 'utf8');
                appendCoalescedText(rt, parsed.data);
                scheduleCoalescedMapFlush(remoteTelnetConnections, connectionId, (live, slice) => {
                  safeSendToRenderer(IPC.TelnetData, { ip: live.ip, connectionId, data: slice, isRemote: true });
                });
              }
            } else if (parsed.type === 'disconnected') {
              const rt = remoteTelnetConnections.get(connectionId);
              if (rt && parsed.hadError) {
                rt.relayCloseHadError = true;
              }
              ws.close();
            } else if (parsed.type === 'error') {
              safeSendToRenderer(IPC.TelnetError, { ip, connectionId, error: parsed.error, isRemote: true });
            }
          } catch {
            const rt = remoteTelnetConnections.get(connectionId);
            if (rt) {
              rt.bytesReceived += Buffer.byteLength(chunkText, 'utf8');
              appendCoalescedText(rt, chunkText);
              scheduleCoalescedMapFlush(remoteTelnetConnections, connectionId, (live, slice) => {
                safeSendToRenderer(IPC.TelnetData, { ip: live.ip, connectionId, data: slice, isRemote: true });
              });
            }
          }
        });

        ws.on('error', (error: Error) => {
          mainLog('[Remote Telnet] WebSocket error:', error.message);
          wsCloseHadError = true;
          if (!resolved) { resolved = true; resolve({ success: false, error: error.message }); }
        });

        ws.on('close', () => {
          const rt = remoteTelnetConnections.get(connectionId);
          // Only the socket that currently owns this connection slot may tear
          // down holders and emit a disconnect. A socket that was replaced by
          // an intentional reconnect (its map entry was already deleted/reused)
          // must NOT wipe `remoteTelnetHoldersByConnId` — doing so dropped
          // other holders (e.g. a Fiddle window) on every explicit Connect.
          if (!rt || rt.ws !== ws) {
            mainLog('[Remote Telnet] WebSocket closed (superseded — ignoring)');
            return;
          }
          mainLog('[Remote Telnet] WebSocket closed');
          const aliveMs = Date.now() - rt.openedAtMs;
          const bytesReceived = rt.bytesReceived;
          const hadError = wsCloseHadError || !!rt.relayCloseHadError;
          flushCoalescedMapNow(remoteTelnetConnections, connectionId, (live, slice) => {
            safeSendToRenderer(IPC.TelnetData, { ip: live.ip, connectionId, data: slice, isRemote: true });
          });
          remoteTelnetConnections.delete(connectionId);
          remoteTelnetHoldersByConnId.delete(connectionId);
          safeSendToRenderer(IPC.TelnetDisconnected, {
            ip,
            connectionId,
            isRemote: true,
            hadError,
            aliveMs,
            bytesReceived
          });
        });

        setTimeout(() => {
          if (!resolved) {
            resolved = true;
            try { ws.close(); } catch { /* ignore */ }
            resolve({ success: false, error: 'WebSocket connection timed out' });
          }
        }, 15000);
      });
    } catch (error: unknown) {
      return { success: false, error: errMsg(error) };
    }
  })();
}

/**
 * Ensure a relay-backed telnet stream is live for the given remote device.
 * Reuses an already-open WebSocket (so opening Fiddle doesn't disconnect the
 * user's existing Console session) and only dials the relay if nothing is
 * currently connected. Intended for the Fiddle run flow — call this before
 * sideloading so `[FIDDLE_BEGIN:…]` and subsequent prints can reach us.
 */
export async function ensureRemoteTelnetConnected(
  serverUrl: string,
  ip: string,
  options?: { holder?: string }
): Promise<{ success: boolean; error?: string }> {
  const connectionId = `${serverUrl}:${ip}`;
  const existing = remoteTelnetConnections.get(connectionId);
  // ws.OPEN === 1 but WebSocket.OPEN may not be imported; readyState 1 is open.
  if (existing && existing.ws && existing.ws.readyState === 1) {
    if (options?.holder) addRemoteTelnetHolder(connectionId, options.holder);
    return { success: true };
  }
  const res = await establishRemoteTelnetConnection(serverUrl, ip);
  if (res.success && options?.holder) addRemoteTelnetHolder(connectionId, options.holder);
  return { success: !!res.success, error: res.error };
}

/**
 * Sideload a local .zip to a device via a remote RDS server. Trusted internal
 * caller (Sideload Relay fan-out) — unlike the {@link IPC.RemoteSideloadUpload}
 * handler this does NOT restrict the path to the user profile dirs, because the
 * relay's package lives in an OS temp dir it created itself.
 */
export async function sideloadFileToRemote(
  serverUrl: string,
  ip: string,
  filePath: string,
  password: string,
  remoteDebug = false,
  opts?: { inspect?: boolean }
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!isSafeRelayUrl(serverUrl)) return { success: false, error: 'Invalid relay server URL' };
    if (!filePath || !fs.existsSync(filePath)) return { success: false, error: 'Package file not found' };
    const fileBuffer = await fs.promises.readFile(filePath);
    const form = new FormData();
    form.append('file', fileBuffer, { filename: path.basename(filePath), contentType: 'application/zip' });
    form.append('password', password || '');
    // Tells the remote server's /sideload route to pass remotedebug=1 (opens the device's
    // debug control port, 8081); its sideload chain closes the running channel first instead
    // of deleting it, so the dev registry survives.
    if (remoteDebug) form.append('remotedebug', '1');
    // RSG 2.0 + TypeScript flag on: the relay installs with `inspect=1` (the launch holds the program for the
    // Hermes inspector on 9999) and attaches its own TS session once the inspector answers.
    if (opts?.inspect) form.append('inspect', '1');
    const urlObj = new URL(serverUrl);
    const isHttps = urlObj.protocol === 'https:';
    const options = {
      hostname: urlObj.hostname,
      port: urlObj.port || (isHttps ? 443 : 80),
      path: devicePath(ip, '/sideload'),
      method: 'POST',
      headers: form.getHeaders(),
      timeout: 180000
    };
    return await new Promise<{ success: boolean; error?: string }>((resolve) => {
      const httpModule = isHttps ? require('https') : require('http');
      const req = httpModule.request(options, (res: IncomingMessage) => {
        let data = '';
        res.on('data', (c: Buffer | string) => (data += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data) as { success: boolean; error?: string });
          } catch {
            resolve({ success: false, error: 'Invalid response from remote server' });
          }
        });
      });
      req.setTimeout(180000);
      req.on('error', (e: Error) => resolve({ success: false, error: e.message }));
      req.on('timeout', () => {
        req.destroy();
        resolve({ success: false, error: 'Remote sideload timed out' });
      });
      form.pipe(req);
    });
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * The one relay-device install — the Dev App tab's `IPC.RemoteSideloadUpload` (after its path sandbox) and
 * the MCP bridge's `sideload` op (`main/mcp-bridge.ts`'s `runOpForRemote`) both call this. Same "should this
 * be a debug launch?" computation as the local sideload (checkbox OR persisted "Enable Debugger" OR discovered
 * STOP breakpoints) — the .zip is on THIS machine's disk either way, so the scan/settings logic never needs a
 * remote copy — then the local path's post-install bookkeeping: the Fiddle symbol zip, the RSG 2.0 record and
 * the debugger reattach. `filePath` is already trusted by the caller.
 */
export async function sideloadToRelayDevice({ serverUrl, ip, serial, filePath, password, remoteDebug }: {
  serverUrl: string;
  ip: string;
  serial?: string;
  filePath: string;
  password?: string;
  remoteDebug?: boolean;
}): Promise<{ success: boolean; error?: string; remoteDebug?: boolean; inspect?: boolean }> {
  // Pass the manifest so `tsDebugEnabled` resolves for an RSG 2.0 package: it rides to the relay's /sideload
  // route as `inspect=1`, and the relay attaches its own TS session once the inspector answers.
  const devAppHandlers = require('./dev-app-handlers') as typeof import('./dev-app-handlers');
  let manifest: import('../../shared/platform/rsg-app-info').RsgManifestInfo | undefined;
  try {
    manifest = (require('../rsg-project-detect') as typeof import('../rsg-project-detect')).readZipManifestInfo(filePath);
  } catch {
    /* best-effort — a zip we can't read the manifest of is treated as non-RSG */
  }
  const { debugEnabled, discovered, tsDebugEnabled } = devAppHandlers.computeSideloadDebugFlags(
    ip,
    serial,
    filePath,
    remoteDebug,
    manifest
  );
  mainLog(`[remote sideload] server=${serverUrl} ip=${ip} debugEnabled=${debugEnabled} discovered=${discovered} tsDebug=${tsDebugEnabled}`);
  const result = await sideloadFileToRemote(serverUrl, ip, filePath, password || '', debugEnabled, { inspect: tsDebugEnabled });
  const sideloadSucceeded = !!result && result.success !== false;
  if (sideloadSucceeded) {
    try {
      // Remember the .zip for Fiddle's symbol-completion scan, regardless of debug mode.
      (require('roku-dev-studio-api/lib/debugger/scan-symbols') as {
        rememberAnySideloadZip: (ip: string, p: string) => void;
      }).rememberAnySideloadZip(ip, filePath);
    } catch {
      /* best-effort */
    }
    // RSG 2.0 detection: read the manifest off the .zip on THIS machine's disk and persist it for the
    // remote device, exactly as the local sideload handler does — the Dev App card, the Auto Connect
    // BRS/TS pick, the MCP `rsg2` flag and source-map decode all read that record. Never throws.
    devAppHandlers.recordRsgAppInfo(ip, serial, filePath, manifest);
  }
  if (debugEnabled && sideloadSucceeded) {
    try {
      rememberDebugZip(ip, filePath);
      notifyDebuggerReattach(ip, { discovered, isRemote: true, serverUrl });
    } catch {
      /* best-effort */
    }
  }
  // Auto Connect → TS happens ON the relay (its /sideload route auto-attaches after an `inspect` install): a
  // relay device's TS session is relay-hosted and 9999 is single-client — dialing it from here would displace
  // that session. The renderer adopts the relay's status over the stream.
  return { ...result, remoteDebug: debugEnabled, inspect: tsDebugEnabled };
}

/**
 * The Dev App tab's Delete for a relay device, plus the RSG 2.0 record clear (the dev slot is empty now) —
 * shared by the IPC handler and the MCP bridge so an agent delete and a user delete leave the same state.
 */
export async function deleteFromRelayDevice({ serverUrl, ip, serial, password }: {
  serverUrl: string;
  ip: string;
  serial?: string;
  password?: string;
}): Promise<Record<string, unknown>> {
  const result = (await remoteHttpRequest(serverUrl, devicePath(ip, '/delete-sideload'), 'POST', { password })) as Record<string, unknown> | null;
  if (result && result.success !== false) {
    (require('./dev-app-handlers') as typeof import('./dev-app-handlers')).recordRsgAppInfo(ip, serial, null);
  }
  return result ?? { success: false, error: 'No response from the relay.' };
}

/** Launch a channel on a device via a remote RDS server. */
export async function launchOnRemote(
  serverUrl: string,
  ip: string,
  appId = 'dev'
): Promise<{ success: boolean; error?: string }> {
  const r = (await remoteHttpRequest(serverUrl, devicePath(ip, `/launch/${encodeURIComponent(appId)}`), 'POST', {})) as {
    success?: boolean;
    error?: string;
  };
  return { success: r?.success !== false, error: r?.error };
}

/**
 * Setup remote server IPC handlers
 */
// ── Remote telnet system console pool (8080 / 8087) ───────────────────────────────────────────
// The socket lives on the relay server; this side tracks which `${serverUrl}|${ip}:${port}` it has
// asked the relay to open, and runs ONE poll loop per connection that drains the relay's
// return-and-clear buffer and pushes it on the same `TelnetSystemData` channel the local pool uses.
// Exactly one poller matters: the Ports window and a Query command polling separately would steal
// each other's bytes.

type RemoteSystemTelnetConn = {
  serverUrl: string;
  ip: string;
  port: number;
  heldByWindow: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  stopped: boolean;
};

const REMOTE_SYSTEM_TELNET_POLL_MS = 200;
const remoteSystemPool = createHeldPool<RemoteSystemTelnetConn>();
const remoteSystemTelnetConnections = remoteSystemPool.entries;

function remoteSystemTelnetKey(serverUrl: string, ip: string, port: number): string {
  return `${serverUrl}|${systemTelnetConnectionId(ip, port)}`;
}

/** `/device/<ip>/telnet-system/<op>?port=<port>` — the relay defaults to 8080 when absent, so older
 *  relays keep working for 8080 (they ignore the query string). */
function systemTelnetPath(ip: string, op: string, port: number): string {
  return devicePath(ip, `${op}?port=${port}`);
}

function emitRemoteSystemTelnet(channel: string, conn: RemoteSystemTelnetConn, extra: Record<string, unknown>): void {
  const payload = {
    ip: conn.ip,
    port: conn.port,
    connectionId: systemTelnetConnectionId(conn.ip, conn.port),
    isRemote: true,
    serverUrl: conn.serverUrl,
    ...extra
  };
  moduleSafeSendToRenderer?.(channel, payload);
  broadcastToPortTerminals(channel, payload);
}

function stopRemoteSystemTelnet(conn: RemoteSystemTelnetConn, announce: boolean): void {
  if (conn.stopped) return;
  conn.stopped = true;
  if (conn.timer) clearTimeout(conn.timer);
  conn.timer = null;
  const key = remoteSystemTelnetKey(conn.serverUrl, conn.ip, conn.port);
  if (remoteSystemTelnetConnections.get(key) === conn) remoteSystemTelnetConnections.delete(key);
  if (announce) emitRemoteSystemTelnet(IPC.TelnetSystemDisconnected, conn, { hadError: false });
}

async function pollRemoteSystemTelnet(conn: RemoteSystemTelnetConn): Promise<void> {
  if (conn.stopped) return;
  const r = await remoteHttpRequest(conn.serverUrl, systemTelnetPath(conn.ip, '/telnet-system/data', conn.port), 'GET', null, 5000);
  if (conn.stopped) return;
  if (r && r.success) {
    if (typeof r.data === 'string' && r.data) {
      emitRemoteSystemTelnet(IPC.TelnetSystemData, conn, { data: r.data });
      remoteTaps.emit(remoteConsoleId(conn.serverUrl, conn.ip, conn.port), r.data);
    }
  } else if (r && r.error === 'Not connected') {
    // The relay dropped the Roku socket (device reboot, its 30-min idle sweep) — surface it as a
    // disconnect so the Ports window offers Reconnect and one-shot consumers dial fresh next time.
    mainLog('[Remote Telnet System] relay reports not connected:', conn.ip, conn.port);
    stopRemoteSystemTelnet(conn, true);
    return;
  }
  // Any other failure is a transient relay/network blip — keep polling.
  conn.timer = setTimeout(() => void pollRemoteSystemTelnet(conn), REMOTE_SYSTEM_TELNET_POLL_MS);
}

/** Remote twin of `connectSystemTelnet` (telnet-handlers.ts): same pool contract; the entry is a
 *  poll loop against the relay, which holds the actual Roku socket. */
export function connectRemoteSystemTelnet(serverUrl: string, ip: string, port: number, holder?: SystemTelnetHolder): Promise<SystemTelnetConnectResult> {
  return remoteSystemPool.connect(remoteSystemTelnetKey(serverUrl, ip, port), holder, {
    connectionId: systemTelnetConnectionId(ip, port),
    healthy: (e) => !e.stopped,
    dial: async () => {
      const r = await remoteHttpRequest(serverUrl, systemTelnetPath(ip, '/telnet-system/connect', port), 'POST');
      if (!r || !r.success) return { success: false, error: (r && r.error) || 'Failed to connect' };
      const conn: RemoteSystemTelnetConn = { serverUrl, ip, port, heldByWindow: false, timer: null, stopped: false };
      conn.timer = setTimeout(() => void pollRemoteSystemTelnet(conn), REMOTE_SYSTEM_TELNET_POLL_MS);
      return { success: true, entry: conn };
    }
  });
}

export function disconnectRemoteSystemTelnet(serverUrl: string, ip: string, port: number, holder?: SystemTelnetHolder): Promise<{ success: true; held?: boolean }> {
  return remoteSystemPool.disconnect(remoteSystemTelnetKey(serverUrl, ip, port), holder, async (conn) => {
    stopRemoteSystemTelnet(conn, false);
    await remoteHttpRequest(serverUrl, systemTelnetPath(ip, '/telnet-system/disconnect', port), 'POST');
    emitRemoteSystemTelnet(IPC.TelnetSystemDisconnected, conn, { hadError: false });
  });
}

export async function sendRemoteSystemTelnet(serverUrl: string, ip: string, port: number, command: string): Promise<{ success: boolean; error?: string }> {
  return await remoteHttpRequest(serverUrl, systemTelnetPath(ip, '/telnet-system/send', port), 'POST', { command });
}

/** Main-side listeners on relay 8080 text (the one-shot runner below); the renderer gets the same text over IPC. */
const remoteTaps = createConsoleTaps();
const remoteConsoleId = (serverUrl: string, ip: string, port: number): string => `${serverUrl}|${systemTelnetConnectionId(ip, port)}`;

/** Relay twin of `runSystemTelnetCommandOnce` (telnet-handlers.ts): one 8080 command through this pool, so a Ports
 *  window holding the relay console is reused and the disconnect is a no-op then. */
export function runRemoteSystemTelnetCommandOnce(
  serverUrl: string,
  ip: string,
  command: string,
  timeoutMs = 10000,
  isComplete?: (sinceCommand: string) => boolean
): Promise<{ success: boolean; data?: string; error?: string }> {
  const port = SYSTEM_TELNET_DEFAULT_PORT;
  return runConsoleCommandOnce({
    connect: () => connectRemoteSystemTelnet(serverUrl, ip, port),
    send: (cmd) => sendRemoteSystemTelnet(serverUrl, ip, port, cmd),
    tap: remoteTaps.tapFor(remoteConsoleId(serverUrl, ip, port)),
    disconnect: () => disconnectRemoteSystemTelnet(serverUrl, ip, port)
  }, command, timeoutMs, isComplete);
}

/** A signed `.pkg` rides back base64 inside JSON — allow well beyond the 8 MB the other relay replies get. */
const RELAY_DEV_WEB_MAX_RESPONSE_BYTES = 512 * 1024 * 1024;

/**
 * The relay's `POST /device/:ip/dev-web` Digest proxy as the `DevWebTransport` lib/package-signing.ts runs on
 * (Application Packager + MCP `create_package` for a relay device): one developer-web round per call, bodies
 * base64 both ways; ECP goes through the relay's `/query/*` like every other relay query. A relay without the
 * route answers 404 `Not Found` — packager-handlers.ts checks `capabilities.devWeb` first and says so instead.
 */
export function relayDevWebTransport(serverUrl: string, ip: string, password: string): DevWebTransport {
  return {
    request: async (o) => {
      const r = await remoteHttpRequest(serverUrl, devicePath(ip, '/dev-web'), 'POST', {
        password,
        path: o.path,
        method: o.method,
        ...(o.body ? { body: o.body.toString('base64') } : {}),
        ...(o.headers?.['Content-Type'] ? { contentType: o.headers['Content-Type'] } : {}),
        ...(o.timeoutMs ? { timeoutMs: o.timeoutMs } : {})
      }, (o.timeoutMs ?? 120000) + 5000, RELAY_DEV_WEB_MAX_RESPONSE_BYTES);
      if (!r || !r.success) throw new Error((r && typeof r.error === 'string' && r.error) || 'Relay request failed');
      return { statusCode: Number(r.statusCode) || 0, body: Buffer.from(typeof r.body === 'string' ? r.body : '', 'base64') };
    },
    ecp: (p) => remoteHttpRequest(serverUrl, devicePath(ip, p))
  };
}

/** Lease the server-wide debugger SSE stream for a Ports window's 8081 tab, so wire frames flow
 *  even when no device panel for that server is open. Same holder ref-count the panels use. */
export function holdRemoteDebuggerStream(serverUrl: string, holder: string): { success: boolean; error?: string } {
  const res = debuggerStreamRelay.connections.has(serverUrl) ? { success: true } : debuggerStreamRelay.establish(serverUrl);
  if (res.success) debuggerStreamRelay.addHolder(serverUrl, holder);
  return res;
}

export function releaseRemoteDebuggerStream(serverUrl: string, holder: string): void {
  void debuggerStreamRelay.removeHolder(serverUrl, holder);
}

export function holdRemoteTsDebuggerStream(serverUrl: string, holder: string): { success: boolean; error?: string } {
  const res = tsDebuggerStreamRelay.connections.has(serverUrl) ? { success: true } : tsDebuggerStreamRelay.establish(serverUrl);
  if (res.success) tsDebuggerStreamRelay.addHolder(serverUrl, holder);
  return res;
}

export function releaseRemoteTsDebuggerStream(serverUrl: string, holder: string): void {
  void tsDebuggerStreamRelay.removeHolder(serverUrl, holder);
}

function setupRemoteHandlers(mainWindow: BrowserWindow | undefined, safeSendToRenderer: SafeSendFn) {
  const { ipcMain, dialog, BrowserWindow } = require('electron') as typeof import('electron');
  moduleMainWindow = mainWindow;
  moduleSafeSendToRenderer = safeSendToRenderer;

  // Discover devices on a remote location
  ipcMain.handle(IPC.RemoteDiscover, async (_event: IpcMainInvokeEvent, { serverUrl }: ServerUrlPayload) => {
    mainLog('Discovering devices on remote server:', serverUrl);
    const res = await remoteHttpRequest(serverUrl, '/devices');
    // Feed the remote device-IP registry so Sideload Relay fan-out can resolve a stale saved
    // target IP against what this location's device list actually reports right now.
    const devices = Array.isArray(res) ? res : Array.isArray(res?.devices) ? res.devices : [];
    for (const d of devices) {
      if (d && typeof d === 'object') recordRemoteDeviceSeen(d as Record<string, unknown>);
    }
    return res;
  });

  // Get cached devices from remote location (fast)
  ipcMain.handle(IPC.RemoteDevicesCached, async (_event: IpcMainInvokeEvent, { serverUrl }: ServerUrlPayload) => {
    return await remoteHttpRequest(serverUrl, '/devices/cached');
  });

  // Health check for remote server
  ipcMain.handle(IPC.RemoteHealth, async (_event: IpcMainInvokeEvent, { serverUrl }: ServerUrlPayload) => {
    return await remoteHttpRequest(serverUrl, '/health');
  });

  // Get server capabilities/features
  ipcMain.handle(IPC.RemoteCapabilities, async (_event: IpcMainInvokeEvent, { serverUrl }: ServerUrlPayload) => {
    return await remoteHttpRequest(serverUrl, '/capabilities');
  });

  // ============================================
  // Remote Network Inspector (proxy to server /network/* endpoints)
  // ============================================
  ipcMain.handle(IPC.RemoteNetworkStatus, async (_event: IpcMainInvokeEvent, { serverUrl }: ServerUrlPayload) => {
    return await remoteHttpRequest(serverUrl, '/network/status');
  });

  ipcMain.handle(IPC.RemoteNetworkGetConfig, async (_event: IpcMainInvokeEvent, { serverUrl }: ServerUrlPayload) => {
    return await remoteHttpRequest(serverUrl, '/network/config');
  });

  ipcMain.handle(
    IPC.RemoteNetworkSetConfig,
    async (
      _event: IpcMainInvokeEvent,
      { serverUrl, config }: ServerUrlPayload & { config: Record<string, unknown> }
    ) => {
      return await remoteHttpRequest(serverUrl, '/network/config', 'PUT', config || {});
    }
  );

  ipcMain.handle(
    IPC.RemoteNetworkEvents,
    async (
      _event: IpcMainInvokeEvent,
      { serverUrl, deviceIp, limit }: ServerUrlPayload & { deviceIp: string; limit?: number }
    ) => {
      const q = `deviceIp=${encodeURIComponent(deviceIp || '')}&limit=${encodeURIComponent(String(limit || 500))}`;
      return await remoteHttpRequest(serverUrl, `/network/events?${q}`);
    }
  );

  ipcMain.handle(
    IPC.RemoteNetworkEventDetail,
    async (_event: IpcMainInvokeEvent, { serverUrl, id }: ServerUrlPayload & { id: string }) => {
      return await remoteHttpRequest(serverUrl, `/network/event/${encodeURIComponent(id)}`);
    }
  );

  ipcMain.handle(
    IPC.RemoteNetworkClear,
    async (
      _event: IpcMainInvokeEvent,
      { serverUrl, deviceIps }: ServerUrlPayload & { deviceIps?: string[] }
    ) => {
      return await remoteHttpRequest(serverUrl, '/network/clear', 'POST', { deviceIps: deviceIps || [] });
    }
  );

  ipcMain.handle(IPC.RemoteNetworkSetupCapture, async (_event: IpcMainInvokeEvent, { serverUrl }: ServerUrlPayload) => {
    return await remoteHttpRequest(serverUrl, '/network/setup-capture', 'POST');
  });

  // Live SSE relay (see createSseRelay/networkStreamRelay above). `holder` is the calling
  // device panel's tabId — required so the ref-count is per-panel, not collapsed onto a single
  // shared string the way `establishRemoteTelnetConnection`'s 'main-ui' key can be (that's safe
  // there because telnet connections are already keyed per-device; this one is keyed per-server).
  ipcMain.handle(
    IPC.RemoteNetworkStreamConnect,
    async (_event: IpcMainInvokeEvent, { serverUrl, holder }: ServerUrlPayload & { holder?: string }) => {
      const res = networkStreamRelay.establish(serverUrl);
      if (res.success) networkStreamRelay.addHolder(serverUrl, holder || 'main-ui');
      return res;
    }
  );

  ipcMain.handle(
    IPC.RemoteNetworkStreamDisconnect,
    async (_event: IpcMainInvokeEvent, { serverUrl, holder }: ServerUrlPayload & { holder?: string }) => {
      networkStreamRelay.removeHolder(serverUrl, holder || 'main-ui');
      return { success: true };
    }
  );

  ipcMain.handle(
    IPC.RemoteNetworkSetEventNote,
    async (_event: IpcMainInvokeEvent, { serverUrl, id, note }: ServerUrlPayload & { id: string; note: string }) => {
      return await remoteHttpRequest(serverUrl, `/network/event/${encodeURIComponent(id)}/note`, 'POST', { note });
    }
  );

  ipcMain.handle(IPC.RemoteNetworkGetTrafficRules, async (_event: IpcMainInvokeEvent, { serverUrl }: ServerUrlPayload) => {
    return await remoteHttpRequest(serverUrl, '/network/traffic-rules');
  });

  ipcMain.handle(
    IPC.RemoteNetworkSetDeviceTrafficRules,
    async (
      _event: IpcMainInvokeEvent,
      { serverUrl, deviceIp, rules }: ServerUrlPayload & { deviceIp: string; rules?: unknown }
    ) => {
      return await remoteHttpRequest(serverUrl, `/network/device/${encodeURIComponent(deviceIp)}/traffic-rules`, 'PUT', { rules });
    }
  );

  ipcMain.handle(
    IPC.RemoteNetworkReplayRequest,
    async (
      _event: IpcMainInvokeEvent,
      payload: ServerUrlPayload & { deviceIp?: string; input: unknown; applyTrafficRules?: boolean; timeoutMs?: number }
    ) => {
      const { serverUrl, ...body } = payload;
      // Replay can run a full round-trip against a slow/unreachable upstream host, so give the
      // relay hop more room than the default 15s (mirrors the client-side ceiling in
      // roku-dev-studio-network-inspector/input-sanitize's MAX_REPLAY_TIMEOUT_MS).
      return await remoteHttpRequest(serverUrl, '/network/replay', 'POST', body, 65000);
    }
  );

  ipcMain.handle(
    IPC.RemoteNetworkFind,
    async (_event: IpcMainInvokeEvent, { serverUrl, deviceIp, options }: ServerUrlPayload & { deviceIp: string; options: unknown }) => {
      return await remoteHttpRequest(serverUrl, '/network/find', 'POST', { deviceIp, options });
    }
  );

  ipcMain.handle(
    IPC.RemoteNetworkSetRecording,
    async (_event: IpcMainInvokeEvent, { serverUrl, deviceIps, recording }: ServerUrlPayload & { deviceIps: string[]; recording: boolean }) => {
      return await remoteHttpRequest(serverUrl, '/network/recording', 'POST', { deviceIps, recording });
    }
  );

  ipcMain.handle(IPC.RemoteNetworkGetCaInfo, async (_event: IpcMainInvokeEvent, { serverUrl }: ServerUrlPayload) => {
    return await remoteHttpRequest(serverUrl, '/network/ca/info');
  });

  // The three exports below all follow the same shape: fetch the bytes from the remote server,
  // then show the SAME native save dialog the local export uses — parented to whichever window
  // actually invoked it (the device panel's main window, or the Settings window's per-location CA
  // card), falling back to the main window, exactly like the local NetworkInspectorExportCa* handlers.
  ipcMain.handle(
    IPC.RemoteNetworkExportPcap,
    async (event: IpcMainInvokeEvent, { serverUrl, deviceIps }: ServerUrlPayload & { deviceIps?: string[] }) => {
      const senderWin = BrowserWindow.fromWebContents(event.sender);
      const win = (senderWin && !senderWin.isDestroyed())
        ? senderWin
        : (moduleMainWindow && !moduleMainWindow.isDestroyed() ? moduleMainWindow : undefined);
      const primaryIp = deviceIps?.find((ip) => !ip.endsWith('.1'));
      const namePart = primaryIp ? primaryIp.replace(/\./g, '-') : 'hotspot';
      const pcapOpts = {
        title: S.networkInspector.exportDialogTitles.savePcap,
        defaultPath: `network-inspector-${namePart}-${Date.now()}.pcap`,
        filters: [{ name: S.networkInspector.exportDialogTitles.pcapFilter, extensions: ['pcap'] }]
      };
      const dialogResult = await (win ? dialog.showSaveDialog(win, pcapOpts) : dialog.showSaveDialog(pcapOpts));
      if (dialogResult.canceled || !dialogResult.filePath) return { success: false, error: 'cancelled' };
      const query = deviceIps?.length ? `?deviceIps=${encodeURIComponent(deviceIps.join(','))}` : '';
      const res = await remoteHttpRequestBinary(serverUrl, `/network/export-pcap${query}`, 60000);
      if (!res.success || !res.buffer) return { success: false, error: res.error || 'Export failed' };
      try {
        fs.writeFileSync(dialogResult.filePath, res.buffer);
        const packetsWritten = Number(res.headers?.['x-packets-written']) || 0;
        return { success: true, packetsWritten, filePath: dialogResult.filePath };
      } catch (e) {
        return { success: false, error: errMsg(e) };
      }
    }
  );

  ipcMain.handle(IPC.RemoteNetworkExportCaPem, async (event: IpcMainInvokeEvent, { serverUrl }: ServerUrlPayload) => {
    const senderWin = BrowserWindow.fromWebContents(event.sender);
    const win = (senderWin && !senderWin.isDestroyed())
      ? senderWin
      : (moduleMainWindow && !moduleMainWindow.isDestroyed() ? moduleMainWindow : undefined);
    const pemOpts = {
      title: S.networkInspector.exportDialogTitles.caPem,
      defaultPath: 'rds-network-inspector-ca.pem',
      filters: [{ name: S.networkInspector.exportDialogTitles.pemFilter, extensions: ['pem'] }]
    };
    const dialogResult = await (win ? dialog.showSaveDialog(win, pemOpts) : dialog.showSaveDialog(pemOpts));
    if (dialogResult.canceled || !dialogResult.filePath) return { success: false, error: 'cancelled' };
    const res = await remoteHttpRequestBinary(serverUrl, '/network/ca/pem');
    if (!res.success || !res.buffer) return { success: false, error: res.error || 'Export failed' };
    try {
      fs.writeFileSync(dialogResult.filePath, res.buffer);
      return { success: true };
    } catch (e) {
      return { success: false, error: errMsg(e) };
    }
  });

  ipcMain.handle(IPC.RemoteNetworkExportCaCert, async (event: IpcMainInvokeEvent, { serverUrl }: ServerUrlPayload) => {
    const senderWin = BrowserWindow.fromWebContents(event.sender);
    const win = (senderWin && !senderWin.isDestroyed())
      ? senderWin
      : (moduleMainWindow && !moduleMainWindow.isDestroyed() ? moduleMainWindow : undefined);
    const crtOpts = {
      title: S.networkInspector.exportDialogTitles.caCrt,
      defaultPath: 'rds-network-inspector-ca.crt',
      filters: [{ name: S.networkInspector.exportDialogTitles.certFilter, extensions: ['crt', 'cer'] }]
    };
    const dialogResult = await (win ? dialog.showSaveDialog(win, crtOpts) : dialog.showSaveDialog(crtOpts));
    if (dialogResult.canceled || !dialogResult.filePath) return { success: false, error: 'cancelled' };
    const res = await remoteHttpRequestBinary(serverUrl, '/network/ca/cert');
    if (!res.success || !res.buffer) return { success: false, error: res.error || 'Export failed' };
    try {
      fs.writeFileSync(dialogResult.filePath, res.buffer);
      return { success: true };
    } catch (e) {
      return { success: false, error: errMsg(e) };
    }
  });

  // Get device info from remote location
  ipcMain.handle(IPC.RemoteDeviceInfo, async (_event: IpcMainInvokeEvent, { serverUrl, ip }: RemoteDevicePayload) => {
    return await remoteHttpRequest(serverUrl, devicePath(ip, '/info'));
  });

  // Send key press via remote server. Encode path segments so Lit_ keys with
  // % (e.g. Lit_%40 for @) survive URL parsing — matches relay-client.ts.
  ipcMain.handle(IPC.RemoteKeypress, async (_event: IpcMainInvokeEvent, { serverUrl, ip, key }: RemoteKeypressPayload) => {
    return await remoteHttpRequest(
      serverUrl,
      `/device/${encodeURIComponent(ip)}/keypress/${encodeURIComponent(key)}`,
      'POST'
    );
  });

  // Launch app via remote server
  ipcMain.handle(IPC.RemoteLaunch, async (_event: IpcMainInvokeEvent, { serverUrl, ip, appId, params }: RemoteLaunchPayload) => {
    // Auto Connect → TS for a relay device: same "TS flag on + known RSG 2.0 dev app" test as the local launch
    // (roku-commands.ts), but the relay adds `inspect=true` and attaches its own session — 9999 is single-client
    // and relay-hosted, so nothing is dialed from here. A remote device's serial lives in the remote registry.
    const { launchInspectFor } = require('./ts-debugger-handlers') as typeof import('./ts-debugger-handlers');
    const { inspect } = launchInspectFor(appId, ip, resolveRemoteDeviceSerial(ip));
    return await remoteHttpRequest(serverUrl, devicePath(ip, `/launch/${encodeURIComponent(appId)}`), 'POST', { params, ...(inspect ? { inspect: true } : {}) });
  });

  // Query device via remote server
  ipcMain.handle(IPC.RemoteQuery, async (_event: IpcMainInvokeEvent, { serverUrl, ip, endpoint }: RemoteEndpointPayload) => {
    return await remoteHttpRequest(serverUrl, devicePath(ip, endpoint));
  });

  // POST to device via remote server
  ipcMain.handle(IPC.RemotePost, async (_event: IpcMainInvokeEvent, { serverUrl, ip, endpoint }: RemoteEndpointPayload) => {
    return await remoteHttpRequest(serverUrl, devicePath(ip, `/post${endpoint}`), 'POST');
  });

  // Input text via remote server — scale HTTP timeout with string length so long
  // URLs/emails do not hit the default 15s client limit while the relay is still
  // sending Lit_ keypresses on the LAN.
  ipcMain.handle(IPC.RemoteInputText, async (_event: IpcMainInvokeEvent, { serverUrl, ip, text }: RemoteTextPayload) => {
    const timeoutMs = computeInputTextRelayHttpTimeoutMs(text);
    return await remoteHttpRequest(serverUrl, devicePath(ip, '/input-text'), 'POST', { text }, timeoutMs);
  });

  // Deep link via remote server
  ipcMain.handle(IPC.RemoteDeeplink, async (_event: IpcMainInvokeEvent, payload: RemoteDeeplinkPayload) => {
    const { serverUrl, ip, appId, contentId, mediaType, params } = payload;
    return await remoteHttpRequest(serverUrl, devicePath(ip, '/deeplink'), 'POST', { appId, contentId, mediaType, params });
  });

  // Get app icon via remote server
  ipcMain.handle(IPC.RemoteGetIcon, async (_event: IpcMainInvokeEvent, { serverUrl, ip, appId }: RemoteAppIdPayload) => {
    return await remoteHttpRequest(serverUrl, devicePath(ip, `/icon/${encodeURIComponent(appId)}`));
  });

  // Screenshot via remote server
  ipcMain.handle(IPC.RemoteScreenshot, async (_event: IpcMainInvokeEvent, payload: RemoteScreenshotPayload) => {
    const { serverUrl, ip, password, waitAfterTriggerMs } = payload;
    return await remoteHttpRequest(serverUrl, devicePath(ip, '/screenshot'), 'POST', { password, waitAfterTriggerMs });
  });

  // Developer Digest auth check via remote server (no screenshot)
  ipcMain.handle(IPC.RemoteVerifyDevAuth, async (_event: IpcMainInvokeEvent, payload: RemoteVerifyDevAuthPayload) => {
    const { serverUrl, ip, password } = payload;
    return await remoteHttpRequest(serverUrl, devicePath(ip, '/verify-dev-auth'), 'POST', { password });
  });

  // Sideload via remote server with file upload from local machine. filePath must be under allowed dirs.
  ipcMain.handle(IPC.RemoteSideloadUpload, async (_event: IpcMainInvokeEvent, payload: RemoteSideloadPayload) => {
    const { serverUrl, ip, filePath, password, remoteDebug, serial } = payload;
    // Renderer-supplied path: enforce the allowed-dirs sandbox here, then run the one relay install
    // (`sideloadToRelayDevice` — the MCP bridge's `sideload` op uses the same function).
    if (!filePath || typeof filePath !== 'string') return { success: false, error: 'File path required' };
    if (!isSafeRelayUrl(serverUrl)) return { success: false, error: 'Invalid relay server URL' };
    const resolved = resolveUserPathUnderOneOf(userProfileDirectories(), filePath);
    if (!resolved) return { success: false, error: 'Path is not under an allowed directory' };
    return sideloadToRelayDevice({ serverUrl, ip, serial, filePath: resolved, password, remoteDebug });
  });

  // Restart the debug session on a remote-managed device: re-upload the last debug
  // .zip we remembered for this device (identical bytes — the server's sideload chain closes
  // the channel and relaunches it, registry intact), then reattach. Mirrors the local
  // IPC.DebuggerRestart handler.
  ipcMain.handle(IPC.RemoteDebuggerRestart, async (_event: IpcMainInvokeEvent, payload: { serverUrl: string; ip: string; password?: string }) => {
    const { serverUrl, ip, password } = payload;
    if (!isSafeRelayUrl(serverUrl)) return { success: false, error: 'Invalid relay server URL' };
    const zip = recallDebugZip(ip);
    if (!zip) return { success: false, error: S.debugger.errNoPreviousDebugSideload };
    if (!fs.existsSync(zip)) return { success: false, error: S.debugger.errPreviousDebugBuildMissing };
    mainLog(`[remote sideload] restart server=${serverUrl} ip=${ip} remotedebug=1`);
    const result = await sideloadFileToRemote(serverUrl, ip, zip, password || '', true);
    if (result && result.success !== false) {
      try {
        notifyDebuggerReattach(ip, { isRemote: true, serverUrl }); // zip already remembered under the device key
      } catch {
        /* best-effort */
      }
    }
    return result;
  });

  // BrightScript Debugger (control port 8081) via the relay. The session runs ON the relay (real network access to
  // the device); `relayBrsDebugDriver` (relay-debug-client.ts) is the one relay client — the MCP bridge drives the same
  // object — translated here to the { ok, data?, error? } envelope the renderer's debug sidebar expects.
  type RelayIp = { serverUrl: string; ip: string };
  const okEnvelope = async <T>(run: () => T | Promise<T>): Promise<{ ok: boolean; data?: unknown; error?: string }> => {
    try {
      return { ok: true, data: await run() };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  };
  const brs = (p: RelayIp) => relayBrsDebugDriver(p.serverUrl);
  ipcMain.handle(IPC.RemoteDebuggerAttach, async (_event: IpcMainInvokeEvent, p: RelayIp) => brs(p).attach(p.ip));
  ipcMain.handle(IPC.RemoteDebuggerDetach, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => brs(p).detach(p.ip)));
  ipcMain.handle(IPC.RemoteDebuggerStatus, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => brs(p).status(p.ip)));
  ipcMain.handle(IPC.RemoteDebuggerContinue, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => brs(p).continue(p.ip)));
  ipcMain.handle(IPC.RemoteDebuggerPause, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => brs(p).pause(p.ip)));
  ipcMain.handle(IPC.RemoteDebuggerStepOver, async (_event: IpcMainInvokeEvent, p: RelayIp & { threadIndex?: number }) => okEnvelope(() => brs(p).stepOver(p.ip, p.threadIndex)));
  ipcMain.handle(IPC.RemoteDebuggerStepIn, async (_event: IpcMainInvokeEvent, p: RelayIp & { threadIndex?: number }) => okEnvelope(() => brs(p).stepIn(p.ip, p.threadIndex)));
  ipcMain.handle(IPC.RemoteDebuggerStepOut, async (_event: IpcMainInvokeEvent, p: RelayIp & { threadIndex?: number }) => okEnvelope(() => brs(p).stepOut(p.ip, p.threadIndex)));
  ipcMain.handle(IPC.RemoteDebuggerStackTrace, async (_event: IpcMainInvokeEvent, p: RelayIp & { threadIndex?: number }) => okEnvelope(() => brs(p).stackTrace(p.ip, p.threadIndex)));
  ipcMain.handle(IPC.RemoteDebuggerVariables, async (_event: IpcMainInvokeEvent, p: RelayIp & { threadIndex?: number; stackFrameIndex?: number; variablePath?: string[] }) =>
    okEnvelope(() => brs(p).variables(p.ip, { threadIndex: p.threadIndex, stackFrameIndex: p.stackFrameIndex, variablePath: p.variablePath })));
  ipcMain.handle(IPC.RemoteDebuggerAddBreakpoints, async (_event: IpcMainInvokeEvent, p: RelayIp & { breakpoints?: unknown }) =>
    okEnvelope(() => brs(p).addBreakpoints(p.ip, p.breakpoints as Parameters<BrsDebugDriver['addBreakpoints']>[1])));
  ipcMain.handle(IPC.RemoteDebuggerSetExceptionBreakpoints, async (_event: IpcMainInvokeEvent, p: RelayIp & { filters?: unknown }) =>
    // A relay older than this route 404s with `{ success: false, error: 'Not Found' }`, which the driver throws as-is.
    okEnvelope(() => brs(p).setExceptionBreakpoints(p.ip, p.filters as Parameters<BrsDebugDriver['setExceptionBreakpoints']>[1])));
  ipcMain.handle(IPC.RemoteDebuggerRemoveBreakpointsByLocation, async (_event: IpcMainInvokeEvent, p: RelayIp & { locations?: Array<{ filePath: string; lineNumber: number }> }) =>
    okEnvelope(() => brs(p).removeBreakpointsByLocation(p.ip, (p.locations ?? []) as Parameters<BrsDebugDriver['removeBreakpointsByLocation']>[1])));
  ipcMain.handle(IPC.RemoteDebuggerExecute, async (_event: IpcMainInvokeEvent, p: RelayIp & { sourceCode: string; threadIndex?: number; stackFrameIndex?: number }) =>
    okEnvelope(() => brs(p).execute(p.ip, p.sourceCode, { threadIndex: p.threadIndex, stackFrameIndex: p.stackFrameIndex })));

  // Live debugger event stream (server-wide — one relay per server, like the Network
  // Inspector stream above). Reference-counted per tabId so multiple device panels
  // against the same server share one relay.
  ipcMain.handle(IPC.RemoteDebuggerStreamConnect, async (_event: IpcMainInvokeEvent, payload: { serverUrl: string; holder?: string }) => {
    const { serverUrl, holder } = payload;
    const existing = debuggerStreamRelay.connections.has(serverUrl);
    if (existing) {
      if (holder) debuggerStreamRelay.addHolder(serverUrl, holder);
      return { success: true };
    }
    const res = debuggerStreamRelay.establish(serverUrl);
    if (res.success && holder) debuggerStreamRelay.addHolder(serverUrl, holder);
    return res;
  });
  ipcMain.handle(IPC.RemoteDebuggerStreamDisconnect, async (_event: IpcMainInvokeEvent, payload: { serverUrl: string; holder?: string }) => {
    const { serverUrl, holder } = payload;
    if (holder) debuggerStreamRelay.removeHolder(serverUrl, holder);
    else debuggerStreamRelay.close(serverUrl);
    return { success: true };
  });

  // TypeScript (Hermes 9999) debugger — the relay-hosted session through the same `relayTsDebugDriver` the MCP
  // bridge uses (relay-debug-client.ts): the desktop's heap-poll cadence, the source-map decode of relay frames and
  // the breakpoint position resolution live there once.
  const ts = (p: RelayIp) => relayTsDebugDriver(p.serverUrl);
  ipcMain.handle(IPC.RemoteTsDebuggerAttach, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => ts(p).attach(p.ip)));
  ipcMain.handle(IPC.RemoteTsDebuggerDetach, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => ts(p).detach(p.ip)));
  ipcMain.handle(IPC.RemoteTsDebuggerStatus, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => ts(p).status(p.ip)));
  ipcMain.handle(IPC.RemoteTsDebuggerProbe, async (_event: IpcMainInvokeEvent, p: RelayIp) =>
    toDebuggerOkEnvelope(await remoteHttpRequest(p.serverUrl, devicePath(p.ip, '/ts-debugger/probe'), 'GET')));
  ipcMain.handle(IPC.RemoteTsDebuggerEvaluate, async (_event: IpcMainInvokeEvent, p: RelayIp & { expression?: unknown; frameIndex?: unknown }) =>
    okEnvelope(() => ts(p).evaluate(p.ip, String(p.expression ?? ''), typeof p.frameIndex === 'number' ? p.frameIndex : undefined)));
  ipcMain.handle(IPC.RemoteTsDebuggerPause, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => ts(p).pause(p.ip)));
  ipcMain.handle(IPC.RemoteTsDebuggerContinue, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => ts(p).resume(p.ip)));
  ipcMain.handle(IPC.RemoteTsDebuggerStepOver, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => ts(p).stepOver(p.ip)));
  ipcMain.handle(IPC.RemoteTsDebuggerStepIn, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => ts(p).stepIn(p.ip)));
  ipcMain.handle(IPC.RemoteTsDebuggerStepOut, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => ts(p).stepOut(p.ip)));
  ipcMain.handle(IPC.RemoteTsDebuggerConsole, async (_event: IpcMainInvokeEvent, p: RelayIp & { afterCursor?: unknown }) =>
    okEnvelope(() => ts(p).console(p.ip, typeof p.afterCursor === 'number' ? p.afterCursor : 0)));
  // The relay has no project source map; the driver resolves the compiled position from the desktop's own RSG record.
  ipcMain.handle(IPC.RemoteTsDebuggerSetBreakpoint, async (_event: IpcMainInvokeEvent, p: RelayIp & { file?: unknown; line?: unknown; condition?: unknown }) =>
    okEnvelope(() => ts(p).setBreakpoint(p.ip, String(p.file ?? ''), Number(p.line), typeof p.condition === 'string' ? p.condition : undefined)));
  ipcMain.handle(IPC.RemoteTsDebuggerRemoveBreakpoint, async (_event: IpcMainInvokeEvent, p: RelayIp & { id?: unknown }) => okEnvelope(() => ts(p).removeBreakpoint(p.ip, String(p.id ?? ''))));
  ipcMain.handle(IPC.RemoteTsDebuggerSetExceptionBreakpoints, async (_event: IpcMainInvokeEvent, p: RelayIp & { caught?: unknown; uncaught?: unknown }) =>
    okEnvelope(() => ts(p).setExceptionBreakpoints(p.ip, { caught: !!p.caught, uncaught: !!p.uncaught })));
  ipcMain.handle(IPC.RemoteTsDebuggerSetWatches, async (_event: IpcMainInvokeEvent, p: RelayIp & { watches?: unknown }) =>
    okEnvelope(async () => ts(p).setWatches(p.ip, Array.isArray(p.watches) ? p.watches.filter((w): w is string => typeof w === 'string') : [])));
  ipcMain.handle(IPC.RemoteTsDebuggerVariables, async (_event: IpcMainInvokeEvent, p: RelayIp & { objectId?: unknown }) => okEnvelope(() => ts(p).variables(p.ip, String(p.objectId ?? ''))));
  ipcMain.handle(IPC.RemoteTsDebuggerPerfStart, async (_event: IpcMainInvokeEvent, p: RelayIp & { serial?: unknown }) =>
    okEnvelope(() => ts(p).perfStart(p.ip, typeof p.serial === 'string' ? p.serial : undefined)));
  ipcMain.handle(IPC.RemoteTsDebuggerPerfStop, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => ts(p).perfStop(p.ip)));
  ipcMain.handle(IPC.RemoteTsDebuggerCollectGarbage, async (_event: IpcMainInvokeEvent, p: RelayIp) => okEnvelope(() => ts(p).collectGarbage(p.ip)));

  ipcMain.handle(IPC.RemoteTsDebuggerStreamConnect, async (_event: IpcMainInvokeEvent, payload: { serverUrl: string; holder?: string }) => {
    const { serverUrl, holder } = payload;
    if (tsDebuggerStreamRelay.connections.has(serverUrl)) {
      if (holder) tsDebuggerStreamRelay.addHolder(serverUrl, holder);
      return { success: true };
    }
    const res = tsDebuggerStreamRelay.establish(serverUrl);
    if (res.success && holder) tsDebuggerStreamRelay.addHolder(serverUrl, holder);
    return res;
  });
  ipcMain.handle(IPC.RemoteTsDebuggerStreamDisconnect, async (_event: IpcMainInvokeEvent, payload: { serverUrl: string; holder?: string }) => {
    const { serverUrl, holder } = payload;
    if (holder) tsDebuggerStreamRelay.removeHolder(serverUrl, holder);
    else tsDebuggerStreamRelay.close(serverUrl);
    return { success: true };
  });

  // Heap snapshot for a relay device: pick a local file, then stream the relay's snapshot straight into
  // it (the session runs on the relay; the file is saved on THIS machine, same UX as a local snapshot).
  ipcMain.handle(IPC.RemoteTsDebuggerHeapSnapshot, async (event: IpcMainInvokeEvent, payload: { serverUrl: string; ip: string; dialogTitle?: string }) => {
    const { serverUrl, ip, dialogTitle } = payload;
    const { pickHeapSnapshotPath } = require('./ts-debugger-handlers') as typeof import('./ts-debugger-handlers');
    const filePath = await pickHeapSnapshotPath(event, ip, dialogTitle);
    if (!filePath) return { ok: true, data: { canceled: true } };
    try {
      const bytes = await streamRemoteTsHeapSnapshot(serverUrl, ip, filePath);
      return { ok: true, data: { path: filePath, bytes } };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  });

  // Delete sideload via remote server
  ipcMain.handle(IPC.RemoteDeleteSideload, async (_event: IpcMainInvokeEvent, payload: RemoteSideloadPayload) => {
    const { serverUrl, ip, password } = payload;
    return await deleteFromRelayDevice({ serverUrl, ip, serial: resolveRemoteDeviceSerial(ip), password });
  });

  // RALE wake via remote server
  ipcMain.handle(IPC.RemoteRaleWake, async (_event: IpcMainInvokeEvent, payload: RemoteRaleWakePayload) => {
    const { serverUrl, ip, port } = payload;
    return await remoteHttpRequest(serverUrl, devicePath(ip, '/rale/wake'), 'POST', { port });
  });

  // RALE connect via remote server (longer timeout for socket operations)
  ipcMain.handle(IPC.RemoteRaleConnect, async (_event: IpcMainInvokeEvent, payload: RemoteRaleWakePayload) => {
    const { serverUrl, ip, port } = payload;
    // Use 20s timeout (longer than server's 10s socket timeout)
    return await remoteHttpRequest(serverUrl, devicePath(ip, '/rale/connect'), 'POST', { port }, 20000);
  });

  // RALE command via remote server (longer timeout for socket operations)
  ipcMain.handle(IPC.RemoteRaleCommand, async (_event: IpcMainInvokeEvent, payload: RemoteRaleCommandPayload) => {
    const { serverUrl, connectionId, command, args } = payload;
    // Extract IP from connectionId (format: ip:port)
    const ip = connectionId.split(':')[0];
    // Use 45s timeout (longer than server's 30s socket timeout)
    return await remoteHttpRequest(serverUrl, devicePath(ip, '/rale/command'), 'POST', { connectionId, command, args }, 45000);
  });

  // RALE disconnect via remote server
  ipcMain.handle(IPC.RemoteRaleDisconnect, async (_event: IpcMainInvokeEvent, payload: RemoteRaleDisconnectPayload) => {
    const { serverUrl, connectionId } = payload;
    const ip = connectionId.split(':')[0];
    return await remoteHttpRequest(serverUrl, devicePath(ip, '/rale/disconnect'), 'POST', { connectionId });
  });

  // ============================================
  // Remote Telnet (via Relay Server)
  // ============================================

  // Connect to remote telnet via relay server. Delegates to the module-scoped
  // helper so Fiddle and the Console share one connection pool and wiring.
  // The IPC handler preserves the historical "force-reconnect" semantics: when
  // the user explicitly hits Connect we tear down any existing session and
  // dial a fresh one.
  ipcMain.handle(IPC.RemoteTelnetConnect, async (
    _event: IpcMainInvokeEvent,
    { serverUrl, ip, skipRelayBuffer }: RemoteDevicePayload & { skipRelayBuffer?: boolean }
  ) => {
    const connectionId = `${serverUrl}:${ip}`;
    const res = await establishRemoteTelnetConnection(serverUrl, ip, { skipRelayBuffer });
    if (res.success) addRemoteTelnetHolder(connectionId, 'main-ui');
    return res;
  });

  // Disconnect remote telnet
  ipcMain.handle(IPC.RemoteTelnetDisconnect, async (_event: IpcMainInvokeEvent, { serverUrl, ip }: RemoteDevicePayload) => {
    const connectionId = `${serverUrl}:${ip}`;
    await removeRemoteTelnetHolder(connectionId, 'main-ui');
    return { success: true };
  });

  // Send command to remote telnet
  ipcMain.handle(IPC.RemoteTelnetSend, async (
    _event: IpcMainInvokeEvent,
    { serverUrl, ip, command }: RemoteDevicePayload & { command: string }
  ) => {
    const connectionId = `${serverUrl}:${ip}`;
    const connection = remoteTelnetConnections.get(connectionId);
    
    if (!connection || !connection.ws || connection.ws.readyState !== 1) {
      return { success: false, error: 'Not connected' };
    }
    
    try {
      connection.ws.send(JSON.stringify({ command }));
      return { success: true };
    } catch (error: unknown) {
      return { success: false, error: errMsg(error) };
    }
  });

  // Check remote telnet connection status
  ipcMain.handle(IPC.RemoteTelnetStatus, async (_event: IpcMainInvokeEvent, { serverUrl, ip }: RemoteDevicePayload) => {
    const connectionId = `${serverUrl}:${ip}`;
    const connection = remoteTelnetConnections.get(connectionId);
    const connected = connection && connection.ws && connection.ws.readyState === 1;
    return { connected, connectionId, sessionId: connection?.sessionId };
  });

  ipcMain.handle(IPC.RemoteTelnetClearBuffer, async (_event: IpcMainInvokeEvent, { serverUrl, ip }: RemoteDevicePayload) => {
    return await remoteHttpRequest(serverUrl, devicePath(ip, '/telnet/clear-buffer'), 'POST');
  });


  // ============================================
  // Remote Telnet System Consoles (8080 / 8087)
  // ============================================
  // One-shot consumer entry points — same reuse/no-op-disconnect contract as the local pool in
  // telnet-handlers.ts. Data is pushed (main polls the relay's buffer itself, see
  // `connectRemoteSystemTelnet`); the renderer never polls.

  ipcMain.handle(IPC.RemoteTelnetSystemConnect, async (_event: IpcMainInvokeEvent, { serverUrl, ip, port }: RemoteDevicePayload & { port?: number }) => {
    const p = normalizeSystemTelnetPort(port);
    if (p === null) return { success: false, error: 'Unsupported port' };
    return connectRemoteSystemTelnet(serverUrl, ip, p);
  });

  ipcMain.handle(IPC.RemoteTelnetSystemDisconnect, async (_event: IpcMainInvokeEvent, { serverUrl, ip, port }: RemoteDevicePayload & { port?: number }) => {
    const p = normalizeSystemTelnetPort(port);
    if (p === null) return { success: false, error: 'Unsupported port' };
    return disconnectRemoteSystemTelnet(serverUrl, ip, p);
  });

  ipcMain.handle(IPC.RemoteTelnetSystemSend, async (
    _event: IpcMainInvokeEvent,
    { serverUrl, ip, port, command }: RemoteDevicePayload & { port?: number; command: string }
  ) => {
    const p = normalizeSystemTelnetPort(port);
    if (p === null) return { success: false, error: 'Unsupported port' };
    return sendRemoteSystemTelnet(serverUrl, ip, p, command);
  });

  ipcMain.handle(IPC.RemoteTelnetSystemStatus, async (_event: IpcMainInvokeEvent, { serverUrl, ip, port }: RemoteDevicePayload & { port?: number }) => {
    const p = normalizeSystemTelnetPort(port) ?? SYSTEM_TELNET_DEFAULT_PORT;
    return await remoteHttpRequest(serverUrl, systemTelnetPath(ip, '/telnet-system/status', p), 'GET');
  });
}

export { setupRemoteHandlers };

// Shared with main/mcp-bridge.ts: a relay device's heap snapshot for the ts_debugger_heap_snapshot MCP tool.
export { streamRemoteTsHeapSnapshot };
