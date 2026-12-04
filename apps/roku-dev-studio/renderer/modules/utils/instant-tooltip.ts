/**
 * App-wide instant tooltip.
 *
 * Native `title` tooltips are slow and pair with a "?" help cursor that reads as
 * "no tooltip". This shows a styled popover immediately on hover of any element that
 * carries a `title` (moved to `data-tip` so the native one is suppressed), a
 * `data-tip`, or a `data-tip-html`. Multi-line, viewport-clamped, flips below when
 * there's no room above. `data-tip-placement="right"` puts it beside the element instead
 * (for inline tokens inside text, where a tip above covers the line being read); it falls
 * back to above/below when there is no room on the right. `data-tip-placement="side"` keeps the
 * wrapped box but puts it next to the element (right, else left) so it never covers the content being
 * read (a Graph node whose box is taller than the pointer anchor would otherwise be hidden under it).
 *
 * One shared popover element per document (created lazily). Call
 * {@link attachInstantTooltips} for a subtree to enable it there and get a disposer.
 *
 * Requires the `.rds-tip` / `.rds-tip--visible` CSS to exist in the host window
 * (index.html and settings.html both define it); a window that uses `data-tip-placement="right"`
 * also defines `.rds-tip--beside` (index.html).
 */

let tipEl: HTMLDivElement | null = null;
/** The element whose tip is currently showing (so a text change can refresh it in place). */
let currentTarget: HTMLElement | null = null;

function getTip(): HTMLDivElement {
  if (tipEl && tipEl.isConnected) return tipEl;
  const el = document.createElement('div');
  el.className = 'rds-tip';
  document.body.appendChild(el);
  tipEl = el;
  return el;
}

/** Targets taller than this (a wrapped multi-line console row, not a button/pill) anchor to the
 *  pointer: their top edge can be hundreds of px away — or scrolled out of view — so a tip placed
 *  above it lands nowhere near where the user is hovering. */
const TALL_TARGET_PX = 40;

type Pointer = { x: number; y: number };

function positionAndShowTip(target: HTMLElement, tip: HTMLDivElement, pointer?: Pointer): void {
  const r = target.getBoundingClientRect();
  // Beside a token the tip is a short label and stays on one line (`.rds-tip--beside`: nowrap, no
  // max-width) — a wrapped box next to a word reads as a paragraph. When that single line would not
  // fit on the right, it falls back to the normal wrapped box above / below.
  const beside = target.getAttribute('data-tip-placement') === 'right';
  tip.classList.toggle('rds-tip--beside', beside);
  let tr = tip.getBoundingClientRect();
  if (beside && r.right + 8 + tr.width <= window.innerWidth - 4) {
    tip.style.left = `${r.right + 8}px`;
    tip.style.top = `${Math.max(4, Math.min(r.top + r.height / 2 - tr.height / 2, window.innerHeight - tr.height - 4))}px`;
    tip.classList.add('rds-tip--visible');
    return;
  }
  if (beside) {
    tip.classList.remove('rds-tip--beside');
    tr = tip.getBoundingClientRect();
  }
  if (target.getAttribute('data-tip-placement') === 'side') {
    const left = r.right + 8 + tr.width <= window.innerWidth - 4 ? r.right + 8 : r.left - 8 - tr.width >= 4 ? r.left - 8 - tr.width : -1;
    if (left >= 0) {
      tip.style.left = `${left}px`;
      tip.style.top = `${Math.max(4, Math.min(r.top, window.innerHeight - tr.height - 4))}px`;
      tip.classList.add('rds-tip--visible');
      return;
    }
  }
  const anchor =
    pointer && r.height > TALL_TARGET_PX
      ? { top: pointer.y - 12, bottom: pointer.y + 16, cx: pointer.x }
      : { top: r.top, bottom: r.bottom, cx: r.left + r.width / 2 };
  let top = anchor.top - tr.height - 6;
  if (top < 4) top = anchor.bottom + 6; // no room above → flip below
  const left = Math.max(4, Math.min(anchor.cx - tr.width / 2, window.innerWidth - tr.width - 4));
  tip.style.top = `${top}px`;
  tip.style.left = `${left}px`;
  tip.classList.add('rds-tip--visible');
}

function showTip(target: HTMLElement, pointer?: Pointer): void {
  const tip = getTip();
  // `data-tip-html` renders as markup (innerHTML) — ONLY ever author this from a hardcoded,
  // trusted template string (e.g. a `*Html`-suffixed catalog entry), never from user/device/
  // network-supplied text. `title`/`data-tip` (below) stay textContent-only and remain the
  // right choice for anything that isn't a fixed, trusted string.
  const html = target.getAttribute('data-tip-html');
  if (html) {
    tip.innerHTML = html;
    currentTarget = target;
    positionAndShowTip(target, tip, pointer);
    return;
  }
  // Adopt a native `title` on first hover (and strip it, so the OS tooltip never shows).
  let text = target.getAttribute('title');
  if (text) {
    target.setAttribute('data-tip', text);
    target.removeAttribute('title');
  } else {
    text = target.getAttribute('data-tip');
  }
  if (!text) {
    tip.classList.remove('rds-tip--visible');
    return;
  }
  tip.textContent = text;
  currentTarget = target;
  positionAndShowTip(target, tip, pointer);
}

function hideTip(): void {
  if (tipEl) tipEl.classList.remove('rds-tip--visible');
  currentTarget = null;
}

/**
 * Code that updates a tooltip after first hover does so by assigning `el.title = …` (e.g. the
 * Builder's Match Case toggle on change). By then the native title was already moved to
 * `data-tip`, so a fresh `title` would resurrect the OS tooltip beside a stale popover. Adopt the
 * new title the moment it lands, and redraw the popover if it is showing for that element.
 */
function adoptTitleChange(el: HTMLElement): void {
  const text = el.getAttribute('title');
  if (text == null) return;
  el.setAttribute('data-tip', text);
  el.removeAttribute('title');
  if (el === currentTarget && tipEl && tipEl.classList.contains('rds-tip--visible') && !el.hasAttribute('data-tip-html')) {
    tipEl.textContent = text;
    positionAndShowTip(el, tipEl);
  }
}

const TIP_SELECTOR = '[title],[data-tip],[data-tip-html]';

/**
 * Enable the instant tooltip for `[title]` / `[data-tip]` / `[data-tip-html]` elements inside
 * `root` (event-delegated — no per-element wiring). Returns a disposer that detaches the
 * listeners and hides the popover. The shared popover element persists across roots.
 */
export function attachInstantTooltips(root: HTMLElement): () => void {
  const onOver = (e: MouseEvent): void => {
    const t = (e.target as HTMLElement)?.closest?.(TIP_SELECTOR) as HTMLElement | null;
    if (t && root.contains(t)) showTip(t, { x: e.clientX, y: e.clientY });
    else hideTip();
  };
  const onOut = (e: MouseEvent): void => {
    const related = e.relatedTarget as Node | null;
    const t = (e.target as HTMLElement)?.closest?.(TIP_SELECTOR);
    if (t && (!related || !(t as HTMLElement).contains(related))) hideTip();
  };
  root.addEventListener('mouseover', onOver);
  root.addEventListener('mouseout', onOut);
  // Only elements that already use the popover (have `data-tip`) or are being shown right now are
  // adopted here; a first-ever `title` is still picked up lazily on hover as before.
  // Also hides the popover when the hovered element is re-rendered away (a response re-render,
  // a list refresh): no mouseout ever fires for a detached node, so the tip would linger.
  const titleObserver = new MutationObserver((records) => {
    if (currentTarget && !currentTarget.isConnected) hideTip();
    for (const rec of records) {
      if (rec.type !== 'attributes') continue;
      const el = rec.target as HTMLElement;
      if (el.hasAttribute('data-tip') || el === currentTarget) adoptTitleChange(el);
    }
  });
  titleObserver.observe(root, { attributes: true, attributeFilter: ['title'], childList: true, subtree: true });
  return () => {
    root.removeEventListener('mouseover', onOver);
    root.removeEventListener('mouseout', onOut);
    titleObserver.disconnect();
    hideTip();
  };
}
