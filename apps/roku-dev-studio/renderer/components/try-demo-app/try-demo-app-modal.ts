/**
 * "Try Demo App" picker — opened from the titlebar button. Shows a short
 * explainer of what the bundled "Roku Dev Studio Showcase" channel
 * demonstrates, a device `<select>`, and a launch action that sideloads it.
 * UI-only + transient (built on open, removed on close), modeled on
 * `apply-to-device-modal.ts` — but the device list is already known
 * in-process (this modal lives in the main window, not a separate one), so
 * `rescan` is synchronous rather than an async IPC round-trip.
 */
import { escapeHtml, setErrorLine, setSafeHTML } from '../../modules/utils/index.js';
import { attachBackdropClickToClose, attachEscToClose } from '../../modules/utils/modal-backdrop-click.js';
import {
  prepareModalOpenOrigin,
  playModalOpenMotion,
  closeModalWithOriginMotion
} from '../../modules/utils/modal-origin-motion.js';
import { showToast } from '../../modules/utils/ui.js';
import { S } from '@shared/strings/index.js';

export interface TryDemoAppDeviceOption {
  id: string;
  label: string;
  ip: string;
  serial?: string;
  isRemote: boolean;
  serverUrl?: string | null;
  password?: string;
  /** Roku OS version (`16.0.4`), when known — gates the TypeScript (RSG 2.0) demo. */
  softwareVersion?: string;
}

export type TryDemoApp = 'brs' | 'ts';

/** Major Roku OS version from `16.0.4` / `16.0.4 (853)`; null when unknown. */
export function rokuOsMajor(version: string | undefined | null): number | null {
  const m = /^\s*(\d+)/.exec(version ?? '');
  return m ? Number(m[1]) : null;
}

/** The TypeScript demo needs Roku OS 16 (RSG 2.0). An unknown version is allowed through — the device decides. */
export function tsDemoAllowed(version: string | undefined | null): boolean {
  const major = rokuOsMajor(version);
  return major === null || major >= 16;
}

export function openTryDemoAppModal(opts: {
  initialDevices: TryDemoAppDeviceOption[];
  rescan: () => TryDemoAppDeviceOption[];
  onLaunched?: (device: TryDemoAppDeviceOption) => void;
  /** Button that triggered the open — the modal scales in/out from its position. Omit for
   * programmatic opens (e.g. relayed from the Settings window), which fall back to a center zoom. */
  opener?: HTMLElement | null;
}): void {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay try-demo-app-overlay';
  setSafeHTML(
    overlay,
    `<div class="modal try-demo-app-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(S.tryDemoApp.modalTitle)}">
       <div class="modal-header">
         <h2>${escapeHtml(S.tryDemoApp.modalTitle)}</h2>
         <button type="button" class="modal-close try-demo-app-close" title="${escapeHtml(S.common.close)}" aria-label="${escapeHtml(S.common.close)}"><span class="icon icon-sm"><svg><use href="#icon-x"/></svg></span></button>
       </div>
       <div class="modal-body">
         <p class="try-demo-app-explainer">${escapeHtml(S.tryDemoApp.explainer)}</p>
         <div class="try-demo-app-row">
           <label class="try-demo-app-select-label" for="tryDemoAppDeviceSelect">${escapeHtml(S.tryDemoApp.deviceSelectLabel)}</label>
           <select class="try-demo-app-select" id="tryDemoAppDeviceSelect"></select>
           <button type="button" class="btn btn-secondary try-demo-app-rescan">${escapeHtml(S.actionScripts.viewerRescan)}</button>
         </div>
         <div class="tda-apps" role="radiogroup" aria-label="${escapeHtml(S.tryDemoApp.appPickerLabel)}">
           <label class="tda-app" data-app="brs">
             <span class="tda-app-head"><input type="radio" name="tryDemoApp" value="brs"><span class="tda-app-title">${escapeHtml(S.tryDemoApp.appBrsTitle)}</span></span>
             <span class="tda-desc">${escapeHtml(S.tryDemoApp.appBrsDesc)}</span>
             <span class="tda-req"><span class="tda-req-mark ok">✓</span> ${escapeHtml(S.tryDemoApp.appBrsReq)}</span>
           </label>
           <label class="tda-app" data-app="ts">
             <span class="tda-app-head"><input type="radio" name="tryDemoApp" value="ts"><span class="tda-app-title">${escapeHtml(S.tryDemoApp.appTsTitle)}</span></span>
             <span class="tda-desc">${escapeHtml(S.tryDemoApp.appTsDesc)}</span>
             <span class="tda-req"><span class="tda-req-mark ok">✓</span> <span class="tda-req-text">${escapeHtml(S.tryDemoApp.appTsReq)}</span></span>
           </label>
         </div>
         <div class="try-demo-app-tips">
           <p class="try-demo-app-tips-heading">${escapeHtml(S.tryDemoApp.postLaunchHeading)}</p>
           <ul class="try-demo-app-tips-list"></ul>
         </div>
         <p class="try-demo-app-error" hidden></p>
       </div>
       <div class="modal-footer try-demo-app-footer">
         <button type="button" class="try-demo-app-settings-link" aria-label="${escapeHtml(S.tryDemoApp.settingsLinkAria)}">${escapeHtml(S.tryDemoApp.settingsLink)}</button>
         <button type="button" class="btn btn-primary try-demo-app-launch" disabled>${escapeHtml(S.tryDemoApp.launchBtn)}</button>
       </div>
     </div>`
  );

  const select = overlay.querySelector('.try-demo-app-select') as HTMLSelectElement;
  const rescanBtn = overlay.querySelector('.try-demo-app-rescan') as HTMLButtonElement;
  const launchBtn = overlay.querySelector('.try-demo-app-launch') as HTMLButtonElement;
  const errorEl = overlay.querySelector('.try-demo-app-error') as HTMLElement;
  const tipsList = overlay.querySelector('.try-demo-app-tips-list') as HTMLElement;
  const appCards = Array.from(overlay.querySelectorAll<HTMLLabelElement>('.tda-app'));
  const appRadios = Array.from(overlay.querySelectorAll<HTMLInputElement>('input[name="tryDemoApp"]'));
  let devices: TryDemoAppDeviceOption[] = [];

  const selectedApp = (): TryDemoApp => (appRadios.find((r) => r.checked)?.value === 'ts' ? 'ts' : 'brs');
  function selectApp(app: TryDemoApp): void {
    for (const r of appRadios) r.checked = r.value === app;
    syncAppCards();
  }
  function syncAppCards(): void {
    const app = selectedApp();
    for (const card of appCards) card.classList.toggle('is-selected', card.dataset.app === app);
    setSafeHTML(tipsList, (app === 'ts' ? S.tryDemoApp.postLaunchTipsTs : S.tryDemoApp.postLaunchTips).map((tip) => `<li>${tip}</li>`).join(''));
  }
  /** Decision 9: Roku OS 16+ selects Showcase TS; below 16 the TypeScript card is disabled with the reason
   *  and Showcase is selected. Re-run on every device change. */
  function applyOsGate(device: TryDemoAppDeviceOption | undefined): void {
    const tsCard = appCards.find((c) => c.dataset.app === 'ts');
    const tsRadio = appRadios.find((r) => r.value === 'ts');
    const reqText = tsCard?.querySelector<HTMLElement>('.tda-req-text');
    const reqMark = tsCard?.querySelector<HTMLElement>('.tda-req-mark');
    if (!tsCard || !tsRadio) return;
    const allowed = !device || tsDemoAllowed(device.softwareVersion);
    tsRadio.disabled = !allowed;
    tsCard.classList.toggle('is-disabled', !allowed);
    const version = (device?.softwareVersion ?? '').split(' ')[0] || '?';
    tsCard.title = allowed ? '' : S.tryDemoApp.appTsBlockedTitle(version);
    if (reqText) reqText.textContent = allowed ? S.tryDemoApp.appTsReq : S.tryDemoApp.appTsBlocked(version);
    if (reqMark) {
      reqMark.textContent = allowed ? '✓' : '✕';
      reqMark.classList.toggle('ok', allowed);
      reqMark.classList.toggle('no', !allowed);
    }
    selectApp(device && allowed ? 'ts' : 'brs');
  }
  for (const r of appRadios) r.addEventListener('change', syncAppCards);

  const settle = (): void => {
    closeModalWithOriginMotion(overlay, () => {
      detachEsc();
      overlay.remove();
    });
  };

  const dialog = overlay.querySelector('.try-demo-app-modal');
  const showError = (message: string): void => setErrorLine(dialog, errorEl, message);
  const clearError = (): void => setErrorLine(dialog, errorEl, '');

  function render(next: TryDemoAppDeviceOption[]): void {
    devices = next;
    clearError();
    select.innerHTML = '';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = devices.length ? S.tryDemoApp.deviceSelectPlaceholder : S.tryDemoApp.noDevicesText;
    select.appendChild(placeholder);
    for (const d of devices) {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = d.label;
      select.appendChild(opt);
    }
    select.value = '';
    select.disabled = devices.length === 0;
    launchBtn.disabled = true;
    applyOsGate(undefined);
  }

  render(opts.initialDevices);

  select.addEventListener('change', () => {
    launchBtn.disabled = !select.value;
    applyOsGate(devices.find((d) => d.id === select.value));
  });

  rescanBtn.addEventListener('click', () => {
    render(opts.rescan());
  });

  launchBtn.addEventListener('click', async () => {
    const device = devices.find((d) => d.id === select.value);
    if (!device) return;
    clearError();
    const prevLabel = launchBtn.textContent;
    launchBtn.disabled = true;
    select.disabled = true;
    rescanBtn.disabled = true;
    launchBtn.textContent = S.tryDemoApp.launchBtnBusy;
    try {
      const result = await window.roku.launchDemoApp({
        ip: device.ip,
        serial: device.serial,
        isRemote: device.isRemote,
        serverUrl: device.serverUrl,
        password: device.password || '',
        app: selectedApp()
      });
      if (result && result.success) {
        settle();
        // `onLaunched` (app.ts) shows the success toast itself, once the device's tab/panel
        // actually exists to be its header — this modal only knows the sideload succeeded,
        // not which tab that resolves to (may not even be open yet).
        opts.onLaunched?.(device);
      } else {
        const message = (result && result.error) || S.tryDemoApp.errSideloadFailed;
        showError(message);
        showToast(S.tryDemoApp.toastFailure(message), 'error');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      showError(message);
      showToast(S.tryDemoApp.toastFailure(message), 'error');
    } finally {
      if (overlay.isConnected) {
        launchBtn.disabled = !select.value;
        select.disabled = false;
        rescanBtn.disabled = false;
        launchBtn.textContent = prevLabel;
      }
    }
  });

  overlay.querySelector('.try-demo-app-close')?.addEventListener('click', settle);
  overlay.querySelector('.try-demo-app-settings-link')?.addEventListener('click', () => {
    settle();
    window.roku.openSettings('general', 'tryDemoAppSettingsRow');
  });
  attachBackdropClickToClose(overlay, settle);
  const detachEsc = attachEscToClose(settle);

  prepareModalOpenOrigin(overlay, opts.opener ?? null);
  document.body.appendChild(overlay);
  overlay.classList.add('active');
  playModalOpenMotion(overlay);
}
