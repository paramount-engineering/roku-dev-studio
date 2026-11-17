/**
 * Chrome DevTools Protocol client for the Hermes inspector a Roku RSG 2.0 (TypeScript) app exposes on
 * port 9999 while it is in the foreground. Observed on OS 16.0.4 (see
 * .discussion-docs/rsg-2-sdk-how-it-works.md §4.3): `GET /json/list` returns one target titled
 * "Roku Hermes Bridgeless" whose `webSocketDebuggerUrl` may carry a wrong host (rewritten to the
 * device IP here); the socket is single-client — a second client closes the first with 1006.
 *
 * Transport only: JSON-RPC framing over `ws`, request/response matching, and the handful of events the
 * TypeScript Debugger shows (console, exceptions, paused/resumed, scriptParsed). Session state, buffers
 * and event fan-out live in ts-debug-session-controller.ts.
 */
import { EventEmitter } from 'events';
import * as http from 'http';
import type { Duplex } from 'stream';

// `ws` is a dependency of this api package. Default import
// (not `require`) so both the electron (CommonJS) and scripts (ESNext/Bundler) tsconfigs type it as the
// constructable class with its `OPEN` static — the verify script pulls this file into the scripts graph.
import WebSocketImpl from 'ws';
type WebSocket = import('ws').WebSocket;

export const HERMES_INSPECTOR_PORT = 9999;
/** Opens the transport to the inspector: a `net.Socket`-shaped Duplex. Only set for devices that have no
 *  address — an RCE device's 9999 is tunneled through its ports bridge (see ipc/ts-app-handlers.ts). */
export type HermesCreateConnection = () => Duplex;
/** Hermes needs a beat after the socket opens before it answers `Runtime.enable` (SDK's cdp-connection.ts). */
const SETTLE_MS = 300;
const REQUEST_TIMEOUT_MS = 8000;

export interface CdpTarget {
  id: string;
  title: string;
  webSocketDebuggerUrl: string;
}

/** One entry of a paused frame's `scopeChain`. */
export interface CdpScope {
  /** `local` | `closure` | `global` | `block` | `catch` | `with` | `script` | `module` … */
  type: string;
  name?: string;
  /** `Runtime.getProperties` handle for the scope object (absent when the engine did not materialize one). */
  objectId?: string;
}

export interface CdpCallFrame {
  functionName: string;
  url: string;
  /** 1-based (CDP reports 0-based; converted here so every consumer prints what a source map expects). */
  line: number;
  column: number;
  scriptId?: string;
  /** Frames from `Debugger.paused` only (exception stacks lack them): the handle for `Debugger.evaluateOnCallFrame`,
   *  the scope chain and `this` for the Variables panel. Hermes invalidates them on resume. */
  callFrameId?: string;
  scopeChain?: CdpScope[];
  thisObjectId?: string;
}

/** One row of `Runtime.getProperties`, flattened for the sidebar: scalars carry `text`, objects an `objectId` to expand. */
export interface CdpProperty {
  name: string;
  text: string;
  /** RemoteObject `type` (`accessor` when the property only has a getter/setter). */
  type: string;
  subtype?: string;
  objectId?: string;
}

/** One inspector frame on the wire — the 9999 tab's protocol trace. */
export interface CdpWireFrame {
  dir: 'out' | 'in';
  /** Commands and their replies carry the request id; engine events do not. */
  requestId?: number;
  /** The method sent, the replied-to method, or the event's method. */
  name: string;
  bytes: number;
  at: number;
  /** Reply only: the engine's error text. */
  error?: string;
  /** Truncated JSON of the params (out) or result / event params (in). */
  detail?: string;
}

export interface CdpConsoleEntry {
  /** `log` | `info` | `warning` | `error` | `debug` | … (CDP `Runtime.consoleAPICalled.type`). */
  type: string;
  text: string;
  timestamp: number;
}

export interface CdpExceptionEntry {
  text: string;
  /** `exception.description` when present — usually `TypeError: … \n    at fn (/source/compiled/index.js:L:C)`. */
  description: string;
  timestamp: number;
  frames: CdpCallFrame[];
}

/** `Profiler.stop` result — Chrome `.cpuprofile` shape, kept raw so callers can both summarize and save it. */
export interface CdpCpuProfile {
  nodes: Array<{ id: number; callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number; scriptId?: string }; children?: number[]; hitCount?: number }>;
  startTime: number;
  endTime: number;
  samples?: number[];
  timeDeltas?: number[];
}

/** `HeapProfiler.stopSampling` result — Chrome `.heapprofile` shape (allocation sampling tree). */
export interface CdpSamplingHeapProfile {
  head: CdpSamplingHeapNode;
  samples?: Array<{ size: number; nodeId: number; ordinal: number }>;
}
export interface CdpSamplingHeapNode {
  callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number; scriptId?: string };
  selfSize: number;
  id?: number;
  children?: CdpSamplingHeapNode[];
}

export interface HermesCdpClientEvents {
  console: (entry: CdpConsoleEntry) => void;
  exception: (entry: CdpExceptionEntry) => void;
  paused: (info: { reason: string; callFrames: CdpCallFrame[] }) => void;
  resumed: () => void;
  scriptParsed: (script: { scriptId: string; url: string; sourceMapURL?: string }) => void;
  closed: (info: { code: number; reason: string }) => void;
  /** Every command, reply and event except the bulk streams in `WIRE_QUIET_EVENTS` and `quiet` polls. */
  wire: (frame: CdpWireFrame) => void;
}

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout; method: string; quiet: boolean };

/** Engine events that stream bulk payloads (snapshot chunks): never traced. */
const WIRE_QUIET_EVENTS = new Set(['HeapProfiler.addHeapSnapshotChunk', 'HeapProfiler.reportHeapSnapshotProgress']);
const WIRE_DETAIL_MAX = 200;

function wireSummary(v: unknown): string | undefined {
  if (v == null) return undefined;
  let s: string;
  try { s = JSON.stringify(v); } catch { return undefined; }
  if (!s || s === '{}' || s === '[]') return undefined;
  return s.length > WIRE_DETAIL_MAX ? `${s.slice(0, WIRE_DETAIL_MAX)}…` : s;
}

function cdpErrorText(e: { message?: string; code?: number }): string {
  return e.message ? `${e.message}${e.code != null ? ` (${e.code})` : ''}` : 'CDP error';
}

/** `GET http://<ip>:9999/json/list` → the Hermes target, or null when nothing answers (no TS app running). */
export function fetchHermesTargets(ip: string, timeoutMs = 1500, port = HERMES_INSPECTOR_PORT, createConnection?: HermesCreateConnection): Promise<CdpTarget[] | null> {
  return new Promise((resolve) => {
    const req = http.get({ host: ip, port, path: '/json/list', ...(createConnection ? { createConnection } : {}) }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c: string) => { body += c; });
      res.on('end', () => {
        clearTimeout(timer);
        try {
          const list = JSON.parse(body) as unknown;
          resolve(
            Array.isArray(list)
              ? list
                  .filter((t): t is Record<string, unknown> => !!t && typeof t === 'object')
                  .map((t) => ({
                    id: String(t.id ?? ''),
                    title: String(t.title ?? ''),
                    webSocketDebuggerUrl: String(t.webSocketDebuggerUrl ?? '')
                  }))
                  .filter((t) => t.webSocketDebuggerUrl)
              : []
          );
        } catch {
          resolve([]);
        }
      });
    });
    // Our own timer, not http's `timeout` option: that only arms a net.Socket's idle timer, which a
    // supplied connection does not have.
    const timer = setTimeout(() => { req.destroy(); resolve(null); }, timeoutMs);
    req.on('error', () => { clearTimeout(timer); resolve(null); });
  });
}

/** The device may report a wrong host in the URL — always dial the IP we reached `/json/list` on. */
export function rewriteDebuggerUrl(url: string, ip: string, port = HERMES_INSPECTOR_PORT): string {
  try {
    const u = new URL(url);
    u.hostname = ip;
    u.port = String(port);
    return u.toString();
  } catch {
    return url;
  }
}

function frameFrom(f: Record<string, unknown>): CdpCallFrame {
  const loc = (f.location && typeof f.location === 'object' ? f.location : f) as Record<string, unknown>;
  const line = typeof loc.lineNumber === 'number' ? loc.lineNumber + 1 : 0;
  const column = typeof loc.columnNumber === 'number' ? loc.columnNumber + 1 : 0;
  const scopeChain = Array.isArray(f.scopeChain)
    ? f.scopeChain
        .filter((sc): sc is Record<string, unknown> => !!sc && typeof sc === 'object')
        .map((sc): CdpScope => {
          const o = (sc.object && typeof sc.object === 'object' ? sc.object : {}) as Record<string, unknown>;
          return {
            type: typeof sc.type === 'string' ? sc.type : 'local',
            ...(typeof sc.name === 'string' && sc.name ? { name: sc.name } : {}),
            ...(typeof o.objectId === 'string' ? { objectId: o.objectId } : {})
          };
        })
    : undefined;
  const thisObj = f.this && typeof f.this === 'object' ? (f.this as Record<string, unknown>) : undefined;
  return {
    functionName: typeof f.functionName === 'string' && f.functionName ? f.functionName : '(anonymous)',
    url: typeof f.url === 'string' ? f.url : '',
    line,
    column,
    ...(typeof loc.scriptId === 'string' ? { scriptId: loc.scriptId } : {}),
    ...(typeof f.callFrameId === 'string' ? { callFrameId: f.callFrameId } : {}),
    ...(scopeChain ? { scopeChain } : {}),
    ...(thisObj && typeof thisObj.objectId === 'string' ? { thisObjectId: thisObj.objectId } : {})
  };
}

/** One `Runtime.getProperties` row → `CdpProperty` (accessor-only properties have no `value`). */
function propertyFrom(p: Record<string, unknown>): CdpProperty {
  const v = (p.value && typeof p.value === 'object' ? p.value : null) as Record<string, unknown> | null;
  if (!v) return { name: String(p.name), text: '', type: p.get || p.set ? 'accessor' : 'undefined' };
  return {
    name: String(p.name),
    text: remoteObjectText(v),
    type: typeof v.type === 'string' ? v.type : '',
    ...(typeof v.subtype === 'string' ? { subtype: v.subtype } : {}),
    ...(typeof v.objectId === 'string' ? { objectId: v.objectId } : {})
  };
}

/** Shared tail of `Runtime.evaluate` / `Debugger.evaluateOnCallFrame`: a thrown value becomes `{ error }`. */
function evalResult(r: { result?: Record<string, unknown>; exceptionDetails?: Record<string, unknown> }): CdpEvalResult {
  if (r.exceptionDetails) {
    const ex = r.exceptionDetails.exception as Record<string, unknown> | undefined;
    const error = (ex && typeof ex.description === 'string' && ex.description) || String(r.exceptionDetails.text ?? 'Evaluation threw');
    return { text: error, error };
  }
  const result = r.result ?? {};
  return {
    value: result.value,
    text: remoteObjectText(result),
    ...(typeof result.type === 'string' ? { type: result.type } : {}),
    ...(typeof result.objectId === 'string' ? { objectId: result.objectId } : {})
  };
}

export interface CdpEvalResult {
  value?: unknown;
  text: string;
  error?: string;
  type?: string;
  /** Non-primitive result evaluated without `returnByValue`: expandable through `getProperties`. */
  objectId?: string;
}

/** Flatten a `RemoteObject` the way DevTools' console does: primitives as text, objects by description. */
export function remoteObjectText(o: unknown): string {
  if (!o || typeof o !== 'object') return String(o ?? '');
  const r = o as Record<string, unknown>;
  if ('value' in r && r.value !== undefined) {
    return typeof r.value === 'string' ? r.value : JSON.stringify(r.value);
  }
  if (typeof r.unserializableValue === 'string') return r.unserializableValue;
  if (typeof r.description === 'string') return r.description;
  return r.type === 'undefined' ? 'undefined' : String(r.type ?? '');
}

export class HermesCdpClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly scripts = new Map<string, string>();
  public target: CdpTarget | null = null;
  /** The Debugger domain is enabled lazily (first breakpoint / pause / step / pause-on-exception), never at attach. */
  private debuggerEnabled = false;
  private debuggerEnabling: Promise<void> | null = null;

  override on<K extends keyof HermesCdpClientEvents>(event: K, listener: HermesCdpClientEvents[K]): this {
    return super.on(event, listener);
  }

  /** Enable the Debugger domain once, on demand. Deferred from connect() because enabling it eagerly makes a
   *  later Runtime.evaluate self-pause on Hermes's own eval script and burdens a passive console / heap
   *  session with that wedge risk; the reference rk / VS Code debugger enables it lazily too. Idempotent. */
  ensureDebuggerEnabled(): Promise<void> {
    if (this.debuggerEnabled) return Promise.resolve();
    return (this.debuggerEnabling ??= this.send('Debugger.enable')
      .then(() => { this.debuggerEnabled = true; })
      .catch(() => undefined)
      .finally(() => { this.debuggerEnabling = null; }));
  }

  /** Discover the target, dial it, settle, and enable Runtime (the Debugger domain is enabled lazily). Rejects when no app answers. */
  async connect(ip: string, opts: { timeoutMs?: number; port?: number; createConnection?: HermesCreateConnection } = {}): Promise<CdpTarget> {
    const port = opts.port ?? HERMES_INSPECTOR_PORT;
    const targets = await fetchHermesTargets(ip, opts.timeoutMs ?? 1500, port, opts.createConnection);
    const target = targets?.[0];
    if (!target) throw new Error(`No TypeScript app is answering on ${ip}:${port}.`);
    const url = rewriteDebuggerUrl(target.webSocketDebuggerUrl, ip, port);
    const handshakeTimeout = opts.timeoutMs ?? 4000;
    await new Promise<void>((resolve, reject) => {
      // `ws` types createConnection as net.createConnection but only calls it for the Duplex it returns.
      const ws = new WebSocketImpl(url, {
        handshakeTimeout,
        ...(opts.createConnection ? { createConnection: opts.createConnection as unknown as typeof import('net').createConnection } : {})
      });
      this.ws = ws;
      // ws's handshakeTimeout rides the socket's idle timer too (see fetchHermesTargets) — bound it ourselves.
      const timer = setTimeout(() => { ws.terminate(); reject(new Error(`Inspector handshake timed out after ${handshakeTimeout} ms.`)); }, handshakeTimeout);
      ws.once('open', () => { clearTimeout(timer); resolve(); });
      ws.once('error', (e: Error) => { clearTimeout(timer); reject(e); });
      ws.on('message', (data: unknown) => this.onMessage(String(data)));
      ws.on('close', (code: number, reason: Buffer | string) => this.onClose(code, String(reason ?? '')));
    });
    this.target = target;
    await new Promise((r) => setTimeout(r, SETTLE_MS));
    await this.send('Runtime.enable');
    // The Debugger domain (breakpoints, stepping, pause-on-exception) is enabled LAZILY — see
    // ensureDebuggerEnabled(). Enabling it here, on every attach, is what the reference rk / VS Code
    // debugger deliberately avoids: on Hermes it makes a later Runtime.evaluate self-pause on the engine's
    // own eval script, so a passive console / heap session would carry that wedge risk for no reason.
    // Uncaught exceptions still reach the Errors buffer via Runtime.exceptionThrown (Runtime domain).
    return target;
  }

  get connected(): boolean {
    return !!this.ws && this.ws.readyState === WebSocketImpl.OPEN;
  }

  /** Script URL for a `scriptId` from `Debugger.scriptParsed` (frames from `Debugger.paused` carry it). */
  scriptUrl(scriptId: string | undefined): string | undefined {
    return scriptId ? this.scripts.get(scriptId) : undefined;
  }

  /** The app bundle's script as `Debugger.scriptParsed` reported it (`/source/compiled/index.js` or `index.hbc`),
   *  when exactly one such script is known. */
  compiledScriptUrl(): string | undefined {
    const urls = [...new Set(this.scripts.values())].filter((u) => u.includes('/source/compiled/'));
    return urls.length === 1 ? urls[0] : undefined;
  }

  /** Chunks of an in-flight `HeapProfiler.takeHeapSnapshot` (null when none is running). */
  private snapshotChunks: string[] | null = null;

  /**
   * Hermes heap snapshot in Chrome's `.heapsnapshot` JSON format: the engine streams it as
   * `HeapProfiler.addHeapSnapshotChunk` events before the command resolves. Minutes-long on a big heap, so
   * it gets its own timeout.
   */
  async takeHeapSnapshot(timeoutMs = 120_000): Promise<string> {
    if (this.snapshotChunks) throw new Error('A heap snapshot is already in progress.');
    this.snapshotChunks = [];
    try {
      await this.send('HeapProfiler.enable').catch(() => undefined);
      await this.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false }, timeoutMs);
      return this.snapshotChunks.join('');
    } finally {
      this.snapshotChunks = null;
    }
  }

  /** `quiet` keeps a periodic poll (the heap meter's `Runtime.getHeapUsage`) out of the protocol trace. */
  send(method: string, params?: Record<string, unknown>, timeoutMs = REQUEST_TIMEOUT_MS, quiet = false): Promise<unknown> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocketImpl.OPEN) return Promise.reject(new Error('Inspector socket is not open.'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out after ${timeoutMs} ms.`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method, quiet });
      const payload = JSON.stringify({ id, method, ...(params ? { params } : {}) });
      if (!quiet) {
        const detail = wireSummary(params);
        this.emitWire({ dir: 'out', requestId: id, name: method, bytes: Buffer.byteLength(payload), at: Date.now(), ...(detail ? { detail } : {}) });
      }
      ws.send(payload);
    });
  }

  private emitWire(frame: CdpWireFrame): void {
    if (this.listenerCount('wire') > 0) this.emit('wire', frame);
  }

  /** `Runtime.evaluate` in the app's global scope; a thrown value is returned as `{ error }`. */
  async evaluate(expression: string): Promise<CdpEvalResult> {
    const r = (await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      generatePreview: true,
      awaitPromise: false
    })) as { result?: Record<string, unknown>; exceptionDetails?: Record<string, unknown> };
    return evalResult(r);
  }

  /** `Debugger.evaluateOnCallFrame`: evaluate inside a paused frame so its locals, closures and `this` resolve.
   *  Objects come back by reference (`objectId`) so the caller can expand them like a variable. */
  async evaluateOnCallFrame(callFrameId: string, expression: string): Promise<CdpEvalResult> {
    const r = (await this.send('Debugger.evaluateOnCallFrame', {
      callFrameId,
      expression,
      returnByValue: false,
      generatePreview: true
    })) as { result?: Record<string, unknown>; exceptionDetails?: Record<string, unknown> };
    return evalResult(r);
  }

  /** Own members of a scope or object from a paused frame (`Runtime.getProperties`). Prototype chains are left out:
   *  the Variables panel wants what the code can see, not `Object.prototype`. */
  async getProperties(objectId: string): Promise<CdpProperty[]> {
    const r = (await this.send('Runtime.getProperties', { objectId, ownProperties: true, accessorPropertiesOnly: false, generatePreview: false })) as { result?: unknown[] };
    const rows = Array.isArray(r.result) ? r.result : [];
    return rows
      .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object' && typeof (p as { name?: unknown }).name === 'string')
      .map(propertyFrom);
  }

  /** `none` | `uncaught` | `all` — the Breakpoints header's Caught / Uncaught chips. */
  async setPauseOnExceptions(state: 'none' | 'uncaught' | 'all'): Promise<unknown> {
    // Turning pausing ON needs the Debugger domain; turning it OFF before it was ever enabled is a no-op.
    if (state === 'none') { if (!this.debuggerEnabled) return undefined; } else await this.ensureDebuggerEnabled();
    return this.send('Debugger.setPauseOnExceptions', { state });
  }

  async pause(): Promise<unknown> { await this.ensureDebuggerEnabled(); return this.send('Debugger.pause'); }
  resume(): Promise<unknown> { return this.send('Debugger.resume'); }
  async stepOver(): Promise<unknown> { await this.ensureDebuggerEnabled(); return this.send('Debugger.stepOver'); }
  async stepInto(): Promise<unknown> { await this.ensureDebuggerEnabled(); return this.send('Debugger.stepInto'); }
  async stepOut(): Promise<unknown> { await this.ensureDebuggerEnabled(); return this.send('Debugger.stepOut'); }

  /** Force a Hermes garbage collection (`HeapProfiler.collectGarbage`; no `enable` needed — Hermes rejects it). */
  collectGarbage(): Promise<unknown> { return this.send('HeapProfiler.collectGarbage'); }

  /** Start the sampling CPU profiler. `Profiler.enable` is unsupported on Hermes; the interval call is
   *  best-effort (the engine clamps it — ~350 µs was the floor observed on OS 16). */
  async profileStart(intervalUs = 1000): Promise<void> {
    await this.send('Profiler.setSamplingInterval', { interval: intervalUs }).catch(() => undefined);
    await this.send('Profiler.start');
  }
  async profileStop(): Promise<CdpCpuProfile | null> {
    const r = (await this.send('Profiler.stop', undefined, 30_000)) as { profile?: CdpCpuProfile } | undefined;
    return r?.profile ?? null;
  }

  /** Allocation sampling (bytes attributed to the allocating frame). The profile is only readable at stop. */
  allocSampleStart(samplingIntervalBytes = 1024): Promise<unknown> {
    return this.send('HeapProfiler.startSampling', { samplingInterval: samplingIntervalBytes });
  }
  async allocSampleStop(): Promise<CdpSamplingHeapProfile | null> {
    const r = (await this.send('HeapProfiler.stopSampling', undefined, 30_000)) as { profile?: CdpSamplingHeapProfile } | undefined;
    return r?.profile ?? null;
  }

  /** `quiet` = the heap meter's poll, kept out of the protocol trace. */
  async heapUsage(quiet = false): Promise<{ usedSize: number; totalSize: number }> {
    const r = (await this.send('Runtime.getHeapUsage', undefined, REQUEST_TIMEOUT_MS, quiet)) as { usedSize?: number; totalSize?: number };
    return { usedSize: Number(r.usedSize ?? 0), totalSize: Number(r.totalSize ?? 0) };
  }

  close(): void {
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      try { ws.close(1000, 'detach'); } catch { /* already closed */ }
    }
    this.failPending(new Error('Inspector socket closed.'));
  }

  private failPending(err: Error): void {
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
  }

  private onClose(code: number, reason: string): void {
    this.ws = null;
    this.failPending(new Error(`Inspector socket closed (${code}).`));
    this.emit('closed', { code, reason });
  }

  private onMessage(raw: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    if (typeof msg.id === 'number') {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      const errText = msg.error && typeof msg.error === 'object' ? cdpErrorText(msg.error as { message?: string; code?: number }) : undefined;
      if (!p.quiet) {
        const detail = wireSummary(msg.result);
        this.emitWire({ dir: 'in', requestId: msg.id, name: p.method, bytes: raw.length, at: Date.now(), ...(errText ? { error: errText } : {}), ...(detail ? { detail } : {}) });
      }
      if (errText) p.reject(new Error(errText));
      else p.resolve(msg.result);
      return;
    }
    const params = (msg.params && typeof msg.params === 'object' ? msg.params : {}) as Record<string, unknown>;
    if (typeof msg.method === 'string' && !WIRE_QUIET_EVENTS.has(msg.method)) {
      const detail = wireSummary(params);
      this.emitWire({ dir: 'in', name: msg.method, bytes: raw.length, at: Date.now(), ...(detail ? { detail } : {}) });
    }
    switch (msg.method) {
      case 'HeapProfiler.addHeapSnapshotChunk': {
        if (this.snapshotChunks && typeof params.chunk === 'string') this.snapshotChunks.push(params.chunk);
        break;
      }
      case 'Runtime.consoleAPICalled': {
        const args = Array.isArray(params.args) ? params.args : [];
        this.emit('console', {
          type: String(params.type ?? 'log'),
          text: args.map(remoteObjectText).join(' '),
          timestamp: typeof params.timestamp === 'number' ? params.timestamp : Date.now()
        } satisfies CdpConsoleEntry);
        return;
      }
      case 'Runtime.exceptionThrown': {
        const d = (params.exceptionDetails && typeof params.exceptionDetails === 'object' ? params.exceptionDetails : {}) as Record<string, unknown>;
        const ex = (d.exception && typeof d.exception === 'object' ? d.exception : {}) as Record<string, unknown>;
        const st = (d.stackTrace && typeof d.stackTrace === 'object' ? d.stackTrace : {}) as { callFrames?: unknown[] };
        const frames = Array.isArray(st.callFrames) ? st.callFrames.filter((f): f is Record<string, unknown> => !!f && typeof f === 'object').map(frameFrom) : [];
        this.emit('exception', {
          text: String(d.text ?? 'Uncaught exception'),
          description: typeof ex.description === 'string' ? ex.description : String(d.text ?? ''),
          timestamp: typeof params.timestamp === 'number' ? params.timestamp : Date.now(),
          frames
        } satisfies CdpExceptionEntry);
        return;
      }
      case 'Debugger.paused': {
        const raw = Array.isArray(params.callFrames) ? params.callFrames : [];
        const callFrames = raw
          .filter((f): f is Record<string, unknown> => !!f && typeof f === 'object')
          .map((f) => {
            const fr = frameFrom(f);
            if (!fr.url && fr.scriptId) fr.url = this.scripts.get(fr.scriptId) ?? '';
            return fr;
          });
        const reason = String(params.reason ?? 'other');
        // A pause on an uncaught exception carries the thrown value in `data`: record it as an error too, so
        // the Errors buffer has it even though the program has not died yet.
        if (reason === 'exception' && params.data && typeof params.data === 'object') {
          const d = params.data as Record<string, unknown>;
          const description = typeof d.description === 'string' ? d.description : typeof d.value === 'string' ? d.value : String(d.className ?? 'Uncaught exception');
          this.emit('exception', {
            text: description.split('\n')[0] ?? 'Uncaught exception',
            description,
            timestamp: Date.now(),
            frames: callFrames
          } satisfies CdpExceptionEntry);
        }
        this.emit('paused', { reason, callFrames });
        return;
      }
      case 'Debugger.resumed':
        this.emit('resumed');
        return;
      case 'Debugger.scriptParsed': {
        const scriptId = String(params.scriptId ?? '');
        const url = String(params.url ?? '');
        if (scriptId) this.scripts.set(scriptId, url);
        this.emit('scriptParsed', { scriptId, url, ...(typeof params.sourceMapURL === 'string' ? { sourceMapURL: params.sourceMapURL } : {}) });
        return;
      }
      default:
        return;
    }
  }
}
