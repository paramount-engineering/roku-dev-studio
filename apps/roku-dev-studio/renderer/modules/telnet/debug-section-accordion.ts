/**
 * Per-section collapse + vertical resize for a debug sidebar pane (BrightScript and TypeScript alike).
 * The chevron toggles collapse; a section HEADER is a resize handle that sizes the expanded section
 * ABOVE it (like a divider between the two). The BOTTOM-most expanded section always grows to fill, so
 * collapsed headers pack to the bottom and there are never gaps — and that filler can't be pushed out
 * of view (a minimum keeps it >= `minBodyPx`).
 *
 * Markup contract (attribute names are passed in so two panes can coexist in one panel):
 *   <div class="telnet-debug-section" {section}="key"> <div class="telnet-debug-section-header" {header}="key">
 *   <button class="telnet-debug-section-chevron" {collapse}="key">▾</button> … </div> <div class="telnet-debug-section-body">…
 */
import { S } from '@shared/strings/index.js';

export interface SectionAccordionOpts {
  root: ParentNode;
  /** Top-to-bottom order of the sections. */
  keys: readonly string[];
  /** Default flex-basis per key (px); restored on a header double-click. */
  defaults: Record<string, number>;
  /** Smallest body the filler may be squeezed to (default 90). */
  minBodyPx?: number;
  attrs: { section: string; header: string; collapse: string };
  /** Drags / double-clicks that begin on these targets are ignored (controls inside a header or add-row). */
  notOnControl?: (t: EventTarget | null) => boolean;
}

export interface SectionAccordion {
  isCollapsed: (key: string) => boolean;
  setCollapsed: (key: string, collapsed: boolean) => void;
  /** Pressing + on a collapsed / too-short section should reveal its add-row: expand it and grow it to fit. */
  ensureSectionForAddRow: (key: string) => void;
  apply: () => void;
  dispose: () => void;
}

/** The sidebars' empty-state line ("Not paused", "No breakpoints", …) — one look for the BRS and TS panes. */
export function renderEmpty(container: HTMLElement, text: string): void {
  const d = document.createElement('div');
  d.className = 'telnet-debug-empty';
  d.textContent = text;
  container.replaceChildren(d);
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Pointer drag: `onStart` captures the base size at mousedown; `onDelta` gets (start, dx, dy).
 *  `ignore` (optional) skips the drag when the mousedown target matches (e.g. a button in a
 *  header that doubles as a resize handle). `onReset` runs on double-click. */
export function makeResizer(
  handle: HTMLElement,
  onStart: () => number,
  onDelta: (start: number, dx: number, dy: number) => void,
  ignore?: (target: EventTarget | null) => boolean,
  onReset?: () => void
): () => void {
  const down = (e: MouseEvent): void => {
    if (ignore && ignore(e.target)) return;
    e.preventDefault();
    const start = onStart();
    const sx = e.clientX;
    const sy = e.clientY;
    const move = (ev: MouseEvent): void => onDelta(start, ev.clientX - sx, ev.clientY - sy);
    const up = (): void => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
    document.body.style.userSelect = 'none';
  };
  const dbl = (e: MouseEvent): void => {
    if (ignore && ignore(e.target)) return;
    if (!onReset) return;
    e.preventDefault();
    onReset();
  };
  handle.addEventListener('mousedown', down);
  if (onReset) handle.addEventListener('dblclick', dbl);
  return () => {
    handle.removeEventListener('mousedown', down);
    handle.removeEventListener('dblclick', dbl);
  };
}

const COLLAPSED_CLASS = 'telnet-debug-section--collapsed';
const RESIZABLE_CLASS = 'telnet-debug-section-header--resizable';
const MIN_ADDROW_PX = 160; // header + two inputs + Add button + a sliver of list
const MIN_HEADER_PX = 34;

export function setupSectionAccordion(opts: SectionAccordionOpts): SectionAccordion {
  const { root, keys, defaults, attrs } = opts;
  const minBodyPx = opts.minBodyPx ?? 90;
  const notOnControl = opts.notOnControl ?? ((t) => t instanceof HTMLElement && !!t.closest('button, input, select'));
  const q = <T extends HTMLElement>(sel: string): T | null => root.querySelector<T>(sel);
  const sectionEl = (k: string): HTMLElement | null => q<HTMLElement>(`[${attrs.section}="${k}"]`);
  const headerEl = (k: string): HTMLElement | null => q<HTMLElement>(`[${attrs.header}="${k}"]`);
  const chevronEl = (k: string): HTMLElement | null => q<HTMLElement>(`[${attrs.collapse}="${k}"]`);
  const collapsed = new Set<string>();
  const basisPx = new Map<string, number>(keys.map((k) => [k, defaults[k] ?? 120]));
  const disposers: Array<() => void> = [];

  const isCollapsed = (k: string): boolean => collapsed.has(k);
  /** Bottom-most expanded section — it grows to fill (the accordion filler). */
  const bottomExpanded = (): string | undefined => [...keys].reverse().find((k) => !isCollapsed(k));
  /** Nearest expanded section ABOVE `key` (the one a header-drag on `key` resizes). */
  const prevExpanded = (key: string): string | undefined => {
    const i = keys.indexOf(key);
    for (let j = i - 1; j >= 0; j--) if (!isCollapsed(keys[j]!)) return keys[j];
    return undefined;
  };
  const apply = (): void => {
    const grower = bottomExpanded();
    for (const k of keys) {
      const sec = sectionEl(k);
      if (!sec) continue;
      if (isCollapsed(k)) sec.style.flex = '0 0 auto';
      else if (k === grower) sec.style.flex = '1 1 0';
      else sec.style.flex = `0 1 ${basisPx.get(k) ?? 120}px`; // shrinkable so the filler never clips
      // A header resizes the section above it — show the ns-resize cursor only when a drag would
      // actually do something (there's an expanded section above that ISN'T the filler).
      const above = prevExpanded(k);
      headerEl(k)?.classList.toggle(RESIZABLE_CLASS, !!above && above !== grower);
    }
    // Everything collapsed → no filler; pin the header stack to the bottom (no top gap).
    const first = sectionEl(keys[0]!);
    if (first) first.style.marginTop = grower ? '' : 'auto';
  };
  const setCollapsed = (key: string, value: boolean): void => {
    if (value) collapsed.add(key); else collapsed.delete(key);
    sectionEl(key)?.classList.toggle(COLLAPSED_CLASS, value);
    const chevron = chevronEl(key);
    if (chevron) {
      chevron.textContent = value ? '▸' : '▾';
      const label = value ? S.common.expand : S.common.collapse;
      chevron.title = label;
      chevron.setAttribute('aria-label', label);
    }
    apply();
  };
  const ensureSectionForAddRow = (key: string): void => {
    if (isCollapsed(key)) setCollapsed(key, false);
    if (key === bottomExpanded()) return; // the filler already fills, so the add-row fits
    if ((basisPx.get(key) ?? 0) < MIN_ADDROW_PX) {
      basisPx.set(key, MIN_ADDROW_PX);
      apply();
    }
  };

  apply();
  for (const key of keys) {
    const chevron = chevronEl(key);
    if (!chevron) continue;
    const onChevron = (e: MouseEvent): void => { e.stopPropagation(); setCollapsed(key, !isCollapsed(key)); };
    chevron.addEventListener('click', onChevron);
    disposers.push(() => chevron.removeEventListener('click', onChevron));
  }
  for (const key of keys) {
    const header = headerEl(key);
    if (!header) continue;
    // Dragging `key`'s header resizes the expanded section ABOVE it; the filler absorbs.
    disposers.push(makeResizer(
      header,
      () => { const p = prevExpanded(key); return p ? (sectionEl(p)?.offsetHeight ?? 0) : 0; },
      (start, _dx, dy) => {
        const prev = prevExpanded(key);
        const grower = bottomExpanded();
        if (!prev || prev === grower) return; // nothing above, or above IS the filler
        const growerEl = grower ? sectionEl(grower) : null;
        const prevEl = sectionEl(prev);
        const pool = (prevEl?.offsetHeight ?? 0) + (growerEl?.offsetHeight ?? 0); // the two that trade
        basisPx.set(prev, clamp(start + dy, MIN_HEADER_PX, Math.max(MIN_HEADER_PX, pool - minBodyPx)));
        apply();
      },
      notOnControl,
      // Double-click a section header → reset every section height to its default.
      () => { for (const k of keys) basisPx.set(k, defaults[k] ?? 120); apply(); }
    ));
  }

  return {
    isCollapsed,
    setCollapsed,
    ensureSectionForAddRow,
    apply,
    dispose: () => { for (const d of disposers) d(); }
  };
}
