/**
 * Device Info modal — Developer Password row.
 *
 * Not a second implementation of the Auth card: the badge and the fused field | Remember | Verify
 * control are cloned from the device-panel template and driven by the same `setupPasswordAuth`, so
 * look, verify flow, Remember rules, tooltips and toasts are identical by construction.
 *
 * When the device has an open tab, this row and the card mirror each other: each instance emits
 * `dev-auth-changed` on its own root and the other adopts that state via `dev-auth-sync` (no
 * re-verify, no re-save). A `syncing` latch swallows the echo an apply raises. Without a tab the
 * row stands alone on the shared stored-password store.
 */
import { S, applyI18n } from '@shared/strings/index.js';
import { setupPasswordAuth } from './password-auth.js';
import type { DevAppApi, DevAuthState } from './dev-app-types.js';

function cloneFromPanelTemplate<T extends Element>(selector: string): T | null {
  const tpl = document.getElementById('devicePanelTemplate');
  const src = tpl instanceof HTMLTemplateElement ? tpl.content.querySelector(selector) : null;
  return src ? (src.cloneNode(true) as T) : null;
}

/**
 * Append the row to `container`. Returns a disposer (detaches the mirror listeners from the tab
 * panel), or null when the template pieces are missing and nothing was mounted.
 */
export function mountDevAuthRow(
  container: HTMLElement,
  api: DevAppApi,
  serial: string | undefined,
  devicePanel: HTMLElement | null
): (() => void) | null {
  const badge = cloneFromPanelTemplate<HTMLElement>('.auth-status');
  const control = cloneFromPanelTemplate<HTMLElement>('.auth-input-row');
  const passwordInput = control?.querySelector('.dev-password');
  if (!badge || !control || !(passwordInput instanceof HTMLInputElement)) return null;
  const verifyBtn = control.querySelector('.verify-password-btn');
  const remember = control.querySelector('.remember-password-checkbox');

  const row = document.createElement('div');
  row.className = 'device-hardware-image-modal-auth-row';
  const head = document.createElement('div');
  head.className = 'device-hardware-image-modal-auth-head';
  const label = document.createElement('span');
  label.className = 'device-hardware-image-modal-footer-label';
  label.textContent = S.app.labelDeveloperPassword;
  head.append(label, badge);
  row.append(head, control);
  applyI18n(row);
  container.appendChild(row);

  setupPasswordAuth(
    row,
    api,
    {
      passwordInput,
      verifyPasswordBtn: verifyBtn instanceof HTMLButtonElement ? verifyBtn : null,
      authStatus: badge,
      rememberCheckbox: remember instanceof HTMLInputElement ? remember : null
    },
    () => serial
  );

  if (!devicePanel) return () => {};

  let syncing = false;
  const forwardTo = (target: HTMLElement) => (e: Event) => {
    if (syncing || !(e instanceof CustomEvent)) return;
    syncing = true;
    try {
      target.dispatchEvent(new CustomEvent<DevAuthState>('dev-auth-sync', { detail: e.detail }));
    } finally {
      syncing = false;
    }
  };
  const onPanelChanged = forwardTo(row);
  const onRowChanged = forwardTo(devicePanel);
  devicePanel.addEventListener('dev-auth-changed', onPanelChanged);
  row.addEventListener('dev-auth-changed', onRowChanged);
  // Start from the card's current state — a verified-but-not-remembered password exists only there.
  devicePanel.dispatchEvent(new Event('dev-auth-request'));

  return () => {
    devicePanel.removeEventListener('dev-auth-changed', onPanelChanged);
    row.removeEventListener('dev-auth-changed', onRowChanged);
  };
}
