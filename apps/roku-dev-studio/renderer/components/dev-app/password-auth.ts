// Password authentication management

import { icon, setSafeHTML } from '../../modules/utils/index.js';
import { showToast } from '../../modules/utils/ui.js';
import { getStoredPassword, savePassword, removePassword } from '../../modules/utils/storage.js';
import type { DevAppApi, DevAuthState, DevicePanelRoot, PasswordAuthElements } from './dev-app-types.js';
import { registerPanelRetranslate } from '../../modules/ui/retranslate-registry.js';
import { registerPanelPasswordUpdate } from '../../modules/ui/password-update-registry.js';
import { S } from '@shared/strings/index.js';

/**
 * Setup password authentication
 * @param {HTMLElement} panel - Device panel
 * @param {Object} api - API adapter
 * @param {Object} elements - UI elements
 * @param {Function} getSerialNumber - Live device serial number getter. A device opened via
 *   Sideload Relay auto-connect starts with no serial at all (a minimal fallback object) even
 *   though a later health check fetches the real one — a plain `string | undefined` parameter
 *   would freeze that "no serial yet" snapshot for the panel's whole lifetime, so this reads
 *   fresh at every use instead. The initial "load stored password" check re-runs (once) via the
 *   `device-info-refreshed` listener below when the serial actually becomes known.
 * @returns {Object} Authentication state and functions
 */
export function setupPasswordAuth(
  panel: DevicePanelRoot,
  api: DevAppApi,
  elements: PasswordAuthElements,
  getSerialNumber: () => string | undefined
) {
  const {
    passwordInput,
    verifyPasswordBtn,
    authStatus,
    rememberCheckbox
  } = elements;
  
  let isAuthenticated = false;
  const rememberToggle = rememberCheckbox?.closest('label') ?? null;
  /** Last failure text in the badge tooltip — travels with `dev-auth-changed` so a mirror shows it too. */
  let lastDetail: string | undefined;
  let suppressEmit = false;

  /** Broadcast this control's full state on its root (`DevAuthState`); the Device Info modal's row
   *  (dev-auth-row.ts) mirrors the card through this and `dev-auth-sync` below. */
  function emitChange(): void {
    if (suppressEmit) return;
    const detail: DevAuthState = {
      password: passwordInput.value,
      remember: !!rememberCheckbox?.checked,
      rememberLocked: !!rememberCheckbox?.disabled,
      authenticated: isAuthenticated,
      detail: lastDetail
    };
    panel.dispatchEvent(new CustomEvent<DevAuthState>('dev-auth-changed', { detail }));
  }

  /** The toggle's tooltip carries its state: On / Off, or why it is locked. */
  function syncRememberTooltip(): void {
    if (!rememberCheckbox || !rememberToggle) return;
    const state = rememberCheckbox.disabled
      ? S.app.rememberPasswordLocked
      : rememberCheckbox.checked ? S.app.rememberPasswordOn : S.app.rememberPasswordOff;
    rememberToggle.title = `${S.app.rememberPasswordTitle} — ${state}`;
  }

  /** Remember can only be switched for a password the device has accepted: the toggle follows the
   *  auth state, and goes back to disabled the moment the field is edited (blur re-verifies). */
  function syncRememberEnabled(): void {
    if (rememberCheckbox) rememberCheckbox.disabled = !isAuthenticated;
    syncRememberTooltip();
  }
  syncRememberEnabled();
  passwordInput.addEventListener('input', () => {
    if (rememberCheckbox) rememberCheckbox.disabled = true;
    syncRememberTooltip();
    emitChange();
  });

  /** Header badge: icon + short label only. A failure's full text goes to the tooltip (the shared
   *  instant tooltip adopts `title` into `data-tip`, so clear both once it no longer applies). */
  function renderAuthBadge(authenticated: boolean, detail?: string): void {
    isAuthenticated = authenticated;
    lastDetail = detail && !authenticated ? detail : undefined;
    if (authStatus) {
      setSafeHTML(
        authStatus,
        icon('circle', 'icon-xs', authenticated ? 'icon-green' : 'icon-red') + ' ' +
          (authenticated ? S.devApp.authenticated : S.devApp.notAuthenticated)
      );
      authStatus.className = authenticated ? 'auth-status authenticated' : 'auth-status not-authenticated';
      if (detail && !authenticated) {
        authStatus.title = detail;
      } else {
        authStatus.removeAttribute('title');
        authStatus.removeAttribute('data-tip');
      }
    }
    syncRememberEnabled();
    emitChange();
  }

  // Update authentication status display (and optionally persist remember state)
  function updateAuthStatus(authenticated: boolean, detail?: string) {
    renderAuthBadge(authenticated, detail);
    if (detail && !authenticated) showToast(detail, 'error', undefined, panel);

    const serialNumber = getSerialNumber();
    if (authenticated && rememberCheckbox && rememberCheckbox.checked && serialNumber) {
      savePassword(serialNumber, passwordInput.value.trim());
    } else if (!rememberCheckbox?.checked && serialNumber) {
      removePassword(serialNumber);
    }
  }

  /** Set authenticated state from outside (e.g. Import Action Script modal) without calling API. */
  function setAuthenticatedState(authenticated: boolean) {
    renderAuthBadge(authenticated);
  }

  // Clicking Verify blurs the field first, and blur already re-verifies — coalesce the two so the
  // device sees one request and a failure raises one toast.
  let verifyInFlight: Promise<boolean> | null = null;
  /** The password last sent to the device (good or bad) — blur only re-verifies an edited one. */
  let lastVerifiedPassword: string | null = null;
  function verifyPassword(): Promise<boolean> {
    if (!verifyInFlight) {
      verifyInFlight = runVerifyPassword().finally(() => { verifyInFlight = null; });
    }
    return verifyInFlight;
  }

  async function runVerifyPassword(): Promise<boolean> {
    const password = passwordInput.value.trim();
    if (!password) {
      updateAuthStatus(false, S.devApp.enterDeveloperPassword);
      return false;
    }
    lastVerifiedPassword = password;
    
    if (verifyPasswordBtn) {
      verifyPasswordBtn.disabled = true;
      verifyPasswordBtn.textContent = '...';
    }
    
    try {
      const result = await api.verifyDevAuth(password);

      if (!result) {
        updateAuthStatus(false, S.devApp.verificationNoResponse);
        if (verifyPasswordBtn) {
          verifyPasswordBtn.disabled = false;
          verifyPasswordBtn.textContent = S.devApp.verify;
        }
        return false;
      }

      const authOk = !!result.success;
      const errDetail =
        !authOk && typeof result.error === 'string' && result.error.trim()
          ? result.error.trim()
          : undefined;
      updateAuthStatus(authOk, errDetail);

      // Stored-password invalidation. If the Roku rejected the exact password
      // we had persisted (i.e. what we just auto-loaded, or what the user
      // left in the field after loading), wipe it so we don't silently retry
      // a known-bad credential next time. A manually-typed password that
      // doesn't match the stored one is left alone — the stored copy might
      // still be correct.
      const serialNumber = getSerialNumber();
      if (!authOk && result.authFailed && serialNumber) {
        const stored = getStoredPassword(serialNumber);
        if (stored && stored === password) {
          removePassword(serialNumber);
          if (rememberCheckbox) rememberCheckbox.checked = false;
        }
      }

      // Sync to Dev App 1
      const devApp1Password = panel.querySelector('.dev-password');
      if (authOk && devApp1Password instanceof HTMLInputElement) {
        devApp1Password.value = password;
      }
      
      if (verifyPasswordBtn) {
        verifyPasswordBtn.disabled = false;
        verifyPasswordBtn.textContent = S.devApp.verify;
      }
      return authOk;
    } catch (e) {
      updateAuthStatus(false, e instanceof Error && e.message ? e.message : S.devApp.verificationNoResponse);
      if (verifyPasswordBtn) {
        verifyPasswordBtn.disabled = false;
        verifyPasswordBtn.textContent = S.devApp.verify;
      }
      return false;
    }
  }
  
  // Event handlers
  if (verifyPasswordBtn) {
    verifyPasswordBtn.addEventListener('click', verifyPassword);
  }
  
  // Load stored password, once we actually have a serial to look one up under. Called both
  // immediately (if the serial is already known) and from the `device-info-refreshed` listener
  // below (if it wasn't yet — e.g. a Sideload Relay auto-connected device).
  let triedStoredPasswordLoad = false;
  function tryAutoloadStoredPassword(): void {
    if (triedStoredPasswordLoad) return;
    const serialNumber = getSerialNumber();
    if (!serialNumber) return;
    triedStoredPasswordLoad = true;
    const storedPassword = getStoredPassword(serialNumber);
    if (storedPassword) {
      passwordInput.value = storedPassword;
      if (rememberCheckbox) rememberCheckbox.checked = true;
      setTimeout(() => verifyPassword(), 500);
    }
  }
  tryAutoloadStoredPassword();
  panel.addEventListener('device-info-refreshed', () => tryAutoloadStoredPassword());

  // Handle remember checkbox changes
  if (rememberCheckbox) {
    rememberCheckbox.addEventListener('change', () => {
      const serialNumber = getSerialNumber();
      if (rememberCheckbox.checked && isAuthenticated && serialNumber) {
        savePassword(serialNumber, passwordInput.value.trim());
      } else if (!rememberCheckbox.checked && serialNumber) {
        removePassword(serialNumber);
      }
      syncRememberTooltip();
      emitChange();
    });
  }
  
  passwordInput.addEventListener('blur', (e) => {
    // Focus moving to Verify: its click verifies — don't also verify here. A fast device answered
    // the blur's request before the click landed, so the same wrong password toasted twice.
    if (verifyPasswordBtn && e.relatedTarget === verifyPasswordBtn) return;
    const value = passwordInput.value.trim();
    if (!value) {
      updateAuthStatus(false);
    } else if (value !== lastVerifiedPassword) {
      // Only an edited password re-verifies on blur; tabbing through an unchanged one must not
      // re-ask the device (and re-toast a known failure). Verify always forces a fresh check.
      void verifyPassword();
    }
  });
  
  // Live locale switch: the auth badge is icon-only in the template (no data-i18n) and its
  // "Authenticated" / "Not authenticated" label is set imperatively, so applyI18n can't reach it.
  // Re-render from the current auth state (a transient error detail, if any, is dropped on relabel).
  registerPanelRetranslate(panel, () => setAuthenticatedState(isAuthenticated));

  // A password saved elsewhere (Settings' Sideload Relay Setup Devices modal, or the Device Info
  // modal's inline relay password prompt) previously only reached this card on the next tab
  // open, since `tryAutoloadStoredPassword` above only ever runs once per panel. Re-verify with
  // the freshly-saved password immediately instead.
  registerPanelPasswordUpdate(panel, (serial, password) => {
    if (serial !== getSerialNumber()) return;
    passwordInput.value = password;
    if (rememberCheckbox) rememberCheckbox.checked = true;
    void verifyPassword();
  });

  // Mirror protocol (dev-auth-row.ts): adopt another instance's state verbatim — no re-verify, no
  // re-save, no toast, the source already did those — and answer a request for the current state.
  panel.addEventListener('dev-auth-sync', (e: Event) => {
    const s = (e as CustomEvent<DevAuthState>).detail;
    if (!s) return;
    suppressEmit = true;
    try {
      passwordInput.value = s.password;
      lastVerifiedPassword = s.password;
      if (rememberCheckbox) rememberCheckbox.checked = s.remember;
      renderAuthBadge(s.authenticated, s.detail);
      if (rememberCheckbox) rememberCheckbox.disabled = s.rememberLocked;
      syncRememberTooltip();
    } finally {
      suppressEmit = false;
    }
    emitChange();
  });
  panel.addEventListener('dev-auth-request', () => emitChange());

  return {
    isAuthenticated: () => isAuthenticated,
    verifyPassword,
    getPassword: () => passwordInput.value.trim(),
    setAuthenticatedState
  };
}
