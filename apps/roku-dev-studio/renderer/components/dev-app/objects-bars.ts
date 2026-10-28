/**
 * Resource-Monitor-style "Top N" bar list shared by the BrightScript Objects and SceneGraph Nodes
 * cards: ranked rows (label · value · proportional bar), a total row, and an axis-tick footer.
 */
import type { ObjectCountRow, TsSeries } from './remote-metrics-charts.js';
import { S } from '@shared/strings/index.js';
import { scrollBehavior } from '../../modules/utils/dom.js';

export const OBJ_BAR_COLORS = [
  '#f87171',
  '#60a5fa',
  '#4ade80',
  '#c084fc',
  '#fb923c',
  '#2dd4bf',
  '#f472b6',
  '#94a3b8',
  '#e5e7eb'
];

export type ObjectsMode = 'count' | 'memory';

export function niceAxisMax(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 1;
  const raw = n * 1.06;
  const exp = Math.floor(Math.log10(raw));
  const mant = raw / 10 ** exp;
  const nice = mant <= 1 ? 1 : mant <= 2 ? 2 : mant <= 5 ? 5 : 10;
  return nice * 10 ** exp;
}

/** Cell text for Memory mode (bytes). */
export function fmtMemCell(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 100) return `${mb.toFixed(0)} MB`;
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  const kb = bytes / 1024;
  if (kb >= 1) return `${kb.toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

/** Fixed header + scrolling rows (`.remote-beacons-table`); only rewrites the DOM when the content
 *  changed (returns whether it did), keeping the scroll position. */
export function setTableHtml(table: HTMLElement, heads: string[], rowsHtml: string): boolean {
  const html = `<div class="remote-beacons-head">${heads.map((h) => `<span class="remote-beacons-th">${h}</span>`).join('')}</div><div class="remote-beacons-body">${rowsHtml}</div>`;
  if (table.dataset.sig === html) return false;
  const prev = table.querySelector('.remote-beacons-body');
  const top = prev instanceof HTMLElement ? prev.scrollTop : 0;
  table.dataset.sig = html;
  table.innerHTML = html;
  const body = table.querySelector('.remote-beacons-body');
  if (body instanceof HTMLElement && top > 0) body.scrollTop = top;
  return true;
}

/** The value cell of `series` inside a chart legend, written only when it changed. */
export function setLegendValue(legend: HTMLElement, series: string, text: string): void {
  const cell = legend.querySelector(`.remote-legend-row[data-series="${series}"] .remote-legend-val`);
  if (cell && cell.textContent !== text) cell.textContent = text;
}

// ── Sortable table headings: `"<key>:<dir>"` kept on the card wrap's dataset, like the view flags.
export type SortDir = 'asc' | 'desc';
export type SortState<K extends string> = [K, SortDir];
/** Parse a stored sort; an unknown key falls back, a missing value is the default. */
export function readSort<K extends string>(raw: string | undefined, keys: readonly K[], fallback: SortState<K>): SortState<K> {
  if (!raw) return fallback;
  const [k, d] = raw.split(':');
  return [(keys as readonly string[]).includes(k) ? (k as K) : fallback[0], d === 'asc' ? 'asc' : 'desc'];
}
/** The stored value after clicking `key`: the active key flips direction, a new key starts at `natural`. */
export function nextSort<K extends string>(cur: SortState<K>, key: K, natural: SortDir): string {
  return `${key}:${cur[0] === key ? (cur[1] === 'desc' ? 'asc' : 'desc') : natural}`;
}
/** Heading markup for a sortable column; `mark` false shares a key without showing the arrow. */
export function sortTh(label: string, key: string, cur: SortState<string>, mark = true): string {
  const on = mark && key === cur[0];
  return `<span class="remote-list-sort${on ? ' is-sorted' : ''}" data-list-sort="${key}"${on ? ` data-sort-dir="${cur[1]}"` : ''}>${label}</span>`;
}

export const OBJ_TABLE_SORT_KEYS = ['type', 'count', 'memory'] as const;
export type ObjTableSortKey = (typeof OBJ_TABLE_SORT_KEYS)[number];

// ── The two "types" cards (BrightScript Objects, SceneGraph Nodes) share one set of views — Top 10
// bars ↔ trend lines ↔ all-types table — plus the header's Count / Memory switch and the table's
// heading sort. State lives on the card wrap's dataset under the card's prefix:
// `<prefix>Chart` ("trend" | unset), `<prefix>Table` (set | unset), `<prefix>Sort` ("<key>:<dir>").
export type TypeViewSpec = {
  /** `objects` | `sgnodes` — the `data-<prefix>-*` hooks in the card's markup. */
  prefix: 'objects' | 'sgnodes';
  card: HTMLElement;
  /** Dataset host for the view state. */
  wrap: HTMLElement;
  trendAria: string;
  barsAria: string;
};

/** The header switch's current metric. */
export function typeViewMode(spec: TypeViewSpec): ObjectsMode {
  return spec.card.querySelector('.remote-objects-mode-btn.is-active')?.getAttribute(`data-${spec.prefix}-mode`) === 'memory' ? 'memory' : 'count';
}

function setTypeViewMode(spec: TypeViewSpec, mode: ObjectsMode): void {
  delete spec.wrap.dataset[`${spec.prefix}Sort`]; // the table follows the switch again
  spec.card.querySelectorAll(`[data-${spec.prefix}-mode]`).forEach((b) => {
    const active = b.getAttribute(`data-${spec.prefix}-mode`) === mode;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });
}

/** Footer buttons + header chrome for the current view. The chart button always points at the
 *  chart a click would show — the other chart while a chart is up, the remembered one while the
 *  table is up; the table button lights while the table is up and the header's Count / Memory
 *  segment and Top 10 badge fold away (the table keeps sorting by the remembered mode). */
export function syncTypeViewChrome(spec: TypeViewSpec, trend: boolean, table: boolean): void {
  const { card, prefix } = spec;
  const btn = card.querySelector(`[data-${prefix}-chart-type-btn]`);
  if (btn instanceof HTMLElement) {
    const toTrend = table ? trend : !trend;
    const title = toTrend ? S.app.objectsChartTrendTitle : S.app.objectsChartBarsTitle;
    const aria = toTrend ? spec.trendAria : spec.barsAria;
    if (btn.title !== title) btn.title = title;
    if (btn.getAttribute('aria-label') !== aria) btn.setAttribute('aria-label', aria);
    const icon = btn.querySelector(`[data-${prefix}-chart-type-icon]`);
    const href = toTrend ? '#icon-trend' : '#icon-bars';
    if (icon && icon.getAttribute('href') !== href) icon.setAttribute('href', href);
  }
  const tableBtn = card.querySelector(`[data-${prefix}-table-btn]`);
  if (tableBtn instanceof HTMLElement) {
    tableBtn.classList.toggle('is-active', table);
    tableBtn.setAttribute('aria-pressed', table ? 'true' : 'false');
  }
  card.querySelectorAll('.remote-objects-header-center, .remote-objects-top-badge').forEach((el) => el.classList.toggle('is-collapsed', table));
}

/** Handles a click on the card's view controls — chart flip, table button, Count / Memory switch,
 *  table heading sort — by updating the wrap's dataset; returns true when it did (the caller
 *  re-renders). From the table, the chart button goes back to whichever chart was up before; a
 *  heading click sorts by the column, again flips the direction, and a metric heading also moves
 *  the header switch. */
export function handleTypeViewClick(spec: TypeViewSpec, target: Element): boolean {
  const { card, wrap, prefix } = spec;
  if (!card.contains(target)) return false;
  const ds = wrap.dataset;
  const kChart = `${prefix}Chart`;
  const kTable = `${prefix}Table`;
  const kSort = `${prefix}Sort`;
  if (target.closest(`[data-${prefix}-chart-type-btn]`)) {
    if (ds[kTable] != null) delete ds[kTable];
    else if (ds[kChart] === 'trend') delete ds[kChart];
    else ds[kChart] = 'trend';
    return true;
  }
  if (target.closest(`[data-${prefix}-table-btn]`)) {
    ds[kTable] = '1';
    return true;
  }
  const modeBtn = target.closest(`[data-${prefix}-mode]`);
  if (modeBtn instanceof HTMLButtonElement) {
    const mode = modeBtn.getAttribute(`data-${prefix}-mode`);
    if (mode !== 'count' && mode !== 'memory') return false;
    setTypeViewMode(spec, mode);
    return true;
  }
  const sortEl = target.closest('[data-list-sort]');
  if (sortEl instanceof HTMLElement) {
    const key = sortEl.dataset.listSort;
    if (key !== 'type' && key !== 'count' && key !== 'memory') return false;
    const modeNow = typeViewMode(spec);
    const next = nextSort(readSort(ds[kSort], OBJ_TABLE_SORT_KEYS, [modeNow, 'desc']), key, key === 'type' ? 'asc' : 'desc');
    if (key !== 'type' && key !== modeNow) setTypeViewMode(spec, key);
    ds[kSort] = next;
    return true;
  }
  return false;
}

/** "All types" table shared by the Objects and SceneGraph Nodes cards: every type with Count, its
 *  share of the total, Memory and its share. Rows follow `sort` (default: the active metric,
 *  descending); the ten types leading in the active metric keep their bar colours whatever the
 *  order, so they still match the charts. Every heading carries `data-list-sort` (a % column
 *  shares its metric's key); the card owns the click. */
export function renderObjectsTable(
  host: HTMLElement,
  rows: ObjectCountRow[],
  totalCount: number,
  totalBytes: number | null,
  mode: ObjectsMode,
  sort: SortState<ObjTableSortKey>
): void {
  const bytesOf = (r: ObjectCountRow) => (typeof r.bytes === 'number' && r.bytes > 0 ? r.bytes : null);
  const byMetricDesc = (metric: ObjectsMode) => (a: ObjectCountRow, b: ObjectCountRow) =>
    metric === 'memory'
      ? (bytesOf(b) ?? -1) - (bytesOf(a) ?? -1) || b.count - a.count
      : b.count - a.count || (bytesOf(b) ?? -1) - (bytesOf(a) ?? -1);
  const rank = [...rows].sort((a, b) => byMetricDesc(mode)(a, b) || a.label.localeCompare(b.label));
  const colorOf = new Map(rank.slice(0, 10).map((r, i) => [r.label, OBJ_BAR_COLORS[i % OBJ_BAR_COLORS.length]]));
  const m = sort[1] === 'asc' ? -1 : 1;
  const sorted = [...rows].sort((a, b) =>
    sort[0] === 'type'
      ? a.label.localeCompare(b.label) * -m
      : byMetricDesc(sort[0])(a, b) * m || a.label.localeCompare(b.label)
  );
  const baseCount = totalCount > 0 ? totalCount : rows.reduce((s, r) => s + r.count, 0);
  const baseBytes = totalBytes != null && totalBytes > 0 ? totalBytes : rows.reduce((s, r) => s + (bytesOf(r) ?? 0), 0);
  const share = (v: number | null, base: number) => (v != null && base > 0 ? `${((100 * v) / base).toFixed(1)}%` : '—');
  const heads = [
    sortTh(S.devApp.listColType, 'type', sort),
    sortTh(S.app.objectsModeCount, 'count', sort),
    sortTh(S.devApp.listColShare, 'count', sort, false),
    sortTh(S.app.objectsModeMemory, 'memory', sort),
    sortTh(S.devApp.listColShare, 'memory', sort, false)
  ];
  const body = sorted
    .map((r) => {
      const color = colorOf.get(r.label) ?? 'transparent';
      const b = bytesOf(r);
      return `<span class="remote-beacons-name"><span class="remote-legend-swatch" style="background:${color}"></span>${r.label}</span><span class="remote-beacons-val remote-beacons-dur">${r.count.toLocaleString()}</span><span class="remote-beacons-val remote-beacons-at">${share(r.count, baseCount)}</span><span class="remote-beacons-val remote-beacons-dur">${b != null ? fmtMemCell(b) : '—'}</span><span class="remote-beacons-val remote-beacons-at">${share(b, baseBytes)}</span>`;
    })
    .join('');
  setTableHtml(host, heads, body);
}

export function formatAxisTick(val: number, memory: boolean): string {
  if (!memory) return Math.round(val).toLocaleString();
  const mb = val / (1024 * 1024);
  if (mb >= 1 || val >= 512 * 1024) return mb >= 10 ? `${mb.toFixed(0)}M` : `${mb.toFixed(1)}M`;
  const kb = val / 1024;
  return `${kb.toFixed(0)}K`;
}

function rowMetricValue(
  row: ObjectCountRow,
  mode: ObjectsMode,
  totalCount: number,
  totalBytes: number | null,
  channelMemBytes: number
): number {
  if (mode === 'count') return row.count;
  if (typeof row.bytes === 'number' && row.bytes > 0) return row.bytes;
  const base = totalBytes != null && totalBytes > 0 ? totalBytes : channelMemBytes;
  if (totalCount <= 0 || base <= 0) return 0;
  return (row.count / totalCount) * base;
}

function totalMetricValue(
  mode: ObjectsMode,
  totalCount: number,
  totalBytes: number | null,
  channelMemBytes: number,
  rows: ObjectCountRow[]
): number {
  if (mode === 'count') return Math.max(0, totalCount);
  if (totalBytes != null && totalBytes > 0) return totalBytes;
  const sumRowBytes = rows.reduce((s, r) => s + (typeof r.bytes === 'number' ? r.bytes : 0), 0);
  if (sumRowBytes > 0) return sumRowBytes;
  return Math.max(0, channelMemBytes);
}

/** Last-rendered data signature per resource-monitor element, so an unchanged tick can
 *  skip the full `innerHTML=''` + re-sort + createElement rebuild. */
export const objectsRmSignatures = new WeakMap<HTMLElement, string>();

export function renderObjectsResourceMonitor(
  rm: HTMLElement,
  footerEl: HTMLElement | null,
  memHint: HTMLElement | null,
  rows: ObjectCountRow[],
  totalCount: number,
  totalBytes: number | null,
  channelMemBytes: number,
  mode: ObjectsMode,
  totalLabel: string
): void {
  // Skip the (expensive) rebuild when nothing that affects the rendered rows changed. Signature is
  // cheap (O(rows), rows are few dozen). The sample time is not part of the card any more — the
  // Device Performance header shows one "Updated" for every chart.
  let sig = `${mode}|${totalCount}|${totalBytes}|${channelMemBytes}|${totalLabel}`;
  for (const r of rows) sig += `|${r.label}:${r.count}:${r.bytes ?? ''}`;
  // Only trust the memo while the rows it describes are still in the DOM: an empty-state or table
  // pass may have wiped the host without touching the signature, and identical data must redraw.
  if (objectsRmSignatures.get(rm) === sig && rm.querySelector('.remote-objects-rm-rows')) return;
  objectsRmSignatures.set(rm, sig);

  const hasDevTotalBytes = totalBytes != null && totalBytes > 0;
  const hasRowBytes = rows.some((r) => typeof r.bytes === 'number' && r.bytes > 0);
  if (memHint) {
    if (mode === 'memory' && !hasDevTotalBytes && !hasRowBytes && channelMemBytes > 0 && totalCount > 0) {
      memHint.hidden = false;
      memHint.textContent = S.devApp.memoryEstimatedHint;
    } else {
      memHint.hidden = true;
      memHint.textContent = '';
    }
  }

  const memory = mode === 'memory';
  const totalVal = totalMetricValue(mode, totalCount, totalBytes, channelMemBytes, rows);
  const metric = (r: ObjectCountRow) =>
    rowMetricValue(r, mode, totalCount, totalBytes, channelMemBytes);
  const displayRows = [...rows].sort((a, b) => {
    const d = metric(b) - metric(a);
    if (d !== 0) return d;
    return a.label.localeCompare(b.label);
  });
  const rowVals = displayRows.map((r) => metric(r));
  const maxVal = niceAxisMax(Math.max(1, totalVal, ...rowVals));
  const totalStr = memory ? fmtMemCell(totalVal) : totalCount.toLocaleString();
  const valStrs = displayRows.map((r, i) => (memory ? fmtMemCell(rowVals[i] ?? 0) : r.count.toLocaleString()));

  // Label column width for this card's rows AND its footer axis grid (CSS reads --rm-label-w on the
  // card): the widest "name value" pair in ch — exact, both spans are monospace — plus the 6px gap
  // between them. Lets the bars take everything else; CSS caps it at 45% (names then ellipsize).
  const labelChars = Math.max(
    totalLabel.length + totalStr.length,
    ...displayRows.map((r, i) => r.label.length + valStrs[i].length)
  );
  (rm.closest<HTMLElement>('.remote-card') ?? rm).style.setProperty('--rm-label-w', `calc(${labelChars}ch + 8px)`);

  rm.innerHTML = '';
  if (footerEl) footerEl.innerHTML = '';
  const rowsEl = document.createElement('div');
  rowsEl.className = 'remote-objects-rm-rows';
  // Tooltip only for a name the 45% cap actually cut off — the app-wide instant tooltip reads
  // `title` on hover, and this runs first (deeper listener), so an untruncated name shows nothing.
  rowsEl.addEventListener('mouseover', (e) => {
    const name = (e.target as HTMLElement).closest<HTMLElement>('.remote-objects-rm-name');
    if (!name) return;
    if (name.scrollWidth > name.clientWidth) name.title = name.textContent ?? '';
    else {
      name.removeAttribute('title');
      name.removeAttribute('data-tip');
    }
  });

  displayRows.forEach((r, i) => {
    const v = rowVals[i] ?? 0;
    const pct = maxVal > 0 ? Math.min(100, (100 * v) / maxVal) : 0;
    const color = OBJ_BAR_COLORS[i % OBJ_BAR_COLORS.length];
    const valStr = valStrs[i];

    const row = document.createElement('div');
    row.className = 'remote-objects-rm-row';

    const idx = document.createElement('span');
    idx.className = 'remote-objects-rm-idx';
    idx.textContent = String(i + 1);

    const lab = document.createElement('div');
    lab.className = 'remote-objects-rm-label';
    const name = document.createElement('span');
    name.className = 'remote-objects-rm-name';
    name.style.color = color;
    name.textContent = r.label;
    const valSpan = document.createElement('span');
    valSpan.className = 'remote-objects-rm-val';
    valSpan.style.color = color;
    valSpan.textContent = valStr;
    lab.appendChild(name);
    lab.appendChild(valSpan);

    const track = document.createElement('div');
    track.className = 'remote-objects-rm-track';
    const fill = document.createElement('div');
    fill.className = 'remote-objects-rm-fill';
    fill.style.background = color;
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    row.appendChild(idx);
    row.appendChild(lab);
    row.appendChild(track);
    rowsEl.appendChild(row);
  });

  const totalPct = maxVal > 0 ? Math.min(100, (100 * totalVal) / maxVal) : 0;

  const totalRow = document.createElement('div');
  totalRow.className = 'remote-objects-rm-row remote-objects-rm-row--total';
  const tIdx = document.createElement('span');
  tIdx.className = 'remote-objects-rm-idx';
  tIdx.textContent = '';
  const tLab = document.createElement('div');
  tLab.className = 'remote-objects-rm-label';
  const tName = document.createElement('span');
  tName.className = 'remote-objects-rm-name';
  tName.textContent = totalLabel;
  const tVal = document.createElement('span');
  tVal.className = 'remote-objects-rm-val';
  tVal.textContent = totalStr;
  tLab.appendChild(tName);
  tLab.appendChild(tVal);
  const tTrack = document.createElement('div');
  tTrack.className = 'remote-objects-rm-track';
  const tFill = document.createElement('div');
  tFill.className = 'remote-objects-rm-fill';
  tFill.style.width = `${totalPct}%`;
  tTrack.appendChild(tFill);
  totalRow.appendChild(tIdx);
  totalRow.appendChild(tLab);
  totalRow.appendChild(tTrack);
  rowsEl.appendChild(totalRow);

  rm.appendChild(rowsEl);

  if (footerEl) {
    const grid = document.createElement('div');
    grid.className = 'remote-objects-footer-grid';
    const idxSp = document.createElement('span');
    idxSp.className = 'remote-objects-rm-idx';
    idxSp.setAttribute('aria-hidden', 'true');
    // Empty middle cell keeps the axis ticks aligned with the bar tracks (grid column 3).
    const timeSp = document.createElement('span');
    timeSp.className = 'remote-objects-timecode';
    const ticks = document.createElement('div');
    ticks.className = 'remote-objects-rm-axis-ticks';
    const tickN = 6;
    for (let i = 0; i < tickN; i++) {
      const span = document.createElement('span');
      const t = (maxVal * i) / (tickN - 1);
      span.textContent = formatAxisTick(t, memory);
      ticks.appendChild(span);
    }
    grid.appendChild(idxSp);
    grid.appendChild(timeSp);
    grid.appendChild(ticks);
    footerEl.appendChild(grid);
  }
}

/** Per-type time series for the current Top 10 (bar order → same colors), read back from a
 *  Top-10-per-poll ring via `rowsAt(i)`. A type outside the Top 10 for a poll has no value there,
 *  so its line shows a gap. Shared by the BrightScript Objects and SceneGraph Nodes trend views. */
export function buildTrendSeries(
  rows: ObjectCountRow[],
  mode: ObjectsMode,
  rowsAt: (i: number) => ObjectCountRow[] | null,
  slotCount: number
): { series: TsSeries[]; labels: Record<string, string>; peak: number } {
  const metric = (r: ObjectCountRow): number | null =>
    mode === 'memory' ? (typeof r.bytes === 'number' && r.bytes >= 0 ? r.bytes : null) : r.count;
  const ordered = [...rows].sort((a, b) => (metric(b) ?? 0) - (metric(a) ?? 0) || a.label.localeCompare(b.label));
  const series: TsSeries[] = [];
  const labels: Record<string, string> = {};
  let peak = 0;
  ordered.forEach((row, idx) => {
    const id = `t${idx}`;
    const values: Array<number | null> = new Array(slotCount).fill(null);
    for (let i = 0; i < slotCount; i++) {
      const hit = rowsAt(i)?.find((r) => r.label === row.label);
      const v = hit ? metric(hit) : null;
      values[i] = v;
      if (v != null && v > peak) peak = v;
    }
    series.push({ id, color: OBJ_BAR_COLORS[idx % OBJ_BAR_COLORS.length], values });
    labels[id] = row.label;
  });
  return { series, labels, peak };
}

export type TypeView = 'table' | 'trend' | 'bars';
/** The card body's view hosts: the Top 10 rows (`rm`), the axis / legend footer, the trend SVG wrap
 *  (`fallback`), the all-types table and, on the Objects card, the estimated-memory hint. */
export type TypeViewEls = {
  rm: HTMLElement;
  footer: HTMLElement | null;
  fallback: HTMLElement | null;
  table: HTMLElement | null;
  memHint?: HTMLElement | null;
};
export type TypeViewData = {
  /** Top 10 (bars / trend) and every type (table). */
  rows: ObjectCountRow[];
  allRows: ObjectCountRow[];
  total: number;
  bytes: number | null;
  /** Fallback base for estimated per-type memory (0 when the device reports real bytes). */
  channelMemBytes: number;
  mode: ObjectsMode;
  sort: SortState<ObjTableSortKey>;
  totalLabel: string;
};

/** Empties every view (bars memo and trend-legend signature dropped, table and trend wrap hidden,
 *  footer and hint cleared). The caller decides what the body shows next. */
export function clearTypeViews(els: TypeViewEls): void {
  objectsRmSignatures.delete(els.rm);
  els.rm.innerHTML = '';
  if (els.table) els.table.hidden = true;
  if (els.fallback) els.fallback.hidden = true;
  if (els.footer) {
    delete els.footer.dataset.trendSig;
    els.footer.hidden = true;
    els.footer.innerHTML = '';
  }
  if (els.memHint) {
    els.memHint.hidden = true;
    els.memHint.textContent = '';
  }
}

/** Shows one of the three views of a types card and clears the others, so switching back rebuilds
 *  from scratch instead of trusting a DOM another view replaced (the bars' render signature and the
 *  trend legend's signature are dropped). `drawTrend` plots the series the caller derives from its
 *  own per-poll ring (and renders the trend legend into `els.footer`). */
export function renderTypeView(view: TypeView, els: TypeViewEls, data: TypeViewData, drawTrend: () => void): void {
  const { rm, footer, fallback, table, memHint } = els;
  if (table) table.hidden = view !== 'table';
  if (fallback) fallback.hidden = view !== 'trend';
  rm.hidden = view !== 'bars';
  if (view !== 'bars') {
    objectsRmSignatures.delete(rm);
    rm.innerHTML = '';
    if (memHint) {
      memHint.hidden = true;
      memHint.textContent = '';
    }
  }
  if (view === 'table') {
    if (footer) {
      delete footer.dataset.trendSig;
      footer.hidden = true;
      footer.innerHTML = '';
    }
    if (table) renderObjectsTable(table, data.allRows, data.total, data.bytes, data.mode, data.sort);
    return;
  }
  if (footer) footer.hidden = false;
  if (view === 'trend') {
    drawTrend();
    return;
  }
  if (footer) delete footer.dataset.trendSig;
  renderObjectsResourceMonitor(rm, footer, memHint ?? null, data.rows, data.total, data.bytes, data.channelMemBytes, data.mode, data.totalLabel);
}

/** Keep a `.remote-chart-legend` to one row: it scrolls sideways behind a hidden scrollbar and
 *  arrow buttons at both ends (hidden while everything fits, disabled at each end) page it. Wraps
 *  the legend in place (or returns the wrap to mount when the legend is still detached). */
export function attachLegendScroller(legend: HTMLElement): HTMLElement {
  legend.classList.add('remote-legend-scroll');
  const arrow = (dir: -1 | 1, icon: string, key: 'objectsLegendScrollLeft' | 'objectsLegendScrollRight'): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'remote-chart-info-btn remote-legend-scroll-btn';
    b.dataset.dir = String(dir);
    b.title = S.app[key];
    b.setAttribute('aria-label', S.app[key]);
    // Live locale switches retranslate these through the `data-i18n-*` DOM pass.
    b.dataset.i18nTitle = `app.${key}`;
    b.dataset.i18nAriaLabel = `app.${key}`;
    b.innerHTML = `<span class="icon icon-xs"><svg><use href="#${icon}"/></svg></span>`;
    b.addEventListener('click', () => {
      legend.scrollBy({ left: dir * Math.max(80, legend.clientWidth * 0.8), behavior: scrollBehavior() });
    });
    return b;
  };
  const prev = arrow(-1, 'icon-chevron-left', 'objectsLegendScrollLeft');
  const next = arrow(1, 'icon-chevron-right', 'objectsLegendScrollRight');
  const sync = (): void => {
    const max = legend.scrollWidth - legend.clientWidth;
    prev.hidden = next.hidden = max <= 1;
    prev.disabled = legend.scrollLeft <= 0;
    next.disabled = legend.scrollLeft >= max - 1;
  };
  legend.addEventListener('scroll', sync, { passive: true });
  new ResizeObserver(sync).observe(legend);
  const wrap = document.createElement('div');
  wrap.className = 'remote-legend-scroll-wrap';
  legend.replaceWith(wrap);
  wrap.append(prev, legend, next);
  sync();
  return wrap;
}

/** Trend-view legend in the card footer: Top 10 types in bar order and bar colours, one scrolling
 *  row ({@link attachLegendScroller}). Memoized on `footer.dataset.trendSig`; delete it when the
 *  footer is reused for bars. */
export function renderTrendLegend(footer: HTMLElement, series: TsSeries[], labels: Record<string, string>): void {
  const sig = series.map((s) => `${s.color}:${labels[s.id]}`).join('|');
  if (footer.dataset.trendSig === sig) return;
  footer.dataset.trendSig = sig;
  footer.innerHTML = '';
  const legend = document.createElement('aside');
  legend.className = 'remote-chart-legend';
  for (const s of series) {
    const row = document.createElement('div');
    row.className = 'remote-legend-row';
    const sw = document.createElement('span');
    sw.className = 'remote-legend-swatch';
    sw.style.background = s.color;
    const lab = document.createElement('span');
    lab.className = 'remote-legend-label';
    lab.textContent = labels[s.id] ?? '';
    row.append(sw, lab);
    legend.appendChild(row);
  }
  footer.appendChild(attachLegendScroller(legend));
}
