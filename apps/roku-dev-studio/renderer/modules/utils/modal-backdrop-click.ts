/**
 * Backdrop-click-to-close handler for `.modal-overlay`-style modals, gated on
 * `mousedown` ALSO starting on the backdrop.
 *
 * Why a helper: a naive `overlay.addEventListener('click', e => { if (e.target
 * === overlay) close(); })` looks correct but fires the close on a perfectly
 * legitimate user interaction — text selection that starts inside the dialog
 * body and ends on the backdrop. The browser's `click` event fires on the
 * **closest common ancestor of mousedown and mouseup**; for "drag from
 * dialog text → release on backdrop", that ancestor is the overlay itself,
 * so the naive guard passes and the modal dismisses mid-selection.
 *
 * Latching the press location on `mousedown` (was it on the backdrop, or on
 * a descendant?) and gating the `click` on it preserves drag-out selection
 * while keeping the intuitive "click the backdrop to dismiss" affordance.
 *
 * This had to be patched in three modals independently last session
 * (singleton-console-modal, action-step-help-modal, app.ts confirm overlay).
 * Folding the pattern into a shared helper means the next modal that needs
 * backdrop-dismissal gets it right by default, and any future fix lands once.
 *
 * Returns a `dispose()` so callers that re-mount or tear down can detach the
 * listeners cleanly. Most callers don't need to call dispose (the overlay
 * itself is the listener target and is removed with its listeners on close);
 * exposed only for completeness.
 */

export function attachBackdropClickToClose(overlay: HTMLElement, close: () => void): () => void {
  let pressStartedOnOverlay = false;

  const onMouseDown = (e: MouseEvent): void => {
    pressStartedOnOverlay = e.target === overlay;
  };
  const onClick = (e: MouseEvent): void => {
    if (e.target === overlay && pressStartedOnOverlay) close();
  };

  overlay.addEventListener('mousedown', onMouseDown);
  overlay.addEventListener('click', onClick);

  return () => {
    overlay.removeEventListener('mousedown', onMouseDown);
    overlay.removeEventListener('click', onClick);
  };
}

/**
 * Close-on-Escape as a LAYER STACK. Every open dismissable (modal, menu, dropdown) pushes its
 * `close` here; one document listener closes only the most recently pushed layer and stops the
 * event there. That is what makes stacked layers peel back one at a time (a menu inside a modal,
 * a confirm on top of a manager, a modal on top of a window-level Escape handler) instead of all
 * closing on one key press, and it lets global key handlers (the keyboard remote maps Escape →
 * Home) ask `hasOpenEscapeLayer()` instead of enumerating overlay selectors.
 *
 * Bubble phase on purpose: an input inside the layer sees the key first and can
 * `stopPropagation()` to keep it (the find bars clear their text on a first Escape this way).
 * The listener is installed at module evaluation, so it precedes any listener a module body adds
 * later — in particular the keyboard-remote handler in app.ts — and `stopImmediatePropagation`
 * keeps those from also reacting while a layer is open.
 *
 * Returns a `dispose()`; call it from EVERY path that closes the layer (X button, backdrop,
 * confirm, programmatic), otherwise the dead layer keeps swallowing Escape for the whole window.
 */
const escapeLayers: Array<() => void> = [];

export function attachEscToClose(close: () => void): () => void {
  const layer = (): void => close();
  escapeLayers.push(layer);
  return () => {
    const i = escapeLayers.lastIndexOf(layer);
    if (i !== -1) escapeLayers.splice(i, 1);
  };
}

/** True while any layer pushed by `attachEscToClose` is still open. */
export function hasOpenEscapeLayer(): boolean {
  return escapeLayers.length > 0;
}

document.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key !== 'Escape') return;
  const top = escapeLayers[escapeLayers.length - 1];
  if (!top) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  top();
});
