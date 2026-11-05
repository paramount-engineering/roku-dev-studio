/**
 * Shared confirm dialog — the in-house replacement for `window.confirm`.
 *
 * Programmatic + transient (built on open, removed on close). Grows out of `opener` and shrinks
 * back via modal-origin-motion, sits on the Escape stack, closes on a backdrop click (mousedown-
 * latched), and traps focus with **Cancel** focused first so Enter never fires the destructive
 * action by accident. Resolves `true` only when the confirm button is pressed.
 *
 * Reserve it for actions that are irreversible or device-side (see the ui-intent-design skill);
 * a reversible local action should act first and offer a way back instead of asking.
 */
import { escapeHtml, setSafeHTML } from './dom.js';
import { attachBackdropClickToClose, attachEscToClose } from './modal-backdrop-click.js';
import { attachModalFocusTrap } from './modal-focus-trap.js';
import { closeModalWithOriginMotion, openModalOverlayActiveFromOpener } from './modal-origin-motion.js';
import { S } from '@shared/strings/index.js';

let seq = 0;

export function confirmModal(opts: {
  title: string;
  /** One sentence stating the consequence. */
  body?: string;
  /** Names the verb ("Delete", "Reboot"), never "OK". */
  confirmLabel: string;
  /** Red confirm button for destructive actions. */
  danger?: boolean;
  /** Button that triggered the open — the dialog grows out of it and shrinks back on close. */
  opener?: HTMLElement | null;
}): Promise<boolean> {
  return new Promise((resolve) => {
    const id = `confirmModal${++seq}`;
    const opener = opts.opener ?? null;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay confirm-modal-overlay';
    setSafeHTML(
      overlay,
      `<div class="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="${id}Title"${opts.body ? ` aria-describedby="${id}Body"` : ''}>
         <div class="modal-header">
           <span class="modal-title" id="${id}Title">${escapeHtml(opts.title)}</span>
         </div>
         ${opts.body ? `<div class="modal-body"><p class="confirm-modal-body" id="${id}Body">${escapeHtml(opts.body)}</p></div>` : ''}
         <div class="modal-footer confirm-modal-footer">
           <button type="button" class="btn btn-secondary confirm-modal-cancel">${escapeHtml(S.common.cancel)}</button>
           <button type="button" class="btn ${opts.danger ? 'btn-danger' : 'btn-primary'} confirm-modal-confirm">${escapeHtml(opts.confirmLabel)}</button>
         </div>
       </div>`
    );
    const cancelBtn = overlay.querySelector('.confirm-modal-cancel') as HTMLButtonElement;
    const confirmBtn = overlay.querySelector('.confirm-modal-confirm') as HTMLButtonElement;

    let settled = false;
    const settle = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      trap.release();
      detachEsc();
      closeModalWithOriginMotion(overlay, () => {
        overlay.remove();
        resolve(ok);
      });
    };

    cancelBtn.addEventListener('click', () => settle(false));
    confirmBtn.addEventListener('click', () => settle(true));
    attachBackdropClickToClose(overlay, () => settle(false));
    const detachEsc = attachEscToClose(() => settle(false));

    document.body.appendChild(overlay);
    openModalOverlayActiveFromOpener(overlay, opener);
    const trap = attachModalFocusTrap({ overlay, opener, initialFocus: cancelBtn });
  });
}
