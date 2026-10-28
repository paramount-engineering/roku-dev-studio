// Sideloading functionality

import { icon, setSafeHTML } from '../../modules/utils/index.js';
import { showStatusMessage, showToast } from '../../modules/utils/ui.js';
import { savePassword, removePassword, getStoredPassword } from '../../modules/utils/storage.js';
import { SCREENSHOT_AFTER_LAUNCH_DELAY } from '../../modules/utils/constants.js';
import type { DevAppApi, DevicePanelRoot, SideloadElements } from './dev-app-types.js';
import { errMessage } from './dev-app-types.js';
import {
  pollDevAppForegroundAfterLaunch,
  pollDevAppForegroundOnce
} from './dev-app-foreground-sync.js';
import { S } from '@shared/strings/index.js';
import {
  CONSOLE_AUTO_CONNECT_CHANGED_EVENT,
  DEBUGGER_ENABLED_CHANGED_EVENT,
  isPanelConsoleAutoConnect,
  isPanelDebuggerEnabled,
  setPanelConsoleAutoConnect,
  setPanelDebuggerEnabled
} from '../../modules/utils/device-debugger-flag.js';
import { autoConnectConsoleBeforeLaunch } from './console-auto-connect.js';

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
    deleteStatusDiv,
    dropZone,
    selectedFileInfo,
    clearFileBtn
  } = elements;
  
  let selectedFilePath = '';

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

  function applySelectedFile(result: { filePath: string; fileName: string; fileSize: number }) {
    selectedFilePath = result.filePath;
    if (filePathInput) filePathInput.value = result.filePath;
    const sizeKB = (result.fileSize / 1024).toFixed(1);
    const sizeMB = (result.fileSize / (1024 * 1024)).toFixed(2);
    const sizeText = result.fileSize > 1024 * 1024 ? `${sizeMB} MB` : `${sizeKB} KB`;

    if (fileNameSpan) {
      fileNameSpan.textContent = `${result.fileName} (${sizeText})`;
      fileNameSpan.title = result.filePath;
      fileNameSpan.classList.add('has-file');
    }

    if (dropZone) dropZone.style.display = 'none';
    if (selectedFileInfo) selectedFileInfo.style.display = 'flex';
    updateSideloadButton();
  }
  
  /** Back to the picker: no file, drop zone up, Install control hidden. */
  function clearSelectedFile() {
    selectedFilePath = '';
    if (filePathInput) filePathInput.value = '';
    if (fileNameSpan) {
      fileNameSpan.textContent = '';
      fileNameSpan.title = '';
      fileNameSpan.classList.remove('has-file');
    }
    if (dropZone) dropZone.style.display = 'block';
    if (selectedFileInfo) selectedFileInfo.style.display = 'none';
    updateSideloadButton();
  }

  // Function to update sideload button state
  function updateSideloadButton() {
    const hasFile = selectedFilePath || (filePathInput && filePathInput.value.trim());
    const hasPassword = getPassword();
    sideloadBtn.disabled = !(hasFile && hasPassword);
  }
  
  // Listen for password changes
  const passwordInput = panel.querySelector('.dev-password');
  if (passwordInput) {
    passwordInput.addEventListener('input', updateSideloadButton);
  }
  
  // File selection (click)
  selectFileBtn.addEventListener('click', async () => {
    const result = await window.roku.selectSideloadFile();
    if (result && result.success) {
      applySelectedFile(result);
      statusDiv.innerHTML = '';
    } else if (result && !result.canceled && result.error) {
      // Surface validation failures (wrong type, missing file, etc.) instead of
      // silently dropping the selection so the user knows why nothing appeared.
      showStatusMessage(statusDiv, result.error, 'error');
    }
  });

  // Drag-and-drop onto the Select Package zone
  if (dropZone) {
    const dragOverClass = 'install-drop-zone--dragover';
    let dragDepth = 0;

    dropZone.addEventListener('dragenter', (e) => {
      e.preventDefault();
      e.stopPropagation();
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

      const file = e.dataTransfer?.files?.[0];
      if (!file) return;

      const resolveDropped = window.roku.resolveDroppedSideloadFile;
      if (typeof resolveDropped !== 'function') {
        showStatusMessage(statusDiv, S.devApp.dragDropUnavailable, 'error');
        return;
      }

      const result = await resolveDropped(file);
      if (result && result.success) {
        applySelectedFile(result);
        statusDiv.innerHTML = '';
      } else if (result?.error) {
        showStatusMessage(statusDiv, result.error, 'error');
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

    if (!filePath || !password) {
      showStatusMessage(statusDiv, S.devApp.selectFileAndPassword, 'warning');
      return;
    }

    // The button is the progress indicator: disabled + greyed, with a growing tint sweeping it
    // (.is-installing, index.html). The pick can't be cleared out from under a running install.
    sideloadBtn.disabled = true;
    sideloadBtn.classList.add('is-installing', 'motion-keep');
    if (clearFileBtn) clearFileBtn.disabled = true;
    setInstallLabel(S.devApp.installing);
    statusDiv.innerHTML = '';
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
  
  // Delete
  if (deleteBtn && deleteStatusDiv) {
    const delStatus = deleteStatusDiv;
    deleteBtn.addEventListener('click', async () => {
      const password = getPassword();
      const serialNumber = getSerialNumber();
      if (!password) {
        showStatusMessage(delStatus, S.devApp.pleaseEnterDeveloperPassword, 'warning');
        return;
      }
      if (!confirm(S.devApp.deleteSideloadedChannelConfirm)) return;

      deleteBtn.disabled = true;
      deleteBtn.style.opacity = '0.5';
      let deleteSucceeded = false;

      try {
        const result = await api.deleteSideload(password);
        if (result.success) {
          deleteSucceeded = true;
          showStatusMessage(delStatus, '✓ ' + result.message, 'success');
        } else {
          showStatusMessage(delStatus, '✗ ' + result.error, 'error');
          if (result.authFailed && serialNumber) {
            const stored = getStoredPassword(serialNumber);
            if (stored && stored === password) {
              removePassword(serialNumber);
            }
          }
        }
      } catch (error: unknown) {
        showStatusMessage(delStatus, '✗ ' + errMessage(error), 'error');
      }

      deleteBtn.disabled = false;
      deleteBtn.style.opacity = '1';
      setTimeout(() => {
        void (async () => {
          await Promise.resolve(checkSideloadedApp());
          if (deleteSucceeded) {
            await pollDevAppForegroundOnce(panel, api);
          }
        })();
      }, 500);
    });
  }
}
