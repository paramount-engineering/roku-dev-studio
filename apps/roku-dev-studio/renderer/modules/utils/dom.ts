// DOM utility functions

import { I18N_DYNAMIC_ATTR } from '@shared/strings/i18n.js';

/**
 * Escape HTML special characters to prevent XSS
 */
export function escapeHtml(text: string | null | undefined): string {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Decode HTML entities without using innerHTML (avoids XSS surface).
 */
export function decodeHtmlEntities(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

/**
 * Set element content from HTML. Use only when html is already safe (e.g. built with escapeHtml).
 */
export function setSafeHTML(element: HTMLElement | null | undefined, html: string): void {
  if (element) element.innerHTML = html;
}

/**
 * Write live/dynamic content into an element and MARK it as JS-managed so `applyI18n` leaves
 * it alone.
 *
 * Elements that show a translated placeholder before real data arrives (e.g. a device header
 * "Loading…", a computed hint) carry a `data-i18n` attribute. Once JS replaces that placeholder
 * with dynamic data, a later `applyI18n(document)` retranslate pass (fired on a live locale
 * switch) would revert the element back to the placeholder — so these helpers stamp the element
 * with {@link I18N_DYNAMIC_ATTR}, which the applyI18n content passes skip. Use them instead of a
 * bare `textContent =` / `setSafeHTML` whenever the element started as a `data-i18n` placeholder.
 * `setDynamicText` sets text; `setDynamicHTML` sets (already-safe) markup. The `data-i18n` key is
 * left intact, so removing {@link I18N_DYNAMIC_ATTR} later would hand the element back to `applyI18n`
 * unchanged if it ever needs to toggle from live data back to a translatable placeholder.
 */
export function setDynamicText(element: Element | null | undefined, text: string): void {
  if (!(element instanceof HTMLElement)) return;
  element.textContent = text;
  element.setAttribute(I18N_DYNAMIC_ATTR, '');
}

export function setDynamicHTML(element: Element | null | undefined, html: string): void {
  if (!(element instanceof HTMLElement)) return;
  element.innerHTML = html;
  element.setAttribute(I18N_DYNAMIC_ATTR, '');
}

/** In-flight height tweens, keyed by element, so a re-render can cancel + restart cleanly. */
const heightTweens = new WeakMap<HTMLElement, () => void>();

/**
 * Run `mutate` (which changes `el`'s contents) and smoothly tween `el`'s height between its
 * before/after values instead of letting it snap. The mutation ALWAYS runs; the tween is skipped
 * (height snaps, as before) when the height is unchanged, the element is hidden/detached, or the
 * user prefers reduced motion. Re-entrant: a fresh call cancels any in-flight tween on the same
 * element and animates from its current (mid-tween) height. Uses explicit px heights, so it needs
 * no `interpolate-size` support.
 */
/** OS "Reduce motion" preference (live; no in-app setting). */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** `scrollIntoView` behavior that honors Reduce Motion — an explicit `'smooth'` ignores the CSS override. */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}

/** Native tooltip with the full `text` only when it is actually cut short (`text-overflow:
 *  ellipsis`, on `measure` — default `el` — or one of its child spans); decided on hover so it
 *  tracks the current width instead of the width at render time. `always` is a second line that
 *  shows whether or not the text is cut (e.g. "Click to Copy"). */
export function titleWhenTruncated(el: HTMLElement, text: string, opts?: { measure?: Element; always?: string }): void {
  el.addEventListener('mouseenter', () => {
    const m = opts?.measure ?? el;
    const cut = [m, ...m.children].some((e) => e.scrollWidth > e.clientWidth + 1);
    const title = cut ? (opts?.always ? `${text}\n${opts.always}` : text) : opts?.always ?? '';
    if (title && el.title !== title) el.title = title;
    else if (!title && el.title) el.removeAttribute('title');
  });
}

export function animateHeight(
  el: Element | null | undefined,
  mutate: () => void,
  durationMs = 200
): void {
  if (!(el instanceof HTMLElement)) {
    mutate();
    return;
  }
  const startH = el.getBoundingClientRect().height; // current height (may be mid-tween)
  heightTweens.get(el)?.(); // cancel any in-flight tween on this element

  // Clean slate so the mutation + target measurement see the natural layout.
  el.style.transition = '';
  el.style.height = '';
  el.style.overflow = '';

  mutate();

  if (prefersReducedMotion() || startH === 0 || !el.isConnected) return;

  const endH = el.getBoundingClientRect().height;
  if (Math.abs(endH - startH) < 0.5) return;

  el.style.height = `${startH}px`;
  el.style.overflow = 'hidden';
  void el.offsetHeight; // commit the start height before transitioning
  el.style.transition = `height ${durationMs}ms cubic-bezier(0.4, 0, 0.2, 1)`;
  el.style.height = `${endH}px`;

  let timer = 0;
  const cleanup = (): void => {
    if (timer) clearTimeout(timer);
    el.style.transition = '';
    el.style.height = '';
    el.style.overflow = '';
    el.removeEventListener('transitionend', onEnd);
    heightTweens.delete(el);
  };
  const onEnd = (e: TransitionEvent): void => {
    if (e.target === el && e.propertyName === 'height') cleanup();
  };
  el.addEventListener('transitionend', onEnd);
  timer = window.setTimeout(cleanup, durationMs + 60);
  heightTweens.set(el, cleanup);
}

/**
 * Generate SVG icon HTML. Name/sizeClass/colorClass are escaped to prevent XSS.
 */
export function icon(name: string, sizeClass = 'icon-sm', colorClass = ''): string {
  const safeName = escapeHtml(String(name || ''));
  const safeSize = escapeHtml(String(sizeClass || 'icon-sm'));
  const safeColor = escapeHtml(String(colorClass || ''));
  const classes = ['icon', safeSize, safeColor].filter(Boolean).join(' ');
  return `<span class="${classes}"><svg><use href="#icon-${safeName}"/></svg></span>`;
}

/**
 * Show (`message`) or clear (`''`) an inline error / feedback line that is toggled with the `hidden`
 * attribute, tweening the dialog `surface` around the change (see {@link animateHeight}). Clearing an
 * already-hidden line only resets its text — no measure, no tween.
 */
export function setErrorLine(surface: Element | null | undefined, el: HTMLElement | null | undefined, message: string): void {
  if (!el) return;
  if (!message && el.hidden) {
    el.textContent = '';
    return;
  }
  animateHeight(surface, () => {
    el.textContent = message;
    el.hidden = !message;
  });
}

// ── Tiny DOM builder (shared by the Settings components) ────────────────────────────────────
/** A child for `h()`: nodes and strings are appended; null/undefined/false are skipped. */
export type Child = Node | string | null | undefined | false;

/** `class` sets className; `true` sets a bare attribute; `false`/`undefined` skip the attribute. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | undefined> = {},
  children: Child[] = []
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === undefined) continue;
    if (k === 'class') node.className = String(v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c) node.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return node;
}

/** Children with the null/false placeholders dropped (for append / replaceChildren). */
export function kids(children: Child[]): Node[] {
  return children.filter((c): c is Node | string => !!c).map((c) => (typeof c === 'string' ? document.createTextNode(c) : c));
}

/** Static, first-party SVG path markup wrapped in an aria-hidden span (never agent/user text). */
export function svg(paths: string, size = 14): HTMLElement {
  const span = h('span', { 'aria-hidden': 'true' });
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">${paths}</svg>`;
  return span;
}

/** The app-wide 14px "×" close glyph (pair with `svg()`); matches the shared .modal-close look. */
export const ICON_CLOSE_PATH = '<path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
