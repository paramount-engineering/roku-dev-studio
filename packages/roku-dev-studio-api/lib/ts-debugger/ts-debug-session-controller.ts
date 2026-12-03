/**
 * Transport-agnostic session controller for the TypeScript (RSG 2.0) debugger — the Hermes inspector a
 * TypeScript app exposes over CDP on port 9999. Shared by the Electron app (local + RCE transports, events
 * fanned to windows) and the RDS Relay server (device-LAN transport, events streamed over SSE), mirroring
 * how `lib/debugger/debug-session-controller.ts` is shared for the BrightScript 8081 debugger.
 *
 * Everything host-specific is injected via {@link TsControllerConfig}: the event sink (`emit`, neutral
 * kinds — see {@link TS_DEBUGGER_EVENTS}), the socket transport (`createConnection`; undefined = direct
 * TCP, a factory = a tunnel), the source-map resolver, the heap-poll cadence, the snapshot directory and
 * a logger. The class itself touches no electron, no settings and no IPC.
 */
import {
  HermesCdpClient,
  fetchHermesTargets,
  type CdpCallFrame,
  type CdpConsoleEntry,
  type CdpExceptionEntry,
  type CdpEvalResult,
  type CdpProperty,
  type HermesCreateConnection
} from './hermes-cdp-client';
import { SourceMapDecoder, type OriginalPosition } from './source-map-decode';
import { summarizeAllocProfile, summarizeCpuProfile, type LocationResolver } from './hermes-perf';
import type { TsPerfSample, TsSessionOwner } from './ts-perf-types';

/** Neutral event kinds the controller emits; each host maps them to its own sink (IPC channels in the app,
 *  SSE frame types on the relay) — the same pattern as the BrightScript controller's `DEBUGGER_EVENTS`. */
export const TS_DEBUGGER_EVENTS = {
  State: 'state',
  Perf: 'perf',
  Console: 'console',
  Exception: 'exception',
  Heap: 'heap',
  Wire: 'wire'
} as const;
export type TsDebuggerEventKind = (typeof TS_DEBUGGER_EVENTS)[keyof typeof TS_DEBUGGER_EVENTS];

/** Host-supplied seams — see the file header. */
export interface TsControllerConfig {
  emit: (kind: TsDebuggerEventKind, payload: unknown) => void;
  /** Transport to the device's 9999 inspector. `undefined` = direct TCP (local or relay LAN); RCE injects a tunnel. */
  createConnection: (ip: string) => Promise<HermesCreateConnection | undefined>;
  /** Decoder for a device's installed package's source map, or null when unknown (a relay has no project map). */
  resolveSourceMap: (ref: { ip: string; serial?: string }) => SourceMapDecoder | null;
  /** Live heap-poll cadence in ms for a device (the desktop reads one setting; a relay keeps a per-device value sent by the desktop). */
  heapPollMs: (ip: string) => number;
  /** Refuse an owner's attach with a message — the desktop's "Enable TypeScript Debugger" switch gates the `debugger`
   *  owner; `perf` (Device Performance's JavaScript charts) has its own switch. Undefined = allowed. */
  attachGate?: (owner: TsSessionOwner) => string | undefined;
  /** Directory for auto-saved heap snapshots. */
  downloadsDir: () => string;
  /** Optional diagnostic logger. */
  log?: (msg: string) => void;
}

export type DecodedCallFrame = CdpCallFrame & { original?: OriginalPosition | null };

export interface TsBreakpoint {
  id: string;
  /** As typed: `src/components/sun.tsx` + line. */
  file: string;
  line: number;
  /** Compiled position the breakpoint was set at (null = the file/line is not in the map). */
  generated: { line: number; column: number } | null;
  /** Hermes' breakpoint id while a session holds it. */
  deviceId?: string;
  error?: string;
  /** JavaScript expression the device evaluates at the location; it pauses only when truthy. */
  condition?: string;
}

/** Which thrown exceptions pause the app (`Debugger.setPauseOnExceptions`): Caught = every throw, Uncaught = unhandled only. */
export interface TsExceptionBreakpoints { caught: boolean; uncaught: boolean }
// Off by default so a fresh attach never enables the Debugger domain (keeps the session Runtime-only, no
// eval-pause wedge). Turning either on — like setting a breakpoint — lazily enables Debugger then.
const DEFAULT_EXCEPTIONS: TsExceptionBreakpoints = { caught: false, uncaught: false };
function exceptionState(e: TsExceptionBreakpoints): 'none' | 'uncaught' | 'all' {
  return e.caught ? 'all' : e.uncaught ? 'uncaught' : 'none';
}

export type TsDebuggerState = 'disconnected' | 'connecting' | 'attached' | 'paused' | 'error';
/** Why a session is `disconnected` / `error` (shown by the UI). */
export type TsDebuggerReason = 'detached' | 'displaced' | 'app-exited' | 'no-target' | 'error';

export interface TsConsoleLine extends CdpConsoleEntry { seq: number }
export interface TsExceptionLine extends Omit<CdpExceptionEntry, 'frames'> { seq: number; frames: DecodedCallFrame[] }

export interface TsDebuggerStatus {
  ip: string;
  state: TsDebuggerState;
  /** Who holds the session (Console/Ports debugger, Device Performance, or both). */
  owners: TsSessionOwner[];
  reason?: TsDebuggerReason;
  error?: string;
  /** Target title from `/json/list` (e.g. "Roku Hermes Bridgeless"). */
  title?: string;
  pausedReason?: string;
  callFrames?: DecodedCallFrame[];
  heap?: { usedSize: number; totalSize: number; at: number };
  /** Poll cadence for `heap` (Settings → RSG 2.0 → TypeScript Heap Poll). */
  heapPollMs?: number;
  consoleCount: number;
  errorCount: number;
  /** Bumped on every `Debugger.paused`: a step has landed when this differs from the value read before it. */
  pauseSeq: number;
  /** Source map in use for decode (null = none known for this device's package). */
  sourceMap?: string | null;
  breakpoints: TsBreakpoint[];
  exceptions: TsExceptionBreakpoints;
  /** Watch expressions (session-wide: every window shows the same list; values are evaluated per window). */
  watches: string[];
}

interface Session {
  ip: string;
  serial?: string;
  decoder: SourceMapDecoder | null;
  breakpoints: TsBreakpoint[];
  exceptions: TsExceptionBreakpoints;
  watches: string[];
  client: HermesCdpClient | null;
  state: TsDebuggerState;
  reason?: TsDebuggerReason;
  error?: string;
  title?: string;
  pausedReason?: string;
  callFrames?: DecodedCallFrame[];
  heap?: { usedSize: number; totalSize: number; at: number };
  console: TsConsoleLine[];
  errors: TsExceptionLine[];
  pauseSeq: number;
  /** Replay filter armed per attach: history lines already in the rings, dropped when Hermes replays them (see armReplayFilter). */
  replay?: { until: number; known: Set<string> };
  seq: number;
  heapTimer: NodeJS.Timeout | null;
  heapPollMs?: number;
  owners: Set<TsSessionOwner>;
  /** Device Performance feed: armed sub-profilers + GC detection state (renderer-driven sampling). */
  perf?: PerfState;
  /** Consecutive failed attaches (log throttle). */
  attachFails?: number;
  /** A heap-poll tick is in flight (see startHeapPolling). */
  tickBusy?: boolean;
}

interface PerfState {
  active: boolean;
  profiling: boolean;
  sampling: boolean;
  lastUsed: number | null;
  forcedGc: boolean;
  /** Sub-profilers that failed to arm: logged once and not retried until the next attach. */
  warned?: Set<PerfKind>;
  /** In-flight arm — the attach path and the first heap-poll tick both ask; the device must see each start once. */
  arming?: Promise<void>;
}
type PerfKind = 'profiling' | 'sampling';
// What the perf lease arms. Both are stopped+restarted every poll tick, so their retention is bounded; the
// heap-bytes meter comes from Runtime.getHeapUsage, which pins nothing. Live-object tracking
// (HeapProfiler.startTrackingHeapObjects) is deliberately NOT used: it records a stack per allocation and is
// never reset for the life of the session, so on the ~1 MB Hermes heap a chatty app climbs to the cap and the
// OS kills it (OOM). The reference rk / VS Code debugger never uses it either.
const ARMED_PERF_KINDS: readonly PerfKind[] = ['profiling', 'sampling'];

/** A used-heap drop of this share between two polls counts as a garbage collection. */
const GC_DROP_RATIO = 0.75;
const CPU_SAMPLE_INTERVAL_US = 1000;
const ALLOC_SAMPLE_INTERVAL_BYTES = 1024;

const CONSOLE_RING = 2000;
/** How long after an attach Hermes's history replay is still expected (it arrives in one burst right after Runtime.enable). */
const REPLAY_WINDOW_MS = 3000;

export type ReplayFilter = { until: number; known: Set<string> };
/** Known-history keys for the rings a re-attach would see replayed (undefined on a first attach — nothing to drop). */
export function armReplayFilter(rings: { console: Array<{ timestamp: number; text: string }>; errors: Array<{ timestamp: number; text: string }> }, now = Date.now()): ReplayFilter | undefined {
  const known = new Set<string>();
  for (const l of rings.console) known.add(`c|${l.timestamp}|${l.text}`);
  for (const l of rings.errors) known.add(`e|${l.timestamp}|${l.text}`);
  return known.size ? { until: now + REPLAY_WINDOW_MS, known } : undefined;
}
/** True when `key` (`c|ts|text` / `e|ts|text`) is a line the rings already hold and the replay window is still open. */
export function isReplayed(filter: ReplayFilter | undefined, key: string, now = Date.now()): boolean {
  return !!filter && now <= filter.until && filter.known.has(key);
}
const ERRORS_RING = 200;

export class TsDebugSessionController {
  private readonly sessions = new Map<string, Session>();
  private readonly connecting = new Map<string, Promise<TsDebuggerStatus>>();

  constructor(private readonly cfg: TsControllerConfig) {}

  private log(msg: string): void {
    this.cfg.log?.(msg);
  }

  private session(ip: string): Session {
    let s = this.sessions.get(ip);
    if (!s) {
      s = { ip, decoder: null, breakpoints: [], exceptions: { ...DEFAULT_EXCEPTIONS }, watches: [], client: null, state: 'disconnected', console: [], errors: [], seq: 0, pauseSeq: 0, heapTimer: null, owners: new Set() };
      this.sessions.set(ip, s);
    }
    return s;
  }

  /** (Re)resolve the device's source map from its persisted RSG record. */
  private refreshDecoder(s: Session): void {
    s.decoder = this.cfg.resolveSourceMap({ ip: s.ip, serial: s.serial });
  }

  /** The device's project record changed (a project link / unlink): re-resolve a live session's map and say so. */
  refreshSourceMap(ip: string): void {
    const s = this.sessions.get(ip);
    if (!s) return;
    this.refreshDecoder(s);
    this.cfg.emit(TS_DEBUGGER_EVENTS.State, this.status(ip));
  }

  /** Every live session's map — Settings → RSG 2.0 → "Link Project Folders" went off and the records lost their links. */
  refreshSourceMaps(): void {
    for (const ip of this.sessions.keys()) this.refreshSourceMap(ip);
  }

  private decodeFrames(s: Session, frames: CdpCallFrame[]): DecodedCallFrame[] {
    if (!s.decoder) return frames;
    const d = s.decoder;
    return frames.map((f) => ({ ...f, original: f.line ? d.decode(f) : null }));
  }

  /** Decode arbitrary compiled positions for this device (Console Monitor crash cards, MCP). */
  decodeForDevice(ip: string, serial: string | undefined, frames: Array<{ url?: string; line: number; column: number }>): Array<OriginalPosition | null> {
    const existing = this.sessions.get(ip);
    const decoder = existing?.decoder ?? this.cfg.resolveSourceMap({ ip, serial });
    return decoder ? decoder.decodeAll(frames) : frames.map(() => null);
  }

  status(ip: string): TsDebuggerStatus {
    const s = this.sessions.get(ip);
    if (!s) return { ip, state: 'disconnected', owners: [], consoleCount: 0, errorCount: 0, pauseSeq: 0, sourceMap: null, breakpoints: [], exceptions: { ...DEFAULT_EXCEPTIONS }, watches: [], heapPollMs: this.cfg.heapPollMs(ip) };
    return {
      ip,
      state: s.state,
      ...(s.reason ? { reason: s.reason } : {}),
      ...(s.error ? { error: s.error } : {}),
      ...(s.title ? { title: s.title } : {}),
      ...(s.pausedReason ? { pausedReason: s.pausedReason } : {}),
      ...(s.callFrames ? { callFrames: s.callFrames } : {}),
      ...(s.heap ? { heap: s.heap } : {}),
      heapPollMs: s.heapPollMs ?? this.cfg.heapPollMs(ip),
      owners: [...s.owners],
      consoleCount: s.console.length,
      errorCount: s.errors.length,
      pauseSeq: s.pauseSeq,
      sourceMap: s.decoder?.mapPath ?? null,
      breakpoints: s.breakpoints,
      exceptions: s.exceptions,
      watches: [...s.watches]
    };
  }

  /** Open (or join) the device's single inspector session (single-flight per device). `owner` is who asked — the
   *  socket stays up until every owner has detached, so Device Performance and the debugger share one connection.
   *  Resolves to the status; `error` state when no app answers. */
  attach(ip: string, serial?: string, owner: TsSessionOwner = 'debugger'): Promise<TsDebuggerStatus> {
    const refusal = this.cfg.attachGate?.(owner);
    if (refusal) return Promise.reject(new Error(refusal));
    const s = this.session(ip);
    if (serial) s.serial = serial;
    s.owners.add(owner);
    this.refreshDecoder(s);
    if (s.client?.connected) return Promise.resolve(this.status(ip));
    let p = this.connecting.get(ip);
    if (!p) {
      p = this.doAttach(s).finally(() => this.connecting.delete(ip));
      this.connecting.set(ip, p);
    }
    // A failed attach must not leave this caller as a phantom owner that later keeps the socket + heap poll alive.
    return p.then((st) => {
      if (st.state !== 'error') return st;
      s.owners.delete(owner);
      return this.status(ip);
    });
  }

  private async doAttach(s: Session): Promise<TsDebuggerStatus> {
    const ip = s.ip;
    s.state = 'connecting';
    s.reason = undefined;
    s.error = undefined;
    this.announce(s);
    const client = new HermesCdpClient();
    this.armReplayFilter(s);
    client.on('console', (e) => this.pushConsole(s, e));
    client.on('exception', (e) => this.pushException(s, e));
    client.on('paused', ({ reason, callFrames }) => {
      s.state = 'paused';
      s.pauseSeq++;
      s.pausedReason = reason;
      s.callFrames = this.decodeFrames(s, callFrames);
      this.announce(s);
    });
    client.on('resumed', () => {
      if (s.client !== client) return;
      s.state = 'attached';
      s.pausedReason = undefined;
      s.callFrames = undefined;
      this.announce(s);
    });
    client.on('closed', ({ code }) => {
      if (s.client !== client) return; // a newer attach owns the session
      void this.onClosed(s, code);
    });
    // Protocol trace for the Ports window's 9999 tab (opt-in there). Connect-time frames arrive before `s.client` is set.
    client.on('wire', (f) => {
      if (s.client === client || s.client === null) this.cfg.emit(TS_DEBUGGER_EVENTS.Wire, { ip: s.ip, ...f });
    });
    try {
      // RCE: through the ports bridge (ip is the serial); physical: plain TCP.
      const target = await client.connect(ip, { createConnection: await this.cfg.createConnection(ip) });
      s.client = client;
      s.title = target.title;
      s.state = 'attached';
      s.pausedReason = undefined;
      s.callFrames = undefined;
      this.log(`[ts-debugger] attached to ${ip}:9999 (${target.title})${s.decoder ? ` map=${s.decoder.mapPath}` : ''}`);
      s.attachFails = 0;
      this.announce(s);
      this.startHeapPolling(s);
      // The Caught / Uncaught choice outlives the socket like the breakpoints do.
      await client.setPauseOnExceptions(exceptionState(s.exceptions)).catch(() => undefined);
      // Breakpoints survive across runs of the app within this RDS session: re-arm them on every attach.
      for (const bp of s.breakpoints) await this.armBreakpoint(s, client, bp);
      if (s.breakpoints.length) this.announce(s);
      // Device Performance kept its lease through an app restart: resume its profilers on the new socket.
      if (s.perf?.active) await this.armPerf(s);
    } catch (e) {
      client.close();
      const msg = e instanceof Error ? e.message : String(e);
      s.client = null;
      s.state = 'error';
      s.reason = /no typescript app/i.test(msg) ? 'no-target' : 'error';
      s.error = msg;
      s.attachFails = (s.attachFails ?? 0) + 1;
      if (s.attachFails <= 3 || s.attachFails % 20 === 0) this.log(`[ts-debugger] attach to ${ip} failed: ${msg}${s.attachFails > 3 ? ` (attempt ${s.attachFails})` : ''}`);
      this.announce(s);
    }
    return this.status(ip);
  }

  /** The socket went away under us: either the app left the foreground (port closed) or another
   *  CDP client took the single-client port. One probe tells them apart. */
  private async onClosed(s: Session, code: number): Promise<void> {
    this.stopHeapPolling(s);
    s.client = null;
    if (s.perf) s.perf.profiling = s.perf.sampling = false;
    for (const bp of s.breakpoints) bp.deviceId = undefined;
    s.callFrames = undefined;
    s.pausedReason = undefined;
    const targets = await fetchHermesTargets(s.ip, 1200, undefined, await this.cfg.createConnection(s.ip).catch(() => undefined));
    if (s.client || this.connecting.has(s.ip)) return; // a re-attach started during the probe owns the state now
    const stillListening = !!targets?.length;
    s.state = 'disconnected';
    s.reason = stillListening ? 'displaced' : 'app-exited';
    this.log(`[ts-debugger] ${s.ip} socket closed (${code}) → ${s.reason}`);
    this.announce(s);
  }

  async detach(ip: string, owner: TsSessionOwner = 'debugger'): Promise<void> {
    const s = this.sessions.get(ip);
    if (!s) return;
    s.owners.delete(owner);
    if (owner === 'perf') {
      await this.disarmPerf(s);
      s.perf = undefined;
    }
    if (s.owners.size > 0 && s.client?.connected) {
      // Another owner still needs the socket — the Console's Detach leaves Device Performance's feed alone and
      // vice versa; the sidebar keeps showing Attached because the session really is.
      this.announce(s);
      return;
    }
    await this.disarmPerf(s);
    s.perf = undefined;
    this.stopHeapPolling(s);
    const client = s.client;
    s.client = null; // so the close event below is ignored as "a newer owner"
    s.state = 'disconnected';
    s.reason = 'detached';
    s.error = undefined;
    s.callFrames = undefined;
    s.pausedReason = undefined;
    for (const bp of s.breakpoints) bp.deviceId = undefined;
    client?.close();
    this.announce(s);
  }

  async detachAll(): Promise<void> {
    for (const s of this.sessions.values()) s.owners.clear();
    for (const ip of [...this.sessions.keys()]) await this.detach(ip);
  }

  /** Release one owner everywhere (the desktop's "Enable TypeScript Debugger" switch turning off): a session another
   *  owner still holds stays up, so the JavaScript charts keep their feed. */
  async detachOwner(owner: TsSessionOwner): Promise<void> {
    for (const s of [...this.sessions.values()]) if (s.owners.has(owner)) await this.detach(s.ip, owner);
  }

  // ── Device Performance feed (JS Heap / JS CPU / JS Allocations cards) ───────────────────────────────────────

  /** Take the `perf` lease: joins the existing session or opens one, then arms the profilers. */
  async perfStart(ip: string, serial?: string): Promise<TsDebuggerStatus> {
    const s = this.session(ip);
    s.perf ??= { active: false, profiling: false, sampling: false, lastUsed: null, forcedGc: false };
    s.perf.active = true;
    const st = await this.attach(ip, serial, 'perf');
    // Re-read: a perfStop that landed while attaching has cleared `s.perf`.
    if (s.client?.connected && s.perf?.active && !s.perf.profiling) await this.armPerf(s);
    return st;
  }

  /** Release the `perf` lease (stops the profilers; closes the socket only when nobody else holds it). */
  perfStop(ip: string): Promise<void> {
    return this.detach(ip, 'perf');
  }

  /** Device Performance feed, taken on the heap-poll tick (Settings → RSG 2.0 → TypeScript Heap Poll) while
   *  the `perf` lease is held: heap usage, GC detection, and the CPU / allocation profiles recorded
   *  since the previous tick (each is stopped, summarized and restarted). Pushed as `TsDebuggerPerf`. */
  private async samplePerf(s: Session, client: HermesCdpClient, heap: TsPerfSample['heap']): Promise<void> {
    const perf = s.perf;
    if (!perf?.active) return;
    const at = Date.now();
    // Arm whatever is down and not known-unavailable, then report heap only: a profiler started this tick has
    // nothing to say yet, and stopping it right after a duplicate start is what crashed Hermes (double
    // HeapProfiler.startSampling → stopSampling → inspector closes 1006 and the app exits).
    if (ARMED_PERF_KINDS.some((k) => !perf[k] && !perf.warned?.has(k))) {
      await this.armPerf(s);
      if (heap) perf.lastUsed = heap.used;
      this.cfg.emit(TS_DEBUGGER_EVENTS.Perf, { ip: s.ip, at, heap, gc: false, cpu: null, alloc: null } satisfies TsPerfSample);
      return;
    }
    const gc = perf.forcedGc || (heap != null && perf.lastUsed != null && heap.used < perf.lastUsed * GC_DROP_RATIO);
    perf.forcedGc = false;
    if (heap) perf.lastUsed = heap.used;
    const resolve = this.locationResolver(s);
    let cpu: TsPerfSample['cpu'] = null;
    if (perf.profiling) {
      try {
        const prof = await client.profileStop();
        if (prof) cpu = summarizeCpuProfile(prof, resolve);
        await client.profileStart(CPU_SAMPLE_INTERVAL_US);
      } catch (e) {
        perf.profiling = false;
        this.log(`[ts-debugger] ${s.ip} cpu profiler stopped: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    let alloc: TsPerfSample['alloc'] = null;
    if (perf.sampling) {
      try {
        const prof = await client.allocSampleStop();
        if (prof) alloc = summarizeAllocProfile(prof, resolve);
        await client.allocSampleStart(ALLOC_SAMPLE_INTERVAL_BYTES);
      } catch (e) {
        perf.sampling = false;
        this.log(`[ts-debugger] ${s.ip} allocation sampling stopped: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    this.cfg.emit(TS_DEBUGGER_EVENTS.Perf, { ip: s.ip, at, heap, gc, cpu, alloc } satisfies TsPerfSample);
  }

  /** The JS Heap card's GC button. The next `perfSample` marks the collection explicitly. */
  async collectGarbage(ip: string): Promise<{ used: number; total: number }> {
    const { s, client } = this.live(ip);
    await client.collectGarbage();
    if (s.perf) s.perf.forcedGc = true;
    const h = await client.heapUsage();
    return { used: h.usedSize, total: h.totalSize };
  }

  /** Start whichever sub-profilers the engine accepts; each is independent so an unsupported one degrades alone.
   *  Single-flight per session: concurrent callers share one pass. */
  private armPerf(s: Session): Promise<void> {
    const perf = s.perf;
    if (!perf) return Promise.resolve();
    return (perf.arming ??= this.armPerfNow(s).finally(() => { perf.arming = undefined; }));
  }

  private async armPerfNow(s: Session): Promise<void> {
    const client = s.client;
    const perf = s.perf;
    if (!client?.connected || !perf) return;
    let changed = false;
    const tryArm = async (what: PerfKind, fn: () => Promise<unknown>): Promise<void> => {
      try {
        await fn();
        perf[what] = true;
        changed = true;
        perf.warned?.delete(what);
      } catch (e) {
        perf[what] = false;
        const warned = (perf.warned ??= new Set());
        if (warned.has(what)) return;
        warned.add(what);
        this.log(`[ts-debugger] ${s.ip} ${what} unavailable: ${e instanceof Error ? e.message : String(e)}`);
      }
    };
    if (!perf.profiling) await tryArm('profiling', () => client.profileStart(CPU_SAMPLE_INTERVAL_US));
    if (!perf.sampling) await tryArm('sampling', () => client.allocSampleStart(ALLOC_SAMPLE_INTERVAL_BYTES));
    if (changed) this.log(`[ts-debugger] ${s.ip} perf armed (profiling=${perf.profiling} sampling=${perf.sampling})`);
  }

  private async disarmPerf(s: Session): Promise<void> {
    const client = s.client;
    const perf = s.perf;
    if (!perf) return;
    perf.active = false;
    if (client?.connected) {
      if (perf.profiling) await client.profileStop().catch(() => undefined);
      if (perf.sampling) await client.allocSampleStop().catch(() => undefined);
    }
    perf.profiling = perf.sampling = false;
  }

  /** `file.tsx:line` for a compiled position when this device's source map is known. */
  private locationResolver(s: Session): LocationResolver | undefined {
    const d = s.decoder;
    if (!d) return undefined;
    return (url, line, column) => {
      const o = d.decode({ url, line, column });
      if (!o?.source) return null;
      const file = o.source.split('/').pop() || o.source;
      return o.line != null ? `${file}:${o.line}` : file;
    };
  }

  private live(ip: string): { s: Session; client: HermesCdpClient } {
    const s = this.sessions.get(ip);
    if (!s || !s.client?.connected) throw new Error('Attach first.');
    return { s, client: s.client };
  }

  /** Global-scope evaluate, or — while paused and `frameIndex` names a frame — inside that call frame. */
  evaluate(ip: string, expression: string, frameIndex?: number): Promise<CdpEvalResult> {
    const { s, client } = this.live(ip);
    if (typeof frameIndex === 'number' && s.state === 'paused') {
      const frame = s.callFrames?.[frameIndex];
      if (frame?.callFrameId) return client.evaluateOnCallFrame(frame.callFrameId, expression);
    }
    return client.evaluate(expression);
  }

  /** Members of a paused frame's scope or of any object handle it returned (`Runtime.getProperties`). */
  variables(ip: string, objectId: string): Promise<CdpProperty[]> {
    return this.live(ip).client.getProperties(objectId);
  }

  async setExceptionBreakpoints(ip: string, next: TsExceptionBreakpoints): Promise<TsExceptionBreakpoints> {
    const s = this.session(ip);
    s.exceptions = { caught: !!next.caught, uncaught: !!next.uncaught };
    if (s.client?.connected) await s.client.setPauseOnExceptions(exceptionState(s.exceptions));
    this.announce(s);
    return s.exceptions;
  }

  /** Replace the watch list (trimmed, de-duplicated); windows evaluate the expressions themselves on each stop. */
  setWatches(ip: string, watches: string[]): string[] {
    const s = this.session(ip);
    s.watches = watches.map((w) => w.trim()).filter((w, i, a) => w && a.indexOf(w) === i);
    this.announce(s);
    return [...s.watches];
  }
  async pause(ip: string): Promise<void> { await this.live(ip).client.pause(); }
  async resume(ip: string): Promise<void> { await this.live(ip).client.resume(); }
  async stepOver(ip: string): Promise<void> { await this.live(ip).client.stepOver(); }
  async stepIn(ip: string): Promise<void> { await this.live(ip).client.stepInto(); }
  async stepOut(ip: string): Promise<void> { await this.live(ip).client.stepOut(); }

  /** Console lines after `afterCursor` (the `seq` of the last line seen), oldest first. */
  console(ip: string, afterCursor = 0): { lines: TsConsoleLine[]; cursor: number } {
    const s = this.sessions.get(ip);
    const lines = (s?.console ?? []).filter((l) => l.seq > afterCursor);
    return { lines, cursor: s?.seq ?? 0 };
  }

  errors(ip: string): TsExceptionLine[] {
    return [...(this.sessions.get(ip)?.errors ?? [])];
  }

  /**
   * Hermes replays its buffered console / exception history to every new inspector client (right after Runtime.enable).
   * On a re-attach — Detach → Attach, a displaced session taken back, the perf lease re-dialing — that history would land
   * in the rings a second time (41 re-attaches once left one mount line 91 times). Lines the rings already hold that
   * arrive again inside the replay window are dropped; a first attach has nothing known, so its replay is kept.
   */
  private armReplayFilter(s: Session): void {
    s.replay = armReplayFilter(s);
  }

  private isReplay(s: Session, key: string): boolean {
    if (s.replay && Date.now() > s.replay.until) s.replay = undefined; // the burst is over: later repeats are real
    return isReplayed(s.replay, key);
  }

  private pushConsole(s: Session, e: CdpConsoleEntry): void {
    if (this.isReplay(s, `c|${e.timestamp}|${e.text}`)) return;
    const line: TsConsoleLine = { ...e, seq: ++s.seq };
    s.console.push(line);
    if (s.console.length > CONSOLE_RING) s.console.splice(0, s.console.length - CONSOLE_RING);
    this.cfg.emit(TS_DEBUGGER_EVENTS.Console, { ip: s.ip, ...line });
  }

  private pushException(s: Session, e: CdpExceptionEntry): void {
    if (this.isReplay(s, `e|${e.timestamp}|${e.text}`)) return;
    const line: TsExceptionLine = { ...e, frames: this.decodeFrames(s, e.frames), seq: ++s.seq };
    s.errors.push(line);
    if (s.errors.length > ERRORS_RING) s.errors.splice(0, s.errors.length - ERRORS_RING);
    this.cfg.emit(TS_DEBUGGER_EVENTS.Exception, { ip: s.ip, ...line });
  }

  /** Breakpoint by developer file + line; set on the device now when attached, else armed at the next attach.
   *  `generated` = a compiled position the host already resolved (a relay's controller has no source map). */
  async setBreakpoint(ip: string, file: string, line: number, condition?: string, generated?: { line: number; column: number } | null): Promise<TsBreakpoint> {
    const s = this.session(ip);
    if (!s.decoder) this.refreshDecoder(s);
    const key = `${file.replace(/\\/g, '/')}:${line}`;
    let bp = s.breakpoints.find((b) => `${b.file}:${b.line}` === key);
    if (!bp) {
      bp = { id: key, file: file.replace(/\\/g, '/'), line, generated: null };
      s.breakpoints.push(bp);
    }
    const cond = condition?.trim();
    if (cond) bp.condition = cond;
    else delete bp.condition;
    const g = generated ?? s.decoder?.generated(bp.file, bp.line) ?? null;
    bp.generated = g ? { line: g.line, column: g.column } : null;
    bp.error = g ? undefined : s.decoder ? 'Not in the source map (no code on that line?)' : 'No source map for this device — install the package from its project folder.';
    if (s.client?.connected) await this.armBreakpoint(s, s.client, bp);
    this.announce(s);
    return bp;
  }

  async removeBreakpoint(ip: string, id: string): Promise<void> {
    const s = this.sessions.get(ip);
    if (!s) return;
    const bp = s.breakpoints.find((b) => b.id === id);
    s.breakpoints = s.breakpoints.filter((b) => b.id !== id);
    if (bp?.deviceId && s.client?.connected) {
      await s.client.send('Debugger.removeBreakpoint', { breakpointId: bp.deviceId }).catch(() => undefined);
    }
    this.announce(s);
  }

  private async armBreakpoint(s: Session, client: HermesCdpClient, bp: TsBreakpoint): Promise<void> {
    if (!bp.generated) return;
    await client.ensureDebuggerEnabled(); // setting a breakpoint is the opt-in that turns the Debugger domain on
    if (bp.deviceId) {
      await client.send('Debugger.removeBreakpoint', { breakpointId: bp.deviceId }).catch(() => undefined);
      bp.deviceId = undefined;
    }
    try {
      const r = (await client.send('Debugger.setBreakpointByUrl', {
        lineNumber: bp.generated.line - 1,
        // The script `Debugger.scriptParsed` reported (`index.hbc` for bytecode builds); the JS literal until it has.
        url: client.compiledScriptUrl() ?? '/source/compiled/index.js',
        columnNumber: bp.generated.column - 1,
        ...(bp.condition ? { condition: bp.condition } : {})
      })) as { breakpointId?: string };
      bp.deviceId = r.breakpointId;
      bp.error = undefined;
    } catch (e) {
      bp.error = e instanceof Error ? e.message : String(e);
      this.log(`[ts-debugger] breakpoint ${bp.id} failed: ${bp.error}`);
    }
  }

  /** The raw Hermes heap snapshot JSON (Chrome `.heapsnapshot` format) — the Device Performance export menu saves it
   *  through the regular save dialog like every other chart export. */
  async heapSnapshotJson(ip: string): Promise<{ json: string; bytes: number }> {
    const s = this.sessions.get(ip);
    if (!s?.client?.connected) throw new Error('The TypeScript debugger is not attached.');
    const data = await s.client.takeHeapSnapshot();
    if (!data) throw new Error('The inspector returned no snapshot data.');
    return { json: data, bytes: data.length };
  }

  /** Save a Hermes heap snapshot of the attached app (`.heapsnapshot`, opens in Chrome DevTools → Memory) — to
   *  `file` when the caller already picked one (the sidebars' save dialog), else to Downloads (MCP). */
  async heapSnapshot(ip: string, file?: string): Promise<{ path: string; bytes: number }> {
    const s = this.sessions.get(ip);
    if (!s?.client?.connected) throw new Error('The TypeScript debugger is not attached.');
    const data = await s.client.takeHeapSnapshot();
    if (!data) throw new Error('The inspector returned no snapshot data.');
    const fs = require('fs') as typeof import('fs');
    const target = file || this.defaultHeapSnapshotPath(ip);
    fs.writeFileSync(target, data, 'utf8');
    this.log(`[ts-debugger] heap snapshot ${ip} → ${target} (${data.length} bytes)`);
    return { path: target, bytes: data.length };
  }

  /** `~/Downloads/rds-heap-<ip>-<stamp>.heapsnapshot` — the auto-save target and the save dialog's suggestion. */
  defaultHeapSnapshotPath(ip: string): string {
    const path = require('path') as typeof import('path');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    return path.join(this.cfg.downloadsDir(), `rds-heap-${ip.replace(/\./g, '-')}-${stamp}.heapsnapshot`);
  }

  /** Settings → RSG 2.0 changed: re-arm live heap polls at the new cadence and re-announce every
   *  known session so the sidebars' "Polled every N s" follows without a re-attach. */
  refreshHeapPolling(): void {
    for (const s of this.sessions.values()) {
      if (s.heapTimer && s.client?.connected) this.startHeapPolling(s);
      else s.heapPollMs = undefined; // next attach reads the setting; status() reports the live value meanwhile
      this.announce(s);
    }
  }

  private startHeapPolling(s: Session): void {
    this.stopHeapPolling(s);
    const tick = async (): Promise<void> => {
      const client = s.client;
      if (!client?.connected) return;
      // Single-flight: a slow stopSampling must not let the next interval tick interleave a second start/stop
      // cycle on the same profilers — Hermes exits the app on a duplicate HeapProfiler.startSampling.
      if (s.tickBusy) return;
      s.tickBusy = true;
      try {
        await tickBody(client);
      } finally {
        s.tickBusy = false;
      }
    };
    const tickBody = async (client: HermesCdpClient): Promise<void> => {
      let heap: TsPerfSample['heap'] = null;
      try {
        const h = await client.heapUsage(true);
        s.heap = { ...h, at: Date.now() };
        heap = { used: h.usedSize, total: h.totalSize };
        this.cfg.emit(TS_DEBUGGER_EVENTS.Heap, { ip: s.ip, ...s.heap });
      } catch {
        /* a paused engine may not answer; try again next tick */
      }
      if (s.perf?.active && s.client === client) {
        await this.samplePerf(s, client, heap).catch((e: unknown) =>
          this.log(`[ts-debugger] ${s.ip} perf sample failed: ${e instanceof Error ? e.stack ?? e.message : String(e)}`)
        );
      }
    };
    void tick();
    s.heapPollMs = this.cfg.heapPollMs(s.ip); // read per attach, so a Settings change applies to the next session
    s.heapTimer = setInterval(() => void tick(), s.heapPollMs);
  }

  private stopHeapPolling(s: Session): void {
    if (s.heapTimer) clearInterval(s.heapTimer);
    s.heapTimer = null;
  }

  private announce(s: Session): void {
    this.cfg.emit(TS_DEBUGGER_EVENTS.State, this.status(s.ip));
  }
}
