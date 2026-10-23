/**
 * The Roku Resource Monitor charts beyond CPU / Memory / Objects, as extra cards in the Device
 * Performance grid: Frame Rate, SceneGraph Nodes, Registry Usage, SceneGraph Rendezvous and App
 * Beacons. Owns its own rings (aligned with the host's `ringSampleAt`: exactly one push per
 * tick), its polling, the two track/untrack lifecycles, and its card rendering. Endpoint notes:
 * .discussion-docs/rrm-undocumented-ecp-data-paths.md.
 */
import { drawTimeseriesChart, type ObjectCountRow, type TsEvent, type TsSeries } from './remote-metrics-charts.js';
import {
  OBJ_BAR_COLORS,
  buildTrendSeries,
  handleTypeViewClick,
  nextSort,
  OBJ_TABLE_SORT_KEYS,
  readSort,
  renderObjectsTable,
  setTableHtml,
  sortTh,
  syncTypeViewChrome,
  type TypeViewSpec,
  formatAxisTick,
  niceAxisMax,
  objectsRmSignatures,
  renderObjectsResourceMonitor,
  renderTrendLegend,
  type ObjectsMode
} from './objects-bars.js';
import { rendererWarn } from '../../modules/utils/logger.js';
import { escapeHtml } from '../../modules/utils/dom.js';
import { DEVICE_METRICS_CHART_HISTORY_MS } from '../../modules/utils/constants.js';
import { S } from '@shared/strings/index.js';

export type ExtraChartId = 'fps' | 'sgnodes' | 'registry' | 'rendezvous' | 'beacons';
export const EXTRA_CHART_IDS: readonly ExtraChartId[] = ['fps', 'sgnodes', 'registry', 'rendezvous', 'beacons'];

type EcpResult = { success?: boolean; data?: string; error?: string };
export interface ExtraChartsApi {
  query(endpoint: string): Promise<EcpResult>;
  post?(endpoint: string): Promise<EcpResult>;
}
export interface ExtraChartsHost {
  api: ExtraChartsApi;
  wrap: HTMLElement;
  ringSlotCount(): number;
  ringSampleAt(): Array<number | null>;
}
export interface ExtraChartsFrame {
  nowMs: number;
  historyMs: number;
  maxSampleGapMs: number;
  /** Host's Dev App foreground state: `false` = backgrounded (polling paused), `null` = not known yet. */
  foreground: boolean | null;
  /** Empty-state text while `foreground` is false (names the monitored app). */
  pausedText: string;
}
/** Deep copy of the extra cards' data for export / MCP / Action Scripts (aligned with `ringSampleAt`). */
export type ExtraRingsSnapshot = {
  fps: Array<number | null>;
  regUsed: Array<number | null>;
  regMax: Array<number | null>;
  rdvCount: Array<number | null>;
  rdvMs: Array<number | null>;
  sgTotal: Array<number | null>;
  sgBytes: Array<number | null>;
  /** Latest SceneGraph Top-10 by type (no per-poll history — the export/MCP carry totals over time). */
  sgRows: ObjectCountRow[];
  beacons: Array<{ key: string; label: string; initiate: number | null; complete: number | null }>;
  /** Rendezvous call sites within the chart history, hottest (most blocked time) first. */
  rdvSites: Array<{ file: string; line: number | null; count: number; blockedMs: number; lastAt: number }>;
  tracking: { rendezvous: boolean; beacons: boolean };
};
export function isExtraChartId(v: unknown): v is ExtraChartId {
  return typeof v === 'string' && (EXTRA_CHART_IDS as readonly string[]).includes(v);
}

const COL_FPS = '#2dd4bf';
const COL_REG_USED = '#fb923c';
const COL_RDV_COUNT = '#a78bfa';
const COL_RDV_MS = '#f87171';
/** Beacon pairs the firmware reports (`<name>-initiate` / `<name>-complete`), in display order. */
const BEACON_KEYS = [
  'app-launch', 'app-compile', 'app-load', 'app-splash', 'app-resume', 'app-suspend', 'app-exit',
  'epg-launch', 'vod-start', 'live-channel-change'
] as const;
type BeaconKey = (typeof BEACON_KEYS)[number];

function makeRing(len: number): Array<number | null> {
  return Array.from({ length: len }, () => null);
}
function resizeRing<T>(old: Array<T | null>, n: number): Array<T | null> {
  const next: Array<T | null> = Array.from({ length: n }, () => null);
  const take = Math.min(old.length, n);
  for (let i = 0; i < take; i++) next[n - take + i] = old[old.length - take + i];
  return next;
}
function push(ring: Array<number | null>, v: number | null): void {
  ring.shift();
  ring.push(v);
}
function lastNonNull(ring: Array<number | null>): number | null {
  for (let i = ring.length - 1; i >= 0; i--) if (ring[i] != null) return ring[i];
  return null;
}
function peak(...rings: Array<Array<number | null>>): number {
  let m = 0;
  for (const r of rings) for (const v of r) if (v != null && v > m) m = v;
  return m;
}
function num(xml: string, tag: string): number | null {
  const m = xml.match(new RegExp(`<${tag}>\\s*([-\\d.]+)\\s*</${tag}>`, 'i'));
  if (!m) return null;
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : null;
}
function fmtKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}
function fmtClock(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/** `<node><type>…</type><count>…</count><num-bytes-static>…</num-bytes-static></node>` census. */
export function parseSgNodeCounts(xml: string): { rows: ObjectCountRow[]; allRows: ObjectCountRow[]; total: number; bytes: number | null } | null {
  if (!xml.includes('<node>')) return null;
  const rows: ObjectCountRow[] = [];
  for (const m of xml.matchAll(/<node>([\s\S]*?)<\/node>/gi)) {
    const t = m[1].match(/<type>([^<]*)<\/type>/i)?.[1]?.trim();
    const c = num(m[1], 'count');
    if (!t || c == null) continue;
    rows.push({ label: t.slice(0, 80), count: c, bytes: num(m[1], 'num-bytes-static') });
  }
  if (rows.length === 0) return null;
  rows.sort((a, b) => b.count - a.count);
  const total = num(xml, 'nodes-count') ?? rows.reduce((s, r) => s + r.count, 0);
  return { rows: rows.slice(0, 10), allRows: rows, total, bytes: num(xml, 'nodes-num-bytes-static') };
}

/** Compact axis tick for plain counts / milliseconds: 4.6M, 46k, 461. */
function compactTick(v: number): string {
  if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M`;
  if (v >= 1e4) return `${Math.round(v / 1e3)}k`;
  return Math.round(v).toLocaleString();
}

/** Rendezvous events since the previous poll: count, dropped, and summed blocked time. Times are
 *  taken as milliseconds (the units are undocumented; Resource Monitor shows them as ms). An item
 *  claiming to have blocked for over ten minutes is a bogus start time, not a wait — it keeps its
 *  count but adds nothing to the blocked total. */
export type RendezvousItem = { file: string; line: number | null; blockedMs: number };
export function parseRendezvous(xml: string): { tracking: boolean; count: number; dropped: number; blockedMs: number; items: RendezvousItem[] } {
  const tracking = /<tracking-enabled>\s*true\s*<\/tracking-enabled>/i.test(xml);
  let blocked = 0;
  const items: RendezvousItem[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const s = num(m[1], 'start-tm');
    const e = num(m[1], 'end-tm');
    const ms = s != null && e != null && e >= s && e - s <= 600_000 ? e - s : 0;
    blocked += ms;
    // `<file>pkg:/source/main.brs</file><line-number>50</line-number>` — the BrightScript call site.
    const file = m[1].match(/<file>([^<]*)<\/file>/i)?.[1]?.trim() ?? '';
    items.push({ file, line: num(m[1], 'line-number'), blockedMs: ms });
  }
  return { tracking, count: num(xml, 'count') ?? items.length, dropped: num(xml, 'drop-count') ?? 0, blockedMs: blocked, items };
}

export type BeaconSample = { initiate: number | null; complete: number | null };
export function parseBeacons(xml: string): { tracking: boolean; deviceNowMs: number | null; beacons: Map<BeaconKey, BeaconSample> } {
  const tracking = /<tracking-enabled>\s*true\s*<\/tracking-enabled>/i.test(xml);
  // The top-level <timestamp> is the device clock at the read; the beacon entries nest their own.
  const deviceNowMs = num(xml.replace(/<([a-z-]+-(?:initiate|complete))>[\s\S]*?<\/\1>/gi, ''), 'timestamp');
  const beacons = new Map<BeaconKey, BeaconSample>();
  for (const key of BEACON_KEYS) {
    const i = xml.match(new RegExp(`<${key}-initiate>[\\s\\S]*?<timestamp>\\s*(\\d+)\\s*</timestamp>`, 'i'));
    const c = xml.match(new RegExp(`<${key}-complete>[\\s\\S]*?<timestamp>\\s*(\\d+)\\s*</timestamp>`, 'i'));
    if (i || c) beacons.set(key, { initiate: i ? Number(i[1]) : null, complete: c ? Number(c[1]) : null });
  }
  return { tracking, deviceNowMs, beacons };
}

function beaconColor(key: BeaconKey): string {
  return OBJ_BAR_COLORS[BEACON_KEYS.indexOf(key) % OBJ_BAR_COLORS.length];
}

function beaconLabel(key: BeaconKey): string {
  const L = S.devApp.beaconLabels;
  switch (key) {
    case 'app-launch': return L.appLaunch;
    case 'app-compile': return L.appCompile;
    case 'app-load': return L.appLoad;
    case 'app-splash': return L.appSplash;
    case 'app-resume': return L.appResume;
    case 'app-suspend': return L.appSuspend;
    case 'app-exit': return L.appExit;
    case 'epg-launch': return L.epgLaunch;
    case 'vod-start': return L.vodStart;
    default: return L.liveChannelChange;
  }
}

export function createPerfExtraCharts(host: ExtraChartsHost) {
  const { api, wrap } = host;
  let n = host.ringSlotCount();
  let ringFps = makeRing(n);
  let ringRegUsed = makeRing(n);
  let ringRegMax = makeRing(n);
  /** Registry usage changes only when the app writes to it, and the query returns the whole registry
   *  (~18 KB) — poll it every 15 s, hold the last value in between, refetch on an app change or failure. */
  const REGISTRY_POLL_MS = 15_000;
  let lastRegistryAt = 0;
  let heldRegUsed: number | null = null;
  let heldRegMax: number | null = null;
  let ringRdvCount = makeRing(n);
  let ringRdvMs = makeRing(n);
  let ringSgTotal = makeRing(n);
  let ringSgBytes = makeRing(n);
  /** SceneGraph Top 10 per poll (null = failed/skipped poll) — history for the trend-line view. */
  let ringSgRows: Array<ObjectCountRow[] | null> = Array.from({ length: n }, () => null);
  let lastSg: { rows: ObjectCountRow[]; allRows: ObjectCountRow[]; total: number; bytes: number | null } | null = null;
  /** Every beacon occurrence seen since tracking started, oldest first; `seenAt` is the host clock
   *  at the poll that delivered it, and rows age out once older than the chart history window. Never
   *  cleared on a foreground-app change: exits, restarts and resumes all pass through other ids. */
  type BeaconEvent = { key: BeaconKey; initiate: number | null; complete: number | null; seenAt: number };
  let beaconEvents: BeaconEvent[] = [];
  let beaconsTracking = false;
  /** Per-device setting (default on): beacons drawn as markers on every time chart, which keeps
   *  beacon tracking on even without the App Beacons card. */
  let beaconMarkers = true;
  /** Host clock minus device clock, from the beacon query's own timestamp — the markers sit on an
   *  axis of host sample times, the beacons carry device times. */
  let beaconClockSkewMs = 0;
  let rdvTracking = false;
  let rdvDropped = 0;
  /** Every rendezvous seen since tracking started (`seenAt` = host clock at the poll), aged out past
   *  the chart history like the beacons; the card's table aggregates them per call site. */
  type RdvEvent = { file: string; line: number | null; blockedMs: number; seenAt: number };
  let rdvEvents: RdvEvent[] = [];
  /** `true` once the endpoint has answered with data at least once; `false` while every answer so far
   *  failed. A failure after a success is a gap (the device message shows in the footer), not a
   *  reason to drop the chart or stop polling. */
  const supported: Partial<Record<ExtraChartId, boolean>> = {};
  /** Consecutive failed polls per card; the first few are transient (cold start, app exiting). */
  let fails: Partial<Record<ExtraChartId, number>> = {};
  const noteResult = (id: ExtraChartId, ok: boolean): void => {
    if (ok) supported[id] = true;
    else if (supported[id] !== true) supported[id] = false;
    fails[id] = ok ? 0 : (fails[id] ?? 0) + 1;
  };
  /** Empty-state text for a card with no history yet: background pause first, then "waiting" until
   *  the device has refused a few polls in a row, and only then the device's own message. */
  /** Footer note under a chart that still has history: the device's own refusal, but only while the
   *  Dev App is in front (a backgrounded app explains itself via the paused banner) and only once it
   *  has persisted for a few polls — the poll that notices an exit always fails once. */
  const deviceStatus = (id: ExtraChartId, frame: ExtraChartsFrame, hasHistory: boolean): string =>
    hasHistory && frame.foreground === true && (fails[id] ?? 0) >= 3 && deviceError[id] ? S.devApp.perfDeviceReports(deviceError[id] as string) : '';
  const emptyText = (id: ExtraChartId, frame: ExtraChartsFrame): string => {
    if (frame.foreground === false) return frame.pausedText;
    if (supported[id] === false && (fails[id] ?? 0) >= 3) return notReported(id);
    return S.devApp.perfWaiting;
  };
  /** Device-reported `<error>` text for a FAILED query (e.g. registry: "Device not keyed"). */
  const deviceError: Partial<Record<ExtraChartId, string>> = {};
  const failedError = (xml: string): string | null =>
    /<status>\s*FAILED\s*<\/status>/i.test(xml) ? (xml.match(/<error>([^<]*)<\/error>/i)?.[1]?.trim() || null) : null;
  const notReported = (id: ExtraChartId): string =>
    deviceError[id] ? S.devApp.perfDeviceReports(deviceError[id] as string) : S.devApp.perfNotReported;

  let enabled = new Set<ExtraChartId>(EXTRA_CHART_IDS);
  let layoutShown = false;
  let destroyed = false;
  /** App id the device is (or was last asked to be) tracking rendezvous / beacons for. */
  let trackedAppId: string | null = null;
  let lastAppId: string | null = null;
  const lastTrackPost: { rendezvous: number; beacons: number } = { rendezvous: 0, beacons: 0 };
  const TRACK_RETRY_MS = 5000;

  const card = (id: ExtraChartId): HTMLElement | null => {
    const el = wrap.querySelector(`[data-perf-chart="${id}"]`);
    return el instanceof HTMLElement ? el : null;
  };
  const wants = (id: ExtraChartId): boolean => layoutShown && enabled.has(id);
  const wantsBeacons = (): boolean => layoutShown && (enabled.has('beacons') || beaconMarkers);

  async function post(endpoint: string): Promise<boolean> {
    if (!api.post) return false;
    try {
      const r = await api.post(endpoint);
      return r?.success !== false;
    } catch (e) {
      rendererWarn('[perf-extra] POST failed', endpoint, e);
      return false;
    }
  }

  /** Rendezvous + beacons are opt-in on the device. While a card is shown, (re)send `track`
   *  whenever the device reports tracking off — never switched on, switched off elsewhere (Query
   *  tab, another tool), or a different app — throttled per feature; untrack when the card goes
   *  away. The POST is idempotent on the device. */
  async function syncTracking(appId: string | null, nowMs: number): Promise<void> {
    const wantR = appId != null && wants('rendezvous');
    const wantB = appId != null && wantsBeacons();
    const appChanged = trackedAppId !== appId;
    if (wantR && (!rdvTracking || appChanged) && nowMs - lastTrackPost.rendezvous > TRACK_RETRY_MS) {
      lastTrackPost.rendezvous = nowMs;
      await post(`/sgrendezvous/track/${encodeURIComponent(appId as string)}`);
    }
    if (wantB && (!beaconsTracking || appChanged) && nowMs - lastTrackPost.beacons > TRACK_RETRY_MS) {
      lastTrackPost.beacons = nowMs;
      await post(`/fwbeacons/track/${encodeURIComponent(appId as string)}`);
    }
    if (wantR || wantB) trackedAppId = appId;
    if (!wantR && rdvTracking) {
      rdvTracking = false;
      void post('/sgrendezvous/untrack');
    }
    if (!wantB && beaconsTracking) {
      beaconsTracking = false;
      void post('/fwbeacons/untrack');
    }
    if (!wantR && !wantB) trackedAppId = null;
  }

  async function sample(appId: string | null, nowMs: number): Promise<void> {
    if (destroyed) return;
    const registryDue = appId !== lastAppId || nowMs - lastRegistryAt >= REGISTRY_POLL_MS;
    lastAppId = appId;
    await syncTracking(appId, nowMs);
    const q = async (want: boolean, endpoint: string | null): Promise<string | null> => {
      if (!endpoint || !want) return null;
      try {
        const r = await api.query(endpoint);
        if (!r?.success || typeof r.data !== 'string') return null;
        return r.data;
      } catch {
        return null;
      }
    };
    const dev = appId ? encodeURIComponent(appId) : null;
    const [fpsXml, sgXml, regXml, rdvXml, bcnXml] = await Promise.all([
      q(wants('fps'), '/query/graphics-frame-rate'),
      q(wants('sgnodes'), dev ? `/query/sgnodes/counts/${dev}` : null),
      q(wants('registry'), dev && registryDue ? `/query/registry/${dev}` : null),
      q(wants('rendezvous'), '/query/sgrendezvous'),
      q(wantsBeacons(), '/query/fwbeacons')
    ]);
    if (destroyed) return;

    const fps = fpsXml ? num(fpsXml, 'fps') : null;
    push(ringFps, fps);
    if (fpsXml) {
      deviceError.fps = failedError(fpsXml) ?? undefined;
      noteResult('fps', fps != null);
    }

    let sgParsed: ReturnType<typeof parseSgNodeCounts> = null;
    if (sgXml) {
      deviceError.sgnodes = failedError(sgXml) ?? undefined;
      sgParsed = parseSgNodeCounts(sgXml);
      if (sgParsed) lastSg = sgParsed; // a failed poll keeps the last census on screen
      noteResult('sgnodes', sgParsed != null);
    } else if (!wants('sgnodes')) {
      lastSg = null;
    }
    push(ringSgTotal, sgParsed ? sgParsed.total : null);
    push(ringSgBytes, sgParsed ? sgParsed.bytes : null);
    ringSgRows.shift();
    ringSgRows.push(sgParsed ? sgParsed.rows : null);

    if (regXml) {
      deviceError.registry = failedError(regXml) ?? undefined;
      const max = num(regXml, 'max-file-size');
      const avail = num(regXml, 'space-available');
      const ok = max != null && avail != null;
      if (ok) {
        lastRegistryAt = nowMs; // a failed read is retried next tick, holding the previous value
        heldRegMax = max;
        heldRegUsed = Math.max(0, (max as number) - (avail as number));
      }
      noteResult('registry', ok);
    }
    push(ringRegUsed, wants('registry') ? heldRegUsed : null);
    push(ringRegMax, wants('registry') ? heldRegMax : null);

    if (rdvXml) {
      const r = parseRendezvous(rdvXml);
      rdvTracking = r.tracking;
      rdvDropped = r.dropped;
      for (const it of r.items) rdvEvents.push({ ...it, seenAt: nowMs });
      push(ringRdvCount, r.tracking ? r.count : null);
      push(ringRdvMs, r.tracking ? r.blockedMs : null);
    } else {
      push(ringRdvCount, null);
      push(ringRdvMs, null);
    }

    beaconEvents = beaconEvents.filter((e) => nowMs - e.seenAt <= keepMs());
    if (bcnXml) {
      const b = parseBeacons(bcnXml);
      beaconsTracking = b.tracking;
      if (b.deviceNowMs != null) beaconClockSkewMs = nowMs - b.deviceNowMs;
      // Consume-on-read: each poll only carries beacons fired since the previous read. An initiate
      // starts a new row; a complete arriving on its own closes the newest open row of that beacon.
      for (const [key, v] of b.beacons) {
        if (v.initiate != null) {
          beaconEvents.push({ key, initiate: v.initiate, complete: v.complete, seenAt: nowMs });
        } else if (v.complete != null) {
          const open = [...beaconEvents].reverse().find((e) => e.key === key && e.complete == null);
          if (open) open.complete = v.complete;
          else beaconEvents.push({ key, initiate: null, complete: v.complete, seenAt: nowMs });
        }
      }
    }
  }

  function setLegendVal(el: HTMLElement, series: string, text: string): void {
    const cell = el.querySelector(`.remote-legend-row[data-series="${series}"] .remote-legend-val`);
    if (cell && cell.textContent !== text) cell.textContent = text;
  }
  function setStatus(el: HTMLElement, text: string): void {
    const s = el.querySelector('[data-perf-status]');
    if (s && s.textContent !== text) s.textContent = text;
  }
  function showEmpty(el: HTMLElement, show: boolean, text?: string): void {
    const e = el.querySelector('[data-perf-empty]');
    const body = el.querySelector('[data-perf-body]');
    if (e instanceof HTMLElement) {
      e.hidden = !show;
      if (show && text && e.textContent !== text) e.textContent = text;
    }
    if (body instanceof HTMLElement) body.hidden = show;
  }

  /** SceneGraph Nodes views (bars ↔ trend ↔ table, mode switch, heading sort) share their wiring
   *  with the Objects card (objects-bars.ts); state is `data-sgnodes-chart|table|sort` on the wrap. */
  let sgViews: TypeViewSpec | null = null;
  const sgViewSpec = (sgCard: HTMLElement): TypeViewSpec =>
    sgViews?.card === sgCard ? sgViews : (sgViews = { prefix: 'sgnodes', card: sgCard, wrap, trendAria: S.app.sgnodesChartTrendAria, barsAria: S.app.sgnodesChartBarsAria });

  let lastFrame: ExtraChartsFrame | null = null;
  /** Event logs age out against the configured chart history, not the frame's session window (that
   *  one restarts on every relaunch and would drop the events the relaunch just produced). */
  const keepMs = (): number =>
    Number.isFinite(DEVICE_METRICS_CHART_HISTORY_MS) && DEVICE_METRICS_CHART_HISTORY_MS > 0 ? DEVICE_METRICS_CHART_HISTORY_MS : 5 * 60_000;

  function rdvSites(): ExtraRingsSnapshot['rdvSites'] {
    const by = new Map<string, { file: string; line: number | null; count: number; blockedMs: number; lastAt: number }>();
    for (const e of rdvEvents) {
      const k = `${e.file}:${e.line ?? ''}`;
      const cur = by.get(k) ?? { file: e.file, line: e.line, count: 0, blockedMs: 0, lastAt: 0 };
      cur.count += 1;
      cur.blockedMs += e.blockedMs;
      if (e.seenAt > cur.lastAt) cur.lastAt = e.seenAt;
      by.set(k, cur);
    }
    return [...by.values()].sort((a, b) => b.blockedMs - a.blockedMs || b.count - a.count || a.file.localeCompare(b.file));
  }
  /** Call sites behind the rendezvous of one poll (`seenAt` is that poll's sample time), hottest
   *  first — the extra lines of the chart tooltip for that sample. */
  function rdvSampleLines(sampleTs: number | null): Array<{ text: string; color?: string }> {
    if (sampleTs == null) return [];
    const by = new Map<string, { count: number; ms: number }>();
    for (const e of rdvEvents) {
      if (e.seenAt !== sampleTs) continue;
      const k = `${e.file.slice(e.file.lastIndexOf('/') + 1)}${e.line != null ? `:${e.line}` : ''}`;
      const cur = by.get(k) ?? { count: 0, ms: 0 };
      cur.count += 1;
      cur.ms += e.blockedMs;
      by.set(k, cur);
    }
    const top = [...by.entries()].sort((a, b) => b[1].ms - a[1].ms || b[1].count - a[1].count);
    const muted = 'rgba(148, 163, 184, 0.95)';
    const lines = top.slice(0, 3).map(([k, v]) => ({ text: `${k} ×${v.count} · ${v.ms} ms`, color: muted }));
    if (top.length > 3) lines.push({ text: S.devApp.rdvMoreSites(top.length - 3), color: muted });
    return lines;
  }

  /** Call-site table order: `data-rendezvous-sort="<key>:<dir>"` on the wrap, default most blocked
   *  first. Ties fall back to blocked time so the order is stable. */
  const RDV_SORT_KEYS = ['site', 'count', 'blocked', 'last'] as const;
  type RdvSortKey = (typeof RDV_SORT_KEYS)[number];
  const rdvSort = () => readSort(wrap.dataset.rendezvousSort, RDV_SORT_KEYS, ['blocked', 'desc']);
  /** Beacons table order: `data-beacons-sort`, default oldest first (the sequence as it happened). */
  const BEACON_SORT_KEYS = ['beacon', 'duration', 'completed'] as const;
  type BeaconSortKey = (typeof BEACON_SORT_KEYS)[number];
  const beaconsSort = () => readSort(wrap.dataset.beaconsSort, BEACON_SORT_KEYS, ['completed', 'asc']);
  function sortRdvSites(list: ExtraRingsSnapshot['rdvSites'], key: RdvSortKey, dir: 'asc' | 'desc'): ExtraRingsSnapshot['rdvSites'] {
    const m = dir === 'asc' ? 1 : -1;
    const site = (s: ExtraRingsSnapshot['rdvSites'][number]) => `${s.file}:${s.line ?? ''}`;
    return [...list].sort((a, b) => {
      const d = key === 'site' ? site(a).localeCompare(site(b)) : key === 'count' ? a.count - b.count : key === 'last' ? a.lastAt - b.lastAt : a.blockedMs - b.blockedMs;
      return d * m || b.blockedMs - a.blockedMs;
    });
  }

  /** Rendezvous chart type (trend lines ↔ call-site table); `data-rendezvous-chart="sites"` on the wrap. */
  function syncRdvChartTypeChrome(card: HTMLElement, sites: boolean): void {
    const btn = card.querySelector('[data-rendezvous-chart-type-btn]');
    if (!(btn instanceof HTMLElement)) return;

    const title = sites ? S.app.objectsChartTrendTitle : S.app.rendezvousChartSitesTitle;
    const aria = sites ? S.app.rendezvousChartLinesAria : S.app.rendezvousChartSitesAria;
    if (btn.title !== title) btn.title = title;
    if (btn.getAttribute('aria-label') !== aria) btn.setAttribute('aria-label', aria);
    const icon = btn.querySelector('[data-rendezvous-chart-type-icon]');
    const href = sites ? '#icon-trend' : '#icon-table';
    if (icon && icon.getAttribute('href') !== href) icon.setAttribute('href', href);
  }

  /** Beacons as chart markers (host-clock times), or `undefined` while the setting is off. A beacon
   *  sits at its completion, or its start while still open. */
  function chartEvents(): TsEvent[] | undefined {
    if (!beaconMarkers) return undefined;
    return beaconEvents.map((b) => {
      const at = (b.complete ?? b.initiate ?? b.seenAt) + (b.complete != null || b.initiate != null ? beaconClockSkewMs : 0);
      const dur = b.initiate != null && b.complete != null && b.complete >= b.initiate ? ` · ${((b.complete - b.initiate) / 1000).toFixed(2)} s` : '';
      return { atMs: at, color: beaconColor(b.key), label: beaconLabel(b.key), detail: `${fmtClock(at)}${dur}` };
    });
  }

  function render(frame: ExtraChartsFrame): void {
    if (destroyed || !layoutShown) return;
    lastFrame = frame;
    const sampleAt = host.ringSampleAt();
    const common = { sampleAt, historyMs: frame.historyMs, nowMs: frame.nowMs, maxSampleGapMs: frame.maxSampleGapMs, events: chartEvents() };

    const fpsCard = card('fps');
    if (fpsCard && !fpsCard.hidden) {
      const svg = fpsCard.querySelector('svg.remote-chart-svg');
      const last = lastNonNull(ringFps);
      const hasHistory = ringFps.some((v) => v != null);
      showEmpty(fpsCard, !hasHistory, emptyText('fps', frame));
      setStatus(fpsCard, deviceStatus('fps', frame, hasHistory));
      if (svg instanceof SVGSVGElement && hasHistory) {
        drawTimeseriesChart(svg, {
          series: [{ id: 'fps', color: COL_FPS, values: ringFps }],
          yMin: 0,
          yMax: Math.max(60, Math.ceil(peak(ringFps) * 1.1)),
          yTickCount: 4,
          yFormat: (v) => `${Math.round(v)}`,
          ...common,
          hover: { seriesLabels: { fps: S.app.legendFps } }
        });
      }
      setLegendVal(fpsCard, 'fps', last != null ? last.toFixed(1) : '—');
    }

    const sgCard = card('sgnodes');
    if (sgCard && !sgCard.hidden) {
      const rm = sgCard.querySelector('[data-sgnodes-rm]');
      const footer = sgCard.querySelector('[data-sgnodes-footer]');
      const modeRaw = sgCard.querySelector('.remote-objects-mode-btn.is-active')?.getAttribute('data-sgnodes-mode');
      const mode: ObjectsMode = modeRaw === 'memory' ? 'memory' : 'count';
      const trend = wrap.dataset.sgnodesChart === 'trend';
      const table = wrap.dataset.sgnodesTable != null;
      syncTypeViewChrome(sgViewSpec(sgCard), trend, table);
      const fallback = sgCard.querySelector('[data-sgnodes-fallback-wrap]');
      const tableEl = sgCard.querySelector('[data-sgnodes-table]');
      const svg = sgCard.querySelector('svg.remote-chart-svg');
      if (rm instanceof HTMLElement) {
        const showTable = table && tableEl instanceof HTMLElement && lastSg != null && lastSg.allRows.length > 0;
        if (tableEl instanceof HTMLElement) tableEl.hidden = !showTable;
        if (showTable && lastSg) {
          showEmpty(sgCard, false);
          objectsRmSignatures.delete(rm);
          rm.innerHTML = '';
          rm.hidden = true;
          if (fallback instanceof HTMLElement) fallback.hidden = true;
          if (footer instanceof HTMLElement) {
            delete footer.dataset.trendSig;
            footer.innerHTML = '';
          }
          renderObjectsTable(tableEl as HTMLElement, lastSg.allRows, lastSg.total, lastSg.bytes, mode, readSort(wrap.dataset.sgnodesSort, OBJ_TABLE_SORT_KEYS, [mode, 'desc']));
        } else if (lastSg && lastSg.rows.length > 0 && trend && svg instanceof SVGSVGElement) {
          showEmpty(sgCard, false);
          // Same hand-off as the Objects card: drop the bars' render signature so switching back
          // rebuilds rows + footer instead of trusting a DOM this view just replaced.
          objectsRmSignatures.delete(rm);
          rm.innerHTML = '';
          rm.hidden = true;
          if (fallback instanceof HTMLElement) fallback.hidden = false;
          const { series, labels, peak: top } = buildTrendSeries(lastSg.rows, mode, (i) => ringSgRows[i], sampleAt.length);
          if (footer instanceof HTMLElement) renderTrendLegend(footer, series, labels);
          drawTimeseriesChart(svg, {
            series,
            yMin: 0,
            yMax: niceAxisMax(Math.max(1, top)),
            yTickCount: 4,
            yFormat: (v) => formatAxisTick(v, mode === 'memory'),
            ...common,
            hover: { seriesLabels: labels }
          });
        } else if (lastSg && lastSg.rows.length > 0) {
          showEmpty(sgCard, false);
          if (footer instanceof HTMLElement) delete footer.dataset.trendSig;
          if (fallback instanceof HTMLElement) fallback.hidden = true;
          rm.hidden = false;
          renderObjectsResourceMonitor(rm, footer instanceof HTMLElement ? footer : null, null, lastSg.rows, lastSg.total, lastSg.bytes, 0, mode, S.devApp.sgnodesTotal);
        } else {
          rm.innerHTML = '';
          if (footer instanceof HTMLElement) {
            delete footer.dataset.trendSig;
            footer.innerHTML = '';
          }
          if (fallback instanceof HTMLElement) fallback.hidden = true;
          showEmpty(sgCard, true, emptyText('sgnodes', frame));
        }
      }
    }

    const regCard = card('registry');
    if (regCard && !regCard.hidden) {
      const svg = regCard.querySelector('svg.remote-chart-svg');
      const used = lastNonNull(ringRegUsed);
      const max = lastNonNull(ringRegMax);
      const hasHistory = ringRegUsed.some((v) => v != null);
      showEmpty(regCard, !hasHistory, emptyText('registry', frame));
      setStatus(regCard, deviceStatus('registry', frame, hasHistory));
      if (svg instanceof SVGSVGElement && hasHistory) {
        const top = Math.max(max ?? 0, peak(ringRegUsed) * 1.1, 1024);
        drawTimeseriesChart(svg, {
          series: [
            { id: 'used', color: COL_REG_USED, values: ringRegUsed },
            ...(max != null ? [{ id: 'limit', color: 'rgba(226, 232, 240, 0.78)', values: ringRegMax, yConstant: max }] : [])
          ],
          yMin: 0,
          yMax: top,
          yTickCount: 4,
          yFormat: (v) => `${Math.round(v / 1024)}K`,
          ...common,
          hover: { seriesLabels: { used: S.app.legendUsed, limit: S.app.legendLimit } }
        });
      }
      setLegendVal(regCard, 'used', used != null ? fmtKb(used) : '—');
      setLegendVal(regCard, 'limit', max != null ? fmtKb(max) : '—');
    }

    const rdvCard = card('rendezvous');
    if (rdvCard && !rdvCard.hidden) {
      rdvEvents = rdvEvents.filter((e) => frame.nowMs - e.seenAt <= keepMs());
      const svg = rdvCard.querySelector('svg.remote-chart-svg');
      const anyData = ringRdvCount.some((v) => v != null);
      const sites = wrap.dataset.rendezvousChart === 'sites';
      syncRdvChartTypeChrome(rdvCard, sites);
      const svgWrap = rdvCard.querySelector('.remote-chart-svg-wrap');
      const table = rdvCard.querySelector('[data-rdv-table]');
      if (svgWrap instanceof HTMLElement) svgWrap.hidden = sites;
      if (table instanceof HTMLElement) {
        table.hidden = !sites;
        if (sites) {
          const sort = rdvSort();
          const rows = sortRdvSites(rdvSites(), sort[0], sort[1]).map((s) => {
            const where = `${s.file.replace(/^pkg:\//, '')}${s.line != null ? `:${s.line}` : ''}`;
            // Directory part shrinks (ellipsis mid-path), file:line stays whole at the end.
            const cut = where.lastIndexOf('/') + 1;
            // The row is a button: click (or Enter) copies the call site.
            return `<div class="remote-rdv-row" role="button" tabindex="0" data-copy="${where}" data-tip-html="${escapeHtml(S.devApp.rdvClickToCopy)}"><span class="remote-beacons-name remote-rdv-site"><span class="remote-rdv-site-head">${where.slice(0, cut)}</span><span class="remote-rdv-site-tail">${where.slice(cut)}</span></span><span class="remote-beacons-val remote-beacons-dur">${s.count}</span><span class="remote-beacons-val remote-beacons-dur">${s.blockedMs} ms</span><span class="remote-beacons-val remote-beacons-at">${fmtClock(s.lastAt)}</span></div>`;
          });
          const changed = setTableHtml(table, [sortTh(S.devApp.rdvColSite, 'site', sort), sortTh(S.devApp.rdvColCount, 'count', sort), sortTh(S.devApp.rdvColBlocked, 'blocked', sort), sortTh(S.devApp.rdvColLast, 'last', sort)],
            rows.length > 0 ? rows.join('') : `<span class="remote-rdv-table-empty">${S.devApp.rdvSitesEmpty}</span>`);
          // Row tooltip: "Click to Copy", with the full path above it (own line, thin divider) only
          // when the cell had to cut it. Decided on `mouseover`, which reaches the row before the
          // tooltip's delegated handler reads `data-tip-html`, so it tracks the current width.
          if (changed) {
            table.querySelectorAll<HTMLElement>('.remote-rdv-row').forEach((row) => {
              const site = row.querySelector('.remote-rdv-site');
              row.addEventListener('mouseover', () => {
                const cut = site instanceof HTMLElement && [site, ...site.children].some((e) => e.scrollWidth > e.clientWidth + 1);
                const hint = escapeHtml(S.devApp.rdvClickToCopy);
                const html = cut ? `${escapeHtml(row.dataset.copy ?? '')}<span class="rds-tip-hint">${hint}</span>` : hint;
                if (row.getAttribute('data-tip-html') !== html) row.setAttribute('data-tip-html', html);
              });
            });
          }
        }
      }
      // The table has its own "nothing yet" line, so while tracking it never needs the card-level empty state.
      showEmpty(rdvCard, !anyData && !(sites && rdvTracking), frame.foreground === false ? frame.pausedText : rdvTracking ? S.devApp.perfWaiting : api.post ? S.devApp.perfTrackingStarting : S.devApp.perfNotReported);
      if (svg instanceof SVGSVGElement && anyData && !sites) {
        drawTimeseriesChart(svg, {
          series: [
            { id: 'count', color: COL_RDV_COUNT, values: ringRdvCount },
            { id: 'ms', color: COL_RDV_MS, values: ringRdvMs }
          ],
          yMin: 0,
          yMax: Math.max(10, Math.ceil(peak(ringRdvCount, ringRdvMs) * 1.15)),
          yTickCount: 4,
          yFormat: compactTick,
          ...common,
          hover: { seriesLabels: { count: S.app.legendRendezvous, ms: S.app.legendBlockedMs }, sampleLines: (i) => rdvSampleLines(sampleAt[i] ?? null) }
        });
      }
      const c = lastNonNull(ringRdvCount);
      const ms = lastNonNull(ringRdvMs);
      setLegendVal(rdvCard, 'count', c != null ? String(c) : '—');
      setLegendVal(rdvCard, 'ms', ms != null ? `${Math.round(ms)} ms` : '—');
      // Tracking is automatic while the card is shown, so the footer only speaks up when it is not on.
      setStatus(rdvCard, rdvTracking ? (rdvDropped > 0 ? S.devApp.perfTrackingDropped(rdvDropped) : '') : api.post ? S.devApp.perfTrackingStarting : S.devApp.perfNotTracking);
    }

    const bcnCard = card('beacons');
    if (bcnCard && !bcnCard.hidden) {
      const table = bcnCard.querySelector('[data-beacons-table]');
      const unsupported = !api.post;
      const have = beaconEvents.length > 0;
      // The device queues beacons only while tracking, and only for transitions that happen from
      // now on — so an empty list is normal until the app is relaunched or plays something.
      showEmpty(bcnCard, unsupported || !have, unsupported ? S.devApp.perfNotReported : frame.foreground === false ? frame.pausedText : beaconsTracking ? S.devApp.beaconsEmpty : S.devApp.perfTrackingStarting);
      if (table instanceof HTMLElement && !unsupported && have) {
        // Default oldest first, so the list reads as the sequence it happened in (compile → splash →
        // launch…); the headings re-sort by name or duration (rows still in flight sort last).
        const [bk, bd] = beaconsSort();
        const when = (b: BeaconEvent) => b.complete ?? b.initiate ?? b.seenAt;
        const durOf = (b: BeaconEvent) => (b.initiate != null && b.complete != null && b.complete >= b.initiate ? b.complete - b.initiate : null);
        const bm = bd === 'asc' ? 1 : -1;
        const fired = beaconEvents.map((b) => ({ key: b.key, b }));
        fired.sort((x, y) => {
          if (bk === 'beacon') return beaconLabel(x.key).localeCompare(beaconLabel(y.key)) * bm || when(x.b) - when(y.b);
          if (bk === 'duration') {
            const a = durOf(x.b);
            const c = durOf(y.b);
            if (a == null || c == null) return (a == null ? 1 : 0) - (c == null ? 1 : 0) || when(x.b) - when(y.b);
            return (a - c) * bm || when(x.b) - when(y.b);
          }
          return (when(x.b) - when(y.b)) * bm;
        });
        const rows = fired.map(({ key, b }) => {
          const done = b.initiate != null && b.complete != null && b.complete >= b.initiate;
          const color = beaconColor(key);
          const dur = done ? `${((b.complete as number) - (b.initiate as number)) / 1000 < 0.01 ? '<0.01' : (((b.complete as number) - (b.initiate as number)) / 1000).toFixed(2)} s` : '…';
          const when = done ? fmtClock(b.complete as number) : b.initiate != null ? S.devApp.beaconStartedAt(fmtClock(b.initiate)) : '—';
          const cls = done ? '' : ' is-pending';
          return `<span class="remote-beacons-name${cls}"><span class="remote-legend-swatch" style="background:${color}"></span>${beaconLabel(key)}</span><span class="remote-beacons-val remote-beacons-dur${cls}">${dur}</span><span class="remote-beacons-val remote-beacons-at${cls}">${when}</span>`;
        });
        const bs = beaconsSort();
        setTableHtml(table, [sortTh(S.devApp.beaconColName, 'beacon', bs), sortTh(S.devApp.beaconColDuration, 'duration', bs), sortTh(S.devApp.beaconColWhen, 'completed', bs)], rows.join(''));
      }
      setStatus(bcnCard, beaconsTracking ? '' : api.post ? S.devApp.perfTrackingStarting : S.devApp.perfNotTracking);
    }
  }

  // SceneGraph Nodes chart type + Count / Memory switch (own attributes so the Objects handler
  // never sees them).
  /** Click / Enter on a call-site row copies it (the row carries the full `file:line`); the row
   *  flashes as the confirmation. */
  const copyFlash = new WeakMap<HTMLElement, number>();
  function copyRow(t: Element): boolean {
    const row = t.closest('[data-copy]');
    if (!(row instanceof HTMLElement) || !wrap.contains(row)) return false;
    navigator.clipboard?.writeText(row.dataset.copy ?? '').catch((e) => rendererWarn('[perf-extra] copy failed', e));
    window.clearTimeout(copyFlash.get(row));
    row.classList.add('is-copied');
    copyFlash.set(row, window.setTimeout(() => row.classList.remove('is-copied'), 900));
    return true;
  }
  wrap.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target instanceof Element && ev.target.matches('[data-copy]')) {
      ev.preventDefault();
      copyRow(ev.target);
    }
  });
  wrap.addEventListener('click', (ev) => {
    const t = ev.target;
    if (!(t instanceof Element)) return;
    if (copyRow(t)) return;
    // Chart flip / table / Count-Memory switch / heading sort on the SceneGraph Nodes card.
    const sgCardEl = card('sgnodes');
    if (sgCardEl && handleTypeViewClick(sgViewSpec(sgCardEl), t)) {
      if (lastFrame) render(lastFrame);
      return;
    }
    // Table headings on the Rendezvous / Beacons tables: sort by the column; again flips the direction.
    const sortEl = t.closest('[data-list-sort]');
    if (sortEl instanceof HTMLElement && sortEl.closest('[data-perf-chart="rendezvous"]')) {
      const key = (RDV_SORT_KEYS as readonly string[]).includes(sortEl.dataset.listSort ?? '') ? (sortEl.dataset.listSort as RdvSortKey) : 'blocked';
      wrap.dataset.rendezvousSort = nextSort(rdvSort(), key, key === 'site' ? 'asc' : 'desc');
      if (lastFrame) render(lastFrame);
      return;
    }
    if (sortEl instanceof HTMLElement && sortEl.closest('[data-perf-chart="beacons"]')) {
      const key = (BEACON_SORT_KEYS as readonly string[]).includes(sortEl.dataset.listSort ?? '') ? (sortEl.dataset.listSort as BeaconSortKey) : 'completed';
      wrap.dataset.beaconsSort = nextSort(beaconsSort(), key, key === 'duration' ? 'desc' : 'asc');
      if (lastFrame) render(lastFrame);
      return;
    }
    const rdvBtn = t.closest('[data-rendezvous-chart-type-btn]');
    if (rdvBtn instanceof HTMLButtonElement && wrap.contains(rdvBtn)) {
      if (wrap.dataset.rendezvousChart === 'sites') delete wrap.dataset.rendezvousChart;
      else wrap.dataset.rendezvousChart = 'sites';
      if (lastFrame) render(lastFrame);
      return;
    }
  });

  return {
    sample,
    render,
    resize(next: number): void {
      n = next;
      ringFps = resizeRing(ringFps, n);
      ringRegUsed = resizeRing(ringRegUsed, n);
      ringRegMax = resizeRing(ringRegMax, n);
      ringRdvCount = resizeRing(ringRdvCount, n);
      ringRdvMs = resizeRing(ringRdvMs, n);
      ringSgTotal = resizeRing(ringSgTotal, n);
      ringSgBytes = resizeRing(ringSgBytes, n);
      ringSgRows = resizeRing(ringSgRows, n);
    },
    setEnabled(ids: ReadonlySet<string>): void {
      enabled = new Set(EXTRA_CHART_IDS.filter((id) => ids.has(id)));
      lastRegistryAt = 0;
      void syncTracking(lastAppId, Date.now());
    },
    setBeaconMarkers(on: boolean): void {
      beaconMarkers = on;
      void syncTracking(lastAppId, Date.now());
    },
    chartEvents,
    setLayoutShown(shown: boolean): void {
      if (shown && !layoutShown) {
        fails = {}; // a fresh turn-on gets its grace polls again
        lastRegistryAt = 0;
      }
      layoutShown = shown;
      if (!shown) void syncTracking(lastAppId, Date.now());
    },
    snapshot(): ExtraRingsSnapshot {
      const c = (r: Array<number | null>) => [...r];
      return {
        fps: c(ringFps),
        regUsed: c(ringRegUsed),
        regMax: c(ringRegMax),
        rdvCount: c(ringRdvCount),
        rdvMs: c(ringRdvMs),
        sgTotal: c(ringSgTotal),
        sgBytes: c(ringSgBytes),
        sgRows: lastSg ? lastSg.rows.map((row) => ({ ...row })) : [],
        beacons: beaconEvents.map((b) => ({ key: b.key, label: beaconLabel(b.key), initiate: b.initiate, complete: b.complete })),
        rdvSites: rdvSites(),
        tracking: { rendezvous: rdvTracking, beacons: beaconsTracking }
      };
    },
    destroy(): void {
      destroyed = true;
      layoutShown = false;
      void syncTracking(lastAppId, Date.now());
    }
  };
}
