/**
 * Device Performance — the Hermes (RSG 2.0) cards: JS Heap, JS CPU, JS Allocations.
 *
 * Data arrives as `TsDebuggerPerf` pushes from main at the TypeScript Heap Poll cadence (Settings → RSG 2.0),
 * NOT at the Device Performance poll: main's heap-poll tick also stops/restarts the Hermes profilers and
 * summarizes each window (ipc/ts-debugger-handlers.ts `samplePerf`). The cards therefore keep their own rings and
 * sample-time ring, sized from the chart history and that cadence, and redraw on every push.
 *
 * Session: one inspector socket per device, shared with the Console / Ports TypeScript debugger. This module holds
 * the `perf` lease while any of its cards is on the layout, the layout is visible and an RSG 2.0 app is in front;
 * the socket closes only when the last owner (debugger or perf) lets go.
 */
import { S } from '@shared/strings/index.js';
import type { TsPerfAllocFunction, TsPerfFunction, TsPerfSample } from '@shared/ts-perf-types.js';
import { debugEventTargetsDevice } from '@shared/ipc/debug-telnet-connection-id.js';
import { drawTimeseriesChart, type TsEvent, type TsSeries } from './remote-metrics-charts.js';
import { lastNonNull, makeRing, maxFiniteAcross, pushRing, resizeRingPreserve } from './metrics-rings.js';
import { OBJ_BAR_COLORS, fmtMemCell, niceAxisMax, setLegendValue } from './objects-bars.js';
import { RSG_PERF_CHART_IDS, isRsgPerfChartId } from './perf-chart-ids.js';
import { RSG_APP_CHANGED_EVENT, getPanelRsgApp, isPanelTsAppRunning } from '../../modules/utils/device-rsg-app.js';
import { isRsgJsChartsEnabled, onRsgJsChartsChanged } from '../../modules/utils/rsg-switches.js';
import { showToast } from '../../modules/utils/ui.js';
import { formatClockTime } from '../../modules/utils/clock-format.js';

export type TsChartId = 'jsheap' | 'jscpu' | 'jsalloc';
const TS_IDS: readonly TsChartId[] = RSG_PERF_CHART_IDS.filter(isRsgPerfChartId);

/** `displaced` = another client took port 9999 while the cards held the lease; the lease stays off until an explicit Attach
 *  or the app leaves and returns (see syncLease). */
export type TsSessionState = 'off' | 'connecting' | 'attached' | 'unreachable' | 'displaced';

/** Ranked function over the visible history window. */
export type TsFunctionRow = { name: string; location: string; value: number; samples: number; sharePct: number };

/** Deep copy of the cards' data for export / MCP / Action Scripts. Own time base (`sampleAt`). */
export type TsRingsSnapshot = {
  sampleAt: Array<number | null>;
  heapUsed: Array<number | null>;
  heapTotal: Array<number | null>;
  retained: Array<number | null>;
  /** 1 on a sample where a garbage collection was detected, 0 otherwise, null when the heap was not read. */
  gc: Array<number | null>;
  cpuBusy: Array<number | null>;
  cpuNative: Array<number | null>;
  cpuHost: Array<number | null>;
  allocBytes: Array<number | null>;
  /** Top functions by self time (ms) over the history window. */
  cpuFunctions: TsFunctionRow[];
  /** Top allocating functions (bytes) over the history window. */
  allocFunctions: TsFunctionRow[];
  session: TsSessionState;
  heapPollMs: number;
};

export interface TsChartsHost {
  wrap: HTMLElement;
  panel: HTMLElement;
  ip: string;
  serial?: string;
  /** Whether RDS has a route to this device's Hermes inspector (port 9999): true for local and RCE
   *  (its ports bridge tunnels 9999); a relay device only when its server advertises the TS debugger
   *  capability. Mirrors the `tsDebuggerSupported` api-adapter flag the Console TS tab gates on. */
  tsSupported: boolean;
  /** Relay device: route the perf lease to the relay's /ts-debugger/* instead of the local 9999 path. */
  serverUrl?: string | null;
}
export interface TsChartsFrame {
  nowMs: number;
  historyMs: number;
  maxSampleGapMs: number;
  foreground: boolean | null;
  pausedText: string;
  /** App beacon markers the other time charts show (same look here). */
  events?: TsEvent[];
}

type TsDebuggerStatusLike = { ip: string; state: string; reason?: string; heapPollMs?: number; error?: string };
type RokuTsPerfApi = {
  tsDebuggerPerfStart?: (ip: string, serial?: string) => Promise<{ ok?: boolean; success?: boolean; data?: TsDebuggerStatusLike; error?: string } | TsDebuggerStatusLike>;
  tsDebuggerPerfStop?: (ip: string) => Promise<unknown>;
  tsDebuggerCollectGarbage?: (ip: string) => Promise<{ ok?: boolean; success?: boolean; data?: { used: number; total: number }; error?: string } | { used: number; total: number }>;
  // Remote (RDS Relay) variants — the perf session runs on the relay.
  remoteTsDebuggerPerfStart?: (serverUrl: string, ip: string, serial?: string) => Promise<{ ok?: boolean; success?: boolean; data?: TsDebuggerStatusLike; error?: string } | TsDebuggerStatusLike>;
  remoteTsDebuggerPerfStop?: (serverUrl: string, ip: string) => Promise<unknown>;
  remoteTsDebuggerCollectGarbage?: (serverUrl: string, ip: string) => Promise<{ ok?: boolean; success?: boolean; data?: { used: number; total: number }; error?: string } | { used: number; total: number }>;
  onTsDebuggerPerf?: (cb: (sample: unknown) => void) => () => void;
  onTsDebuggerState?: (cb: (status: unknown) => void) => () => void;
};

const COL_USED = 'var(--accent-purple-soft)';
const COL_RETAINED = 'var(--accent-green)';
const COL_GARBAGE = 'color-mix(in srgb, var(--accent-amber) 22%, transparent)';
const COL_TOTAL = '#60a5fa';
const COL_GC = 'var(--accent-amber)';
const COL_BUSY = 'var(--accent-red-soft)';
const COL_NATIVE = '#60a5fa';
const COL_HOST = '#4ade80';
const COL_ALLOC = 'color-mix(in srgb, #4ade80 45%, transparent)';
const TOP_ROWS = 10;
/** Consecutive failed lease attempts before the empty state calls the inspector unreachable. */
const UNREACHABLE_AFTER = 3;
/** ponytail: the per-sample function tables (one ranked array per slot) keep only the newest 10 min whatever the
 *  chart history is — a 2 h history would otherwise pin ~7k arrays. Widen if rankings over longer windows matter. */
const FN_WINDOW_MS = 600_000;

/** Unwrap the preload's `{ ok, data }` / `{ success, data }` envelopes (and plain values). */
function unwrap<T>(r: unknown): T | null {
  if (!r || typeof r !== 'object') return null;
  const o = r as { ok?: boolean; success?: boolean; data?: T; error?: string };
  if ('data' in o) return o.ok === false || o.success === false ? null : (o.data ?? null);
  return r as T;
}

const fmtBytesAxis = (v: number): string => (v >= 1024 * 1024 ? `${(v / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(v / 1024)} KB`);
const fmtMs = (ms: number): string => (ms >= 100 ? `${Math.round(ms)} ms` : ms >= 10 ? `${ms.toFixed(1)} ms` : `${ms.toFixed(2)} ms`);
const fmtPct = (p: number): string => `${p.toFixed(1)}%`;
const fmtAgo = (ms: number): string => (ms < 60_000 ? `${Math.max(0, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`);
const fmtWindow = (ms: number): string => (ms < 90_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`);

export function createPerfTsCharts(host: TsChartsHost) {
  const { wrap, panel, ip } = host;
  const roku = (window as unknown as { roku?: RokuTsPerfApi }).roku ?? {};
  // A relay device's perf session runs on the relay — route through its serverUrl; else the local path.
  const sv = host.serverUrl || null;
  const card = (id: TsChartId): HTMLElement | null => wrap.querySelector<HTMLElement>(`[data-perf-chart="${id}"]`);

  let heapPollMs = 2000;
  let historyMs = 300_000;
  let n = slotsFor(historyMs, heapPollMs);
  let ringAt = makeRing<number>(n);
  let ringUsed = makeRing<number>(n);
  let ringTotal = makeRing<number>(n);
  let ringRetained = makeRing<number>(n);
  let ringGc = makeRing<number>(n);
  let ringBusy = makeRing<number>(n);
  let ringNative = makeRing<number>(n);
  let ringHost = makeRing<number>(n);
  let ringAllocBytes = makeRing<number>(n);
  let fnN = slotsFor(Math.min(historyMs, FN_WINDOW_MS), heapPollMs);
  let ringCpuFns: Array<TsPerfFunction[] | null> = makeRing<TsPerfFunction[]>(fnN);
  let ringAllocFns: Array<TsPerfAllocFunction[] | null> = makeRing<TsPerfAllocFunction[]>(fnN);
  /** The function rings are shorter than the sample rings; both are newest-last, so map a sample index from the right. */
  const fnAt = <T>(ring: Array<T | null>, i: number): T | null => ring[i - (n - ring.length)] ?? null;
  /** Retained = the heap size right after the last collection, carried forward until the next one. */
  let retainedFloor: number | null = null;

  let enabled = new Set<TsChartId>(TS_IDS);
  let layoutShown = false;
  let leased = false;
  let leasing = false;
  let session: TsSessionState = 'off';
  let fails = 0;
  let lastFrame: TsChartsFrame | null = null;
  let destroyed = false;
  let raf = 0;

  function slotsFor(history: number, poll: number): number {
    return Math.max(60, Math.ceil(history / Math.max(250, poll)) + 5);
  }
  function resizeRings(): void {
    const next = slotsFor(historyMs, heapPollMs);
    const nextFn = slotsFor(Math.min(historyMs, FN_WINDOW_MS), heapPollMs);
    if (next === n && nextFn === fnN) return;
    n = next;
    fnN = nextFn;
    ringAt = resizeRingPreserve(ringAt, n);
    ringUsed = resizeRingPreserve(ringUsed, n);
    ringTotal = resizeRingPreserve(ringTotal, n);
    ringRetained = resizeRingPreserve(ringRetained, n);
    ringGc = resizeRingPreserve(ringGc, n);
    ringBusy = resizeRingPreserve(ringBusy, n);
    ringNative = resizeRingPreserve(ringNative, n);
    ringHost = resizeRingPreserve(ringHost, n);
    ringAllocBytes = resizeRingPreserve(ringAllocBytes, n);
    ringCpuFns = resizeRingPreserve(ringCpuFns, fnN);
    ringAllocFns = resizeRingPreserve(ringAllocFns, fnN);
    ringGen++;
  }

  /** The device is known to run an RSG 2.0 app — the persisted per-device record (stamped from the last install /
   *  manifest scan) or the live inspector probe. Either one is enough to try port 9999. */
  const rsgLive = (): boolean => !!getPanelRsgApp(panel) || isPanelTsAppRunning(panel);
  // Settings → RSG 2.0 → "Show JavaScript Charts in Device Performance" off: no cards, and no lease (no profilers).
  const available = (): boolean => host.tsSupported && !!ip && rsgLive() && isRsgJsChartsEnabled();
  /** Lease only while a TypeScript app is actually in front. The record alone (an RSG 2.0 package in the dev slot that
   *  is not running) would re-dial 9999 on every host tick and flicker the debugger sidebar between "Connecting…" and
   *  "No TypeScript app is running". */
  const want = (): boolean => available() && layoutShown && enabled.size > 0 && isPanelTsAppRunning(panel);
  const stopLease = (): Promise<unknown> | undefined => (sv ? roku.remoteTsDebuggerPerfStop?.(sv, ip) : roku.tsDebuggerPerfStop?.(ip));
  /** Pushed samples / state carry the relay route too; a local and a relay tab for the same IP must not cross. */
  const device = { ip, isRemote: !!sv, serverUrl: sv };

  /** Take or release the `perf` lease to match what the cards need; retried every host tick while it fails. */
  async function syncLease(): Promise<void> {
    if (destroyed || leasing) return;
    const w = want();
    // Another client holds port 9999 (an IDE's js-debug, `rk cdp`, a second Dev Studio): re-leasing on every tick would
    // displace it again within seconds and it would take the port back — an endless two-client ping-pong. Stay off until
    // an explicit Attach lands (onState → attached) or the app leaves and returns (want() flips, the lease is released).
    if (w && session === 'displaced') return;
    if (w && (!leased || session !== 'attached')) {
      leasing = true;
      try {
        if (session === 'off') session = 'connecting';
        const r = sv ? await roku.remoteTsDebuggerPerfStart?.(sv, ip, host.serial) : await roku.tsDebuggerPerfStart?.(ip, host.serial);
        if (destroyed) {
          // Torn down while the start was in flight — main now holds a lease nobody will release but us.
          void stopLease();
          return;
        }
        leased = true;
        const st = unwrap<TsDebuggerStatusLike>(r);
        if (st?.state === 'attached' || st?.state === 'paused') {
          session = 'attached';
          fails = 0;
          if (typeof st.heapPollMs === 'number' && st.heapPollMs > 0) heapPollMs = st.heapPollMs;
        } else {
          fails++;
          session = fails >= UNREACHABLE_AFTER ? 'unreachable' : 'connecting';
        }
      } catch {
        fails++;
        session = fails >= UNREACHABLE_AFTER ? 'unreachable' : 'connecting';
      } finally {
        leasing = false;
      }
      renderNow();
    } else if (!w && leased) {
      leased = false;
      leasing = true;
      try {
        await stopLease();
      } catch {
        /* nothing to release */
      } finally {
        leasing = false;
      }
      session = 'off';
      fails = 0;
      renderNow();
    }
  }

  function onSample(raw: unknown): void {
    const s = raw as TsPerfSample;
    if (!s || !debugEventTargetsDevice(s, device)) return;
    if (!leased) return; // a sample for a session someone else holds — the cards are off
    session = 'attached';
    fails = 0;
    pushRing(ringAt, s.at);
    const used = s.heap?.used ?? null;
    pushRing(ringUsed, used);
    pushRing(ringTotal, s.heap?.total ?? null);
    // Retained is only known once a collection has shown where Used settles; until then the band and the
    // legend value stay empty rather than claiming zero garbage.
    if (s.gc && used != null) retainedFloor = used;
    pushRing(ringRetained, used != null && retainedFloor != null ? Math.min(retainedFloor, used) : null);
    pushRing(ringGc, used != null ? (s.gc ? 1 : 0) : null);
    pushRing(ringBusy, s.cpu ? s.cpu.busyPct : null);
    pushRing(ringNative, s.cpu ? s.cpu.nativePct : null);
    pushRing(ringHost, s.cpu ? s.cpu.hostPct : null);
    pushRing(ringAllocBytes, s.alloc ? s.alloc.allocatedBytes : null);
    pushRing(ringCpuFns, s.cpu?.functions ?? null);
    pushRing(ringAllocFns, s.alloc?.functions ?? null);
    ringGen++;
    renderNow();
  }

  function onState(raw: unknown): void {
    const st = raw as TsDebuggerStatusLike;
    if (!st || !debugEventTargetsDevice(st, device)) return;
    if (typeof st.heapPollMs === 'number' && st.heapPollMs > 0 && st.heapPollMs !== heapPollMs) {
      heapPollMs = st.heapPollMs;
      resizeRings();
      stampPollMs();
    }
    if (!leased) return;
    if (st.state === 'attached' || st.state === 'paused') {
      session = 'attached';
      fails = 0;
    } else if (st.state === 'connecting') session = 'connecting';
    else if (st.reason === 'displaced') session = 'displaced'; // taken over: no re-lease, see syncLease
    else if (session === 'attached') session = 'connecting'; // dropped: the next host tick re-leases
    renderNow();
  }

  const unsubPerf = roku.onTsDebuggerPerf?.(onSample) ?? (() => {});
  const unsubState = roku.onTsDebuggerState?.(onState) ?? (() => {});
  const onRsgChange = (): void => {
    void syncLease();
    renderNow();
  };
  panel.addEventListener(RSG_APP_CHANGED_EVENT, onRsgChange);
  const unsubJsCharts = onRsgJsChartsChanged(onRsgChange);

  // ── aggregation over the visible window ──
  function windowStart(frame: TsChartsFrame): number {
    return frame.nowMs - frame.historyMs;
  }
  /** Memoized per (window, ring contents): one render asks for the window a dozen times. Keyed on the frame's time
   *  values and a ring generation — never on the frame object's identity, which the host may reuse across ticks. */
  let winCache: { nowMs: number; historyMs: number; gen: number; idx: number[] } | null = null;
  let ringGen = 0;
  function inWindow(frame: TsChartsFrame): number[] {
    if (winCache && winCache.nowMs === frame.nowMs && winCache.historyMs === frame.historyMs && winCache.gen === ringGen) return winCache.idx;
    const idx: number[] = [];
    const start = windowStart(frame);
    for (let i = 0; i < n; i++) {
      const t = ringAt[i];
      if (t != null && t >= start && t <= frame.nowMs) idx.push(i);
    }
    winCache = { nowMs: frame.nowMs, historyMs: frame.historyMs, gen: ringGen, idx };
    return idx;
  }
  function topCpuFunctions(frame: TsChartsFrame, limit: number): TsFunctionRow[] {
    const acc = new Map<string, TsFunctionRow>();
    let total = 0;
    for (const i of inWindow(frame)) {
      for (const f of fnAt(ringCpuFns, i) ?? []) {
        const row = acc.get(f.key) ?? { name: f.name, location: f.location, value: 0, samples: 0, sharePct: 0 };
        row.value += f.selfMs;
        row.samples += f.samples;
        total += f.selfMs;
        acc.set(f.key, row);
      }
    }
    return [...acc.values()]
      .sort((a, b) => b.value - a.value)
      .slice(0, limit)
      .map((r) => ({ ...r, sharePct: total > 0 ? (r.value / total) * 100 : 0 }));
  }
  function topAllocFunctions(frame: TsChartsFrame, limit: number): TsFunctionRow[] {
    const acc = new Map<string, TsFunctionRow>();
    let total = 0;
    for (const i of inWindow(frame)) {
      for (const f of fnAt(ringAllocFns, i) ?? []) {
        const row = acc.get(f.key) ?? { name: f.name, location: f.location, value: 0, samples: 0, sharePct: 0 };
        row.value += f.bytes;
        total += f.bytes;
        acc.set(f.key, row);
      }
    }
    return [...acc.values()]
      .sort((a, b) => b.value - a.value)
      .slice(0, limit)
      .map((r) => ({ ...r, sharePct: total > 0 ? (r.value / total) * 100 : 0 }));
  }
  function gcEvents(frame: TsChartsFrame): TsEvent[] {
    const out: TsEvent[] = [];
    for (const i of inWindow(frame)) {
      if (ringGc[i] === 1 && ringAt[i] != null) {
        const after = ringUsed[i];
        out.push({ atMs: ringAt[i]!, color: COL_GC, label: S.app.legendGc, detail: after != null ? `${formatClockTime(ringAt[i]!)} · ${fmtMemCell(after)}` : formatClockTime(ringAt[i]!) });
      }
    }
    return out;
  }

  // ── rendering ──
  function setStateBadge(el: HTMLElement, tone: 'live' | 'connecting' | 'offline' | null, label: string, tip: string): void {
    const b = el.querySelector<HTMLElement>('[data-perf-state-badge]');
    if (!b) return;
    if (!tone) { b.hidden = true; return; }
    b.hidden = false;
    b.dataset.tone = tone;
    if (b.textContent !== label) b.textContent = label;
    if (tip) b.dataset.tip = tip;
    else b.removeAttribute('data-tip');
  }
  /** Header status chip: the connection state always (connecting / offline with the refused count in its
   *  tooltip), and once attached the window summary as the tooltip — shown in every view. */
  function applyStateBadge(el: HTMLElement, liveTip: string): void {
    if (session === 'off') return setStateBadge(el, null, '', '');
    if (session === 'connecting') return setStateBadge(el, 'connecting', S.app.perfStateConnecting, S.devApp.perfInspectorConnecting);
    if (session === 'unreachable') return setStateBadge(el, 'offline', S.app.perfStateOffline, S.devApp.perfInspectorRefused(fails));
    if (session === 'displaced') return setStateBadge(el, 'offline', S.portTerminal.tsStatusDisplaced, S.portTerminal.tsDisplacedHint);
    setStateBadge(el, 'live', S.app.perfStateLive, liveTip || S.devApp.perfStateLiveTip);
  }
  function showEmpty(el: HTMLElement, show: boolean, text?: string): void {
    const e = el.querySelector<HTMLElement>('[data-perf-empty]');
    if (e) {
      e.hidden = !show;
      if (show && text && e.textContent !== text) e.textContent = text;
    }
  }
  const hasAny = (ring: Array<number | null>, frame: TsChartsFrame): boolean => inWindow(frame).some((i) => ring[i] != null);
  function emptyText(frame: TsChartsFrame): string {
    if (frame.foreground === false) return frame.pausedText;
    return S.devApp.perfWaiting;
  }
  const legend = (el: HTMLElement, id: TsChartId): HTMLElement | null => el.querySelector<HTMLElement>(`[data-legend="${id}"]`);
  const modeOf = (attr: string): string => wrap.querySelector(`[${attr}].is-active`)?.getAttribute(attr) ?? '';

  function renderHeap(el: HTMLElement, frame: TsChartsFrame): void {
    const has = hasAny(ringUsed, frame);
    showEmpty(el, !has, emptyText(frame));
    const body = el.querySelector<HTMLElement>('[data-perf-body]');
    if (body) body.hidden = !has;
    applyStateBadge(el, '');
    const attached = session === 'attached';
    el.querySelectorAll<HTMLButtonElement>('[data-jsheap-gc]').forEach((b) => { b.disabled = !attached; });
    const lg = legend(el, 'jsheap');
    const lastUsed = lastNonNull(ringUsed);
    const lastRet = lastNonNull(ringRetained);
    const lastTotal = lastNonNull(ringTotal);
    if (lg) {
      setLegendValue(lg, 'used', lastUsed != null ? fmtMemCell(lastUsed) : '—');
      // Retained trend: against the first retained value inside the window.
      let retText = lastRet != null ? fmtMemCell(lastRet) : '—';
      if (lastRet != null) {
        const first = inWindow(frame).map((i) => ringRetained[i]).find((v) => v != null);
        if (first != null && Math.abs(lastRet - first) >= 1024) retText += ` ${lastRet > first ? '↗' : '↘'} ${lastRet > first ? '+' : '−'}${fmtMemCell(Math.abs(lastRet - first))}`;
      }
      setLegendValue(lg, 'retained', retText);
      setLegendValue(lg, 'garbage', lastUsed != null && lastRet != null ? fmtMemCell(Math.max(0, lastUsed - lastRet)) : '—');
      setLegendValue(lg, 'total', lastTotal != null ? fmtMemCell(lastTotal) : '—');
      const gcs = gcEvents(frame);
      const lastGc = gcs.length ? gcs[gcs.length - 1]!.atMs : null;
      setLegendValue(lg, 'gc', gcs.length ? S.devApp.jsHeapGcLegend(gcs.length, fmtAgo(frame.nowMs - (lastGc ?? frame.nowMs))) : '—');
    }
    if (!has) return;
    const svg = el.querySelector<SVGSVGElement>('svg[data-chart="jsheap"]');
    if (!svg) return;
    const peak = Math.max(maxFiniteAcross(ringUsed), lastTotal ?? 0, 64 * 1024);
    const series: TsSeries[] = [
      { id: 'retained', color: COL_RETAINED, values: ringRetained },
      { id: 'used', color: COL_USED, values: ringUsed },
      ...(lastTotal != null ? [{ id: 'total', color: COL_TOTAL, values: [], yConstant: lastTotal } as TsSeries] : [])
    ];
    drawTimeseriesChart(svg, {
      series,
      yMin: 0,
      yMax: niceAxisMax(peak),
      yFormat: fmtBytesAxis,
      sampleAt: ringAt,
      historyMs: frame.historyMs,
      nowMs: frame.nowMs,
      maxSampleGapMs: Math.max(frame.maxSampleGapMs, heapPollMs * 3),
      bands: [{ upperId: 'used', lowerId: 'retained', color: COL_GARBAGE }],
      events: [...gcEvents(frame), ...(frame.events ?? [])],
      hover: { seriesLabels: { used: S.app.legendUsed, retained: S.app.legendRetained, total: S.app.legendTotal } }
    });
  }

  function renderRows(rowsEl: HTMLElement, rows: TsFunctionRow[], empty: string, fmtValue: (v: number) => string, tip: (r: TsFunctionRow) => string): void {
    const sig = rows.map((r) => `${r.name}|${r.location}|${r.value.toFixed(2)}|${r.sharePct.toFixed(1)}`).join('\n');
    if (rowsEl.dataset.sig === sig) return;
    rowsEl.dataset.sig = sig;
    if (!rows.length) {
      const d = document.createElement('div');
      d.className = 'remote-objects-rm-empty';
      d.textContent = empty;
      rowsEl.replaceChildren(d);
      return;
    }
    const max = rows[0]?.value ?? 0;
    const frag = document.createDocumentFragment();
    rows.forEach((r, i) => {
      const color = OBJ_BAR_COLORS[i % OBJ_BAR_COLORS.length]!;
      const row = document.createElement('div');
      row.className = 'remote-objects-rm-row';
      row.setAttribute('data-tip', tip(r));
      const idx = document.createElement('span');
      idx.className = 'remote-objects-rm-idx';
      idx.textContent = String(i + 1);
      const lab = document.createElement('div');
      lab.className = 'remote-objects-rm-label';
      const name = document.createElement('span');
      name.className = 'remote-objects-rm-name';
      name.style.color = color;
      name.textContent = r.name;
      const loc = document.createElement('span');
      loc.className = 'remote-objects-rm-loc';
      loc.textContent = r.location;
      name.appendChild(loc);
      const val = document.createElement('span');
      val.className = 'remote-objects-rm-val';
      val.style.color = color;
      val.textContent = fmtValue(r.value);
      const share = document.createElement('span');
      share.className = 'remote-objects-rm-share';
      share.textContent = `· ${Math.round(r.sharePct)}%`;
      val.appendChild(share);
      lab.append(name, val);
      const track = document.createElement('div');
      track.className = 'remote-objects-rm-track';
      const fill = document.createElement('div');
      fill.className = 'remote-objects-rm-fill';
      fill.style.background = color;
      fill.style.width = `${max > 0 ? Math.round((r.value / max) * 100) : 0}%`;
      track.appendChild(fill);
      row.append(idx, lab, track);
      frag.appendChild(row);
    });
    rowsEl.replaceChildren(frag);
  }

  function renderCpu(el: HTMLElement, frame: TsChartsFrame): void {
    const mode = modeOf('data-jscpu-mode') || 'activity';
    const has = hasAny(ringBusy, frame);
    showEmpty(el, !has, emptyText(frame));
    el.querySelectorAll<HTMLElement>('[data-jscpu-view]').forEach((v) => { v.hidden = !has || v.dataset.jscpuView !== mode; });
    const top = el.querySelector<HTMLElement>('[data-jscpu-top]');
    if (top) top.hidden = mode !== 'functions';
    const lg = legend(el, 'jscpu');
    const b = lastNonNull(ringBusy);
    const nv = lastNonNull(ringNative);
    const h = lastNonNull(ringHost);
    if (lg) {
      setLegendValue(lg, 'busy', b != null ? fmtPct(b) : '—');
      setLegendValue(lg, 'native', nv != null ? fmtPct(nv) : '—');
      setLegendValue(lg, 'host', h != null ? fmtPct(h) : '—');
    }
    // Window summary for the header badge's tooltip — computed in both views.
    const seen = new Set<string>();
    for (const i of inWindow(frame)) for (const f of fnAt(ringCpuFns, i) ?? []) seen.add(f.key);
    const busyAvg = avgInWindow(ringBusy, frame);
    applyStateBadge(el, has ? [busyAvg != null ? S.devApp.jsCpuBusyOf(fmtPct(busyAvg), fmtWindow(frame.historyMs)) : '', S.devApp.jsCpuFunctionsStatus(seen.size, fmtWindow(frame.historyMs))].filter(Boolean).join(' · ') : '');
    if (!has) return;
    if (mode === 'functions') {
      const rows = topCpuFunctions(frame, TOP_ROWS);
      const rowsEl = el.querySelector<HTMLElement>('[data-jscpu-rows]');
      if (rowsEl) renderRows(rowsEl, rows, S.devApp.jsCpuFunctionsEmpty(fmtWindow(frame.historyMs)), fmtMs, (r) => [r.name, r.location, S.devApp.jsFnTipSelf(fmtMs(r.value)), S.devApp.jsFnTipShare(fmtPct(r.sharePct)), S.devApp.jsFnTipSamples(r.samples)].filter(Boolean).join(' · '));
      return;
    }
    const svg = el.querySelector<SVGSVGElement>('svg[data-chart="jscpu"]');
    if (!svg) return;
    const peak = maxFiniteAcross(ringBusy, ringNative, ringHost);
    drawTimeseriesChart(svg, {
      series: [
        { id: 'host', color: COL_HOST, values: ringHost },
        { id: 'native', color: COL_NATIVE, values: ringNative },
        { id: 'busy', color: COL_BUSY, values: ringBusy }
      ],
      yMin: 0,
      yMax: Math.max(10, niceAxisMax(peak)),
      yFormat: (v) => `${Math.round(v)}%`,
      sampleAt: ringAt,
      historyMs: frame.historyMs,
      nowMs: frame.nowMs,
      maxSampleGapMs: Math.max(frame.maxSampleGapMs, heapPollMs * 3),
      events: frame.events,
      hover: { seriesLabels: { busy: S.app.legendJsBusy, native: S.app.legendNative, host: S.app.legendHost } }
    });
  }

  function avgInWindow(ring: Array<number | null>, frame: TsChartsFrame): number | null {
    let sum = 0;
    let c = 0;
    for (const i of inWindow(frame)) {
      const v = ring[i];
      if (v != null) {
        sum += v;
        c++;
      }
    }
    return c ? sum / c : null;
  }

  function renderAlloc(el: HTMLElement, frame: TsChartsFrame): void {
    const mode = modeOf('data-jsalloc-mode') || 'timeline';
    const has = hasAny(ringAllocBytes, frame);
    showEmpty(el, !has, emptyText(frame));
    el.querySelectorAll<HTMLElement>('[data-jsalloc-view]').forEach((v) => { v.hidden = !has || v.dataset.jsallocView !== mode; });
    const top = el.querySelector<HTMLElement>('[data-jsalloc-top]');
    if (top) top.hidden = mode !== 'functions';
    const lg = legend(el, 'jsalloc');
    const ab = lastNonNull(ringAllocBytes);
    if (lg) setLegendValue(lg, 'allocated', ab != null ? fmtMemCell(ab) : '—');
    let allocTotal = 0;
    for (const i of inWindow(frame)) allocTotal += ringAllocBytes[i] ?? 0;
    applyStateBadge(el, has ? S.devApp.jsAllocFunctionsStatus(fmtMemCell(allocTotal), fmtWindow(frame.historyMs)) : '');
    if (!has) return;
    if (mode === 'functions') {
      const rows = topAllocFunctions(frame, TOP_ROWS);
      const rowsEl = el.querySelector<HTMLElement>('[data-jsalloc-rows]');
      if (rowsEl) renderRows(rowsEl, rows, S.devApp.jsAllocFunctionsEmpty(fmtWindow(frame.historyMs)), fmtMemCell, (r) => [r.name, r.location, S.devApp.jsAllocTipBytes(fmtMemCell(r.value)), S.devApp.jsAllocTipShare(fmtPct(r.sharePct))].filter(Boolean).join(' · '));
      return;
    }
    const svg = el.querySelector<SVGSVGElement>('svg[data-chart="jsalloc"]');
    if (!svg) return;
    // Allocated bytes per poll are the only timeline series: the columns own the y axis.
    const yMax = Math.max(1024, niceAxisMax(maxFiniteAcross(ringAllocBytes)));
    drawTimeseriesChart(svg, {
      series: [],
      yMin: 0,
      yMax,
      yFormat: fmtBytesAxis,
      sampleAt: ringAt,
      historyMs: frame.historyMs,
      nowMs: frame.nowMs,
      maxSampleGapMs: Math.max(frame.maxSampleGapMs, heapPollMs * 3),
      columns: { values: ringAllocBytes, color: COL_ALLOC, yMax },
      events: frame.events,
      hover: {
        seriesLabels: {},
        sampleLines: (i) => {
          const a = ringAllocBytes[i];
          return a != null ? [{ text: S.devApp.jsAllocColumnTip(fmtMemCell(a)), color: '#4ade80' }] : [];
        }
      }
    });
  }

  /** The Chart Info footer reads the cadence from the card and watches the attribute for Settings changes —
   *  so only write it when it changes, or every render would fire that observer. */
  function stampPollMs(): void {
    const v = String(heapPollMs);
    for (const id of TS_IDS) {
      const c = card(id);
      if (c && c.dataset.pollMs !== v) c.dataset.pollMs = v;
    }
  }

  function render(frame: TsChartsFrame): void {
    if (destroyed) return;
    lastFrame = frame;
    if (frame.historyMs !== historyMs) {
      historyMs = frame.historyMs;
      resizeRings();
    }
    const heap = card('jsheap');
    const cpu = card('jscpu');
    const alloc = card('jsalloc');
    stampPollMs();
    if (heap && !heap.hidden && enabled.has('jsheap')) renderHeap(heap, frame);
    if (cpu && !cpu.hidden && enabled.has('jscpu')) renderCpu(cpu, frame);
    if (alloc && !alloc.hidden && enabled.has('jsalloc')) renderAlloc(alloc, frame);
  }
  /** Redraw from the last host frame (a pushed sample or a state change, between host renders), coalesced to one
   *  paint per animation frame. */
  function renderNow(): void {
    if (raf || !lastFrame) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (lastFrame) render({ ...lastFrame, nowMs: Date.now() });
    });
  }

  // Mode switches + header buttons (delegated; the cards live in `wrap` for the panel's lifetime).
  const onClick = (e: MouseEvent): void => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const modeBtn = t.closest<HTMLButtonElement>('[data-jscpu-mode], [data-jsalloc-mode]');
    if (modeBtn && wrap.contains(modeBtn)) {
      const attr = modeBtn.hasAttribute('data-jscpu-mode') ? 'data-jscpu-mode' : 'data-jsalloc-mode';
      wrap.querySelectorAll<HTMLElement>(`[${attr}]`).forEach((b) => {
        const on = b === modeBtn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      renderNow();
      return;
    }
    const gcBtn = t.closest<HTMLButtonElement>('[data-jsheap-gc]');
    if (gcBtn && wrap.contains(gcBtn) && !gcBtn.disabled) {
      gcBtn.disabled = true;
      void (sv ? roku.remoteTsDebuggerCollectGarbage?.(sv, ip) : roku.tsDebuggerCollectGarbage?.(ip))
        ?.then((r) => {
          const h = unwrap<{ used: number; total: number }>(r);
          if (h) showToast(S.devApp.jsGcToast(fmtMemCell(h.used)), 'success', undefined, panel);
        })
        .catch((err: unknown) => showToast(err instanceof Error ? err.message : String(err), 'error', undefined, panel))
        .finally(() => { gcBtn.disabled = session !== 'attached'; });
      return;
    }
  };
  wrap.addEventListener('click', onClick);

  return {
    /** Host poll tick: keep the lease in step with what the cards need (data itself is pushed). */
    sync(): Promise<void> {
      return syncLease();
    },
    render,
    available,
    setEnabled(ids: ReadonlySet<string>): void {
      enabled = new Set(TS_IDS.filter((id) => ids.has(id)));
      void syncLease();
    },
    setLayoutShown(shown: boolean): void {
      layoutShown = shown;
      void syncLease();
    },
    snapshot(frameNow = Date.now()): TsRingsSnapshot {
      const c = (r: Array<number | null>) => [...r];
      const frame: TsChartsFrame = lastFrame ?? { nowMs: frameNow, historyMs, maxSampleGapMs: heapPollMs * 3, foreground: null, pausedText: '' };
      return {
        sampleAt: c(ringAt),
        heapUsed: c(ringUsed),
        heapTotal: c(ringTotal),
        retained: c(ringRetained),
        gc: c(ringGc),
        cpuBusy: c(ringBusy),
        cpuNative: c(ringNative),
        cpuHost: c(ringHost),
        allocBytes: c(ringAllocBytes),
        cpuFunctions: topCpuFunctions({ ...frame, nowMs: frameNow }, 25),
        allocFunctions: topAllocFunctions({ ...frame, nowMs: frameNow }, 25),
        session,
        heapPollMs
      };
    },
    destroy(): void {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      unsubPerf();
      unsubState();
      panel.removeEventListener(RSG_APP_CHANGED_EVENT, onRsgChange);
      unsubJsCharts();
      wrap.removeEventListener('click', onClick);
      // A start still in flight releases itself when it lands (see syncLease).
      if (leased) {
        leased = false;
        void stopLease();
      }
    }
  };
}
