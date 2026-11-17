/**
 * Action Script "devicePerformance" step: capture the Remote Section performance chart cards
 * (same DOM as live metrics) via canvas rasterization (`modern-screenshot` / DOM → PNG),
 * without switching device inner tabs or using `capturePage` viewport crops.
 */

import {
  DEVICE_PERFORMANCE_CHART_IDS,
  type DevicePerformanceChartId
} from '../action-scripts/action-registry.js';
import type { ObjectCountRow, ProcStatParsed, ObjectCountGroup } from './remote-metrics-charts.js';
import type { ExtraRingsSnapshot } from './perf-extra-charts.js';
import type { TsRingsSnapshot } from './perf-ts-charts.js';
import { domToPng } from '../../vendor/modern-screenshot.mjs';
import { S } from '@shared/strings/index.js';

/** Internal only: max wall time to wait for first usable metrics sample (not shown in UI). */
const INTERNAL_FIRST_SAMPLE_WAIT_MS = 2000;

/** Target minimum raster width so PDF / saved results stay readable on small app windows. */
const MIN_PERFORMANCE_CHART_EXPORT_WIDTH_PX = 600;
/** Cap `domToPng` scale so tiny chart cards do not allocate enormous canvases; `ensureMinChartExportWidth` covers the gap. */
const MAX_DEVICE_PERFORMANCE_CAPTURE_SCALE = 4;

const SEL_CPU = 'section.remote-card.remote-card-cpu';
const SEL_MEM = 'section.remote-card.remote-card-mem';
const SEL_OBJ = 'section.remote-card.remote-card-objects';
const SEL_FPS = 'section.remote-card.remote-card-fps';
const SEL_SG = 'section.remote-card.remote-card-sgnodes';
const SEL_REG = 'section.remote-card.remote-card-registry';
const SEL_RDV = 'section.remote-card.remote-card-rendezvous';
const SEL_BCN = 'section.remote-card.remote-card-beacons';
const SEL_JSHEAP = 'section.remote-card.remote-card-jsheap';
const SEL_JSCPU = 'section.remote-card.remote-card-jscpu';
const SEL_JSALLOC = 'section.remote-card.remote-card-jsalloc';

/** Chart-card selectors, keyed the same way as the chart-info / export button `data-chart-*` attributes. */
export const PERFORMANCE_CARD_SELECTORS = {
  cpu: SEL_CPU,
  memory: SEL_MEM,
  objects: SEL_OBJ,
  fps: SEL_FPS,
  sgnodes: SEL_SG,
  registry: SEL_REG,
  rendezvous: SEL_RDV,
  beacons: SEL_BCN,
  jsheap: SEL_JSHEAP,
  jscpu: SEL_JSCPU,
  jsalloc: SEL_JSALLOC
} as const;

/** One capture per extra Resource Monitor card (they have no mode switches worth a second shot). */
const EXTRA_CAPTURE_ITEMS: Record<'fps' | 'sgnodes' | 'registry' | 'rendezvous' | 'beacons', PerformanceCaptureItem> = {
  fps: { sel: SEL_FPS, caption: S.devApp.captionFrameRate },
  sgnodes: { sel: SEL_SG, caption: S.devApp.captionSceneGraphNodes },
  registry: { sel: SEL_REG, caption: S.devApp.captionRegistryUsage },
  rendezvous: { sel: SEL_RDV, caption: S.devApp.captionRendezvous },
  beacons: { sel: SEL_BCN, caption: S.devApp.captionBeacons }
};
/** Hermes (RSG 2.0) cards — captured as currently shown; hidden on BrightScript-only devices, so the
 *  "not configured" skip below covers them. */
const TS_CAPTURE_ITEMS: Record<'jsheap' | 'jscpu' | 'jsalloc', PerformanceCaptureItem> = {
  jsheap: { sel: SEL_JSHEAP, caption: S.devApp.captionJsHeap },
  jscpu: { sel: SEL_JSCPU, caption: S.devApp.captionJsCpu },
  jsalloc: { sel: SEL_JSALLOC, caption: S.devApp.captionJsAllocations }
};

type PerformanceCaptureItem = {
  sel: string;
  caption: string;
  /** When set, Count/Memory UI is synced before this capture. */
  objectsMode?: 'count' | 'memory';
  /** When set, CPU % / Process UI is synced before this capture (Process requires proc-stat available). */
  cpuMode?: 'percent' | 'process';
  /** When set, System/Graphics UI is synced before this capture (Graphics requires r2d2-bitmaps available). */
  memMode?: 'system' | 'graphics';
  /** When true, this item is silently skipped if `procStat` is unavailable on the current device. */
  skipIfNoProcStat?: boolean;
  /** When true, this item is silently skipped if `r2d2-bitmaps` is unavailable on the current device. */
  skipIfNoGraphics?: boolean;
};

/**
 * Per-chart capture plan. `cpu` and `aboveAll` emit a Process page in addition to the Graph when
 * the device has produced a `<proc-stat>` block this session; the runner consults the live wrap to
 * decide and filters items with `skipIfNoProcStat: true` if proc-stat is absent.
 */
function performanceCapturePlan(chart: DevicePerformanceChartId): PerformanceCaptureItem[] {
  switch (chart) {
    case 'cpu':
      return [
        { sel: SEL_CPU, caption: S.devApp.captionCpuGraph, cpuMode: 'percent' },
        {
          sel: SEL_CPU,
          caption: S.devApp.captionCpuProcess,
          cpuMode: 'process',
          skipIfNoProcStat: true
        }
      ];
    case 'memory':
      return [
        { sel: SEL_MEM, caption: S.devApp.captionSystemMemory, memMode: 'system' },
        {
          sel: SEL_MEM,
          caption: S.devApp.captionGraphicsMemory,
          memMode: 'graphics',
          skipIfNoGraphics: true
        }
      ];
    case 'objects':
      return [
        { sel: SEL_OBJ, caption: S.devApp.captionObjectsCount, objectsMode: 'count' },
        { sel: SEL_OBJ, caption: S.devApp.captionObjectsMemory, objectsMode: 'memory' }
      ];
    case 'fps':
    case 'sgnodes':
    case 'registry':
    case 'rendezvous':
    case 'beacons':
      return [EXTRA_CAPTURE_ITEMS[chart]];
    case 'jsheap':
    case 'jscpu':
    case 'jsalloc':
      return [TS_CAPTURE_ITEMS[chart]];
    case 'aboveAll':
      return [
        { sel: SEL_CPU, caption: S.devApp.captionCpuGraph, cpuMode: 'percent' },
        {
          sel: SEL_CPU,
          caption: S.devApp.captionCpuProcess,
          cpuMode: 'process',
          skipIfNoProcStat: true
        },
        { sel: SEL_MEM, caption: S.devApp.captionSystemMemory, memMode: 'system' },
        {
          sel: SEL_MEM,
          caption: S.devApp.captionGraphicsMemory,
          memMode: 'graphics',
          skipIfNoGraphics: true
        },
        { sel: SEL_OBJ, caption: S.devApp.captionObjectsCount, objectsMode: 'count' },
        { sel: SEL_OBJ, caption: S.devApp.captionObjectsMemory, objectsMode: 'memory' },
        EXTRA_CAPTURE_ITEMS.fps,
        EXTRA_CAPTURE_ITEMS.sgnodes,
        EXTRA_CAPTURE_ITEMS.registry,
        EXTRA_CAPTURE_ITEMS.rendezvous,
        EXTRA_CAPTURE_ITEMS.beacons,
        TS_CAPTURE_ITEMS.jsheap,
        TS_CAPTURE_ITEMS.jscpu,
        TS_CAPTURE_ITEMS.jsalloc
      ];
    default: {
      const _exhaustive: never = chart;
      return _exhaustive;
    }
  }
}

export function isDevicePerformanceChartId(s: string): s is DevicePerformanceChartId {
  return (DEVICE_PERFORMANCE_CHART_IDS as readonly string[]).includes(s);
}

export type MetricsRingSnapshot = {
  ringCpuUser: Array<number | null>;
  ringCpuSys: Array<number | null>;
  ringMemUsed: Array<number | null>;
  ringMemRes: Array<number | null>;
  ringMemAnon: Array<number | null>;
  ringMemShared: Array<number | null>;
  ringMemFile: Array<number | null>;
  ringMemSwap: Array<number | null>;
  ringGfxTexture: Array<number | null>;
  ringGfxSystem: Array<number | null>;
  /** Texture-memory cap (r2d2-bitmaps) per poll — carried forward like `ringMemLimit`. */
  ringGfxLimit: Array<number | null>;
  ringObjTotal: Array<number | null>;
  /** Full Top-10 breakdown per poll, aligned with `ringSampleAt` — every object type's trend over
   *  time, not just the latest snapshot (`lastObjectRows`). */
  ringObjectRows: Array<ObjectCountRow[] | null>;
  /** Per-thread object groups per poll (`?format=app-and-group-totals`, Roku OS 14.5+); null slots
   *  where the firmware returned none. */
  ringObjectGroups: Array<ObjectCountGroup[] | null>;
  /** Frame Rate / SceneGraph Nodes / Registry / Rendezvous / Beacons rings + latest tables. */
  extra: ExtraRingsSnapshot;
  /** Hermes (RSG 2.0) cards — own time base (`ts.sampleAt`, the TypeScript Heap Poll cadence). */
  ts: TsRingsSnapshot;
  /** Plugin memory cap (chanperf) per poll — carried forward like `lastChanperfMemLimitBytes`. */
  ringMemLimit: Array<number | null>;
  /** Estimated total BrightScript object memory across ALL types (not just the Top-10) per poll. */
  ringObjTotalBytes: Array<number | null>;
  /** Minor / major page-fault rates derived from successive `<proc-stat>` samples. */
  ringFaultsMinorPerSec: Array<number | null>;
  ringFaultsMajorPerSec: Array<number | null>;
  ringSampleAt: Array<number | null>;
  lastObjectRows: ObjectCountRow[];
  lastObjectTotalBytes: number | null;
  lastChanperfMemUsed: number;
  lastChanperfMemLimitBytes: number | null;
  chartSessionStartMs: number | null;
  /** Latched true once chanperf has carried a `<proc-stat>` block (Roku OS 15.2+). */
  procStatSeen: boolean;
  /** Latched true once a `r2d2-bitmaps` query has succeeded. */
  graphicsSeen: boolean;
  lastProcStat: ProcStatParsed | null;
  /** Wall ms `lastProcStat`'s pid was first observed (resets on a channel respawn) — pairs with
   *  `lastProcStat` to derive "Channel Uptime" at any later wall time (e.g. export time). */
  procStatUptimeAnchorMs: number | null;
};

function snapHasChanperf(snap: MetricsRingSnapshot): boolean {
  return snap.ringCpuUser.some((v) => v != null) && snap.ringCpuSys.some((v) => v != null);
}

function snapHasObjectSignal(snap: MetricsRingSnapshot): boolean {
  if (snap.lastObjectRows.length > 0) return true;
  return snap.ringObjTotal.some((v) => v != null && v > 0);
}

/** One Resource Monitor extra card (or any of them) has data — the two tracked ones count as ready
 *  once tracking is on, since an empty beacon / rendezvous list is a valid state. */
function snapHasExtraSignal(snap: MetricsRingSnapshot, only?: DevicePerformanceChartId): boolean {
  const x = snap.extra;
  const has = (r: Array<number | null>) => r.some((v) => v != null);
  const by: Record<string, () => boolean> = {
    fps: () => has(x.fps),
    sgnodes: () => x.sgRows.length > 0 || has(x.sgTotal),
    registry: () => has(x.regUsed),
    rendezvous: () => has(x.rdvCount) || x.tracking.rendezvous,
    beacons: () => x.beacons.length > 0 || x.tracking.beacons
  };
  return only ? (by[only]?.() ?? false) : Object.values(by).some((f) => f());
}

/** A Hermes card (or any of them) has data in its own rings (perf-ts-charts.ts). */
function snapHasTsSignal(snap: MetricsRingSnapshot, only?: 'jsheap' | 'jscpu' | 'jsalloc'): boolean {
  const t = snap.ts;
  if (!t) return false;
  const has = (r: Array<number | null>) => r.some((v) => v != null);
  const by = {
    jsheap: () => has(t.heapUsed),
    jscpu: () => has(t.cpuBusy),
    jsalloc: () => has(t.allocBytes)
  };
  return only ? by[only]() : Object.values(by).some((f) => f());
}

function sleep(ms: number, shouldStop?: () => boolean): Promise<boolean> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const tick = () => {
      if (shouldStop && shouldStop()) {
        resolve(false);
        return;
      }
      if (Date.now() - t0 >= ms) {
        resolve(true);
        return;
      }
      setTimeout(tick, 40);
    };
    tick();
  });
}

function getObjectsModeFromWrap(wrap: HTMLElement): 'count' | 'memory' {
  const raw = wrap.querySelector('[data-objects-mode].is-active')?.getAttribute('data-objects-mode');
  return raw === 'memory' ? 'memory' : 'count';
}

/** The Objects thread filter lives on the wrap as data attributes (see device-metrics.ts). Captures
 *  always show All threads; the user's pick is restored afterwards. */
function getObjectsThreadFromWrap(wrap: HTMLElement): { id: string; name: string } | null {
  const id = wrap.dataset.objectsThreadId;
  return id ? { id, name: wrap.dataset.objectsThreadName || id } : null;
}

function setObjectsThreadUi(wrap: HTMLElement, sel: { id: string; name: string } | null): void {
  if (sel) {
    wrap.dataset.objectsThreadId = sel.id;
    wrap.dataset.objectsThreadName = sel.name;
  } else {
    delete wrap.dataset.objectsThreadId;
    delete wrap.dataset.objectsThreadName;
  }
}

/** Match the card's own mode switch so `redrawCharts` draws the intended metric. */
function setObjectsModeUi(wrap: HTMLElement, mode: 'count' | 'memory'): void {
  wrap.querySelectorAll('[data-objects-mode]').forEach((b) => {
    if (!(b instanceof HTMLElement)) return;
    const m = b.getAttribute('data-objects-mode');
    if (m !== 'count' && m !== 'memory') return;
    const active = m === mode;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });
}

function getCpuModeFromWrap(wrap: HTMLElement): 'percent' | 'process' {
  const raw = wrap.querySelector('.remote-cpu-mode-btn.is-active')?.getAttribute('data-cpu-mode');
  return raw === 'process' ? 'process' : 'percent';
}

function setCpuModeUi(wrap: HTMLElement, mode: 'percent' | 'process'): void {
  wrap.querySelectorAll('[data-cpu-mode]').forEach((b) => {
    if (!(b instanceof HTMLElement)) return;
    const m = b.getAttribute('data-cpu-mode');
    if (m !== 'percent' && m !== 'process') return;
    const active = m === mode;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });
}

function getMemModeFromWrap(wrap: HTMLElement): 'system' | 'graphics' {
  const raw = wrap.querySelector('.remote-mem-mode-btn.is-active')?.getAttribute('data-mem-mode');
  return raw === 'graphics' ? 'graphics' : 'system';
}

function setMemModeUi(wrap: HTMLElement, mode: 'system' | 'graphics'): void {
  wrap.querySelectorAll('[data-mem-mode]').forEach((b) => {
    if (!(b instanceof HTMLElement)) return;
    const m = b.getAttribute('data-mem-mode');
    if (m !== 'system' && m !== 'graphics') return;
    const active = m === mode;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });
}

/** True when the device has produced at least one `<proc-stat>` block this session (mode-switch visible). */
function wrapHasProcStat(wrap: HTMLElement): boolean {
  const sw = wrap.querySelector('[data-cpu-mode-switch-wrap]');
  if (!(sw instanceof HTMLElement)) return false;
  return !sw.hidden;
}

/** True when the device has produced at least one `r2d2-bitmaps` sample this session (mode-switch visible). */
function wrapHasGraphics(wrap: HTMLElement): boolean {
  const sw = wrap.querySelector('[data-mem-mode-switch-wrap]');
  if (!(sw instanceof HTMLElement)) return false;
  return !sw.hidden;
}

async function rafTwice(): Promise<void> {
  await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
}

type ScrollSnap = { el: HTMLElement; top: number; left: number };

/**
 * Capture scroll offsets for ancestors that can scroll. `scrollIntoView` (used before rasterize)
 * may move `.tab-panel`, inner panes, etc.; restoring avoids persistent “cropped header” glitches.
 */
function collectScrollSnaps(el: HTMLElement): ScrollSnap[] {
  const snaps: ScrollSnap[] = [];
  const seen = new Set<HTMLElement>();
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    if (seen.has(n)) continue;
    seen.add(n);
    if (n === document.documentElement || n === document.body) {
      snaps.push({ el: n, top: n.scrollTop, left: n.scrollLeft });
      continue;
    }
    const cs = getComputedStyle(n);
    const oy = cs.overflowY;
    const ox = cs.overflowX;
    const scrollLike =
      oy === 'auto' ||
      oy === 'scroll' ||
      oy === 'overlay' ||
      ox === 'auto' ||
      ox === 'scroll' ||
      ox === 'overlay';
    if (scrollLike || n.scrollTop !== 0 || n.scrollLeft !== 0) {
      snaps.push({ el: n, top: n.scrollTop, left: n.scrollLeft });
    }
  }
  return snaps;
}

function restoreScrollSnaps(snaps: readonly ScrollSnap[]): void {
  for (const { el, top, left } of snaps) {
    el.scrollTop = top;
    el.scrollLeft = left;
  }
}

/**
 * `domToPng` clones only the card `section`, not the parent `.inner-tab-content`. When another
 * device inner tab is active, Remote inherits `visibility: hidden`; `copyCssStyles` inlines that
 * on every cloned node, so charts rasterize as empty unless we override after the full clone exists.
 */
function forceCaptureClonePaintable(clone: Node): void {
  if (!(clone instanceof Element)) return;
  const nodes: Element[] = [clone, ...clone.querySelectorAll('*')];
  for (const node of nodes) {
    if (!('style' in node)) continue;
    const st = (node as HTMLElement | SVGElement).style;
    st.setProperty('visibility', 'visible', 'important');
  }
}

/**
 * If the PNG bitmap is narrower than `minWidth`, scale up with aspect ratio preserved (canvas).
 * Wider captures are returned unchanged. Used when `MAX_DEVICE_PERFORMANCE_CAPTURE_SCALE` still
 * leaves the bitmap under `minWidth` (very narrow cards).
 */
async function ensureMinChartExportWidth(dataUrl: string, minWidth: number): Promise<string> {
  if (minWidth <= 0) return dataUrl;
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (w < 1 || h < 1) {
        resolve(dataUrl);
        return;
      }
      if (w >= minWidth) {
        resolve(dataUrl);
        return;
      }
      const targetW = minWidth;
      const targetH = Math.max(1, Math.round((h * minWidth) / w));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error(S.devApp.canvasUnavailable));
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, targetW, targetH);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error(S.devApp.couldNotDecodeCaptureForScaling));
    img.src = dataUrl;
  });
}

/** Rasterize a card `section` to PNG (off-DOM clone). */
async function captureCardDomPng(getWrap: () => HTMLElement | null, selector: string): Promise<string> {
  const root = getWrap();
  if (!root) throw new Error(S.devApp.remoteMetricsRootNotFound);
  const el = root.querySelector(selector);
  if (!(el instanceof HTMLElement)) throw new Error(S.devApp.performanceCardNotFound(selector));

  const scrollSnaps = collectScrollSnaps(el);
  try {
    let box = el.getBoundingClientRect();
    /* Prefer not to scroll: Action Scripts often run while Remote is inactive; scrollIntoView
       walks ancestors and can leave `.tab-panel` (or other panes) scrolled — headers then look clipped. */
    if (box.width < 4 || box.height < 4) {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      await rafTwice();
      box = el.getBoundingClientRect();
    }
    if (box.width < 4 || box.height < 4) {
      throw new Error(S.devApp.performanceCardNoVisibleBounds);
    }
    const dpr =
      typeof window.devicePixelRatio === 'number' && window.devicePixelRatio > 0
        ? window.devicePixelRatio
        : 1;
    const cssW = box.width;
    const scaleNeeded = MIN_PERFORMANCE_CHART_EXPORT_WIDTH_PX / cssW;
    const scale = Math.min(
      MAX_DEVICE_PERFORMANCE_CAPTURE_SCALE,
      Math.max(dpr, scaleNeeded)
    );
    const dataUrl = await domToPng(el, {
      scale,
      backgroundColor: '#0f172a',
      onCloneNode(clone) {
        forceCaptureClonePaintable(clone);
      }
    });
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image')) {
      throw new Error(S.devApp.chartRasterizeFailed);
    }
    return dataUrl;
  } finally {
    restoreScrollSnaps(scrollSnaps);
    /* One more frame: domToPng can yield before layout settles. */
    requestAnimationFrame(() => restoreScrollSnaps(scrollSnaps));
  }
}

/** Single-shot "Export as Image" capture — the card exactly as currently displayed (whichever
 *  mode is toggled), no mode-cycling. Shares rasterization + upscaling with the Action Script
 *  devicePerformance step (`captureCardDomPng` / `ensureMinChartExportWidth`) rather than a
 *  second image-capture mechanism. */
export async function capturePerformanceCardPngForExport(
  getWrap: () => HTMLElement | null,
  selector: string
): Promise<string> {
  const raw = await captureCardDomPng(getWrap, selector);
  return ensureMinChartExportWidth(raw, MIN_PERFORMANCE_CHART_EXPORT_WIDTH_PX);
}

export type RunDevicePerformanceCaptureArgs = {
  chart: DevicePerformanceChartId;
  developerEnabled: boolean;
  /** Remote metrics root (Device Performance layout must be active). */
  getWrap: () => HTMLElement | null;
  cloneLiveRings: () => MetricsRingSnapshot;
  /** Refresh chanperf + object counts and redraw chart cards (bypasses normal poll gating). */
  forceLiveSample: () => Promise<void>;
  /** Redraw the chart cards from the data already sampled — a mode switch needs no new poll. */
  redrawCharts: () => void;
  /** When the Device Performance cards are hidden (solo layout), turn on “Show Device Performance” so capture can proceed. */
  ensureDevicePerformanceVisible?: () => Promise<boolean>;
  shouldStop?: () => boolean;
  onWaiting?: (show: boolean) => void;
};

export type DevicePerformanceCaptureResult = {
  success: boolean;
  error?: string;
  partial?: boolean;
  pngDataUrls?: string[];
  pngCaptions?: string[];
  textSummary?: string;
  htmlFragments?: string[];
  logNotes?: string[];
};

export async function runDevicePerformanceCaptureStep(
  args: RunDevicePerformanceCaptureArgs
): Promise<DevicePerformanceCaptureResult> {
  const {
    chart,
    developerEnabled,
    getWrap,
    cloneLiveRings,
    forceLiveSample,
    redrawCharts,
    ensureDevicePerformanceVisible,
    shouldStop,
    onWaiting
  } = args;
  const logNotes: string[] = [];

  if (!isDevicePerformanceChartId(chart)) {
    return { success: false, error: S.devApp.invalidChartType };
  }
  if (!developerEnabled) {
    return {
      success: false,
      error: S.devApp.developerModeRequired
    };
  }

  let wrap = getWrap();
  if (!wrap) {
    return { success: false, error: S.devApp.remoteMetricsRootNotFound };
  }

  let autoEnabledPerformance = false;
  if (wrap.getAttribute('data-remote-layout') !== 'performance') {
    if (typeof ensureDevicePerformanceVisible !== 'function') {
      return {
        success: false,
        error: S.devApp.devicePerfHidden
      };
    }
    const turnedOn = await ensureDevicePerformanceVisible();
    wrap = getWrap() ?? wrap;
    if (!turnedOn || wrap.getAttribute('data-remote-layout') !== 'performance') {
      return {
        success: false,
        error: S.devApp.couldNotShowDevicePerf
      };
    }
    autoEnabledPerformance = true;
    await rafTwice();
  }

  function satisfiedForWait(snap: MetricsRingSnapshot): boolean {
    if (chart === 'objects') return snapHasObjectSignal(snap);
    if (chart === 'cpu' || chart === 'memory') return snapHasChanperf(snap);
    if (chart === 'jsheap' || chart === 'jscpu' || chart === 'jsalloc') return snapHasTsSignal(snap, chart);
    if (chart === 'aboveAll') return snapHasChanperf(snap) || snapHasObjectSignal(snap) || snapHasExtraSignal(snap) || snapHasTsSignal(snap);
    return snapHasExtraSignal(snap, chart);
  }

  onWaiting && onWaiting(true);
  const deadline = Date.now() + INTERNAL_FIRST_SAMPLE_WAIT_MS;
  try {
    while (Date.now() < deadline) {
      if (shouldStop && shouldStop()) {
        return { success: false, error: S.devApp.stopped };
      }
      await forceLiveSample();
      if (satisfiedForWait(cloneLiveRings())) break;
      const slept = await sleep(120, shouldStop);
      if (!slept) {
        return { success: false, error: S.devApp.stopped };
      }
    }
  } finally {
    onWaiting && onWaiting(false);
  }

  const pngDataUrls: string[] = [];
  const pngCaptionList: string[] = [];
  let partial = false;

  const captureOne = async (sel: string, caption: string): Promise<boolean> => {
    try {
      const raw = await captureCardDomPng(getWrap, sel);
      const scaled = await ensureMinChartExportWidth(raw, MIN_PERFORMANCE_CHART_EXPORT_WIDTH_PX);
      pngDataUrls.push(scaled);
      pngCaptionList.push(caption);
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      logNotes.push(msg);
      return false;
    }
  };

  const planRaw = performanceCapturePlan(chart);
  const procStatAvailable = wrapHasProcStat(wrap);
  const graphicsAvailable = wrapHasGraphics(wrap);
  const plan = planRaw.filter((p) => {
    if (p.skipIfNoProcStat && !procStatAvailable) {
      logNotes.push(S.devApp.skippedNoProcStat(p.caption));
      return false;
    }
    if (p.skipIfNoGraphics && !graphicsAvailable) {
      logNotes.push(S.devApp.skippedNoGraphics(p.caption));
      return false;
    }
    // A card the user left off the layout is not polled, so there is nothing to capture for it.
    const cardEl = wrap.querySelector(p.sel);
    if (cardEl instanceof HTMLElement && cardEl.hidden) {
      logNotes.push(S.devApp.skippedNotConfigured(p.caption));
      return false;
    }
    return true;
  });
  const restoreObjectsMode = plan.some((p) => p.objectsMode != null);
  const previousObjectsMode = restoreObjectsMode ? getObjectsModeFromWrap(wrap) : null;
  const previousObjectsThread = restoreObjectsMode ? getObjectsThreadFromWrap(wrap) : null;
  if (previousObjectsThread) setObjectsThreadUi(wrap, null);
  const restoreCpuMode = plan.some((p) => p.cpuMode != null);
  const previousCpuMode = restoreCpuMode ? getCpuModeFromWrap(wrap) : null;
  const restoreMemMode = plan.some((p) => p.memMode != null);
  const previousMemMode = restoreMemMode ? getMemModeFromWrap(wrap) : null;

  let any = false;
  try {
    for (const item of plan) {
      // A mode switch only changes how the sampled data is drawn — redraw, don't poll again.
      if (item.objectsMode) {
        setObjectsModeUi(wrap, item.objectsMode);
        redrawCharts();
        await rafTwice();
      }
      if (item.cpuMode) {
        setCpuModeUi(wrap, item.cpuMode);
        redrawCharts();
        await rafTwice();
      }
      if (item.memMode) {
        setMemModeUi(wrap, item.memMode);
        redrawCharts();
        await rafTwice();
      }
      const ok = await captureOne(item.sel, item.caption);
      any = any || ok;
      if (!ok && chart === 'aboveAll') partial = true;
    }
  } finally {
    if (previousObjectsThread) setObjectsThreadUi(wrap, previousObjectsThread);
    if (previousObjectsMode !== null) setObjectsModeUi(wrap, previousObjectsMode);
    if (previousCpuMode !== null) setCpuModeUi(wrap, previousCpuMode);
    if (previousMemMode !== null) setMemModeUi(wrap, previousMemMode);
    if (previousObjectsMode !== null || previousCpuMode !== null || previousMemMode !== null) {
      redrawCharts();
      await rafTwice();
    }
  }

  if (!any) {
    return {
      success: false,
      error: logNotes[0] || S.devApp.couldNotCaptureDevicePerf,
      logNotes: logNotes.length > 0 ? logNotes : undefined
    };
  }

  const pngCaptions =
    pngCaptionList.length === pngDataUrls.length && pngCaptionList.some((c) => c)
      ? pngCaptionList
      : undefined;

  return {
    success: true,
    partial: partial && any,
    pngDataUrls,
    pngCaptions,
    textSummary: autoEnabledPerformance
      ? S.devApp.devicePerfAutoEnabledSummary
      : undefined,
    logNotes: logNotes.length > 0 ? logNotes : undefined
  };
}
