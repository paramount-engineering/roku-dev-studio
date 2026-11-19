// Sideloading functionality

import { icon, setSafeHTML } from '../../modules/utils/index.js';
import { showToast } from '../../modules/utils/ui.js';
import { confirmModal } from '../../modules/utils/confirm-modal.js';
import { savePassword, removePassword, getStoredPassword } from '../../modules/utils/storage.js';
import { SCREENSHOT_AFTER_LAUNCH_DELAY } from '../../modules/utils/constants.js';
import type { DevAppApi, DevicePanelRoot, SideloadElements } from './dev-app-types.js';
import { errMessage } from './dev-app-types.js';
import {
  pollDevAppForegroundAfterLaunch,
  pollDevAppForegroundOnce
} from './dev-app-foreground-sync.js';
import { S } from '@shared/strings/index.js';
import { isRsgTsDebuggerEnabled, onRsgTsDebuggerChanged } from '../../modules/utils/rsg-switches.js';
import {
  CONSOLE_AUTO_CONNECT_CHANGED_EVENT,
  DEBUGGER_ENABLED_CHANGED_EVENT,
  isPanelConsoleAutoConnect,
  isPanelDebuggerEnabled,
  setPanelConsoleAutoConnect,
  setPanelDebuggerEnabled,
  TS_DEBUGGER_ENABLED_CHANGED_EVENT,
  isPanelTsDebuggerEnabled,
  setPanelTsDebuggerEnabled
} from '../../modules/utils/device-debugger-flag.js';
import { autoConnectConsoleBeforeLaunch } from './console-auto-connect.js';
import { loadAppsAndInputs } from './apps-and-inputs.js';
import {
  RSG_APP_CHANGED_EVENT,
  getPanelRsgApp,
  isPanelTsAppRunning,
  refreshRsgAppInfo
} from '../../modules/utils/device-rsg-app.js';
import { isHermesBytecodeTsPath, isRsgManifest, type RsgManifestInfo } from '@shared/platform/rsg-app-info.js';

/**
 * Setup sideloading functionality
 * @param {HTMLElement} panel - Device panel
 * @param {Object} api - API adapter
 * @param {Object} elements - UI elements
 * @param {Function} getSerialNumber - Live device serial number getter (see setupPasswordAuth's
 *   doc comment for why this is a getter and not a plain string — same Sideload Relay
 *   auto-connect staleness issue applies here).
 * @param {Function} getPassword - Function to get current password
 * @param {Function} checkSideloadedApp - Function to check sideloaded app
 * @param {Function} [scheduleAutoScreenshot] - (delayMs?) => void. Called after a
 *   successful sideload once the Dev App becomes foreground, matching the Launch
 *   button behavior. Internally gated on the Auto Screenshot checkbox + password
 *   auth success — safe to call unconditionally.
 */
/** How long the Install button shows "Installed" / "Install Failed" before reverting to the picker. */
const INSTALL_RESULT_HOLD_MS = 1800;
/** After Delete: re-read /query/apps this often until the dev app is gone (bounded). */
const DELETE_SETTLE = { attempts: 8, intervalMs: 500 } as const;

export function setupSideloading(
  panel: DevicePanelRoot,
  api: DevAppApi,
  elements: SideloadElements,
  getSerialNumber: () => string | undefined,
  getPassword: () => string,
  checkSideloadedApp: () => void | Promise<void>,
  scheduleAutoScreenshot?: (delayMs?: number) => void
) {
  const {
    selectFileBtn,
    fileNameSpan,
    filePathInput,
    sideloadBtn,
    deleteBtn,
    statusDiv,
    rememberCheckbox,
    dropZone,
    selectedFileInfo,
    clearFileBtn
  } = elements;
  
  let selectedFilePath = '';
  let installing = false;
  let appInstalled = false;
  let lineStatusTimer = 0;

  // The whole dashed zone is the picker and the drop target (dropZone and selectFileBtn are that element).
  const zone = dropZone || selectFileBtn;
  const idleLine = panel.querySelector('.install-line-idle') as HTMLElement | null;
  const idleText = panel.querySelector('.install-line-idle-text') as HTMLElement | null;
  const launchBtn = panel.querySelector('.launch-sideload-btn') as HTMLButtonElement | null;
  // Shown while the picked zip's manifest points `ts_path` at Hermes bytecode — retail devices refuse to
  // launch it without the `rsg_typescript` token, so say so before the install rather than after.
  const installWarning = panel.querySelector('.install-warning') as HTMLElement | null;

  /** Idle wording follows the device: "Select Package" with nothing sideloaded, "… to Replace" once there is.
   *  data-i18n is kept in step so the locale-switch DOM pass re-resolves the right key. */
  function applyIdleText(): void {
    if (!idleText) return;
    idleText.dataset.i18n = appInstalled ? 'devApp.selectPackageToReplace' : 'app.selectPackage';
    idleText.textContent = appInstalled ? S.devApp.selectPackageToReplace : S.app.selectPackage;
  }
  panel.addEventListener('dev-app-sideload-state', (e: Event) => {
    appInstalled = !!(e as CustomEvent<{ installed?: boolean }>).detail?.installed;
    applyIdleText();
  });
  applyIdleText();

  /** Exactly one child of the install line shows: a transient status, else the Install split, else the idle text. */
  function syncLine(): void {
    const hasStatus = !statusDiv.hidden;
    if (selectedFileInfo) selectedFileInfo.style.display = !hasStatus && selectedFilePath ? 'flex' : 'none';
    if (idleLine) idleLine.hidden = hasStatus || !!selectedFilePath;
    zone.classList.toggle('has-file', !!selectedFilePath);
  }
  /** Pick/validation feedback lives in the line for a beat (full text in the tooltip), then the line restores. */
  function showLineStatus(message: string, tone: 'error' | 'warning' | 'info' | 'success', holdMs = 3200): void {
    window.clearTimeout(lineStatusTimer);
    statusDiv.textContent = message;
    statusDiv.title = message;
    statusDiv.className = `sideload-status install-line-status ${tone}`;
    statusDiv.hidden = false;
    syncLine();
    lineStatusTimer = window.setTimeout(clearLineStatus, holdMs);
  }
  function clearLineStatus(): void {
    window.clearTimeout(lineStatusTimer);
    statusDiv.hidden = true;
    statusDiv.textContent = '';
    statusDiv.removeAttribute('title');
    syncLine();
  }

  // "Enable Debugger": the flag lives on the device (device.debuggerEnabled, stamped by
  // modules/utils/device-debugger-flag.ts); this checkbox just mirrors it and writes through it.
  const debugCheckbox = panel.querySelector('.sideload-debug-checkbox') as HTMLInputElement | null;
  if (debugCheckbox && api.isRemote && api.debuggerSupported === false) {
    debugCheckbox.disabled = true;
    // The box itself is visually hidden inside its footer half — the tooltip goes on the half.
    (debugCheckbox.closest('label') || debugCheckbox).title = S.debugger.unsupportedByServerTitle;
  }
  if (debugCheckbox) {
    debugCheckbox.checked = isPanelDebuggerEnabled(panel);
    panel.addEventListener(DEBUGGER_ENABLED_CHANGED_EVENT, (e: Event) => {
      debugCheckbox.checked = !!(e as CustomEvent<{ enabled?: boolean }>).detail?.enabled;
    });
    debugCheckbox.addEventListener('change', () => {
      void setPanelDebuggerEnabled(panel, debugCheckbox.checked).catch(() => {
        /* best-effort persistence */
      });
    });
  }
  // "Auto Connect → TS": same shape (device.tsDebuggerEnabled). Only meaningful for an RSG 2.0 (TypeScript)
  // package — the picked zip's manifest, the installed package (RDS install or a detection), or the app
  // running right now — so the half is not shown otherwise and appears the moment one is detected. The
  // persisted flag survives either way.
  const tsCheckbox = panel.querySelector('.sideload-ts-debug-checkbox') as HTMLInputElement | null;
  let pickedIsRsg = false;
  function syncTsToggleAvailability(): void {
    if (!tsCheckbox) return;
    const available = pickedIsRsg || !!getPanelRsgApp(panel) || isPanelTsAppRunning(panel);
    const half = tsCheckbox.closest('label');
    if (half) half.hidden = !available;
    // Settings → RSG 2.0 → "Enable TypeScript Debugger" off: the per-device knob stays visible but cannot arm anything.
    const master = isRsgTsDebuggerEnabled();
    tsCheckbox.disabled = !master;
    if (half) half.title = master ? '' : S.debugger.runtimeTsMasterOffHint;
  }
  if (tsCheckbox) {
    tsCheckbox.checked = isPanelTsDebuggerEnabled(panel);
    panel.addEventListener(TS_DEBUGGER_ENABLED_CHANGED_EVENT, (e: Event) => {
      tsCheckbox.checked = !!(e as CustomEvent<{ enabled?: boolean }>).detail?.enabled;
    });
    tsCheckbox.addEventListener('change', () => {
      void setPanelTsDebuggerEnabled(panel, tsCheckbox.checked).catch(() => {
        /* best-effort persistence */
      });
    });
    panel.addEventListener(RSG_APP_CHANGED_EVENT, syncTsToggleAvailability);
    onRsgTsDebuggerChanged(syncTsToggleAvailability);
    syncTsToggleAvailability();
  }
  // "Auto Connect → Console/8085": same shape — the flag lives on the device (device.consoleAutoConnect).
  const consoleCheckbox = panel.querySelector('.sideload-console-checkbox') as HTMLInputElement | null;
  if (consoleCheckbox) {
    consoleCheckbox.checked = isPanelConsoleAutoConnect(panel);
    panel.addEventListener(CONSOLE_AUTO_CONNECT_CHANGED_EVENT, (e: Event) => {
      consoleCheckbox.checked = !!(e as CustomEvent<{ enabled?: boolean }>).detail?.enabled;
    });
    consoleCheckbox.addEventListener('change', () => {
      void setPanelConsoleAutoConnect(panel, consoleCheckbox.checked).catch(() => {
        /* best-effort persistence */
      });
    });
  }

  // Once a package is picked the Install button carries the file name beside its label (see the
  // .install-split markup) — progress text swaps only the label, never the file name.
  const installLabel = sideloadBtn.querySelector('.install-split-label') as HTMLElement | null;
  function setInstallLabel(html: string): void {
    setSafeHTML(installLabel || sideloadBtn, html);
  }

  function applySelectedFile(result: { filePath: string; fileName: string; fileSize: number; manifest?: RsgManifestInfo }) {
    selectedFilePath = result.filePath;
    if (installWarning) installWarning.hidden = !isHermesBytecodeTsPath(result.manifest?.tsPath);
    pickedIsRsg = isRsgManifest(result.manifest);
    syncTsToggleAvailability();
    if (filePathInput) filePathInput.value = result.filePath;
    const sizeKB = (result.fileSize / 1024).toFixed(1);
    const sizeMB = (result.fileSize / (1024 * 1024)).toFixed(2);
    const sizeText = result.fileSize > 1024 * 1024 ? `${sizeMB} MB` : `${sizeKB} KB`;

    if (fileNameSpan) {
      fileNameSpan.textContent = `${result.fileName} (${sizeText})`;
      fileNameSpan.classList.add('has-file');
    }

    clearLineStatus();
    updateSideloadButton();
  }
  
  /** Back to the picker: no file, idle text back in the line. */
  function clearSelectedFile() {
    selectedFilePath = '';
    if (installWarning) installWarning.hidden = true;
    pickedIsRsg = false;
    syncTsToggleAvailability();
    if (filePathInput) filePathInput.value = '';
    if (fileNameSpan) {
      fileNameSpan.textContent = '';
      fileNameSpan.classList.remove('has-file');
    }
    syncLine();
    updateSideloadButton();
  }

  // Install is live as soon as a package is picked. A missing developer password is explained on click
  // (line status + focus on the Auth card's field) rather than by a silently disabled button, which
  // gave no clue why a replace could not start.
  function updateSideloadButton() {
    const hasFile = selectedFilePath || (filePathInput && filePathInput.value.trim());
    sideloadBtn.disabled = !hasFile;
    // The button owns one tooltip (shared instant tooltip reads data-tip): why Install will not go through
    // yet, if so, plus the picked file's full path. One owner — a title on the file-name span would win the
    // hover there and hide the password hint.
    const tip: string[] = [];
    if (hasFile && !getPassword()) tip.push(S.devApp.passwordRequired);
    if (selectedFilePath) tip.push(selectedFilePath);
    if (tip.length) {
      sideloadBtn.setAttribute('data-tip', tip.join('\n'));
    } else {
      sideloadBtn.removeAttribute('data-tip');
      sideloadBtn.removeAttribute('title');
    }
  }
  
  // Listen for password changes — typed (input) and programmatic (stored-password autoload / verify /
  // import, all of which end in the Auth card's dev-auth-changed broadcast).
  const passwordInput = panel.querySelector('.dev-password');
  if (passwordInput) {
    passwordInput.addEventListener('input', updateSideloadButton);
  }
  panel.addEventListener('dev-auth-changed', updateSideloadButton);
  
  // File selection (click anywhere on the zone while idle). With a package picked the Install split owns the
  // line — its own buttons handle themselves and their clicks must not bubble into a re-pick (× would clear
  // the pick and then immediately reopen the picker).
  selectFileBtn.addEventListener('click', async (e) => {
    if (selectedFilePath || installing) return;
    // Only the "Select Package" line opens the picker — a click on the installed app's tile must not.
    // The whole zone stays the drop target.
    if (!(e.target instanceof Element && e.target.closest('.install-line'))) return;
    if (e.target.closest('.install-split')) return;
    const result = await window.roku.selectSideloadFile();
    if (result && result.success) {
      applySelectedFile(result);
    } else if (result && !result.canceled && result.error) {
      // Surface validation failures (wrong type, missing file, etc.) instead of
      // silently dropping the selection so the user knows why nothing appeared.
      showLineStatus(result.error, 'error');
    }
  });

  // Drag-and-drop onto the Select Package zone
  if (dropZone) {
    const dragOverClass = 'install-drop-zone--dragover';
    let dragDepth = 0;

    dropZone.addEventListener('dragenter', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (installing) return;
      dragDepth += 1;
      dropZone.classList.add(dragOverClass);
    });

    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });

    dropZone.addEventListener('dragleave', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragDepth -= 1;
      if (dragDepth <= 0) {
        dragDepth = 0;
        dropZone.classList.remove(dragOverClass);
      }
    });

    dropZone.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragDepth = 0;
      dropZone.classList.remove(dragOverClass);
      if (installing) return;

      const file = e.dataTransfer?.files?.[0];
      if (!file) return;

      const resolveDropped = window.roku.resolveDroppedSideloadFile;
      if (typeof resolveDropped !== 'function') {
        showLineStatus(S.devApp.dragDropUnavailable, 'error');
        return;
      }

      const result = await resolveDropped(file);
      if (result && result.success) {
        applySelectedFile(result);
      } else if (result?.error) {
        showLineStatus(result.error, 'error');
      }
    });
  }
  
  // Clear file selection
  if (clearFileBtn) {
    clearFileBtn.addEventListener('click', clearSelectedFile);
  }
  
  // Sideload
  sideloadBtn.addEventListener('click', async () => {
    const filePath = selectedFilePath || (filePathInput ? filePathInput.value.trim() : '');
    const password = getPassword();
    const withDebug = !!(debugCheckbox && debugCheckbox.checked);
    const serialNumber = getSerialNumber();

    if (!filePath) {
      showLineStatus(S.devApp.selectFileAndPassword, 'warning');
      return;
    }
    if (!password) {
      showLineStatus(S.devApp.passwordRequired, 'warning');
      if (passwordInput instanceof HTMLInputElement) passwordInput.focus();
      return;
    }

    // The button is the progress indicator: disabled + greyed, with a growing tint sweeping it
    // (.is-installing, index.html). The pick can't be cleared out from under a running install.
    installing = true;
    if (launchBtn) launchBtn.disabled = true;
    sideloadBtn.disabled = true;
    sideloadBtn.classList.add('is-installing', 'motion-keep');
    if (clearFileBtn) clearFileBtn.disabled = true;
    setInstallLabel(S.devApp.installing);
    clearLineStatus();
    let sideloadSucceeded = false;
    let outcome: { ok: boolean; text: string };

    try {
      // Roku auto-launches the Dev App after the install: have the Console attached first when the
      // device's Auto Connect flag says so, so the launch output lands in the scrollback.
      await autoConnectConsoleBeforeLaunch(panel);
      const result = await api.sideload(filePath, password, withDebug, serialNumber);

      if (result.success) {
        sideloadSucceeded = true;
        outcome = { ok: true, text: result.message || S.devApp.installed };
        // Main just recorded what this package is (RSG 2.0 manifest keys + the project it came from).
        void refreshRsgAppInfo(panel);
        if (rememberCheckbox && rememberCheckbox.checked && serialNumber) {
          savePassword(serialNumber, password);
        }
        // A debug-enabled sideload reopens the device's debug port (8081). The main
        // process emits DebuggerReattach after the install so the Telnet debug sidebar
        // reattaches — no renderer-side nudge needed here.
      } else {
        outcome = { ok: false, text: result.error || S.devApp.unknownError };
        // If the device rejected the password *and* that password matches the
        // one we had persisted, the stored copy is stale (e.g. user changed
        // the developer password on the device) — wipe it so subsequent
        // RDS actions don't silently retry with a bad credential. If the user
        // just typed a wrong password manually (stored !== password), leave
        // the stored copy alone.
        if (result.authFailed && serialNumber) {
          const stored = getStoredPassword(serialNumber);
          if (stored && stored === password) {
            removePassword(serialNumber);
          }
        }
      }
    } catch (error: unknown) {
      outcome = { ok: false, text: errMessage(error) || S.devApp.unknownError };
    }

    // The outcome lands in the button's own label for a beat and in a toast (the card may be off
    // screen or the user on another tab); then the control goes back to the picker either way.
    sideloadBtn.classList.remove('is-installing', 'motion-keep');
    sideloadBtn.classList.add('is-result', outcome.ok ? 'is-result-success' : 'is-result-error');
    setInstallLabel((outcome.ok ? '✓ ' : '✗ ') + (outcome.ok ? S.devApp.installed : S.devApp.installFailed));
    showToast(outcome.text, outcome.ok ? 'success' : 'error', undefined, panel);
    setTimeout(() => {
      sideloadBtn.classList.remove('is-result', 'is-result-success', 'is-result-error');
      setInstallLabel(icon('rocket', 'icon-xs') + ' ' + S.devApp.install);
      if (clearFileBtn) clearFileBtn.disabled = false;
      installing = false;
      if (launchBtn) launchBtn.disabled = false;
      clearSelectedFile();
    }, INSTALL_RESULT_HOLD_MS);
    setTimeout(() => {
      void (async () => {
        await Promise.resolve(checkSideloadedApp());
        if (sideloadSucceeded) {
          // Roku's sideload flow auto-launches the Dev App. Wait for it to
          // come to the foreground, then fire the same auto-screenshot as a
          // manual Launch so a fresh install ships a capture without the
          // user having to click anything.
          const foreground = await pollDevAppForegroundAfterLaunch(panel, api, {
            attempts: 6,
            intervalMs: 450
          });
          if (foreground && scheduleAutoScreenshot) {
            scheduleAutoScreenshot(SCREENSHOT_AFTER_LAUNCH_DELAY);
          }
        }
      })();
    }, 500);
  });
  
  // Delete — reports through the same install line as Install (status while the device works,
  // short verdict after, full text in the toast), so nothing is rendered beside the app row.
  if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
      const password = getPassword();
      const serialNumber = getSerialNumber();
      if (!password) {
        showLineStatus(S.devApp.passwordRequired, 'warning');
        if (passwordInput instanceof HTMLInputElement) passwordInput.focus();
        return;
      }
      const confirmed = await confirmModal({
        title: S.devApp.deleteSideloadedChannelConfirm,
        body: S.devApp.deleteSideloadedChannelBody,
        confirmLabel: S.common.delete,
        danger: true,
        opener: deleteBtn
      });
      if (!confirmed) return;

      deleteBtn.disabled = true;
      deleteBtn.style.opacity = '0.5';
      if (launchBtn) launchBtn.disabled = true;
      // The device takes several seconds to uninstall; hold the line until the verdict replaces it.
      showLineStatus(S.devApp.deleting, 'info', 60000);
      let deleteSucceeded = false;
      let outcome: { ok: boolean; text: string };

      try {
        const result = await api.deleteSideload(password);
        if (result.success) {
          deleteSucceeded = true;
          outcome = { ok: true, text: result.message || S.devApp.deleted };
        } else {
          outcome = { ok: false, text: result.error || S.devApp.unknownError };
          if (result.authFailed && serialNumber) {
            const stored = getStoredPassword(serialNumber);
            if (stored && stored === password) {
              removePassword(serialNumber);
            }
          }
        }
      } catch (error: unknown) {
        outcome = { ok: false, text: errMessage(error) || S.devApp.unknownError };
      }

      showLineStatus((outcome.ok ? '✓ ' : '✗ ') + (outcome.ok ? S.devApp.deleted : S.devApp.deleteFailed), outcome.ok ? 'success' : 'error');
      showToast(outcome.text, outcome.ok ? 'success' : 'error', undefined, panel);
      deleteBtn.disabled = false;
      deleteBtn.style.opacity = '1';
      // Settle the card from the device, not from the installer's reply: re-read /query/apps until
      // the dev app is gone (or attempts run out), whatever the Delete call reported — a timeout or
      // a slow relay hop still ends with the device actually uninstalling. Each read fans out to
      // every subscriber of the shared fetch (this card, the Apps tab, Launch, the screenshot gate),
      // so nothing needs a manual Refresh afterwards.
      void (async () => {
        for (let i = 0; i < DELETE_SETTLE.attempts; i++) {
          await new Promise((r) => setTimeout(r, DELETE_SETTLE.intervalMs));
          const apps = await loadAppsAndInputs(api);
          if (!apps.success || !apps.apps.some((a) => a.id === 'dev')) break;
        }
        if (deleteSucceeded) {
          await pollDevAppForegroundOnce(panel, api);
        }
        // Launch stays off until the row has settled, so it cannot flash live for a build that is going away.
        if (launchBtn) launchBtn.disabled = false;
      })();
    });
  }
}
