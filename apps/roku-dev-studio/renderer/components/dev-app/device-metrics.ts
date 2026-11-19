/**
 * Remote Section: card metrics (chanperf + app-object-counts for active app).
 * Q1 Remote · Q2 Objects · Q3 CPU · Q4 Memory — Resource Monitor–style charts when possible.
 */

import { errMessage, type DevAppApi, type DevicePanelRoot } from './dev-app-types.js';
import {
  REMEMBER_DEVICE_PERFORMANCE_PER_DEVICE,
  getDevicePerformanceShownPref,
  setDevicePerformanceShownPref,
  getDevicePerformanceLayoutPref,
  setDevicePerformanceLayoutPref
} from '../../modules/utils/app-user-settings.js';
import { onAppSettingsChanged } from '../../modules/utils/app-settings-change-bus.js';
import { showToast } from '../../modules/utils/ui.js';
import { formatClockTime } from '../../modules/utils/clock-format.js';
import { attachEscToClose } from '../../modules/utils/modal-backdrop-click.js';
import {
  DEVICE_METRICS_SAMPLE_INTERVAL_MS,
  DEVICE_METRICS_CHART_HISTORY_MS,
  QUERY_ENDPOINTS
} from '../../modules/utils/constants.js';
import {
  parseChanperfFull,
  parseObjectCountsBreakdown,
  mergeObjectGroupsByName,
  softwareVersionBelow,
  type ObjectCountGroup,
  parseActiveAppId,
  extractChanperfFailureMessage,
  isChanperfChannelNotRunning,
  parseR2d2BitmapsFull,
  drawTimeseriesChart,
  drawSparklineTimeseries,
  memChartYAxisMaxBytes,
  type ObjectCountRow,
  type ProcStatParsed,
  type R2d2Bitmap
} from './remote-metrics-charts.js';
import type { DevicePerformanceChartId } from '../action-scripts/action-registry.js';
import {
  runDevicePerformanceCaptureStep,
  isDevicePerformanceChartId,
  capturePerformanceCardPngForExport,
  PERFORMANCE_CARD_SELECTORS,
  type MetricsRingSnapshot
} from './device-metrics-performance-step.js';
import { openBitmapsModal, type BitmapsModalHandle } from './bitmaps-modal.js';
import {
  OBJ_BAR_COLORS,
  OBJ_TABLE_SORT_KEYS,
  type ObjectsMode,
  type TypeView,
  type TypeViewEls,
  type TypeViewSpec,
  buildTrendSeries,
  clearTypeViews,
  fmtMemCell,
  formatAxisTick,
  handleTypeViewClick,
  niceAxisMax,
  readSort,
  renderTrendLegend,
  renderTypeView,
  attachLegendScroller,
  setLegendValue,
  syncTypeViewChrome,
  typeViewMode
} from './objects-bars.js';
import { lastNonNull, makeRing, maxFiniteAcross, pushRing, resizeRingPreserve } from './metrics-rings.js';
import { createPerfExtraCharts, isExtraChartId, EXTRA_SPARK_COLORS, type ExtraRingsSnapshot } from './perf-extra-charts.js';
import { createPerfTsCharts, type TsRingsSnapshot } from './perf-ts-charts.js';
import { RSG_APP_CHANGED_EVENT } from '../../modules/utils/device-rsg-app.js';
import { onRsgJsChartsChanged } from '../../modules/utils/rsg-switches.js';
import { openPerfChartsModal } from './perf-charts-modal.js';
import { PERF_CHART_IDS, isPerfChartId, isRsgPerfChartId, perfChartLabel, type PerfChartId } from './perf-chart-ids.js';
import { pollDevAppForegroundAfterLaunch } from './dev-app-foreground-sync.js';
import { activeAppPollerFor } from './active-app-poller.js';
import { loadAppsAndInputs } from './apps-and-inputs.js';
import { rendererWarn } from '../../modules/utils/logger.js';
import { devLog } from '../../modules/utils/dev-log.js';
import { registerPanelRetranslate } from '../../modules/ui/retranslate-registry.js';
import { S } from '@shared/strings/index.js';
import { prefersReducedMotion, titleWhenTruncated } from '../../modules/utils/dom.js';

/** When active-app has no id, still query sideloaded dev package (often zero if another app is foreground). */
const OBJECT_COUNTS_FALLBACK_APP_ID = 'dev';
/** Undocumented, but what Roku Resource Monitor sends: adds a per-thread `<groups>` breakdown to
 *  app-object-counts on Roku OS 14.5+ (ids unique from 14.6). Older firmware ignores the parameter
 *  and returns the plain totals document. See .discussion-docs/rrm-undocumented-ecp-data-paths.md. */
const OBJECT_COUNTS_QUERY_SUFFIX = '?format=app-and-group-totals';
const JITTER_MIN = 200;
const JITTER_MAX = 400;

/** Matches Settings → Device Performance minimum chart history (5 min); x-axis is never narrower. */
const MIN_CHART_DISPLAY_HISTORY_MS = 300_000;

const COL_CPU_TOTAL = '#f87171';
const COL_CPU_USER = '#60a5fa';
const COL_CPU_SYS = '#4ade80';
const COL_MEM_USED = '#f87171';
const COL_MEM_RES = '#60a5fa';
const COL_MEM_ANON = '#c084fc';
const COL_MEM_SHARED = '#fb923c';
const COL_MEM_FILE = '#4ade80';
const COL_MEM_SWAP = '#94a3b8';
const COL_FAULTS_MINOR = '#60a5fa';
const COL_FAULTS_MAJOR = '#f87171';
const COL_GFX_TEXTURE = '#2dd4bf';
const COL_GFX_SYSTEM = '#f472b6';

type CpuMode = 'percent' | 'process';
type MemMode = 'system' | 'graphics';

/** Linux process-state letter → dot color class (see `proc_pid_stat(5)`). */
function stateToClass(state: string): 'green' | 'amber' | 'red' | 'neutral' {
  switch (state) {
    case 'R':
      return 'green';
    case 'S':
    case 'I':
      return 'neutral';
    case 't':
      return 'amber';
    case 'D':
    case 'T':
    case 'Z':
    case 'X':
      return 'red';
    default:
      return 'neutral';
  }
}

/** Linux process-state letter → friendly label. */
function stateToLabel(state: string): string {
  switch (state) {
    case 'R': return S.devApp.stateRunning;
    case 'S': return S.devApp.stateSleeping;
    case 'I': return S.devApp.stateIdle;
    case 't': return S.devApp.stateTracingStop;
    case 'D': return S.devApp.stateDiskWait;
    case 'T': return S.devApp.stateStopped;
    case 'Z': return S.devApp.stateZombie;
    case 'X': return S.devApp.stateDead;
    default: return state || '?';
  }
}

function formatSecondsCompact(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0 s';
  if (seconds < 1) return `${seconds.toFixed(2)} s`;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  if (m < 60) return `${m} m ${s.toString().padStart(2, '0')} s`;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${h} h ${mm.toString().padStart(2, '0')} m`;
}

function formatRate(perSec: number): string {
  if (!Number.isFinite(perSec) || perSec <= 0) return '0 / s';
  if (perSec >= 1000) return `${(perSec / 1000).toFixed(1)}k / s`;
  if (perSec >= 10) return `${perSec.toFixed(0)} / s`;
  return `${perSec.toFixed(1)} / s`;
}

function jitterMs(): number {
  return JITTER_MIN + Math.floor(Math.random() * (JITTER_MAX - JITTER_MIN + 1));
}

/** Ring slots ≈ chart history time ÷ sampling rate (clamped for memory). */
function ringSlotCount(): number {
  const rawIv = DEVICE_METRICS_SAMPLE_INTERVAL_MS;
  const interval =
    typeof rawIv === 'number' && Number.isFinite(rawIv) && rawIv > 0
      ? Math.max(500, rawIv)
      : 2000;
  const rawSpan = DEVICE_METRICS_CHART_HISTORY_MS;
  const span =
    typeof rawSpan === 'number' && Number.isFinite(rawSpan) && rawSpan > 0 ? rawSpan : 300_000;
  const n = Math.ceil(span / interval);
  if (!Number.isFinite(n)) return 150;
  return Math.min(7200, Math.max(10, n));
}

/**
 * Visible time span for CPU / memory / object charts: at least {@link MIN_CHART_DISPLAY_HISTORY_MS}
 * (full width on the axis even when data is sparse), at most `configuredHistoryMs`. When configured
 * is greater than the minimum, the span grows with wall time since `chartSessionStartMs` until it
 * reaches the configured cap.
 *
 * When `chartSessionStartMs` is null, we must not use `nowMs` as a synthetic start: that would make
 * elapsed 0 on every frame and freeze the x-axis at the 5‑minute floor. Use the full configured span
 * until a real session anchor exists.
 */
function effectiveChartDisplayHistoryMs(
  configuredHistoryMs: number,
  chartSessionStartMs: number | null,
  nowMs: number
): number {
  const cfg =
    typeof configuredHistoryMs === 'number' &&
    Number.isFinite(configuredHistoryMs) &&
    configuredHistoryMs > 0
      ? configuredHistoryMs
      : MIN_CHART_DISPLAY_HISTORY_MS;
  if (chartSessionStartMs == null) {
    return Math.max(MIN_CHART_DISPLAY_HISTORY_MS, cfg);
  }
  const elapsed = Math.max(0, nowMs - chartSessionStartMs);
  return Math.min(cfg, Math.max(MIN_CHART_DISPLAY_HISTORY_MS, elapsed));
}

/** @deprecated Use parseChanperfFull; kept for callers/tests. */
export function parseChanperfXml(xml: string): { cpu: number; memBytes: number } | null {
  const f = parseChanperfFull(xml);
  if (!f) return null;
  return { cpu: Math.min(100, f.cpuUser + f.cpuSys), memBytes: f.memUsed };
}

export function parseObjectCountsTotal(xml: string): number | null {
  const b = parseObjectCountsBreakdown(xml);
  return b.total > 0 ? b.total : null;
}

function setLegendMetric(
  wrap: HTMLElement,
  legendSelector: string,
  series: string,
  text: string
): void {
  const host = wrap.querySelector(legendSelector);
  if (host instanceof HTMLElement) setLegendValue(host, series, text);
}

function fmtMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 100 ? `${mb.toFixed(0)} MB` : `${mb.toFixed(1)} MB`;
}


/** Per-device Remote Section: developer mode + stable storage key (serial, else `ip:…`). */
export type RemoteTabMetricsContext = {
  developerEnabled: boolean;
  deviceKey: string;
  /** Device `software-version`; gates whether per-thread object-group ids can be trusted. */
  softwareVersion?: string | null;
  /** Reached through an RDS Relay (per-thread objects then depend on the relay forwarding query strings). */
  isRemote?: boolean;
  /** RDS can reach this device's Hermes inspector (port 9999) — gates the RSG 2.0 (JS Heap/CPU/Allocations)
   *  cards. True for local and RCE; a relay device only when its server advertises the TS debugger. */
  tsSupported?: boolean;
  /** Relay device server URL — routes the JS cards' perf lease to the relay's /ts-debugger/*. */
  serverUrl?: string | null;
  /** Display name for titles ("Configure Device Performance — <name>"). */
  deviceName?: string;
  /** Device address + serial for the Hermes (RSG 2.0) cards' inspector session (perf-ts-charts.ts). */
  ip?: string;
  serial?: string;
};

/**
 * Wire chanperf / object-count polling to the Remote Section card layout (`.remote-tab-metrics-root`).
 */
export function setupRemoteTabMetrics(
  panel: DevicePanelRoot,
  api: DevAppApi,
  ctx: RemoteTabMetricsContext
): void {
  const wrapRaw = panel.querySelector('.remote-tab-metrics-root');
  if (!(wrapRaw instanceof HTMLElement)) return;
  const wrap: HTMLElement = wrapRaw;
  // Every static chart legend keeps to one footer row; overflow scrolls behind arrow buttons.
  wrap.querySelectorAll<HTMLElement>('.remote-chart-legend').forEach((legend) => attachLegendScroller(legend));
  const { deviceKey } = ctx;
  /** Roku OS 14.5 reports per-thread object groups without unique ids (same-named Tasks collide);
   *  from 14.6 each thread carries a stable hex id. Below 14.6 same-named groups are merged. */
  const threadIdsReliable = !softwareVersionBelow(ctx.softwareVersion, 14, 6);
  /** Snapshotted at panel-creation time, but a device connected via Sideload Relay auto-connect
   *  (or any path that opens the tab from a minimal fallback device object before its real
   *  device-info has been fetched) starts with this `false` even when the device genuinely has
   *  Developer Mode on — `checkDeviceConnection` (renderer/app.ts) only learns the real value on
   *  its next periodic health check, well after this module has already captured the stale one.
   *  Kept live via the `device-info-refreshed` listener below, mirroring how `devAppForeground`
   *  stays live via `dev-app-active-polled`. */
  let developerEnabled = ctx.developerEnabled;

  const cpuSvg = wrap.querySelector('svg[data-chart="cpu"]');
  const memSvg = wrap.querySelector('svg[data-chart="mem"]');
  const gfxSvg = wrap.querySelector('svg[data-chart="gfx"]');
  const objTotalSvg = wrap.querySelector('svg[data-chart="objects-total"]');
  const objRm = wrap.querySelector('[data-objects-rm]');
  const objFooterRaw = wrap.querySelector('[data-objects-footer]');
  const objMemHint = wrap.querySelector('[data-objects-mem-hint]');
  const objFallbackWrap = wrap.querySelector('[data-objects-fallback-wrap]');
  const objTable = wrap.querySelector('[data-objects-table]');

  if (!(cpuSvg instanceof SVGSVGElement)) {
    rendererWarn('[Remote metrics] Chart template elements missing');
    return;
  }
  if (!(memSvg instanceof SVGSVGElement)) {
    rendererWarn('[Remote metrics] Chart template elements missing');
    return;
  }
  if (!(gfxSvg instanceof SVGSVGElement)) {
    rendererWarn('[Remote metrics] Chart template elements missing');
    return;
  }
  if (!(objTotalSvg instanceof SVGSVGElement)) {
    rendererWarn('[Remote metrics] Chart template elements missing');
    return;
  }
  if (!(objRm instanceof HTMLElement)) {
    rendererWarn('[Remote metrics] Object chart template missing');
    return;
  }
  if (!(objFallbackWrap instanceof HTMLElement)) {
    rendererWarn('[Remote metrics] Chart template elements missing');
    return;
  }

  const chartCpu = cpuSvg;
  const chartMem = memSvg;
  const chartGfx = gfxSvg;
  const chartObjTotal = objTotalSvg;
  const elObjRm = objRm;
  const elObjFooter = objFooterRaw instanceof HTMLElement ? objFooterRaw : null;
  const elObjMemHint = objMemHint instanceof HTMLElement ? objMemHint : null;
  const elObjFallback = objFallbackWrap;
  const elObjTable = objTable instanceof HTMLElement ? objTable : null;

  let ringCpuUser: Array<number | null> = makeRing(ringSlotCount());
  let ringCpuSys: Array<number | null> = makeRing(ringSlotCount());
  let ringMemUsed: Array<number | null> = makeRing(ringSlotCount());
  let ringMemRes: Array<number | null> = makeRing(ringSlotCount());
  let ringMemAnon: Array<number | null> = makeRing(ringSlotCount());
  let ringMemShared: Array<number | null> = makeRing(ringSlotCount());
  let ringMemFile: Array<number | null> = makeRing(ringSlotCount());
  let ringMemSwap: Array<number | null> = makeRing(ringSlotCount());
  let ringGfxTexture: Array<number | null> = makeRing(ringSlotCount());
  let ringGfxSystem: Array<number | null> = makeRing(ringSlotCount());
  /** Texture-memory cap (r2d2-bitmaps `max`) per poll — carried forward like `ringMemLimit`. */
  let ringGfxLimit: Array<number | null> = makeRing(ringSlotCount());
  let ringObjTotal: Array<number | null> = makeRing(ringSlotCount());
  /** Roku OS 15.2+ proc-stat-derived rates (faults per second between samples). */
  let ringFaultsMinorPerSec: Array<number | null> = makeRing(ringSlotCount());
  let ringFaultsMajorPerSec: Array<number | null> = makeRing(ringSlotCount());
  /** Wall ms aligned with each chanperf tick (same length as metric rings). */
  let ringSampleAt: Array<number | null> = makeRing(ringSlotCount());
  /** Full Top-10 breakdown per poll (same length/alignment as `ringSampleAt`) — lets "Export as
   *  JSON/CSV" report every object type's trend over time, not just the latest snapshot. */
  let ringObjectRows: Array<ObjectCountRow[] | null> = makeRing(ringSlotCount());
  /** Per-thread groups per poll (null when the firmware returned none), aligned with `ringSampleAt`. */
  let ringObjectGroups: Array<ObjectCountGroup[] | null> = makeRing(ringSlotCount());
  /** Frame Rate / SceneGraph Nodes / Registry / Rendezvous / Beacons cards (own rings + polling). */
  const extra = createPerfExtraCharts({
    api,
    wrap,
    ringSlotCount,
    ringSampleAt: () => ringSampleAt
  });
  /** JS Heap / JS CPU / JS Allocations (RSG 2.0): own rings at the TypeScript Heap Poll cadence, data pushed from
   *  main's shared inspector session; this loop only keeps its lease in step and hands it the chart frame. */
  const tsCharts = createPerfTsCharts({ wrap, panel, ip: ctx.ip ?? '', serial: ctx.serial, tsSupported: ctx.tsSupported === true, serverUrl: ctx.serverUrl ?? null });
  /** Plugin memory cap (chanperf `memLimitBytes`) per poll — mirrors the carried-forward
   *  `lastChanperfMemLimitBytes` (same value the chart's reference line plots), not raw per-tick
   *  chanperf output, so a transient chanperf gap doesn't punch a null into the exported series. */
  let ringMemLimit: Array<number | null> = makeRing(ringSlotCount());
  /** Estimated total BrightScript object memory (chanperf/app-object-counts `totalBytes`, summed
   *  across ALL object types, not just the Top-10 in `ringObjectRows`) — a distinct figure from
   *  `ringObjTotal` (total object COUNT). */
  let ringObjTotalBytes: Array<number | null> = makeRing(ringSlotCount());

  function rebuildMetricRings(): void {
    const n = ringSlotCount();
    ringCpuUser = resizeRingPreserve(ringCpuUser, n);
    ringCpuSys = resizeRingPreserve(ringCpuSys, n);
    ringMemUsed = resizeRingPreserve(ringMemUsed, n);
    ringMemRes = resizeRingPreserve(ringMemRes, n);
    ringMemAnon = resizeRingPreserve(ringMemAnon, n);
    ringMemShared = resizeRingPreserve(ringMemShared, n);
    ringMemFile = resizeRingPreserve(ringMemFile, n);
    ringMemSwap = resizeRingPreserve(ringMemSwap, n);
    ringGfxTexture = resizeRingPreserve(ringGfxTexture, n);
    ringGfxSystem = resizeRingPreserve(ringGfxSystem, n);
    ringGfxLimit = resizeRingPreserve(ringGfxLimit, n);
    ringObjTotal = resizeRingPreserve(ringObjTotal, n);
    ringFaultsMinorPerSec = resizeRingPreserve(ringFaultsMinorPerSec, n);
    ringFaultsMajorPerSec = resizeRingPreserve(ringFaultsMajorPerSec, n);
    ringSampleAt = resizeRingPreserve(ringSampleAt, n);
    ringObjectRows = resizeRingPreserve(ringObjectRows, n);
    ringObjectGroups = resizeRingPreserve(ringObjectGroups, n);
    extra.resize(n);
    ringMemLimit = resizeRingPreserve(ringMemLimit, n);
    ringObjTotalBytes = resizeRingPreserve(ringObjTotalBytes, n);
  }

  let lastObjectRows: ObjectCountRow[] = [];
  /** Every type from the latest poll (the table view); `lastObjectRows` is its Top 10. */
  let lastObjectAll: ObjectCountRow[] = [];
  let lastObjectTotalBytes: number | null = null;
  /** Wall ms of the poll `lastObjectRows` came from — what the footer's "Updated:" shows. */
  /** Per-thread groups from the latest poll (empty when the firmware returned none). */
  let lastObjectGroups: ObjectCountGroup[] = [];
  /** Latched once a poll carried thread groups — reveals the thread-list button for good. */
  let threadGroupsSeen = false;
  /** The first object-counts poll asks for per-thread groups to learn whether the device (and relay)
   *  deliver them; after that, groups ride along only while the thread list is open or a thread is
   *  selected — they quadruple the response. */
  let threadGroupsProbed = false;
  let lastObjectCountsAppId: string | null = null;

  // ── Objects: thread filter (header list button + slide-in panel) ─────────────────────────
  // The selection lives on the wrap as `data-objects-thread-id` / `-name` — DOM as the single
  // source of truth, same rule as the Count/Memory switch — so the Action Script capture step can
  // clear it (captures are always All threads) and restore it without reaching into this closure.
  const threadBtn = wrap.querySelector('[data-objects-thread-btn]');
  const threadChip = wrap.querySelector('[data-objects-thread-chip]');
  let threadPanel: { el: HTMLElement; cleanup: () => void } | null = null;

  // ── Objects views: Top 10 bars ↔ trend lines ↔ all-types table, the Count / Memory switch and
  // the table's heading sort — shared with the SceneGraph Nodes card (objects-bars.ts); the state
  // lives on the wrap as `data-objects-chart` / `data-objects-table` / `data-objects-sort`.
  const objectsCardEl = wrap.querySelector('[data-perf-chart="objects"]');
  const objectsViews: TypeViewSpec | null = objectsCardEl instanceof HTMLElement
    ? { prefix: 'objects', card: objectsCardEl, wrap, trendAria: S.app.objectsChartTrendAria, barsAria: S.app.objectsChartBarsAria }
    : null;

  /** The Objects header switch's current metric (Count / Memory). */
  function currentObjectsMode(): ObjectsMode {
    return objectsViews ? typeViewMode(objectsViews) : 'count';
  }

  function syncObjectsThreadChrome(threadName: string | null): void {
    if (threadBtn instanceof HTMLButtonElement) {
      const haveRows = lastObjectRows.length > 0;
      // Counts arrived but never a per-thread group: keep the button, disabled, with the reason —
      // a silently missing control reads as a bug (seen with a relay that drops query strings).
      const unavailable = !threadGroupsSeen && haveRows;
      threadBtn.hidden = !threadGroupsSeen && !haveRows;
      threadBtn.disabled = unavailable;
      const title = unavailable
        ? softwareVersionBelow(ctx.softwareVersion, 14, 5)
          ? S.devApp.objectsThreadsNeedOs
          : ctx.isRemote
            ? S.devApp.objectsThreadsNeedRelay
            : S.devApp.objectsThreadsUnavailable
        : S.app.objectsThreadFilterTitle;
      if (threadBtn.title !== title) threadBtn.title = title;
      threadBtn.classList.toggle('is-active', threadName != null);
    }
    if (threadChip instanceof HTMLElement) {
      threadChip.hidden = threadName == null;
      const text = threadName ?? '';
      if (threadChip.textContent !== text) threadChip.textContent = text;
      threadChip.title = text;
    }
    if (threadPanel) renderObjectsThreadPanel(threadPanel.el);
  }

  /** Objects trend series: Top-10-per-poll ring, scoped to the selected thread's group when set. */
  function buildObjectsTrendSeries(rows: ObjectCountRow[], mode: ObjectsMode, threadId: string | null) {
    return buildTrendSeries(
      rows,
      mode,
      (i) => (threadId ? (ringObjectGroups[i]?.find((g) => g.key === threadId)?.rows ?? null) : ringObjectRows[i]),
      ringSampleAt.length
    );
  }

  function threadMetric(mode: ObjectsMode, count: number, bytes: number | null): number {
    return mode === 'memory' ? (bytes ?? 0) : count;
  }

  /** "All" first, then every thread in descending order of the active metric (Count or Memory). */
  function renderObjectsThreadPanel(panel: HTMLElement): void {
    const list = panel.querySelector('[data-thread-list]');
    if (!(list instanceof HTMLElement)) return;
    const mode = currentObjectsMode();
    const memory = mode === 'memory';
    const selId = wrap.dataset.objectsThreadId || '';
    const allMetric = threadMetric(mode, lastNonNull(ringObjTotal) ?? 0, lastObjectTotalBytes);
    const groups = [...lastObjectGroups].sort(
      (a, b) =>
        threadMetric(mode, b.count, b.bytes) - threadMetric(mode, a.count, a.bytes) || a.name.localeCompare(b.name)
    );
    const fmt = (v: number) => (memory ? fmtMemCell(v) : Math.round(v).toLocaleString());
    const pct = (v: number) => (allMetric > 0 ? `${Math.round((100 * v) / allMetric)}%` : '—');
    const countEl = panel.querySelector('[data-thread-count]');
    if (countEl) countEl.textContent = String(groups.length);

    list.innerHTML = '';
    const addItem = (id: string, name: string, idLabel: string | null, value: number, share: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'remote-objects-thread-item';
      b.setAttribute('role', 'option');
      const selected = id === selId;
      b.classList.toggle('is-selected', selected);
      b.classList.toggle('is-all', id === '');
      b.setAttribute('aria-selected', selected ? 'true' : 'false');
      b.dataset.threadId = id;
      b.dataset.threadName = name;
      const nm = document.createElement('span');
      nm.className = 'remote-objects-thread-item-name';
      nm.textContent = name;
      titleWhenTruncated(nm, name);
      if (idLabel) {
        const idEl = document.createElement('span');
        idEl.className = 'remote-objects-thread-item-id';
        idEl.textContent = idLabel;
        nm.appendChild(idEl);
      }
      const val = document.createElement('span');
      val.className = 'remote-objects-thread-item-val';
      val.textContent = fmt(value);
      const sh = document.createElement('span');
      sh.className = 'remote-objects-thread-item-pct';
      sh.textContent = share;
      b.append(nm, val, sh);
      list.appendChild(b);
    };
    addItem('', S.app.objectsThreadAll, null, allMetric, allMetric > 0 ? '100%' : '—');
    for (const g of groups) {
      const v = threadMetric(mode, g.count, g.bytes);
      addItem(g.key, g.name, g.id !== g.name ? g.id : null, v, pct(v));
    }
  }

  function closeObjectsThreadPanel(): void {
    const p = threadPanel;
    if (!p) return;
    threadPanel = null;
    p.cleanup();
    p.el.classList.remove('is-open');
    if (threadBtn instanceof HTMLElement) threadBtn.setAttribute('aria-expanded', 'false');
    // Let the shrink-back transition play before dropping the node (Reduce Motion: ~0ms, still fires).
    const done = () => p.el.remove();
    p.el.addEventListener('transitionend', done, { once: true });
    window.setTimeout(done, 260);
  }

  /** Opening the thread list fetches groups right away instead of waiting for the next tick. */
  async function refreshThreadGroupsNow(): Promise<void> {
    const id = lastObjectCountsAppId;
    if (!id) return;
    try {
      const r = await api.query(`/query/app-object-counts/${encodeURIComponent(id)}${OBJECT_COUNTS_QUERY_SUFFIX}`);
      if (destroyed || !r.success || typeof r.data !== 'string') return;
      const bd = parseObjectCountsBreakdown(r.data);
      threadGroupsProbed = true;
      if (bd.groups) {
        lastObjectGroups = threadIdsReliable ? bd.groups : mergeObjectGroupsByName(bd.groups);
        if (lastObjectGroups.length > 0) threadGroupsSeen = true;
      }
      if (threadPanel) renderObjectsThreadPanel(threadPanel.el);
    } catch {
      /* the next tick retries */
    }
  }

  function openObjectsThreadPanel(opener: HTMLElement): void {
    if (threadPanel) {
      closeObjectsThreadPanel();
      return;
    }
    void refreshThreadGroupsNow();
    const section = opener.closest('.remote-card-objects');
    const header = opener.closest('.remote-card-header');
    if (!(section instanceof HTMLElement)) return;

    const el = document.createElement('div');
    el.className = 'remote-objects-thread-panel';
    el.setAttribute('role', 'listbox');
    el.setAttribute('aria-label', S.app.objectsThreadsPanelTitle);
    el.style.top = `${header instanceof HTMLElement ? header.offsetHeight : 0}px`;
    const head = document.createElement('div');
    head.className = 'remote-objects-thread-panel-head';
    const title = document.createElement('span');
    title.textContent = S.app.objectsThreadsPanelTitle;
    const cnt = document.createElement('span');
    cnt.className = 'remote-objects-thread-panel-count';
    cnt.setAttribute('data-thread-count', '');
    head.append(title, cnt);
    const list = document.createElement('div');
    list.className = 'remote-objects-thread-panel-list';
    list.setAttribute('data-thread-list', '');
    el.append(head, list);
    section.appendChild(el);
    renderObjectsThreadPanel(el);
    // Two frames: paint the translated/transparent start state first, then transition in.
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-open')));
    opener.setAttribute('aria-expanded', 'true');

    const onPick = (e: MouseEvent) => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      const item = t.closest('.remote-objects-thread-item');
      if (!(item instanceof HTMLElement)) return;
      const id = item.dataset.threadId || '';
      if (id) {
        wrap.dataset.objectsThreadId = id;
        wrap.dataset.objectsThreadName = item.dataset.threadName || id;
      } else {
        delete wrap.dataset.objectsThreadId;
        delete wrap.dataset.objectsThreadName;
      }
      closeObjectsThreadPanel();
      opener.focus();
      renderCharts(wrap);
    };
    el.addEventListener('click', onPick);
    const onOutsideMousedown = (e: MouseEvent) => {
      const t = e.target;
      if (t instanceof Node && (el.contains(t) || opener.contains(t))) return;
      closeObjectsThreadPanel();
    };
    document.addEventListener('mousedown', onOutsideMousedown, { capture: true });
    const detachEsc = attachEscToClose(() => {
      closeObjectsThreadPanel();
      opener.focus();
    });
    threadPanel = {
      el,
      cleanup: () => {
        document.removeEventListener('mousedown', onOutsideMousedown, { capture: true });
        detachEsc();
      }
    };
    const selected = el.querySelector('.remote-objects-thread-item.is-selected');
    if (selected instanceof HTMLElement) selected.focus();
  }
  let lastChanperfMemUsed = 0;
  /** Last chanperf-reported plugin memory cap (`total` / `limit`); keeps axis scale stable between polls. */
  let lastChanperfMemLimitBytes: number | null = null;
  /** Last r2d2-bitmaps texture-memory cap (`max`); the Graphics view's reference line and axis top. */
  let lastGfxTextureMaxBytes: number | null = null;
  /** Latched: once a single r2d2-bitmaps query succeeds, reveal the Memory mode-switch and never re-hide it. */
  let graphicsSeen = false;
  /** Most recent r2d2-bitmaps inventory (Bitmaps modal); kept across a transient poll gap rather
   *  than cleared, so a modal left open doesn't flash empty on a single failed sample. */
  let lastBitmaps: R2d2Bitmap[] = [];
  /** Wall ms of the poll that produced `lastBitmaps` — drives the modal's "Updated Xs ago" label. */
  let lastBitmapsUpdatedAt: number | null = null;
  let bitmapsModalHandle: BitmapsModalHandle | null = null;

  /** Latched: once a single chanperf carries `<proc-stat>`, reveal the CPU mode-switch and never re-hide it. */
  let procStatSeen = false;
  /** Previous proc-stat snapshot (for delta-rate computation). */
  let prevProcStat: ProcStatParsed | null = null;
  /** Wall ms when prev proc-stat was sampled — used as elapsed denominator. */
  let prevProcStatSampleMs: number | null = null;
  /** Most recent proc-stat snapshot (for table render). */
  let lastProcStat: ProcStatParsed | null = null;
  /** Wall ms when we first observed the current `starttime` — reset to "now" on respawn. */
  let procStatUptimeAnchorMs: number | null = null;
  /** Pending one-shot row-flicker animation flag for respawn (consumed by the next renderCharts). */
  let pendingRespawnFlicker = false;

  /**
   * Fold a fresh `<proc-stat>` sample into rings + anchor state. Pushes a null onto fault rings
   * when proc-stat is absent or the previous sample is missing (delta unavailable).
   */
  function applyProcStatSample(procStat: ProcStatParsed | null, nowMs: number): void {
    if (!procStat) {
      pushRing(ringFaultsMinorPerSec, null);
      pushRing(ringFaultsMajorPerSec, null);
      /* Do not clear `lastProcStat` — keep the last known table values visible during transient gaps. */
      return;
    }

    procStatSeen = true;

    /* Respawn detection: `starttime` changes only when the channel process restarts. */
    const respawned =
      prevProcStat != null && prevProcStat.starttime !== procStat.starttime;
    if (respawned || procStatUptimeAnchorMs == null) {
      procStatUptimeAnchorMs = nowMs;
      if (respawned) pendingRespawnFlicker = true;
    }

    /* Fault rates: cumulative counters divided by elapsed wall time. */
    let minorRate: number | null = null;
    let majorRate: number | null = null;
    if (
      prevProcStat != null &&
      prevProcStatSampleMs != null &&
      !respawned &&
      nowMs > prevProcStatSampleMs
    ) {
      const dtSec = (nowMs - prevProcStatSampleMs) / 1000;
      if (dtSec > 0) {
        const dMinor = Math.max(0, procStat.minflt - prevProcStat.minflt);
        const dMajor = Math.max(0, procStat.majflt - prevProcStat.majflt);
        minorRate = dMinor / dtSec;
        majorRate = dMajor / dtSec;
      }
    }
    pushRing(ringFaultsMinorPerSec, minorRate);
    pushRing(ringFaultsMajorPerSec, majorRate);

    lastProcStat = procStat;
    prevProcStat = procStat;
    prevProcStatSampleMs = nowMs;
  }

  /** Wall time when this performance session began (Device Performance on); drives ramping chart x-axis span. */
  let chartSessionStartMs: number | null = null;
  let prevConfiguredChartHistoryMs = DEVICE_METRICS_CHART_HISTORY_MS;

  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight = false;
  /** Charts on this device's Device Performance card, in grid order. Only their endpoints are polled. */
  let chartOrder: PerfChartId[] = [...PERF_CHART_IDS];
  /** Per-device setting (layout editor): app beacons drawn as markers on every time chart. On
   *  until the user turns it off — like the chart set, the default is "everything". */
  let beaconMarkers = true;
  let failStreak = 0;
  const activeApp = activeAppPollerFor(panel, api);
  /** Consecutive polls with any metrics error (full or partial). The first one right after Device
   *  Performance is turned on, or as the app exits, is transient — toast from the second one on. */
  let errStreak = 0;
  /** Consecutive polls without a BrightScript object breakdown; the "check Network Access" advice
   *  waits for a few of them so a cold start or an app exit shows "waiting" instead. */
  let objectsMissStreak = 0;
  let destroyed = false;
  /** Dedupe toasts while the same metrics error repeats on every poll. */
  let lastMetricsErrorToast: string | null = null;

  function clearTimer(): void {
    if (timer != null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function isPerformanceLayout(): boolean {
    if (destroyed) return false;
    return wrap.getAttribute('data-remote-layout') === 'performance';
  }

  /** `null` until first `dev-app-active-polled` so we do not treat “unknown” as backgrounded. */
  /** True while the monitored app (`monitorAppId`) is the foreground app — the Dev App by default. */
  let devAppForeground: boolean | null = null;
  /** The app the charts follow: `dev`, or an installed app id (the device answers for store / beta
   *  apps only when it is keyed with the developer key that signed them). Per-device setting. */
  let monitorAppId = 'dev';
  let installedApps: Array<{ id: string; name: string }> | null = null;
  const monitoredAppName = (): string =>
    monitorAppId === 'dev' ? '' : (installedApps?.find((a) => a.id === monitorAppId)?.name ?? monitorAppId);
  const pausedText = (): string => (monitorAppId === 'dev' ? S.devApp.perfEmptyBackground : S.devApp.perfEmptyBackgroundApp(monitoredAppName()));
  /** Foreground state of the monitored app from one active-app reading. */
  const monitoredForeground = (r: { active: boolean; appId?: string | null }): boolean =>
    monitorAppId === 'dev' ? r.active : (r.appId ?? null) === monitorAppId;

  /** `applyConnectionGating` (renderer/app.ts) stamps this once the device-offline banner is
   *  showing — no point retrying (or toasting about) a metrics query against a device the
   *  connection-check loop has already confirmed is unreachable. */
  function isDeviceKnownOffline(): boolean {
    return panel.dataset.deviceOffline === 'true';
  }

  function shouldPoll(): boolean {
    if (destroyed || !developerEnabled || isDeviceKnownOffline()) return false;
    return isPerformanceLayout() && devAppForeground === true;
  }

  /** Avoid toast spam for a device the user is not currently viewing. Polling still runs in the background. */
  function shouldSurfaceMetricsToasts(): boolean {
    if (!shouldPoll()) return false;
    if (document.visibilityState === 'hidden') return false;
    if (!panel.classList.contains('active')) return false;
    return true;
  }

  /** Raw Node connect errors ("connect EHOSTDOWN 1.2.3.4:8060 - Local (1.2.3.5:49978)") embed a
   *  fresh ephemeral source port on every single retry, so the same underlying failure never
   *  string-matches the previous one and the dedup below never engages. Strip it before comparing. */
  function normalizeMetricsErrorForDedupe(msg: string): string {
    return msg.replace(/Local \([^)]*\)/g, 'Local (…)');
  }

  function setError(msg: string | null | undefined): void {
    if (msg == null || msg === '') {
      lastMetricsErrorToast = null;
      return;
    }
    if (!shouldSurfaceMetricsToasts()) return;
    const normalized = normalizeMetricsErrorForDedupe(msg);
    if (normalized !== lastMetricsErrorToast) {
      lastMetricsErrorToast = normalized;
      showToast(msg, 'error', undefined, panel);
    }
  }

  function computeChartFrameTiming(): {
    nowMs: number;
    historyMs: number;
    maxSampleGapMs: number;
  } {
    const nowMs = Date.now();
    /* One place for session anchor (also used by header sparklines via this helper). */
    if (
      wrap.getAttribute('data-remote-layout') === 'performance' &&
      chartSessionStartMs == null &&
      devAppForeground === true
    ) {
      chartSessionStartMs = nowMs;
    }
    const configuredHistoryMs =
      typeof DEVICE_METRICS_CHART_HISTORY_MS === 'number' &&
      Number.isFinite(DEVICE_METRICS_CHART_HISTORY_MS) &&
      DEVICE_METRICS_CHART_HISTORY_MS > 0
        ? DEVICE_METRICS_CHART_HISTORY_MS
        : MIN_CHART_DISPLAY_HISTORY_MS;
    if (configuredHistoryMs !== prevConfiguredChartHistoryMs) {
      prevConfiguredChartHistoryMs = configuredHistoryMs;
      chartSessionStartMs = nowMs;
    }
    const historyMs = effectiveChartDisplayHistoryMs(
      configuredHistoryMs,
      chartSessionStartMs,
      nowMs
    );
    const maxSampleGapMs = Math.max(30_000, DEVICE_METRICS_SAMPLE_INTERVAL_MS * 8);
    return { nowMs, historyMs, maxSampleGapMs };
  }

  /** The header strip's tiles: the first three charts of the card's own order, skipping Beacons
   *  (timestamped events, not a series). Three is the slot count in the markup. */
  function stripChartIds(): PerfChartId[] {
    // Beacons have no series; the Hermes cards sample on their own clock (TypeScript Heap Poll) — neither tiles.
    return chartOrder.filter((id) => id !== 'beacons' && !isRsgPerfChartId(id)).slice(0, 3);
  }

  type StripSeries = { id: string; color: string; values: Array<number | null>; yConstant?: number };
  /** Latest value + sparkline inputs for one strip tile. Peaks size the axis so a flat line never
   *  pins to the top; counts round up to a friendly ceiling the way the Objects card does. */
  function stripTile(id: PerfChartId, x: ExtraRingsSnapshot | null): { label: string; value: string; series: StripSeries[]; yMax: number } {
    const peak = (...rings: Array<Array<number | null>>) => maxFiniteAcross(...rings) ?? 0;
    const countCeiling = (p: number, floor: number) => (p > 0 ? Math.max(floor, Math.ceil((p * 1.12 + floor / 2) / floor) * floor) : floor);
    switch (id) {
      case 'cpu': {
        const tot = ringCpuUser.map((u, i) => {
          const s = ringCpuSys[i];
          if (u == null || s == null) return null;
          return Math.min(100, u + s);
        });
        const last = lastNonNull(tot);
        return { label: S.app.perfCpu, value: last != null ? `${last.toFixed(1)}%` : '—', series: [{ id: 'tot', color: COL_CPU_TOTAL, values: tot }], yMax: 100 };
      }
      case 'memory': {
        const memModeRaw = wrap.querySelector('.remote-mem-mode-btn.is-active')?.getAttribute('data-mem-mode');
        const memMode: MemMode = graphicsSeen && memModeRaw === 'graphics' ? 'graphics' : 'system';
        const used = memMode === 'graphics' ? ringGfxTexture : ringMemUsed;
        const limit = memMode === 'graphics' ? lastGfxTextureMaxBytes : lastChanperfMemLimitBytes;
        const limitLine: StripSeries[] = limit != null && Number.isFinite(limit) && limit > 0 ? [{ id: 'lim', color: 'rgba(226, 232, 240, 0.72)', values: [], yConstant: limit }] : [];
        const peakBytes = memMode === 'graphics' ? maxFiniteAcross(ringGfxTexture, ringGfxSystem) : maxFiniteAcross(ringMemUsed, ringMemRes, ringMemAnon, ringMemShared, ringMemFile, ringMemSwap);
        const last = lastNonNull(used);
        return {
          label: S.app.perfMem,
          value: last != null ? fmtMb(last) : '—',
          series: [{ id: 'used', color: memMode === 'graphics' ? COL_GFX_TEXTURE : COL_MEM_USED, values: used }, ...limitLine],
          yMax: memChartYAxisMaxBytes({ peakSampleBytes: peakBytes, chanperfLimitBytes: limit })
        };
      }
      case 'objects': {
        const last = lastNonNull(ringObjTotal);
        let value = '—';
        if (currentObjectsMode() === 'memory' && lastObjectTotalBytes != null && lastObjectTotalBytes > 0) value = fmtMemCell(lastObjectTotalBytes);
        else if (last != null) value = String(Math.round(last));
        return { label: S.app.perfObj, value, series: [{ id: 'tot', color: '#fbbf24', values: ringObjTotal }], yMax: countCeiling(peak(ringObjTotal), 100) };
      }
      case 'fps': {
        const vals = x?.fps ?? [];
        const last = lastNonNull(vals);
        return { label: S.app.perfFps, value: last != null ? String(Math.round(last)) : '—', series: [{ id: 'fps', color: EXTRA_SPARK_COLORS.fps, values: vals }], yMax: Math.max(60, Math.ceil(peak(vals) * 1.1 / 10) * 10) };
      }
      case 'sgnodes': {
        const vals = x?.sgTotal ?? [];
        const last = lastNonNull(vals);
        return { label: S.app.perfNodes, value: last != null ? Math.round(last).toLocaleString() : '—', series: [{ id: 'sg', color: EXTRA_SPARK_COLORS.sgnodes, values: vals }], yMax: countCeiling(peak(vals), 100) };
      }
      case 'registry': {
        const used = x?.regUsed ?? [];
        const lastUsed = lastNonNull(used);
        const lastMax = lastNonNull(x?.regMax ?? []);
        const value = lastUsed == null ? '—' : lastMax != null && lastMax > 0 ? `${Math.round((lastUsed / lastMax) * 100)}%` : `${(lastUsed / 1024).toFixed(1)} KB`;
        const limitLine: StripSeries[] = lastMax != null && lastMax > 0 ? [{ id: 'lim', color: 'rgba(226, 232, 240, 0.72)', values: [], yConstant: lastMax }] : [];
        return { label: S.app.perfReg, value, series: [{ id: 'used', color: EXTRA_SPARK_COLORS.registry, values: used }, ...limitLine], yMax: Math.max(lastMax ?? 0, peak(used) * 1.05, 1) };
      }
      default: {
        const vals = x?.rdvCount ?? [];
        const last = lastNonNull(vals);
        return { label: S.app.perfRdv, value: last != null ? String(Math.round(last)) : '—', series: [{ id: 'rdv', color: EXTRA_SPARK_COLORS.rendezvous, values: vals }], yMax: Math.max(5, Math.ceil(peak(vals) * 1.2)) };
      }
    }
  }

  /**
   * Header mini-panel: when Device Performance is on, show on non-Remote inner tabs only
   * (Remote already has the full card set; no duplicate summary there).
   */
  function syncDevicePanelPerfStrip(): void {
    const aside = panel.querySelector('[data-device-panel-perf-wrap]');
    if (!(aside instanceof HTMLElement)) return;
    const btn = panel.querySelector('[data-device-panel-perf-btn]');
    const liveRow = panel.querySelector('[data-perf-strip-live]');
    const pausedEl = panel.querySelector('[data-perf-strip-paused]');

    /* Same as "Show Device Performance" on: solo layout means strip stays hidden. */
    const performanceOn = wrap.getAttribute('data-remote-layout') === 'performance';
    if (!performanceOn) {
      aside.hidden = true;
      return;
    }

    const activeInner =
      panel.querySelector('.inner-tab.active')?.getAttribute('data-inner-tab') ?? '';
    if (activeInner === 'remote') {
      aside.hidden = true;
      return;
    }

    aside.hidden = false;

    const sampling = devAppForeground === true;
    if (!(liveRow instanceof HTMLElement) || !(pausedEl instanceof HTMLElement)) {
      aside.hidden = true;
      return;
    }

    /* Paused state is shown by `.device-panel-paused-nav` (warning + Launch/Sideload). */
    if (!sampling) {
      aside.hidden = true;
      return;
    }

    liveRow.hidden = false;
    pausedEl.hidden = true;

    const frame = computeChartFrameTiming();
    const ids = stripChartIds();
    const x = ids.some(isExtraChartId) ? extra.snapshot() : null;
    panel.querySelectorAll<HTMLElement>('[data-strip-slot]').forEach((item, i) => {
      const id = ids[i];
      item.hidden = !id;
      if (!id) return;
      const tile = stripTile(id, x);
      const lbl = item.querySelector('[data-strip-lbl]');
      const val = item.querySelector('[data-strip-val]');
      if (lbl) lbl.textContent = tile.label;
      if (val) val.textContent = tile.value;
      const svg = item.querySelector('[data-strip-spark]');
      if (svg instanceof SVGSVGElement) {
        drawSparklineTimeseries(svg, {
          series: tile.series,
          yMin: 0,
          yMax: tile.yMax,
          sampleAt: ringSampleAt,
          historyMs: frame.historyMs,
          nowMs: frame.nowMs,
          maxSampleGapMs: frame.maxSampleGapMs
        });
      }
    });

    if (btn instanceof HTMLButtonElement) {
      btn.title = S.devApp.latestDevicePerfTitle;
    }
  }

  /**
   * Build a `<proc-stat>`-backed panel that replaces the CPU chart in `process` mode.
   * Layout is a vertical stack: a centered info table on top (state, uptime, CPU
   * times, clock tick rate) sized to its own content, then a 2-column faults row
   * below (Minor / Major) with tall sparklines filling the remaining height.
   */
  function renderCpuProcessTable(
    tableEl: HTMLElement,
    frame: { nowMs: number; historyMs: number; maxSampleGapMs: number }
  ): void {
    tableEl.innerHTML = '';
    const ps = lastProcStat;
    if (!ps) {
      const empty = document.createElement('div');
      empty.className = 'remote-cpu-process-row';
      const lab = document.createElement('span');
      lab.className = 'remote-cpu-process-label';
      lab.textContent = S.devApp.processLabel;
      const val = document.createElement('span');
      val.className = 'remote-cpu-process-value';
      val.textContent = S.devApp.waitingForProcStat;
      empty.appendChild(lab);
      empty.appendChild(val);
      tableEl.appendChild(empty);
      return;
    }

    const clk = ps.clkTck > 0 ? ps.clkTck : 100;
    const userSec = ps.utime / clk;
    const sysSec = ps.stime / clk;
    const lastUserPct = lastNonNull(ringCpuUser) ?? null;
    const lastSysPct = lastNonNull(ringCpuSys) ?? null;
    const lastMinorRate = lastNonNull(ringFaultsMinorPerSec) ?? null;
    const lastMajorRate = lastNonNull(ringFaultsMajorPerSec) ?? null;
    const uptimeSec =
      procStatUptimeAnchorMs != null
        ? Math.max(0, (frame.nowMs - procStatUptimeAnchorMs) / 1000)
        : 0;

    const flickerUptime = pendingRespawnFlicker;
    pendingRespawnFlicker = false;

    const infoBlock = document.createElement('div');
    infoBlock.className = 'remote-cpu-process-info';
    const faultsBlock = document.createElement('div');
    faultsBlock.className = 'remote-cpu-process-faults';
    tableEl.appendChild(infoBlock);
    tableEl.appendChild(faultsBlock);

    const addInfoRow = (
      label: string,
      value: string,
      opts?: {
        valueSecondary?: string;
        leftDotClass?: 'green' | 'amber' | 'red' | 'neutral';
        flicker?: boolean;
      }
    ): void => {
      const row = document.createElement('div');
      row.className = 'remote-cpu-process-row motion-keep';
      if (opts?.flicker) row.classList.add('remote-cpu-process-row--uptime-flicker');

      const lab = document.createElement('span');
      lab.className = 'remote-cpu-process-label';
      if (opts?.leftDotClass) {
        const dot = document.createElement('span');
        dot.className = `remote-cpu-process-state-dot remote-cpu-process-state-dot--${opts.leftDotClass}`;
        lab.appendChild(dot);
      }
      const text = document.createElement('span');
      text.className = 'remote-cpu-process-label-text';
      text.textContent = label;
      lab.appendChild(text);

      const val = document.createElement('span');
      val.className = 'remote-cpu-process-value';
      val.textContent = value;
      if (opts?.valueSecondary) {
        const sec = document.createElement('span');
        sec.className = 'remote-cpu-process-value-secondary';
        sec.textContent = opts.valueSecondary;
        val.appendChild(sec);
      }

      row.appendChild(lab);
      row.appendChild(val);
      infoBlock.appendChild(row);
    };

    const addFaultCard = (
      label: string,
      value: string,
      opts: {
        valueSecondary?: string;
        sparkRing: Array<number | null>;
        sparkColor: string;
        majorActive?: boolean;
      }
    ): void => {
      const card = document.createElement('div');
      card.className = 'remote-cpu-process-fault-card';
      if (opts.majorActive) card.classList.add('remote-cpu-process-fault-card--major-active');

      const header = document.createElement('div');
      header.className = 'remote-cpu-process-fault-card-header';

      const lab = document.createElement('span');
      lab.className = 'remote-cpu-process-label';
      lab.textContent = label;

      const val = document.createElement('span');
      val.className = 'remote-cpu-process-value';
      val.textContent = value;
      if (opts.valueSecondary) {
        const sec = document.createElement('span');
        sec.className = 'remote-cpu-process-value-secondary';
        sec.textContent = opts.valueSecondary;
        val.appendChild(sec);
      }

      header.appendChild(lab);
      header.appendChild(val);

      const sparkWrap = document.createElement('div');
      sparkWrap.className = 'remote-cpu-process-fault-spark-wrap';
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGSVGElement;
      svg.classList.add('remote-cpu-process-fault-spark');
      sparkWrap.appendChild(svg);

      card.appendChild(header);
      card.appendChild(sparkWrap);
      faultsBlock.appendChild(card);

      // Must be connected to the document before drawing — `drawSparklineTimeseries`
      // bails out via `isSvgRenderable()` (checks `svg.isConnected`) on a detached node.
      const peak = opts.sparkRing.reduce<number>(
        (m, v) => (v != null && Number.isFinite(v) && v > m ? v : m),
        0
      );
      drawSparklineTimeseries(svg, {
        series: [{ id: 'r', color: opts.sparkColor, values: opts.sparkRing }],
        yMin: 0,
        yMax: Math.max(1, peak * 1.12),
        sampleAt: ringSampleAt,
        historyMs: frame.historyMs,
        nowMs: frame.nowMs,
        maxSampleGapMs: frame.maxSampleGapMs
      });
    };

    addInfoRow(S.devApp.stateFieldLabel, stateToLabel(ps.state), {
      leftDotClass: stateToClass(ps.state),
      valueSecondary: `(${ps.state})`
    });

    addInfoRow(
      S.devApp.channelUptime,
      S.devApp.stableFor(formatSecondsCompact(uptimeSec)),
      {
        valueSecondary: S.devApp.sinceFirstObserved,
        flicker: flickerUptime
      }
    );

    addInfoRow(S.devApp.userCpuTime, `${userSec.toFixed(2)} s`, {
      valueSecondary: lastUserPct != null ? `· ${lastUserPct.toFixed(1)}%` : undefined
    });
    addInfoRow(S.devApp.kernelCpuTime, `${sysSec.toFixed(2)} s`, {
      valueSecondary: lastSysPct != null ? `· ${lastSysPct.toFixed(1)}%` : undefined
    });

    if (ps.cutime > 0 || ps.cstime > 0) {
      const cUserSec = ps.cutime / clk;
      const cSysSec = ps.cstime / clk;
      addInfoRow(S.devApp.childCpuTime, `${(cUserSec + cSysSec).toFixed(2)} s`, {
        valueSecondary: S.devApp.childCpuTimeSecondary(cUserSec.toFixed(2), cSysSec.toFixed(2))
      });
    }
    if (ps.cminflt > 0 || ps.cmajflt > 0) {
      addInfoRow(
        S.devApp.childFaults,
        `${ps.cminflt.toLocaleString()} / ${ps.cmajflt.toLocaleString()}`,
        { valueSecondary: S.devApp.minorMajor }
      );
    }

    addInfoRow(S.devApp.clockTickRate, `${clk} Hz`);

    addFaultCard(S.devApp.minorFaults, ps.minflt.toLocaleString(), {
      valueSecondary: `· ${formatRate(lastMinorRate ?? 0)}`,
      sparkRing: ringFaultsMinorPerSec,
      sparkColor: COL_FAULTS_MINOR
    });
    const majorActive = (lastMajorRate ?? 0) > 0;
    addFaultCard(S.devApp.majorFaults, ps.majflt.toLocaleString(), {
      valueSecondary: `· ${formatRate(lastMajorRate ?? 0)}${majorActive ? '' : ' ✓'}`,
      sparkRing: ringFaultsMajorPerSec,
      sparkColor: COL_FAULTS_MAJOR,
      majorActive
    });
  }

  function renderCpuPercentChart(
    frame: { nowMs: number; historyMs: number; maxSampleGapMs: number }
  ): void {
    const { nowMs, historyMs, maxSampleGapMs } = frame;
    const cpuTotalRing = ringCpuUser.map((u, i) => {
      const s = ringCpuSys[i];
      if (u == null || s == null) return null;
      return Math.min(100, u + s);
    });
    drawTimeseriesChart(chartCpu, {
      series: [
        { id: 'tot', color: COL_CPU_TOTAL, values: cpuTotalRing },
        { id: 'usr', color: COL_CPU_USER, values: ringCpuUser },
        { id: 'sys', color: COL_CPU_SYS, values: ringCpuSys }
      ],
      yMin: 0,
      yMax: 100,
      yTickCount: 5,
      yFormat: (n) => `${Math.round(n)}%`,
      sampleAt: ringSampleAt,
      historyMs,
      nowMs,
      maxSampleGapMs,
      events: extra.chartEvents(),
      hover: {
        seriesLabels: { tot: S.devApp.hoverTotal, usr: S.devApp.hoverUser, sys: S.devApp.hoverKernel }
      }
    });
  }

  function renderCharts(root: HTMLElement): void {
    if (wrap.getAttribute('data-remote-layout') !== 'performance') {
      syncDevicePanelPerfStrip();
      return;
    }

    const { nowMs, historyMs, maxSampleGapMs } = computeChartFrameTiming();
    extra.render({ nowMs, historyMs, maxSampleGapMs, foreground: devAppForeground, pausedText: pausedText() });
    tsCharts.render({ nowMs, historyMs, maxSampleGapMs, foreground: devAppForeground, pausedText: pausedText(), events: extra.chartEvents() });

    const perfUpdated = root.querySelector('[data-perf-updated]');
    if (perfUpdated instanceof HTMLElement) {
      const lastAt = lastNonNull(ringSampleAt);
      const text =
        lastAt != null
          ? S.devApp.updatedAt(formatClockTime(lastAt))
          : '';
      if (perfUpdated.textContent !== text) perfUpdated.textContent = text;
    }

    /* CPU mode-switch visibility tracks `procStatSeen` — never hides once revealed. */
    const cpuModeWrap = root.querySelector('[data-cpu-mode-switch-wrap]');
    if (cpuModeWrap instanceof HTMLElement) {
      cpuModeWrap.hidden = !procStatSeen;
    }
    /* Read CPU mode from the DOM (single source of truth) so any toggler — click handler
     * or Action Script capture's `setCpuModeUi` — flips the visible panel consistently.
     * If proc-stat regressed (older firmware after a reconnect) force percent mode so the
     * table can't show empty. */
    const cpuModeRaw = root
      .querySelector('.remote-cpu-mode-btn.is-active')
      ?.getAttribute('data-cpu-mode');
    const requestedCpuMode: CpuMode = cpuModeRaw === 'process' ? 'process' : 'percent';
    const effectiveCpuMode: CpuMode = procStatSeen ? requestedCpuMode : 'percent';
    const cpuChartWrap = root.querySelector('[data-cpu-chart-wrap]');
    const cpuProcessTable = root.querySelector('[data-cpu-process-table]');
    const cpuLegend = root.querySelector('[data-legend="cpu"]');
    if (cpuChartWrap instanceof HTMLElement) {
      cpuChartWrap.hidden = effectiveCpuMode !== 'percent';
    }
    if (cpuProcessTable instanceof HTMLElement) {
      cpuProcessTable.hidden = effectiveCpuMode !== 'process';
    }

    /* Total/User/Kernel % legend reflects the same `ringCpuUser`/`ringCpuSys` samples the poll
     * loop keeps updating regardless of UI mode, so it stays visible (and current) in both the
     * percent-chart and process-table views — not just recomputed inside renderCpuPercentChart. */
    if (cpuLegend instanceof HTMLElement) {
      const lastU = lastNonNull(ringCpuUser);
      const lastS = lastNonNull(ringCpuSys);
      const lastT =
        lastU != null && lastS != null
          ? Math.min(100, lastU + lastS)
          : lastU != null || lastS != null
            ? Math.min(100, (lastU ?? 0) + (lastS ?? 0))
            : null;
      setLegendMetric(root, '[data-legend="cpu"]', 'cpu-total', lastT != null ? `${lastT.toFixed(1)}%` : '—');
      setLegendMetric(root, '[data-legend="cpu"]', 'cpu-user', lastU != null ? `${lastU.toFixed(1)}%` : '—');
      setLegendMetric(root, '[data-legend="cpu"]', 'cpu-sys', lastS != null ? `${lastS.toFixed(1)}%` : '—');
    }

    if (effectiveCpuMode === 'process' && cpuProcessTable instanceof HTMLElement) {
      renderCpuProcessTable(cpuProcessTable, { nowMs, historyMs, maxSampleGapMs });
    } else {
      renderCpuPercentChart({ nowMs, historyMs, maxSampleGapMs });
    }

    /* Memory mode-switch visibility tracks `graphicsSeen` — never hides once revealed. */
    const memModeWrap = root.querySelector('[data-mem-mode-switch-wrap]');
    if (memModeWrap instanceof HTMLElement) {
      memModeWrap.hidden = !graphicsSeen;
    }
    /* Read mem mode from the DOM (single source of truth), same rule as CPU/Objects. */
    const memModeRaw = root
      .querySelector('.remote-mem-mode-btn.is-active')
      ?.getAttribute('data-mem-mode');
    const requestedMemMode: MemMode = memModeRaw === 'graphics' ? 'graphics' : 'system';
    const effectiveMemMode: MemMode = graphicsSeen ? requestedMemMode : 'system';
    const memChartWrap = root.querySelector('[data-mem-chart-wrap]');
    const gfxChartWrap = root.querySelector('[data-gfx-chart-wrap]');
    const memLegend = root.querySelector('[data-legend="mem"]');
    const gfxLegend = root.querySelector('[data-legend="gfx"]');
    const bitmapsBtnEl = root.querySelector('[data-mem-bitmaps-btn]');
    if (memChartWrap instanceof HTMLElement) memChartWrap.hidden = effectiveMemMode !== 'system';
    if (gfxChartWrap instanceof HTMLElement) gfxChartWrap.hidden = effectiveMemMode !== 'graphics';
    if (memLegend instanceof HTMLElement) memLegend.hidden = effectiveMemMode !== 'system';
    if (gfxLegend instanceof HTMLElement) gfxLegend.hidden = effectiveMemMode !== 'graphics';
    /* Bitmaps only exist in Graphics mode — show the button only while that tab is active
     * (unlike the mode switch itself, this one CAN re-hide). */
    if (bitmapsBtnEl instanceof HTMLElement) bitmapsBtnEl.hidden = effectiveMemMode !== 'graphics';

    if (effectiveMemMode === 'system') {
      const lastUsed = lastNonNull(ringMemUsed);
      const lastRes = lastNonNull(ringMemRes);
      const lastAnon = lastNonNull(ringMemAnon);
      const lastShared = lastNonNull(ringMemShared);
      const lastFile = lastNonNull(ringMemFile);
      const lastSwap = lastNonNull(ringMemSwap);
      setLegendMetric(root, '[data-legend="mem"]', 'mem-used', lastUsed != null ? fmtMb(lastUsed) : '—');
      setLegendMetric(root, '[data-legend="mem"]', 'mem-res', lastRes != null ? fmtMb(lastRes) : '—');
      setLegendMetric(root, '[data-legend="mem"]', 'mem-anon', lastAnon != null ? fmtMb(lastAnon) : '—');
      setLegendMetric(root, '[data-legend="mem"]', 'mem-shared', lastShared != null ? fmtMb(lastShared) : '—');
      setLegendMetric(root, '[data-legend="mem"]', 'mem-file', lastFile != null ? fmtMb(lastFile) : '—');
      setLegendMetric(root, '[data-legend="mem"]', 'mem-swap', lastSwap != null ? fmtMb(lastSwap) : '—');

      const peakMem = maxFiniteAcross(ringMemUsed, ringMemRes, ringMemAnon, ringMemShared, ringMemFile, ringMemSwap);
      const memYMax = memChartYAxisMaxBytes({
        peakSampleBytes: peakMem,
        chanperfLimitBytes: lastChanperfMemLimitBytes
      });
      const memLimitBytes =
        lastChanperfMemLimitBytes != null &&
        Number.isFinite(lastChanperfMemLimitBytes) &&
        lastChanperfMemLimitBytes > 0
          ? lastChanperfMemLimitBytes
          : null;
      setLegendMetric(
        root,
        '[data-legend="mem"]',
        'mem-limit',
        memLimitBytes != null ? fmtMb(memLimitBytes) : '—'
      );
      const memSeriesBase = [
        { id: 'used', color: COL_MEM_USED, values: ringMemUsed },
        { id: 'res', color: COL_MEM_RES, values: ringMemRes },
        { id: 'anon', color: COL_MEM_ANON, values: ringMemAnon },
        { id: 'sh', color: COL_MEM_SHARED, values: ringMemShared },
        { id: 'file', color: COL_MEM_FILE, values: ringMemFile },
        { id: 'swap', color: COL_MEM_SWAP, values: ringMemSwap }
      ];
      const memSeriesForChart =
        memLimitBytes != null
          ? [
              ...memSeriesBase,
              {
                id: 'lim',
                color: 'rgba(226, 232, 240, 0.82)',
                values: [] as Array<number | null>,
                yConstant: memLimitBytes
              }
            ]
          : memSeriesBase;
      drawTimeseriesChart(chartMem, {
        series: memSeriesForChart,
        yMin: 0,
        yMax: memYMax,
        yTickCount: 5,
        yFormat: (n) => `${(n / (1024 * 1024)).toFixed(0)}`,
        sampleAt: ringSampleAt,
        historyMs,
        nowMs,
        maxSampleGapMs,
        events: extra.chartEvents(),
        hover: {
          seriesLabels: {
            used: S.devApp.hoverUsed,
            res: S.devApp.hoverResident,
            anon: S.devApp.hoverAnonymous,
            sh: S.devApp.hoverShared,
            file: S.devApp.hoverFile,
            swap: S.devApp.hoverSwap,
            lim: S.devApp.hoverLimit
          }
        }
      });
    } else {
      const lastTexture = lastNonNull(ringGfxTexture);
      const lastGfxSystem = lastNonNull(ringGfxSystem);
      const gfxLimitBytes =
        lastGfxTextureMaxBytes != null && Number.isFinite(lastGfxTextureMaxBytes) && lastGfxTextureMaxBytes > 0
          ? lastGfxTextureMaxBytes
          : null;
      setLegendMetric(root, '[data-legend="gfx"]', 'gfx-texture', lastTexture != null ? fmtMb(lastTexture) : '—');
      setLegendMetric(root, '[data-legend="gfx"]', 'gfx-system', lastGfxSystem != null ? fmtMb(lastGfxSystem) : '—');
      setLegendMetric(root, '[data-legend="gfx"]', 'gfx-limit', gfxLimitBytes != null ? fmtMb(gfxLimitBytes) : '—');

      const peakGfx = maxFiniteAcross(ringGfxTexture, ringGfxSystem);
      const gfxYMax = memChartYAxisMaxBytes({ peakSampleBytes: peakGfx, chanperfLimitBytes: gfxLimitBytes });
      const gfxSeriesBase = [
        { id: 'texture', color: COL_GFX_TEXTURE, values: ringGfxTexture },
        { id: 'system', color: COL_GFX_SYSTEM, values: ringGfxSystem }
      ];
      drawTimeseriesChart(chartGfx, {
        series:
          gfxLimitBytes != null
            ? [
                ...gfxSeriesBase,
                {
                  id: 'lim',
                  color: 'rgba(226, 232, 240, 0.82)',
                  values: [] as Array<number | null>,
                  yConstant: gfxLimitBytes
                }
              ]
            : gfxSeriesBase,
        yMin: 0,
        yMax: gfxYMax,
        yTickCount: 5,
        yFormat: (n) => `${(n / (1024 * 1024)).toFixed(0)}`,
        sampleAt: ringSampleAt,
        historyMs,
        nowMs,
        maxSampleGapMs,
        events: extra.chartEvents(),
        hover: {
          seriesLabels: {
            texture: S.devApp.hoverTexture,
            system: S.devApp.hoverGfxSystem,
            lim: S.devApp.hoverLimit
          }
        }
      });
    }

    const totalLast = lastNonNull(ringObjTotal);

    const objectsMode = currentObjectsMode();

    // Thread filter: scope rows + totals to the selected group. A selected thread that stopped
    // reporting (the Task finished — or was re-run under a new id) keeps the header and shows an
    // empty state instead of silently snapping back to All.
    const selThreadId = root.dataset.objectsThreadId || null;
    const selThreadName = root.dataset.objectsThreadName || selThreadId || '';
    const selGroup = selThreadId ? (lastObjectGroups.find((g) => g.key === selThreadId) ?? null) : null;
    const threadGone = selThreadId != null && selGroup == null && lastObjectRows.length > 0;
    const viewRows = selGroup ? selGroup.rows : lastObjectRows;
    const viewAll = selGroup ? selGroup.allRows : lastObjectAll;
    const viewTotal = selGroup ? selGroup.count : (totalLast ?? 0);
    const viewBytes = selGroup ? selGroup.bytes : lastObjectTotalBytes;
    syncObjectsThreadChrome(selThreadId ? selThreadName : null);
    const trendMode = root.dataset.objectsChart === 'trend';
    const tableMode = root.dataset.objectsTable != null && elObjTable != null;
    if (objectsViews) syncTypeViewChrome(objectsViews, trendMode, tableMode);

    const hasBreakdown = !threadGone && viewRows.length > 0;
    const objEls: TypeViewEls = { rm: elObjRm, footer: elObjFooter, fallback: elObjFallback, table: elObjTable, memHint: elObjMemHint };
    if (hasBreakdown) {
      const view: TypeView = tableMode ? 'table' : trendMode ? 'trend' : 'bars';
      renderTypeView(
        view,
        objEls,
        {
          rows: viewRows,
          allRows: viewAll,
          total: viewTotal,
          bytes: viewBytes,
          channelMemBytes: lastChanperfMemUsed,
          mode: objectsMode,
          sort: readSort(root.dataset.objectsSort, OBJ_TABLE_SORT_KEYS, [objectsMode, 'desc']),
          totalLabel: S.devApp.totalBrightScriptObjects
        },
        () => {
          // Trend lines reuse the total-only SVG.
          const memory = objectsMode === 'memory';
          const { series, labels, peak } = buildObjectsTrendSeries(viewRows, objectsMode, selThreadId);
          if (elObjFooter) renderTrendLegend(elObjFooter, series, labels);
          drawTimeseriesChart(chartObjTotal, {
            series,
            yMin: 0,
            yMax: niceAxisMax(Math.max(1, peak)),
            yTickCount: 4,
            yFormat: (n) => formatAxisTick(n, memory),
            sampleAt: ringSampleAt,
            historyMs,
            nowMs,
            maxSampleGapMs,
            events: extra.chartEvents(),
            hover: { seriesLabels: labels }
          });
        }
      );
    } else if (!threadGone && (totalLast ?? 0) > 0) {
      // Hide the rows host, don't just empty it: it is `flex: 1` like the fallback wrap, so left in
      // the flow it kept half the body and the total-only chart drew at half height (seen when the
      // device drops offline and the breakdown goes away while the total ring still has samples).
      clearTypeViews(objEls);
      elObjRm.hidden = true;
      elObjFallback.hidden = false;
      const maxO = ringObjTotal.reduce<number>((m, v) => (v != null && v > m ? v : m), 0);
      const yMaxObj = Math.max(100, Math.ceil((maxO * 1.12 + 50) / 100) * 100);
      drawTimeseriesChart(chartObjTotal, {
        series: [{ id: 'tot', color: '#fbbf24', values: ringObjTotal }],
        yMin: 0,
        yMax: yMaxObj,
        yTickCount: 4,
        yFormat: (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}k`),
        sampleAt: ringSampleAt,
        historyMs,
        nowMs,
        maxSampleGapMs,
        events: extra.chartEvents()
      });
    } else {
      clearTypeViews(objEls);
      elObjRm.hidden = false;
      const emptyMsg = threadGone
        ? S.devApp.objectsThreadGone(selThreadName)
        : devAppForeground === false
          ? (monitorAppId === 'dev' ? S.devApp.objectsEmptyBackground : S.devApp.objectsEmptyBackgroundApp(monitoredAppName()))
          : devAppForeground !== true
            ? S.devApp.objectsEmptyNoForeground
            : objectsMissStreak < 3
              ? S.devApp.perfWaiting
              : S.devApp.objectsEmptyNoCounts;
      elObjRm.innerHTML = `<div class="remote-objects-rm-empty">${emptyMsg}</div>`;
    }

    syncDevicePanelPerfStrip();
  }

  function scheduleNext(delayMs?: number): void {
    clearTimer();
    if (destroyed || !shouldPoll()) return;
    const base =
      delayMs != null
        ? delayMs
        : DEVICE_METRICS_SAMPLE_INTERVAL_MS + jitterMs();
    timer = setTimeout(() => {
      timer = null;
      void tick();
    }, Math.max(0, base));
  }

  /**
   * Fetch chanperf + object counts, update rings, and redraw chart cards.
   * Used by the polling tick and by Action Script `devicePerformance` capture (which bypasses `shouldPoll()`).
   */
  async function fetchAndApplyMetrics(): Promise<boolean> {
    try {
      // Only the endpoints whose cards are on this device's layout are fetched; active-app always is
      // (it drives the foreground state and the object-counts app id).
      const wantCpu = chartOrder.includes('cpu');
      const wantMem = chartOrder.includes('memory');
      const wantObj = chartOrder.includes('objects');
      const [cp, aaReading, gb] = await Promise.all([
        // chanperf reports the foreground app; a store app is asked for by id (docs: `channelId`).
        wantCpu || wantMem ? api.query(monitorAppId === 'dev' ? '/query/chanperf' : `/query/chanperf?channelId=${encodeURIComponent(monitorAppId)}`) : Promise.resolve(null),
        activeApp.read(Math.max(250, DEVICE_METRICS_SAMPLE_INTERVAL_MS - 250)),
        wantMem ? api.query('/query/r2d2-bitmaps') : Promise.resolve(null)
      ]);
      const aa = { success: aaReading.ok, data: aaReading.xml ?? undefined, error: undefined as string | undefined };

      const chanperfXml = cp?.success && typeof cp.data === 'string' ? cp.data : '';
      const full = chanperfXml ? parseChanperfFull(chanperfXml) : null;
      let chanperfErr: string | null = null;
      if (!cp) {
        /* not on the layout */
      } else if (!cp.success || typeof cp.data !== 'string') {
        chanperfErr = cp.error || S.devApp.chanperfRequestFailed;
      } else if (!full) {
        // "Channel not running: active UI" (and similar) is Roku's own wording for "not attached
        // yet" — expected for a few hundred ms right after a launch. The Paused nav already
        // covers it; don't also alarm with a toast for a condition that resolves on its own.
        chanperfErr = isChanperfChannelNotRunning(chanperfXml)
          ? null
          : extractChanperfFailureMessage(chanperfXml) || S.devApp.couldNotParseChanperf;
      }

      /* r2d2-bitmaps unsupported/failed is not surfaced as an error — same silent-degrade UX as
       * CPU process mode pre-15.2 (the mode-switch just never appears). */
      const gfxXml = gb?.success && typeof gb.data === 'string' ? gb.data : '';
      const gfxParsed = gfxXml ? parseR2d2BitmapsFull(gfxXml) : null;

      // Only fall back to the dev-package id when the active-app query genuinely succeeded with
      // no id — NOT when it failed outright (e.g. the device just went unreachable). Silently
      // substituting a different app's object count in that case plots an unrelated number as
      // if it were a continuation of the same series — exactly the failure mode behind a sharp,
      // spurious spike right at a connection-loss boundary.
      // The shared poller publishes foreground changes itself, so a Home press pauses the cards on
      // the next sample rather than on the next device health check.
      const activeAppKnown = aa.success && typeof aa.data === 'string';
      const activeId = aa.success && typeof aa.data === 'string' ? parseActiveAppId(aa.data) : null;
      const objectCountsAppId = monitorAppId !== 'dev' ? monitorAppId : activeId || (activeAppKnown ? OBJECT_COUNTS_FALLBACK_APP_ID : null);
      lastObjectCountsAppId = objectCountsAppId;
      const wantGroups = threadPanel != null || (wrap.dataset.objectsThreadId || null) != null || !threadGroupsProbed;
      const oc = !wantObj
        ? null
        : objectCountsAppId
          ? await api.query(`/query/app-object-counts/${encodeURIComponent(objectCountsAppId)}${wantGroups ? OBJECT_COUNTS_QUERY_SUFFIX : ''}`)
          : { success: false as const, error: aa.error || S.devApp.deviceMetricsUnavailable };

      let objectOk = false;
      if (oc?.success && typeof oc.data === 'string') {
        const bd = parseObjectCountsBreakdown(oc.data);
        lastObjectRows = bd.rows;
        lastObjectAll = bd.allRows;
        lastObjectTotalBytes = bd.totalBytes;
        if (wantGroups) {
          threadGroupsProbed = true;
          lastObjectGroups = bd.groups ? (threadIdsReliable ? bd.groups : mergeObjectGroupsByName(bd.groups)) : [];
          if (lastObjectGroups.length > 0) threadGroupsSeen = true;
        }
        // Slots without a groups fetch stay null: a thread picked later has history from then on.
        pushRing(ringObjectGroups, wantGroups && lastObjectGroups.length > 0 ? lastObjectGroups : null);
        pushRing(ringObjTotal, bd.total >= 0 ? bd.total : null);
        pushRing(ringObjectRows, bd.rows);
        pushRing(ringObjTotalBytes, bd.totalBytes);
        objectOk = true;
      } else {
        lastObjectRows = [];
        lastObjectAll = [];
        lastObjectTotalBytes = null;
        if (wantObj) lastObjectGroups = [];
        pushRing(ringObjectGroups, null);
        pushRing(ringObjTotal, null);
        pushRing(ringObjectRows, null);
        pushRing(ringObjTotalBytes, null);
      }

      const nowMs = Date.now();
      pushRing(ringSampleAt, nowMs);
      await extra.sample(objectCountsAppId, nowMs);
      void tsCharts.sync();
      if (full) {
        pushRing(ringCpuUser, full.cpuUser);
        pushRing(ringCpuSys, full.cpuSys);
        pushRing(ringMemUsed, full.memUsed);
        pushRing(ringMemRes, full.memRes);
        pushRing(ringMemAnon, full.memAnon);
        pushRing(ringMemShared, full.memShared);
        pushRing(ringMemFile, full.memFile);
        pushRing(ringMemSwap, full.memSwap);
        lastChanperfMemUsed = full.memUsed;
        if (full.memLimitBytes != null && full.memLimitBytes > 0) {
          lastChanperfMemLimitBytes = full.memLimitBytes;
        }
        applyProcStatSample(full.procStat, nowMs);
      } else {
        pushRing(ringCpuUser, null);
        pushRing(ringCpuSys, null);
        /* Do not plot app-object-count heap here — it is not OS / chanperf plugin memory and reads as “wrong” vs tools like free(1). */
        pushRing(ringMemUsed, null);
        pushRing(ringMemRes, null);
        pushRing(ringMemAnon, null);
        pushRing(ringMemShared, null);
        pushRing(ringMemFile, null);
        pushRing(ringMemSwap, null);
        lastChanperfMemUsed = 0;
        /* Keep lastChanperfMemLimitBytes so axis scale stays stable during chanperf gaps. */
        pushRing(ringFaultsMinorPerSec, null);
        pushRing(ringFaultsMajorPerSec, null);
      }
      // Outside the branch above (mirrors `lastChanperfMemLimitBytes`'s own carry-forward): a
      // chanperf gap keeps reporting the last known cap rather than punching a null into the series.
      pushRing(ringMemLimit, lastChanperfMemLimitBytes);

      if (gfxParsed) {
        pushRing(ringGfxTexture, gfxParsed.textureUsedBytes);
        pushRing(ringGfxSystem, gfxParsed.systemUsedBytes);
        if (gfxParsed.textureMaxBytes != null) lastGfxTextureMaxBytes = gfxParsed.textureMaxBytes;
        graphicsSeen = true;
        lastBitmaps = gfxParsed.bitmaps;
        lastBitmapsUpdatedAt = nowMs;
        bitmapsModalHandle?.refresh();
      } else {
        pushRing(ringGfxTexture, null);
        pushRing(ringGfxSystem, null);
      }
      pushRing(ringGfxLimit, lastGfxTextureMaxBytes);

      const ocErr = !oc || oc.success ? null : oc.error || S.devApp.objectCountsFailed;
      objectsMissStreak = lastObjectRows.length > 0 ? 0 : objectsMissStreak + 1;
      let errMsg: string | null;
      if ((cp || oc) && !full && !objectOk) {
        failStreak += 1;
        // Both queries fail with the exact same underlying cause once the device is actually
        // unreachable (a timeout, a connection error) — join only distinct messages, otherwise
        // this reads as "Request timed out · Request timed out".
        const distinct = [...new Set([chanperfErr, ocErr].filter(Boolean))];
        errMsg = distinct.join(' · ') || S.devApp.deviceMetricsUnavailable;
      } else {
        failStreak = 0;
        errMsg = chanperfErr ?? ocErr;
      }
      errStreak = errMsg ? errStreak + 1 : 0;
      setError(errStreak >= 2 ? errMsg : null);

      renderCharts(wrap);
      return false;
    } catch (e) {
      failStreak += 1;
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      /* Keep drawing last good ring samples while polling fails (chanperf parse, network, etc.). */
      renderCharts(wrap);
      return true;
    }
  }

  async function tick(): Promise<void> {
    if (destroyed || !shouldPoll()) {
      clearTimer();
      return;
    }
    if (inFlight) {
      scheduleNext();
      return;
    }
    inFlight = true;
    let hadError = false;
    try {
      hadError = await fetchAndApplyMetrics();
    } finally {
      inFlight = false;
      if (!destroyed) {
        if (shouldPoll()) {
          if (hadError) {
            const backoff = Math.min(60_000, 2000 * 2 ** Math.min(failStreak, 5));
            scheduleNext(backoff);
          } else {
            scheduleNext();
          }
        }
      }
    }
  }

  /** One-off poll + redraw for Action Script capture (Device Performance must already be visible). */
  async function forceMetricsSampleForActionScript(): Promise<void> {
    if (destroyed || !developerEnabled) return;
    if (wrap.getAttribute('data-remote-layout') !== 'performance') return;
    const waitUntil = Date.now() + 5000;
    while (inFlight && Date.now() < waitUntil) {
      await new Promise((r) => setTimeout(r, 40));
    }
    if (inFlight) return;
    inFlight = true;
    try {
      await fetchAndApplyMetrics();
    } finally {
      inFlight = false;
    }
  }

  function reschedule(): void {
    clearTimer();
    if (shouldPoll()) {
      scheduleNext(0);
    }
  }

  panel.addEventListener('innertabswitch', () => {
    reschedule();
    syncDevicePanelPerfStrip();
  });

  const vis = (): void => reschedule();
  document.addEventListener('visibilitychange', vis);

  const mo = new MutationObserver(() => reschedule());
  // 'data-device-offline' (dataset.deviceOffline) so polling stops the moment the connection
  // check marks this panel unreachable, and resumes automatically once it clears — reuses the
  // same reschedule() path as the existing 'class' watch (active-tab toggling, etc.).
  mo.observe(panel, { attributes: true, attributeFilter: ['class', 'data-device-offline'] });

  let unsubSettings: (() => void) | null = null;

  const wrapUiAc = new AbortController();
  // The line charts size their drawing to the box they render in, so redraw as soon as any chart
  // box changes (sidebar toggle, window resize, a legend filling in) instead of at the next poll.
  let chartResizeRaf = 0;
  const chartResize = new ResizeObserver(() => {
    if (chartResizeRaf) return;
    chartResizeRaf = requestAnimationFrame(() => {
      chartResizeRaf = 0;
      if (!destroyed) renderCharts(wrap);
    });
  });
  wrap.querySelectorAll('svg.remote-chart-svg').forEach((svg) => chartResize.observe(svg));
  wrapUiAc.signal.addEventListener('abort', () => chartResize.disconnect());

  const perfHeaderBtn = panel.querySelector('[data-device-panel-perf-btn]');
  if (perfHeaderBtn instanceof HTMLButtonElement) {
    perfHeaderBtn.addEventListener(
      'click',
      () => {
        const remoteTab = panel.querySelector('.inner-tab[data-inner-tab="remote"]');
        if (remoteTab instanceof HTMLElement) remoteTab.click();
      },
      { signal: wrapUiAc.signal }
    );
  }

  panel.addEventListener(
    'click',
    (ev) => {
      const t = ev.target;
      if (!(t instanceof HTMLElement)) return;

      const launchBtn = t.closest('[data-paused-launch-dev]');
      if (launchBtn instanceof HTMLButtonElement && !launchBtn.hidden) {
        ev.preventDefault();
        if (launchBtn.disabled) return;
        launchBtn.disabled = true;
        const prevLabel = launchBtn.textContent;
        launchBtn.textContent = S.devApp.launchingProgress;
        void (async () => {
          try {
            await api.launch(monitorAppId);
            if (monitorAppId === 'dev') await pollDevAppForegroundAfterLaunch(panel, api);
            else setTimeout(() => void activeApp.read(0), 1500);
          } catch (e: unknown) {
            showToast(errMessage(e) || S.devApp.launchFailed, 'error', undefined, panel);
          } finally {
            launchBtn.disabled = false;
            if (prevLabel != null) launchBtn.textContent = prevLabel;
          }
        })();
        return;
      }

      const sideloadNavBtn = t.closest('[data-paused-goto-sideload]');
      if (!(sideloadNavBtn instanceof HTMLButtonElement) || sideloadNavBtn.hidden) return;
      ev.preventDefault();
      const devTab = panel.querySelector('.inner-tab[data-inner-tab="devapp"]');
      if (devTab instanceof HTMLButtonElement) devTab.click();
    },
    { signal: wrapUiAc.signal }
  );

  type ChartExportKind = PerfChartId;

  function exportIsoTs(ms: number): string {
    return new Date(ms).toISOString();
  }

  function exportBytesToMb(v: number | null): number | null {
    return v == null || !Number.isFinite(v) ? null : Math.round((v / (1024 * 1024)) * 100) / 100;
  }

  function csvCell(v: unknown): string {
    if (v == null) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function rowsToCsv(headers: string[], rows: unknown[][]): string {
    const lines = [headers.map(csvCell).join(',')];
    for (const row of rows) lines.push(row.map(csvCell).join(','));
    return lines.join('\n');
  }

  /** Pivots the Top-10 breakdown so rank (1-10) is the row axis and each poll's timestamp becomes
   *  a 3-column group (Object Type, Count, Memory) — easier to scan a single object type's trend
   *  across a wide session than the long/tidy [timestamp, rank, …] row-per-observation form. */
  /** One table: Rank 1-10 rows plus a final "Total" row, rather than the Top-10 breakdown and the
   *  totals living in two separately-shaped tables — "Total" is just one more row in the same grid. */
  function objectsBreakdownPivotCsv(
    totalRows: Array<[string, number | null, number | null]>,
    breakdownRows: Array<[string, number, string, number, number | null]>
  ): string {
    const timestamps: string[] = [];
    const byTs = new Map<string, Map<number, [string, number, number | null]>>();
    let maxRank = 0;
    for (const [ts, rank, label, count, bytes] of breakdownRows) {
      let byRank = byTs.get(ts);
      if (!byRank) {
        byRank = new Map();
        byTs.set(ts, byRank);
        timestamps.push(ts);
      }
      byRank.set(rank, [label, count, bytes]);
      if (rank > maxRank) maxRank = rank;
    }
    const totalByTs = new Map<string, [number | null, number | null]>();
    for (const [ts, totalObjects, totalBytes] of totalRows) {
      totalByTs.set(ts, [totalObjects, totalBytes]);
    }

    // Plain CSV has no merged-cell/colspan concept, so each timestamp label is repeated across its
    // full 3-column span (not left blank after the first) — unambiguous in any CSV viewer.
    const headerGroups = ['Rank', ...timestamps.flatMap((ts) => [ts, ts, ts])];
    const headerCols = ['', ...timestamps.flatMap(() => ['Object Type', 'Count', 'Memory (bytes)'])];
    const lines = [headerGroups.map(csvCell).join(','), headerCols.map(csvCell).join(',')];
    for (let rank = 1; rank <= maxRank; rank++) {
      const row: unknown[] = [rank];
      for (const ts of timestamps) {
        const entry = byTs.get(ts)?.get(rank);
        row.push(entry?.[0] ?? '', entry?.[1] ?? '', entry?.[2] ?? '');
      }
      lines.push(row.map(csvCell).join(','));
    }
    const totalRow: unknown[] = ['Total'];
    for (const ts of timestamps) {
      const t = totalByTs.get(ts);
      totalRow.push('', t?.[0] ?? '', t?.[1] ?? '');
    }
    lines.push(totalRow.map(csvCell).join(','));
    return lines.join('\n');
  }

  /** [timestamp, total %, user %, kernel %, minor faults/s, major faults/s] per sampled ring slot
   *  (unfilled slots skipped). Fault rates are only non-null once the device has produced a
   *  `<proc-stat>` block (Roku OS 15.2+) — same gate as the Process-mode UI toggle. */
  function buildCpuExportRows(
    snap: MetricsRingSnapshot
  ): Array<[string, number | null, number | null, number | null, number | null, number | null]> {
    const rows: Array<
      [string, number | null, number | null, number | null, number | null, number | null]
    > = [];
    for (let i = 0; i < snap.ringSampleAt.length; i++) {
      const ts = snap.ringSampleAt[i];
      if (ts == null) continue;
      const u = snap.ringCpuUser[i];
      const k = snap.ringCpuSys[i];
      const total = u != null && k != null ? Math.round((u + k) * 100) / 100 : null;
      rows.push([exportIsoTs(ts), total, u, k, snap.ringFaultsMinorPerSec[i], snap.ringFaultsMajorPerSec[i]]);
    }
    return rows;
  }

  /** Latest `<proc-stat>` snapshot (state, uptime, CPU time, cumulative fault counts) — no ring
   *  history exists for these (they're monotonic counters since process start, not rates), so this
   *  is a single dated snapshot, same pattern as Objects' Top-10 breakdown snapshot. `null` when the
   *  device has never produced a `<proc-stat>` block. */
  function buildCpuProcessSnapshot(snap: MetricsRingSnapshot): {
    asOf: string;
    state: string;
    channelUptimeSec: number | null;
    userCpuTimeSec: number;
    kernelCpuTimeSec: number;
    childUserCpuTimeSec: number;
    childKernelCpuTimeSec: number;
    minorFaults: number;
    majorFaults: number;
    childMinorFaults: number;
    childMajorFaults: number;
  } | null {
    const ps = snap.lastProcStat;
    if (!snap.procStatSeen || !ps) return null;
    const clk = ps.clkTck > 0 ? ps.clkTck : 100;
    const lastTs = lastNonNull(snap.ringSampleAt);
    const channelUptimeSec =
      snap.procStatUptimeAnchorMs != null ? Math.max(0, (Date.now() - snap.procStatUptimeAnchorMs) / 1000) : null;
    return {
      asOf: exportIsoTs(lastTs ?? Date.now()),
      state: ps.state,
      channelUptimeSec,
      userCpuTimeSec: Math.round((ps.utime / clk) * 100) / 100,
      kernelCpuTimeSec: Math.round((ps.stime / clk) * 100) / 100,
      childUserCpuTimeSec: Math.round((ps.cutime / clk) * 100) / 100,
      childKernelCpuTimeSec: Math.round((ps.cstime / clk) * 100) / 100,
      minorFaults: ps.minflt,
      majorFaults: ps.majflt,
      childMinorFaults: ps.cminflt,
      childMajorFaults: ps.cmajflt
    };
  }

  /** [timestamp, used, resident, anonymous, shared, file, swap, limit, texture, system, textureLimit] MB —
   *  System + Graphics rings are both always collected regardless of which mode is toggled on screen,
   *  so one export covers both. */
  type MemExportRow = [string, ...Array<number | null>];
  function buildMemExportRows(snap: MetricsRingSnapshot): MemExportRow[] {
    const rows: MemExportRow[] = [];
    for (let i = 0; i < snap.ringSampleAt.length; i++) {
      const ts = snap.ringSampleAt[i];
      if (ts == null) continue;
      rows.push([
        exportIsoTs(ts),
        exportBytesToMb(snap.ringMemUsed[i]),
        exportBytesToMb(snap.ringMemRes[i]),
        exportBytesToMb(snap.ringMemAnon[i]),
        exportBytesToMb(snap.ringMemShared[i]),
        exportBytesToMb(snap.ringMemFile[i]),
        exportBytesToMb(snap.ringMemSwap[i]),
        exportBytesToMb(snap.ringMemLimit[i]),
        exportBytesToMb(snap.ringGfxTexture[i]),
        exportBytesToMb(snap.ringGfxSystem[i]),
        exportBytesToMb(snap.ringGfxLimit[i])
      ]);
    }
    return rows;
  }

  /** Total-objects ring as a time series, plus the full Top-10 breakdown for every poll that
   *  produced one — i.e. every object type's own trend over time, not just the latest snapshot. */
  /** [isoTs, threadId, threadName, count, bytes] — per-thread totals per poll (no per-thread type rows:
   *  that would multiply the export by the thread count; the UI drill-down covers the live case). */
  type ObjectsThreadExportRow = [string, string, string, number, number | null];

  function buildObjectsExportData(snap: MetricsRingSnapshot): {
    totalRows: Array<[string, number | null, number | null]>;
    breakdownRows: Array<[string, number, string, number, number | null]>;
    threadRows: ObjectsThreadExportRow[];
  } {
    const totalRows: Array<[string, number | null, number | null]> = [];
    const breakdownRows: Array<[string, number, string, number, number | null]> = [];
    const threadRows: ObjectsThreadExportRow[] = [];
    for (let i = 0; i < snap.ringSampleAt.length; i++) {
      const ts = snap.ringSampleAt[i];
      if (ts == null) continue;
      // `ringObjTotalBytes` sums ALL object types (from the device's own total), not just the
      // Top-10 in `ringObjectRows` — a distinct figure, not derivable by summing the breakdown.
      totalRows.push([exportIsoTs(ts), snap.ringObjTotal[i], snap.ringObjTotalBytes[i]]);
      const isoTs = exportIsoTs(ts);
      for (const g of snap.ringObjectGroups[i] ?? []) {
        threadRows.push([isoTs, g.id, g.name, g.count, g.bytes]);
      }
      const rows = snap.ringObjectRows[i];
      if (!rows) continue;
      rows.forEach((r, rank) => {
        breakdownRows.push([isoTs, rank + 1, r.label, r.count, r.bytes ?? null]);
      });
    }
    return { totalRows, breakdownRows, threadRows };
  }

  /** Threads × timestamps: one row per thread (name · id), a Count / Memory column pair per poll —
   *  the same repeated-timestamp header idiom as `objectsBreakdownPivotCsv`. */
  function objectsThreadsPivotCsv(threadRows: ObjectsThreadExportRow[]): string {
    const timestamps: string[] = [];
    const seenTs = new Set<string>();
    const byKey = new Map<string, { label: string; byTs: Map<string, [number, number | null]> }>();
    for (const [ts, id, name, count, bytes] of threadRows) {
      if (!seenTs.has(ts)) {
        seenTs.add(ts);
        timestamps.push(ts);
      }
      const key = `${name}\u0000${id}`;
      let entry = byKey.get(key);
      if (!entry) {
        entry = { label: id && id !== name ? `${name} · ${id}` : name, byTs: new Map() };
        byKey.set(key, entry);
      }
      entry.byTs.set(ts, [count, bytes]);
    }
    const headerGroups = ['Thread', ...timestamps.flatMap((ts) => [ts, ts])];
    const headerCols = ['', ...timestamps.flatMap(() => ['Count', 'Memory (bytes)'])];
    const lines = [headerGroups.map(csvCell).join(','), headerCols.map(csvCell).join(',')];
    for (const { label, byTs } of byKey.values()) {
      const row: unknown[] = [label];
      for (const ts of timestamps) {
        const v = byTs.get(ts);
        row.push(v ? v[0] : '', v ? (v[1] ?? '') : '');
      }
      lines.push(row.map(csvCell).join(','));
    }
    return lines.join('\n');
  }

  function chartExportHasData(kind: ChartExportKind, snap: MetricsRingSnapshot): boolean {
    if (kind === 'cpu') return snap.ringCpuUser.some((v) => v != null) || snap.ringCpuSys.some((v) => v != null);
    if (kind === 'memory') {
      return (
        snap.ringMemUsed.some((v) => v != null) ||
        snap.ringMemRes.some((v) => v != null) ||
        snap.ringMemAnon.some((v) => v != null) ||
        snap.ringMemShared.some((v) => v != null) ||
        snap.ringGfxTexture.some((v) => v != null) ||
        snap.ringGfxSystem.some((v) => v != null)
      );
    }
    if (isRsgPerfChartId(kind)) {
      const t = snap.ts;
      if (kind === 'jsheap') return t.heapUsed.some((v) => v != null);
      if (kind === 'jscpu') return t.cpuBusy.some((v) => v != null);
      return t.allocBytes.some((v) => v != null);
    }
    if (isExtraChartId(kind)) {
      const x = snap.extra;
      if (kind === 'fps') return x.fps.some((v) => v != null);
      if (kind === 'registry') return x.regUsed.some((v) => v != null);
      if (kind === 'rendezvous') return x.rdvCount.some((v) => v != null);
      if (kind === 'sgnodes') return x.sgTotal.some((v) => v != null) || x.sgRows.length > 0;
      return x.beacons.length > 0;
    }
    return snap.ringObjectRows.some((v) => v != null) || snap.ringObjTotal.some((v) => v != null);
  }

  /** CSV + JSON for the extra Resource Monitor cards: a per-poll time series where there is one,
   *  plus the latest table (SceneGraph Top 10, beacons) where the card is a snapshot. */
  function buildExtraExport(
    kind: 'fps' | 'sgnodes' | 'registry' | 'rendezvous' | 'beacons',
    snap: MetricsRingSnapshot
  ): { csv: string; json: unknown } {
    const x = snap.extra;
    const series = (cols: string[], pick: (i: number) => Array<number | null>): { rows: unknown[][]; byTs: Record<string, unknown> } => {
      const rows: unknown[][] = [];
      const byTs: Record<string, unknown> = {};
      for (let i = 0; i < snap.ringSampleAt.length; i++) {
        const ts = snap.ringSampleAt[i];
        if (ts == null) continue;
        const vals = pick(i);
        if (vals.every((v) => v == null)) continue;
        const iso = exportIsoTs(ts);
        rows.push([iso, ...vals]);
        byTs[iso] = Object.fromEntries(cols.map((c, k) => [c, vals[k]]));
      }
      return { rows, byTs };
    };
    if (isRsgPerfChartId(kind)) return buildTsChartExport(kind, snap.ts);
    switch (kind) {
      case 'fps': {
        const t = series(['fps'], (i) => [x.fps[i]]);
        return { csv: rowsToCsv(['Timestamp', 'FPS'], t.rows), json: t.byTs };
      }
      case 'registry': {
        const t = series(['usedBytes', 'limitBytes'], (i) => [x.regUsed[i], x.regMax[i]]);
        return { csv: rowsToCsv(['Timestamp', 'Used (bytes)', 'Limit (bytes)'], t.rows), json: t.byTs };
      }
      case 'rendezvous': {
        const t = series(['count', 'blockedMs'], (i) => [x.rdvCount[i], x.rdvMs[i]]);
        const sites = x.rdvSites.map((s) => [s.file, s.line ?? '', s.count, s.blockedMs, exportIsoTs(s.lastAt)]);
        return {
          csv:
            `Rendezvous by Snapshot\n${rowsToCsv(['Timestamp', 'Rendezvous', 'Blocked (ms)'], t.rows)}` +
            `\n\nCall Sites\n${rowsToCsv(['File', 'Line', 'Count', 'Blocked (ms)', 'Last Seen'], sites)}`,
          json: { tracking: x.tracking.rendezvous, samples: t.byTs, sites: x.rdvSites }
        };
      }
      case 'sgnodes': {
        const t = series(['nodes', 'staticBytes'], (i) => [x.sgTotal[i], x.sgBytes[i]]);
        const top = x.sgRows.map((r, i) => [i + 1, r.label, r.count, r.bytes ?? null]);
        return {
          csv:
            `SceneGraph Nodes by Snapshot\n${rowsToCsv(['Timestamp', 'Nodes', 'Static Memory (bytes)'], t.rows)}` +
            `\n\nLatest Top 10\n${rowsToCsv(['Rank', 'Node Type', 'Count', 'Static Memory (bytes)'], top)}`,
          json: { samples: t.byTs, latestTop: x.sgRows.map((r, i) => ({ rank: i + 1, type: r.label, count: r.count, bytes: r.bytes ?? null })) }
        };
      }
      default: {
        const rows = x.beacons.map((b) => [
          b.label,
          b.initiate != null ? exportIsoTs(b.initiate) : '',
          b.complete != null ? exportIsoTs(b.complete) : '',
          b.initiate != null && b.complete != null ? Math.round((b.complete - b.initiate)) / 1000 : ''
        ]);
        return {
          csv: rowsToCsv(['Beacon', 'Initiated', 'Completed', 'Duration (s)'], rows),
          json: { tracking: x.tracking.beacons, beacons: x.beacons }
        };
      }
    }
  }

  /** JS Heap / JS CPU / JS Allocations export on their own time base (TypeScript Heap Poll cadence). */
  function buildTsChartExport(kind: 'jsheap' | 'jscpu' | 'jsalloc', t: TsRingsSnapshot): { csv: string; json: unknown } {
    const rows: unknown[][] = [];
    const byTs: Record<string, unknown> = {};
    for (let i = 0; i < t.sampleAt.length; i++) {
      const ts = t.sampleAt[i];
      if (ts == null) continue;
      const iso = exportIsoTs(ts);
      if (kind === 'jsheap') {
        rows.push([iso, t.heapUsed[i], t.retained[i], t.heapTotal[i], t.gc[i] === 1 ? 1 : 0]);
        byTs[iso] = { used: t.heapUsed[i], retained: t.retained[i], total: t.heapTotal[i], gc: t.gc[i] === 1 };
      } else if (kind === 'jscpu') {
        rows.push([iso, t.cpuBusy[i], t.cpuNative[i], t.cpuHost[i]]);
        byTs[iso] = { busy: t.cpuBusy[i], native: t.cpuNative[i], host: t.cpuHost[i] };
      } else {
        rows.push([iso, t.allocBytes[i]]);
        byTs[iso] = { allocatedBytes: t.allocBytes[i] };
      }
    }
    const fnRows = (list: TsRingsSnapshot['cpuFunctions']) => list.map((f, i) => [i + 1, f.name, f.location, Math.round(f.value * 100) / 100, Math.round(f.sharePct * 10) / 10]);
    if (kind === 'jsheap') {
      return { csv: `JS Heap by Sample\n${rowsToCsv(['Timestamp', 'Used (bytes)', 'Retained (bytes)', 'Total (bytes)', 'GC'], rows)}`, json: { session: t.session, heapPollMs: t.heapPollMs, samples: byTs } };
    }
    if (kind === 'jscpu') {
      return {
        csv: `JS CPU by Sample\n${rowsToCsv(['Timestamp', 'Busy %', 'Native %', 'Host %'], rows)}\n\nTop Functions (self time over the window)\n${rowsToCsv(['Rank', 'Function', 'Location', 'Self (ms)', 'Share of Busy %'], fnRows(t.cpuFunctions))}`,
        json: { session: t.session, heapPollMs: t.heapPollMs, samples: byTs, functions: t.cpuFunctions }
      };
    }
    return {
      csv: `JS Allocations by Sample\n${rowsToCsv(['Timestamp', 'Allocated Since Previous (bytes)'], rows)}\n\nTop Allocating Functions (over the window)\n${rowsToCsv(['Rank', 'Function', 'Location', 'Bytes', 'Share %'], fnRows(t.allocFunctions))}`,
      json: { session: t.session, heapPollMs: t.heapPollMs, samples: byTs, functions: t.allocFunctions }
    };
  }

  function chartExportFileStem(kind: ChartExportKind): string {
    const safeKey = deviceKey.replace(/[^a-zA-Z0-9-_]/g, '-');
    return `roku-${kind}-${safeKey}-${Date.now()}`;
  }

  function chartExportDialogTitle(kind: ChartExportKind): string {
    if (kind === 'cpu') return S.devApp.exportCpuDialogTitle;
    if (kind === 'memory') return S.devApp.exportMemoryDialogTitle;
    if (kind === 'objects') return S.devApp.exportObjectsDialogTitle;
    return S.devApp.exportChartDialogTitleFor(perfChartLabel(kind));
  }

  async function exportChartAsText(kind: ChartExportKind, format: 'json' | 'csv'): Promise<void> {
    const snap = cloneMetricsSnapshotForActionScript();
    if (!chartExportHasData(kind, snap)) {
      showToast(S.devApp.nothingToExportYet, 'warning', undefined, panel);
      return;
    }

    let content: string;
    if (kind === 'cpu') {
      const rows = buildCpuExportRows(snap);
      const processSnapshot = buildCpuProcessSnapshot(snap);
      if (format === 'csv') {
        const percentCsv = rowsToCsv(
          ['Timestamp', 'Total %', 'User %', 'Kernel %', 'Minor Faults/s', 'Major Faults/s'],
          rows
        );
        const processCsv = processSnapshot
          ? rowsToCsv(
              ['Field', 'Value'],
              [
                ['State', processSnapshot.state],
                ['Channel Uptime (s)', processSnapshot.channelUptimeSec],
                ['User CPU Time (s)', processSnapshot.userCpuTimeSec],
                ['Kernel CPU Time (s)', processSnapshot.kernelCpuTimeSec],
                ['Child User CPU Time (s)', processSnapshot.childUserCpuTimeSec],
                ['Child Kernel CPU Time (s)', processSnapshot.childKernelCpuTimeSec],
                ['Minor Faults (cumulative)', processSnapshot.minorFaults],
                ['Major Faults (cumulative)', processSnapshot.majorFaults],
                ['Child Minor Faults (cumulative)', processSnapshot.childMinorFaults],
                ['Child Major Faults (cumulative)', processSnapshot.childMajorFaults]
              ]
            )
          : '';
        content = `CPU Usage Over Time\n${percentCsv}`;
        if (processSnapshot) {
          content += `\n\nProcess Snapshot (as of ${processSnapshot.asOf})\n${processCsv}`;
        }
      } else {
        // Keyed by timestamp at the top level — one object per poll with every observation from
        // that poll nested under it, rather than parallel arrays that repeat the timestamp per field.
        const byTs: Record<string, unknown> = { processSnapshot };
        for (const [ts, total, user, kernel, minorRate, majorRate] of rows) {
          byTs[ts] = {
            totalPct: total,
            userPct: user,
            kernelPct: kernel,
            minorFaultsPerSec: minorRate,
            majorFaultsPerSec: majorRate
          };
        }
        content = JSON.stringify(byTs, null, 2);
      }
    } else if (kind === 'memory') {
      const rows = buildMemExportRows(snap);
      if (format === 'csv') {
        // One table, two-row grouped header (System | Graphics spanning their own columns below),
        // matching the JSON's `system`/`graphics` grouping — rather than two separate stacked tables.
        // Plain CSV has no merged-cell/colspan concept, so the group label is repeated across every
        // column in its span (not left blank after the first) — unambiguous in any CSV viewer.
        const headerGroups = [
          'Timestamp',
          ...Array<string>(7).fill('System'),
          ...Array<string>(3).fill('Graphics')
        ];
        const headerCols = [
          '',
          'Used (MB)',
          'Resident (MB)',
          'Anonymous (MB)',
          'Shared (MB)',
          'File (MB)',
          'Swap (MB)',
          'Limit (MB)',
          'Texture (MB)',
          'System (MB)',
          'Limit (MB)'
        ];
        const lines = [headerGroups.map(csvCell).join(','), headerCols.map(csvCell).join(',')];
        for (const row of rows) lines.push(row.map(csvCell).join(','));
        content = lines.join('\n');
      } else {
        // `system` (chanperf: Used/Resident/Anonymous/Shared/File/Swap/Limit) and `graphics`
        // (r2d2-bitmaps: Texture/System/Limit) grouped separately, mirroring the card's own
        // System/Graphics view toggle — rather than same-level fields from two unrelated ECP queries.
        const byTs: Record<string, unknown> = {};
        for (const [ts, used, resident, anonymous, shared, file, swap, limit, texture, system, textureLimit] of rows) {
          byTs[ts] = {
            units: 'MB',
            system: { used, resident, anonymous, shared, file, swap, limit },
            graphics: { texture, system, limit: textureLimit }
          };
        }
        content = JSON.stringify(byTs, null, 2);
      }
    } else if (isExtraChartId(kind)) {
      const built = buildExtraExport(kind, snap);
      content = format === 'csv' ? built.csv : JSON.stringify(built.json, null, 2);
    } else {
      const { totalRows, breakdownRows, threadRows } = buildObjectsExportData(snap);
      if (format === 'csv') {
        content = `Objects by Snapshot\n${objectsBreakdownPivotCsv(totalRows, breakdownRows)}`;
        if (threadRows.length > 0) content += `\n\nThreads by Snapshot\n${objectsThreadsPivotCsv(threadRows)}`;
      } else {
        type ObjectsJsonEntry = {
          totalObjects: number | null;
          totalBytes: number | null;
          topObjects: unknown[];
          threads: unknown[];
        };
        const byTs: Record<string, ObjectsJsonEntry> = {};
        const entryFor = (ts: string) =>
          (byTs[ts] ??= { totalObjects: null, totalBytes: null, topObjects: [], threads: [] });
        for (const [ts, total, totalBytes] of totalRows) {
          byTs[ts] = { totalObjects: total, totalBytes, topObjects: [], threads: [] };
        }
        for (const [ts, rank, label, count, bytes] of breakdownRows) {
          entryFor(ts).topObjects.push({ rank, label, count, bytes });
        }
        for (const [ts, id, name, count, bytes] of threadRows) {
          entryFor(ts).threads.push({ id, name, count, bytes });
        }
        content = JSON.stringify(byTs, null, 2);
      }
    }

    try {
      const res = await window.roku?.saveTextFile?.({
        content,
        defaultName: `${chartExportFileStem(kind)}.${format}`,
        dialogTitle: chartExportDialogTitle(kind)
      });
      if (res?.success) {
        showToast(S.devApp.exportedTo(res.filePath), 'success', undefined, panel, res.filePath);
      } else if (res?.error && res.error !== 'Save cancelled') {
        showToast(S.devApp.exportFailed(res.error), 'error', undefined, panel);
      }
    } catch (e) {
      showToast(S.devApp.exportFailed(errMessage(e)), 'error', undefined, panel);
    }
  }

  /** JS Heap → Hermes `.heapsnapshot` (Chrome DevTools → Memory → Load). Main streams the snapshot (100+ MB)
   *  straight into the file the save dialog picks — locally or via the relay — so the JSON never lands in the renderer. */
  async function exportHeapSnapshot(): Promise<void> {
    const ip = ctx.ip;
    type SnapshotResult = { ok?: boolean; data?: { path?: string; bytes?: number; canceled?: boolean }; error?: string };
    const api = window.roku as unknown as {
      tsDebuggerHeapSnapshot?: (ip: string, dialogTitle?: string) => Promise<SnapshotResult>;
      remoteTsDebuggerHeapSnapshot?: (serverUrl: string, ip: string, dialogTitle?: string) => Promise<SnapshotResult>;
    } | undefined;
    const sv = ctx.serverUrl;
    const call = sv ? api?.remoteTsDebuggerHeapSnapshot : api?.tsDebuggerHeapSnapshot;
    if (!ip || !call) return;
    try {
      const title = S.devApp.exportHeapSnapshotDialogTitle;
      const r = await (sv ? api!.remoteTsDebuggerHeapSnapshot!(sv, ip, title) : api!.tsDebuggerHeapSnapshot!(ip, title));
      if (r?.data?.canceled) return;
      if (r?.ok && r.data?.path) showToast(S.devApp.exportedTo(r.data.path), 'success', undefined, panel, r.data.path);
      else showToast(S.devApp.exportFailed(r?.error ?? S.queries.unknownError), 'error', undefined, panel);
    } catch (e) {
      showToast(S.devApp.exportFailed(errMessage(e)), 'error', undefined, panel);
    }
  }

  async function exportChartAsImage(kind: ChartExportKind): Promise<void> {
    try {
      const dataUrl = await capturePerformanceCardPngForExport(() => wrap, PERFORMANCE_CARD_SELECTORS[kind]);
      const base64 = dataUrl.split(',')[1] || '';
      const res = await window.roku?.saveBinaryFile?.({
        base64,
        defaultName: `${chartExportFileStem(kind)}.png`,
        dialogTitle: chartExportDialogTitle(kind)
      });
      if (res?.success) {
        showToast(S.devApp.exportedTo(res.filePath), 'success', undefined, panel, res.filePath);
      } else if (res?.error && res.error !== 'Save cancelled') {
        showToast(S.devApp.exportFailed(res.error), 'error', undefined, panel);
      }
    } catch (e) {
      showToast(S.devApp.exportFailed(errMessage(e)), 'error', undefined, panel);
    }
  }

  /** In-app popup (not the OS native context menu — that renders with the platform's own menu
   *  chrome, which clashes with the app's own dark theme). Appended straight to `document.body`
   *  rather than positioned inside the chart card, which sidesteps `.remote-card`'s `overflow:
   *  hidden` (needed elsewhere for the full-height header/footer button corner-clipping trick). */
  let activeExportMenu: { el: HTMLElement; opener: HTMLElement; cleanup: () => void } | null = null;

  function closeExportMenu(): void {
    if (!activeExportMenu) return;
    activeExportMenu.opener.setAttribute('aria-expanded', 'false');
    activeExportMenu.cleanup();
    activeExportMenu.el.remove();
    activeExportMenu = null;
  }

  function showExportMenu(opener: HTMLElement, kind: ChartExportKind): void {
    if (activeExportMenu?.opener === opener) {
      closeExportMenu();
      return;
    }
    closeExportMenu();

    const menu = document.createElement('div');
    menu.className = 'chart-export-menu';
    menu.setAttribute('role', 'menu');

    const items: Array<{ label: string; action: 'json' | 'csv' | 'image' | 'heapsnapshot' }> = [
      // JS Heap: the Hermes .heapsnapshot first — same save dialog as the data exports, no silent Downloads drop.
      ...(kind === 'jsheap' ? [{ label: S.devApp.exportHeapSnapshot, action: 'heapsnapshot' as const }] : []),
      { label: S.devApp.exportAsJson, action: 'json' },
      { label: S.devApp.exportAsCsv, action: 'csv' },
      { label: S.devApp.exportAsImage, action: 'image' }
    ];
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chart-export-menu-item';
      btn.setAttribute('role', 'menuitem');
      btn.textContent = item.label;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeExportMenu();
        if (item.action === 'image') void exportChartAsImage(kind);
        else if (item.action === 'heapsnapshot') void exportHeapSnapshot();
        else void exportChartAsText(kind, item.action);
      });
      menu.appendChild(btn);
    }

    document.body.appendChild(menu);

    const gap = 4;
    const openerRect = opener.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = openerRect.right - menuRect.width;
    let top = openerRect.bottom + gap;
    left = Math.min(Math.max(gap, left), vw - gap - menuRect.width);
    if (top + menuRect.height > vh - gap) top = openerRect.top - gap - menuRect.height;
    top = Math.max(gap, top);
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
    opener.setAttribute('aria-expanded', 'true');

    const onOutsideMousedown = (e: MouseEvent) => {
      const t = e.target;
      if (t instanceof Node && (menu.contains(t) || opener.contains(t))) return;
      closeExportMenu();
    };
    document.addEventListener('mousedown', onOutsideMousedown, { capture: true });
    // Shared Escape stack: closes only this menu and keeps the key from the keyboard remote
    // (which maps Escape → Home) and from anything underneath.
    const detachEsc = attachEscToClose(() => {
      closeExportMenu();
      opener.focus();
    });

    activeExportMenu = {
      el: menu,
      opener,
      cleanup: () => {
        document.removeEventListener('mousedown', onOutsideMousedown, { capture: true });
        detachEsc();
      }
    };

    const first = menu.querySelector('button');
    if (first instanceof HTMLElement) first.focus();
  }

  wrap.addEventListener(
    'click',
    (ev) => {
      const t = ev.target;
      // `Element`, not `HTMLElement`: these icon-only buttons render an inline `<svg><use>`
      // glyph filling nearly their whole hit area, so a click that lands on the icon itself
      // targets an SVGElement — which is not an HTMLElement (separate interface hierarchy) —
      // and would silently bail out here before any of the branches below ever ran. `closest()`
      // is defined on `Element` and works identically for both.
      if (!(t instanceof Element)) return;

      // Chart flip / table / Count-Memory switch / heading sort on the Objects card.
      if (objectsViews && handleTypeViewClick(objectsViews, t)) {
        renderCharts(wrap);
        return;
      }

      const threadBtnEl = t.closest('[data-objects-thread-btn]');
      if (threadBtnEl instanceof HTMLButtonElement && wrap.contains(threadBtnEl) && !threadBtnEl.hidden) {
        openObjectsThreadPanel(threadBtnEl);
        return;
      }

      const exportBtn = t.closest('[data-chart-export-btn]');
      if (exportBtn instanceof HTMLButtonElement && wrap.contains(exportBtn)) {
        const kind = exportBtn.getAttribute('data-chart-export-btn');
        if (isPerfChartId(kind)) {
          showExportMenu(exportBtn, kind);
        }
        return;
      }

      const cpuBtn = t.closest('[data-cpu-mode]');
      if (cpuBtn instanceof HTMLButtonElement && wrap.contains(cpuBtn)) {
        const m = cpuBtn.getAttribute('data-cpu-mode');
        if (m !== 'percent' && m !== 'process') return;
        if (m === 'process' && !procStatSeen) return;
        wrap.querySelectorAll('[data-cpu-mode]').forEach((b) => {
          const active = b === cpuBtn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        renderCharts(wrap);
        return;
      }

      const bitmapsBtn = t.closest('[data-mem-bitmaps-btn]');
      if (bitmapsBtn instanceof HTMLButtonElement && wrap.contains(bitmapsBtn) && !bitmapsBtn.hidden) {
        try {
          bitmapsModalHandle?.close();
          bitmapsModalHandle = openBitmapsModal(
            () => lastBitmaps,
            () => lastBitmapsUpdatedAt,
            () => {
              bitmapsModalHandle = null;
            },
            bitmapsBtn
          );
        } catch (e) {
          rendererWarn('[Remote metrics] Failed to open Graphics Bitmaps modal', e);
        }
        return;
      }

      const memBtn = t.closest('[data-mem-mode]');
      if (memBtn instanceof HTMLButtonElement && wrap.contains(memBtn)) {
        const m = memBtn.getAttribute('data-mem-mode');
        if (m !== 'system' && m !== 'graphics') return;
        if (m === 'graphics' && !graphicsSeen) return;
        wrap.querySelectorAll('[data-mem-mode]').forEach((b) => {
          const active = b === memBtn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        renderCharts(wrap);
        return;
      }
    },
    { signal: wrapUiAc.signal }
  );

  const perfToggle = wrap.querySelector('[data-remote-performance-toggle]');
  // Device Performance card header: close (= un-press the Show toggle) + chart picker.
  const perfCloseBtn = wrap.querySelector('[data-remote-perf-close]');
  const perfChartsBtn = wrap.querySelector('[data-remote-perf-charts-btn]');
  const perfChartSections = new Map<PerfChartId, HTMLElement>();
  wrap.querySelectorAll<HTMLElement>('[data-perf-chart]').forEach((el) => {
    const id = el.dataset.perfChart;
    if (isPerfChartId(id)) perfChartSections.set(id, el);
  });
  // The cards reflow when the grid changes column count (sidebar open / close, a window resize across
  // the one-column threshold) or the layout editor reorders them. FLIP them from where they were to
  // where they land instead of snapping. Boxes are in grid coordinates (x from the grid's horizontal
  // centre, y from its content top), so neither scrolling the grid nor the sidebar's own slide reads
  // as a move. The sidebar keeps sliding for 360 ms after the column count flips, so the flip is
  // stepped by hand each frame against the slot's live layout box rather than handed to a fixed
  // keyframe animation (re-aiming WAAPI keyframes every frame stalls it). Reduce Motion: no animation.
  const perfGrid = wrap.querySelector('.remote-perf-grid');
  const gridEl = perfGrid instanceof HTMLElement ? perfGrid : null;
  type CardBox = { cx: number; cy: number; width: number; height: number };
  type CardFlip = { from: CardBox; start: number; moved: boolean; resized: boolean; duration: number };
  /** Last seen visual boxes (resting, or mid-flight while a flip runs). */
  const cardBoxes = new Map<HTMLElement, CardBox>();
  const cardFlips = new Map<HTMLElement, CardFlip>();
  let flipRaf = 0;
  /** Where the card is drawn right now (transforms included). */
  const visualBox = (el: HTMLElement): CardBox => {
    const r = el.getBoundingClientRect();
    const g = gridEl ? gridEl.getBoundingClientRect() : { left: 0, top: 0, width: 0 };
    return { cx: r.left + r.width / 2 - (g.left + g.width / 2), cy: r.top + r.height / 2 - g.top + (gridEl?.scrollTop ?? 0), width: r.width, height: r.height };
  };
  /** Where layout puts the card (transforms ignored), same coordinates. */
  const layoutBox = (el: HTMLElement): CardBox => {
    const gl = gridEl?.offsetLeft ?? 0;
    const gt = gridEl?.offsetTop ?? 0;
    const gw = gridEl?.offsetWidth ?? 0;
    return { cx: el.offsetLeft + el.offsetWidth / 2 - (gl + gw / 2), cy: el.offsetTop + el.offsetHeight / 2 - gt, width: el.offsetWidth, height: el.offsetHeight };
  };
  const snapshotCards = (): void => {
    cardBoxes.clear();
    for (const el of perfChartSections.values()) if (!el.hidden) cardBoxes.set(el, visualBox(el));
  };
  // Two overlapping beats rather than one blur: the move leads (320 ms) and the resize (300 ms)
  // joins in while it is under way — halfway through for a card that is growing (two columns → one),
  // almost at once for a card that is shrinking (one → two), so it has mostly shrunk by the time it
  // reaches a slot that is narrower than it was. A move-only or resize-only flip takes 260 ms.
  const FLIP_TRAVEL_MS = 320;
  const FLIP_RESIZE_AT_GROW_MS = 160;
  const FLIP_RESIZE_AT_SHRINK_MS = 60;
  const FLIP_RESIZE_MS = 300;
  const FLIP_SOLO_MS = 260;
  const flipResizeAt = (from: CardBox, to: CardBox): number => (from.width * from.height < to.width * to.height ? FLIP_RESIZE_AT_GROW_MS : FLIP_RESIZE_AT_SHRINK_MS);
  const easeOut = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
  /** The transform that draws a card between `from` and `to` (its live layout box) at time `t`. */
  const flipTransformAt = (from: CardBox, to: CardBox, moved: boolean, resized: boolean, t: number): string => {
    const pm = !moved ? 1 : easeOut(t / (resized ? FLIP_TRAVEL_MS : FLIP_SOLO_MS));
    const ps = !resized ? 1 : moved ? easeOut((t - flipResizeAt(from, to)) / FLIP_RESIZE_MS) : easeOut(t / FLIP_SOLO_MS);
    const tx = (from.cx - to.cx) * (1 - pm);
    const ty = (from.cy - to.cy) * (1 - pm);
    const sx = from.width / to.width;
    const sy = from.height / to.height;
    return `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${(sx + (1 - sx) * ps).toFixed(4)}, ${(sy + (1 - sy) * ps).toFixed(4)})`;
  };
  const stepFlips = (now: number): void => {
    flipRaf = 0;
    for (const [el, flip] of cardFlips) {
      const t = now - flip.start;
      const to = layoutBox(el);
      if (t >= flip.duration || el.hidden || to.width === 0 || to.height === 0) {
        el.style.transform = '';
        el.style.transformOrigin = '';
        cardFlips.delete(el);
        continue;
      }
      el.style.transform = flipTransformAt(flip.from, to, flip.moved, flip.resized, t);
    }
    if (cardFlips.size > 0) flipRaf = requestAnimationFrame(stepFlips);
    // Resting boxes once everything has landed, so the next flip starts from where the cards are.
    else snapshotCards();
  };
  const flipCards = (): void => {
    if (!prefersReducedMotion()) {
      const now = performance.now();
      for (const el of perfChartSections.values()) {
        const prev = cardBoxes.get(el);
        if (el.hidden || !prev || prev.width === 0 || prev.height === 0) continue;
        // A flip still running is measured at its visual position (`prev`) and restarted from there.
        cardFlips.delete(el);
        el.style.transform = '';
        el.style.transformOrigin = '';
        const to = layoutBox(el);
        if (to.width === 0 || to.height === 0) continue;
        const moved = Math.abs(prev.cx - to.cx) >= 1 || Math.abs(prev.cy - to.cy) >= 1;
        const resized = Math.abs(prev.width / to.width - 1) >= 0.01 || Math.abs(prev.height / to.height - 1) >= 0.01;
        if (!moved && !resized) continue;
        const duration = moved && resized ? Math.max(FLIP_TRAVEL_MS, flipResizeAt(prev, to) + FLIP_RESIZE_MS) : FLIP_SOLO_MS;
        // The entrance animation pins these cards' origin to top centre; the flip maths is about the centre.
        el.style.transformOrigin = '50% 50%';
        el.style.transform = flipTransformAt(prev, to, moved, resized, 0);
        cardFlips.set(el, { from: prev, start: now, moved, resized, duration });
      }
      if (cardFlips.size > 0 && !flipRaf) flipRaf = requestAnimationFrame(stepFlips);
    }
    snapshotCards();
  };
  wrapUiAc.signal.addEventListener('abort', () => {
    if (flipRaf) cancelAnimationFrame(flipRaf);
    flipRaf = 0;
    for (const el of cardFlips.keys()) {
      el.style.transform = '';
      el.style.transformOrigin = '';
    }
    cardFlips.clear();
  });
  // The column count is read off the computed track list; a resize that keeps it only refreshes the
  // boxes (the step loop already follows the slot), so the flip animates the reflow, not the slide.
  // The cards are observed too: when the sidebar toggles, the columns flip a frame before the grid's
  // own size moves, and the cards' sizes change on that first frame.
  if (gridEl) {
    let perfGridTracks = 0;
    const gridResize = new ResizeObserver(() => {
      const tracks = getComputedStyle(gridEl).gridTemplateColumns.split(' ').length;
      if (tracks !== perfGridTracks) {
        perfGridTracks = tracks;
        flipCards();
      } else {
        snapshotCards();
      }
    });
    gridResize.observe(gridEl);
    for (const el of perfChartSections.values()) gridResize.observe(el);
    wrapUiAc.signal.addEventListener('abort', () => gridResize.disconnect());
  }
  /** Applies `chartOrder`: hidden cards, CSS `order`, and the two "no empty cell" rules — a single
   *  card centers in the whole grid, the last card of an odd set centers in its own row. */
  function applyChartVisibility(): void {
    // The Hermes cards stay on the layout but only take a slot while an RSG 2.0 app is in front.
    const visible = chartOrder.filter((id) => !isRsgPerfChartId(id) || tsCharts.available());
    const n = visible.length;
    for (const id of PERF_CHART_IDS) {
      const el = perfChartSections.get(id);
      if (!el) continue;
      const idx = visible.indexOf(id);
      el.hidden = idx < 0;
      el.style.order = idx < 0 ? '' : String(idx + 1);
      el.toggleAttribute('data-perf-last-odd', idx >= 0 && n > 1 && n % 2 === 1 && idx === n - 1);
    }
    if (perfGrid instanceof HTMLElement) perfGrid.dataset.visibleCount = String(n);
    const none = wrap.querySelector('[data-perf-grid-empty]');
    if (none instanceof HTMLElement) none.hidden = n > 0;
    // The header strip follows the card: its three tiles are the first three tileable charts of
    // this order (a chart that is not on the card is not collected either).
    syncDevicePanelPerfStrip();
    extra.setEnabled(new Set(chartOrder));
    tsCharts.setEnabled(new Set(chartOrder));
    flipCards();
  }
  // An RSG 2.0 app arriving in / leaving the foreground shows or hides the Hermes cards.
  panel.addEventListener(RSG_APP_CHANGED_EVENT, () => applyChartVisibility(), { signal: wrapUiAc.signal });
  // So does the Settings → RSG 2.0 JavaScript-charts switch.
  wrapUiAc.signal.addEventListener('abort', onRsgJsChartsChanged(() => applyChartVisibility()), { once: true });
  function persistChartLayout(): void {
    if (!deviceKey) return;
    void setDevicePerformanceLayoutPref(deviceKey, {
      shown: [...chartOrder],
      hidden: PERF_CHART_IDS.filter((id) => !chartOrder.includes(id)),
      beaconMarkers,
      appId: monitorAppId
    });
  }
  /** Installed apps for the Monitored App picker — cached per panel, `refresh` refetches. */
  async function loadInstalledApps(refresh: boolean): Promise<Array<{ id: string; name: string }> | null> {
    if (!refresh && installedApps) return installedApps;
    const r = await loadAppsAndInputs(api);
    if (!r.success) return installedApps;
    installedApps = r.apps.map((a) => ({ id: a.id, name: a.name }));
    return installedApps;
  }
  /** Switch the app the charts follow; the foreground flag is re-derived from the last reading
   *  so polling pauses or resumes at once, then a fresh reading is requested. */
  function setMonitorApp(id: string, persist: boolean): void {
    monitorAppId = id || 'dev';
    const last = activeApp.last;
    devAppForeground = last && last.ok ? monitoredForeground(last) : null;
    applyPerformanceUiState();
    if (persist) persistChartLayout();
    void activeApp.read(0);
  }
  const perfWrap = wrap.querySelector('[data-remote-performance-wrap]');
  const pausedNav = panel.querySelector('[data-device-panel-paused-nav]');
  const launchNavBtn = panel.querySelector('[data-paused-launch-dev]');
  const sideloadNavBtn = panel.querySelector('[data-paused-goto-sideload]');

  /** Set when `/query/apps` is checked (Dev App tab); drives header Launch vs Sideload. */
  let devAppSideloadInstalled: boolean | null = null;
  let metricsPaused = false;

  function pausedNavMessage(installed: boolean | null): {
    full: string;
    short: string;
    title: string;
  } {
    if (monitorAppId !== 'dev') {
      const full = S.devApp.pausedAppFull(monitoredAppName());
      return { full, short: S.devApp.pausedLaunchShort, title: full };
    }
    if (installed === false) {
      return {
        full: S.devApp.pausedSideloadFull,
        short: S.devApp.pausedSideloadShort,
        title: S.devApp.pausedSideloadFull
      };
    }
    if (installed === true) {
      return {
        full: S.devApp.pausedLaunchFull,
        short: S.devApp.pausedLaunchShort,
        title: S.devApp.pausedLaunchFull
      };
    }
    return {
      full: S.devApp.pausedUnknownFull,
      short: S.devApp.pausedUnknownShort,
      title: S.devApp.pausedUnknownFull
    };
  }

  function updateDevicePanelPausedNav(): void {
    if (pausedNav instanceof HTMLElement) {
      pausedNav.hidden = !metricsPaused;
    }
    // A store / beta app was picked from the installed list, so it is launchable; the sideload
    // prompt only ever applies to the Dev App.
    const storeApp = monitorAppId !== 'dev';
    const ready = metricsPaused && (storeApp || devAppSideloadInstalled !== null);
    if (launchNavBtn instanceof HTMLButtonElement) {
      launchNavBtn.hidden = !(ready && (storeApp || devAppSideloadInstalled === true));
    }
    if (sideloadNavBtn instanceof HTMLButtonElement) {
      sideloadNavBtn.hidden = !(ready && !storeApp && devAppSideloadInstalled === false);
    }
    const msg = pausedNavMessage(metricsPaused ? devAppSideloadInstalled : null);
    const textWrap = panel.querySelector('.device-panel-paused-nav-text');
    const fullEl = panel.querySelector('[data-paused-text-full]');
    const shortEl = panel.querySelector('[data-paused-text-short]');
    if (textWrap instanceof HTMLElement) {
      textWrap.title = msg.title;
    }
    if (fullEl) fullEl.textContent = msg.full;
    if (shortEl) shortEl.textContent = msg.short;
  }

  panel.addEventListener(
    'dev-app-sideload-state',
    (e: Event) => {
      const ce = e as CustomEvent<{ installed?: boolean }>;
      if (!ce.detail || typeof ce.detail.installed !== 'boolean') return;
      devAppSideloadInstalled = ce.detail.installed;
      updateDevicePanelPausedNav();
    },
    { signal: wrapUiAc.signal }
  );

  function isPerfPressed(): boolean {
    return perfToggle instanceof HTMLButtonElement && perfToggle.getAttribute('aria-pressed') === 'true';
  }

  /** Sets pressed state and swaps the visible Show/Hide label — no separate highlight style. */
  function setPerfPressed(next: boolean): void {
    if (!(perfToggle instanceof HTMLButtonElement)) return;
    perfToggle.setAttribute('aria-pressed', String(next));
    const label = perfToggle.querySelector('[data-remote-performance-label]');
    if (label) label.textContent = next ? S.app.hideDevicePerformance : S.app.showDevicePerformance;
  }

  function applyPerformanceUiState(): void {
    if (!(perfToggle instanceof HTMLButtonElement)) return;

    if (perfWrap instanceof HTMLElement) {
      perfWrap.hidden = !developerEnabled;
    }

    const pressed = isPerfPressed();
    const wantPerformance = developerEnabled && pressed;
    wrap.setAttribute('data-remote-layout', wantPerformance ? 'performance' : 'solo');
    extra.setLayoutShown(wantPerformance);
    tsCharts.setLayoutShown(wantPerformance);
    metricsPaused = wantPerformance && devAppForeground === false;
    updateDevicePanelPausedNav();

    /* Hidden: only enable when dev is foreground. Showing: always allow hiding (incl. paused / unknown). */
    perfToggle.disabled = !pressed && devAppForeground !== true;

    if (!developerEnabled) {
      perfToggle.removeAttribute('title');
    } else if (devAppForeground !== true && !pressed) {
      perfToggle.title = monitorAppId === 'dev' ? S.devApp.bringDevAppToForegroundTitle : S.devApp.bringAppToForegroundTitle(monitoredAppName());
    } else if (devAppForeground === false && pressed) {
      perfToggle.title = pausedNavMessage(devAppSideloadInstalled).title;
    } else {
      perfToggle.title = S.app.devicePerformanceToggleTitle;
    }

    if (!wantPerformance) {
      lastMetricsErrorToast = null;
      errStreak = 0;
      objectsMissStreak = 0;
      chartSessionStartMs = null;
      lastChanperfMemLimitBytes = null;
      lastGfxTextureMaxBytes = null;
    } else if (chartSessionStartMs == null && devAppForeground === true) {
      chartSessionStartMs = Date.now();
    }

    applyChartVisibility();
    renderCharts(wrap);
    reschedule();
    syncActiveAppSubscription();
  }

  /** While the card is shown, keep the shared active-app poller at the sampling cadence — the
   *  sampler itself stops when the Dev App is backgrounded, and this is what notices it coming back. */
  let activeAppUnsubscribe: (() => void) | null = null;
  function syncActiveAppSubscription(): void {
    const want = !destroyed && developerEnabled && isPerfPressed() && !isDeviceKnownOffline();
    if (want && !activeAppUnsubscribe) activeAppUnsubscribe = activeApp.subscribe(Math.max(2000, DEVICE_METRICS_SAMPLE_INTERVAL_MS));
    if (!want && activeAppUnsubscribe) {
      activeAppUnsubscribe();
      activeAppUnsubscribe = null;
    }
  }

  /** Action Script `devicePerformance`: show the Device Performance view when it was off (solo) so capture can run. */
  async function enableDevicePerformanceForCapture(): Promise<boolean> {
    if (destroyed) return false;
    if (!developerEnabled) return false;
    if (wrap.getAttribute('data-remote-layout') === 'performance') return true;
    if (!(perfToggle instanceof HTMLButtonElement)) return false;
    /* Programmatically match pressing “Show Device Performance” (may be disabled in solo until dev is foreground). */
    perfToggle.disabled = false;
    setPerfPressed(true);
    if (REMEMBER_DEVICE_PERFORMANCE_PER_DEVICE && deviceKey) {
      try {
        await setDevicePerformanceShownPref(deviceKey, true);
      } catch {
        /* non-fatal */
      }
    }
    applyPerformanceUiState();
    const ok = wrap.getAttribute('data-remote-layout') === 'performance';
    if (ok && panel.classList.contains('active') && document.visibilityState === 'visible') {
      showToast(S.devApp.showDevicePerfAutoOnToast, 'info', undefined, panel);
    }
    return ok;
  }

  async function applyPersistedShownPreference(): Promise<void> {
    if (!(perfToggle instanceof HTMLButtonElement)) return;
    const remember = REMEMBER_DEVICE_PERFORMANCE_PER_DEVICE;
    const persisted =
      remember && deviceKey ? await getDevicePerformanceShownPref(deviceKey) : false;
    setPerfPressed(!!(developerEnabled && persisted));
    applyPerformanceUiState();
  }

  if (perfToggle instanceof HTMLButtonElement) {
    perfToggle.addEventListener(
      'click',
      async () => {
        setPerfPressed(!isPerfPressed());
        // Match the gating used by applyPersistedShownPreference: the pref is scoped
        // per-device, so skip the write when we have no device key.
        if (REMEMBER_DEVICE_PERFORMANCE_PER_DEVICE && deviceKey) {
          await setDevicePerformanceShownPref(deviceKey, isPerfPressed());
        }
        applyPerformanceUiState();
      },
      { signal: wrapUiAc.signal }
    );

    void applyPersistedShownPreference();
    void getDevicePerformanceLayoutPref(deviceKey).then((layout) => {
      if (destroyed || !layout) return;
      const shown = layout.shown.filter(isPerfChartId);
      // Charts this build knows but the saved layout does not mention were added later: show them.
      // An empty `next` is a real choice (every chart listed as hidden), not a missing entry.
      chartOrder = [...shown, ...PERF_CHART_IDS.filter((id) => !shown.includes(id) && !layout.hidden.includes(id))];
      beaconMarkers = layout.beaconMarkers !== false;
      extra.setBeaconMarkers(beaconMarkers);
      if (layout.appId && layout.appId !== monitorAppId) setMonitorApp(layout.appId, false);
      applyChartVisibility();
      renderCharts(wrap);
    });

    if (perfCloseBtn instanceof HTMLButtonElement) {
      perfCloseBtn.addEventListener(
        'click',
        () => {
          if (isPerfPressed()) perfToggle.click();
        },
        { signal: wrapUiAc.signal }
      );
    }
    // Gear in the card header, and the "Choose Charts" shortcut in the all-removed empty state —
    // the modal grows out of whichever one was clicked.
    const openLayoutEditor = (opener: HTMLElement): void => {
      openPerfChartsModal(opener, chartOrder, (next) => {
        chartOrder = next;
        applyChartVisibility();
        renderCharts(wrap);
        persistChartLayout();
      }, {
        beaconMarkers,
        onBeaconMarkers: (on) => {
          beaconMarkers = on;
          extra.setBeaconMarkers(on);
          renderCharts(wrap);
          persistChartLayout();
        },
        appId: monitorAppId,
        onAppId: (id) => setMonitorApp(id, true),
        loadApps: loadInstalledApps,
        // The panel header shows the current display name (renames included); the context name is the fallback.
        deviceName: panel.querySelector('.panel-device-name-text')?.textContent?.trim() || ctx.deviceName || ''
      });
    };
    for (const btn of [perfChartsBtn, wrap.querySelector('[data-perf-grid-empty-choose]')]) {
      if (btn instanceof HTMLButtonElement) btn.addEventListener('click', () => openLayoutEditor(btn), { signal: wrapUiAc.signal });
    }
  } else {
    renderCharts(wrap);
    reschedule();
  }

  // Reload handled centrally by `app-settings-change-bus`; we only react here.
  unsubSettings = onAppSettingsChanged(() => {
    rebuildMetricRings();
    renderCharts(wrap);
    reschedule();
    // Re-apply the CURRENT on-screen Device Performance state, NOT the persisted preference. A settings save
    // (e.g. changing the app language, which routes through the General "Save" button and fires
    // AppSettingsUpdated) must not silently turn off a Device Performance view the user toggled on
    // ad hoc — `applyPersistedShownPreference()` would reset the toggle to the persisted default
    // (off, unless "remember Device Performance per device" is enabled) and hide the live charts mid-session.
    applyPerformanceUiState();
  });

  // Live locale switch: repaint the charts so the SVG axis labels ("now", y-ticks) and the header
  // performance strip pick up the new language immediately. Pure draws — they never touch the poll
  // timer, so relabeling can't stop the charts. (The axis is memoized behind a signature that now
  // includes the locale, so this repaint actually rebuilds the labels.)
  registerPanelRetranslate(panel, () => {
    renderCharts(wrap);
    syncDevicePanelPerfStrip();
    // The Show/Hide label and title are JS-rendered S.* strings, not static `data-i18n` text —
    // re-derive them for the new locale (re-applying the same pressed state is a no-op otherwise).
    if (perfToggle instanceof HTMLButtonElement) {
      setPerfPressed(isPerfPressed());
      applyPerformanceUiState();
    }
  });

  panel.addEventListener(
    'dev-app-active-polled',
    (e: Event) => {
      const ce = e as CustomEvent<{ active: boolean; ok?: boolean; appId?: string | null }>;
      if (!ce.detail || typeof ce.detail.active !== 'boolean') return;
      // When the active-app query errors (ok === false), keep the previous
      // foreground state so a flaky network tick doesn't pause Device Performance
      // or flip the Launch banner to "paused".
      if (ce.detail.ok === false) return;
      const fg = monitoredForeground(ce.detail);
      if (fg === devAppForeground) return;
      devAppForeground = fg;
      devLog('[Remote metrics] dev-app-active-polled received', {
        deviceKey,
        active: ce.detail.active,
        developerEnabled,
        isPerformanceLayout: isPerformanceLayout(),
        isDeviceKnownOffline: isDeviceKnownOffline(),
        shouldPoll: shouldPoll()
      });
      applyPerformanceUiState();
    },
    { signal: wrapUiAc.signal }
  );

  /** Dispatched by `checkDeviceConnection` (renderer/app.ts) whenever it refreshes this device's
   *  info from a health check — the only way this module learns a Developer Mode flag it didn't
   *  have at setup time (see the `developerEnabled` comment above). */
  panel.addEventListener(
    'device-info-refreshed',
    (e: Event) => {
      const ce = e as CustomEvent<{ device?: { developerEnabled?: boolean } }>;
      const next = ce.detail?.device?.developerEnabled === true;
      if (next === developerEnabled) return;
      developerEnabled = next;
      applyPerformanceUiState();
    },
    { signal: wrapUiAc.signal }
  );

  function cloneMetricsSnapshotForActionScript(): MetricsRingSnapshot {
    const c = (r: Array<number | null>) => [...r];
    const cRows = (r: Array<ObjectCountRow[] | null>) => r.map((slot) => slot?.map((row) => ({ ...row })) ?? null);
    return {
      ringCpuUser: c(ringCpuUser),
      ringCpuSys: c(ringCpuSys),
      ringMemUsed: c(ringMemUsed),
      ringMemRes: c(ringMemRes),
      ringMemAnon: c(ringMemAnon),
      ringMemShared: c(ringMemShared),
      ringMemFile: c(ringMemFile),
      ringMemSwap: c(ringMemSwap),
      ringGfxTexture: c(ringGfxTexture),
      ringGfxSystem: c(ringGfxSystem),
      ringGfxLimit: c(ringGfxLimit),
      ringObjTotal: c(ringObjTotal),
      ringObjectRows: cRows(ringObjectRows),
      ringObjectGroups: ringObjectGroups.map(
        (slot) => slot?.map((g) => ({ ...g, rows: g.rows.map((row) => ({ ...row })) })) ?? null
      ),
      extra: extra.snapshot(),
      ts: tsCharts.snapshot(),
      ringMemLimit: c(ringMemLimit),
      ringObjTotalBytes: c(ringObjTotalBytes),
      ringFaultsMinorPerSec: c(ringFaultsMinorPerSec),
      ringFaultsMajorPerSec: c(ringFaultsMajorPerSec),
      ringSampleAt: c(ringSampleAt),
      lastObjectRows: lastObjectRows.map((r) => ({ ...r })),
      lastObjectTotalBytes,
      lastChanperfMemUsed,
      lastChanperfMemLimitBytes,
      graphicsSeen,
      chartSessionStartMs,
      procStatSeen,
      lastProcStat: lastProcStat ? { ...lastProcStat } : null,
      procStatUptimeAnchorMs
    };
  }

  // ── `device_performance_metrics` MCP tool (packages/roku-dev-studio-api/lib/operations.ts) ──
  const MCP_METRICS_DEFAULT_WINDOW_SEC = 60;
  const MCP_METRICS_DEFAULT_MAX_SAMPLES = 120;
  const MCP_METRICS_HARD_MAX_SAMPLES = 500;

  type McpDevicePerformanceMetricsArgs = {
    charts?: unknown;
    windowSec?: unknown;
    maxSamples?: unknown;
    /** Thread name (e.g. `ui:Main`, a Task node name) or hex thread id — scopes `o` to that thread. */
    thread?: unknown;
  };

  /** Default = the original three; the extra Resource Monitor charts are opt-in by id. */
  function normalizeMcpMetricsCharts(raw: unknown): PerfChartId[] {
    const defaults: PerfChartId[] = ['cpu', 'memory', 'objects'];
    if (!Array.isArray(raw) || raw.length === 0) return defaults;
    const picked = raw.filter(isPerfChartId);
    return picked.length > 0 ? Array.from(new Set(picked)) : defaults;
  }

  /** Builds the `device_performance_metrics` MCP tool response: a time-sliced, optionally
   *  downsampled, compactly-keyed view of the same rings the chart cards plot from (see the
   *  matching short-key convention already used by the chart-export feature above). */
  function buildMcpDevicePerformanceMetrics(args: McpDevicePerformanceMetricsArgs): Record<string, unknown> {
    const snap = cloneMetricsSnapshotForActionScript();
    const charts = normalizeMcpMetricsCharts(args?.charts);
    const wantCpu = charts.includes('cpu');
    const wantMemory = charts.includes('memory');
    const wantObjects = charts.includes('objects');
    const wantFps = charts.includes('fps');
    const wantSg = charts.includes('sgnodes');
    const wantReg = charts.includes('registry');
    const wantRdv = charts.includes('rendezvous');
    const wantBeacons = charts.includes('beacons');
    const wantJsHeap = charts.includes('jsheap');
    const wantJsCpu = charts.includes('jscpu');
    const wantJsAlloc = charts.includes('jsalloc');
    const x = snap.extra;
    const t = snap.ts;

    const rawWindowSec =
      typeof args?.windowSec === 'number' && Number.isFinite(args.windowSec)
        ? args.windowSec
        : MCP_METRICS_DEFAULT_WINDOW_SEC;
    const windowSec = Math.max(1, rawWindowSec);
    const rawMaxSamples =
      typeof args?.maxSamples === 'number' && Number.isFinite(args.maxSamples)
        ? Math.round(args.maxSamples)
        : MCP_METRICS_DEFAULT_MAX_SAMPLES;
    const maxSamples = Math.min(MCP_METRICS_HARD_MAX_SAMPLES, Math.max(1, rawMaxSamples));

    const threadQuery = typeof args?.thread === 'string' ? args.thread.trim().toLowerCase() : '';
    // Exact `id|name` key first (unambiguous), then name, then id — two same-named Tasks resolve to
    // the first one, and one thread id shared by several groups resolves to the first unless the
    // caller names the group; `threads` carries both id and name to build the key from.
    const matchThread = (groups: ObjectCountGroup[] | null): ObjectCountGroup | null =>
      groups && threadQuery
        ? (groups.find((g) => g.key.toLowerCase() === threadQuery) ??
          groups.find((g) => g.name.toLowerCase() === threadQuery) ??
          groups.find((g) => g.id.toLowerCase() === threadQuery) ??
          null)
        : null;
    let latestGroups: ObjectCountGroup[] | null = null;
    for (let i = snap.ringObjectGroups.length - 1; i >= 0 && latestGroups == null; i--) {
      latestGroups = snap.ringObjectGroups[i];
    }
    const latestMatch = matchThread(latestGroups);

    const cutoffMs = Date.now() - windowSec * 1000;
    const qualifying: number[] = [];
    for (let i = 0; i < snap.ringSampleAt.length; i++) {
      const ts = snap.ringSampleAt[i];
      if (ts != null && ts >= cutoffMs) qualifying.push(i);
    }

    // Evenly-spaced pick across the qualifying range (not a truncated tail) so a long window
    // still shows its overall shape rather than just its most recent slice.
    let selected = qualifying;
    let downsampled = false;
    if (qualifying.length > maxSamples) {
      downsampled = true;
      const step = (qualifying.length - 1) / (maxSamples - 1);
      const thinned: number[] = [];
      for (let k = 0; k < maxSamples; k++) thinned.push(qualifying[Math.round(k * step)]);
      selected = Array.from(new Set(thinned));
    }

    const samples: Record<string, unknown> = {};
    for (const i of selected) {
      const ts = snap.ringSampleAt[i];
      if (ts == null) continue;
      const entry: Record<string, unknown> = {};
      if (wantCpu) {
        const u = snap.ringCpuUser[i];
        const k = snap.ringCpuSys[i];
        entry.c = {
          t: u != null && k != null ? Math.round((u + k) * 100) / 100 : null,
          u,
          k,
          mnf: snap.ringFaultsMinorPerSec[i],
          mjf: snap.ringFaultsMajorPerSec[i]
        };
      }
      if (wantMemory) {
        entry.m = {
          sys: {
            u: exportBytesToMb(snap.ringMemUsed[i]),
            r: exportBytesToMb(snap.ringMemRes[i]),
            a: exportBytesToMb(snap.ringMemAnon[i]),
            sh: exportBytesToMb(snap.ringMemShared[i]),
            f: exportBytesToMb(snap.ringMemFile[i]),
            sw: exportBytesToMb(snap.ringMemSwap[i]),
            l: exportBytesToMb(snap.ringMemLimit[i])
          },
          gfx: {
            tx: exportBytesToMb(snap.ringGfxTexture[i]),
            gs: exportBytesToMb(snap.ringGfxSystem[i]),
            l: exportBytesToMb(snap.ringGfxLimit[i])
          }
        };
      }
      if (wantObjects) {
        const scoped = threadQuery ? matchThread(snap.ringObjectGroups[i]) : null;
        const rows = threadQuery ? (scoped?.rows ?? null) : snap.ringObjectRows[i];
        entry.o = {
          to: threadQuery ? (scoped?.count ?? null) : snap.ringObjTotal[i],
          tb: threadQuery ? (scoped?.bytes ?? null) : snap.ringObjTotalBytes[i],
          top: rows ? rows.map((r, rank) => ({ r: rank + 1, l: r.label, c: r.count, b: r.bytes ?? null })) : []
        };
      }
      if (wantFps) entry.f = { fps: x.fps[i] };
      if (wantSg) entry.g = { t: x.sgTotal[i], b: x.sgBytes[i] };
      if (wantReg) entry.r = { u: x.regUsed[i], l: x.regMax[i] };
      if (wantRdv) entry.v = { c: x.rdvCount[i], ms: x.rdvMs[i] };
      samples[exportIsoTs(ts)] = entry;
    }

    const legend: Record<string, unknown> = {};
    if (wantCpu) {
      legend.c = {
        name: 'cpu',
        t: 'Total CPU %',
        u: 'User CPU %',
        k: 'Kernel CPU %',
        mnf: 'Minor faults/sec',
        mjf: 'Major faults/sec'
      };
    }
    if (wantMemory) {
      legend.m = {
        name: 'memory',
        sys: 'System-domain memory (chanperf)',
        gfx: 'Graphics-domain memory (r2d2-bitmaps)',
        'sys.u': 'Used',
        'sys.r': 'Resident',
        'sys.a': 'Anonymous',
        'sys.sh': 'Shared',
        'sys.f': 'File-backed',
        'sys.sw': 'Swap',
        'sys.l': 'Limit (cap)',
        'gfx.tx': 'Texture',
        'gfx.gs': 'System (graphics-domain memory)',
        'gfx.l': 'Texture limit (cap)'
      };
    }
    if (wantObjects) {
      legend.o = {
        name: 'objects',
        scope: threadQuery
          ? `thread "${String(args.thread).trim()}" only — null to/tb on polls where it was not running`
          : 'all threads',
        to: 'Total object count (all types)',
        tb: 'Total object memory in bytes (all types)',
        top: 'Top-10 object types this poll: [{r:rank, l:label, c:count, b:bytes}]'
      };
    }

    if (wantFps) legend.f = { name: 'fps', fps: 'Rendered graphics frames per second' };
    if (wantSg) legend.g = { name: 'sgnodes', t: 'Total SceneGraph nodes', b: 'Static node memory in bytes', sgTop: 'Top-level `sgTop`: latest Top-10 node types [{r, l, c, b}]' };
    if (wantReg) legend.r = { name: 'registry', u: 'Registry bytes used', l: 'Registry limit in bytes' };
    if (wantRdv) legend.v = { name: 'rendezvous', c: 'Rendezvous events since the previous poll', ms: 'Blocked time in that interval (ms)', sites: 'Top-level `rendezvousSites`: call sites within the window [{file, line, count, blockedMs, lastAt}], most blocked first' };
    if (wantBeacons) legend.b = { name: 'beacons', beacons: 'Top-level `beacons`: latest firmware beacons [{key, label, initiate, complete, durationMs}]' };
    if (wantJsHeap) legend.h = { name: 'jsheap', u: 'JS heap used (bytes)', rt: 'Retained — heap right after the last GC (bytes)', t: 'JS heap total (bytes)', gc: 'true on a sample where a garbage collection happened' };
    if (wantJsCpu) legend.j = { name: 'jscpu', b: 'JS thread busy % of the poll window (JS + native + host)', n: 'native %', h: 'host %', functions: 'Top-level `jsFunctions`: top functions by self time over the window [{name, location, selfMs, samples, sharePct}]' };
    if (wantJsAlloc) legend.a = { name: 'jsalloc', ab: 'bytes allocated since the previous poll', functions: 'Top-level `jsAllocFunctions`: top allocating functions over the window [{name, location, bytes, sharePct}]' };
    if (wantJsHeap || wantJsCpu || wantJsAlloc) legend.jsSamples = 'Hermes (RSG 2.0) charts sample on the TypeScript Heap Poll cadence, so they carry their own `jsSamples` map keyed by ISO timestamp (h/j/a per entry) instead of joining `samples`; `jsSession` is the inspector state (off, connecting, attached, unreachable).';

    const firstTs = selected.length > 0 ? snap.ringSampleAt[selected[0]] : null;
    const lastTs = selected.length > 0 ? snap.ringSampleAt[selected[selected.length - 1]] : null;
    const actualWindowSec = firstTs != null && lastTs != null ? Math.max(0, (lastTs - firstTs) / 1000) : 0;

    const data: Record<string, unknown> = {
      charts,
      devicePerformanceEnabled: snap.ringSampleAt.some((v) => v != null),
      requestedWindowSec: windowSec,
      actualWindowSec: Math.round(actualWindowSec * 10) / 10,
      sampleCount: selected.length,
      downsampled,
      ...(wantMemory ? { units: { memory: 'MB' } } : {}),
      // Latest per-thread totals (Roku OS 14.6+; empty on older firmware) so callers can discover
      // thread names/ids to pass as `thread`.
      ...(wantObjects
        ? {
            threads: (latestGroups ?? []).map((g) => ({ i: g.id, n: g.name, c: g.count, b: g.bytes })),
            ...(threadQuery
              ? {
                  threadFilter: {
                    requested: String(args.thread).trim(),
                    matched: latestMatch != null,
                    ...(latestMatch ? { id: latestMatch.id, name: latestMatch.name } : {})
                  }
                }
              : {})
          }
        : {}),
      legend,
      samples
    };
    const uncollected = (charts as string[]).filter((c) => isPerfChartId(c) && !chartOrder.includes(c));
    if (uncollected.length > 0) {
      data.uncollected = uncollected;
      data.uncollectedNote = 'Not on this device\'s Device Performance card, so nothing is collected for them; add them with Choose Charts.';
    }
    if (wantCpu) data.cpuProcessSnapshot = buildCpuProcessSnapshot(snap);
    if (wantSg) data.sgTop = x.sgRows.map((r, i) => ({ r: i + 1, l: r.label, c: r.count, b: r.bytes ?? null }));
    if (wantBeacons) {
      data.beacons = x.beacons.map((b) => ({
        key: b.key,
        label: b.label,
        initiate: b.initiate,
        complete: b.complete,
        durationMs: b.initiate != null && b.complete != null ? b.complete - b.initiate : null
      }));
    }
    if (wantRdv) data.rendezvousSites = x.rdvSites;
    if (wantRdv || wantBeacons) data.tracking = x.tracking;
    if (wantJsHeap || wantJsCpu || wantJsAlloc) {
      const js: Record<string, Record<string, unknown>> = {};
      const sinceMs = Date.now() - windowSec * 1000;
      for (let i = 0; i < t.sampleAt.length; i++) {
        const ts = t.sampleAt[i];
        if (ts == null || ts < sinceMs) continue;
        const e: Record<string, unknown> = {};
        if (wantJsHeap) e.h = { u: t.heapUsed[i], rt: t.retained[i], t: t.heapTotal[i], gc: t.gc[i] === 1 };
        if (wantJsCpu) e.j = { b: t.cpuBusy[i], n: t.cpuNative[i], h: t.cpuHost[i] };
        if (wantJsAlloc) e.a = { ab: t.allocBytes[i] };
        js[exportIsoTs(ts)] = e;
      }
      data.jsSamples = js;
      data.jsSession = t.session;
      data.jsPollMs = t.heapPollMs;
      if (wantJsCpu) data.jsFunctions = t.cpuFunctions.map((f) => ({ name: f.name, location: f.location, selfMs: Math.round(f.value * 100) / 100, samples: f.samples, sharePct: Math.round(f.sharePct * 10) / 10 }));
      if (wantJsAlloc) data.jsAllocFunctions = t.allocFunctions.map((f) => ({ name: f.name, location: f.location, bytes: f.value, sharePct: Math.round(f.sharePct * 10) / 10 }));
    }
    return data;
  }

  (
    panel as DevicePanelRoot & {
      rokuGetDevicePerformanceMetrics?: (args: unknown) => Promise<{ ok: boolean; data?: unknown; error?: string }>;
    }
  ).rokuGetDevicePerformanceMetrics = async (args: unknown) => {
    try {
      const a = args && typeof args === 'object' && !Array.isArray(args) ? (args as McpDevicePerformanceMetricsArgs) : {};
      return { ok: true, data: buildMcpDevicePerformanceMetrics(a) };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  };

  type PerfCaptureOpts = { shouldStop?: () => boolean; onWaiting?: (show: boolean) => void };

  (
    panel as DevicePanelRoot & {
      rokuDevicePerformanceCapture?: (
        chart: string,
        opts?: PerfCaptureOpts
      ) => ReturnType<typeof runDevicePerformanceCaptureStep>;
    }
  ).rokuDevicePerformanceCapture = (chart, opts) => {
    const id = String(chart ?? '').trim();
    if (!isDevicePerformanceChartId(id)) {
      return Promise.resolve({ success: false, error: S.devApp.invalidChartType });
    }
    return runDevicePerformanceCaptureStep({
      chart: id as DevicePerformanceChartId,
      developerEnabled,
      getWrap: () => wrap,
      cloneLiveRings: cloneMetricsSnapshotForActionScript,
      forceLiveSample: () => forceMetricsSampleForActionScript(),
      redrawCharts: () => renderCharts(wrap),
      ensureDevicePerformanceVisible: enableDevicePerformanceForCapture,
      shouldStop: opts?.shouldStop,
      onWaiting: opts?.onWaiting
    });
  };

  const destroy = (): void => {
    destroyed = true;
    tsCharts.destroy();
    if (activeAppUnsubscribe) {
      activeAppUnsubscribe();
      activeAppUnsubscribe = null;
    }
    clearTimer();
    wrapUiAc.abort();
    document.removeEventListener('visibilitychange', vis);
    mo.disconnect();
    bitmapsModalHandle?.close();
    bitmapsModalHandle = null;
    closeExportMenu();
    extra.destroy();
    if (unsubSettings) unsubSettings();
    delete (
      panel as DevicePanelRoot & { rokuDevicePerformanceCapture?: typeof runDevicePerformanceCaptureStep }
    ).rokuDevicePerformanceCapture;
    delete (panel as DevicePanelRoot & { rokuGetDevicePerformanceMetrics?: unknown })
      .rokuGetDevicePerformanceMetrics;
  };

  (panel as DevicePanelRoot & { _deviceMetricsCleanup?: () => void })._deviceMetricsCleanup = destroy;
}
