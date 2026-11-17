/**
 * Pure summarizers for the Hermes profiler payloads the Device Performance cards poll each tick: a
 * `.cpuprofile` → busy/native/host shares + self time per function, a sampling `.heapprofile` → bytes per
 * allocating function. No I/O, so `verify:ts-debugger-client` can pin them.
 */
import type { CdpCpuProfile, CdpSamplingHeapProfile, CdpSamplingHeapNode } from './hermes-cdp-client';
import type { TsPerfAllocWindow, TsPerfCpuWindow, TsPerfFunction } from './ts-perf-types';

/** Hermes reports idle time as samples on these pseudo-frames. */
const IDLE_URLS = new Set(['[root]', '[suspended]', '[idle]', '[program]']);
/** Longest gap one sample may claim; anything longer is a paused or descheduled engine, not that frame's work. */
const MAX_SAMPLE_DELTA_US = 500_000;
const TOP_FUNCTIONS = 25;

export type LocationResolver = (url: string, line: number, column: number) => string | null;

type Frame = { functionName: string; url: string; lineNumber: number; columnNumber: number };

/** Idle pseudo-frame: a bracketed url, or the bare `(root)` node (empty url) a profile may start with. */
function isIdle(frame: Frame | undefined): boolean {
  if (!frame) return true;
  const url = frame.url ?? '';
  return IDLE_URLS.has(url) || (!url && frame.functionName === '(root)');
}

function describe(frame: Frame, resolve?: LocationResolver): { key: string; name: string; location: string } {
  const name = frame.functionName || '(anonymous)';
  const url = frame.url || '';
  const line = frame.lineNumber + 1; // CDP is 0-based
  const column = frame.columnNumber + 1;
  const key = `${name}|${url}|${line}|${column}`;
  if (url.startsWith('[')) return { key, name, location: url };
  const mapped = url ? resolve?.(url, line, column) : null;
  const file = url.split('/').pop() || url;
  return { key, name, location: mapped ?? (file ? `${file}:${line}` : '') };
}

export function summarizeCpuProfile(p: CdpCpuProfile, resolve?: LocationResolver): TsPerfCpuWindow {
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const samples = p.samples ?? [];
  const rawDeltas = p.timeDeltas ?? [];
  // A delta is the gap to the previous sample. Hermes reports the FIRST one as an offset from `startTime` that can be
  // hours long, and a paused engine can leave one huge gap — either would hand a single frame the whole window. Any
  // delta outside (0, window] is replaced by the median of the plausible ones. The window itself grows across a
  // pause, so a 1 ms sampler is also capped at half a second per sample (a frame cannot run 80 s between samples).
  const windowUs = Math.max(0, p.endTime - p.startTime);
  const maxUs = Math.min(windowUs, MAX_SAMPLE_DELTA_US);
  const ok = (d: number): boolean => Number.isFinite(d) && d > 0 && d <= maxUs;
  const plausible = rawDeltas.filter(ok).sort((a, b) => a - b);
  const median = plausible.length ? plausible[Math.floor(plausible.length / 2)]! : 0;
  const deltas = rawDeltas.map((d) => (ok(d) ? d : median));
  let idleUs = 0;
  let nativeUs = 0;
  let hostUs = 0;
  let jsUs = 0;
  const perNode = new Map<number, { us: number; n: number }>();
  for (let i = 0; i < samples.length; i++) {
    const id = samples[i]!;
    const us = deltas[i] ?? median;
    const node = byId.get(id);
    const url = node?.callFrame.url ?? '';
    if (isIdle(node?.callFrame)) idleUs += us;
    else if (url === '[native]') nativeUs += us;
    else if (url === '[host]') hostUs += us;
    else jsUs += us;
    const acc = perNode.get(id) ?? { us: 0, n: 0 };
    acc.us += us;
    acc.n += 1;
    perNode.set(id, acc);
  }
  const totalUs = idleUs + nativeUs + hostUs + jsUs;
  const pct = (us: number): number => (totalUs > 0 ? Math.round((us / totalUs) * 1000) / 10 : 0);
  // Fold nodes that share a frame (same function called from different parents).
  const byKey = new Map<string, TsPerfFunction>();
  for (const [id, acc] of perNode) {
    const node = byId.get(id);
    if (isIdle(node?.callFrame)) continue;
    const d = describe(node!.callFrame, resolve);
    const f = byKey.get(d.key) ?? { ...d, selfMs: 0, samples: 0 };
    f.selfMs += acc.us / 1000;
    f.samples += acc.n;
    byKey.set(d.key, f);
  }
  const functions = [...byKey.values()]
    .map((f) => ({ ...f, selfMs: Math.round(f.selfMs * 100) / 100 }))
    .sort((a, b) => b.selfMs - a.selfMs)
    .slice(0, TOP_FUNCTIONS);
  return {
    windowMs: Math.max(0, Math.round((p.endTime - p.startTime) / 1000)),
    samples: samples.length,
    busyPct: pct(nativeUs + hostUs + jsUs),
    nativePct: pct(nativeUs),
    hostPct: pct(hostUs),
    functions
  };
}

export function summarizeAllocProfile(p: CdpSamplingHeapProfile, resolve?: LocationResolver): TsPerfAllocWindow {
  const byKey = new Map<string, { key: string; name: string; location: string; bytes: number }>();
  let total = 0;
  const walk = (n: CdpSamplingHeapNode): void => {
    if (n.selfSize > 0) {
      const d = describe(n.callFrame, resolve);
      const f = byKey.get(d.key) ?? { ...d, bytes: 0 };
      f.bytes += n.selfSize;
      total += n.selfSize;
      byKey.set(d.key, f);
    }
    for (const c of n.children ?? []) walk(c);
  };
  walk(p.head);
  return {
    allocatedBytes: total,
    samples: p.samples?.length ?? 0,
    functions: [...byKey.values()].sort((a, b) => b.bytes - a.bytes).slice(0, TOP_FUNCTIONS)
  };
}
