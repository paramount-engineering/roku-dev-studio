// Sideloaded app display and management

import { icon, escapeHtml, setSafeHTML } from '../../modules/utils/index.js';
import { SCREENSHOT_AFTER_LAUNCH_DELAY } from '../../modules/utils/constants.js';
import type {
  DevAppApi,
  DevicePanelRoot,
  InnertabSwitchDetail,
  SideloadedAppElements
} from './dev-app-types.js';
import { pollDevAppForegroundAfterHome, pollDevAppForegroundAfterLaunch, pollDevAppForegroundOnce } from './dev-app-foreground-sync.js';
import { rendererError } from '../../modules/utils/logger.js';
import { S } from '@shared/strings/index.js';
import { autoConnectConsoleBeforeLaunch } from './console-auto-connect.js';
import {
  loadAppsAndInputs,
  onAppsAndInputsResolved,
  type AppsAndInputsResult,
  type AppsAndInputsFailure
} from './apps-and-inputs.js';
import {
  RSG_APP_CHANGED_EVENT,
  clearRsgAppInfo,
  getPanelRsgApp,
  isPanelTsAppRunning,
  markRsgAppDetected
} from '../../modules/utils/device-rsg-app.js';

/**
 * Setup sideloaded app display
 * @param {HTMLElement} panel - Device panel
 * @param {Object} api - API adapter
 * @param {Object} elements - UI elements
 * @param {Function} [scheduleAutoScreenshot] - (delayMs?) => void; Launch uses a longer delay than keypress
 * @param {Function} [setDevAppAllowsCapture] - (allowed: boolean) => void; gates Screenshot Capture until dev is foreground
 */
export function setupSideloadedApp(
  panel: DevicePanelRoot,
  api: DevAppApi,
  elements: SideloadedAppElements,
  scheduleAutoScreenshot?: (delayMs?: number) => void,
  setDevAppAllowsCapture?: (allowed: boolean) => void
) {
  const {
    sideloadedAppCard,
    sideloadedAppDetails,
    refreshSideloadedBtn,
    deleteBtn,
    launchSideloadBtn
  } = elements;
  
  /** Name of the dev app currently rendered ('' when the slot is empty) — what a detection is recorded against. */
  let currentAppName = '';

  function renderNoChannel(): void {
    currentAppName = '';
    void clearRsgAppInfo(panel); // empty slot: nothing RSG 2.0 is installed any more
    sideloadedAppCard.style.display = 'block';
    setSafeHTML(sideloadedAppDetails, `<div class="sideloaded-none">${S.devApp.noChannelSideloaded}</div>`);
    if (deleteBtn) deleteBtn.style.display = 'none';
    if (launchSideloadBtn) launchSideloadBtn.style.display = 'none';
    if (setDevAppAllowsCapture) setDevAppAllowsCapture(false);
    panel.dispatchEvent(new CustomEvent('dev-app-sideload-state', { detail: { installed: false } }));
  }

  function renderInstalled(appName: string, version: string): void {
    currentAppName = appName;
    // A record from an earlier package (RDS install or detection) names its app; a different name in the
    // dev slot means that package was replaced outside RDS, so the record is stale (decided against the
    // persisted record, not this tab's stamp — see clearRsgAppInfo).
    void clearRsgAppInfo(panel, appName);
    sideloadedAppCard.style.display = 'block';
    // Two rows, two columns: tile | name over badge | version. Without a badge (a BrightScript app) the
    // tile spans both rows (CSS: .sideloaded-app-grid without .has-rsg).
    setSafeHTML(sideloadedAppDetails, `
      <div class="sideloaded-app-grid">
        <div class="sideloaded-app-icon-wrapper loading motion-keep">
          <img class="sideloaded-app-icon" style="display:none;" alt="">
          <span class="sideloaded-icon-placeholder">${icon('tv', 'icon-lg', 'icon-muted')}</span>
        </div>
        <div class="sideloaded-app-name">${escapeHtml(appName)}</div>
        <span class="rsg-badge" hidden>${icon('code', 'icon-xs')}<span>${S.devApp.rsgBadge}</span></span>
        <div class="sideloaded-app-meta">
          <span>${S.devApp.versionLabel} ${escapeHtml(version)}</span>
        </div>
      </div>
    `);
    syncRsgBadge();

    // Load icon
    const iconImg = sideloadedAppDetails.querySelector('.sideloaded-app-icon');
    const iconPlaceholder = sideloadedAppDetails.querySelector('.sideloaded-icon-placeholder');
    const iconWrapper = sideloadedAppDetails.querySelector('.sideloaded-app-icon-wrapper');

    if (
      iconImg instanceof HTMLImageElement &&
      iconPlaceholder instanceof HTMLElement &&
      iconWrapper instanceof HTMLElement
    ) {
      // No icon (fetch failed, device returned none, or the bytes don't decode): the shimmer stops and
      // the muted TV glyph stays as the tile's empty state — never a broken-image box.
      const showPlaceholder = (): void => {
        iconImg.style.display = 'none';
        iconPlaceholder.style.display = '';
        iconWrapper.classList.remove('loading');
      };
      iconImg.onload = () => {
        iconImg.style.display = 'block';
        iconPlaceholder.style.display = 'none';
        iconWrapper.classList.remove('loading');
      };
      iconImg.onerror = showPlaceholder;
      api.getIcon('dev').then((result: { success?: boolean; dataUrl?: string }) => {
        if (result.success && result.dataUrl) {
          iconImg.src = result.dataUrl; // shimmer keeps running until onload/onerror
        } else {
          showPlaceholder();
        }
      }).catch(showPlaceholder);
    }

    if (deleteBtn) deleteBtn.style.display = 'inline-flex';
    checkIfDevAppActive();
    panel.dispatchEvent(new CustomEvent('dev-app-sideload-state', { detail: { installed: true } }));
  }

  // RSG 2.0 chip beside the app tile: shown when the installed package is an SDK app or a TypeScript app is
  // in the foreground (stamped device state from modules/utils/device-rsg-app.ts, followed via its change
  // event — nothing here re-derives it). The detected project is kept for the decode /
  // rebuild features, not shown on the card.
  function syncRsgBadge(): void {
    const rsgBadge = sideloadedAppDetails.querySelector('.rsg-badge') as HTMLElement | null;
    if (!rsgBadge) return;
    const running = isPanelTsAppRunning(panel);
    const info = getPanelRsgApp(panel);
    // One look whether or not the app is running — the Launch button already says that.
    rsgBadge.hidden = !running && !info;
    rsgBadge.title = S.devApp.rsgBadgePackageTitle;
    rsgBadge.closest('.sideloaded-app-grid')?.classList.toggle('has-rsg', !rsgBadge.hidden);
  }
  panel.addEventListener(RSG_APP_CHANGED_EVENT, () => {
    // A TypeScript app answering on 9999 that RDS has no record of (installed outside RDS, then RDS connected):
    // remember it under the dev app's name so the chip and the TS knob stay after it exits.
    if (isPanelTsAppRunning(panel) && !getPanelRsgApp(panel) && currentAppName) {
      void markRsgAppDetected(panel, currentAppName);
    }
    syncRsgBadge();
  });

  // Single render path for every source — the initial/refresh checks below, or a notification that
  // some OTHER tab (Apps, Remote) triggered a reload of the shared apps+inputs fetch.
  function applyAppsAndInputsResult(result: AppsAndInputsResult | AppsAndInputsFailure): void {
    const devApp = result.success ? result.apps.find((a) => a.id === 'dev') : undefined;
    if (devApp) {
      renderInstalled(devApp.name, devApp.version || S.devApp.unknown);
    } else {
      renderNoChannel();
    }
  }

  // Every result reaches this card through this subscription — whether this card, the Apps tab
  // or the Remote tab triggered the fetch — so one fetch renders once. (Applying the awaited value
  // in `checkSideloadedApp` as well rendered every check twice: two icon fetches, two
  // active-app polls, two sideload-state events.)
  onAppsAndInputsResolved(api, applyAppsAndInputsResult);

  // Check sideloaded app. Joins the Apps tab's `/query/apps` fetch (or triggers it, whichever
  // runs first) via the shared `loadAppsAndInputs` in-flight join instead of firing an independent
  // ECP call — see that function's doc comment for why (both used to race the same device on every
  // connect). `loadAppsAndInputs` reports fetch failures as a result (rendered above as
  // "no channel"); the catch is for a throwing subscriber.
  async function checkSideloadedApp() {
    try {
      await loadAppsAndInputs(api);
    } catch (e) {
      rendererError('Failed to check sideloaded app:', e);
      renderNoChannel();
    }
  }
  
  /**
   * Apply foreground dev-app state when we know a dev channel is sideloaded.
   * Skips when UI shows "no channel" so we do not resurrect Launch incorrectly.
   */
  function applyDevAppForegroundFromActiveQuery(isDevActive: boolean) {
    if (sideloadedAppDetails.querySelector('.sideloaded-none')) return;
    if (getComputedStyle(sideloadedAppCard).display === 'none') return;
    if (launchSideloadBtn) {
      launchSideloadBtn.style.display = isDevActive ? 'none' : 'inline-flex';
    }
    if (setDevAppAllowsCapture) setDevAppAllowsCapture(isDevActive);
  }

  async function checkIfDevAppActive() {
    await pollDevAppForegroundOnce(panel, api);
  }
  
  // Initial check
  checkSideloadedApp();
  
  // Listen for tab switch — re-checks so switching back to this tab catches a sideload/uninstall
  // that happened elsewhere (relay, CLI) while it was in the background.
  panel.addEventListener('innertabswitch', (e: Event) => {
    const ce = e as CustomEvent<InnertabSwitchDetail>;
    if (ce.detail.tab === 'devapp') {
      checkSideloadedApp();
    }
  });
  
  // Listen for Home button press to check if dev app exited. A single immediate query races the
  // device's own state transition — usually wins against a physical device's near-instant LAN
  // ECP response, but an RCE device's extra ports-bridge/HTTPS hop loses that race often enough to
  // leave Launch (Dev App tab and Floating Remote alike) stuck hidden until some unrelated refresh
  // — so this polls a few times instead of checking once (see pollDevAppForegroundAfterHome).
  panel.addEventListener('homePressed', () => {
    void pollDevAppForegroundAfterHome(panel, api);
  });

  /** Periodic device active check: refresh Launch + screenshot gate from /query/active-app */
  panel.addEventListener('dev-app-active-polled', (e: Event) => {
    const ce = e as CustomEvent<{ active: boolean; name?: string | null }>;
    if (!ce.detail || typeof ce.detail.active !== 'boolean') return;
    applyDevAppForegroundFromActiveQuery(ce.detail.active);
    // The dev slot is in front under a name this card does not show: the package was replaced outside RDS (an IDE
    // deploy, `rk dev`, the device's installer page) while this tab sat here — fetch the card again.
    if (ce.detail.active && ce.detail.name && currentAppName && ce.detail.name !== currentAppName) checkSideloadedApp();
  });
  
  if (refreshSideloadedBtn) {
    refreshSideloadedBtn.addEventListener('click', () => checkSideloadedApp());
  }
  
  if (launchSideloadBtn) {
    launchSideloadBtn.addEventListener('click', async () => {
      launchSideloadBtn.disabled = true;
      setSafeHTML(launchSideloadBtn, icon('rocket', 'icon-xs') + ' ' + S.devApp.launching);
      try {
        await autoConnectConsoleBeforeLaunch(panel);
        await api.launch('dev');
        const foreground = await pollDevAppForegroundAfterLaunch(panel, api);
        if (foreground && scheduleAutoScreenshot) {
          scheduleAutoScreenshot(SCREENSHOT_AFTER_LAUNCH_DELAY);
        }
      } catch (e) {
        rendererError('Failed to launch dev app:', e);
      }
      launchSideloadBtn.disabled = false;
      setSafeHTML(launchSideloadBtn, icon('rocket', 'icon-xs') + ' ' + S.devApp.launch);
    });
  }
  
  return {
    checkSideloadedApp,
    checkIfDevAppActive
  };
}
