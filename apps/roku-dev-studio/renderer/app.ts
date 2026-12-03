// Roku Dev Studio - Renderer Process
// Handles device discovery, tab management, and multi-device control

// Import modules
import { DEBUG_RUNTIME_FOCUS_EVENT } from './modules/telnet/telnet-debug-runtimes.js';
import {
  escapeHtml,
  icon,
  animateHeight,
  setSafeHTML,
  setDynamicText,
  setDynamicHTML,
  getStoredPassword,
  setCachedPassword,
  removePassword,
  hydrateSecretCache,
  showStatusMessage,
  showToast,
  setErrorLine,
  DEFAULT_RALE_PORT,
  SCREENSHOT_DEBOUNCE_DELAY,
  CONNECTION_CHECK_INTERVAL,
  loadPersistedAppSettings,
  KEYBOARD_REMOTE_SHORTCUTS_ENABLED,
  AUTO_CONNECT_LAST_DEVICE_ENABLED,
  AUTO_SCAN_TRIGGERS,
  REMEMBER_SIDEBAR_TOGGLE,
  NETWORK_INSPECTOR_ENABLED,
  TRY_DEMO_APP_ENABLED,
  QUERY_ENDPOINTS
} from './modules/index.js';
import { attachInstantTooltips } from './modules/utils/instant-tooltip.js';
import { wirePrivacyModeButtons } from './modules/utils/privacy-mode-button.js';
import { bindPanelDevice, DEBUGGER_ENABLED_CHANGED_EVENT, TS_DEBUGGER_ENABLED_CHANGED_EVENT } from './modules/utils/device-debugger-flag.js';
import { debugEventTargetsDevice } from '@shared/ipc/debug-telnet-connection-id.js';
import { bindRsgAppPanel, RSG_APP_CHANGED_EVENT } from './modules/utils/device-rsg-app.js';
import { isRsgManifest, toRsgAppSnapshot, type RsgAppInfo, type RsgAppSnapshot } from '@shared/platform/rsg-app-info.js';
import { shouldAutoScan, groupAutoScanReasons, type AutoScanReason } from '@shared/auto-scan-policy.js';
import {
  openTryDemoAppModal,
  type TryDemoAppDeviceOption
} from './components/try-demo-app/try-demo-app-modal.js';
import { errMessage } from '@shared/platform/err-util.js';
import { deviceKey } from '@shared/platform/device-identity.js';
import { singleFlight } from '@shared/platform/single-flight.js';
import { RememberedDeviceStore } from '@shared/auto-connect-store.js';
import { S, applyI18n, setLocale } from '@shared/strings/index.js';
import { applyLocalePreference } from './modules/utils/locale-live.js';
import { devLog } from './modules/utils/dev-log.js';
import { makeAppIdDragSource } from './modules/utils/app-id-drag-drop.js';
import { rendererWarn, rendererError } from './modules/utils/logger.js';
import {
  runTelnetSystemCommandSession,
  type TelnetSystemRunApi
} from './modules/utils/telnet-system-command-run.js';
import { initDeeplinkMediaTypes } from './modules/deeplink/deeplink-media-types.js';
import { initDeeplinkPresets } from './modules/deeplink/deeplink-presets.js';
import { setupDeepLinkPanel } from './modules/deeplink/deeplink-panel.js';
import {
  prepareModalOpenOrigin,
  playModalOpenMotion,
  closeModalWithOriginMotion,
  openModalOverlayActiveFromOpener
} from './modules/utils/modal-origin-motion.js';
import { attachBackdropClickToClose, attachEscToClose, hasOpenEscapeLayer } from './modules/utils/modal-backdrop-click.js';
import { confirmModal } from './modules/utils/confirm-modal.js';
import { scrollBehavior } from './modules/utils/dom.js';
import { installCrashCapture } from './modules/errors/install.js';
import { wireHelpSettingsLinks } from './modules/utils/help-settings-link.js';
import { resolveRokuKeyFromEvent } from './modules/utils/keyboard-remote-keymap.js';
import { setupTelnet } from './modules/telnet/telnet-console-panel.js';
import { buildFindBarElement, createFindBar, bindFindShortcut } from './modules/ui/find-bar.js';
import { makeCenteredSearchResizable } from './modules/ui/header-search-resize.js';
import { searchWidthKey } from './modules/ui/search-storage-keys.js';
import { notifyPanelsPasswordUpdated } from './modules/ui/password-update-registry.js';
import { setupQueries as setupQueriesComponent } from './components/queries/index.js';
import { setupInspector as setupInspectorComponent } from './components/inspector/index.js';
import { setupDevApp as setupDevAppComponent } from './components/dev-app/index.js';
import { isLocalDevice, isRemoteDevice, isRceDevice } from './components/dev-app/dev-app-types.js';
import { mountDevAuthRow } from './components/dev-app/dev-auth-row.js';
import {
  loadAppsAndInputs,
  onAppsAndInputsResolved,
  type AppsAndInputsResult,
  type AppsAndInputsFailure
} from './components/dev-app/apps-and-inputs.js';
import { setupActionScripts as setupActionScriptsComponent } from './components/action-scripts/index.js';
import {
  setupNetworkTab,
  initNetworkInspectorBridge
} from './components/network-inspector/network-tab.js';
import { setupRemoteTabMetrics } from './components/dev-app/device-metrics.js';
import { requestActiveAppNow } from './components/dev-app/active-app-poller.js';
import { isPerfChartId } from './components/dev-app/perf-chart-ids.js';
import { wireRemoteTabSendText, wireRemoteTabKeyButtons } from './components/dev-app/quick-remote.js';
import { openRceStartDeviceModal } from './modules/rce/rce-start-device-modal.js';
import { parseRceUtcTimestamp, bucketRceUsageByLocalDay } from './modules/rce/rce-time.js';
import { dispatchDevAppForegroundFromActiveAppXml } from './components/dev-app/dev-app-foreground-sync.js';
import { registerKeyboardRemoteAutoScreenshotRemote, scheduleKeyboardRemoteAutoScreenshotForActiveInnerTab } from './modules/utils/keyboard-remote-auto-screenshot-registry.js';
import { registerPanelApi, getPanelApi } from './modules/device-api/panel-api-registry.js';
import { onAppSettingsChanged } from './modules/utils/app-settings-change-bus.js';
import {
  mountFloatingRemote,
  refreshFloatingRemote,
  isFloatingRemoteVisible,
  releaseFloatingRemoteVideoForPanel,
  syncToggleButtonsState as syncFloatingRemoteToggleButtons
} from './components/floating-remote/floating-remote.js';
import {
  pushMcpBridgeState,
  setFocusedDevice,
  registerMcpConnectResolver,
  onMcpAgentAction,
  ensureMcpStoredPasswordBridge,
  ensureMcpAgentScreenshotBridge
} from './modules/mcp-bridge-client.js';
import { peekAppConnector } from './modules/app-connector/index.js';
import { mountUpdateNotification } from './components/modals/update-notification.js';
import { initToolRequestsNotice } from './components/modals/tool-requests-notice.js';
import { setupWelcomeFeatureModals } from './components/modals/welcome-feature-modal.js';
import { setupMainWindowFileDropZone } from './modules/utils/main-window-file-drop.js';

// Per-device-panel expando hooks set up by the responsive-header measurer and read on
// live rename / tab-close teardown. Declared here so TypeScript recognizes them on the
// panel elements (they're intentionally attached to the DOM node, not tracked in a map).
declare global {
  interface HTMLElement {
    _headerResponsiveRemeasure?: () => void;
    _headerResponsiveCleanup?: () => void;
  }
}

// ============================================
// Developer Mode - Conditional Logging
// ============================================
// `devLog` and its Developer-Mode / RDS_DEBUG gating live in the shared dev-log module, which
// routes through the shared logger and self-initializes from the preload bridge on import (it
// subscribes to developer-mode changes and reads the RDS_DEBUG flag itself).

// ============================================
// Privacy Mode - Mask IPs and Serial Numbers
// ============================================

let privacyModeEnabled = false;

// Apply privacy mode to the document
function applyPrivacyMode(enabled) {
  privacyModeEnabled = enabled;
  if (enabled) {
    document.body.classList.add('privacy-mode');
  } else {
    document.body.classList.remove('privacy-mode');
  }
}

// Initialize privacy mode on load
async function initPrivacyMode() {
  try {
    const result = await window.roku.getPrivacyMode();
    applyPrivacyMode(result.enabled);
  } catch (e) {
    // Privacy mode not available, keep disabled
  }
  
  // Listen for changes from the File menu
  window.roku.onPrivacyModeChanged((enabled) => {
    applyPrivacyMode(enabled);
  });
  // Title-bar eye button: visible only while on, one click turns it off everywhere.
  wirePrivacyModeButtons(() => window.roku.setPrivacyMode(false));
}

// Live language switch: main broadcasts the new preference; the shared `applyLocalePreference`
// re-resolves it against this window's OS locale, repoints the catalog, retranslates the static
// shell (applyI18n), re-renders the sidebar (`afterApply` = renderDeviceList), then sweeps the
// retranslate registries (registered modals + every device panel's imperative surfaces). No reload,
// no lost state; the panel sweep runs after applyI18n so it repairs any clobbered placeholders.
function initLocaleLiveSwitch(afterApply?: () => void) {
  if (!window.roku || typeof window.roku.onLocaleChanged !== 'function') return;
  window.roku.onLocaleChanged((pref: string) => applyLocalePreference(pref, afterApply));
}

// Wrap everything in try-catch to catch any errors
try {

// ============================================
// State Management
// ============================================

const state = {
  devices: new Map(), // deviceId (serial or ip) -> device info
  connectedDevices: new Map(), // ip -> { device, tabId, locationId? }
  activeTabId: null,
  isScanning: false,
  /** Main's verdict on this machine's local network access (main/lan-health.ts); null until first read. */
  lanHealth: null as null | { blocked: boolean; confidence: 'certain' | 'likely' | null; code: string | null; since: number | null; platform: string },
  // Remote Locations
  remoteLocations: new Map(), // locationId -> { id, name, host, port, serverUrl, status, devices: Map }
  scanningLocations: new Set(), // locationIds currently being scanned
  collapsedLocations: new Set() // locationIds that are collapsed in sidebar
};

// This machine refusing local network access to the app (main/lan-health.ts): a pinned card at the top of the
// Local list says so and points at the fix; the "No devices found" copy is suppressed meanwhile. Platform copy
// is chosen here and stamped as the element's data-i18n key, so a live locale switch retranslates it correctly.
type LanHealthState = NonNullable<typeof state.lanHealth>;
function applyLanHealth(raw: unknown) {
  const prev = state.lanHealth;
  state.lanHealth = raw && typeof raw === 'object' ? (raw as LanHealthState) : null;
  const card = document.getElementById('lanBlockedCard');
  if (!card) return;
  const blocked = state.lanHealth?.blocked === true;
  if (blocked && state.lanHealth) {
    const os = state.lanHealth.platform === 'darwin' ? 'Mac' : state.lanHealth.platform === 'win32' ? 'Win' : 'Linux';
    const texts = S.app as unknown as Record<string, string>;
    const stamp = (id: string, key: string) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.dataset.i18n = `app.${key}`;
      el.textContent = texts[key] ?? el.textContent;
    };
    stamp('lanBlockedTitle', state.lanHealth.confidence === 'likely' ? 'lanBlockedTitleLikely' : 'lanBlockedTitle');
    stamp('lanBlockedBody', `lanBlockedBody${os}`);
    stamp('lanBlockedOpen', `lanBlockedOpen${os}`);
  }
  card.hidden = !blocked;
  if (prev?.blocked !== blocked && (blocked || prev)) {
    showToast(blocked ? S.app.lanBlockedToast : S.app.lanRestoredToast, blocked ? 'error' : 'success');
  }
  renderDeviceList();
}

function initLanHealth() {
  if (!window.roku || typeof window.roku.onLanHealthChanged !== 'function') return;
  document.getElementById('lanBlockedOpen')?.addEventListener('click', () => {
    void window.roku.openLanSettings();
  });
  document.getElementById('lanBlockedRetry')?.addEventListener('click', () => {
    void startScan(); // a fresh scan + its reachability results clear the verdict on the first LAN success
  });
  window.roku.onLanHealthChanged(applyLanHealth);
  void window.roku.getLanHealth().then(applyLanHealth).catch(() => {});
  // Dev / live-check hook: drive the card without a real block (`window.__rdsLanHealth({ blocked: true, … })`).
  (window as unknown as { __rdsLanHealth?: (s: unknown) => void }).__rdsLanHealth = applyLanHealth;
}


/** Per device tab panel: Network Inspector UI controller. */
const networkTabControllers = new Map();
/** Tell every Network Inspector tab whether more than one device tab is open, so a tab only uses its
 *  permissive single-device discovery fallback when it's the sole device (prevents cross-claiming
 *  another device's captured traffic). Call whenever a device tab is added or removed. */
function syncNetworkTabMultiDevice(): void {
  const multi = networkTabControllers.size > 1;
  for (const ctrl of networkTabControllers.values()) ctrl.setMultiDevice?.(multi);
}
/** Serial numbers currently seen on the hotspot (local devices only). */
const hotspotSerialsActive = new Set<string>();
const hotspotSerialIps = new Map<string, string>();
/**
 * Tab ids whose Network tab has already been revealed because the MITM proxy is active. The
 * proxy captures dev-channel HTTPS for any reachable device (no hotspot required), so on a shared
 * Wi-Fi the tab must be shown even though the device was never discovered on a hotspot subnet.
 */
const mitmRevealedTabIds = new Set<string>();
let lastNiAutoDisabledToast = '';

function hideAllNetworkTabsForDisable(): void {
  hotspotSerialsActive.clear();
  hotspotSerialIps.clear();
  mitmRevealedTabIds.clear();
  for (const ctrl of networkTabControllers.values()) {
    ctrl.setVisible(false);
    ctrl.setHotspotIp(null);
  }
}

/** Reveal the Network tab for every connected local device when the MITM proxy is active. */
function revealLocalNetworkTabsForMitm(): void {
  if (!NETWORK_INSPECTOR_ENABLED) return;
  for (const conn of state.connectedDevices.values()) {
    if (conn.isRemote) continue;
    if (mitmRevealedTabIds.has(conn.tabId)) continue;
    const ctrl = networkTabControllers.get(conn.tabId);
    if (!ctrl) continue;
    mitmRevealedTabIds.add(conn.tabId);
    const ip = typeof conn.device.ip === 'string' ? conn.device.ip.trim() : '';
    ctrl.setVisible(true);
    if (ip) {
      ctrl.setHotspotIp(ip);
      ctrl.setDeviceIp(ip);
      void loadNetworkTabBufferedEvents(ip, ctrl);
    }
  }
}

function applyNetworkTabForSerial(serial: string, hotspotIp: string | null, visible: boolean): void {
  if (!serial) return;
  for (const conn of state.connectedDevices.values()) {
    if (conn.isRemote) continue;
    const devSerial =
      typeof conn.device.serialNumber === 'string' ? conn.device.serialNumber.trim() : '';
    if (devSerial !== serial) continue;
    const ctrl = networkTabControllers.get(conn.tabId);
    if (ctrl) {
      ctrl.setVisible(visible && NETWORK_INSPECTOR_ENABLED);
      ctrl.setHotspotIp(hotspotIp);
      if (hotspotIp) ctrl.setDeviceIp(hotspotIp);
      if (visible && hotspotIp) void loadNetworkTabBufferedEvents(hotspotIp, ctrl);
    }
  }
}

function syncNetworkTabsForLocalDevice(device: {
  ip?: string;
  serialNumber?: string;
}): void {
  if (!NETWORK_INSPECTOR_ENABLED) return;
  const serial = typeof device.serialNumber === 'string' ? device.serialNumber.trim() : '';
  const ip = typeof device.ip === 'string' ? device.ip.trim() : '';
  if (!ip) return;
  for (const conn of state.connectedDevices.values()) {
    if (conn.isRemote) continue;
    const devSerial =
      typeof conn.device.serialNumber === 'string' ? conn.device.serialNumber.trim() : '';
    const sameDevice =
      (serial && devSerial === serial) ||
      conn.device.ip === ip ||
      (devSerial && hotspotSerialIps.get(devSerial) === ip);
    if (!sameDevice) continue;
    conn.device.ip = ip;
    Object.assign(conn.device, device);
    const ctrl = networkTabControllers.get(conn.tabId);
    if (!ctrl) continue;
    if (serial) {
      hotspotSerialsActive.add(serial);
      hotspotSerialIps.set(serial, ip);
    }
    if (/^192\.168\.2\.\d{1,3}$/.test(ip)) {
      ctrl.setVisible(true);
      ctrl.setHotspotIp(ip);
      ctrl.setDeviceIp(ip);
      void loadNetworkTabBufferedEvents(ip, ctrl);
    }
  }
}

function reconcileConnectedDeviceIp(
  oldIp: string,
  device: { ip: string; serialNumber?: string; deviceName?: string; modelName?: string }
): void {
  const newIp = device.ip?.trim();
  if (!newIp || !oldIp || oldIp === newIp) return;
  const connection = state.connectedDevices.get(oldIp);
  if (!connection || connection.isRemote) return;

  state.connectedDevices.delete(oldIp);
  state.connectedDevices.set(newIp, connection);
  connection.device = { ...connection.device, ...device, ip: newIp };

  const panel = document.getElementById(connection.tabId);
  if (panel) {
    setDynamicText(panel.querySelector('.device-ip'), newIp);
  }

  const ctrl = networkTabControllers.get(connection.tabId);
  if (ctrl) {
    ctrl.setDeviceIp(newIp);
    if (/^192\.168\.2\.\d{1,3}$/.test(newIp)) {
      ctrl.setHotspotIp(newIp);
      ctrl.setVisible(true);
      void loadNetworkTabBufferedEvents(newIp, ctrl);
    }
  }

  const serial =
    typeof device.serialNumber === 'string' ? device.serialNumber.trim() : '';
  if (serial) {
    hotspotSerialIps.set(serial, newIp);
    hotspotSerialsActive.add(serial);
  }
}

function refreshAllNetworkTabVisibility(): void {
  // Setting toggled off at runtime: hide every Network tab (and switch any panel
  // showing it back to Remote). Without this the tab lingers after the user
  // disables the inspector. Re-enabling re-reveals via the status/MITM listeners.
  if (!NETWORK_INSPECTOR_ENABLED) {
    hideAllNetworkTabsForDisable();
    return;
  }
  for (const serial of hotspotSerialsActive) {
    applyNetworkTabForSerial(serial, hotspotSerialIps.get(serial) || null, true);
  }
}

async function syncNetworkTabForConnectedDevice(
  tabId: string,
  device: { ip: string; serialNumber?: string },
  networkCtrl: ReturnType<typeof setupNetworkTab>,
  api: any
): Promise<void> {
  if (!NETWORK_INSPECTOR_ENABLED || typeof api?.networkStatus !== 'function') return;
  try {
    const res = await api.networkStatus();
    const status = res?.status as
      | {
          connectedClients?: Array<{ ip?: string; serialNumber?: string }>;
          mitmActive?: boolean;
          mitmEnabled?: boolean;
        }
      | undefined;
    const clients = status?.connectedClients || [];
    const serial = typeof device.serialNumber === 'string' ? device.serialNumber.trim() : '';
    const match = clients.find(
      (c) =>
        (serial && c.serialNumber === serial) ||
        (c.ip && device.ip && c.ip === device.ip)
    );
    if (match?.ip) {
      hotspotSerialsActive.add(serial || match.ip);
      hotspotSerialIps.set(serial || match.ip, match.ip);
      networkCtrl.setVisible(true);
      networkCtrl.setHotspotIp(match.ip);
      void loadNetworkTabBufferedEvents(match.ip, networkCtrl);
      return;
    }
    // macOS Internet Sharing default — show tab when already on hotspot range. Local-only
    // heuristic: a remote server's own hotspot/shared-connection range isn't assumed to fall
    // in this block, so remote devices rely on the connectedClients match above instead.
    if (!api?.isRemote && /^192\.168\.2\.\d{1,3}$/.test(device.ip)) {
      if (serial) {
        hotspotSerialsActive.add(serial);
        hotspotSerialIps.set(serial, device.ip);
      }
      networkCtrl.setVisible(true);
      networkCtrl.setHotspotIp(device.ip);
      void loadNetworkTabBufferedEvents(device.ip, networkCtrl);
      return;
    }
    // Shared Wi-Fi (no hotspot): the MITM proxy still records dev-channel HTTPS for any reachable
    // device, so reveal the tab whenever the proxy is active/enabled even though this device was
    // never discovered on a hotspot subnet. Watch the device's own IP.
    if ((status?.mitmActive || status?.mitmEnabled) && device.ip) {
      mitmRevealedTabIds.add(tabId);
      networkCtrl.setVisible(true);
      networkCtrl.setHotspotIp(device.ip);
      void loadNetworkTabBufferedEvents(device.ip, networkCtrl);
    }
  } catch (e) {
    devLog('[Network Inspector] status sync failed:', e);
  }
}

async function loadNetworkTabBufferedEvents(
  deviceIp: string,
  networkCtrl: ReturnType<typeof setupNetworkTab>
): Promise<void> {
  if (!window.roku?.networkInspectorGetEvents) return;
  try {
    const res = await window.roku.networkInspectorGetEvents(deviceIp, 500);
    if (res?.success && Array.isArray(res.events) && res.events.length > 0) {
      networkCtrl.loadBufferedEvents(res.events);
    }
  } catch {
    /* ignore */
  }
}

function setupNetworkInspectorListeners(): void {
  initNetworkInspectorBridge({
    onDeviceDiscovered: (device) => {
      if (!NETWORK_INSPECTOR_ENABLED) return;
      addDiscoveredDevice(device);
      syncNetworkTabsForLocalDevice(device as { ip?: string; serialNumber?: string });
    },
    onDeviceJoined: (payload) => {
      if (!NETWORK_INSPECTOR_ENABLED) return;
      const serial = payload.serialNumber?.trim();
      const ip = payload.ip?.trim();
      if (!serial || !ip) return;
      hotspotSerialsActive.add(serial);
      hotspotSerialIps.set(serial, ip);
      applyNetworkTabForSerial(serial, ip, true);
    },
    onDeviceLeft: (payload) => {
      const serial = payload.serialNumber?.trim();
      if (!serial) return;
      hotspotSerialsActive.delete(serial);
      hotspotSerialIps.delete(serial);
      applyNetworkTabForSerial(serial, null, false);
    },
    onClientsCleared: (payload) => {
      const pushIsRemote = !!payload?.isRemote;
      const pushServerUrl = payload?.serverUrl ?? null;
      // hotspotSerialsActive/hotspotSerialIps track this machine's own shared-connection clients
      // only — a remote server clearing its clients says nothing about the local hotspot.
      if (!pushIsRemote) {
        hotspotSerialsActive.clear();
        hotspotSerialIps.clear();
      }
      for (const ctrl of networkTabControllers.values()) {
        if (ctrl.isRemote !== pushIsRemote) continue;
        if (pushIsRemote && ctrl.serverUrl !== pushServerUrl) continue;
        ctrl.setVisible(false);
        ctrl.setHotspotIp(null);
        ctrl.clearEvents();
      }
    },
    onStatus: (status) => {
      const s = status as {
        enabled?: boolean;
        packetsCaptured?: number;
        captureActive?: boolean;
        hotspotInterfaceDetected?: boolean;
        lastError?: string;
        captureInterface?: string;
        connectedClients?: Array<{ ip?: string; serialNumber?: string }>;
        eventsBuffered?: number;
        mitmActive?: boolean;
        mitmEnabled?: boolean;
        // Readiness + structured remediation — forwarded so each tab's blocked
        // state renders the main-process prerequisite steps instead of going
        // stale until a manual status refresh.
        platform?: string;
        captureToolAvailable?: boolean;
        bpfCaptureAvailable?: boolean;
        bpfLaunchDaemonInstalled?: boolean;
        mitmListenAddress?: string;
        mitmLastError?: string;
        mitmTransactions?: number;
        prerequisites?: Array<{
          ok: boolean;
          code: string;
          title: string;
          message: string;
          remediation: string[];
          docsPath?: string;
          persistentFixInstalled?: boolean;
        }>;
        // Present only on a push relayed from a remote server (see
        // createSseRelay/networkStreamRelay in main/ipc/remote-handlers.ts).
        isRemote?: boolean;
        serverUrl?: string;
      };
      const pushIsRemote = !!s.isRemote;
      const pushServerUrl = s.serverUrl ?? null;

      // Everything below this point except the final per-controller loop is about THIS machine's
      // own hotspot/shared-connection + toast state — a remote server's status says nothing about
      // that, so none of it applies to a remote-origin push.
      if (!pushIsRemote) {
        const autoDisabledMessage =
          s.enabled === false && typeof s.lastError === 'string' && /^Network Inspector disabled:/i.test(s.lastError)
            ? s.lastError
            : '';
        if (autoDisabledMessage) {
          if (autoDisabledMessage !== lastNiAutoDisabledToast) {
            showToast(autoDisabledMessage, 'error');
            lastNiAutoDisabledToast = autoDisabledMessage;
          }
          hideAllNetworkTabsForDisable();
        } else if (s.enabled !== false) {
          lastNiAutoDisabledToast = '';
        }

        const clients = s.connectedClients || [];
        if (s.enabled !== false) {
          for (const client of clients) {
            if (client.serialNumber && client.ip) {
              hotspotSerialIps.set(client.serialNumber.trim(), client.ip.trim());
              hotspotSerialsActive.add(client.serialNumber.trim());
              applyNetworkTabForSerial(client.serialNumber.trim(), client.ip.trim(), true);
            }
          }
        }
        // Shared Wi-Fi (no hotspot): reveal connected local devices' Network tabs once the proxy is
        // active, since they won't appear in connectedClients (that list comes from hotspot scans).
        if (s.enabled !== false && (s.mitmActive || s.mitmEnabled)) revealLocalNetworkTabsForMitm();
      }
      for (const ctrl of networkTabControllers.values()) {
        if (ctrl.isRemote !== pushIsRemote) continue;
        if (pushIsRemote && ctrl.serverUrl !== pushServerUrl) continue;
        ctrl.setCaptureStatus(s);
      }
    },
    onCaptureEvents: (events) => {
      if (!NETWORK_INSPECTOR_ENABLED || !Array.isArray(events) || events.length === 0) return;
      // Every event in one push shares an origin (one SSE connection == one server), so the first
      // element's tag is enough to route the whole batch to the right controllers.
      const firstTag = events[0] as unknown as { isRemote?: boolean; serverUrl?: string };
      const pushIsRemote = !!firstTag?.isRemote;
      const pushServerUrl = firstTag?.serverUrl ?? null;
      for (const ctrl of networkTabControllers.values()) {
        if (ctrl.isRemote !== pushIsRemote) continue;
        if (pushIsRemote && ctrl.serverUrl !== pushServerUrl) continue;
        ctrl.appendEvents(events);
      }
    }
  });
}

/**
 * Snapshot connectedDevices and push to the MCP bridge so external agents can
 * call `list_devices`. Called on every connect / disconnect / activate-tab.
 * Cheap (small list); idempotent — main just overwrites its cache.
 */
type DeviceSnap = {
  ip: string | null;
  serial: string | null;
  modelName: string | null;
  modelNumber: string | null;
  friendlyDeviceName: string | null;
  softwareVersion: string | null;
  source: 'local' | 'remote' | 'rce';
  remoteLocationId: string | null;
  isTabFocused: boolean;
  isTabOpen: boolean;
  isReachable: boolean;
  rsg2: boolean;
  // Present only when known — see shared/mcp-bridge-state.ts.
  rsgApp?: RsgAppSnapshot | null;
  tsRunning?: boolean;
  debuggerEnabled?: boolean;
  tsDebuggerEnabled?: boolean;
  tsDebuggerSupported?: boolean;
};

function snapDevice(
  dev: Record<string, unknown>,
  extras: {
    source: 'local' | 'remote' | 'rce';
    isTabOpen: boolean;
    isTabFocused: boolean;
    isReachable: boolean;
    remoteLocationId: string | null;
    /** Relay tabs: the api adapter's capability flag; local/RCE always support a TS session. */
    tsDebuggerSupported?: boolean;
  }
): DeviceSnap {
  return {
    ip: typeof dev.ip === 'string' ? dev.ip : null,
    serial:
      typeof dev.serialNumber === 'string'
        ? dev.serialNumber
        : typeof dev.serial === 'string'
          ? dev.serial
          : null,
    modelName: typeof dev.modelName === 'string' ? dev.modelName : null,
    modelNumber: typeof dev.modelNumber === 'string' ? dev.modelNumber : null,
    friendlyDeviceName:
      typeof dev.userDeviceName === 'string'
        ? dev.userDeviceName
        : typeof dev.friendlyDeviceName === 'string'
          ? dev.friendlyDeviceName
          : typeof dev.deviceName === 'string'
            ? dev.deviceName
            : null,
    softwareVersion: typeof dev.softwareVersion === 'string' ? dev.softwareVersion : null,
    source: extras.source,
    remoteLocationId: extras.remoteLocationId,
    isTabFocused: extras.isTabFocused,
    isTabOpen: extras.isTabOpen,
    isReachable: extras.isReachable,
    // RSG 2.0 (TypeScript/Hermes) app on this device — the live 9999 probe (local) OR the persisted
    // install manifest (`ts_path`/`rsg_version`, works local + remote). Both are stamped on this same
    // device object by device-rsg-app.ts. Discovered-not-connected devices have neither → false.
    rsg2: dev.tsAppRunning === true || isRsgManifest((dev.rsgApp as Parameters<typeof isRsgManifest>[0]) ?? undefined),
    // Lean on purpose (token budget): a field appears only when the fact is known. `rsgApp` is the record
    // device-rsg-app.ts stamps (null = known BrightScript-only package); the two debugger flags are stamped by
    // device-debugger-flag.ts; `tsDebuggerSupported` appears only when FALSE (an old relay), since every other
    // connection can host a TS session.
    ...(dev.rsgApp === null
      ? { rsgApp: null }
      : dev.rsgApp && typeof dev.rsgApp === 'object'
        ? { rsgApp: toRsgAppSnapshot(dev.rsgApp as RsgAppInfo) }
        : {}),
    ...(typeof dev.tsAppRunning === 'boolean' ? { tsRunning: dev.tsAppRunning } : {}),
    ...(typeof dev.debuggerEnabled === 'boolean' ? { debuggerEnabled: dev.debuggerEnabled } : {}),
    ...(typeof dev.tsDebuggerEnabled === 'boolean' ? { tsDebuggerEnabled: dev.tsDebuggerEnabled } : {}),
    ...(extras.tsDebuggerSupported === false ? { tsDebuggerSupported: false } : {})
  };
}

function pushDeviceListToMcpBridge(): void {
  try {
    const activeTabId = state.activeTabId;

    // Build connected list first, and track which ip/locationId:ip pairs are
    // already connected so we don't duplicate them in `knownDevices`.
    const connected: DeviceSnap[] = [];
    const connectedKeys = new Set<string>();
    state.connectedDevices.forEach((conn: Record<string, unknown>, key: string) => {
      const dev = (conn?.device as Record<string, unknown>) || {};
      // RCE connections also set `isRemote: true` (they're not "this machine" either), so RCE
      // must be checked before the generic remote fallback — see dev-app-types.ts's isRceDevice.
      const source: DeviceSnap['source'] = isRceDevice(conn) ? 'rce' : conn?.isRemote ? 'remote' : 'local';
      const locId = typeof conn?.locationId === 'string' ? (conn.locationId as string) : null;
      // Same rule as createApiAdapter's `tsDebuggerSupported`: a relay tab can host a TS session only when
      // its location's /capabilities advertised `tsDebugger`; local and RCE tabs always can.
      const relayCaps = source === 'remote' && locId ? (state.remoteLocations.get(locId)?.capabilities as Record<string, unknown> | null | undefined) : null;
      connected.push(
        snapDevice(dev, {
          source,
          remoteLocationId: locId,
          isTabOpen: true,
          // Undefined (no reachability check has run for this tab yet) reads as reachable —
          // only an explicit failed check should block a live command.
          isReachable: conn?.isReachable !== false,
          isTabFocused: typeof conn?.tabId === 'string' && conn.tabId === activeTabId,
          tsDebuggerSupported: source !== 'remote' || relayCaps?.['tsDebugger'] === true
        })
      );
      connectedKeys.add(key);
    });

    // Expand with discovered-on-LAN and remote-location devices the user
    // hasn't connected yet. The agent can target these via `connect_device`
    // or per-call overrides.
    const known: DeviceSnap[] = [...connected];

    state.devices.forEach((dev: Record<string, unknown>) => {
      const ip = typeof dev.ip === 'string' ? (dev.ip as string) : null;
      if (!ip) return;
      if (connectedKeys.has(ip)) return;
      known.push(
        snapDevice(dev, {
          source: 'local',
          remoteLocationId: null,
          isTabOpen: false,
          isReachable: false,
          isTabFocused: false
        })
      );
    });

    state.remoteLocations.forEach((loc: Record<string, unknown>, locId: string) => {
      const devices = loc?.devices;
      if (!(devices instanceof Map)) return;
      const source: DeviceSnap['source'] = isRceDevice(loc) ? 'rce' : 'remote';
      devices.forEach((dev: Record<string, unknown>) => {
        const ip = typeof dev.ip === 'string' ? (dev.ip as string) : null;
        if (!ip) return;
        const key = `${locId}:${ip}`;
        if (connectedKeys.has(key)) return;
        known.push(
          snapDevice(dev, {
            source,
            remoteLocationId: locId,
            isTabOpen: false,
            isReachable: false,
            isTabFocused: false
          })
        );
      });
    });

    const focused = connected.find((d) => d.isTabFocused) || null;

    // Let the bridge client know which device is focused so untargeted tool
    // calls fall back to it.
    setFocusedDevice(focused ? { serial: focused.serial, ip: focused.ip } : null);

    pushMcpBridgeState({
      knownDevices: known,
      selectedDevice: focused
        ? {
            ip: focused.ip,
            serial: focused.serial,
            modelName: focused.modelName,
            modelNumber: focused.modelNumber,
            friendlyDeviceName: focused.friendlyDeviceName,
            softwareVersion: focused.softwareVersion,
            source: focused.source,
            remoteLocationId: focused.remoteLocationId,
            isTabFocused: true,
            isTabOpen: true,
            isReachable: focused.isReachable,
            rsg2: focused.rsg2,
            rsgApp: focused.rsgApp,
            tsRunning: focused.tsRunning,
            debuggerEnabled: focused.debuggerEnabled,
            tsDebuggerEnabled: focused.tsDebuggerEnabled,
            tsDebuggerSupported: focused.tsDebuggerSupported
          }
        : null
    });
  } catch (e) {
    rendererWarn('[mcp-bridge] could not push device list', e);
  }
}

/**
 * Register an MCP bridge resolver that opens a device tab on agent request. Called once at boot.
 * Looks up the target in `state.devices` (local), then `state.remoteLocations` (RDS Relay AND
 * RCE — both live in the same map, discriminated by `isRceDevice(loc)`), and delegates to the
 * existing connect flows.
 *
 * Deliberately does NOT connect a device that isn't actually reachable right now: local requires
 * the device to be in the current scan cache, RDS Relay/RCE both require their location to be
 * `online` (the relay server / RCE account actually reachable), and RCE additionally requires the
 * device to already be `running` — this resolver never starts one. Starting an RCE instance is a
 * deliberate, possibly-costly action; an agent calling connect_device shouldn't trigger it as a
 * side effect of "connect me to this device."
 */
function registerMcpConnectFlow(): void {
  registerMcpConnectResolver(async (target) => {
    const wantIp = target.ip || '';
    const wantSerial = target.serial || '';
    const label = wantSerial || wantIp;

    // Already connected? Short-circuit with the existing tab — covers local, RDS Relay, and RCE
    // alike, since state.connectedDevices doesn't need a kind check here.
    for (const conn of state.connectedDevices.values()) {
      const dev = (conn as { device?: Record<string, unknown> })?.device || {};
      const devIp = typeof dev.ip === 'string' ? dev.ip : '';
      const devSerial =
        typeof dev.serialNumber === 'string' ? dev.serialNumber : typeof dev.serial === 'string' ? dev.serial : '';
      if ((wantIp && devIp === wantIp) || (wantSerial && devSerial === wantSerial)) {
        return { ok: true, device: { ip: devIp || null, serial: devSerial || null } };
      }
    }

    // Local scan cache — only connect if the device is actually discoverable right now.
    for (const dev of state.devices.values()) {
      const d = dev as Record<string, unknown>;
      const devIp = typeof d.ip === 'string' ? d.ip : '';
      const devSerial =
        typeof d.serialNumber === 'string' ? d.serialNumber : typeof d.serial === 'string' ? d.serial : '';
      if ((wantIp && devIp === wantIp) || (wantSerial && devSerial === wantSerial)) {
        try {
          await connectDevice(d);
          return { ok: true, device: { ip: devIp || null, serial: devSerial || null } };
        } catch (e) {
          return { ok: false, error: e instanceof Error ? e.message : String(e) };
        }
      }
    }

    // RDS Relay (remote) and RCE locations share `state.remoteLocations`.
    for (const [locationId, loc] of state.remoteLocations) {
      for (const dev of loc.devices.values()) {
        const d = dev as Record<string, unknown>;
        const devIp = typeof d.ip === 'string' ? d.ip : '';
        const devSerial =
          typeof d.serialNumber === 'string' ? d.serialNumber : typeof d.serial === 'string' ? d.serial : '';
        if (!((wantIp && devIp === wantIp) || (wantSerial && devSerial === wantSerial))) continue;

        if (loc.status !== 'online') {
          return {
            ok: false,
            error: `"${label}" belongs to the "${loc.name}" location, which isn't currently connected. Reconnect that RDS Relay/RCE location in Roku Dev Studio, then call connect_device again.`
          };
        }
        if (isRceDevice(loc)) {
          if (d.status !== 'running') {
            return {
              ok: false,
              error: `RCE device "${label}" is not started. connect_device will not start an RCE device on your behalf — start it from Roku Dev Studio first, then call connect_device again.`
            };
          }
          await connectRceDevice(dev, locationId);
          if (!state.connectedDevices.has(`${locationId}:${devIp}`)) {
            return { ok: false, error: `RCE device "${label}" could not be connected — it may have just stopped running. Try again.` };
          }
        } else {
          connectRemoteDevice(dev, locationId);
        }
        return { ok: true, device: { ip: devIp || null, serial: devSerial || null } };
      }
    }

    return {
      ok: false,
      error: `Device "${label}" was not found among local, RDS Relay, or RCE devices Dev Studio currently knows about. Scan for it, add its Remote Location, or start it (RCE) first, then call connect_device again.`
    };
  });
}

/** Live device object from a scan cache by ip, else `fallback` (the caller's hint or a minimal one). */
function pickLiveDevice(cache: Iterable<unknown>, ip: string, fallback: Record<string, unknown>): Record<string, unknown> {
  for (const dev of cache) {
    if ((dev as { ip?: string }).ip === ip) return dev as Record<string, unknown>;
  }
  return fallback;
}

/**
 * Ensure a device's tab is open and its Console is connected after a successful sideload —
 * shared by Sideload Relay's auto-connect and "Try Demo App" (both fire this once a build has
 * landed on a device that may or may not already be open in RDS).
 *
 * `connectDevice`/`connectRemoteDevice` are idempotent (an already-connected device just
 * re-activates its existing tab), but that re-activation calls `activateTab()`, which
 * unconditionally strips + re-applies the tab/device-card `active` class and re-runs
 * `checkDeviceConnection()` — for an ALREADY-open, already-connected tab this visibly replayed
 * a "connecting" flicker for no reason, so this only calls them when the tab isn't open yet.
 * The Console connect stays unconditional either way: `connectTelnet()` is a clean no-op when
 * already connected (`if (isConnected) return`), so a dropped/never-opened console still comes
 * up, no matter the device tab's prior state.
 *
 * `opts.activate` additionally brings the tab into view — off by default because Sideload
 * Relay's auto-connect can land on several devices in a fan-out and must not yank the user's
 * view to whichever one happens to finish last. "Try Demo App" is the opposite: one explicit,
 * single-device action, where landing on the connected-but-not-currently-active-tab case (this
 * function's whole early-return branch below) without ever switching to it would leave the
 * launch looking like it silently did nothing.
 */
function ensureDeviceConnectedWithConsole(
  ip: string,
  opts: {
    isRemote?: boolean;
    locationId?: string;
    /** Remote server URL — resolves the location when `locationId` is stale. */
    serverUrl?: string;
    fallbackDevice?: Record<string, unknown>;
    activate?: boolean;
    rce?: boolean;
    rceAccountName?: string;
    rceDeviceId?: number;
    /** Default true. False = open/activate the tab only, leave its Console alone. */
    connectConsole?: boolean;
  } = {}
): string {
  const { isRemote, locationId, serverUrl, fallbackDevice, activate, rce, rceAccountName, rceDeviceId, connectConsole = true } = opts;
  let tabId: string;

  if (rce && rceAccountName && rceDeviceId != null) {
    // `ip` here is actually the device's serial (see RelayDeviceResult's doc comment) — RCE tabs
    // key `state.connectedDevices` on `${locationId}:${serial}` (`connectRceDevice`), but the main
    // process only knows the RCE account, not this renderer's local `state.remoteLocations` id, so
    // it has to be resolved here by matching `accountName` first.
    const rceLocationId = resolveRemoteLocationId({ accountName: rceAccountName });
    if (!rceLocationId) {
      rendererWarn('[SideloadRelay] RCE auto-connect: no matching location for account', rceAccountName);
      return '';
    }
    const connKey = `${rceLocationId}:${ip}`;
    const existing = state.connectedDevices.get(connKey) as { tabId?: string } | undefined;
    if (existing?.tabId) {
      tabId = existing.tabId;
    } else {
      // Prefer a cached device object (full RCE metadata) if this location's device list has
      // already been fetched this session; `connectRceDevice` re-fetches the live record anyway,
      // so a minimal fallback (just enough to pass its `status === 'running'` guard) is fine too.
      const location = state.remoteLocations.get(rceLocationId) as { devices?: Map<string, unknown> } | undefined;
      let device: Record<string, unknown> | undefined;
      for (const d of location?.devices?.values() || []) {
        if (String((d as { ip?: unknown }).ip ?? '') === ip) {
          device = d as Record<string, unknown>;
          break;
        }
      }
      if (!device) {
        device = { id: rceDeviceId, ip, deviceName: fallbackDevice?.deviceName || ip, status: 'running' };
      }
      void connectRceDevice(device, rceLocationId);
      tabId = `tab-rce-${rceLocationId}-${rceDeviceId}`;
    }
  } else if (isRemote) {
    const resolvedLocationId = resolveRemoteLocationId({
      locationId,
      serverUrl: serverUrl || (fallbackDevice?.serverUrl as string | undefined)
    });
    if (!resolvedLocationId) {
      rendererWarn('[auto-connect] remote location not found', { locationId, serverUrl });
      return '';
    }
    const connKey = `${resolvedLocationId}:${ip}`;
    const existing = state.connectedDevices.get(connKey) as { tabId?: string } | undefined;
    if (existing?.tabId) {
      tabId = existing.tabId;
    } else {
      // Remote target — route through connectRemoteDevice (keyed by `${locationId}:${ip}`,
      // wired for the remote transport) instead of the local-only connectDevice, which would
      // open a direct-IP tab for a device this machine can't actually reach. Prefer a full
      // device object from the scan cache; fall back to the caller's hint (or a minimal one).
      const location = state.remoteLocations.get(resolvedLocationId) as
        | { devices?: Map<string, unknown>; serverUrl?: string; status?: string }
        | undefined;
      // The location's server is known to be down (its sidebar card says "Server Offline"): a tab
      // opened now could only ever show "Device Offline". Skip; the caller's later result for
      // this target (a successful install once the server is back) opens it then.
      if (location?.status === 'offline') {
        rendererWarn('[auto-connect] remote location offline — not opening a tab', { locationId: resolvedLocationId, ip });
        return '';
      }
      const liveDevice = pickLiveDevice(
        location?.devices?.values() || [],
        ip,
        fallbackDevice || { ip, deviceName: ip, modelName: 'Roku', serverUrl: location?.serverUrl }
      );
      connectRemoteDevice(liveDevice, resolvedLocationId);
      tabId = `tab-remote-${resolvedLocationId}-${ip.replace(/\./g, '-')}`;
    }
  } else {
    const existing = state.connectedDevices.get(ip) as { tabId?: string } | undefined;
    if (existing?.tabId) {
      tabId = existing.tabId;
    } else {
      // Prefer a full device object from the scan cache; fall back to the caller's hint (or a
      // minimal one — enough for the tab/panel + passwordless ECP/telnet).
      const liveDevice = pickLiveDevice(state.devices.values(), ip, fallbackDevice || { ip, deviceName: ip, modelName: 'Roku' });
      connectDevice(liveDevice);
      tabId = `tab-${ip.replace(/\./g, '-')}`;
    }
  }

  if (activate) activateTab(tabId);
  const panel = document.getElementById(tabId) as (HTMLElement & { connectTelnet?: () => Promise<void> }) | null;
  if (connectConsole && panel?.connectTelnet) {
    void panel.connectTelnet().catch((e: unknown) => rendererWarn('[auto console connect] failed', e));
  }
  return tabId;
}

/**
 * Auto-connect Sideload Relay targets in the UI. On the FIRST result the relay streams for a
 * target in a run — i.e. at run start, before its install — open that device as a connected tab
 * (if it isn't already) and connect its console. The Console is then already listening when the
 * channel compiles, and a target whose install fails is still connected and visible instead of
 * silently absent (this used to wait for `done` + a successful install).
 */
function registerRelayAutoConnect(): void {
  const roku = (window as any).roku;
  if (!roku?.onSideloadRelayResult) return;
  const openedThisRun = new Set<string>();
  roku.onSideloadRelayResult((raw: unknown) => {
    const r = raw as {
      runId?: string;
      targetId?: string;
      ip?: string;
      name?: string;
      install?: { state?: string };
      console?: { state?: string };
      done?: boolean;
      remote?: boolean;
      serverUrl?: string;
      locationId?: string;
      rce?: boolean;
      rceAccountName?: string;
      rceDeviceId?: number;
    } | null;
    if (!r || !r.ip) return;
    // One open per target per run — the relay streams several results per target, and an RCE
    // connect is async (a second call before the tab lands would open a duplicate tab).
    const key = `${r.runId ?? ''}:${r.targetId ?? r.ip}`;
    const isFirst = !openedThisRun.has(key);
    if (r.done === true) openedThisRun.delete(key);
    // Local + RCE: tab AND console at run start. Remote: tab at run start, console only once the
    // install succeeded — the lab server has no post-install rebind (see fanout.ts), so a
    // pre-install console could stay bound to the old channel.
    const remoteInstalled = !!r.remote && r.done === true && r.install?.state === 'ok';
    if (!isFirst && !remoteInstalled) return;
    // A target whose FIRST result is already its final failure never started (the fan-out found
    // its relay server unreachable and skipped it) — there is no device to show, so no tab.
    if (isFirst && r.done === true && r.install?.state === 'error') return;
    const ip = r.ip;
    try {
      const tabId = ensureDeviceConnectedWithConsole(ip, {
        isRemote: !!r.remote,
        locationId: r.locationId,
        serverUrl: r.serverUrl,
        rce: !!r.rce,
        rceAccountName: r.rceAccountName,
        rceDeviceId: r.rceDeviceId,
        fallbackDevice: r.remote
          ? { ip, deviceName: r.name || ip, modelName: r.name || 'Roku', serverUrl: r.serverUrl }
          : { ip, deviceName: r.name || ip, modelName: r.name || 'Roku' },
        connectConsole: !r.remote || remoteInstalled
      });
      // '' = the remote/RCE location isn't in `state.remoteLocations` yet (relay run during
      // startup, before the deferred `loadRemoteLocations()` landed) — leave the key unmarked so
      // this target's next result in the run (the install result, seconds later) tries again.
      if (tabId && r.done !== true) openedThisRun.add(key);
    } catch (e) {
      rendererError('[SideloadRelay] auto-connect failed', e);
    }
  });
}

/** When auto-connect is on, we persist this list and update it on each connect/disconnect. */
const AUTO_CONNECT_DEVICE_LIST_KEY = 'autoConnectRememberedDevices';

type AutoConnectDeviceEntry = {
  v: 1;
  kind: 'local' | 'remote' | 'rce';
  ip: string;
  serialNumber?: string;
  locationId?: string;
  serverUrl?: string;
  /** RCE only — the account name needed to re-resolve the device (`state.remoteLocations`
   *  entries are keyed by locationId, but the RCE location itself is identified by account). */
  accountName?: string;
};

let startupLocalScanComplete = false;
let startupRemoteScanComplete = false;
let autoConnectLastDeviceAttempted = false;
/** Who asked for a connection. Auto-connect passes `'auto'`: a device it opens is already remembered, so
 *  it must not re-add it (that re-add is what used to resurrect an entry the user had just removed). */
type ConnectOrigin = { origin?: 'auto' | 'user' };
/** The remembered list + the session "dismissed" set — see shared/auto-connect-store.ts. */
const rememberedDevices = new RememberedDeviceStore<AutoConnectDeviceEntry>(autoConnectEntryKey, {
  load: async () => parseRememberedDeviceList((await window.roku.getSetting(AUTO_CONNECT_DEVICE_LIST_KEY))?.value),
  persist: (list) => window.roku.setSetting(AUTO_CONNECT_DEVICE_LIST_KEY, list),
  onError: (e) => rendererError('[Auto-connect] remembered device list:', e)
});

/** v2: default is sidebar expanded when key is absent (v1 often stayed `'1'` and felt like the app “auto-collapsed”). */
const RDS_SIDEBAR_COLLAPSED_KEY = 'rds-sidebar-collapsed-v2';

/** Persisted collapse at launch; used when {@link REMEMBER_SIDEBAR_TOGGLE} to defer “hide sidebar” until post-scan. */
let rememberedSidebarCollapsedAtLaunch = false;
/** When true, startup sidebar orchestration has finished (or user took over). */
let postStartupSidebarDecisionComplete = false;
/** User used the title-bar sidebar control before post-startup finished. */
let userToggledSidebarDuringStartup = false;
/** Pointer or focus entered the sidebar during post-startup; blocks auto-collapse for this launch. */
let startupSidebarStickySuppress = false;
/** Session-only: keep sidebar expanded over a persisted `'1'` (sticky / no device / pointer-on-sidebar). */
let sidebarSessionKeepExpandedOverride = false;
let postStartupSidebarGraceTimer: number | null = null;
let lastPointerClientX = -1;
let lastPointerClientY = -1;
let startupScansReadyPromise: Promise<void> | null = null;

const POST_STARTUP_SIDEBAR_GRACE_MS = 400;

// ============================================
// Icon Helper, Password Storage, and Utilities
// ============================================
// These are now imported from modules/utils
// icon, getStoredPassword, removePassword are imported above

// ============================================
// Unified API Adapter (abstracts local vs remote calls)
// ============================================

/**
 * Per-method adapter spec. One table drives both local and remote branches so
 * a new device API method is added in a single place.
 *
 *  - `prefix: 'ip'` — local call is `window.roku[localName](ip, ...userArgs)`
 *                    and remote is `window.roku[remoteName](serverUrl, ip, ...userArgs)`.
 *                    This covers the vast majority (keypress, launch, query, …).
 *
 *  - `prefix: 'none'` — the user already provides the identifying token
 *                       (e.g. a RALE `connectionId`). Local call is
 *                       `window.roku[localName](...userArgs)`; remote is
 *                       `window.roku[remoteName](serverUrl, ...userArgs)`.
 *                       Used for `raleCommand` / `raleDisconnect`.
 *
 * `localName` / `remoteName` default to method + `'remote' + Capitalized(method)`;
 * declare them explicitly when the IPC name diverges (e.g. `remoteSideloadUpload`).
 */
interface AdapterMethodSpec {
  name: string;
  prefix: 'ip' | 'none';
  localName?: string;
  remoteName?: string;
}

const ADAPTER_METHOD_SPECS: readonly AdapterMethodSpec[] = [
  { name: 'keypress', prefix: 'ip' },
  { name: 'launch', prefix: 'ip' },
  { name: 'query', prefix: 'ip' },
  { name: 'post', prefix: 'ip' },
  { name: 'inputText', prefix: 'ip' },
  { name: 'deeplink', prefix: 'ip' },
  { name: 'getIcon', prefix: 'ip' },
  { name: 'screenshot', prefix: 'ip' },
  { name: 'verifyDevAuth', prefix: 'ip' },
  // Local uses `sideload`, remote uses `remoteSideloadUpload` (multipart upload).
  { name: 'sideload', prefix: 'ip', remoteName: 'remoteSideloadUpload' },
  { name: 'deleteSideload', prefix: 'ip' },
  { name: 'raleWake', prefix: 'ip' },
  { name: 'raleConnect', prefix: 'ip' },
  // RALE command / disconnect use a per-socket connectionId (not ip) as the
  // identifying token, so no ip is prepended.
  { name: 'raleCommand', prefix: 'none' },
  { name: 'raleDisconnect', prefix: 'none' },
  // Telnet console (port 8085)
  { name: 'telnetConnect', prefix: 'ip' },
  { name: 'telnetDisconnect', prefix: 'ip' },
  { name: 'telnetSend', prefix: 'ip' },
  { name: 'telnetStatus', prefix: 'ip' },
  // Telnet system commands (port 8080)
  { name: 'telnetSystemConnect', prefix: 'ip' },
  { name: 'telnetSystemDisconnect', prefix: 'ip' },
  { name: 'telnetSystemSend', prefix: 'ip' },
  { name: 'telnetSystemStatus', prefix: 'ip' },
  // Network Inspector — status/events/detail/clear/setup-capture only. Traffic rules, notes,
  // find, replay, pcap export, and CA-cert distribution have no remote-server route yet and
  // stay local-only (see .discussion-docs/ for the phased rollout).
  { name: 'networkStatus', prefix: 'none', localName: 'networkInspectorGetStatus', remoteName: 'remoteNetworkStatus' },
  { name: 'networkEvents', prefix: 'ip', localName: 'networkInspectorGetEvents', remoteName: 'remoteNetworkEvents' },
  { name: 'networkEventDetail', prefix: 'none', localName: 'networkInspectorGetEventDetail', remoteName: 'remoteNetworkEventDetail' },
  { name: 'networkClearEvents', prefix: 'none', localName: 'networkInspectorClearEvents', remoteName: 'remoteNetworkClear' },
  { name: 'networkSetupCapture', prefix: 'none', localName: 'networkInspectorInstallBpfAccess', remoteName: 'remoteNetworkSetupCapture' }
];

function capitalize(s: string): string {
  return s.length ? s[0].toUpperCase() + s.slice(1) : s;
}

function createApiAdapter(isRemote, ip, serverUrl: string | null | undefined = null, capabilities: Record<string, unknown> | null = null) {
  const useRemote = !!(isRemote && serverUrl);
  const remoteBase = serverUrl || '';

  // Helper to wrap API calls with logging.
  const wrapApiCall = (method, fn) => {
    return async (...args) => {
      const startTime = Date.now();
      const target = useRemote ? `${remoteBase} → ${ip}` : ip;
      const argsStr = args.map(arg => {
        if (typeof arg === 'string' && arg.length > 100) {
          return arg.substring(0, 100) + '...';
        }
        if (typeof arg === 'string' && (arg.includes('password') || method.includes('password'))) {
          return '***';
        }
        return arg;
      }).join(', ');
      devLog(`[API ${method}] ${useRemote ? 'REMOTE' : 'LOCAL'} → ${target}`, argsStr || '(no args)');
      try {
        const result = await fn(...args);
        const duration = Date.now() - startTime;
        devLog(`[API ${method}] ✓ SUCCESS (${duration}ms)`, result?.success !== undefined ? `success: ${result.success}` : '');
        return result;
      } catch (error) {
        const duration = Date.now() - startTime;
        devLog(`[API ${method}] ✗ ERROR (${duration}ms):`, errMessage(error));
        throw error;
      }
    };
  };

  // `window.roku` is typed loosely in this file; the method indexing is
  // validated at runtime by the adapter-contract assertions in `main.ts` IPC
  // setup + the preload surface.
  const roku = window.roku as unknown as Record<string, (...a: unknown[]) => unknown>;
  const adapter: Record<string, unknown> = {
    isRemote: useRemote,
    ip,
    serverUrl: useRemote ? remoteBase : null,
    // Local devices always support the debugger (RDS's own in-process session — no
    // negotiation needed). A remote device depends on that location's server actually
    // having the debug protocol wired in (see `capabilities.debugger` in
    // roku-remote-server.ts's /capabilities, computed from DEBUGGER_ENDPOINTS_AVAILABLE).
    debuggerSupported: !useRemote || capabilities?.['debugger'] !== false,
    // The TypeScript (Hermes 9999) debugger + JS charts: local devices always (RDS's own session); a
    // remote device only when its relay explicitly advertises the `tsDebugger` capability (its session
    // runs on the relay — a server without the routes must read as unsupported, unlike `debugger`).
    // Lights up the Console TS tab AND the JS Heap/CPU/Allocations cards.
    tsDebuggerSupported: !useRemote || capabilities?.['tsDebugger'] === true
  };

  for (const spec of ADAPTER_METHOD_SPECS) {
    const localName = spec.localName ?? spec.name;
    const remoteName = spec.remoteName ?? `remote${capitalize(spec.name)}`;
    const impl = useRemote
      ? spec.prefix === 'ip'
        ? (...args: unknown[]) => roku[remoteName](remoteBase, ip, ...args)
        : (...args: unknown[]) => roku[remoteName](remoteBase, ...args)
      : spec.prefix === 'ip'
        ? (...args: unknown[]) => roku[localName](ip, ...args)
        : (...args: unknown[]) => roku[localName](...args);
    adapter[spec.name] = wrapApiCall(spec.name, impl);
  }

  if (useRemote) {
    adapter.telnetClearRelayBuffer = wrapApiCall('telnetClearRelayBuffer', () =>
      roku.remoteTelnetClearBuffer(remoteBase, ip));
    adapter.telnetConnect = wrapApiCall(
      'telnetConnect',
      (options?: { skipRelayBuffer?: boolean }) =>
        roku.remoteTelnetConnect(remoteBase, ip, options)
    );
  }

  // Cast to `any` to match the duck-typed `api` shape consumed by the various
  // `setup*` component functions (same looseness as before the refactor).
  return adapter as any;
}

/**
 * RCE equivalent of `createApiAdapter` — deliberately a separate function, not a third branch
 * inside it. That function's whole dispatch mechanism (`ADAPTER_METHOD_SPECS` + `wrapApiCall`) is
 * built around exactly two transports: local (`window.roku[name](ip, ...)`) and LAN-relay
 * (`window.roku[remoteName](serverUrl, ip, ...)`). RCE has neither an `ip` nor a single per-location
 * `serverUrl` — the ECP host is `instanceApiUrl`, which lives per-device and changes across
 * restarts (design doc §4) — so retrofitting a third case into that table would be forcing two
 * genuinely different shapes together, the same mistake avoided in `rce-ecp.ts`'s own file header.
 *
 * Returns the same method-name surface `createDevicePanel`'s `setup*` consumers already expect
 * (`keypress`, `launch`, `query`, …), so Remote/Apps/Query/Deep-Link work via the exact same
 * component code physical and LAN-relay devices use — only this adapter differs.
 *
 * The debugger and live video are both wired (see `debuggerSupported: true` below and
 * `attachRceVideo`); `capabilities` (built in `refreshRceLocation`/`connectRceDevice`) still
 * governs which tabs show at all, the same way a LAN relay's own `capabilities` object does.
 */
function createRceApiAdapter(accountName: string, device: { id: number; ip: string; runningDevice?: { instanceApiUrl?: string | null } | null }) {
  // Resolved PER CALL, not captured: an RCE instance restart hands the device a new instanceApiUrl, and the
  // device-state push updates this same object in place (see `Object.assign(connection.device, normalized)`).
  const instanceApiUrl = () => device.runningDevice?.instanceApiUrl || '';
  const deviceId = device.id;

  const wrap = (method: string, fn: (...args: unknown[]) => unknown) => {
    return async (...args: unknown[]) => {
      try {
        return await fn(...args);
      } catch (error: unknown) {
        rendererError(`[RCE API ${method}]`, error);
        throw error;
      }
    };
  };

  const roku = window.roku as unknown as Record<string, (...a: unknown[]) => unknown>;

  return {
    isRemote: true,
    kind: 'rce',
    ip: device.ip,
    serverUrl: null,
    // Wired: the socket-based debugger tunnels through the same ports-bridge as the telnet
    // consoles (control port 8081, IO port per the device's own IOPortOpened negotiation) — see
    // rce-socket.ts's createRceDebugSocketFactory and debugger-handlers.ts's DebuggerAttach.
    debuggerSupported: true,
    // TypeScript debugger: main tunnels the Hermes inspector (9999) through the same bridge
    // (ts-app-handlers.ts's hermesCreateConnection), so the Console's TS tab and the Ports 9999 tab apply.
    tsDebuggerSupported: true,
    keypress: wrap('keypress', (key: unknown) => roku.rceKeypress(accountName, instanceApiUrl(), key)),
    launch: wrap('launch', (appId: unknown, params?: unknown) => roku.rceLaunch(accountName, instanceApiUrl(), appId, params, device.ip)),
    query: wrap('query', (endpoint: unknown) => roku.rceQuery(accountName, instanceApiUrl(), endpoint)),
    post: wrap('post', (endpoint: unknown) => roku.rcePost(accountName, instanceApiUrl(), endpoint)),
    inputText: wrap('inputText', (text: unknown) => roku.rceInputText(accountName, instanceApiUrl(), text)),
    deeplink: wrap('deeplink', (appId: unknown, contentId?: unknown, mediaType?: unknown, params?: unknown) =>
      roku.rceDeeplink(accountName, instanceApiUrl(), appId, contentId, mediaType, params)),
    getIcon: wrap('getIcon', (appId: unknown) => roku.rceGetIcon(accountName, instanceApiUrl(), appId)),
    // Classic plugin_inspect/Screenshot flow proxied through the RCE instance's `/sideload` path
    // (design doc — ported from the RokuCommunity VS Code extension's reference `roku-deploy`
    // implementation). Not used by the Dev App tab's own Capture button (isRce grabs the live
    // video frame instead, see screenshots.ts) — this is what Action Scripts' Screenshot step and
    // the Remote tab's auto-screenshot preview actually call.
    screenshot: wrap('screenshot', (password: unknown, options?: unknown) => roku.rceScreenshot(accountName, instanceApiUrl(), password, options)),
    verifyDevAuth: wrap('verifyDevAuth', (password?: unknown) => roku.rceVerifyDevAuth(accountName, instanceApiUrl(), password)),
    // "Dev mode" quick action (Quick Remote / Floating Remote / Remote tab) — opens the on-device
    // Developer Settings wizard. "Wake device" needs no adapter entry of its own — it's just two
    // ordinary keypresses (`Guide` then `Home`, matching Roku's own RCE dashboard — see
    // quick-remote.ts's wake-button comment), already covered by the generic `keypress` above.
    devSettingsCombo: wrap('devSettingsCombo', () => roku.rceDevSettingsCombo(accountName, instanceApiUrl())),
    // Telnet system console (port 8080, plugins/free/etc.) — tunneled via the Device API's
    // ports-bridge (`RceSocket`). Pushed data arrives over the same `onTelnetSystemData` listener
    // physical devices use (see `runTelnetSystemCommandSession`'s push-vs-poll branch, keyed off
    // `serverUrl` rather than `isRemote` alone so this adapter's `isRemote:true`/`serverUrl:null`
    // routes here instead of into the LAN-relay polling path).
    telnetSystemConnect: wrap('telnetSystemConnect', () => roku.rceTelnetSystemConnect(accountName, instanceApiUrl(), device.ip)),
    telnetSystemDisconnect: wrap('telnetSystemDisconnect', () => roku.rceTelnetSystemDisconnect(device.ip)),
    telnetSystemSend: wrap('telnetSystemSend', (command: unknown) => roku.rceTelnetSystemSend(device.ip, command)),
    // BrightScript debug console (port 8085, the Console tab) — same ports-bridge tunnel.
    // `setupTelnet` consumes pushed data via `onTelnetData`/`onTelnetDisconnected`/`onTelnetError`,
    // matched to this tab by `debugTelnetConnectionId()` falling through to plain `ip` for any
    // device with a falsy `serverUrl` — no separate RCE-specific listener needed.
    telnetConnect: wrap('telnetConnect', () => roku.rceTelnetConnect(accountName, instanceApiUrl(), device.ip)),
    telnetDisconnect: wrap('telnetDisconnect', () => roku.rceTelnetDisconnect(device.ip)),
    // Sideload (design doc §6 item 7) — `sideloading.ts`/`sideloaded-app.ts` call this through the
    // same DevAppApi shape physical devices use. `remoteDebug` forwards `remotedebug=1` (opens the
    // debug control port, matching `debuggerSupported: true` above); `serial` is accepted but
    // ignored — RCE resolves its own identity from `device.ip` (the serial), not this param.
    sideload: wrap('sideload', (filePath: unknown, password: unknown, remoteDebug?: unknown) =>
      roku.rceSideload(accountName, instanceApiUrl(), filePath, password, !!remoteDebug, device.ip)),
    deleteSideload: wrap('deleteSideload', (password: unknown) => roku.rceDeleteSideload(accountName, instanceApiUrl(), password, device.ip)),
    // App Connector (RALE, port 49200) — wake and connect are RCE-specific (ECP-proxy wake,
    // ports-bridge tunnel dial); once connected, the device's synthetic `ip` IS the connectionId,
    // so command/disconnect reuse the same local-device RALE IPC unchanged (see channels.ts).
    raleWake: wrap('raleWake', (port: unknown) => roku.rceRaleWake(accountName, instanceApiUrl(), port)),
    raleConnect: wrap('raleConnect', (port: unknown) => roku.rceRaleConnect(accountName, instanceApiUrl(), device.ip, port)),
    raleCommand: wrap('raleCommand', (connectionId: unknown, command: unknown, args: unknown) =>
      roku.raleCommand(connectionId, command, args)),
    raleDisconnect: wrap('raleDisconnect', (connectionId: unknown) => roku.raleDisconnect(connectionId))
  } as any;
}

// ============================================
// Remote Location Management
// ============================================

// Generate unique location ID (cryptographically secure random suffix via Web Crypto API)
function generateLocationId() {
  const bytes = new Uint8Array(9);
  window.crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes).map(b => (b % 36).toString(36)).join('');
  return 'loc-' + Date.now() + '-' + suffix;
}

// Load Remote Locations from localStorage
async function loadRemoteLocations() {
  try {
    // Use file-based storage via IPC (more reliable than localStorage in Electron)
    const result = await window.roku.getSetting('remote-locations');
    devLog('[Remote Locations] Loading from file storage:', result);
    
    if (result.success && result.value) {
      const locations = result.value;
      devLog('[Remote Locations] Parsed locations:', locations);
      locations.forEach(loc => {
        devLog('[Remote Locations] Adding location:', loc.name, loc.id);
        state.remoteLocations.set(loc.id, {
          ...loc,
          status: 'unknown',
          devices: new Map()
        });
      });
      devLog('[Remote Locations] Loaded', state.remoteLocations.size, 'locations');
    } else {
      devLog('[Remote Locations] No stored locations found');
    }
  } catch (e) {
    rendererError('Failed to load Remote Locations:', e);
  }
}

// Save Remote Locations to file storage (more reliable than localStorage)
async function saveRemoteLocations() {
  try {
    // RCE locations carry `kind`/`accountName` instead of `host`/`port`/`serverUrl` — persist
    // whichever set the location actually has rather than hardcoding the LAN-relay shape, or an
    // RCE location silently loses its identity (and thus which secret-store account it points at)
    // on the next save/reload. `forgetOnQuit` (session-only location, purged by main at quit/startup)
    // is persisted only when set so existing entries keep their shape.
    const locations = Array.from(state.remoteLocations.values()).map(loc =>
      isRceDevice(loc)
        ? { id: loc.id, name: loc.name, kind: 'rce', accountName: loc.accountName, ...(loc.forgetOnQuit ? { forgetOnQuit: true } : {}) }
        : { id: loc.id, name: loc.name, host: loc.host, port: loc.port, serverUrl: loc.serverUrl, ...(loc.forgetOnQuit ? { forgetOnQuit: true } : {}) }
    );
    devLog('[Remote Locations] Saving to file storage:', locations);
    const result = await window.roku.setSetting('remote-locations', locations);
    devLog('[Remote Locations] Save result:', result);
  } catch (e) {
    rendererError('Failed to save Remote Locations:', e);
  }
}

// Add a new remote location
async function addRemoteLocation(name, host, port, forgetOnQuit = false) {
  const serverUrl = `http://${host}:${port}`;
  const hostLower = host.toLowerCase();
  
  // Check for duplicate host/IP among RDS Relay locations only — RCE entries have no host/serverUrl
  // (reading `.host` on one threw and blocked adding any relay location once an RCE account existed).
  for (const [id, existingLocation] of state.remoteLocations) {
    if (isRceDevice(existingLocation)) continue;
    if (existingLocation.host.toLowerCase() === hostLower) {
      throw new Error(S.app.locationHostExists(host, existingLocation.name));
    }
    if (existingLocation.serverUrl === serverUrl) {
      throw new Error(S.app.locationServerExists(existingLocation.name));
    }
  }
  
  // First, verify the server is reachable before adding
  try {
    const healthResult = await window.roku.remoteHealth(serverUrl);
    
    if (!healthResult.success) {
      throw new Error(S.app.unableToConnectRelay);
    }
  } catch (e) {
    if (errMessage(e).includes('already exists')) {
      throw e; // Re-throw duplicate error
    }
    throw new Error(S.app.unableToConnectRelay);
  }
  
  // Server is reachable, now add the location
  const id = generateLocationId();
  
  const location = {
    id,
    name,
    host,
    port,
    serverUrl,
    forgetOnQuit,
    status: 'online',
    devices: new Map()
  };
  
  state.remoteLocations.set(id, location);
  saveRemoteLocations();
  renderRemoteLocations();

  // Discover devices at this location
  await refreshRemoteLocation(id);

  return location;
}

/**
 * Add a new RCE (Roku Cloud Emulator) location — validates + stores the token via IPC
 * (never held in renderer memory beyond this call), then lists the account's devices.
 * Mirrors `addRemoteLocation` above but for the `kind: 'rce'` shape (design doc §4).
 */
async function addRceLocation(name: string, token: string, forgetOnQuit = false) {
  const addResult = await window.roku.rceAddAccount(name, token);
  if (!addResult.success) {
    throw new Error(addResult.error || S.app.failedToConnectRelay);
  }

  const id = generateLocationId();
  const location = {
    id,
    name,
    kind: 'rce',
    accountName: addResult.name,
    forgetOnQuit,
    status: 'online',
    devices: new Map()
  };

  state.remoteLocations.set(id, location);
  saveRemoteLocations();
  renderRemoteLocations();

  await refreshRemoteLocation(id);

  return location;
}

// Remove a remote location
function removeRemoteLocation(locationId) {
  const location = state.remoteLocations.get(locationId);
  if (!location) return;

  // Disconnect any connected devices from this location
  location.devices.forEach((device, deviceId) => {
    const deviceKey = `${locationId}:${device.ip}`;
    if (state.connectedDevices.has(deviceKey)) {
      disconnectDevice(deviceKey);
    }
  });

  // RCE: the stored account token goes with the location automatically — main prunes secret-store
  // accounts that no saved location names whenever `remote-locations` is written (see
  // `saveRemoteLocations` above → settings:set → main/remote-locations.ts pruneOrphanedRceAccounts).
  if (isRceDevice(location) && location.accountName) {
    // Stop the push-based state watches (design doc §5) too — otherwise main keeps a WebSocket
    // open per device for an account the UI no longer shows at all.
    for (const device of location.devices.values()) {
      void window.roku.rceUnwatchDeviceState(location.accountName, device.id);
    }
  }

  state.remoteLocations.delete(locationId);
  saveRemoteLocations();
  renderRemoteLocations();
}

/**
 * Normalizes a raw `RceDevice` (from `listDevices`/the state-stream push) onto the generic
 * `ip`/`deviceName`/`kind` shape the rest of this file's device-agnostic code already expects
 * (tab creation, `connectedDevices` keying, panel header text) — cheaper than teaching every one
 * of those call sites a second field-naming convention. `ip` is synthetic (RCE devices have none,
 * see design doc §10) — the device's own serial number when present, so it's at least a real,
 * stable per-device string, not a placeholder.
 *
 * `isTv` is set explicitly here (not left for `setDeviceCardThumbnail`/`openDeviceHardwareImageModal`
 * to guess): those fall back to `device.modelName?.includes('tv')`, but an RCE device has no
 * `modelName` at all — only `deviceType: 'tv' | 'stb'` — so without this every RCE device rendered
 * with the STB glyph regardless of its real type. Prefers the real ECP-reported `is-tv` (main
 * process's `enrichWithEcpMode`, only present once connected) when available — more authoritative
 * than `deviceType`, the same source physical devices use — and falls back to `deviceType` for a
 * not-yet-connected device the sidebar list has no live ECP data for yet.
 */
function normalizeRceDevice(device: Record<string, unknown>, accountName: string) {
  return {
    ...device,
    // The RCE API has no notion of our account/location name — `fromApiDevice` maps `account_name`,
    // which the API never sends, so every raw device (list, get, AND state-stream push) arrives with
    // `accountName: null`. Stamp the owning location's name at every normalization site so no later
    // merge (`applyRceDeviceUpdate`'s Object.assign of a push) can null it out from under consumers
    // like the Device Info modal, the hardware-image lookup, or the remembered auto-connect entry.
    accountName,
    ip: (device.serialNumber as string | null) || `rce-${device.id}`,
    deviceName: device.name,
    isTv: typeof device.isTv === 'boolean' ? device.isTv : device.deviceType === 'tv',
    kind: 'rce'
  };
}

/**
 * Refresh an RCE location's device list. Deliberately much simpler than the LAN/relay path
 * below — no health check, no capabilities negotiation (synthesized client-side per design
 * doc §6, not fetched), just list-devices.
 */
async function refreshRceLocation(locationId) {
  const location = state.remoteLocations.get(locationId);
  if (!location) return;

  if (state.scanningLocations.has(locationId)) return;
  state.scanningLocations.add(locationId);
  location.status = 'connecting';
  renderRemoteLocations();

  try {
    const result = await window.roku.rceListDevices(location.accountName);
    if (!result.success) {
      location.status = 'offline';
      location.devices.clear();
    } else {
      location.status = 'online';
      // Account-wide firmware list (all device types, one call) — fetched once per location
      // connect, not per device/per refresh: it rarely changes, and every device under this
      // location's Run Device modal reuses the same cached list. Fire-and-forget like the
      // per-device rceWatchDeviceState calls below; nothing here blocks on it.
      if (!location.rceFirmwareVersions) {
        void window.roku.rceListFirmwareVersions(location.accountName).then((fwResult) => {
          if (fwResult?.success) location.rceFirmwareVersions = fwResult.firmwareVersions;
        });
      }
      // A device being created/deleted changes `organisation.currentDevices` (the count cached on
      // `location.rceUserInfo` by showRceUserInfo) but nothing pushes that account-level change
      // — the device-state websocket only reports status for devices already being watched, never
      // account-level creation/deletion. This device-list re-fetch is the one place that actually
      // sees the account's real device set, so detect the change here instead.
      const previousIds = new Set(location.devices.keys());
      location.devices.clear();
      for (const device of result.devices) {
        const normalized = normalizeRceDevice(device, location.accountName);
        location.devices.set(`rce-device-${device.id}`, normalized);
        // Push-based status (design doc §5) — idempotent server-side, no-ops if already watching.
        void window.roku.rceWatchDeviceState(location.accountName, device.id);
        notifyDeviceEnrichmentChanged(`${locationId}:${normalized.ip}`, normalized);
      }
      const idsChanged = previousIds.size !== location.devices.size || [...previousIds].some((id) => !location.devices.has(id));
      if (idsChanged) location.rceUserInfo = null;
    }
  } catch (e) {
    rendererError('Failed to refresh RCE location:', e);
    location.status = 'offline';
  }

  state.scanningLocations.delete(locationId);
  renderRemoteLocations();
}

/**
 * One-time subscription to the push-based RCE device state stream (design doc §5). Each message
 * carries the account name + device id it's about, so this fans a single IPC listener out to
 * whichever location/device it matches — no per-device renderer-side listener bookkeeping needed.
 * Complements, doesn't replace, `pollRceLocationBriefly` below: this is the real-time path once a
 * live account confirms the `/ws` route's auth assumption holds (still unverified, see
 * `rce-management-client.ts`); the bounded poll stays as a fallback if it doesn't.
 */
/**
 * Merge a freshly-known RCE device record (from the push stream, or the periodic fallback poll —
 * see `checkConnectedRceDevice`) into both the sidebar location's device list and, if connected,
 * the open panel's own copy. Shared so both transports drive the exact same gating/notify pass
 * physical/LAN-relay devices get from their periodic ECP-reachability poll
 * (`updateDeviceOfflineState` -> `applyConnectionGating`) — otherwise an already-open RCE panel's
 * `[data-requires-connection]` controls never re-disable when the instance stops (max_runtime
 * expiry, a Stop from another window, …) while its tab stays open. See CLAUDE.md's
 * connection-gating rule.
 */
function applyRceDeviceUpdate(locationId: string, deviceId: number, rawDevice: { status?: string }): void {
  const location = state.remoteLocations.get(locationId);
  if (!location) return;
  const key = `rce-device-${deviceId}`;
  const existing = location.devices.get(key);
  if (!existing) return;
  const normalized = normalizeRceDevice(rawDevice, location.accountName);
  // Merge in place (not overwrite) — the push payload never carries `developerEnabled`/
  // `ecpSettingMode`/`isTv` at all (`enrichWithEcpMode` only runs on the list/get IPC calls, never
  // on this stream), so a flat overwrite would erase any enrichment already resolved.
  const merged = Object.assign(existing, normalized);
  renderRemoteLocations();
  const deviceKey = `${locationId}:${merged.ip}`;
  const connection = state.connectedDevices.get(deviceKey);
  if (connection) {
    updateDeviceOfflineState(deviceKey, rawDevice.status !== 'running', true);
    // `connectRceDevice` hands the panel a separate value-copy of the device (`deviceForPanel`),
    // not this same `location.devices` object reference — keep it in sync too, or the open panel's
    // own copy never sees this update at all.
    if (connection.device && connection.device !== merged) Object.assign(connection.device, normalized);
  }
  notifyDeviceEnrichmentChanged(deviceKey, merged);
}

function setupRceDeviceStateListener() {
  if (typeof window.roku?.onRceDeviceStateChanged !== 'function') return;
  window.roku.onRceDeviceStateChanged(({ name, deviceId, device }) => {
    for (const [locationId, location] of state.remoteLocations.entries()) {
      if (!isRceDevice(location) || location.accountName !== name) continue;
      applyRceDeviceUpdate(locationId, deviceId, device);
      return;
    }
  });
}

// Refresh a remote location (health check + capabilities + device discovery)
async function refreshRemoteLocation(locationId) {
  const location = state.remoteLocations.get(locationId);
  if (location && isRceDevice(location)) {
    await refreshRceLocation(locationId);
    autoConnectRememberedAsDiscovered();
    return;
  }
  if (!location) return;
  
  if (state.scanningLocations.has(locationId)) return;
  state.scanningLocations.add(locationId);
  
  location.status = 'connecting';
  renderRemoteLocations();
  
  try {
    // Health check
    const healthResult = await window.roku.remoteHealth(location.serverUrl);
    
    if (!healthResult.success) {
      location.status = 'offline';
      clearLocationDevicesExceptConnected(location, locationId);
      location.capabilities = null;
      state.scanningLocations.delete(locationId); // Delete BEFORE render
      renderRemoteLocations();
      return;
    }
    
    location.status = 'online';
    
    // Fetch server capabilities
    try {
      const capResult = await window.roku.remoteCapabilities(location.serverUrl);
      if (capResult.success && capResult.capabilities) {
        location.capabilities = capResult.capabilities;
        // `version` is actually the roku-dev-studio-api version the server bundles, not the
        // server's own release — kept under its historical (misleading) name for compatibility,
        // `serverVersion` is the server package's real version (added alongside it).
        location.apiVersion = capResult.version;
        location.serverVersion = capResult.serverVersion;
        devLog(`[Remote ${location.name}] Capabilities:`, location.capabilities);
      } else {
        // Server doesn't support capabilities endpoint - assume all features available
        location.capabilities = getDefaultCapabilities();
        devLog(`[Remote ${location.name}] Using default capabilities (server doesn't support /capabilities)`);
      }
    } catch (capError) {
      // Older server without capabilities endpoint - assume all features available
      location.capabilities = getDefaultCapabilities();
      devLog(`[Remote ${location.name}] Capabilities fetch failed, using defaults:`, errMessage(capError));
    }
    
    // Discover devices
    const discoveryStartTime = Date.now();
    devLog(`[Remote ${location.name}] Starting device discovery on ${location.serverUrl}`);
    try {
      const discoverResult = await window.roku.remoteDiscover(location.serverUrl);
      const discoveryDuration = Date.now() - discoveryStartTime;
      devLog(`[Remote ${location.name}] Discovery completed (${discoveryDuration}ms):`, {
        success: discoverResult.success,
        deviceCount: discoverResult.devices?.length || 0,
        error: discoverResult.error
      });
    
      if (discoverResult.success && discoverResult.devices && Array.isArray(discoverResult.devices)) {
      devLog(`[Remote ${location.name}] Found ${discoverResult.devices.length} device(s)`);
      // Update existing devices or add new ones (deduplicate by serial number)
      discoverResult.devices.forEach(device => {
        // Ensure device has required properties
        if (!device || !device.ip) {
          devLog(`[Remote ${location.name}] Skipping invalid device:`, device);
          return;
        }
        
        // Add location info to device
        device.locationId = locationId;
        device.locationName = location.name;
        device.serverUrl = location.serverUrl;
        device.isRemote = true;
        device.capabilities = location.capabilities; // Pass capabilities to device
        
        const deviceId = getDeviceId(device);
        const existingDevice = location.devices.get(deviceId);
        
        if (existingDevice) {
          // Device already exists - update IP if it changed
          if (existingDevice.ip !== device.ip) {
            devLog(`[Remote ${location.name}] Device ${deviceId} IP changed from ${existingDevice.ip} to ${device.ip}`);
            existingDevice.ip = device.ip;
          }
          // Update any other fields that might have changed, but preserve remote-specific properties.
          // `capabilities` is NOT preserved from the old value — `device.capabilities` was just set
          // a few lines up from `location.capabilities`, itself freshly re-fetched this same poll
          // (see `remoteCapabilities` above), so it's never stale here; keeping the old value once
          // truthy meant a device's tab-gating could never pick up a real capability change again.
          const preservedProps = {
            serverUrl: existingDevice.serverUrl || device.serverUrl,
            locationId: existingDevice.locationId || device.locationId,
            locationName: existingDevice.locationName || device.locationName,
            isRemote: existingDevice.isRemote !== undefined ? existingDevice.isRemote : device.isRemote,
            capabilities: device.capabilities
          };
          Object.assign(existingDevice, device, preservedProps);
        } else {
          // New device - add it
          devLog(`[Remote ${location.name}] Adding new device: ${device.deviceName} (${device.ip}), ID: ${deviceId}, serverUrl: ${device.serverUrl}`);
          location.devices.set(deviceId, device);
        }
      });
      
      // Remove devices that are no longer found (but keep connected ones)
      const foundDeviceIds = new Set(discoverResult.devices.map(d => {
        if (!d || !d.ip) return null;
        return getDeviceId(d);
      }).filter(Boolean));
      
      location.devices.forEach((device, deviceId) => {
        // Check if this device is connected by looking up its IP in connectedDevices
        if (device && device.ip) {
          const deviceKey = `${locationId}:${device.ip}`;
          if (!foundDeviceIds.has(deviceId) && !state.connectedDevices.has(deviceKey)) {
            location.devices.delete(deviceId);
          }
        }
      });
      } else if (discoverResult.success && (!discoverResult.devices || discoverResult.devices.length === 0)) {
        // Discovery succeeded but no devices found - clear non-connected devices
        devLog(`[Remote ${location.name}] Discovery succeeded but no devices found`);
        location.devices.forEach((device, deviceId) => {
          if (device && device.ip) {
            const deviceKey = `${locationId}:${device.ip}`;
            if (!state.connectedDevices.has(deviceKey)) {
              location.devices.delete(deviceId);
            }
          }
        });
      } else {
        devLog(`[Remote ${location.name}] Discovery failed:`, discoverResult.error || 'Unknown error');
      }
    } catch (error) {
      const discoveryDuration = Date.now() - discoveryStartTime;
      devLog(`[Remote ${location.name}] Discovery ERROR (${discoveryDuration}ms):`, errMessage(error));
      rendererError('[Remote %s] Discovery error: %s', location.name, error);
    }
    
    state.scanningLocations.delete(locationId); // Delete BEFORE render so UI shows "complete"
    autoConnectRememberedAsDiscovered();
    renderRemoteLocations();
  } catch (e) {
    rendererError('Failed to refresh remote location:', e);
    location.status = 'offline';
    location.capabilities = null;
    state.scanningLocations.delete(locationId); // Delete BEFORE render
    renderRemoteLocations();
    return;
  }
}

// Default capabilities for servers that don't support the /capabilities endpoint
function getDefaultCapabilities() {
  return {
    remote: true,
    apps: true,
    query: true,
    devApp: true,
    screenshot: true,
    console: true,
    debugger: true,
    appConnector: true,
    deepLink: true,
    networkInspector: { supported: true },
  };
}

// Refresh all Remote Locations
async function refreshAllRemoteLocations(opts?: { notifyStartup?: boolean }) {
  const notifyStartup = opts?.notifyStartup !== false;
  const promises = Array.from(state.remoteLocations.keys()).map(id => refreshRemoteLocation(id));
  await Promise.all(promises);
  if (notifyStartup) {
    startupRemoteScanComplete = true;
    void onStartupScansReady();
  }
}

// Render Remote Locations in sidebar
function renderRemoteLocations() {
  const container = document.getElementById('remoteLocationsContainer');
  
  if (!container) return;
  
  // Clear existing content
  container.innerHTML = '';
  
  state.remoteLocations.forEach((location, locationId) => {
    const section = createRemoteLocationSection(location);
    container.appendChild(section);
  });

  // Keep any open BrightScript Fiddle windows in sync with remote-location
  // device changes (new device discovered, location removed, etc.).
  try {
    const w = window as unknown as { __rdsFiddlePushDevices?: () => void };
    if (typeof w.__rdsFiddlePushDevices === 'function') w.__rdsFiddlePushDevices();
  } catch {
    /* ignore */
  }
}

// Create a collapsible remote location section with devices
function createRemoteLocationSection(location) {
  const isScanning = state.scanningLocations.has(location.id);
  const statusClass = location.status === 'online' ? 'online' : 
                      location.status === 'offline' ? 'offline' : '';
  
  // Check if this location was previously collapsed
  const isCollapsed = state.collapsedLocations && state.collapsedLocations.has(location.id);
  
  const section = document.createElement('div');
  section.className = `location-section remote ${statusClass} ${isCollapsed ? 'collapsed' : ''}`;
  section.dataset.locationId = location.id;
  
  // Count connected devices in this location
  let connectedCount = 0;
  location.devices.forEach((device, deviceId) => {
    const deviceKey = `${location.id}:${device.ip}`;
    if (state.connectedDevices.has(deviceKey)) connectedCount++;
  });
  
  const statusText = isScanning ? S.common.scanning :
    location.status === 'online' ? '' :
    location.status === 'offline' ? S.app.statusOffline :
    (location.status === 'connecting' || location.status === 'unknown') ? S.app.connecting : '';
  
  const isRce = isRceDevice(location);
  // RCE has no relay server / host:port — and no separate account identifier either: `addRceLocation`
  // always sets `accountName` to the exact same string as `name` (the account IS the location name),
  // so showing it here would just repeat the header line right above it. Omit the row for RCE rather
  // than render a guaranteed duplicate. It gets its own "User Info" modal (org/user/quota from
  // GET /user/me) rather than the relay's capability-matrix one, so the info button stays visible
  // for RCE too (see click handler below).
  const headerBottomText = isRce ? '' : `${escapeHtml(location.host)}:${location.port}`;
  const infoBtnTitle = isRce ? S.app.rceUserInfoTitle : S.app.serverInfoTitle;
  const infoBtnVisible = isRce || location.status === 'online';

  setSafeHTML(section, `
    <div class="location-header">
      <div class="location-header-top">
        <span class="location-status"></span>
        <span class="location-name">${escapeHtml(location.name)}</span>
        ${location.forgetOnQuit ? `<span class="location-ephemeral" title="${escapeHtml(S.app.locationForgetOnQuitTip)}">${icon('eye-off', 'icon-sm', 'icon-muted')}</span>` : ''}
        <button class="location-action-btn icon-btn info-location" title="${infoBtnTitle}" style="${infoBtnVisible ? '' : 'display:none'}">${icon('info', 'icon-sm')}</button>
        <button class="location-action-btn icon-btn primary refresh-location motion-keep${isScanning ? ' scanning' : ''}" title="${isScanning ? S.common.scanning : S.common.refresh}">${icon('refresh', 'icon-sm')}</button>
        <button class="location-action-btn icon-btn danger delete-location" title="${S.common.remove}">${icon('trash', 'icon-sm')}</button>
        <span class="location-toggle">${icon('chevron-down', 'icon-sm')}</span>
      </div>
      <div class="location-header-bottom">
        ${isRce ? '' : `<span class="location-server-url">${headerBottomText}</span>`}
        <span class="location-device-count">${S.app.deviceCount(location.devices.size)}</span>
      </div>
    </div>
    <div class="location-body">
      <div class="location-devices">
        ${location.devices.size === 0 ? 
          `<div class="location-empty motion-keep${isScanning || location.status === 'connecting' || location.status === 'unknown' ? ' scanning' : ''}">
            <div class="empty-icon">${icon(isScanning || location.status === 'connecting' || location.status === 'unknown' ? 'loader' : 'radar', 'icon-xl')}</div>
            <p>${isScanning ? S.app.scanningForDevices :
                 (location.status === 'connecting' || location.status === 'unknown') ? S.app.connectingToRelayServer :
                 location.status === 'offline' ? S.app.serverOffline :
                 S.app.noRokuDevicesFound}</p>
          </div>` : ''}
      </div>
    </div>
  `);
  
  // Add devices to the list (sorted: DEV-enabled first, then alphabetically by name)
  const devicesList = section.querySelector('.location-devices');
  if (location.devices.size > 0 && devicesList) {
    // Clear the empty state
    devicesList.innerHTML = '';
    
    // Convert to array and sort: DEV-enabled first, then by device name
    const sortedDevices = Array.from(location.devices.values()).sort((a: any, b: any) => {
      // DEV-enabled devices come first
      if (a.developerEnabled && !b.developerEnabled) return -1;
      if (!a.developerEnabled && b.developerEnabled) return 1;
      // Then sort alphabetically by device name
      const nameA = (a.deviceName || a.modelName || 'Unknown').toLowerCase();
      const nameB = (b.deviceName || b.modelName || 'Unknown').toLowerCase();
      return nameA.localeCompare(nameB);
    });
    
    sortedDevices.forEach(device => {
      // RCE devices have no ECP/console wiring yet (design doc §5) — Start/Stop is their one
      // control surface, so they get a row built for that instead of the LAN/relay device card
      // (which assumes an ip-based ECP connection).
      const deviceCard = isRce
        ? createRceDeviceCard(device as RceDeviceSummary, location.accountName, location.id)
        : createRemoteDeviceCard(device, location.id);
      devicesList.appendChild(deviceCard);
    });
  }
  
  // Toggle collapse on header click
  const header = section.querySelector('.location-header');
  header?.addEventListener('click', (e) => {
    // Don't toggle if clicking action buttons
    const t = e.target;
    if (t instanceof Element && t.closest('.location-actions')) return;
    
    section.classList.toggle('collapsed');
    
    // Remember collapsed state
    if (!state.collapsedLocations) state.collapsedLocations = new Set();
    if (section.classList.contains('collapsed')) {
      state.collapsedLocations.add(location.id);
    } else {
      state.collapsedLocations.delete(location.id);
    }
  });
  
  // Event handlers for action buttons
  const infoBtn = section.querySelector('.info-location');
  if (infoBtn) {
    infoBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const opener = infoBtn instanceof HTMLElement ? infoBtn : null;
      if (isRce) {
        void showRceUserInfo(location, opener);
      } else {
        showServerCapabilities(location, opener);
      }
    });
  }
  
  section.querySelector('.refresh-location')?.addEventListener('click', (e) => {
    e.stopPropagation();
    refreshRemoteLocation(location.id);
  });
  
  section.querySelector('.delete-location')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    const ok = await confirmModal({
      title: S.app.confirmRemoveLocation(location.name),
      body: S.app.removeLocationBody,
      confirmLabel: S.common.remove,
      danger: true,
      opener: e.currentTarget as HTMLElement
    });
    if (ok) removeRemoteLocation(location.id);
  });
  
  return section;
}

interface RceDeviceSummary {
  id: number;
  name: string;
  deviceType: string;
  status: string;
  serialNumber: string | null;
  lastSnapshotId: number | null;
  firmwareVersionId: string | null;
  /** Set by `normalizeRceDevice` — see its doc comment for why these four are synthesized. */
  ip: string;
  deviceName: string;
  isTv: boolean;
  kind: 'rce';
  // Rest of the raw `RceDevice` shape — present at runtime (normalizeRceDevice spreads the whole
  // object) but not used by the compact card, only by the Device Info modal.
  accountName?: string | null;
  lastSnapshotName?: string | null;
  createdAt?: string;
  note?: string | null;
  snapshots?: number[];
  runningDevice?: {
    startedAt: string | null;
    maxRuntime: number;
    instanceUuid: string;
    /** Device API host+path prefix — same field `enrichWithEcpMode` (rce-handlers.ts) reads
     *  main-process-side; present here too since `normalizeRceDevice` spreads the raw object. */
    instanceApiUrl?: string | null;
  } | null;
  /** Best-effort `query/device-info` enrichment (main process's `enrichWithEcpMode`) — only
   *  present once this device has actually been connected to at least once this session. */
  developerEnabled?: boolean;
  ecpSettingMode?: string;
}

/**
 * Briefly re-poll an RCE location after a Start/Stop call — `POST start`/`stop` return
 * `202 Accepted` (request queued), not the final state, and the device sits in `pending` for a
 * few seconds before flipping to `running`/`shutdown`. This is a bounded poll, not the push-based
 * `GET /devices/{id}/ws` stream design doc §5 designates as the eventual real mechanism — that's
 * still a separate, larger addition (a main-process-held connection broadcast to the renderer),
 * not silently folded into this button.
 */
function pollRceLocationBriefly(locationId: string): void {
  let attempts = 0;
  const interval = setInterval(() => {
    attempts += 1;
    void refreshRemoteLocation(locationId);
    if (attempts >= 5) clearInterval(interval);
  }, 3000);
}

/**
 * RCE device card — same `.device-card` markup/CSS classes and expand/collapse/Connect
 * conventions as `createRemoteDeviceCard` (LAN/relay devices), so an RCE device looks and behaves
 * like any other device card instead of the plain list row this used to be. Two things a physical
 * device doesn't have: a status badge (shutdown/pending/running replaces the Dev/ECP badges — an
 * RCE device's "is it reachable" question isn't ECP-mode, it's whether it's running at all) and a
 * Stop action (tucked into the header next to the collapse toggle, not a second full-width button,
 * so the one prominent action stays Start/Connect — matching the reference card's single button).
 */
function createRceDeviceCard(device: RceDeviceSummary, accountName: string, locationId: string): HTMLElement {
  const deviceKey = `${locationId}:${device.ip}`;
  const isConnected = state.connectedDevices.has(deviceKey);
  const connection = state.connectedDevices.get(deviceKey);
  const isActive = connection && state.activeTabId === connection.tabId;

  const storedMinimized = isDeviceMinimized(deviceKey);
  const isMinimized = storedMinimized !== null ? storedMinimized : false;

  const canStart = device.status === 'shutdown';
  const canStop = device.status === 'running';
  const isPending = device.status === 'pending';

  const card = document.createElement('div');
  card.className = `device-card${isConnected ? ' connected' : ''}${isActive ? ' active' : ''}${isMinimized ? ' minimized' : ''}`;
  card.dataset.deviceKey = deviceKey;
  card.dataset.locationId = locationId;

  const deviceTypeIcon = device.deviceType === 'tv' ? icon('tv', 'icon-sm') : icon('stb', 'icon-sm');
  const deviceTypeLabel = device.deviceType === 'tv' ? S.app.deviceTypeTv : S.app.deviceTypeStb;
  // Skip the status badge for a running device — the stop button right next to it already says
  // "this is running" (that's the only reason a stop action exists); shutdown/pending have no
  // such visual stand-in, so they keep it. "shutdown" reads as OFF instead — matches how a
  // physical device's own reachability badge is worded, and reads faster than the API's own enum.
  const statusBadgeText = (device.status === 'shutdown' ? S.app.rceStatusOff : device.status).toUpperCase();
  const statusBadge = canStop
    ? ''
    : `<span class="dev-badge enabled rce-status-badge rce-status-badge--${escapeHtml(device.status)}">${escapeHtml(statusBadgeText)}</span>`;
  const stopIconBtn = canStop
    ? `<button type="button" class="location-action-btn icon-btn danger rce-stop-btn" title="${S.app.rceStop}">${icon('stop', 'icon-sm')}</button>`
    : '';

  setSafeHTML(card, `
    <div class="device-card-header">
      <div class="device-card-header-left">
        <div class="device-card-thumb"></div>
        <div class="device-card-title-col">
          <div class="device-name">
            ${isConnected ? '<span class="status-dot motion-keep"></span>' : ''}
            ${escapeHtml(device.name)}
          </div>
        </div>
      </div>
      <div class="device-card-header-right">
        <span class="device-card-enrichment-badges">${renderDeviceCardBadges(device)}</span>
        ${statusBadge}
        ${stopIconBtn}
        <button class="device-toggle-btn" title="${isMinimized ? S.app.expand : S.app.minimize}">
          ${icon('chevron-down', 'icon-sm')}
        </button>
      </div>
    </div>
    <div class="device-card-compact">
      <span class="compact-model">${deviceTypeIcon} ${deviceTypeLabel}</span>
      <span class="compact-separator">•</span>
      <span class="compact-model">${escapeHtml(device.serialNumber || S.app.notAvailable)}</span>
    </div>
    <div class="device-details">
      <div class="device-detail">
        <span class="label">${S.app.labelType}</span>
        <span class="value">${deviceTypeIcon} ${deviceTypeLabel}</span>
      </div>
      <div class="device-detail">
        <span class="label">${S.app.labelStatus}</span>
        <span class="value">${escapeHtml(device.status)}</span>
      </div>
      <div class="device-detail">
        <span class="label">${S.app.labelSerial}</span>
        <span class="value device-serial" data-serial="${escapeHtml(device.serialNumber || '')}">${escapeHtml(device.serialNumber || S.app.notAvailable)}</span>
      </div>
      ${device.firmwareVersionId ? `
      <div class="device-detail">
        <span class="label">${S.app.labelFirmware}</span>
        <span class="value">${escapeHtml(device.firmwareVersionId)}</span>
      </div>` : ''}
    </div>
    <div class="device-actions">
      ${canStart ? `
      <div class="rce-start-split">
        <button class="connect-btn rce-start-btn">${S.app.rceStart}</button>
        <button type="button" class="connect-btn rce-start-caret" aria-haspopup="dialog" aria-expanded="false" title="${S.app.rceStartDeviceOptions}" aria-label="${S.app.rceStartDeviceOptionsAria}">
          ${icon('chevron-down', 'icon-xs')}
        </button>
      </div>` : ''}
      ${isPending ? `<button class="connect-btn" disabled>${S.app.rceStarting}</button>` : ''}
      ${canStop ? `<button class="connect-btn${isConnected ? ' connected' : ''} rce-connect-btn">${isConnected ? S.common.disconnect : S.common.connect}</button>` : ''}
    </div>
  `);

  // `device.isTv` is already set correctly by `normalizeRceDevice` — no override needed here.
  setDeviceCardThumbnail(card.querySelector('.device-card-thumb'), device, { isRemote: true, serverUrl: null });

  // Keep the Dev/ECP badges live for as long as this card stays in the DOM — see
  // `deviceEnrichmentListeners` near the hardware-image cache. Self-evicts on disconnect (cards have
  // no other teardown hook; they're fully rebuilt by `renderRemoteLocations()`).
  const badgesEl = card.querySelector('.device-card-enrichment-badges');
  const unsubscribeBadges = onDeviceEnrichmentChanged(deviceKey, (d) => {
    if (!card.isConnected) {
      unsubscribeBadges();
      return;
    }
    if (badgesEl instanceof HTMLElement) setSafeHTML(badgesEl, renderDeviceCardBadges(d));
  });

  const thumb = card.querySelector('.device-card-thumb');
  if (thumb instanceof HTMLElement) {
    thumb.classList.add('device-card-thumb--clickable');
    thumb.title = S.app.rceDeviceInfoTitle;
    thumb.addEventListener('click', (e) => {
      e.stopPropagation();
      openDeviceHardwareImageModal(device, { isRemote: true, serverUrl: null }, thumb);
    });
  }

  const toggleBtn = card.querySelector('.device-toggle-btn');
  if (toggleBtn instanceof HTMLElement) {
    const toggleMinimize = (e?: Event) => {
      if (e) e.stopPropagation();
      const nowMinimized = !card.classList.contains('minimized');
      card.classList.toggle('minimized');
      toggleBtn.title = nowMinimized ? S.app.expand : S.app.minimize;
      setDeviceMinimized(deviceKey, nowMinimized);
    };
    toggleBtn.addEventListener('click', toggleMinimize);

    card.addEventListener('click', (e) => {
      if (card.classList.contains('minimized')) {
        toggleMinimize(e);
      } else if (isConnected && connection) {
        activateTab(connection.tabId);
      }
    });
  }

  const startBtn = card.querySelector('.rce-start-btn');
  if (startBtn instanceof HTMLButtonElement) {
    startBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      // Pre-flight, client-side check — a device's snapshot's own recorded firmware can be
      // retired by Roku entirely (not just mismatched, which resolveStartParams already handles
      // server-side), which is what actually causes "Build validation failed" for an old device.
      // Block here instead of letting the plain button attempt a doomed call: it has no UI to let
      // the user pick a different firmware inline, unlike the "Options" caret's modal.
      const location = state.remoteLocations.get(locationId);
      const firmwareVersions: Array<{ firmwareVersionId: string; deviceType: string }> = location?.rceFirmwareVersions || [];
      if (device.firmwareVersionId && firmwareVersions.length > 0) {
        const validForType = firmwareVersions.filter((f) => f.deviceType === device.deviceType);
        if (validForType.length > 0 && !validForType.some((f) => f.firmwareVersionId === device.firmwareVersionId)) {
          showToast(
            S.app.actionFailedWith(S.app.atLocation(device.name, location?.name || accountName), S.app.rceFirmwareUnavailable(device.firmwareVersionId)),
            'error'
          );
          return;
        }
      }
      startBtn.disabled = true;
      // Immediate feedback — the card only picks up the real `pending` status (and this same
      // label) once `refreshRemoteLocation` below completes, which leaves an awkward gap showing
      // a disabled "Start" otherwise.
      startBtn.textContent = S.app.rceStarting;
      const result = await window.roku.rceStartDevice(accountName, device.id, {
        deviceType: device.deviceType
      });
      if (!result.success) {
        // Global toast, not scoped to this card — with multiple RCE locations/devices, a bare
        // error ("Build validation failed") doesn't say which one it's about.
        const locationName = state.remoteLocations.get(locationId)?.name || accountName;
        showToast(S.app.actionFailedWith(S.app.atLocation(device.name, locationName), result.error || S.app.unknownError), 'error');
        startBtn.disabled = false;
        startBtn.textContent = S.app.rceStart; // was overwritten to "Starting…" above
        return;
      }
      void refreshRemoteLocation(locationId);
      pollRceLocationBriefly(locationId);
    });
  }

  const startCaretBtn = card.querySelector('.rce-start-caret');
  if (startCaretBtn instanceof HTMLButtonElement) {
    startCaretBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const firmwareVersions = state.remoteLocations.get(locationId)?.rceFirmwareVersions || [];
      openRceStartDeviceModal(
        { name: device.name, deviceType: device.deviceType, firmwareVersionId: device.firmwareVersionId },
        firmwareVersions,
        () => window.roku.rceListSnapshots(accountName, device.id),
        async (opts) => {
          const result = await window.roku.rceStartDevice(accountName, device.id, {
            deviceType: device.deviceType,
            // Omit entirely rather than `snapshotId: undefined` — "Use this Snapshot" unchecked
            // means "no override", not "override with nothing".
            ...(opts.snapshotId != null ? { snapshotId: opts.snapshotId } : {}),
            ...(opts.firmwareVersionId != null ? { firmwareVersionId: opts.firmwareVersionId } : {}),
            maxRuntimeSeconds: opts.maxRuntimeSeconds
          });
          if (result.success) {
            void refreshRemoteLocation(locationId);
            pollRceLocationBriefly(locationId);
          }
          return result;
        },
        startCaretBtn
      );
    });
  }

  const connectBtn = card.querySelector('.rce-connect-btn');
  if (connectBtn instanceof HTMLButtonElement) {
    connectBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isConnected) {
        disconnectDevice(deviceKey);
      } else {
        connectRceDevice(device, locationId);
      }
    });
  }

  const stopBtn = card.querySelector('.rce-stop-btn');
  if (stopBtn instanceof HTMLButtonElement) {
    stopBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      stopBtn.disabled = true;
      const result = await window.roku.rceStopDevice(accountName, device.id);
      if (!result.success) {
        const locationName = state.remoteLocations.get(locationId)?.name || accountName;
        showToast(S.app.actionFailedWith(S.app.atLocation(device.name, locationName), result.error || S.app.unknownError), 'error');
        stopBtn.disabled = false;
        return;
      }
      void refreshRemoteLocation(locationId);
      pollRceLocationBriefly(locationId);
    });
  }

  return card;
}

// Show server capabilities in a modal/popup
// Most capabilities are plain booleans. Network Inspector is an object
// ({ supported, requiresRoot, isRoot }) because it needs root on the server, so it has a
// third "Needs root" state. Omitted/false → Not Supported. Shared by the Relay Server's
// showServerCapabilities and RCE's showRceUserInfo, so both info modals render the exact
// same capability-matrix markup off whatever `caps` bag each transport actually has.
function capStatus(caps: Record<string, unknown>, key: string): { cls: string; text: string } {
  if (key === 'networkInspector') {
    const ni = caps['networkInspector'] as
      | { supported?: boolean; requiresRoot?: boolean; isRoot?: boolean }
      | undefined;
    if (ni && ni.supported === true) return { cls: 'supported', text: S.app.capSupported };
    if (ni && ni.requiresRoot && ni.isRoot === false) return { cls: 'not-supported', text: S.app.capNeedsRoot };
    return { cls: 'not-supported', text: S.app.capNotSupported };
  }
  const enabled = caps[key] === true;
  return { cls: enabled ? 'supported' : 'not-supported', text: enabled ? S.app.capSupported : S.app.capNotSupported };
}

function renderCapabilitiesList(caps: Record<string, unknown>, opts: { withHeading?: boolean } = {}): string {
  const withHeading = opts.withHeading !== false;
  let capList = '';
  for (const [key, info] of Object.entries(S.app.serverCapabilities)) {
    const status = capStatus(caps, key);
    capList += `<div class="capability-item ${status.cls}">
      <span class="cap-indicator"></span>
      <div class="cap-info">
        <span class="cap-label">${info.label}</span>
        <span class="cap-desc">${info.desc}</span>
      </div>
      <span class="cap-status-text">${status.text}</span>
    </div>`;
  }
  return `<div class="server-capabilities">
    ${withHeading ? `<h4>${S.app.capabilitiesHeading}</h4>` : ''}
    <div class="capabilities-list">
      ${capList}
    </div>
  </div>`;
}

function showServerCapabilities(location, opener?: HTMLElement | null) {
  const caps = location.capabilities || {};
  const serverVersion = location.serverVersion || S.app.unknown;
  const apiVersion = location.apiVersion || S.app.unknown;

  const modalContent = `
    <div class="server-info-modal">
      <div class="server-info-header">
        <h3>${icon('server', 'icon-md')} ${escapeHtml(location.name)}</h3>
        <button class="modal-close close-modal-btn" title="${S.common.close}">${icon('x', 'icon-sm')}</button>
      </div>
      <div class="server-info-url">
        <span class="server-url-value location-server-url">${escapeHtml(location.host)}:${location.port}</span>
        <span class="server-version-group">
          <span class="server-version" title="${escapeHtml(S.app.serverVersionTitle)}">v${escapeHtml(serverVersion)}</span>
          <span class="server-version" data-tip-html="${escapeHtml(S.app.apiVersionTitleHtml)}">API v${escapeHtml(apiVersion)}</span>
        </span>
      </div>
      ${renderCapabilitiesList(caps)}
    </div>
  `;
  
  // Create and show modal
  const modal = document.createElement('div');
  modal.className = 'modal-overlay server-info-overlay';
  setSafeHTML(modal, modalContent);
  prepareModalOpenOrigin(modal, opener ?? null);
  document.body.appendChild(modal);
  modal.classList.add('modal-motion-enabled');
  playModalOpenMotion(modal);

  let detachEsc = () => {};
  const removeServerModal = () => {
    detachEsc();
    modal.remove();
  };
  const requestClose = () => {
    if (!modal.isConnected) return;
    closeModalWithOriginMotion(modal, removeServerModal);
  };

  modal.querySelector('.close-modal-btn')?.addEventListener('click', requestClose);
  attachBackdropClickToClose(modal, requestClose);
  detachEsc = attachEscToClose(requestClose);
}

/**
 * Small CSS-only bar chart for the User Info modal's usage section (`GET /usage/owner`,
 * falling back to `GET /usage/user` — see `IPC.RceGetUsage`'s handler). Returns '' when there
 * are no buckets so the caller can drop it in unconditionally.
 */
const RCE_USAGE_CHART_DAYS = 7;

function renderRceUsageChart(usage: { buckets: Array<{ start: string; stop: string; minutes: number }> }): string {
  const rawBuckets = usage.buckets || [];
  if (!rawBuckets.length) return '';

  // Re-aggregate the (hourly — see the rceGetUsage call site) buckets into local calendar days;
  // see bucketRceUsageByLocalDay's doc comment for why parsing the timestamp correctly isn't
  // enough on its own. The fetch window is padded by a day precisely so this always has a full 7
  // local days to take from, regardless of the viewer's UTC offset.
  //
  // The usage API only returns buckets for hours that actually had activity, so a day with ZERO
  // usage across all 24 hours has no bucket at all — `bucketRceUsageByLocalDay` never produces an
  // entry for it. Slicing that sparse result (the old `.slice(-N)`) silently dropped such days from
  // the x-axis entirely instead of showing them as empty bars (confirmed live: an idle Sunday
  // vanished, leaving a 6-day chart with Monday appearing to follow Saturday). Build the last
  // RCE_USAGE_CHART_DAYS CONSECUTIVE local days ending today instead, backfilling any day with no
  // matching bucket to 0 minutes, so the x-axis is always a contiguous week.
  const minutesByDay = new Map(
    bucketRceUsageByLocalDay(rawBuckets).map((d) => [`${d.date.getFullYear()}-${d.date.getMonth()}-${d.date.getDate()}`, d.minutes])
  );
  const today = new Date();
  const days: Array<{ date: Date; minutes: number }> = [];
  for (let i = RCE_USAGE_CHART_DAYS - 1; i >= 0; i--) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    days.push({ date, minutes: minutesByDay.get(key) ?? 0 });
  }

  const totalHours = Math.round((days.reduce((sum, d) => sum + d.minutes, 0) / 60) * 10) / 10;
  const maxMinutes = Math.max(1, ...days.map((d) => d.minutes));

  const barsHtml = days
    .map((d) => {
      const hours = Math.round((d.minutes / 60) * 10) / 10;
      const dayLabel = d.date.toLocaleDateString(undefined, { weekday: 'short' });
      const tooltip = S.app.rceUsageBarTooltip(d.date.toLocaleDateString(), S.app.rceUsageHoursValue(hours));
      const heightPct = Math.round((d.minutes / maxMinutes) * 100);
      // `.rce-usage-bar`'s `min-height` keeps a genuinely tiny-but-nonzero amount of usage from
      // rendering as an invisible 0px sliver — but applied to an ACTUAL zero it makes an idle day
      // look like it had some usage too. `.zero` opts out of that floor for exactly d.minutes === 0.
      const barClass = d.minutes === 0 ? 'rce-usage-bar zero' : 'rce-usage-bar';
      return `
        <div class="rce-usage-bar-col" title="${escapeHtml(tooltip)}">
          <div class="${barClass}" style="height: ${heightPct}%"></div>
          <span class="rce-usage-bar-label">${escapeHtml(dayLabel)}</span>
        </div>`;
    })
    .join('');

  return `
    <div class="rce-usage-section">
      <div class="rce-usage-header">
        <span class="rce-usage-title">${S.app.rceUsageHeading}</span>
        <span class="rce-usage-total">${S.app.rceUsageHoursValue(totalHours)}</span>
      </div>
      <div class="rce-usage-chart">${barsHtml}</div>
    </div>`;
}

// Show RCE account/org info in a modal — the RCE equivalent of showServerCapabilities above,
// but sourced from GET /user/me (org name, user, email, device/snapshot/runtime quota) instead
// of a relay server's capability matrix, since RCE has neither concept.
//
// Capabilities are synthesized client-side (no network call), so the modal opens immediately on
// that tab; User Info's rows/usage chart are NOT fetched before opening — they load into that
// tab's own panel (replacing a loading spinner) once the two RCE Core API calls resolve, via
// `loadRceUserInfoTab` below, so a slow (or failed) network round trip never delays the modal
// itself from appearing.
function showRceUserInfo(location, opener?: HTMLElement | null): void {
  const btn = opener instanceof HTMLButtonElement ? opener : null;

  const modalContent = `
    <div class="server-info-modal rce-info-modal">
      <div class="server-info-header">
        <h3>
          <span class="rce-info-brand" title="${S.app.rceCloudEmulatorTitle}"><img src="assets/roku-logo.svg" class="rce-info-brand-logo" alt="Roku">${icon('cloud', 'rce-info-brand-cloud')}</span>
          ${escapeHtml(location.name)}
        </h3>
        <button class="modal-close close-modal-btn" title="${S.common.close}">${icon('x', 'icon-sm')}</button>
      </div>
      <div class="rce-info-tabs" role="tablist">
        <button type="button" class="rds-tab rce-info-tab active" data-tab="capabilities" role="tab" aria-selected="true">${S.app.capabilitiesHeading}</button>
        <button type="button" class="rds-tab rce-info-tab" data-tab="user" role="tab" aria-selected="false">${S.app.rceUserInfoTitle}</button>
      </div>
      <div class="rce-info-tab-panel" data-tab-panel="capabilities">
        ${renderCapabilitiesList(RCE_CAPABILITY_INFO, { withHeading: false })}
      </div>
      <div class="rce-info-tab-panel" data-tab-panel="user" hidden>
        <div class="rce-info-loading">
          <span class="rce-info-spinner motion-keep" aria-hidden="true"></span>
          ${S.app.rceUserInfoLoading}
        </div>
      </div>
    </div>
  `;

  const modal = document.createElement('div');
  modal.className = 'modal-overlay server-info-overlay';
  setSafeHTML(modal, modalContent);
  prepareModalOpenOrigin(modal, opener ?? null);
  document.body.appendChild(modal);
  modal.classList.add('modal-motion-enabled');
  playModalOpenMotion(modal);

  const dialogSurface = modal.querySelector('.rce-info-modal');
  modal.querySelectorAll<HTMLButtonElement>('.rce-info-tab').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const tabKey = tabBtn.dataset.tab;
      animateHeight(dialogSurface, () => {
        modal.querySelectorAll<HTMLButtonElement>('.rce-info-tab').forEach((btn2) => {
          const active = btn2 === tabBtn;
          btn2.classList.toggle('active', active);
          btn2.setAttribute('aria-selected', String(active));
        });
        modal.querySelectorAll<HTMLElement>('.rce-info-tab-panel').forEach((panel) => {
          panel.hidden = panel.dataset.tabPanel !== tabKey;
        });
      });
    });
  });

  let detachEsc = () => {};
  const removeModal = () => {
    detachEsc();
    modal.remove();
  };
  const requestClose = () => {
    if (!modal.isConnected) return;
    closeModalWithOriginMotion(modal, removeModal);
  };

  modal.querySelector('.close-modal-btn')?.addEventListener('click', requestClose);
  attachBackdropClickToClose(modal, requestClose);
  detachEsc = attachEscToClose(requestClose);
  if (btn) btn.disabled = false;

  void loadRceUserInfoTab(location, modal, dialogSurface);
}

/**
 * Fetches User Info's rows + usage chart for an already-open `showRceUserInfo` modal and
 * replaces that tab's loading spinner in place once they resolve. Split out from
 * `showRceUserInfo` so the modal's open animation never waits on either RCE Core API call.
 */
async function loadRceUserInfoTab(location, modal: HTMLElement, dialogSurface: Element | null): Promise<void> {
  const userPanel = modal.querySelector<HTMLElement>('[data-tab-panel="user"]');
  const renderInto = (html: string) => {
    if (!modal.isConnected || !userPanel) return; // modal was closed before data arrived
    animateHeight(dialogSurface, () => setSafeHTML(userPanel, html));
  };

  try {
    const usageEnd = new Date();
    // Padded to 8 days (not 7) and fetched hourly, not daily: `24h` buckets aggregate on UTC
    // midnight boundaries server-side, which is a different window than the viewer's local
    // calendar day — no amount of client-side re-labeling fixes minutes that were summed into the
    // wrong bucket to begin with. Fetching `1h` and re-aggregating locally (renderRceUsageChart,
    // via bucketRceUsageByLocalDay) is the only correct way to get true local-day totals; the
    // extra day of padding guarantees a full 7 local days are available after that re-bucketing
    // regardless of the viewer's UTC offset or time of day.
    const usageStart = new Date(usageEnd.getTime() - 8 * 24 * 60 * 60 * 1000);
    // Usage always needs a fresh call (it's the one thing that actually changes), fired
    // immediately so it runs concurrently with any cache-miss user-info fetch below.
    const usagePromise = window.roku.rceGetUsage(location.accountName, usageStart.toISOString(), usageEnd.toISOString(), '1h');
    // user/me (name/email/org quotas, including the live device count) is cached on the location
    // object so reopening the modal doesn't re-fetch it every time — invalidated by
    // refreshRceLocation whenever the account's actual device set changes (see its comment), and
    // naturally reset by removing/re-adding the location (a fresh object with no cache).
    let result = location.rceUserInfo;
    if (!result) {
      result = await window.roku.rceGetUserInfo(location.accountName);
      if (result?.success) location.rceUserInfo = result;
    }
    const usageResult = await usagePromise;
    if (!result || !result.success || !result.user) {
      renderInto(`<p class="rce-info-error">${escapeHtml((result && result.error) || S.app.rceUserInfoLoadFailed)}</p>`);
      return;
    }

    const user = result.user;
    const org = user.organisation || {};
    const currentDevices = org.currentDevices || {};
    const usedDevices = (currentDevices.tv ?? 0) + (currentDevices.stb ?? 0);
    const runtimeHours = org.maxProjectRuntime ? Math.round(org.maxProjectRuntime / 3600) : 0;
    const usageHtml = usageResult && usageResult.success && usageResult.usage ? renderRceUsageChart(usageResult.usage) : '';

    // `mask` (3rd tuple element) — Privacy Mode ("Mask IPs and Serial Numbers") CSS-blurs
    // `.info-value[data-privacy="mask"]` (see index.html's privacy-mode rules); User/Email are the
    // two personally-identifying fields here, unlike Organization/Devices/Snapshots/Max Runtime.
    const rows: Array<[string, string, boolean?]> = [
      [S.app.rceUserInfoOrganization, escapeHtml(user.username || S.app.unknown)],
      [S.app.rceUserInfoName, escapeHtml(user.fullName || S.app.unknown), true],
      [S.app.rceUserInfoEmail, escapeHtml(user.email || S.app.unknown), true],
      [S.app.rceUserInfoDevices, S.app.rceUserInfoDevicesValue(usedDevices, org.maxDevices ?? 0)],
      [S.app.rceUserInfoSnapshots, String(org.maxSnapshots ?? 0)],
      [S.app.rceUserInfoMaxRuntime, S.app.rceUserInfoRuntimeValue(runtimeHours)]
    ];
    const rowsHtml = rows
      .map(
        ([label, value, mask]) => `
      <div class="rce-info-row">
        <span class="rce-info-label">${label}</span>
        <span class="rce-info-value${mask ? ' info-value' : ''}"${mask ? ' data-privacy="mask"' : ''}>${value}</span>
      </div>`
      )
      .join('');

    renderInto(`
      <div class="rce-info-rows">
        ${rowsHtml}
      </div>
      ${usageHtml}
    `);
  } catch (error) {
    renderInto(`<p class="rce-info-error">${escapeHtml(errMessage(error) || S.app.rceUserInfoLoadFailed)}</p>`);
  }
}

/**
 * RCE-specific detail rows (org/created/snapshot/uptime/...) folded into the shared "Device Info"
 * modal (`openDeviceHardwareImageModal`) below for `device.kind === 'rce'` — everything here
 * already arrived on `device` via `normalizeRceDevice`'s full-object spread (see `RceDevice` in
 * roku-dev-studio-rce/types.ts), no IPC round-trip needed. The Organization row is the one
 * exception — `device.accountName` is the *RDS location's* display name (the label the user typed
 * into the Add Location form, used as the secret-store lookup key — see `addRceLocation`), not the
 * real RCE organization, so it's rendered as a placeholder here and filled in asynchronously by the
 * caller once `GET /user/me` resolves (see the `data-row="organization"` marker below).
 */
function formatRceHoursMinutes(totalSeconds: number): string {
  const totalMinutes = Math.floor(totalSeconds / 60);
  return S.app.rceDeviceInfoDurationValue(Math.floor(totalMinutes / 60), totalMinutes % 60);
}

function buildRceDeviceInfoRows(
  device: RceDeviceSummary
): Array<{ key?: string; label?: string; value: string; bar?: { percent: number; elapsedText: string; rightText: string } }> {
  const running = device.runningDevice;
  const rows: Array<{ key?: string; label?: string; value: string; bar?: { percent: number; elapsedText: string; rightText: string } }> = [
    { key: 'organization', label: S.app.rceUserInfoOrganization, value: S.app.notAvailable },
    { label: S.app.labelType, value: device.deviceType === 'tv' ? S.app.deviceTypeTv : S.app.deviceTypeStb },
    { label: S.app.labelStatus, value: escapeHtml(device.status) },
    { label: S.app.rceDeviceInfoCreated, value: device.createdAt ? parseRceUtcTimestamp(device.createdAt).toLocaleString() : S.app.notAvailable },
    { label: S.app.labelFirmware, value: escapeHtml(device.firmwareVersionId || S.app.notAvailable) },
    { label: S.app.rceDeviceInfoLastSnapshot, value: escapeHtml(device.lastSnapshotName || S.app.notAvailable) },
    { label: S.app.labelSnapshots, value: String(device.snapshots?.length ?? 0) }
  ];

  if (running?.instanceUuid) {
    rows.push({ label: S.app.rceDeviceInfoInstanceId, value: escapeHtml(running.instanceUuid) });
  }

  if (device.note) {
    rows.push({ label: S.app.rceDeviceInfoNote, value: escapeHtml(device.note) });
  }

  if (running?.startedAt) {
    const elapsedSeconds = Math.max(0, (Date.now() - parseRceUtcTimestamp(running.startedAt).getTime()) / 1000);
    const totalSeconds = Math.max(elapsedSeconds, running.maxRuntime);
    const remainingSeconds = Math.max(0, running.maxRuntime - elapsedSeconds);
    rows.push({
      value: '',
      bar: {
        percent: totalSeconds > 0 ? Math.min(100, (elapsedSeconds / totalSeconds) * 100) : 0,
        elapsedText: formatRceHoursMinutes(elapsedSeconds),
        rightText: `${formatRceHoursMinutes(remainingSeconds)} / ${formatRceHoursMinutes(running.maxRuntime)}`
      }
    });
  }

  return rows;
}

// Create a device card for remote device (matching local device card format)
function createRemoteDeviceCard(device, locationId) {
  const deviceKey = `${locationId}:${device.ip}`;
  const isConnected = state.connectedDevices.has(deviceKey);
  const connection = state.connectedDevices.get(deviceKey);
  const isActive = connection && state.activeTabId === connection.tabId;
  const isOffline = isConnected && connection?.isReachable === false; // same derivation as createDeviceCard
  const isDeveloperEnabled = device.developerEnabled === true;
  const isTv = device.isTv === true;
  
  // Determine minimized state: stored preference, or default (non-dev = minimized)
  const storedMinimized = isDeviceMinimized(deviceKey);
  const isMinimized = storedMinimized !== null ? storedMinimized : !isDeveloperEnabled;
  
  const card = document.createElement('div');
  card.className = `device-card${isConnected ? ' connected' : ''}${isOffline ? ' disconnected' : ''}${isActive ? ' active' : ''}${!isDeveloperEnabled ? ' not-dev-enabled' : ''}${isMinimized ? ' minimized' : ''}`;
  card.dataset.deviceKey = deviceKey;
  card.dataset.ip = device.ip;
  card.dataset.locationId = locationId;

  const softwareBuild = device.softwareBuild ? ` (${device.softwareBuild})` : '';
  const deviceType = isTv ? `${icon('tv', 'icon-sm')} ${S.app.deviceTypeTv}` : `${icon('stb', 'icon-sm')} ${S.app.deviceTypeStb}`;
  
  setSafeHTML(card, `
    <div class="device-card-header">
      <div class="device-card-header-left">
        <div class="device-card-thumb"></div>
        <div class="device-card-title-col">
          <div class="device-name">
            ${isConnected ? `<span class="status-dot motion-keep${isOffline ? ' offline' : ''}"></span>` : ''}
            ${escapeHtml(device.deviceName || device.modelName || S.app.unknownRoku)}
          </div>
        </div>
      </div>
      <div class="device-card-header-right">
        <span class="device-card-enrichment-badges">${renderDeviceCardBadges(device)}</span>
        <button class="device-toggle-btn" title="${isMinimized ? S.app.expand : S.app.minimize}">
          ${icon('chevron-down', 'icon-sm')}
        </button>
      </div>
    </div>
    <div class="device-card-compact">
      <span class="compact-ip device-ip">${escapeHtml(device.ip)}</span>
      <span class="compact-separator">•</span>
      <span class="compact-model">${escapeHtml(device.modelName || device.modelNumber || 'Roku')}</span>
    </div>
    <div class="device-details">
      <div class="device-detail">
        <span class="label">${S.app.labelType}</span>
        <span class="value">${deviceType}</span>
      </div>
      <div class="device-detail">
        <span class="label">${S.app.labelIp}</span>
        <span class="value device-ip">${escapeHtml(device.ip)}</span>
      </div>
      <div class="device-detail">
        <span class="label">${S.app.labelModel}</span>
        <span class="value">${escapeHtml(device.modelNumber || S.app.notAvailable)}</span>
      </div>
      <div class="device-detail">
        <span class="label">${S.app.labelSerial}</span>
        <span class="value device-serial" data-serial="${escapeHtml(device.serialNumber || '')}">${escapeHtml(device.serialNumber || S.app.notAvailable)}</span>
      </div>
      ${device.softwareVersion ? `
      <div class="device-detail">
        <span class="label">${S.app.labelSw}</span>
        <span class="value">${escapeHtml(device.softwareVersion)}${escapeHtml(softwareBuild)}</span>
      </div>
      ` : ''}
    </div>
    <div class="device-actions">
      ${isOffline
        ? `<button class="connect-btn connected offline" disabled>${S.app.offlineStatus}</button>`
        : `<button class="connect-btn${isConnected ? ' connected' : ''}">${isConnected ? S.common.disconnect : S.common.connect}</button>`}
    </div>
  `);

  setDeviceCardThumbnail(card.querySelector('.device-card-thumb'), device, {
    isRemote: true,
    serverUrl: device.serverUrl || null
  });

  // Keep the Dev/ECP badges live for as long as this card stays in the DOM — see
  // `deviceEnrichmentListeners` near the hardware-image cache. Self-evicts on disconnect (cards have
  // no other teardown hook; they're fully rebuilt by `renderRemoteLocations()`).
  const badgesEl = card.querySelector('.device-card-enrichment-badges');
  const unsubscribeBadges = onDeviceEnrichmentChanged(deviceKey, (d) => {
    if (!card.isConnected) {
      unsubscribeBadges();
      return;
    }
    if (badgesEl instanceof HTMLElement) setSafeHTML(badgesEl, renderDeviceCardBadges(d));
  });

  // Toggle minimize/expand
  const toggleBtn = card.querySelector('.device-toggle-btn');
  const connectBtn = card.querySelector('.connect-btn');
  if (!(toggleBtn instanceof HTMLElement) || !(connectBtn instanceof HTMLElement)) {
    return card;
  }
  const toggleMinimize = (e?: Event) => {
    if (e) e.stopPropagation();
    const nowMinimized = !card.classList.contains('minimized');
    card.classList.toggle('minimized');
    toggleBtn.title = nowMinimized ? S.app.expand : S.app.minimize;
    setDeviceMinimized(deviceKey, nowMinimized);
  };
  toggleBtn.addEventListener('click', toggleMinimize);
  
  // Connect/Disconnect button handler
  connectBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isConnected) {
      disconnectDevice(deviceKey);
    } else {
      connectRemoteDevice(device, locationId);
    }
  });
  
  // Click card: expand if minimized, or activate tab if connected
  card.addEventListener('click', (e) => {
    if (card.classList.contains('minimized')) {
      toggleMinimize(e);
    } else if (isConnected && connection) {
      activateTab(connection.tabId);
    }
  });
  
  card.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showDeviceContextMenu(device);
  });
  
  return card;
}

/** Capabilities reported for every RCE device connection — ECP-powered tabs, the debug console,
 *  Dev App (sideload + live video, design doc §7/§8), and App Connector (RALE, confirmed live
 *  2026-09-12) on; Network Inspector still off. See createRceApiAdapter's header and design doc
 *  §6 for what's aspirational vs. actually built. */
const RCE_DEVICE_CAPABILITIES = {
  remote: true,
  apps: true,
  query: true,
  devApp: true,
  console: true,
  appConnector: true,
  // Object shape, not a plain `false` — `applyCapabilities`'s networkInspector branch reads
  // `capabilities.networkInspector?.supported !== false`, and optional chaining only
  // short-circuits on null/undefined, not `false`, so a bare boolean here would silently read
  // as enabled. (Currently inert either way: the Network tab's real visibility gate is the
  // MITM/hotspot-detection path in `syncNetworkTabForConnectedDevice`, which never fires for
  // RCE since `createRceApiAdapter` has no `networkStatus` method — but keep the shape correct
  // so this doesn't become a live bug if `applyCapabilities` ever gains a "show" branch.)
  networkInspector: { supported: false }
} as const;

/** Same feature set as `RCE_DEVICE_CAPABILITIES`, but shaped to match `S.app.serverCapabilities`'s
 *  full 11-key label set (adds screenshot/debugger/deepLink/screenRelay, which have no dedicated
 *  tab to gate and so aren't in `RCE_DEVICE_CAPABILITIES`) — feeds the capability matrix in the
 *  "User Info" modal (`showRceUserInfo`), the RCE equivalent of a Relay Server's
 *  `showServerCapabilities`. screenshot: classic plugin_inspect via the RCE `/sideload` proxy,
 *  ported from the RokuCommunity VS Code extension's reference `roku-deploy` implementation —
 *  wired into `createRceApiAdapter.screenshot`. debugger: matches `debuggerSupported: true` in
 *  `createRceApiAdapter` — confirmed working live 2026-09-12 (sideload with the "Sideload with
 *  Debugging" checkbox against a running instance, Attach succeeds).
 *  screenRelay: the live WebRTC video feed that replaces the Screenshot card for a connected RCE
 *  device (`renderer/components/dev-app/index.ts`'s `isRceDevice` branch) — RCE-only, no physical/
 *  relay-server equivalent. */
const RCE_CAPABILITY_INFO = {
  ...RCE_DEVICE_CAPABILITIES,
  screenshot: true,
  debugger: true,
  deepLink: true,
  screenRelay: true
} as const;

/**
 * Connect to a running RCE device — mirrors `connectRemoteDevice` below structurally (same tab/
 * panel/state.connectedDevices machinery), but only reachable for `status === 'running'` devices
 * (design doc §5/§10: an RCE device has no ECP surface at all until it's actually booted, unlike
 * a LAN device which is either reachable or not regardless of a "started" concept).
 */
function connectRceDevice(device, locationId, opts?: ConnectOrigin): Promise<void> {
  // Single-flight per device: the connect awaits a network fetch between its "already connected?"
  // check and creating the tab, so two overlapping callers (startup auto-connect + a relay run, a
  // card click during either) would otherwise both pass the check and open two tabs.
  return singleFlight(rceConnectInFlight, `${locationId}:${device.ip}`, () => connectRceDeviceNow(device, locationId, opts));
}
const rceConnectInFlight = new Map<string, Promise<void>>();

async function connectRceDeviceNow(device, locationId, opts?: ConnectOrigin): Promise<void> {
  if (device.status !== 'running') return;
  const location = state.remoteLocations.get(locationId);
  if (!location) {
    rendererError('Cannot connect to RCE device: location not found', locationId);
    return;
  }

  const deviceKey = `${locationId}:${device.ip}`;
  if (state.connectedDevices.has(deviceKey)) {
    activateTab(state.connectedDevices.get(deviceKey).tabId);
    return;
  }

  // Fetch a fresh device record before connecting rather than trusting whatever the last list
  // refresh cached — unverified whether `GET /devices` (list) populates
  // `running_device.instance_api_url` as completely as `GET /devices/{id}` does (design doc §4
  // flags per-device instance-URL resolution as a real risk, not a hypothetical one). One extra
  // round-trip at connect time is cheap; doing this per-keypress would not be.
  let freshDevice = device;
  try {
    const fresh = await window.roku.rceGetDevice(location.accountName, device.id);
    if (fresh.success && fresh.device) {
      freshDevice = normalizeRceDevice(fresh.device, location.accountName);
      location.devices.set(`rce-device-${device.id}`, freshDevice);
    }
  } catch (e) {
    rendererError('Failed to fetch fresh RCE device before connecting:', e);
  }

  if (freshDevice.status !== 'running') {
    showToast(S.app.rceNoLongerRunning, 'error');
    renderRemoteLocations();
    return;
  }

  // `accountName` travels on a copy of the device object (not the shared `location.devices`
  // entry) since `createApiAdapter`/`createRceApiAdapter`'s branch in `createDevicePanel` reads
  // it straight off `device` — keeps that function's signature unchanged for the LAN/relay path.
  const deviceForPanel = { ...freshDevice, accountName: location.accountName, capabilities: RCE_DEVICE_CAPABILITIES };

  const tabId = `tab-rce-${locationId}-${freshDevice.id}`;
  const tab = createTab(deviceForPanel, tabId);
  const tabName = tab.querySelector('.tab-name');
  if (tabName instanceof HTMLElement) {
    tabName.title = S.app.atLocation(freshDevice.deviceName, location.name);
  }
  elements.tabBar.insertBefore(tab, elements.tabBar.querySelector('.tab-placeholder'));

  const panel = createDevicePanel(deviceForPanel, tabId, true, null, locationId);
  elements.tabContentArea.appendChild(panel);

  state.connectedDevices.set(deviceKey, {
    device: deviceForPanel,
    tabId,
    locationId,
    isRemote: true,
    kind: 'rce',
    accountName: location.accountName
  });

  tab.dataset.deviceKey = deviceKey;
  tab.dataset.ip = device.ip;

  activateTab(tabId);
  renderRemoteLocations();
  pushDeviceListToMcpBridge();

  if (AUTO_CONNECT_LAST_DEVICE_ENABLED && opts?.origin !== 'auto') {
    rememberedDevices.undismiss(`${locationId}:${device.ip}`);
    addRememberedDeviceToListIfEnabled(
      { ip: freshDevice.ip, serialNumber: freshDevice.serialNumber, accountName: location.accountName },
      'rce',
      locationId
    );
  }
}

/**
 * Resolve a `state.remoteLocations` id from a stored hint. Location ids are minted per add
 * (`generateLocationId`), so anything that snapshots one — Sideload Relay targets, the remembered
 * auto-connect list — goes stale the moment that location is removed and re-added. The stable
 * identity is the `serverUrl` (RDS Relay; `addRemoteLocation` already dedupes on it) or the
 * `accountName` (RCE). Id first, stable identity second, `null` when nothing matches — callers
 * must NOT open a tab on a `null`/unresolved id (it duplicates the device's real tab as "@ Remote").
 */
function resolveRemoteLocationId(hint: { locationId?: string; serverUrl?: string; accountName?: string }): string | null {
  if (hint.locationId && state.remoteLocations.has(hint.locationId)) return hint.locationId;
  const norm = (u: unknown) => (typeof u === 'string' ? u.trim().replace(/\/+$/, '').toLowerCase() : '');
  const url = norm(hint.serverUrl);
  for (const [id, loc] of state.remoteLocations) {
    if (isRceDevice(loc)) {
      if (hint.accountName && loc.accountName === hint.accountName) return id;
    } else if (url && norm(loc.serverUrl) === url) {
      return id;
    }
  }
  return null;
}

function connectRemoteDevice(device, locationId, opts?: ConnectOrigin) {
  const deviceKey = `${locationId}:${device.ip}`;

  // Unknown location = refuse, even when the caller supplied a serverUrl: a tab keyed on an id no
  // location owns is invisible to every later lookup, so it duplicates the device's real tab.
  const location = state.remoteLocations.get(locationId);
  if (!location) {
    rendererError('Cannot connect to remote device: location not found', locationId);
    return;
  }
  if (!device.serverUrl) device.serverUrl = location.serverUrl;
  
  if (state.connectedDevices.has(deviceKey)) {
    // Already connected, just activate the tab
    const connection = state.connectedDevices.get(deviceKey);
    activateTab(connection.tabId);
    return;
  }
  
  const tabId = `tab-remote-${locationId}-${device.ip.replace(/\./g, '-')}`;
  
  // Create tab
  const tab = createTab(device, tabId);
  // Add location indicator to tab
  const tabName = tab.querySelector('.tab-name');
  if (tabName instanceof HTMLElement) {
    setSafeHTML(tabName, icon('globe', 'icon-sm', 'icon-cyan') + ' ' + escapeHtml(device.deviceName));
    tabName.title = S.app.atLocation(device.deviceName, location?.name || S.app.remote);
  }
  elements.tabBar.insertBefore(tab, elements.tabBar.querySelector('.tab-placeholder'));
  
  // Create tab panel using the unified createDevicePanel with remote flag
  const panel = createDevicePanel(device, tabId, true, device.serverUrl, locationId);
  elements.tabContentArea.appendChild(panel);
  
  // Store connection with location info
  state.connectedDevices.set(deviceKey, { 
    device, 
    tabId, 
    locationId,
    isRemote: true,
    serverUrl: device.serverUrl
  });
  
  // Also add the tab dataset for disconnect
  tab.dataset.deviceKey = deviceKey;
  tab.dataset.ip = device.ip;
  
  // Activate the new tab
  activateTab(tabId);
  
  // Update Remote Locations list
  renderRemoteLocations();

  pushDeviceListToMcpBridge();

  if (AUTO_CONNECT_LAST_DEVICE_ENABLED && opts?.origin !== 'auto') {
    rememberedDevices.undismiss(deviceKey);
    addRememberedDeviceToListIfEnabled(device, 'remote', locationId);
  }
}

// Note: createRemoteDevicePanel and setupXxxForRemote helpers have been removed.
// Remote devices now use the unified createDevicePanel with the API adapter pattern.
// See createApiAdapter() and the isRemote parameter of createDevicePanel().

// Removed ~1500 lines of duplicate code that handled remote devices separately.
// The unified approach uses createApiAdapter() to abstract local vs remote API calls,
// allowing all setup functions (setupRemoteControls, setupApps, etc.) to work for both
// local and remote devices with a single implementation.

// ============================================
// DOM Elements (initialized after DOM ready)
// ============================================

interface AppDomElements {
  scanBtn: HTMLElement | null;
  titlebarScanBtn: HTMLButtonElement | null;
  deviceList: HTMLElement | null;
  emptyState: HTMLElement | null;
  manualIp: HTMLInputElement | null;
  manualConnectBtn: HTMLButtonElement | null;
  tabBar: HTMLElement;
  tabContentArea: HTMLElement;
  welcomePanel: HTMLElement;
  devicePanelTemplate: HTMLTemplateElement;
  addLocationBtn: HTMLElement | null;
  addLocationModal: HTMLElement | null;
  locationName: HTMLInputElement | null;
  locationHost: HTMLInputElement | null;
  locationPort: HTMLInputElement | null;
  addLocationClose: HTMLButtonElement | null;
  confirmAddLocation: HTMLButtonElement | null;
  remoteLocationsContainer: HTMLElement | null;
  localDevicesSection: HTMLElement | null;
  localDevicesHeader: HTMLElement | null;
  localDevicesBody: HTMLElement | null;
}

let elements = {} as AppDomElements;

// Note: setupXxxForRemote helpers have been removed.
// Remote devices now use the unified createDevicePanel with the API adapter pattern.


// ============================================
// Device Discovery
// ============================================

// Get unique device ID from serial number (or fallback to IP if serial is missing)
function getDeviceId(device) {
  return deviceKey({ serial: device.serialNumber, ip: device.ip });
}

function parseAutoConnectDeviceEntry(raw: unknown): AutoConnectDeviceEntry | null {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== 1) return null;
  if (o.kind !== 'local' && o.kind !== 'remote' && o.kind !== 'rce') return null;
  if (typeof o.ip !== 'string' || o.ip.trim() === '') return null;
  if (isRemoteDevice(o)) {
    if (typeof o.locationId !== 'string' || o.locationId.trim() === '') return null;
  }
  if (isRceDevice(o)) {
    if (typeof o.locationId !== 'string' || o.locationId.trim() === '') return null;
    if (typeof o.accountName !== 'string' || o.accountName.trim() === '') return null;
  }
  const serial =
    typeof o.serialNumber === 'string' && o.serialNumber.trim() !== '' ? o.serialNumber.trim() : undefined;
  const serverUrl =
    typeof o.serverUrl === 'string' && o.serverUrl.trim() !== '' ? o.serverUrl.trim() : undefined;
  const locationId =
    typeof o.locationId === 'string' && o.locationId.trim() !== '' ? o.locationId.trim() : undefined;
  const accountName =
    typeof o.accountName === 'string' && o.accountName.trim() !== '' ? o.accountName.trim() : undefined;
  return {
    v: 1,
    kind: o.kind,
    ip: o.ip.trim(),
    ...(serial ? { serialNumber: serial } : {}),
    ...(locationId ? { locationId } : {}),
    ...(serverUrl ? { serverUrl } : {}),
    ...(accountName ? { accountName } : {})
  };
}

function parseRememberedDeviceList(raw: unknown): AutoConnectDeviceEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: AutoConnectDeviceEntry[] = [];
  for (const item of raw) {
    const e = parseAutoConnectDeviceEntry(item);
    if (e) out.push(e);
  }
  return out;
}

function autoConnectEntryKey(e: AutoConnectDeviceEntry): string {
  if (isLocalDevice(e)) {
    const id = (e.serialNumber && e.serialNumber.trim()) || e.ip;
    return `local:${id}`;
  }
  if (isRceDevice(e)) {
    return `rce:${e.accountName}:${e.locationId}:${e.ip}`;
  }
  return `remote:${e.locationId}:${e.ip}`;
}

function buildAutoConnectEntry(
  device: { ip: string; serialNumber?: string; serverUrl?: string; accountName?: string },
  kind: 'local' | 'remote' | 'rce',
  locationId: string | null
): AutoConnectDeviceEntry {
  const serial =
    typeof device.serialNumber === 'string' && device.serialNumber.trim() !== ''
      ? device.serialNumber.trim()
      : undefined;
  if (kind === 'local') {
    return { v: 1, kind: 'local', ip: device.ip, ...(serial ? { serialNumber: serial } : {}) };
  }
  if (kind === 'rce') {
    return {
      v: 1,
      kind: 'rce',
      ip: device.ip,
      ...(serial ? { serialNumber: serial } : {}),
      ...(locationId ? { locationId } : {}),
      ...(device.accountName ? { accountName: device.accountName } : {})
    };
  }
  return {
    v: 1,
    kind: 'remote',
    ip: device.ip,
    ...(serial ? { serialNumber: serial } : {}),
    ...(locationId ? { locationId } : {}),
    ...(device.serverUrl ? { serverUrl: String(device.serverUrl) } : {})
  };
}

function autoConnectEntryKeyFromConnection(conn: {
  device: { ip: string; serialNumber?: string };
  isRemote?: boolean;
  locationId?: string;
  kind?: string;
  accountName?: string;
}): string {
  if (isRceDevice(conn) && conn.locationId) {
    return autoConnectEntryKey(
      buildAutoConnectEntry({ ip: conn.device.ip, serialNumber: conn.device.serialNumber, accountName: conn.accountName }, 'rce', conn.locationId)
    );
  }
  if (conn.isRemote === true && conn.locationId) {
    return autoConnectEntryKey(buildAutoConnectEntry(conn.device, 'remote', conn.locationId));
  }
  return autoConnectEntryKey(buildAutoConnectEntry(conn.device, 'local', null));
}

function addRememberedDeviceToListIfEnabled(
  device: { ip: string; serialNumber?: string; serverUrl?: string; accountName?: string },
  kind: 'local' | 'remote' | 'rce',
  locationId: string | null
): void {
  if (!AUTO_CONNECT_LAST_DEVICE_ENABLED) return;
  // Session-only ("Forget it on App Quit/Close") location: its tabs must never be remembered.
  if (locationId && state.remoteLocations.get(locationId)?.forgetOnQuit) return;
  rememberedDevices.add(buildAutoConnectEntry(device, kind, locationId));
}

function removeRememberedDeviceFromListIfEnabled(conn: {
  device: { ip: string; serialNumber?: string };
  isRemote?: boolean;
  locationId?: string;
  kind?: string;
  accountName?: string;
}): void {
  if (!AUTO_CONNECT_LAST_DEVICE_ENABLED) return;
  rememberedDevices.remove(autoConnectEntryKeyFromConnection(conn));
}

/** Trimmed-serial match first, else ip match. */
function findDeviceByProfile(devices: Iterable<any>, snap: { serialNumber?: string; ip: string }) {
  const list = Array.from(devices);
  const serial = snap.serialNumber?.trim();
  if (serial) {
    const bySerial = list.find((d) => d.serialNumber && String(d.serialNumber).trim() === serial);
    if (bySerial) return bySerial;
  }
  return list.find((d) => d.ip === snap.ip) ?? null;
}

function findLocalDeviceMatchingProfile(snap: AutoConnectDeviceEntry) {
  return findDeviceByProfile(state.devices.values(), snap);
}

function findRemoteDeviceMatchingProfile(snap: AutoConnectDeviceEntry) {
  if (!isRemoteDevice(snap)) return null;
  const locationId = resolveRemoteLocationId(snap);
  const loc = locationId ? state.remoteLocations.get(locationId) : undefined;
  if (!locationId || !loc || loc.status !== 'online') return null;
  const device = findDeviceByProfile(loc.devices.values(), snap);
  return device ? { device, locationId } : null;
}

/** Only matches a `'rce'` entry against a device that's actually `status === 'running'` right
 *  now — unlike a physical/relay device (reachable or not), an RCE device between sessions may
 *  simply no longer be started, and there's nothing to connect to until it is. */
function findRceDeviceMatchingProfile(snap: AutoConnectDeviceEntry) {
  if (!isRceDevice(snap) || !snap.accountName) return null;
  const locationId = resolveRemoteLocationId(snap);
  const loc = locationId ? state.remoteLocations.get(locationId) : undefined;
  if (!locationId || !loc || !isRceDevice(loc) || loc.status !== 'online' || loc.accountName !== snap.accountName) return null;
  const match = findDeviceByProfile(loc.devices.values(), snap) as RceDeviceSummary | null;
  if (!match || match.status !== 'running') return null;
  return { device: match, locationId };
}

function connectRememberedListMatches(list: AutoConnectDeviceEntry[]): { count: number; singleLabel: string } {
  let count = 0;
  let singleLabel = '';
  // The list can hold several entries for one device (an IP-only row plus a serial row, or rows
  // saved under location ids that were since re-minted and now resolve to the same location) —
  // connect each resolved device once.
  const attempted = new Set<string>();
  for (const entry of list) {
    if (isLocalDevice(entry)) {
      const device = findLocalDeviceMatchingProfile(entry);
      if (
        device &&
        !state.connectedDevices.has(device.ip) &&
        !attempted.has(device.ip) &&
        !rememberedDevices.isDismissed(device.ip)
      ) {
        attempted.add(device.ip);
        const label = device.deviceName || device.modelName || device.ip;
        connectDevice(device, { origin: 'auto' });
        count++;
        singleLabel = label;
      }
    } else if (isRceDevice(entry)) {
      const found = findRceDeviceMatchingProfile(entry);
      if (!found) continue;
      const { device, locationId } = found;
      const deviceKey = `${locationId}:${device.ip}`;
      if (state.connectedDevices.has(deviceKey) || attempted.has(deviceKey) || rememberedDevices.isDismissed(deviceKey)) continue;
      attempted.add(deviceKey);
      void connectRceDevice(device, locationId, { origin: 'auto' });
      count++;
      singleLabel = device.deviceName || device.name || device.ip;
    } else {
      const found = findRemoteDeviceMatchingProfile(entry);
      if (!found) continue;
      const { device, locationId } = found;
      const deviceKey = `${locationId}:${device.ip}`;
      if (state.connectedDevices.has(deviceKey) || attempted.has(deviceKey) || rememberedDevices.isDismissed(deviceKey)) continue;
      attempted.add(deviceKey);
      connectRemoteDevice(device, locationId, { origin: 'auto' });
      count++;
      singleLabel = device.deviceName || device.modelName || device.ip;
    }
  }
  return { count, singleLabel };
}

function loadRememberedDeviceList(): Promise<AutoConnectDeviceEntry[]> {
  return rememberedDevices.list();
}

function announceAutoConnected({ count, singleLabel }: { count: number; singleLabel: string }): void {
  if (count === 1) {
    showToast(S.app.connectedAutomatically(singleLabel), 'success');
  } else if (count > 1) {
    showToast(S.app.connectedMultipleAutomatically(count), 'success');
  }
}

/**
 * Startup auto-connect, incrementally: connect a remembered device the moment discovery reports it
 * (a local SSDP hit, a remote location's device list, an RCE account's list) instead of only once
 * every location has finished scanning — the device was visible in the sidebar for seconds while
 * RDS "waited". Debounced so an SSDP burst runs one pass; `connectRememberedListMatches` skips what
 * is already open; `maybeAutoConnectLastDevice` still runs the final sweep when all scans complete
 * and closes the startup window (`autoConnectLastDeviceAttempted`), so later user scans keep their
 * own path.
 */
let autoConnectDiscoveryTimer: number | null = null;
function autoConnectRememberedAsDiscovered(): void {
  if (!AUTO_CONNECT_LAST_DEVICE_ENABLED || autoConnectLastDeviceAttempted) return;
  if (autoConnectDiscoveryTimer !== null) return;
  autoConnectDiscoveryTimer = window.setTimeout(async () => {
    autoConnectDiscoveryTimer = null;
    const list = await loadRememberedDeviceList();
    if (autoConnectLastDeviceAttempted || list.length === 0) return;
    announceAutoConnected(connectRememberedListMatches(list));
  }, 100);
}

async function maybeAutoConnectLastDevice() {
  if (!AUTO_CONNECT_LAST_DEVICE_ENABLED) return;
  if (autoConnectLastDeviceAttempted) return;
  // Don't bail because something is already connected — a Sideload Relay run that lands during
  // startup opens its targets' tabs first, and that must not cost the user their remembered tabs.
  // `connectRememberedListMatches` skips entries that are already open.
  if (!startupLocalScanComplete) return;

  const list = await loadRememberedDeviceList();
  // RCE locations refresh through the same `refreshAllRemoteLocations` pass as relay locations
  // (it dispatches to `refreshRceLocation` internally per-location), so `startupRemoteScanComplete`
  // already covers both kinds — no separate readiness flag needed for 'rce' entries.
  if (list.some((e) => isRemoteDevice(e) || isRceDevice(e)) && !startupRemoteScanComplete) return;

  autoConnectLastDeviceAttempted = true;

  if (list.length === 0) return;

  announceAutoConnected(connectRememberedListMatches(list));
}

async function tryAutoConnectRememberedMatchesAfterUserScan() {
  if (!AUTO_CONNECT_LAST_DEVICE_ENABLED) return;
  const list = await loadRememberedDeviceList();
  if (list.length === 0) return;
  announceAutoConnected(connectRememberedListMatches(list));
}

type LocalScanMode = 'user' | 'auto';

/**
 * SSDP + optional subnet fallback; always removes the onDeviceFound listener.
 *  - `user` (Scan buttons, startup, MCP): clears non-connected cards first, sweeps the subnet when
 *    SSDP finds nothing (or the Network Inspector is on), remembered auto-connect runs.
 *  - `auto` (reachability flips, wake, background return, network change): merges — nothing is
 *    cleared up front, a non-connected card is retired only after AUTO_SCAN_RETIRE_MISSES consecutive
 *    misses, the sweep runs only when the sidebar had no cards at all, nothing auto-connects.
 * Design: .discussion-docs/sidebar-device-lifecycle-and-auto-scan.md §C.
 */
async function executeLocalDiscoveryScan(mode: LocalScanMode = 'user'): Promise<void> {
  const auto = mode === 'auto';
  const hadNoCards = state.devices.size === 0;
  if (!auto) {
    state.devices.forEach((device, deviceId) => {
      if (!state.connectedDevices.has(device.ip)) {
        state.devices.delete(deviceId);
      }
    });
  }
  const seen = new Set<string>();
  const noteFound = (device) => {
    seen.add(getDeviceId(device));
    addDiscoveredDevice(device);
  };

  const cleanup = window.roku.onDeviceFound((device) => {
    devLog('onDeviceFound callback:', device.ip);
    noteFound(device);
    if (!auto) autoConnectRememberedAsDiscovered();
  });

  try {
    devLog('Calling window.roku.discover()...');
    const result = await window.roku.discover();
    devLog('Discovery result:', result.success, 'devices:', result.devices?.length);

    if (result.success && result.devices.length > 0) {
      result.devices.forEach(noteFound);
    }
  } catch (error) {
    rendererError('Discovery error:', error);
  }

  const shouldSubnetScan = auto ? hadNoCards : state.devices.size === 0 || NETWORK_INSPECTOR_ENABLED;
  if (shouldSubnetScan) {
    // Keep the button label as a single "Scanning..." for the whole operation; the SSDP →
    // subnet-sweep phase distinction is dev-only noise, so it lives in devLog (dev/debug mode),
    // not the UI.
    devLog(
      auto
        ? 'Scan phase: automatic scan with an empty sidebar, running subnet sweep...'
        : state.devices.size === 0
          ? 'Scan phase: SSDP found no devices, running subnet sweep...'
          : 'Scan phase: Network Inspector enabled — subnet sweep includes hotspot subnet when active...'
    );
    try {
      const subnetResult = await window.roku.scanSubnet();
      devLog('Subnet scan result:', subnetResult.success, 'devices:', subnetResult.devices?.length);

      if (subnetResult.success && subnetResult.devices.length > 0) {
        subnetResult.devices.forEach(noteFound);
      }
    } catch (error) {
      rendererError('Subnet scan error:', error);
    }
  }
  cleanup();

  if (auto) retireCardsMissedByAutoScan(seen);
}

/** Consecutive automatic scans without a sighting before a non-connected card is retired — the same
 *  hysteresis as the Network Inspector's hotspot sweep. Connected cards are never retired. */
const AUTO_SCAN_RETIRE_MISSES = 2;

function retireCardsMissedByAutoScan(seen: Set<string>): void {
  state.devices.forEach((device, deviceId) => {
    if (state.connectedDevices.has(device.ip) || seen.has(deviceId)) {
      device.autoScanMisses = 0;
      return;
    }
    device.autoScanMisses = (device.autoScanMisses ?? 0) + 1;
    if (device.autoScanMisses >= AUTO_SCAN_RETIRE_MISSES) state.devices.delete(deviceId);
  });
}

// Startup / IPC path: local discovery only (remote refresh is scheduled separately).
async function startScan() {
  devLog('startScan called, isScanning:', state.isScanning);
  if (state.isScanning) return;

  state.isScanning = true;
  try {
    updateScanButton(true);
  } catch (err) {
    rendererError('Error updating scan button:', err);
  }

  try {
    await executeLocalDiscoveryScan();
  } catch (error) {
    rendererError('Discovery error:', error);
  }

  state.isScanning = false;
  try {
    updateScanButton(false);
    renderDeviceList();
  } catch (err) {
    rendererError('Error after scan:', err);
  }

  startupLocalScanComplete = true;
  void onStartupScansReady();
}

/** User-initiated scan: local network + all configured Remote Locations, then remembered-device auto-connect. */
async function runFullUserScan() {
  devLog('runFullUserScan called, isScanning:', state.isScanning);
  if (state.isScanning) return;

  state.isScanning = true;
  try {
    updateScanButton(true);
  } catch (err) {
    rendererError('Error updating scan button:', err);
  }

  try {
    const localPromise = executeLocalDiscoveryScan();
    const remotePromise =
      state.remoteLocations.size > 0
        ? refreshAllRemoteLocations({ notifyStartup: false })
        : Promise.resolve();
    await Promise.all([localPromise, remotePromise]);
  } catch (error) {
    rendererError('Full scan error:', error);
  }

  state.isScanning = false;
  try {
    updateScanButton(false);
    renderDeviceList();
  } catch (err) {
    rendererError('Error after full scan:', err);
  }

  await tryAutoConnectRememberedMatchesAfterUserScan();
}

// ============================================
// Automatic scans — reachability flips, wake, background return, network change. One start toast
// per scan naming the trigger, a completion toast only when a card was added or retired. Triggers
// arriving while any scan runs (user or auto) queue up and collapse into one follow-up scan.
// Design: .discussion-docs/sidebar-device-lifecycle-and-auto-scan.md §C/§D/§G.
// ============================================

let pendingAutoScanReasons: AutoScanReason[] = [];
let autoScanDrainTimer: number | null = null;

function requestAutoScan(reason: AutoScanReason): void {
  pendingAutoScanReasons.push(reason);
  drainPendingAutoScan();
}

function drainPendingAutoScan(): void {
  if (autoScanDrainTimer !== null) return;
  if (state.isScanning) {
    // A scan (user or auto) is in flight — look again once it has settled; reasons keep accumulating.
    autoScanDrainTimer = window.setTimeout(() => {
      autoScanDrainTimer = null;
      drainPendingAutoScan();
    }, 1000);
    return;
  }
  const reasons = pendingAutoScanReasons;
  pendingAutoScanReasons = [];
  if (reasons.length > 0) void runAutomaticLocalScan(reasons);
}

async function runAutomaticLocalScan(reasons: AutoScanReason[]): Promise<void> {
  if (state.isScanning) return;
  state.isScanning = true;
  updateScanButton(true);
  const before = new Set(state.devices.keys());
  if (AUTO_SCAN_TRIGGERS.toastOnRun) showAutoScanStartToast(reasons);
  try {
    await executeLocalDiscoveryScan('auto');
  } catch (error) {
    rendererError('Automatic scan error:', error);
  }
  state.isScanning = false;
  try {
    updateScanButton(false);
    renderDeviceList();
  } catch (err) {
    rendererError('Error after automatic scan:', err);
  }
  if (AUTO_SCAN_TRIGGERS.toastOnRun) {
    let found = 0;
    for (const key of state.devices.keys()) if (!before.has(key)) found += 1;
    let removed = 0;
    for (const key of before) if (!state.devices.has(key)) removed += 1;
    if (found && removed) showToast(S.app.autoScanFoundAndRetired(found, removed), 'info');
    else if (found) showToast(S.app.autoScanFound(found), 'info');
    else if (removed) showToast(S.app.autoScanRetired(removed), 'info');
  }
  drainPendingAutoScan();
}

function formatHiddenDuration(minutes: number): string {
  if (minutes < 60) return S.app.autoScanDurationMin(minutes);
  return S.app.autoScanDurationHrMin(Math.floor(minutes / 60), minutes % 60);
}

function autoScanReasonMessage(reason: AutoScanReason): string {
  switch (reason.kind) {
    case 'reachabilityFlip':
      return reason.nowReachable ? S.app.autoScanReasonOnline(reason.label) : S.app.autoScanReasonOffline(reason.label);
    case 'systemResume':
      return S.app.autoScanReasonResume;
    case 'returnFromBackground':
      return S.app.autoScanReasonBackground(formatHiddenDuration(reason.hiddenMinutes));
    case 'networkChange':
      return S.app.autoScanReasonNetwork;
  }
}

function showAutoScanStartToast(reasons: AutoScanReason[]): void {
  if (reasons.length === 1) {
    const reason = reasons[0];
    if (reason.kind === 'reachabilityFlip') {
      // About one device: carry its header row and jump to its tab on click.
      const conn = state.connectedDevices.get(reason.deviceKey);
      const panel = conn ? document.getElementById(conn.tabId) : null;
      showToast(autoScanReasonMessage(reason), 'info', conn ? () => activateTab(conn.tabId) : undefined, panel);
      return;
    }
    showToast(autoScanReasonMessage(reason), 'info');
    return;
  }
  // A burst collapsed into one scan: one clause per kind of event, each with its count.
  const clauses = groupAutoScanReasons(reasons).map((g) => {
    switch (g.kind) {
      case 'offline':
        return S.app.autoScanBurstOffline(g.count);
      case 'online':
        return S.app.autoScanBurstOnline(g.count);
      case 'systemResume':
        return S.app.autoScanBurstResume;
      case 'returnFromBackground':
        return S.app.autoScanBurstBackground;
      case 'networkChange':
        return S.app.autoScanBurstNetwork;
    }
  });
  const joined = clauses.join(', ');
  showToast(S.app.autoScanBurst(joined.charAt(0).toUpperCase() + joined.slice(1)), 'info');
}

/**
 * A connected device just flipped reachable ⇄ unreachable (`updateDeviceOfflineState`). Local →
 * automatic scan of the Local section; remote → that location's refresh. A remote device answering
 * while its location still reads offline is the "location came back" signal (there is no separate
 * location health poll), so that case consults the remote-location switch instead.
 */
function onConnectedDeviceReachabilityFlipped(
  connection: { device?: { deviceName?: string; modelName?: string } },
  deviceKey: string,
  ip: string,
  locationId: string | null,
  isRemote: boolean,
  isOffline: boolean
): void {
  const label = connection.device?.deviceName || connection.device?.modelName || ip;
  if (isRemote && locationId) {
    const location = state.remoteLocations.get(locationId);
    if (!location) return;
    const locationCameBack = location.status === 'offline' && !isOffline;
    if (!shouldAutoScan(AUTO_SCAN_TRIGGERS, locationCameBack ? 'onRemoteLocationOnline' : 'onReachabilityFlip')) return;
    if (AUTO_SCAN_TRIGGERS.toastOnRun) {
      showToast(
        locationCameBack
          ? S.app.autoScanReasonRemoteOnline(location.name)
          : isOffline
            ? S.app.autoScanReasonRemoteDeviceOffline(label, location.name)
            : S.app.autoScanReasonRemoteDeviceOnline(label, location.name),
        'info'
      );
    }
    void refreshRemoteLocation(locationId);
    return;
  }
  if (!isRemote && shouldAutoScan(AUTO_SCAN_TRIGGERS, 'onReachabilityFlip')) {
    requestAutoScan({ kind: 'reachabilityFlip', deviceKey, label, nowReachable: !isOffline });
  }
}

/** The location server is unreachable: drop its discovered devices but keep any with an open tab, so
 *  they render greyed (via `connection.isReachable`) instead of vanishing while still in use. */
function clearLocationDevicesExceptConnected(location: { devices: Map<string, any> }, locationId: string): void {
  location.devices.forEach((d, id) => {
    if (!(d?.ip && state.connectedDevices.has(`${locationId}:${d.ip}`))) location.devices.delete(id);
  });
}

/** Triggers only main or the DOM can observe; each consults the Automatic Scans settings at fire time. */
function wireAutoScanTriggers(): void {
  // System wake (main's powerMonitor); `networkChanged` = host IPv4 addresses differ from before sleep.
  window.roku.onSystemResumed?.(({ networkChanged }: { networkChanged: boolean }) => {
    if (networkChanged && shouldAutoScan(AUTO_SCAN_TRIGGERS, 'onNetworkChange')) requestAutoScan({ kind: 'networkChange' });
    else if (shouldAutoScan(AUTO_SCAN_TRIGGERS, 'onSystemResume')) requestAutoScan({ kind: 'systemResume' });
  });
  // Connectivity regained (Wi-Fi re-associated, cable plugged in).
  window.addEventListener('online', () => {
    if (shouldAutoScan(AUTO_SCAN_TRIGGERS, 'onNetworkChange')) requestAutoScan({ kind: 'networkChange' });
  });
  // A long stay in the background: time *hidden*, never focus/blur — alt-tab must not scan.
  let hiddenSinceMs: number | null = null;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenSinceMs = Date.now();
      return;
    }
    if (hiddenSinceMs === null) return;
    const hiddenMinutes = Math.floor((Date.now() - hiddenSinceMs) / 60_000);
    hiddenSinceMs = null;
    if (shouldAutoScan(AUTO_SCAN_TRIGGERS, 'returnFromBackground') && hiddenMinutes >= AUTO_SCAN_TRIGGERS.backgroundAfterMinutes) {
      requestAutoScan({ kind: 'returnFromBackground', hiddenMinutes });
    }
  });
}

/**
 * Passive mDNS (main/mdns-discovery.ts), subscribed once for the app's lifetime — the scan's own
 * onDeviceFound listener lives only while a scan runs. An announced Roku becomes a card like any
 * scanned one (hydrated from device-info in main); a goodbye only re-checks a connected device's
 * reachability — a card is never removed by an announcement.
 */
function wireDeviceAnnouncements(): void {
  window.roku.onDeviceAnnounced?.((device: { ip: string; deviceName?: string; friendlyModelName?: string }) => {
    const isNew = !state.devices.has(getDeviceId(device));
    addDiscoveredDevice(device);
    if (isNew && AUTO_SCAN_TRIGGERS.toastOnRun) {
      showToast(S.ui.deviceAnnounced(device.deviceName || device.friendlyModelName || device.ip), 'info');
    }
  });
  window.roku.onDeviceGoodbye?.(({ ip }: { ip: string }) => {
    if (state.connectedDevices.has(ip)) void checkDeviceConnection(ip);
  });
}

/**
 * User-initiated scan scoped to the Local Devices section only — does NOT
 * touch Remote Locations. Each remote location card has its own per-location
 * refresh button that calls `refreshRemoteLocation(id)`. The full local +
 * remote scan is invoked from the title-bar Scan button (visible when the
 * sidebar is hidden) via `runFullUserScan`.
 */
async function runLocalOnlyUserScan() {
  devLog('runLocalOnlyUserScan called, isScanning:', state.isScanning);
  if (state.isScanning) return;

  state.isScanning = true;
  try {
    updateScanButton(true);
  } catch (err) {
    rendererError('Error updating scan button:', err);
  }

  try {
    await executeLocalDiscoveryScan();
  } catch (error) {
    rendererError('Local scan error:', error);
  }

  state.isScanning = false;
  try {
    updateScanButton(false);
    renderDeviceList();
  } catch (err) {
    rendererError('Error after local scan:', err);
  }

  await tryAutoConnectRememberedMatchesAfterUserScan();
}

// Add a discovered device to state
function addDiscoveredDevice(device) {
  const deviceId = getDeviceId(device);
  devLog('[Local Discovery] Device found:', {
    ip: device.ip,
    name: device.deviceName,
    serial: device.serialNumber,
    deviceId: deviceId,
    model: device.modelNumber
  });
  
  // Check if we already have this device (by serial number or same deviceId)
  const existingByKey = state.devices.get(deviceId);
  if (existingByKey) {
    // Device already exists - update IP address if it changed
    if (existingByKey.ip !== device.ip) {
      devLog('[Local Discovery] IP changed for device:', {
        deviceId: deviceId,
        oldIP: existingByKey.ip,
        newIP: device.ip
      });
      const oldIp = existingByKey.ip;
      existingByKey.ip = device.ip;
      existingByKey.port = device.port;
      Object.assign(existingByKey, device);
      reconcileConnectedDeviceIp(oldIp, device);
    } else {
      Object.assign(existingByKey, device);
    }
    try {
      renderDeviceList();
    } catch (err) {
      rendererError('Error rendering device list:', err);
    }
    return;
  }
  
  // Same physical device can appear under different keys: first time with ECP disabled
  // (no serial → keyed by IP, "Unknown Roku") and later with ECP enabled (serial → keyed by serial).
  // Deduplicate by IP so we keep a single entry and prefer the full-identity (serial) one.
  let existingKeyByIp = null;
  for (const [key, d] of state.devices) {
    if (d.ip === device.ip) {
      existingKeyByIp = key;
      break;
    }
  }
  if (existingKeyByIp !== null) {
    const existingByIp = state.devices.get(existingKeyByIp);
    devLog('[Local Discovery] Same IP as existing device (replacing placeholder):', {
      existingKey: existingKeyByIp,
      newKey: deviceId,
      existingName: existingByIp?.deviceName
    });
    state.devices.delete(existingKeyByIp);
    state.devices.set(deviceId, device);
    // If this device was connected, update the connection and refresh tab + panel to use the new device
    if (state.connectedDevices.has(device.ip)) {
      const connection = state.connectedDevices.get(device.ip);
      connection.device = device;
      // Update tab label
      const tabEl = document.querySelector(`.tab-item[data-tab-id="${connection.tabId}"]`);
      if (tabEl) {
        const nameEl = tabEl.querySelector('.tab-name');
        if (nameEl) nameEl.textContent = device.deviceName || device.modelName || S.app.unknownRoku;
      }
      // Update panel: device name, IP, icon, and ECP/Dev Mode warnings
      const panel = document.getElementById(connection.tabId);
      if (panel) {
        const nameText = panel.querySelector('.panel-device-name-text');
        const ipEl = panel.querySelector('.device-ip');
        const iconEl = panel.querySelector('.device-panel-icon');
        setDynamicText(nameText, device.deviceName || device.modelName || S.app.unknownRoku);
        setDynamicText(ipEl, device.ip);
        if (iconEl) {
          setDevicePanelIcon(iconEl, device, { isRemote: false });
        }
        // Name/IP width may have changed — re-measure the responsive header.
        panel._headerResponsiveRemeasure?.();
        updateEcpWarnings(panel, device);
        updateDevModeWarnings(panel, device.developerEnabled === true);
      }
    }
    try {
      renderDeviceList();
    } catch (err) {
      rendererError('Error rendering device list:', err);
    }
    return;
  }
  
  // New device - add it
  devLog('[Local Discovery] Adding new device:', deviceId);
  state.devices.set(deviceId, device);
  try {
    renderDeviceList();
  } catch (err) {
    rendererError('Error rendering device list:', err);
  }
}

// Update scan button state (sidebar + title bar)
function updateScanButton(scanning) {
  // The Local card's empty state mirrors the remote cards while a scan runs (spinner + "Scanning…").
  document.getElementById('localEmptyState')?.classList.toggle('scanning', scanning);
  document.getElementById('lanBlockedRetry')?.classList.toggle('scanning', scanning);
  if (elements.scanBtn) {
    elements.scanBtn.classList.toggle('scanning', scanning);
    const scanIcon = elements.scanBtn.querySelector('.scan-icon');
    const scanText = elements.scanBtn.querySelector('.scan-text');

    if (scanText) {
      scanText.textContent = scanning ? S.common.scanning : S.app.scan;
    }
    if (scanIcon instanceof HTMLElement) {
      setSafeHTML(scanIcon, scanning ? `<svg><use href="#icon-refresh"/></svg>` : `<svg><use href="#icon-radar"/></svg>`);
    }
  }

  const tb = elements.titlebarScanBtn;
  if (tb) {
    tb.classList.toggle('scanning', scanning);
    tb.disabled = scanning;
    tb.setAttribute('aria-busy', scanning ? 'true' : 'false');
    const tIcon = tb.querySelector('.titlebar-scan-icon');
    const tText = tb.querySelector('.titlebar-scan-text');
    if (tText) {
      tText.textContent = scanning ? S.common.scanning : S.app.scan;
    }
    if (tIcon instanceof HTMLElement) {
      setSafeHTML(tIcon, scanning ? `<svg><use href="#icon-refresh"/></svg>` : `<svg><use href="#icon-radar"/></svg>`);
    }
  }
}

// ============================================
// Device List Rendering
// ============================================

function renderDeviceList() {
  const devices = Array.from(state.devices.values());
  devLog('renderDeviceList called, devices:', devices.length);

  // Notify any open BrightScript Fiddle windows about the fresh device list.
  try {
    const w = window as unknown as { __rdsFiddlePushDevices?: () => void };
    if (typeof w.__rdsFiddlePushDevices === 'function') w.__rdsFiddlePushDevices();
  } catch {
    /* ignore */
  }
  
  // Update device count in header
  const deviceCountEl = document.getElementById('localDeviceCount');
  if (deviceCountEl) {
    deviceCountEl.textContent = S.app.deviceCount(devices.length);
  }
  
  const localDevicesList = document.getElementById('localDevicesList');
  const localEmptyState = document.getElementById('localEmptyState');
  
  if (!localDevicesList) {
    rendererError('localDevicesList not found');
    return;
  }
  
  if (devices.length === 0) {
    // While the machine blocks local network access, the pinned card explains it; "Click Scan" would mislead.
    if (localEmptyState) localEmptyState.style.display = state.lanHealth?.blocked ? 'none' : 'flex';
    // Remove all device cards
    localDevicesList.querySelectorAll('.device-card').forEach(el => el.remove());
    return;
  }
  
  if (localEmptyState) localEmptyState.style.display = 'none';
  
  // Clear existing cards
  localDevicesList.querySelectorAll('.device-card').forEach(el => el.remove());
  
  // Sort devices: DEV-enabled first, then alphabetically by name
  const sortedDevices = devices.sort((a, b) => {
    // DEV-enabled devices come first
    if (a.developerEnabled && !b.developerEnabled) return -1;
    if (!a.developerEnabled && b.developerEnabled) return 1;
    // Then sort alphabetically by device name
    const nameA = (a.deviceName || a.modelName || 'Unknown').toLowerCase();
    const nameB = (b.deviceName || b.modelName || 'Unknown').toLowerCase();
    return nameA.localeCompare(nameB);
  });
  
  // Render each device
  sortedDevices.forEach(device => {
    devLog('Creating card for:', device.ip, device.deviceName);
    try {
      const card = createDeviceCard(device);
      localDevicesList.appendChild(card);
    } catch (err) {
      rendererError('Error creating device card:', err);
    }
  });
}

// Get/set minimized state for device cards
function isDeviceMinimized(deviceIp) {
  try {
    const stored = localStorage.getItem('roku-minimized-devices');
    if (stored) {
      const minimized = JSON.parse(stored);
      return minimized[deviceIp] !== undefined ? minimized[deviceIp] : null;
    }
  } catch (e) {}
  return null;
}

function setDeviceMinimized(deviceIp, minimized) {
  try {
    const stored = localStorage.getItem('roku-minimized-devices') || '{}';
    const data = JSON.parse(stored);
    data[deviceIp] = minimized;
    localStorage.setItem('roku-minimized-devices', JSON.stringify(data));
  } catch (e) {}
}

function createDeviceCard(device) {
  const isConnected = state.connectedDevices.has(device.ip);
  const isDeveloperEnabled = device.developerEnabled === true;
  const isTv = device.isTv === true;
  
  // Check if this device is the currently active tab
  const connection = state.connectedDevices.get(device.ip);
  const isActive = connection && state.activeTabId === connection.tabId;
  // Tab open but the probe can't reach it: greyed card, red dot, disabled "Offline" in place of the
  // action — nothing to reconnect to; the probe / alive hint bring it back. Derived here, never
  // painted into the DOM elsewhere, so every re-render keeps it right.
  const isOffline = isConnected && connection?.isReachable === false;
  
  // Determine minimized state: stored preference, or default (non-dev = minimized)
  const storedMinimized = isDeviceMinimized(device.ip);
  const isMinimized = storedMinimized !== null ? storedMinimized : !isDeveloperEnabled;
  
  const card = document.createElement('div');
  card.className = `device-card${isConnected ? ' connected' : ''}${isOffline ? ' disconnected' : ''}${isActive ? ' active' : ''}${!isDeveloperEnabled ? ' not-dev-enabled' : ''}${isMinimized ? ' minimized' : ''}`;
  card.dataset.ip = device.ip;
  
  const softwareBuild = device.softwareBuild ? ` (${device.softwareBuild})` : '';
  const deviceType = isTv ? `${icon('tv', 'icon-sm')} ${S.app.deviceTypeTv}` : `${icon('stb', 'icon-sm')} ${S.app.deviceTypeStb}`;

  setSafeHTML(card, `
    <div class="device-card-header">
      <div class="device-card-header-left">
        <div class="device-card-thumb"></div>
        <div class="device-card-title-col">
          <div class="device-name">
            ${isConnected ? `<span class="status-dot motion-keep${isOffline ? ' offline' : ''}"></span>` : ''}
            ${escapeHtml(device.deviceName || device.modelName || S.app.unknownRoku)}
          </div>
        </div>
      </div>
      <div class="device-card-header-right">
        <span class="device-card-enrichment-badges">${renderDeviceCardBadges(device)}</span>
        <button class="device-toggle-btn" title="${isMinimized ? S.app.expand : S.app.minimize}">
          ${icon('chevron-down', 'icon-sm')}
        </button>
      </div>
    </div>
    <div class="device-card-compact">
      <span class="compact-ip device-ip">${escapeHtml(device.ip)}</span>
      <span class="compact-separator">•</span>
      <span class="compact-model">${escapeHtml(device.modelName || device.modelNumber || 'Roku')}</span>
    </div>
    <div class="device-details">
      <div class="device-detail">
        <span class="label">${S.app.labelType}</span>
        <span class="value">${deviceType}</span>
      </div>
      <div class="device-detail">
        <span class="label">${S.app.labelIp}</span>
        <span class="value device-ip">${escapeHtml(device.ip)}</span>
      </div>
      <div class="device-detail">
        <span class="label">${S.app.labelModel}</span>
        <span class="value">${escapeHtml(device.modelNumber || S.app.notAvailable)}</span>
      </div>
      <div class="device-detail">
        <span class="label">${S.app.labelSerial}</span>
        <span class="value device-serial" data-serial="${escapeHtml(device.serialNumber || '')}">${escapeHtml(device.serialNumber || S.app.notAvailable)}</span>
      </div>
      ${device.softwareVersion ? `
      <div class="device-detail">
        <span class="label">${S.app.labelSw}</span>
        <span class="value">${escapeHtml(device.softwareVersion)}${escapeHtml(softwareBuild)}</span>
      </div>
      ` : ''}
    </div>
    <div class="device-actions">
      ${isOffline
        ? `<button class="connect-btn connected offline" disabled>${S.app.offlineStatus}</button>`
        : `<button class="connect-btn${isConnected ? ' connected' : ''}">${isConnected ? S.common.disconnect : S.common.connect}</button>`}
    </div>
  `);

  setDeviceCardThumbnail(card.querySelector('.device-card-thumb'), device, {
    isRemote: false,
    serverUrl: null
  });

  // Keep the Dev/ECP badges live for as long as this card stays in the DOM — see
  // `deviceEnrichmentListeners` near the hardware-image cache. Self-evicts on disconnect (cards have
  // no other teardown hook; they're fully rebuilt by `renderDeviceList()`).
  const badgesEl = card.querySelector('.device-card-enrichment-badges');
  const unsubscribeBadges = onDeviceEnrichmentChanged(device.ip, (d) => {
    if (!card.isConnected) {
      unsubscribeBadges();
      return;
    }
    if (badgesEl instanceof HTMLElement) setSafeHTML(badgesEl, renderDeviceCardBadges(d));
  });

  // Toggle minimize/expand
  const toggleBtn = card.querySelector('.device-toggle-btn');
  const connectBtn = card.querySelector('.connect-btn');
  if (!(toggleBtn instanceof HTMLElement) || !(connectBtn instanceof HTMLElement)) {
    return card;
  }
  const toggleMinimize = (e?: Event) => {
    if (e) e.stopPropagation();
    const nowMinimized = !card.classList.contains('minimized');
    card.classList.toggle('minimized');
    toggleBtn.title = nowMinimized ? S.app.expand : S.app.minimize;
    setDeviceMinimized(device.ip, nowMinimized);
  };
  toggleBtn.addEventListener('click', toggleMinimize);
  
  // Connect/Disconnect button handler
  connectBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isConnected) {
      disconnectDevice(device.ip);
    } else {
      connectDevice(device);
    }
  });
  
  // Right-click context menu
  card.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showDeviceContextMenu(device);
  });
  
  // Click card: expand if minimized, or activate tab if connected
  card.addEventListener('click', (e) => {
    if (card.classList.contains('minimized')) {
      toggleMinimize(e);
    } else if (isConnected) {
      const connection = state.connectedDevices.get(device.ip);
      if (connection) {
        activateTab(connection.tabId);
      }
    }
  });
  
  return card;
}

// ============================================
// Context Menu
// ============================================

async function showDeviceContextMenu(device) {
  const items = [
    { label: `${device.deviceName}`, action: 'header' },
    { type: 'separator' },
    { label: S.app.copyDeviceName, action: 'copy', value: device.deviceName },
    { label: S.app.copyIpAddress, action: 'copy', value: device.ip },
    { label: S.app.copyModelNumber, action: 'copy', value: device.modelNumber },
    { label: S.app.copySerialNumber, action: 'copy', value: device.serialNumber },
    { type: 'separator' },
    { label: S.app.copyAllDetails, action: 'copy', value: formatDeviceDetails(device) }
  ];
  
  await window.roku.showContextMenu(items);
}

function formatDeviceDetails(device) {
  return S.app.deviceDetails(device);
}

// ============================================
// Device Connection & Tab Management
// ============================================

function connectDevice(device, opts?: ConnectOrigin) {
  if (state.connectedDevices.has(device.ip)) {
    // Already connected, just activate the tab
    const connection = state.connectedDevices.get(device.ip);
    activateTab(connection.tabId);
    return;
  }
  
  const tabId = `tab-${device.ip.replace(/\./g, '-')}`;
  
  // Create tab
  const tab = createTab(device, tabId);
  elements.tabBar.insertBefore(tab, elements.tabBar.querySelector('.tab-placeholder'));
  
  // Create tab panel
  const panel = createDevicePanel(device, tabId);
  elements.tabContentArea.appendChild(panel);
  
  // Store connection
  state.connectedDevices.set(device.ip, { device, tabId });
  
  // Activate the new tab
  activateTab(tabId);
  
  // Update device list
  renderDeviceList();

  pushDeviceListToMcpBridge();

  if (AUTO_CONNECT_LAST_DEVICE_ENABLED && opts?.origin !== 'auto') {
    rememberedDevices.undismiss(device.ip);
    addRememberedDeviceToListIfEnabled(device, 'local', null);
  }
}

function disconnectDevice(deviceKey) {
  // deviceKey can be either just IP (local) or locationId:IP (remote)
  const connection = state.connectedDevices.get(deviceKey);
  if (!connection) return;

  if (AUTO_CONNECT_LAST_DEVICE_ENABLED) {
    // The user closed this tab: forget the device now (in memory, before the setting write lands —
    // a discovery pass may run in between) and keep auto-connect from reopening it this session.
    rememberedDevices.dismiss(deviceKey);
    removeRememberedDeviceFromListIfEnabled(connection);
  }

  const { tabId, isRemote, locationId } = connection;

  // Main-side per-device cleanup for a closed tab — today: remove our Fiddle channel if this device
  // still has it ("disconnecting the Roku" is one of the Fiddle-cleanup triggers).
  const closedIp = typeof connection.device?.ip === 'string' ? connection.device.ip : '';
  if (closedIp) window.roku?.deviceTabClosed?.(closedIp);

  // Remove tab
  const tab = document.querySelector(`.tab-item[data-tab-id="${tabId}"]`);
  if (tab) tab.remove();
  
  // Remove panel and cleanup telnet
  const panel = document.getElementById(tabId);
  if (panel) {
    // Hand back a borrowed RCE video/controls (see floating-remote.ts) before this panel is
    // removed — those nodes may currently live outside `panel` (moved into the body-level
    // floater), so `panel.remove()` below wouldn't otherwise reach them.
    releaseFloatingRemoteVideoForPanel(panel);
    // Cleanup telnet connection if active
    if (panel._telnetCleanup) {
      panel._telnetCleanup();
    }
    if (panel._deviceMetricsCleanup) {
      panel._deviceMetricsCleanup();
    }
    if (panel._rceVideoCleanup) {
      panel._rceVideoCleanup();
    }
    if (panel._headerResponsiveCleanup) {
      panel._headerResponsiveCleanup();
    }
    if (panel._screenshotsCleanup) {
      panel._screenshotsCleanup();
    }
    if (panel._mcpCleanup) {
      panel._mcpCleanup();
    }
    if (panel._enrichmentCleanup) {
      panel._enrichmentCleanup();
    }
    // Tear down the per-panel AppConnector explicitly. The WeakMap-keyed
    // registry would eventually let GC reclaim it once `panel` is gone,
    // but `connector.destroy()` also releases the `RaleDisconnected` IPC
    // subscription deterministically — without this the listener leaks
    // until GC, accumulating one stale entry per closed device tab.
    const connector = peekAppConnector(panel as unknown as Parameters<typeof peekAppConnector>[0]);
    if (connector) {
      try { connector.destroy(); } catch (_) {}
    }
    panel.remove();
  }

  // Tear down the Network Inspector controller: clears its 2s poll interval, debounce
  // timers, rAF, and all DOM listeners (via AbortController), then drops the buffered
  // events so a closed tab can't keep merging pushed capture events into dead state.
  const networkCtrl = networkTabControllers.get(tabId);
  if (networkCtrl) {
    if (networkCtrl.isRemote && networkCtrl.serverUrl && window.roku?.remoteNetworkStreamDisconnect) {
      void window.roku.remoteNetworkStreamDisconnect(networkCtrl.serverUrl, tabId);
    }
    try { networkCtrl.destroy?.(); } catch (_) {}
    networkTabControllers.delete(tabId);
    mitmRevealedTabIds.delete(tabId);
    syncNetworkTabMultiDevice();
  }

  // Remove from state
  state.connectedDevices.delete(deviceKey);

  // Tab closed while the device was unreachable: its greyed card has nothing left to stand for.
  // Closed while reachable, it stays as an ordinary discovered card.
  if (connection.isReachable === false && closedIp) {
    if (isRemote && locationId) {
      const location = state.remoteLocations.get(locationId);
      location?.devices.forEach((d, id) => {
        if (d?.ip === closedIp) location.devices.delete(id);
      });
    } else if (!isRemote) {
      state.devices.forEach((d, id) => {
        if (d.ip === closedIp) state.devices.delete(id);
      });
    }
  }

  pushDeviceListToMcpBridge();
  
  // If this was the active tab, activate another or show welcome
  if (state.activeTabId === tabId) {
    const remainingTabs = Array.from(state.connectedDevices.values());
    if (remainingTabs.length > 0) {
      activateTab(remainingTabs[0].tabId);
    } else {
      state.activeTabId = null;
      elements.welcomePanel.classList.add('active');
    }
  }
  
  // Update device list
  renderDeviceList();
  
  // Update Remote Locations if this was a remote device
  if (isRemote) {
    renderRemoteLocations();
  }
  
  updateTabBarVisibility();
}

function createTab(device, tabId) {
  const tab = document.createElement('button');
  tab.className = 'tab-item';
  tab.dataset.tabId = tabId;
  tab.dataset.ip = device.ip;
  // Stashed for the hover popup (Safari/Chrome-style) — the tab label itself is
  // truncated, so the full name/IP/model are surfaced on hover instead.
  tab.dataset.deviceName = device.deviceName || device.modelName || S.app.unknownRoku;
  if (device.modelName) tab.dataset.modelName = device.modelName;
  if (device.modelNumber) tab.dataset.modelNumber = device.modelNumber;

  setSafeHTML(tab, `
    <span class="tab-name">${escapeHtml(device.deviceName)}</span>
    <span class="tab-close">×</span>
  `);

  tab.addEventListener('click', (e) => {
    const t = e.target;
    if (t instanceof Element && !t.classList.contains('tab-close')) {
      activateTab(tabId);
    }
  });

  tab.querySelector('.tab-close')?.addEventListener('click', (e) => {
    e.stopPropagation();
    // Check if this is a remote device
    const deviceKey = tab.dataset.deviceKey || device.ip;
    disconnectDevice(deviceKey);
  });

  tab.addEventListener('mouseenter', () => scheduleTabHoverTooltip(tab));
  tab.addEventListener('mouseleave', () => hideTabHoverTooltip());
  tab.addEventListener('mousedown', () => hideTabHoverTooltip());

  return tab;
}

// ---- Tab hover popup (Safari/Chrome-style device info on tab hover) ----

let tabHoverTooltipEl: HTMLElement | null = null;
let tabHoverTooltipTimer: ReturnType<typeof setTimeout> | null = null;

function getTabHoverTooltip(): HTMLElement {
  if (tabHoverTooltipEl) return tabHoverTooltipEl;
  const el = document.createElement('div');
  el.className = 'tab-hover-tooltip';
  el.setAttribute('role', 'tooltip');
  document.body.appendChild(el);
  tabHoverTooltipEl = el;
  return el;
}

function hideTabHoverTooltip() {
  if (tabHoverTooltipTimer) {
    clearTimeout(tabHoverTooltipTimer);
    tabHoverTooltipTimer = null;
  }
  if (tabHoverTooltipEl) tabHoverTooltipEl.classList.remove('visible');
}

function scheduleTabHoverTooltip(tab: HTMLElement) {
  if (tabHoverTooltipTimer) clearTimeout(tabHoverTooltipTimer);
  tabHoverTooltipTimer = setTimeout(() => showTabHoverTooltip(tab), 400);
}

function showTabHoverTooltip(tab: HTMLElement) {
  if (!tab.isConnected) return;
  const name = tab.dataset.deviceName || '';
  const ip = tab.dataset.ip || '';
  const modelName = (tab.dataset.modelName || '').trim();
  const modelNumber = (tab.dataset.modelNumber || '').trim();
  const modelParts: string[] = [];
  if (modelName) modelParts.push(modelName);
  if (modelNumber && modelNumber !== modelName) modelParts.push(modelNumber);
  const modelStr = modelParts.join(' · ');

  const tip = getTabHoverTooltip();
  let html = `<div class="tab-hover-tooltip-name">${escapeHtml(name)}</div>`;
  if (ip) {
    html +=
      `<div class="tab-hover-tooltip-row">` +
      `<span class="status-dot motion-keep" aria-hidden="true"></span>` +
      `<span class="tab-hover-tooltip-ip device-ip">${escapeHtml(ip)}</span></div>`;
  }
  if (modelStr) {
    html += `<div class="tab-hover-tooltip-model">${escapeHtml(modelStr)}</div>`;
  }
  // Unseen debug stop on this device (set by the cross-tab stop alert).
  const debugStop = tab.dataset.debugStop;
  if (debugStop) {
    html += `<div class="tab-hover-tooltip-stop">${escapeHtml(S.debugger.stoppedTabTooltip(debugStop === '1' ? '' : debugStop))}</div>`;
  }
  setSafeHTML(tip, html);

  // Show first (so we can measure), then clamp within the viewport.
  tip.classList.add('visible');
  const rect = tab.getBoundingClientRect();
  const margin = 8;
  const tipRect = tip.getBoundingClientRect();
  let left = rect.left;
  if (left + tipRect.width > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - margin - tipRect.width);
  }
  const top = rect.bottom + 6;
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

// Section-selector (inner-tab) hover tooltip — only meaningful in icon-only
// mode, where the label is hidden. Reuses the shared tooltip element/timer so
// the section tabs and the device tabs feel identical (and only one shows at a
// time). Prefer this over the native `title` (instant, styled, consistent).
function scheduleSectionTabTooltip(tab: HTMLElement) {
  if (tabHoverTooltipTimer) clearTimeout(tabHoverTooltipTimer);
  tabHoverTooltipTimer = setTimeout(() => showSectionTabTooltip(tab), 300);
}

function showSectionTabTooltip(tab: HTMLElement) {
  if (!tab.isConnected) return;
  const label =
    tab.querySelector('.inner-tab-label')?.textContent?.trim() ||
    tab.getAttribute('aria-label') ||
    '';
  if (!label) return;

  const tip = getTabHoverTooltip();
  setSafeHTML(tip, `<div class="tab-hover-tooltip-name">${escapeHtml(label)}</div>`);
  tip.classList.add('visible');

  // Center under the tab, clamped to the viewport.
  const rect = tab.getBoundingClientRect();
  const margin = 8;
  const tipRect = tip.getBoundingClientRect();
  let left = rect.left + rect.width / 2 - tipRect.width / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - margin - tipRect.width));
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(rect.bottom + 6)}px`;
}

function activateTab(tabId) {
  // Deactivate all tabs
  document.querySelectorAll('.tab-item').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  
  // Remove active highlight from all device cards
  document.querySelectorAll('.device-card').forEach(c => c.classList.remove('active'));
  
  // Hide welcome panel
  elements.welcomePanel.classList.remove('active');
  
  // Activate selected tab
  const tab = document.querySelector(`.tab-item[data-tab-id="${tabId}"]`) as HTMLElement | null;
  const panel = document.getElementById(tabId);
  
  if (tab && panel) {
    tab.classList.add('active');
    panel.classList.add('active');
    state.activeTabId = tabId;
    pushDeviceListToMcpBridge();
    // Landing on a device whose Console is the active section counts as acknowledging any
    // unseen debug stop — clear its tab dot + Console pulse.
    if (panel.querySelector('.inner-tab[data-inner-tab="telnet"]')?.classList.contains('active')) {
      clearDebugStopForPanel(panel);
    }
    
    // Highlight the corresponding device card in sidebar
    const ip = tab.dataset.ip;
    const isRemote = panel?.dataset.isRemote === 'true';
    const locationId = panel?.dataset.locationId;
    const serverUrl = panel?.dataset.serverUrl;
    
    if (ip) {
      const deviceCard = document.querySelector(`.device-card[data-ip="${ip}"]`);
      if (deviceCard) {
        deviceCard.classList.add('active');
      }
      
      // Also highlight remote device card if applicable
      if (isRemote && locationId) {
        const remoteDeviceCard = document.querySelector(`.remote-device-mini[data-device-key="${locationId}:${ip}"]`);
        if (remoteDeviceCard) {
          remoteDeviceCard.classList.add('active');
        }
      }
      
      // Check connection status when switching tabs — skip for RCE (own reachability signal,
      // see the matching guard + comment in `checkConnectedDevices`).
      const activeDeviceKey = isRemote && locationId ? `${locationId}:${ip}` : ip;
      if (!isRceDevice(state.connectedDevices.get(activeDeviceKey))) {
        checkDeviceConnection(ip, isRemote ? serverUrl : null, isRemote ? locationId : null);
      }
    }
  }
  updateTabBarVisibility();
  refreshFloatingRemote();
}

function updateTabBarVisibility() {
  const onHome = !state.activeTabId;
  const noDevices = state.connectedDevices.size === 0;
  elements.tabBar.classList.toggle('hidden', onHome && noDevices);
  updateTitlebarFloatingRemoteVisibility();
  updateTryDemoAppButtonVisibility();
}

/**
 * The title-bar Floating Remote toggle is only meaningful once at least one
 * device is connected — otherwise there's nothing to drive. Hide it on the
 * Home view to keep the title bar uncluttered, and re-evaluate the floater
 * itself (which also force-hides when no device is connected).
 */
function updateTitlebarFloatingRemoteVisibility() {
  const btn = document.getElementById('titlebarFloatingRemoteBtn');
  if (!(btn instanceof HTMLElement)) return;
  const hasConnected = state.connectedDevices.size > 0;
  btn.hidden = !hasConnected;
  // When the last device disconnects mid-session, ask the manager to
  // re-evaluate so the floater hides immediately even if the user had it on.
  if (!hasConnected) {
    refreshFloatingRemote();
  }
}

/**
 * "Try Demo App" is hidden unless the Settings → General toggle is on AND at
 * least one known device has `developerEnabled === true` — same predicate
 * `buildFiddleDeviceSnapshot()` (defined inside `init()`) filters on, since
 * sideloading requires it regardless of whether the device is currently
 * "connected" in the ECP sense (unlike Floating Remote, which needs a live
 * connected device). Duplicated here as a lightweight existence check
 * (no password lookups) so this module-top-level function doesn't need
 * access to `init()`'s local closure.
 */
function hasAnyDevModeDevice(): boolean {
  for (const device of state.devices.values()) {
    if (device.developerEnabled === true) return true;
  }
  for (const location of state.remoteLocations.values()) {
    if (!location || !location.devices) continue;
    for (const device of location.devices.values()) {
      if (device.developerEnabled === true) return true;
    }
  }
  return false;
}

function updateTryDemoAppButtonVisibility() {
  const btn = document.getElementById('titlebarTryDemoAppBtn');
  if (!(btn instanceof HTMLElement)) return;
  btn.hidden = !TRY_DEMO_APP_ENABLED || !hasAnyDevModeDevice();
}

/**
 * After device-info health check, query /query/active-app so Dev App tab stays in sync
 * (Launch vs foreground, screenshot gating) when the user leaves the dev channel on device.
 */
async function pollDevAppForegroundAfterHealthCheck(
  ip: string,
  serverUrl: string | null | undefined,
  tabId: string
) {
  try {
    // A device panel with a Remote tab mounted owns a shared active-app poller; go through it so
    // the health check does not add a second request stream and its listeners fire from one place.
    const owned = document.getElementById(tabId);
    if (owned) {
      const viaPoller = requestActiveAppNow(owned as unknown as Parameters<typeof requestActiveAppNow>[0]);
      if (viaPoller) {
        await viaPoller;
        return;
      }
    }
    let activeRes: { success?: boolean; data?: string };
    if (serverUrl) {
      activeRes = await window.roku.remoteQuery(serverUrl, ip, QUERY_ENDPOINTS.ACTIVE_APP);
    } else {
      activeRes = await window.roku.query(ip, QUERY_ENDPOINTS.ACTIVE_APP);
    }
    if (activeRes && activeRes.success && typeof activeRes.data === 'string') {
      const panel = document.getElementById(tabId);
      if (panel) {
        devLog('[Device Active Check] dispatching dev-app-active-polled', {
          tabId,
          isRemote: !!serverUrl,
          activeAppXml: activeRes.data
        });
        dispatchDevAppForegroundFromActiveAppXml(panel, activeRes.data);
      } else {
        devLog('[Device Active Check] active-app poll: no panel found for tabId', tabId);
      }
    } else {
      devLog('[Device Active Check] active-app poll: query did not return usable data', {
        tabId,
        isRemote: !!serverUrl,
        success: activeRes?.success,
        dataType: typeof activeRes?.data
      });
    }
  } catch (e) {
    devLog('[Device Active Check] active-app poll failed:', errMessage(e));
  }
}

// Check single device connection and update UI
async function checkDeviceConnection(
  ip: string,
  serverUrl: string | null | undefined = null,
  locationId: string | null | undefined = null
) {
  const deviceKey = locationId ? `${locationId}:${ip}` : ip;
  const checkStartTime = Date.now();
  const isRemote = !!serverUrl;
  
  devLog(`[Device Active Check] ${isRemote ? 'REMOTE' : 'LOCAL'} → ${isRemote ? `${serverUrl} → ${ip}` : ip}`, {
    deviceKey,
    locationId: locationId || 'N/A'
  });
  
  try {
    let result;
    
    if (serverUrl) {
      // Remote device - check through relay server via IPC
      devLog(`[Device Active Check] Requesting device info from remote server: ${serverUrl}/device/${ip}/info`);
      try {
        const data = await window.roku.remoteDeviceInfo(serverUrl, ip);
        const checkDuration = Date.now() - checkStartTime;
        devLog(`[Device Active Check] Remote response (${checkDuration}ms):`, {
          success: data.success,
          error: data.error,
          hasDeviceInfo: !!data.deviceInfo
        });
        result = { success: data.success, deviceInfo: data.deviceInfo };
      } catch (err) {
        const checkDuration = Date.now() - checkStartTime;
        devLog(`[Device Active Check] Remote ERROR (${checkDuration}ms):`, errMessage(err));
        rendererError('Remote check error:', err);
        result = { success: false, error: errMessage(err) };
      }
    } else {
      // Local device - use direct connection
      devLog(`[Device Active Check] Testing direct connection to ${ip}:8060/query/device-info`);
      const testStartTime = Date.now();
      result = await window.roku.testConnection(ip);
      const testDuration = Date.now() - testStartTime;
      devLog(`[Device Active Check] Local response (${testDuration}ms):`, {
        success: result.success,
        error: result.error,
        hasDeviceInfo: !!result.deviceInfo
      });
    }
    
    const connection = state.connectedDevices.get(deviceKey);
    
    if (!result.success) {
      // Device is offline
      updateDeviceOfflineState(deviceKey, true, !!serverUrl);
      recordConnectionCheckResult(deviceKey, false);
    } else {
      // Device is online
      updateDeviceOfflineState(deviceKey, false, !!serverUrl);
      recordConnectionCheckResult(deviceKey, true);
      // Merge fresh device info into connection so panel has correct ecpSettingMode, developerEnabled, etc.
      if (result.deviceInfo && connection && connection.device) {
        Object.assign(connection.device, result.deviceInfo);
        // Sidebar card badges (dev/ECP) subscribe to this and patch themselves — see
        // `deviceEnrichmentListeners` above. The open panel's own warning banners are one of those
        // subscribers too (registered once in `createDevicePanel`), so no need to call
        // `updateEcpWarnings`/`updateDevModeWarnings` here directly anymore.
        notifyDeviceEnrichmentChanged(deviceKey, connection.device);
        const panel = document.getElementById(connection.tabId);
        if (panel) {
          const iconEl = panel.querySelector('.device-panel-icon');
          setDevicePanelIcon(iconEl, connection.device, {
            isRemote: !!serverUrl,
            serverUrl: serverUrl || connection.serverUrl
          });
          // Sidebar card thumbnail is otherwise set once at card-creation time and never
          // revisited — without this, a device connected before its hardware image URL was
          // known (the common case: the card exists immediately, the image URL only arrives
          // once this health check's testConnection resolves) shows the generic glyph forever.
          const sidebarThumb = document.querySelector(`.device-card[data-ip="${ip}"] .device-card-thumb`);
          setDeviceCardThumbnail(sidebarThumb, connection.device, {
            isRemote: !!serverUrl,
            serverUrl: serverUrl || connection.serverUrl
          });
          // Tab label + hover tooltip + panel header name: set once from whatever `device` had at
          // panel-creation time (the relay auto-connect fallback's `r.name || ip`/`"Roku"`) and
          // never revisited since. Re-applying here — same pattern already used a few lines up in
          // the local-discovery "replace placeholder" path — keeps them in sync with the real
          // name/model this health check just fetched. Idempotent (a no-op once it's already
          // correct), so unconditional is fine.
          const tabEl = document.querySelector(`.tab-item[data-tab-id="${connection.tabId}"]`);
          if (tabEl) {
            const nameEl = tabEl.querySelector('.tab-name');
            if (nameEl) nameEl.textContent = connection.device.deviceName || connection.device.modelName || S.app.unknownRoku;
            if (tabEl instanceof HTMLElement) {
              tabEl.dataset.deviceName = connection.device.deviceName || connection.device.modelName || S.app.unknownRoku;
              if (connection.device.modelName) tabEl.dataset.modelName = connection.device.modelName;
              if (connection.device.modelNumber) tabEl.dataset.modelNumber = connection.device.modelNumber;
            }
          }
          const nameText = panel.querySelector('.panel-device-name-text');
          setDynamicHTML(nameText, devicePanelNameHtml(connection.device, !!serverUrl));
          // Several panel modules (Device Performance, password-auth, sideloading, the Network
          // tab, Action Scripts) snapshot a field off `device` into a closure at panel-creation
          // time. That's `false`/generic/empty for a device opened from a minimal fallback object
          // (e.g. Sideload Relay auto-connect, before this health check ever ran) even when the
          // device genuinely has richer info. One generic event, carrying the just-merged live
          // object, lets every one of those listen instead of each needing its own bespoke
          // single-field event.
          panel.dispatchEvent(
            new CustomEvent('device-info-refreshed', {
              detail: { device: connection.device }
            })
          );
        }
      }
      if (connection && connection.tabId) {
        void pollDevAppForegroundAfterHealthCheck(ip, serverUrl, connection.tabId);
      }
    }
  } catch (error) {
    rendererError('Connection check failed for', ip, ':', error);
    updateDeviceOfflineState(deviceKey, true, !!serverUrl);
    recordConnectionCheckResult(deviceKey, false);
  }
}

// Update device UI for offline/online state
function updateDeviceOfflineState(deviceKey, isOffline, isRemote = false) {
  // deviceKey is either just "ip" for local devices or "locationId:ip" for remote devices
  const parts = deviceKey.split(':');
  const ip = parts.length > 1 ? parts[1] : parts[0];
  const locationId = parts.length > 1 ? parts[0] : null;
  
  // The sidebar card derives its connected / connected-offline look from `connection.isReachable`
  // at render time (createDeviceCard / createRemoteDeviceCard); nothing is painted by hand here, so
  // any later re-render keeps the right state. Re-render only when the value actually changes.
  const connection = state.connectedDevices.get(deviceKey);
  if (connection) {
    const wasReachable = connection.isReachable;
    connection.isReachable = !isOffline;
    const reachabilityChanged = wasReachable !== connection.isReachable;
    // A real flip — not the first probe after connecting, where the previous value is still unset.
    const reachabilityFlipped = typeof wasReachable === 'boolean' && reachabilityChanged;
    if (reachabilityChanged) {
      if (isRemote) renderRemoteLocations();
      else renderDeviceList();
    }
    const panel = document.getElementById(connection.tabId);
    if (panel) {
      const panelDot = panel.querySelector('.panel-device-ip-row .status-dot');
      if (panelDot instanceof HTMLElement) {
        if (isOffline) {
          panelDot.style.background = 'var(--accent-red)';
          panelDot.style.animation = 'none';
          panelDot.title = S.app.deviceOffline;
          panelDot.setAttribute('aria-label', S.app.deviceOffline);
        } else {
          panelDot.style.background = 'var(--accent-green)';
          panelDot.style.animation = 'pulse 2s ease-in-out infinite';
          panelDot.title = S.common.connected;
          panelDot.setAttribute('aria-label', S.common.connected);
        }
      }

      // A non-blocking banner, not a full-panel scrim: going offline shouldn't hide access to
      // already-received content (NI's captured events, Console's scrollback, etc.) that lives
      // entirely in renderer state and needs no live connection to view. Only actions that
      // actually require a live socket should be gated, per-control, at the point of use.
      let overlay = panel.querySelector('.device-offline-banner') as HTMLElement | null;

      if (isOffline) {
        if (!overlay) {
          const newOverlay = document.createElement('div');
          newOverlay.className = 'device-offline-banner';
          setSafeHTML(newOverlay, `
            <div class="device-offline-banner-content">
              <span class="device-offline-banner-icon">${icon('wifi-off', 'icon-sm')}</span>
              <span class="device-offline-banner-text">
                <span class="device-offline-banner-title">${S.app.deviceOffline}</span>
                <span class="device-offline-banner-desc">${S.app.unableToConnectDevice}</span>
              </span>
              <button class="device-offline-banner-btn retry-connection-btn">${icon('refresh', 'icon-xs')} ${S.app.retryConnection}</button>
            </div>
          `);
          // After the header/tab bar, not prepended above it — keeps the device branding + tab
          // switcher as the first thing in the panel (unchanged position) and gives the banner a
          // natural place to sit as a contextual strip, matching `.dev-mode-warning`'s treatment.
          const devicePanelHeader = panel.querySelector('.device-panel-header');
          if (devicePanelHeader) {
            devicePanelHeader.insertAdjacentElement('afterend', newOverlay);
          } else {
            const devicePanelRoot = panel.querySelector('.device-panel');
            if (devicePanelRoot instanceof HTMLElement) devicePanelRoot.prepend(newOverlay);
          }

          // Add retry button handler with correct parameters
          const serverUrl = connection.serverUrl || panel.dataset.serverUrl;
          newOverlay.querySelector('.retry-connection-btn')?.addEventListener('click', () => {
            checkDeviceConnection(ip, serverUrl, locationId);
          });
          overlay = newOverlay;
        }
        overlay.style.display = 'block';
      } else {
        if (overlay) {
          overlay.style.display = 'none';
        }
      }

      applyConnectionGating(panel, isOffline);
    }

    if (reachabilityFlipped) onConnectedDeviceReachabilityFlipped(connection, deviceKey, ip, locationId, isRemote, isOffline);

    // Refresh the MCP-facing snapshot now, not just on connect/disconnect/activate-tab — an
    // MCP agent's `isReachable` read would otherwise lag until the next tab event.
    pushDeviceListToMcpBridge();
  }
}

/**
 * Disables every control marked `data-requires-connection` inside this device panel while the
 * device is unreachable — the single enforcement point for the "live-only controls must be
 * gated" rule (see CLAUDE.md). Adding a new live-action control (fires an ECP command, a RALE
 * call, a deep link, etc.) needs no JS wiring here: just add the attribute in markup and this
 * pass picks it up on the next connection check. Cached/already-received content (NI's captured
 * events, Console's scrollback, …) must NOT carry this attribute — it stays usable while offline.
 *
 * The attribute works on either a single control (disables that element directly) or a
 * container wrapping several (e.g. a whole button grid) — any future button added inside an
 * already-marked container is covered for free, no markup change needed at the new button.
 *
 * Also stamps `panel.dataset.deviceOffline` — the one DOM-readable signal other modules (e.g.
 * device-metrics.ts's own polling loop) should check before firing a live query of their own,
 * instead of independently retrying/toasting against a device this panel already knows is
 * unreachable.
 */
function applyConnectionGating(panel: HTMLElement, isOffline: boolean): void {
  panel.dataset.deviceOffline = isOffline ? 'true' : 'false';
  panel.querySelectorAll<HTMLElement>('[data-requires-connection]').forEach((el) => {
    el.classList.toggle('is-connection-gated', isOffline);
    const controls = 'disabled' in el ? [el] : el.querySelectorAll<HTMLElement>('button, input, select, textarea');
    controls.forEach((c) => {
      if ('disabled' in c) (c as unknown as { disabled: boolean }).disabled = isOffline;
    });
  });
}

// Apply capability-based visibility to tabs and features
function applyCapabilities(panel, capabilities) {
  if (!capabilities) return;
  
  // Map capability keys to tab data-inner-tab values
  const tabCapabilityMap = {
    'remote': 'remote',        // Remote control tab
    'apps': 'apps',            // Apps tab
    'query': 'query',          // Query tab
    'devApp': 'devapp',        // Dev App tab
    'console': 'telnet',       // Console tab (telnet)
    'appConnector': 'inspector', // App Connector tab
    'networkInspector': 'network' // Network tab — gated on the remote server actually having
                                   // packet-capture privileges (it reports `{ supported, requiresRoot }`,
                                   // not a plain boolean, since capture needs root on a headless host)
  };

  for (const [capKey, tabKey] of Object.entries(tabCapabilityMap)) {
    const isEnabled = capKey === 'networkInspector'
      ? capabilities.networkInspector?.supported !== false // Default to enabled if not specified
      : capabilities[capKey] !== false; // Default to enabled if not specified
    
    // Find the tab button and content
    const tabBtn = panel.querySelector(`.inner-tab[data-inner-tab="${tabKey}"]`);
    const tabContent = panel.querySelector(`.inner-tab-content[data-inner-content="${tabKey}"]`);
    
    if (!isEnabled) {
      // Hide tab button
      if (tabBtn) {
        tabBtn.style.display = 'none';
      }
      // Hide tab content
      if (tabContent) {
        tabContent.style.display = 'none';
      }
      devLog(`[Capabilities] Tab '${tabKey}' hidden (${capKey}=${capabilities[capKey]})`);
    }
  }
  
  // If the active tab was hidden, switch to the first visible tab
  const activeTab = panel.querySelector('.inner-tab.active');
  if (activeTab && activeTab.style.display === 'none') {
    const firstVisibleTab = panel.querySelector('.inner-tab:not([style*="display: none"])');
    if (firstVisibleTab) {
      activeTab.classList.remove('active');
      firstVisibleTab.classList.add('active');
      
      const oldContent = panel.querySelector('.inner-tab-content.active');
      const newTabKey = firstVisibleTab.dataset.innerTab;
      const newContent = panel.querySelector(`.inner-tab-content[data-inner-content="${newTabKey}"]`);
      
      if (oldContent) oldContent.classList.remove('active');
      if (newContent) newContent.classList.add('active');
    }
  }
}

/**
 * Last successfully resolved hardware-image data URL per local device IP. The startup reconnect
 * sequence (initial connect + immediate health-check + the 30s periodic check, sometimes firing
 * in quick succession) calls setDeviceCardThumbnail/setDevicePanelIcon repeatedly for the same
 * device — without this, each call would re-flash the fallback glyph and re-fetch over IPC even
 * though a real photo was already showing, which is the "icons flickering at startup" symptom.
 * Remote (relay) URLs aren't cached here — they're already a plain synchronous string, nothing to
 * fetch or flicker on.
 */
const deviceHardwareImageCache = new Map<string, string>();

/**
 * Per-device-ip "notify me once the image resolves" registry. Without this, only whichever
 * surface's OWN `loadDeviceHardwareImageSrc` call happens to succeed ever shows the real photo —
 * every OTHER already-rendered surface for that same device (a sidebar list card whose own attempt
 * ran too early, e.g. before an RCE device's instance was actually running/reachable) stays stuck
 * on the placeholder glyph forever, since nothing tells it the cache was filled in later by someone
 * else. `notifyDeviceHardwareImageResolved` is called right after each successful cache write in
 * `loadDeviceHardwareImageSrc` below; `onDeviceHardwareImageResolved` is used by the render-site
 * helpers (`setDeviceCardThumbnail`, `setDevicePanelIcon`) to patch themselves when that happens
 * elsewhere, not just when their own fetch resolves.
 */
const deviceHardwareImageListeners = new Map<string, Set<(src: string) => void>>();

function onDeviceHardwareImageResolved(ip: string, listener: (src: string) => void): () => void {
  let set = deviceHardwareImageListeners.get(ip);
  if (!set) {
    set = new Set();
    deviceHardwareImageListeners.set(ip, set);
  }
  set.add(listener);
  return () => set!.delete(listener);
}

function notifyDeviceHardwareImageResolved(ip: string, src: string): void {
  const set = deviceHardwareImageListeners.get(ip);
  if (!set || !set.size) return;
  // Snapshot first — a listener may unsubscribe itself synchronously as a side effect of updating
  // its element, which would otherwise mutate `set` mid-iteration.
  for (const fn of Array.from(set)) fn(src);
}

/**
 * Wires `showImage` to also fire if this device's photo resolves later via a DIFFERENT surface's
 * fetch (see the listener registry doc comment above) — used by `setDeviceCardThumbnail` and
 * `setDevicePanelIcon` right after their own cache-miss-then-load attempt. No-ops for the relay
 * `isRemote && serverUrl` case (a deterministic URL string, not ip-cache-backed — see
 * `getCachedDeviceHardwareImageSrc`). Unsubscribes after the first notification: once resolved, a
 * device's photo doesn't change again this session, and any future render of this same element
 * would hit the cache directly anyway.
 */
function subscribeDeviceHardwareImageUpdates(
  device: { ip?: string },
  isRemote: boolean,
  serverUrl: string | null,
  isConnected: () => boolean,
  showImage: (src: string) => void
): void {
  if ((isRemote && serverUrl) || !device.ip) return;
  const unsubscribe = onDeviceHardwareImageResolved(device.ip, (src) => {
    unsubscribe();
    if (isConnected()) showImage(src);
  });
}

/**
 * Per-device-key "notify me when enrichment data changes" registry — same shape as the hardware-
 * image one above, for a different vein of device data: `developerEnabled`/`ecpSettingMode`/`isTv`
 * (and, for Relay devices, `capabilities`), resolved lazily after initial discovery and read by
 * multiple independent surfaces (a sidebar card's dev/ECP badges, an open device-panel's warning
 * banner). Unlike the image registry, this does NOT unsubscribe after the first notification —
 * Developer Mode / ECP setting can be toggled repeatedly in a session, so a listener needs to keep
 * firing. Callers instead self-evict on DOM disconnection (`if (!el.isConnected) { unsubscribe();
 * return; }`) since sidebar cards have no other teardown hook; the device-panel subscription is the
 * one exception — panels DO have an explicit teardown sequence (see `disconnectDevice`'s
 * `panel._xCleanup()` calls), so its unsubscribe is stashed on `panel._enrichmentCleanup` and
 * invoked from there instead, since panels are far longer-lived and self-eviction alone would leak
 * one dead listener per device ever connected-then-disconnected in a session.
 */
const deviceEnrichmentListeners = new Map<string, Set<(device: any) => void>>();

function onDeviceEnrichmentChanged(deviceKey: string, listener: (device: any) => void): () => void {
  let set = deviceEnrichmentListeners.get(deviceKey);
  if (!set) {
    set = new Set();
    deviceEnrichmentListeners.set(deviceKey, set);
  }
  set.add(listener);
  return () => set!.delete(listener);
}

function notifyDeviceEnrichmentChanged(deviceKey: string, device: any): void {
  const set = deviceEnrichmentListeners.get(deviceKey);
  if (!set || !set.size) return;
  for (const fn of Array.from(set)) fn(device);
}

/**
 * Synchronous cache/URL check — use this to decide whether a render can show the image
 * immediately (no fallback flash) versus needing the fallback-then-async-swap path below.
 * @param {object} device
 * @param {boolean} isRemote
 * @param {string | null} serverUrl
 * @returns {string | null}
 */
function getCachedDeviceHardwareImageSrc(device, isRemote, serverUrl) {
  if (!device) return null;
  if (isRemote && serverUrl && device.ip) {
    const base = String(serverUrl).replace(/\/$/, '');
    return `${base}/device/${encodeURIComponent(device.ip)}/hardware-image`;
  }
  return (device.ip && deviceHardwareImageCache.get(device.ip)) || null;
}

/**
 * Resolve (and for local devices not already cached, fetch) the hardware photo. Remote devices go
 * through the relay server's own HTTP endpoint — a normal request, safe for a plain `<img src>`.
 * Local devices are fetched via IPC through the main process's Node http client instead of a
 * direct renderer `<img src="http://<lan-ip>:8060/...">`: Chromium's sandboxed renderer can
 * silently block that cross-process LAN request (net::ERR_ADDRESS_UNREACHABLE) in some
 * environments even though the exact same host is reachable fine from the main process — which is
 * how every other device operation (ECP, telnet, the debugger) already works, and why only this
 * one thing failed.
 * @param {object} device
 * @param {boolean} isRemote
 * @param {string | null} serverUrl
 * @returns {Promise<string | null>}
 */
async function loadDeviceHardwareImageSrc(device, isRemote, serverUrl) {
  const cached = getCachedDeviceHardwareImageSrc(device, isRemote, serverUrl);
  if (cached) return cached;
  if (!device || !device.ip) return null;
  // RCE has no relay-server proxy endpoint and no real LAN IP for the local IPC path below — same
  // UPnP iconList trick, over the port-8060 ECP proxy (now confirmed working), instead. Only
  // possible while the device is actually running (an instance to query at all).
  if (isRceDevice(device)) {
    const instanceApiUrl = device.runningDevice?.instanceApiUrl;
    if (!device.accountName || !instanceApiUrl) return null;
    try {
      const result = await window.roku.rceGetHardwareImage(device.accountName, instanceApiUrl);
      if (result && result.success && typeof result.dataUrl === 'string') {
        deviceHardwareImageCache.set(device.ip, result.dataUrl);
        notifyDeviceHardwareImageResolved(device.ip, result.dataUrl);
        return result.dataUrl;
      }
      return null;
    } catch {
      return null;
    }
  }
  try {
    const result = await window.roku.getDeviceHardwareImage(device.ip);
    if (result && result.success && typeof result.dataUrl === 'string') {
      deviceHardwareImageCache.set(device.ip, result.dataUrl);
      notifyDeviceHardwareImageResolved(device.ip, result.dataUrl);
      return result.dataUrl;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Model line for hardware image modal footer (name + number). Returns null if empty or redundant with device name.
 * @param {object} device
 * @returns {string | null}
 */
function getDeviceHardwareImageModalFooterModel(device) {
  if (!device) return null;
  const name = String(device.deviceName || '').trim();
  const mn = String(device.modelName || '').trim();
  const num = String(device.modelNumber || '').trim();
  const parts: string[] = [];
  if (mn) parts.push(mn);
  if (num && num !== mn) parts.push(num);
  const modelStr = parts.join(' · ');
  if (!modelStr) return null;
  const norm = (s) => s.toLowerCase();
  if (name && norm(name) === norm(modelStr)) return null;
  return modelStr;
}

/**
 * Screen size for the hardware image modal footer — shown only when the device
 * reports `is-tv` true and a `screen-size` value. Roku's ECP `screen-size` is a
 * bare inch count (e.g. "65"), so append a quote mark; a non-numeric value is
 * shown verbatim. Returns null otherwise.
 * @param {object} device
 * @returns {string | null}
 */
function getDeviceHardwareImageModalScreenSize(device) {
  if (!device || device.isTv !== true) return null;
  const raw = String(device.screenSize || '').trim();
  if (!raw) return null;
  return /^\d+$/.test(raw) ? `${raw}"` : raw;
}

/**
 * The one currently-open Device Info modal's relay-row refresh function, if any (opening a
 * new modal always closes the previous one — see the `.remove()` at the top of
 * `openDeviceHardwareImageModal` — so at most one of these is ever live). Applied whenever
 * `onSideloadRelayConfigChanged` fires, so a change made from Settings' Setup Devices modal
 * reflects here immediately instead of only on next open.
 */
let activeRelayModalRefresh: ((cfg: any) => void) | null = null;

/**
 * Render the Sideload Relay toggle for the Device Info modal's relay row. A plain on/off
 * switch when this device already has a validated dev password on file (the same shared
 * credential Restart/Check for Updates use — the relay just adds it as a fan-out target);
 * turning it on without one swaps in `renderRelayPasswordPrompt` instead of just failing.
 */
function renderRelayToggle(
  container: HTMLElement,
  device: any,
  serial: string,
  ip: string,
  initialEnabled: boolean,
  gateDisabled = false,
  errorRow?: HTMLElement | null
): void {
  container.textContent = '';
  const name = device.deviceName || device.modelName || ip;

  const toggle = document.createElement('input');
  toggle.type = 'checkbox';
  toggle.className = 'device-hardware-image-modal-relay-toggle-input';
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-label', S.sideloadRelay.deviceRowToggleAriaLabel(name));
  toggle.checked = initialEnabled;
  toggle.setAttribute('aria-checked', String(initialEnabled));
  if (gateDisabled) {
    toggle.disabled = true;
    toggle.title = S.sideloadRelay.deviceRowDisabledHint;
  }

  const wrap = document.createElement('label');
  wrap.className = 'device-hardware-image-modal-relay-toggle-wrap';
  const ui = document.createElement('span');
  ui.className = 'device-hardware-image-modal-relay-toggle-ui';
  ui.setAttribute('aria-hidden', 'true');
  wrap.appendChild(toggle);
  wrap.appendChild(ui);
  container.appendChild(wrap);

  const persist = async (enabled: boolean) => {
    toggle.disabled = true;
    try {
      const res = await window.roku.sideloadRelayToggleDevice({ ip, serial: serial || undefined, name, enabled });
      if (!res || !res.success) {
        toggle.checked = !enabled; // revert on failure
        showToast((res && res.error) || S.sideloadRelay.deviceRowToggleFailed, 'error');
      }
    } catch {
      toggle.checked = !enabled;
      showToast(S.sideloadRelay.deviceRowToggleFailed, 'error');
    } finally {
      toggle.disabled = false;
      toggle.setAttribute('aria-checked', String(toggle.checked));
    }
  };

  toggle.addEventListener('change', () => {
    const wantsOn = toggle.checked;
    // `getStoredPassword('')` safely returns '' for a serial-less device, so this
    // still routes through the password prompt below rather than silently enabling
    // an unvalidated target.
    if (wantsOn && !getStoredPassword(serial)) {
      toggle.checked = false; // hold off until the password below is validated
      renderRelayPasswordPrompt(container, device, serial, ip, errorRow);
      return;
    }
    toggle.setAttribute('aria-checked', String(wantsOn));
    void persist(wantsOn);
  });
}

/**
 * Inline dev-password entry for the Device Info modal's relay row — same validate flow as
 * Settings' Setup Devices modal (`sideloadRelayValidatePassword`), just swapped in here so
 * enabling a never-before-targeted device doesn't require a trip to Settings.
 */
/** How long a failed-validation message stays visible below the row before clearing itself. */
const RELAY_PW_ERROR_AUTOHIDE_MS = 4000;

function renderRelayPasswordPrompt(
  container: HTMLElement,
  device: any,
  serial: string,
  ip: string,
  errorRow?: HTMLElement | null
): void {
  container.textContent = '';
  const name = device.deviceName || device.modelName || ip;
  let errorHideTimer: ReturnType<typeof setTimeout> | undefined;
  const clearError = () => {
    if (errorHideTimer) clearTimeout(errorHideTimer);
    if (errorRow) errorRow.textContent = '';
  };

  const input = document.createElement('input');
  input.type = 'password';
  input.className = 'device-hardware-image-modal-relay-pw-input';
  input.placeholder = S.sideloadRelay.pwInputPlaceholder;
  input.setAttribute('aria-label', S.sideloadRelay.pwInputAriaLabel(name));
  input.autocomplete = 'off';

  const validateBtn = document.createElement('button');
  validateBtn.type = 'button';
  validateBtn.className = 'device-hardware-image-modal-relay-pw-validate';
  validateBtn.title = S.sideloadRelay.pwValidateTitle(name);
  validateBtn.setAttribute('aria-label', S.sideloadRelay.pwValidateAriaLabel);
  validateBtn.textContent = S.sideloadRelay.pwValidateChar;

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'device-hardware-image-modal-relay-pw-cancel';
  cancelBtn.title = S.common.cancel;
  cancelBtn.setAttribute('aria-label', S.common.cancel);
  setSafeHTML(cancelBtn, icon('x', 'icon-xs'));

  const field = document.createElement('div');
  field.className = 'device-hardware-image-modal-relay-pw-field';
  field.appendChild(input);
  field.appendChild(validateBtn);
  field.appendChild(cancelBtn);
  container.appendChild(field);

  const fail = (msg: string) => {
    if (errorRow) {
      errorRow.textContent = msg;
      if (errorHideTimer) clearTimeout(errorHideTimer);
      errorHideTimer = setTimeout(() => {
        if (errorRow) errorRow.textContent = '';
      }, RELAY_PW_ERROR_AUTOHIDE_MS);
    }
    input.value = '';
    validateBtn.disabled = false;
    input.focus();
  };

  const run = async () => {
    const password = input.value;
    if (!password) {
      fail(S.sideloadRelay.pwEnterPassword);
      return;
    }
    validateBtn.disabled = true;
    clearError();
    try {
      const res = await window.roku.sideloadRelayValidatePassword({ ip, serial: serial || undefined, password });
      if (!res || !res.success) {
        fail((res && res.error) || S.sideloadRelay.pwWrong);
        return;
      }
      const toggleRes = await window.roku.sideloadRelayToggleDevice({
        ip,
        serial: serial || undefined,
        name,
        enabled: true
      });
      if (!toggleRes || !toggleRes.success) {
        fail((toggleRes && toggleRes.error) || S.sideloadRelay.deviceRowToggleFailed);
        return;
      }
      clearError();
      renderRelayToggle(container, device, serial, ip, true, false, errorRow);
    } catch {
      fail(S.sideloadRelay.pwUnreachable);
    }
  };

  input.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Enter') void run();
  });
  validateBtn.addEventListener('click', () => void run());
  cancelBtn.addEventListener('click', () => {
    clearError();
    renderRelayToggle(container, device, serial, ip, false, false, errorRow);
  });

  setTimeout(() => input.focus(), 0);
}

/**
 * Tags already shown elsewhere in the Device Info modal (name/model/software-version rows) —
 * dropped from the live `/query/device-info` panel so nothing is shown twice.
 */
const DEVICE_INFO_REDUNDANT_TAGS_ALWAYS = new Set([
  'friendly-device-name', 'user-device-name', 'default-device-name', 'is-tv'
]);
/** Only redundant for non-RCE devices — shown there in the Model/Screen Size footer and the OS
 *  Version & Build row. RCE devices get neither (no modelName/modelNumber/softwareVersion fields
 *  on the client-side summary at all — see the `isRceDevice` branches below), so for RCE this
 *  table is the ONLY place any of it is shown; dropping it there was a real loss, not a de-dupe. */
const DEVICE_INFO_REDUNDANT_TAGS_NON_RCE = new Set([
  'model-name', 'model-number', 'software-version', 'software-build', 'screen-size'
]);

/** Tags reusing an existing Privacy Mode CSS class (see privacy-mode-architecture memory).
 *  Any OTHER tag ending in `-mac` (bluetooth-mac, wifi2-mac, and whatever else Roku/OEMs add —
 *  real dumps keep turning up more of these) falls back to the generic `.device-mac` class
 *  instead of needing a new entry here every time; see {@link buildDeviceInfoRows}. */
const DEVICE_INFO_MASK_CLASS: Record<string, string> = {
  'serial-number': 'device-serial',
  'wifi-mac': 'device-wifi-mac',
  'ethernet-mac': 'device-ethernet-mac'
};
/** Other persistent identifiers with no dedicated class — masked via the generic `data-privacy="mask"` escape hatch. */
const DEVICE_INFO_MASK_ATTR_TAGS = new Set([
  'device-id', 'advertising-id', 'udn', 'keyed-developer-id', 'network-name'
]);

/** trc = "The Roku Channel" (Roku's own first-party app — see developer.roku.com/trc-docs). */
const DEVICE_INFO_LABEL_ACRONYMS = new Set(['mac', 'ecp', 'tls', 'ui', 'tv', 'id', 'url', 'udn', 'dtv', 'av', 'trc']);

/** `wifi-mac` → "Wi-Fi MAC", `ecp-setting-mode` → "ECP Setting Mode", `has-wifi-5G-support` →
 *  "Has Wi-Fi 5G Support" (a bare digit+letter token like "5g" keeps its letter uppercase — it's
 *  a generation suffix, e.g. 5G/4G Wi-Fi, not a word to sentence-case), etc. */
function formatDeviceInfoLabel(tag: string): string {
  return tag
    .split('-')
    .map((word) => {
      const lower = word.toLowerCase();
      if (lower === 'wifi') return 'Wi-Fi';
      if (/^\d+[a-z]$/.test(lower)) return lower.toUpperCase();
      if (DEVICE_INFO_LABEL_ACRONYMS.has(lower)) return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/** Light, targeted value formatting — booleans, PascalCase enums (`PowerOn` → "Power On"), uptime seconds. */
function formatDeviceInfoValue(tag: string, raw: string): string {
  const v = raw.trim();
  if (!v) return S.app.unknown;
  if (v === 'true') return S.common.yes;
  if (v === 'false') return S.common.no;
  if (tag === 'uptime') {
    const secs = Number(v);
    if (Number.isFinite(secs) && secs >= 0) {
      const h = Math.floor(secs / 3600);
      const m = Math.floor((secs % 3600) / 60);
      return h > 0 ? `${h}h ${m}m` : `${m}m`;
    }
  }
  if (tag === 'network-type') {
    if (v === 'wifi') return S.app.networkTypeWifi;
    if (v === 'ethernet') return S.app.networkTypeEthernet;
  }
  if (tag === 'ecp-setting-mode') return v.charAt(0).toUpperCase() + v.slice(1);
  // PascalCase enum like "PowerOn" / "DisplayOff" → space before each inner capital.
  if (/^[A-Z][a-zA-Z0-9]*$/.test(v) && /[a-z][A-Z]/.test(v)) {
    return v.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  }
  return v;
}

type DeviceInfoRow = { tag: string; label: string; value: string; maskClass?: string; maskAttr?: boolean };

/**
 * Per-device cache of the already-built (parsed, labeled, formatted) Device Info rows — keyed by
 * `device.ip` same as `deviceHardwareImageCache` above. A successful fetch is cached and reused on
 * every later modal open for that device (skips the ECP round-trip AND the parse/format pass, not
 * just the network call) instead of re-querying every time the modal opens. In-memory/session-only
 * (cleared by an app restart, not invalidated on reconnect) — a deliberate simplicity trade-off:
 * most fields here are static (serial, MACs, model-ish info); a few (power-mode, uptime,
 * headphones-connected, developer-enabled) can drift stale between opens, but re-fetching every
 * open for those few fields defeats the point of caching at all. A failed fetch is NOT cached, so
 * a device that was unreachable gets retried on the next open rather than being stuck on empty.
 */
const deviceInfoRowsCache = new Map<string, DeviceInfoRow[]>();

/** Parse `/query/device-info`'s flat XML (no nested elements) into a tag → raw-text map. */
function parseDeviceInfoXml(xml: string): Record<string, string> {
  const fields: Record<string, string> = {};
  try {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror') || !doc.documentElement) return fields;
    for (const el of Array.from(doc.documentElement.children)) {
      fields[el.tagName] = el.textContent || '';
    }
  } catch {
    /* fields stays empty — panel shows the "unavailable" message */
  }
  return fields;
}

function buildDeviceInfoRows(fields: Record<string, string>, isRce: boolean): DeviceInfoRow[] {
  return Object.keys(fields)
    .filter((tag) => !DEVICE_INFO_REDUNDANT_TAGS_ALWAYS.has(tag) && (isRce || !DEVICE_INFO_REDUNDANT_TAGS_NON_RCE.has(tag)))
    .map((tag) => ({
      tag,
      label: formatDeviceInfoLabel(tag),
      value: formatDeviceInfoValue(tag, fields[tag]),
      maskClass: DEVICE_INFO_MASK_CLASS[tag] || (tag.endsWith('-mac') ? 'device-mac' : undefined),
      maskAttr: DEVICE_INFO_MASK_ATTR_TAGS.has(tag)
    }));
}

/** Fills the Device Info panel's scrollable body — the loading placeholder, the row list, or the unavailable message. */
function renderDeviceInfoPanelBody(container: HTMLElement, rows: DeviceInfoRow[]): void {
  container.textContent = '';
  if (!rows.length) {
    container.textContent = S.app.deviceInfoUnavailable;
    return;
  }
  for (const row of rows) {
    const rowEl = document.createElement('div');
    rowEl.className = 'device-info-panel-row';
    const labelEl = document.createElement('span');
    labelEl.className = 'device-info-panel-label';
    labelEl.textContent = row.label;
    const valueEl = document.createElement('span');
    valueEl.className = 'device-info-panel-value';
    if (row.maskClass) valueEl.classList.add(row.maskClass);
    if (row.maskAttr) {
      valueEl.classList.add('info-value');
      valueEl.dataset.privacy = 'mask';
    }
    valueEl.textContent = row.value;
    rowEl.appendChild(labelEl);
    rowEl.appendChild(valueEl);
    container.appendChild(rowEl);
  }
}

/**
 * Full-size hardware image in a lightbox (fetched independently of whatever the panel thumbnail
 * currently shows, so it's always current regardless of when the panel's own fetch resolved).
 * @param {object} device
 * @param {{ isRemote?: boolean, serverUrl?: string | null }} [opts]
 */
function openDeviceHardwareImageModal(
  device,
  opts: { isRemote?: boolean; serverUrl?: string | null } = {},
  opener?: HTMLElement | null
) {
  document.querySelectorAll('.device-hardware-image-modal-overlay').forEach((el) => el.remove());

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay device-hardware-image-modal-overlay';

  const modal = document.createElement('div');
  modal.className = 'device-hardware-image-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute(
    'aria-label',
    S.app.deviceImageAria(device.deviceName || device.modelName || S.app.rokuDevice)
  );

  const header = document.createElement('div');
  header.className = 'device-hardware-image-modal-header';

  const titleGroup = document.createElement('div');
  titleGroup.className = 'device-hardware-image-modal-title-group';

  const ip = typeof device.ip === 'string' ? device.ip.trim() : '';

  // Same panel lookup the offline-dot check always needed — extended here so the modal's header
  // matches its sidebar tab exactly: the kind icon (RCE cloud / relay server, via the same
  // devicePanelNameHtml the tab itself renders with) in front of the name, and the "@ <location>"
  // suffix after the ip/serial (S.app.atLocation, ditto) instead of a plainer bare version.
  let isOffline = false;
  let isRemotePanel = false;
  let locationName: string | null = null;
  let devicePanel: HTMLElement | null = null;
  if (ip) {
    // This modal is a one-shot snapshot built fresh at open time, not a live-updating element
    // `updateDeviceOfflineState` can reach later — so it must read the panel's current
    // `dataset.deviceOffline` (set by `applyConnectionGating`) right now, at build time, instead
    // of hardcoding "Connected" regardless of actual reachability.
    for (const connection of state.connectedDevices.values()) {
      if (connection.device?.ip !== ip) continue;
      const panel = document.getElementById(connection.tabId);
      devicePanel = panel;
      isOffline = panel?.dataset.deviceOffline === 'true';
      isRemotePanel = panel?.dataset.isRemote === 'true';
      if (isRemotePanel) {
        const location = panel?.dataset.locationId ? state.remoteLocations.get(panel.dataset.locationId) : null;
        locationName = location?.name || S.app.remote;
      }
      break;
    }
  }

  const titleEl = document.createElement('span');
  titleEl.className = 'device-hardware-image-modal-title';
  setSafeHTML(titleEl, devicePanelNameHtml(device, isRemotePanel));
  titleGroup.appendChild(titleEl);

  if (ip) {
    const ipRow = document.createElement('div');
    ipRow.className = 'device-hardware-image-modal-ip-row motion-keep';
    const dot = document.createElement('span');
    dot.className = 'status-dot';
    if (isOffline) {
      dot.style.background = 'var(--accent-red)';
      dot.title = S.app.deviceOffline;
      dot.setAttribute('aria-label', S.app.deviceOffline);
    } else {
      dot.title = S.common.connected;
      dot.setAttribute('aria-label', S.common.connected);
    }
    const ipEl = document.createElement('span');
    ipEl.className = 'device-ip';
    ipEl.textContent = locationName ? S.app.atLocation(ip, locationName) : ip;
    ipRow.appendChild(dot);
    ipRow.appendChild(ipEl);
    titleGroup.appendChild(ipRow);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'modal-close device-hardware-image-modal-close';
  closeBtn.setAttribute('aria-label', S.common.close);
  setSafeHTML(closeBtn, icon('x', 'icon-sm'));

  const body = document.createElement('div');
  body.className = 'device-hardware-image-modal-body';

  // No hardware photo resolved (fetch failed/timed out, or the device just hasn't been
  // health-checked yet) — the modal is still worth opening for the model/software/actions below,
  // so show the same TV/STB glyph used elsewhere instead of a broken <img>. Also used when a
  // resolved imageSrc turns out not to actually load (e.g. a stale/guessed UPnP icon path).
  const showPlaceholder = () => {
    const isTv = device.isTv || (device.modelName && device.modelName.toLowerCase().includes('tv'));
    setSafeHTML(
      body,
      `<div class="device-hardware-image-modal-placeholder">
        <span class="icon icon-xl"><svg><use href="#icon-${isTv ? 'tv' : 'stb'}"/></svg></span>
        <p class="device-hardware-image-modal-placeholder-text">${escapeHtml(S.app.deviceImageNotFetched)}</p>
      </div>`
    );
  };

  const showImage = (imageSrc: string) => {
    const img = document.createElement('img');
    img.className = 'device-hardware-image-modal-img';
    img.src = imageSrc;
    img.alt = '';
    img.addEventListener(
      'error',
      () => {
        devLog('[Device Hardware Image] modal image failed to load, falling back to placeholder:', imageSrc);
        showPlaceholder();
      },
      { once: true }
    );
    setSafeHTML(body, '');
    body.appendChild(img);
  };

  // Already resolved for this device this session (e.g. the panel icon already loaded it) —
  // show it immediately instead of flashing the placeholder first.
  const cachedSrc = getCachedDeviceHardwareImageSrc(device, !!opts.isRemote, opts.serverUrl || null);
  if (cachedSrc) {
    showImage(cachedSrc);
  } else {
    showPlaceholder();
  }
  void loadDeviceHardwareImageSrc(device, !!opts.isRemote, opts.serverUrl || null).then((imageSrc) => {
    if (!imageSrc || !body.isConnected || cachedSrc) return;
    showImage(imageSrc);
  });

  header.appendChild(titleGroup);
  header.appendChild(closeBtn);
  modal.appendChild(header);

  // Everything below the header (image, footer rows, actions, relay row) lives in a left
  // column, wrapped in a row so the Device Info panel below can sit alongside it as an
  // absolutely-positioned right column that matches its height (see the CSS for why absolute,
  // not a shared grid/flex track).
  const contentRow = document.createElement('div');
  contentRow.className = 'device-hardware-image-modal-content-row';
  modal.appendChild(contentRow);

  const leftCol = document.createElement('div');
  leftCol.className = 'device-hardware-image-modal-left';
  contentRow.appendChild(leftCol);
  leftCol.appendChild(body);

  // ── Device Info panel (right column) ─────────────────────────────────────
  // Live ECP `/query/device-info` dump, alongside the already-cached fields to the left. RCE
  // devices have no real ip:8060 to hit, but the same ECP endpoint is reachable through the
  // Device API's ECP proxy instead (`rceQuery`, mirroring `enrichWithEcpMode` in
  // rce-handlers.ts) — same XML shape either way, so the parse/format pipeline is unchanged.
  const rceInfoDevice = isRceDevice(device) ? (device as RceDeviceSummary) : null;
  if (rceInfoDevice || ip) {
    modal.classList.add('device-hardware-image-modal--with-info');
    const infoPanel = document.createElement('div');
    infoPanel.className = 'device-hardware-image-modal-info-panel';
    const infoTitle = document.createElement('div');
    infoTitle.className = 'device-hardware-image-modal-info-panel-title';
    infoTitle.textContent = S.app.deviceInfoPanelTitle;
    const infoRefreshBtn = document.createElement('button');
    infoRefreshBtn.type = 'button';
    infoRefreshBtn.className = 'device-hardware-image-modal-info-panel-refresh motion-keep';
    infoRefreshBtn.title = S.app.refreshDeviceInfo;
    infoRefreshBtn.setAttribute('aria-label', S.app.refreshDeviceInfo);
    setSafeHTML(infoRefreshBtn, icon('refresh', 'icon-xs'));
    infoTitle.appendChild(infoRefreshBtn);
    const infoBody = document.createElement('div');
    infoBody.className = 'device-hardware-image-modal-info-panel-body';
    infoPanel.appendChild(infoTitle);
    infoPanel.appendChild(infoBody);
    contentRow.appendChild(infoPanel);

    const deviceInfoCacheKey = typeof device.ip === 'string' ? device.ip : '';

    const fetchDeviceInfoXml = (): Promise<{ success?: boolean; data?: string }> => {
      if (rceInfoDevice) {
        const accountName = rceInfoDevice.accountName || '';
        const instanceApiUrl = rceInfoDevice.runningDevice?.instanceApiUrl || '';
        // Not running / never enriched with an instance URL — nothing to query yet.
        if (!accountName || !instanceApiUrl) return Promise.resolve({ success: false });
        return window.roku.rceQuery(accountName, instanceApiUrl, '/query/device-info');
      }
      return window.roku.query(ip, '/query/device-info');
    };

    // Shared by the initial cache-miss load and the manual refresh button — always re-fetches
    // live (the refresh button's whole point is bypassing the cache), and always overwrites the
    // cache entry with whatever it gets back so the *next* open reflects the refreshed data too.
    const loadDeviceInfo = () => {
      // `.rce-info-spinner` is the same spinning-ring glyph the RCE account modal's own
      // "loading" state already uses elsewhere in this file — reused as-is, no new keyframe.
      setSafeHTML(
        infoBody,
        `<div class="device-hardware-image-modal-info-panel-loading">
          <span class="rce-info-spinner motion-keep" aria-hidden="true"></span>
          <span>${escapeHtml(S.common.loading)}</span>
        </div>`
      );
      void fetchDeviceInfoXml()
        .then((res: { success?: boolean; data?: string }) => {
          if (!infoBody.isConnected) return;
          const rows = res && res.success && res.data
            ? buildDeviceInfoRows(parseDeviceInfoXml(res.data), Boolean(rceInfoDevice))
            : [];
          if (rows.length && deviceInfoCacheKey) deviceInfoRowsCache.set(deviceInfoCacheKey, rows);
          renderDeviceInfoPanelBody(infoBody, rows);
        })
        .catch(() => {
          if (infoBody.isConnected) renderDeviceInfoPanelBody(infoBody, []);
        })
        .finally(() => {
          infoRefreshBtn.disabled = false;
          infoRefreshBtn.classList.remove('is-busy');
        });
    };

    const cachedDeviceInfoRows = deviceInfoCacheKey ? deviceInfoRowsCache.get(deviceInfoCacheKey) : undefined;
    if (cachedDeviceInfoRows) {
      renderDeviceInfoPanelBody(infoBody, cachedDeviceInfoRows);
    } else {
      loadDeviceInfo();
    }

    infoRefreshBtn.addEventListener('click', () => {
      infoRefreshBtn.disabled = true;
      infoRefreshBtn.classList.add('is-busy');
      loadDeviceInfo();
    });
  }

  const footerItems: Array<{ label: string; value: string; end?: boolean }> = [];
  const footerModel = getDeviceHardwareImageModalFooterModel(device);
  if (footerModel) footerItems.push({ label: S.app.labelModel, value: footerModel });
  const screenSize = getDeviceHardwareImageModalScreenSize(device);
  // Right-align Screen Size to the far edge of the footer (only meaningful when
  // Model is also present; on its own it just sits at the start).
  if (screenSize) footerItems.push({ label: S.app.labelScreenSize, value: screenSize, end: footerItems.length > 0 });
  if (footerItems.length) {
    const footer = document.createElement('div');
    footer.className = 'device-hardware-image-modal-footer';
    for (const item of footerItems) {
      const cell = document.createElement('div');
      cell.className = 'device-hardware-image-modal-footer-item';
      if (item.end) cell.classList.add('device-hardware-image-modal-footer-item--end');
      const label = document.createElement('span');
      label.className = 'device-hardware-image-modal-footer-label';
      label.textContent = item.label;
      const value = document.createElement('div');
      value.className = 'device-hardware-image-modal-footer-value';
      value.textContent = item.value;
      cell.appendChild(label);
      cell.appendChild(value);
      footer.appendChild(cell);
    }
    leftCol.appendChild(footer);
  }

  // RCE has none of the fields the Model/Screen Size footer above reads (no modelName/modelNumber/
  // screenSize) — show its own account/snapshot/uptime details instead, in the same row list the
  // RCE User Info modal already uses (`.rce-info-row(s)`, no new CSS needed).
  if (isRceDevice(device)) {
    const rceDevice = device as RceDeviceSummary;
    const rceRows = buildRceDeviceInfoRows(rceDevice);
    const rowsWrap = document.createElement('div');
    rowsWrap.className = 'rce-info-rows';
    setSafeHTML(
      rowsWrap,
      rceRows
        .map(({ key, label, value, bar }) =>
          bar
            ? `
        <div class="rce-info-row rce-info-row--runtime">
          <span class="rce-info-runtime-text">${escapeHtml(bar.elapsedText)}</span>
          <span class="rce-info-runtime-bar"><span class="rce-info-runtime-fill" style="width:${bar.percent}%"></span></span>
          <span class="rce-info-runtime-text">${escapeHtml(bar.rightText)}</span>
        </div>`
            : `
        <div class="rce-info-row">
          <span class="rce-info-label">${label}</span>
          <span class="rce-info-value"${key ? ` data-row="${key}"` : ''}>${value}</span>
        </div>`
        )
        .join('')
    );
    leftCol.appendChild(rowsWrap);

    // The Organization row starts as a placeholder — `device.accountName` is only the RDS
    // location's own display name (the secret-store lookup key), not the real RCE org — so the
    // real name is fetched here and swapped in once `GET /user/me` resolves.
    if (rceDevice.accountName) {
      void window.roku.rceGetUserInfo(rceDevice.accountName).then((result) => {
        if (!result || !result.success || !result.user || !rowsWrap.isConnected) return;
        const orgValueEl = rowsWrap.querySelector('[data-row="organization"]');
        if (orgValueEl) orgValueEl.textContent = result.user.username || S.app.unknown;
      });
    }
  }

  // ── Software version + device actions ────────────────────────────────────
  // A second footer row: software/OS version on the left, and two stacked
  // buttons on the right (Check for Updates, Restart Device). Both actions post
  // to the device's Developer Application Installer (plugin_swup) via the
  // preload bridge and need the stored developer password.
  // RCE has no `plugin_swup` equivalent wired (design doc doesn't cover it) and no real IP for
  // `isValidIp` to accept, so this whole row is hidden rather than offering two buttons that
  // always fail with a confusing "Invalid device IP address".
  if (!isRceDevice(device)) {
    const actions = document.createElement('div');
    actions.className = 'device-hardware-image-modal-actions';

    const swCell = document.createElement('div');
    swCell.className = 'device-hardware-image-modal-footer-item';
    const swLabel = document.createElement('span');
    swLabel.className = 'device-hardware-image-modal-footer-label';
    swLabel.textContent = S.app.labelOsVersionBuild;
    const swValue = document.createElement('div');
    swValue.className = 'device-hardware-image-modal-footer-value';
    const swVersion = typeof device.softwareVersion === 'string' ? device.softwareVersion.trim() : '';
    const swBuild = typeof device.softwareBuild === 'string' ? device.softwareBuild.trim() : '';
    swValue.textContent = swVersion ? `${swVersion}${swBuild ? ` (${swBuild})` : ''}` : S.app.unknown;
    swCell.appendChild(swLabel);
    swCell.appendChild(swValue);

    const actionsLeftCol = document.createElement('div');
    actionsLeftCol.className = 'device-hardware-image-modal-actions-left';

    // Icon-only buttons; the label lives in the native tooltip + aria-label.
    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'btn btn-secondary device-hardware-image-modal-action-btn';
    checkBtn.title = S.app.checkForUpdates;
    checkBtn.setAttribute('aria-label', S.app.checkForUpdates);
    setSafeHTML(checkBtn, icon('refresh', 'icon-md'));

    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = 'btn btn-secondary device-hardware-image-modal-action-btn';
    restartBtn.title = S.app.restartDevice;
    restartBtn.setAttribute('aria-label', S.app.restartDevice);
    setSafeHTML(restartBtn, icon('replay', 'icon-md'));

    const checkSlot = document.createElement('div');
    checkSlot.className = 'device-hardware-image-modal-update-slot';
    checkSlot.appendChild(checkBtn);

    const rightCol = document.createElement('div');
    rightCol.className = 'device-hardware-image-modal-actions-right';
    rightCol.appendChild(restartBtn);

    actionsLeftCol.appendChild(swCell);
    actionsLeftCol.appendChild(checkSlot);
    actions.appendChild(actionsLeftCol);
    actions.appendChild(rightCol);
    leftCol.appendChild(actions);

    const actionIp = typeof device.ip === 'string' ? device.ip.trim() : '';
    const serial =
      device.serialNumber != null ? String(device.serialNumber).trim() : '';
    const getPwd = () => (serial ? getStoredPassword(serial) || '' : '');

    const runAction = async (
      btn: HTMLButtonElement,
      label: string,
      fn: (ip: string, password: string) => Promise<{ success?: boolean; message?: string; error?: string } | undefined>
    ) => {
      if (!actionIp) {
        showToast(S.app.deviceIpUnavailable, 'error');
        return;
      }
      const pwd = getPwd();
      if (!pwd) {
        showToast(S.app.setDevPasswordFirst, 'error');
        return;
      }
      checkBtn.disabled = true;
      restartBtn.disabled = true;
      btn.classList.add('is-busy');
      try {
        const res = await fn(actionIp, pwd);
        if (res && res.success) {
          showToast(res.message || S.app.actionSucceeded(label), 'success');
        } else {
          showToast((res && res.error) || S.app.actionFailed(label), 'error');
        }
      } catch (err) {
        showToast(S.app.actionFailedWith(label, errMessage(err)), 'error');
      } finally {
        checkBtn.disabled = false;
        restartBtn.disabled = false;
        btn.classList.remove('is-busy');
      }
    };

    checkBtn.addEventListener('click', () =>
      runAction(checkBtn, S.app.checkForUpdatesLabel, (ip, pwd) => window.roku.checkForUpdate(ip, pwd))
    );
    restartBtn.addEventListener('click', () =>
      runAction(restartBtn, S.app.restartDeviceLabel, (ip, pwd) => window.roku.reboot(ip, pwd))
    );
  }

  // ── Developer Password row ────────────────────────────────────────────────
  // The Dev App card's own Auth control (badge + field | Remember | Verify), cloned from the panel
  // template and run by the same password-auth code (dev-auth-row.ts). With the tab open the two
  // mirror each other, so the password can be verified or remembered from here as well.
  let disposeAuthRow: (() => void) | null = null;
  if (!isRceDevice(device) && ip) {
    const authSerial = device.serialNumber != null ? String(device.serialNumber).trim() : '';
    disposeAuthRow = mountDevAuthRow(
      leftCol,
      createApiAdapter(!!opts.isRemote, ip, opts.serverUrl ?? null),
      authSerial || undefined,
      devicePanel
    );
  }

  // Set below, inside the relay block, so `teardown` can null out
  // `activeRelayModalRefresh` on close without clobbering a newer modal's registration.
  let relayApplyFn: ((cfg: any) => void) | null = null;

  // ── Sideload Relay shortcut row ───────────────────────────────────────────
  // Add/remove this device from the relay's target list without leaving the
  // Device tab (the full picker still lives in Settings → Sideload Relay →
  // Setup Devices; this is a one-device shortcut onto the same config).
  // Works for RCE too: `relayId` below resolves to the device's serial (RCE's `ip` field already
  // *is* its serial — see normalizeRceDevice), and main process (relay-handlers.ts / fanout.ts)
  // checks the RCE device registry by that same serial before falling back to raw-IP Digest auth —
  // no different here than a physical device whose IP might also go stale, just resolved from a
  // registry that's fed by RCE account calls instead of SSDP/subnet scans.
  {
    const relaySerial = device.serialNumber != null ? String(device.serialNumber).trim() : '';
    const relayIp = typeof device.ip === 'string' ? device.ip.trim() : '';
    const relayId = relaySerial || relayIp;
    if (relayId) {
      // Same shape as the OS Version & Build row above: a 75/25 grid, left cell holding
      // a label + a second line (there it's the version string, here it's the "Manage in
      // Settings" link), right cell bordered-off and centered like the action buttons —
      // just holding a toggle instead of a button.
      const relayRow = document.createElement('div');
      // The extra modifier class only suppresses the divider border below (scoped so it
      // doesn't affect the OS Version row, which shares the base class).
      relayRow.className = 'device-hardware-image-modal-actions device-hardware-image-modal-relay-actions';

      const relayCell = document.createElement('div');
      relayCell.className = 'device-hardware-image-modal-footer-item';
      const relayLabel = document.createElement('span');
      relayLabel.className = 'device-hardware-image-modal-footer-label';
      relayLabel.textContent = S.sideloadRelay.deviceRowLabel;
      const relayLink = document.createElement('button');
      relayLink.type = 'button';
      relayLink.className = 'device-hardware-image-modal-footer-value help-settings-link';
      relayLink.dataset.settingsSection = 'sideload-relay';
      relayLink.dataset.settingsHighlight = 'optSideloadRelay-row';
      relayLink.textContent = S.sideloadRelay.deviceRowManageLinkText;
      relayCell.appendChild(relayLabel);
      relayCell.appendChild(relayLink);

      const relayControl = document.createElement('div');
      relayControl.className = 'device-hardware-image-modal-actions-right';

      relayRow.appendChild(relayCell);
      relayRow.appendChild(relayControl);
      leftCol.appendChild(relayRow);

      // Password-validation failures render here — below the row, not squeezed into the
      // control cell alongside the input — and self-clear after a few seconds.
      const relayErrorRow = document.createElement('div');
      relayErrorRow.className = 'device-hardware-image-modal-relay-error-row';
      relayErrorRow.setAttribute('aria-live', 'polite');
      leftCol.appendChild(relayErrorRow);

      // Shared by the initial fetch below and by `activeRelayModalRefresh` (live updates
      // from Settings' Setup Devices modal changing this same device from the other
      // window). Skips applying while an inline password entry is in progress here, so an
      // unrelated change elsewhere can't yank the input out from under a keystroke.
      const applyRelayConfig = (cfg: any) => {
        if (!relayControl.isConnected) return;
        if (relayControl.querySelector('.device-hardware-image-modal-relay-pw-field')) return;
        if (!cfg || !cfg.enabled) {
          renderRelayToggle(relayControl, device, relaySerial, relayIp, false, true, relayErrorRow);
          return;
        }
        const isTarget =
          Array.isArray(cfg.targets) &&
          cfg.targets.some((t: any) => (t.serial || t.ip) === relayId && t.enabled !== false);
        renderRelayToggle(relayControl, device, relaySerial, relayIp, isTarget, false, relayErrorRow);
      };
      relayApplyFn = applyRelayConfig;
      activeRelayModalRefresh = applyRelayConfig;

      void (async () => {
        let cfg: any = null;
        try {
          const res = await window.roku.sideloadRelayGetConfig();
          cfg = res && res.config;
        } catch {
          /* leave the disabled placeholder below on failure */
        }
        applyRelayConfig(cfg);
      })();
    }
  }

  overlay.appendChild(modal);
  prepareModalOpenOrigin(overlay, opener ?? null);
  document.body.appendChild(overlay);
  overlay.classList.add('active');
  overlay.classList.add('modal-motion-enabled');
  playModalOpenMotion(overlay);

  let detachEsc = () => {};
  const teardown = () => {
    overlay.remove();
    detachEsc();
    if (relayApplyFn && activeRelayModalRefresh === relayApplyFn) activeRelayModalRefresh = null;
    disposeAuthRow?.();
  };

  const requestClose = () => {
    closeModalWithOriginMotion(overlay, teardown);
  };

  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    requestClose();
  });
  // Backdrop click-to-close, mousedown-gated so a text selection inside the
  // dialog body that ends on the backdrop doesn't dismiss the modal.
  attachBackdropClickToClose(overlay, requestClose);
  detachEsc = attachEscToClose(requestClose);
  closeBtn.focus();
}

/**
 * Sidebar device card thumbnail (decorative: hardware image or TV/STB glyph; no modal).
 * @param {HTMLElement | null} thumbEl
 * @param {object} device
 * @param {{ isRemote?: boolean, serverUrl?: string | null }} [opts]
 */
function setDeviceCardThumbnail(
  thumbEl: Element | null,
  device,
  opts: { isRemote?: boolean; serverUrl?: string | null } = {}
) {
  if (!thumbEl || !device || !(thumbEl instanceof HTMLElement)) return;
  const isRemote = !!opts.isRemote;
  const serverUrl = opts.serverUrl || null;
  const isTv = device.isTv || (device.modelName && device.modelName.toLowerCase().includes('tv'));
  const iconName = isTv ? 'tv' : 'stb';
  const fallbackHtml =
    '<span class="icon icon-xs icon-accent"><svg><use href="#icon-' +
    escapeHtml(iconName) +
    '"/></svg></span>';

  const showFallback = () => {
    thumbEl.className = 'device-card-thumb';
    setSafeHTML(thumbEl, fallbackHtml);
  };
  const showImage = (hardwareSrc: string) => {
    const img = document.createElement('img');
    img.className = 'device-card-thumb-img';
    img.alt = '';
    img.decoding = 'async';
    img.src = hardwareSrc;
    img.setAttribute('aria-hidden', 'true');
    img.addEventListener(
      'error',
      () => {
        devLog('[Device Hardware Image] sidebar thumbnail failed to load, falling back to glyph:', hardwareSrc);
        showFallback();
      },
      { once: true }
    );
    thumbEl.className = 'device-card-thumb device-card-thumb--hardware';
    setSafeHTML(thumbEl, '');
    thumbEl.appendChild(img);
  };

  // Already resolved for this device this session — show it immediately, no fallback flash.
  const cachedSrc = getCachedDeviceHardwareImageSrc(device, isRemote, serverUrl);
  if (cachedSrc) {
    showImage(cachedSrc);
    return;
  }

  showFallback();
  subscribeDeviceHardwareImageUpdates(device, isRemote, serverUrl, () => thumbEl.isConnected, showImage);
  void loadDeviceHardwareImageSrc(device, isRemote, serverUrl).then((hardwareSrc) => {
    if (!hardwareSrc || !thumbEl.isConnected) return;
    showImage(hardwareSrc);
  });
}

/**
 * Device tab header: UPnP hardware image when available, else TV/STB SVG.
 * @param {HTMLElement | null} iconEl
 * @param {object} device
 * @param {{ isRemote?: boolean, serverUrl?: string | null }} [opts]
 */
function setDevicePanelIcon(
  iconEl: Element | null,
  device,
  opts: { isRemote?: boolean; serverUrl?: string | null } = {}
) {
  if (!iconEl || !device || !(iconEl instanceof HTMLElement)) return;
  const isRemote = !!opts.isRemote;
  const serverUrl = opts.serverUrl || null;
  const isTv = device.isTv || (device.modelName && device.modelName.toLowerCase().includes('tv'));
  const iconName = isTv ? 'tv' : 'stb';
  const fallbackHtml =
    '<span class="icon icon-xl icon-accent"><svg><use href="#icon-' +
    escapeHtml(iconName) +
    '"/></svg></span>';

  // The button opens the device-details modal (image + model/software/actions) regardless of
  // whether a real hardware photo resolved — the modal is useful on its own merits (restart,
  // check for updates, ...), not just as an image lightbox, so a missing photo shouldn't hide it.
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'device-panel-hardware-btn';
  btn.setAttribute(
    'aria-label',
    S.app.viewLargerImage(device.deviceName || device.modelName || S.app.rokuDevice)
  );
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const opener = e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
    openDeviceHardwareImageModal(device, { isRemote, serverUrl }, opener);
  });

  const showFallback = () => {
    iconEl.classList.remove('device-panel-icon--hardware');
    setSafeHTML(btn, fallbackHtml);
  };
  const showImage = (hardwareSrc: string) => {
    const img = document.createElement('img');
    img.className = 'device-panel-hardware-img';
    img.alt = '';
    img.decoding = 'async';
    img.src = hardwareSrc;
    img.addEventListener(
      'error',
      () => {
        devLog('[Device Hardware Image] panel icon failed to load, falling back to glyph:', hardwareSrc);
        showFallback();
      },
      { once: true }
    );
    iconEl.classList.add('device-panel-icon--hardware');
    setSafeHTML(btn, '');
    btn.appendChild(img);
  };

  setSafeHTML(iconEl, '');
  iconEl.appendChild(btn);

  // Already resolved for this device this session — show it immediately, no fallback flash.
  const cachedSrc = getCachedDeviceHardwareImageSrc(device, isRemote, serverUrl);
  if (cachedSrc) {
    showImage(cachedSrc);
    return;
  }

  showFallback();
  subscribeDeviceHardwareImageUpdates(device, isRemote, serverUrl, () => iconEl.isConnected, showImage);
  void loadDeviceHardwareImageSrc(device, isRemote, serverUrl).then((hardwareSrc) => {
    if (!hardwareSrc || !iconEl.isConnected) return;
    showImage(hardwareSrc);
  });
}

/**
 * Responsive device-panel header. Keeps the section selector (inner tabs)
 * horizontally centered in the *header* (not just the leftover space beside the
 * device info) and, as the header narrows, degrades gracefully through this
 * priority ladder — each rung only used when the previous doesn't fit:
 *
 *   0. device info shown  + full-size tabs
 *   1. device info HIDDEN  + full-size tabs   (name/IP live in the image modal)
 *   2. device info hidden  + compact tabs      (tighter padding/font/gap)
 *   3. device info hidden  + icon-only tabs     (labels move to a hover tooltip)
 *
 * Centering is handled by the CSS (header is a `1fr auto 1fr` grid, so the
 * center tab strip is always horizontally centered in the header). The right
 * column (Device Performance strip / "paused" banner) truncates to fit its
 * track, yielding space to the tabs, with the full text in a tooltip.
 *
 * This controller only decides the tab rung. The section selector has priority:
 * it stays full while each side track can still hold its need — the left block's
 * info (or, once hidden, the icon) and a small reserved floor for the right
 * block (RIGHT_FLOOR). Because the grid centers, both side tracks are equal, so
 * the fit budget is H − 2·max(leftNeed, rightReserve) − 2·gap. The perf block
 * then shrinks into whatever the right track gives it (≥ RIGHT_FLOOR).
 *
 * Hysteresis: rungs downgrade the moment the current one stops fitting, but only
 * upgrade once the lower rung fits with HYST px of slack — so dragging the
 * window slowly across a boundary can't flip-flop.
 *
 * Loop-safety: header width is fixed by the outer layout and is independent of
 * our class toggles (they change the center/side content, not the header's own
 * width); the cached natural widths don't depend on our toggles; and every class
 * write is guarded to fire only on an actual change, so apply() is idempotent
 * and can't drive the observers in a loop. Observers are disconnected on tab
 * close via panel._headerResponsiveCleanup (see disconnectDevice).
 */
function setupDevicePanelHeaderResponsive(panel) {
  const header = panel.querySelector('.device-panel-header');
  const left = panel.querySelector('.device-panel-left');
  const right = panel.querySelector('.device-panel-right');
  const nav = panel.querySelector('.device-panel-nav');
  const info = panel.querySelector('.device-panel-info');
  const innerTabs = panel.querySelector('.inner-tabs');
  if (
    !(header instanceof HTMLElement) ||
    !(left instanceof HTMLElement) ||
    !(nav instanceof HTMLElement) ||
    !(innerTabs instanceof HTMLElement)
  ) {
    return;
  }

  // Read the header column gap from CSS so the JS math can't silently drift if
  // the stylesheet gap changes.
  const parsedGap = parseFloat(getComputedStyle(header).columnGap || '');
  const GAP = Number.isFinite(parsedGap) ? parsedGap : 16;
  const HYST = 16; // px dead-band to keep rung boundaries from flip-flopping
  const RIGHT_FLOOR = 140; // min width the perf/paused block keeps (icon + action) before tabs collapse

  // The right block's two possible occupants; used to detect when it's active.
  const perfWrap = right instanceof HTMLElement ? right.querySelector('[data-device-panel-perf-wrap]') : null;
  const pausedNav = right instanceof HTMLElement ? right.querySelector('[data-device-panel-paused-nav]') : null;
  const rightActive = () =>
    (perfWrap instanceof HTMLElement && !perfWrap.hidden) ||
    (pausedNav instanceof HTMLElement && !pausedNav.hidden);

  let wFull = 0; // tab strip natural width, full
  let wCompact = 0; // tab strip natural width, compact
  let leftInfo = 0; // left block width with the device info shown
  let leftNoInfo = 0; // left block width with the device info hidden
  let measured = false;
  let scheduled = false;
  let rafId = 0;
  let rung = 0; // current ladder rung (see doc comment)

  const rectW = (el: Element | null) => (el ? el.getBoundingClientRect().width : 0);

  const measure = () => {
    const hadCompact = innerTabs.classList.contains('is-compact');
    const hadIcons = innerTabs.classList.contains('is-icons');
    innerTabs.classList.remove('is-compact', 'is-icons');
    wFull = innerTabs.scrollWidth;
    innerTabs.classList.add('is-compact');
    wCompact = innerTabs.scrollWidth;
    innerTabs.classList.remove('is-compact');
    if (hadCompact) innerTabs.classList.add('is-compact');
    if (hadIcons) innerTabs.classList.add('is-icons');

    // Left block width with the device info shown vs. hidden. We force the block
    // to `max-content` while measuring the shown state: the name/IP truncate
    // (ellipsis, min-width:0) when their grid track is narrow, so a plain
    // getBoundingClientRect would UNDER-measure leftInfo — the rung math would
    // then think the info fits and show it truncated instead of hiding it.
    // Measuring the untruncated width makes rung 0 mathematically guarantee the
    // grid track is wide enough for the info (no truncation), and hides it below.
    if (info instanceof HTMLElement) {
      const wasHidden = info.classList.contains('is-hidden');
      info.classList.remove('is-hidden');
      // Lift BOTH the width and the `max-width: 100%` cap (which otherwise clamps
      // `max-content` back to the narrow grid track, keeping the read truncated).
      const prevW = left.style.width;
      const prevMaxW = left.style.maxWidth;
      left.style.width = 'max-content';
      left.style.maxWidth = 'none';
      leftInfo = rectW(left);
      left.style.width = prevW;
      left.style.maxWidth = prevMaxW;
      info.classList.add('is-hidden');
      leftNoInfo = rectW(left);
      if (!wasHidden) info.classList.remove('is-hidden');
    } else {
      leftInfo = leftNoInfo = rectW(left);
    }
    measured = true;
  };

  const setClass = (el: HTMLElement, name: string, on: boolean) => {
    if (el.classList.contains(name) !== on) el.classList.toggle(name, on);
  };

  const apply = () => {
    const H = header.clientWidth;
    if (H <= 0) return;
    // The grid centers the strip, so both side tracks are equal — the binding
    // side is whichever needs more. The right block only reserves a small floor
    // (it truncates below its natural width), so a wide perf strip / paused
    // banner yields to the tabs instead of collapsing them.
    const rightReserve = rightActive() ? RIGHT_FLOOR : 0;
    const availInfo = H - 2 * Math.max(leftInfo, rightReserve) - 2 * GAP;
    const availNoInfo = H - 2 * Math.max(leftNoInfo, rightReserve) - 2 * GAP;

    // Rung table: [needed strip width, available width, resulting config].
    // Rung 3 (icons) needs 0 → always fits, so it's the last-resort floor.
    const rungs = [
      { need: wFull, avail: availInfo, hideInfo: false, compact: false, icons: false },
      { need: wFull, avail: availNoInfo, hideInfo: true, compact: false, icons: false },
      { need: wCompact, avail: availNoInfo, hideInfo: true, compact: true, icons: false },
      { need: 0, avail: availNoInfo, hideInfo: true, compact: false, icons: true }
    ];
    const fits = (i: number, margin: number) => rungs[i].need <= rungs[i].avail - margin;
    // Downgrade the moment the current rung stops fitting…
    while (rung < 3 && !fits(rung, 0)) rung++;
    // …but only upgrade once the lower rung fits with hysteresis slack.
    while (rung > 0 && fits(rung - 1, HYST)) rung--;

    const cfg = rungs[rung];
    if (info instanceof HTMLElement) setClass(info, 'is-hidden', cfg.hideInfo);
    setClass(innerTabs, 'is-compact', cfg.compact);
    setClass(innerTabs, 'is-icons', cfg.icons);
  };

  const run = () => {
    // Don't measure until the panel is actually laid out — a hidden/detached
    // panel reports zero widths, which would cache bogus thresholds.
    if (header.clientWidth <= 0) return;
    if (!measured) measure();
    apply();
  };

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    rafId = requestAnimationFrame(() => {
      scheduled = false;
      run();
    });
  };

  // Observe the header: with the grid, its width tracks the real available space
  // (the center track is content-sized, so it wouldn't reflect window/sidebar
  // resizes). Our class toggles don't change the header's own width → no loop.
  const ro = new ResizeObserver(schedule);
  ro.observe(header);

  // The Network tab is revealed/hidden via an inline `display` style (changes
  // the strip's natural width); the perf/paused blocks toggle via the `hidden`
  // attribute (changes whether the right side reserves space) — react to both.
  const mo = new MutationObserver(() => {
    measured = false;
    schedule();
  });
  mo.observe(innerTabs, { attributes: true, attributeFilter: ['style'], subtree: true });
  if (right instanceof HTMLElement) {
    mo.observe(right, { attributes: true, attributeFilter: ['hidden'], subtree: true });
  }

  // Font loading can change label widths after first paint.
  let alive = true;
  if (document.fonts?.ready) {
    document.fonts.ready
      .then(() => {
        if (!alive) return;
        measured = false;
        schedule();
      })
      .catch(() => {});
  }

  schedule();

  // Re-measure when the device is renamed / info changes live.
  panel._headerResponsiveRemeasure = () => {
    measured = false;
    schedule();
  };
  // Deterministic teardown on tab close (matches the other per-panel cleanups).
  panel._headerResponsiveCleanup = () => {
    alive = false;
    if (scheduled) cancelAnimationFrame(rafId);
    ro.disconnect();
    mo.disconnect();
  };
}

// Device-panel header name text, prefixed with a kind-specific icon so a remote/RCE device is
// visually distinguishable from a local one at a glance. Shared by initial panel creation and the
// periodic connection-health-check refresh below — both must render the same HTML, since the
// refresh previously plain-texted this element and silently wiped whatever icon creation had set.
function devicePanelNameHtml(device, isRemote: boolean): string {
  const name = escapeHtml(device.deviceName || device.modelName || S.app.unknownRoku);
  const prefix =
    isRceDevice(device)
      // The cloud glyph's ink only fills the middle ~half of its viewBox (unlike the server
      // icon's two rects, which run nearly edge to edge) — at the same icon-sm font-size it reads
      // visibly smaller/lighter next to the device name, so it gets one size step up to match.
      ? icon('cloud', 'icon-md', 'icon-cyan')
      : isRemote
        ? icon('server', 'icon-sm', 'icon-cyan')
        : '';
  return prefix ? `${prefix} ${name}` : name;
}

function createDevicePanel(device, tabId, isRemote = false, serverUrl = null, locationId = null) {
  devLog('Creating device panel for:', device.deviceName, device.ip, isRemote ? '(remote)' : '(local)');
  
  const template = elements.devicePanelTemplate;
  if (!template) {
    rendererError('Device panel template not found!');
    return document.createElement('div');
  }
  
  const clonedTemplate = template.content.cloneNode(true);
  const panel = document.createElement('div');
  panel.className = 'tab-panel';
  panel.id = tabId;
  panel.dataset.ip = device.ip;
  // "Enable Debugger" lives on the device object from here on (device.debuggerEnabled) — see
  // modules/utils/device-debugger-flag.ts. Panel modules read it / listen for its change event.
  bindPanelDevice(panel, device);
  // RSG 2.0: the manifest info main stamped at install + the live TypeScript-app probe (device.rsgApp,
  // device.tsAppRunning) — see modules/utils/device-rsg-app.ts. The live probe needs a route to 9999:
  // local devices dial it, RCE devices tunnel it; relay locations only get the installed record.
  bindRsgAppPanel(panel, device, {
    // Local dials 9999, RCE tunnels it; a relay device probes via its server only when that server
    // explicitly advertises the `tsDebugger` capability (an older server never gets a wasted 503).
    probe:
      !isRemote ||
      isRceDevice(device) ||
      (isRemote && !!device.serverUrl && (device.capabilities as { tsDebugger?: unknown } | null | undefined)?.tsDebugger === true)
  });
  // Detection resolves/changes asynchronously (the setting read after connect, the live probe, an
  // install) — re-push so the MCP snapshot's `rsg2` flag tracks it instead of going stale.
  panel.addEventListener(RSG_APP_CHANGED_EVENT, () => pushDeviceListToMcpBridge());
  // The snapshot also carries the two Auto Connect debugger flags — re-push when either toggles.
  panel.addEventListener(DEBUGGER_ENABLED_CHANGED_EVENT, () => pushDeviceListToMcpBridge());
  panel.addEventListener(TS_DEBUGGER_ENABLED_CHANGED_EVENT, () => pushDeviceListToMcpBridge());
  
  // Add remote-specific data attributes
  if (isRemote) {
    panel.dataset.isRemote = 'true';
    if (serverUrl) panel.dataset.serverUrl = serverUrl;
    if (locationId) panel.dataset.locationId = locationId;
  }
  
  panel.appendChild(clonedTemplate);

  // Localize the cloned device-panel template's static text (inner-tab labels,
  // tooltips, headers). The one-shot applyI18n(document) at startup can't reach this
  // subtree because it's cloned per device here; dynamic values below use S.* directly.
  applyI18n(panel);

  // Create the unified API adapter — RCE devices get their own (see createRceApiAdapter's
  // header for why this can't just be a third branch inside createApiAdapter).
  const api = isRceDevice(device)
    ? createRceApiAdapter(device.accountName, device)
    : createApiAdapter(isRemote, device.ip, serverUrl, device.capabilities || null);
  // Expose it to cross-cutting code (e.g. global keyboard-remote shortcuts)
  // so they can go through the local-vs-remote branch instead of calling
  // `window.roku.*` directly with `panel.dataset.ip`.
  registerPanelApi(panel, api);
  
  // Apply capability-based tab visibility for remote devices
  if (isRemote && device.capabilities) {
    applyCapabilities(panel, device.capabilities);
  }
  
  // Update header info
  const nameText = panel.querySelector('.panel-device-name-text');
  const ipEl = panel.querySelector('.device-ip');
  const iconEl = panel.querySelector('.device-panel-icon');
  
  if (isRemote && locationId) {
    const location = state.remoteLocations.get(locationId);
    setDynamicHTML(nameText, devicePanelNameHtml(device, true));
    if (ipEl) {
      const locationName = location?.name || S.app.remote;
      setDynamicText(ipEl, S.app.atLocation(device.ip, locationName));
      ipEl.setAttribute('data-location', locationName); // toasts about this device read it (utils/ui.ts showToast)
    }
  } else {
    setDynamicText(nameText, device.deviceName || device.modelName || S.app.unknownRoku);
    setDynamicText(ipEl, device.ip);
  }
  
  if (iconEl) {
    setDevicePanelIcon(iconEl, device, { isRemote, serverUrl });
  }

  try {
    // Set up inner tabs
    setupInnerTabs(panel);
    setupDevicePanelHeaderResponsive(panel);
    
    // Set up all components using the unified API adapter
    setupRemoteControls(panel, device, api);
    setupApps(panel, device, api);
    setupQueries(panel, api);
    setupDeepLinkPanel(panel, api);
    setupDevApp(panel, device, api);
    setupInspector(panel, device, api);
    // Ports window opener in the Console header. Local devices dial raw TCP, relay devices go through
    // the relay, RCE devices through the Instance API's ports bridge — the window routes by `kind`.
    const portsBtn = panel.querySelector<HTMLButtonElement>('.telnet-ports-btn');
    if (portsBtn) {
      portsBtn.addEventListener('click', () => {
        const isRce = (api as { kind?: string }).kind === 'rce';
        const accountName = (device as { accountName?: string }).accountName;
        void window.roku.openPortTerminal({
          ip: device.ip,
          kind: isRce ? 'rce' : isRemote ? 'remote' : 'local',
          serverUrl: !isRce && isRemote ? serverUrl : null,
          accountName: isRce ? accountName : undefined,
          name: device.deviceName || device.modelName,
          // An RCE device's `ip` IS its serial (normalizeRceDevice) — the same key the sidebar uses.
          serialNumber: isRce ? device.ip : typeof device.serialNumber === 'string' ? device.serialNumber.trim() : undefined,
          locationName: isRce ? accountName : isRemote && locationId ? state.remoteLocations.get(locationId)?.name : undefined,
          debuggerSupported: api.debuggerSupported !== false
        });
      });
    }
    setupTelnet(panel, device, api, { devLog });
    setupActionScripts(panel, device, api);
    const networkCtrl = setupNetworkTab(panel, device, api);
    networkTabControllers.set(tabId, networkCtrl);
    syncNetworkTabMultiDevice();
    void syncNetworkTabForConnectedDevice(tabId, device, networkCtrl, api);
    // Start the live SSE relay for this server (ref-counted — a second panel against the
    // same remote server just adds another holder, it doesn't open a second connection).
    if (networkCtrl.isRemote && networkCtrl.serverUrl && window.roku?.remoteNetworkStreamConnect) {
      void window.roku.remoteNetworkStreamConnect(networkCtrl.serverUrl, tabId);
    }
    
    // Paint dev mode / ECP warnings now, then keep them live for the rest of this panel's life via
    // the shared enrichment registry (see `deviceEnrichmentListeners` near the hardware-image
    // cache) — a later location refresh or RCE push that changes `developerEnabled`/`ecpSettingMode`
    // (e.g. Developer Mode toggled while this tab is already open) would otherwise never revisit an
    // already-open panel. For RCE, `developerEnabled`/`ecpSettingMode` aren't part of the Core API's
    // device shape — `RceGetDevice` (main process) best-effort enriches them from a live
    // `query/device-info` ECP call before `connectRceDevice` gets here. Only trust them when that
    // enrichment actually ran: an absent `ecpSettingMode` means "didn't check", not "Disabled" —
    // showing the warning anyway would just trade one false banner for another. See
    // connection-gating fix in `checkConnectedDevices`/`activateTab` for the matching "Device
    // Offline" banner issue — same root cause.
    const applyEnrichmentWarnings = (d) => {
      if (isRceDevice(d) && d.ecpSettingMode == null) return;
      updateDevModeWarnings(panel, d.developerEnabled === true);
      updateEcpWarnings(panel, d);
    };
    applyEnrichmentWarnings(device);
    const enrichmentKey = locationId ? `${locationId}:${device.ip}` : device.ip;
    const unsubscribeEnrichment = onDeviceEnrichmentChanged(enrichmentKey, (d) => {
      if (!panel.isConnected) {
        unsubscribeEnrichment();
        return;
      }
      applyEnrichmentWarnings(d);
    });
    panel._enrichmentCleanup = unsubscribeEnrichment;

    devLog('Device panel setup complete');
  } catch (error) {
    rendererError('Error setting up device panel:', error);
  }
  
  return panel;
}

// ============================================
// Inner Tab Management
// ============================================

// Network Inspector recording is continuous while it's enabled from Settings: once enabled, the
// engine captures every request regardless of which tab is foreground or whether the window is
// visible. Recording only stops for a specific device when the user presses Pause on that device
// (see pausedRecordingDeviceIps in the engine). The engine defaults to active, so the renderer no
// longer drives a tab/visibility-based suspend — leaving the Network view never pauses capture.

function setupInnerTabs(panel) {
  const innerTabs = panel.querySelectorAll('.inner-tab');
  const innerContents = panel.querySelectorAll('.inner-tab-content');
  const panesRoot = panel.querySelector('.device-inner-panes');
  if (panesRoot) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        panesRoot.classList.add('device-inner-panes--ready');
      });
    });
  }
  
  devLog('Setting up inner tabs:', innerTabs.length, 'tabs found');
  
  const innerTabsStrip = panel.querySelector('.inner-tabs');

  // Sliding highlight that travels between tabs when the section changes. Driven
  // reactively (not from the click handler) so EVERY path that flips the active
  // tab — click, capability auto-switch, programmatic — moves it, and the
  // responsive compact/icon width changes keep it aligned to the active tab.
  if (innerTabsStrip instanceof HTMLElement && innerTabsStrip.dataset.indicatorReady !== '1') {
    innerTabsStrip.dataset.indicatorReady = '1';
    const strip = innerTabsStrip;
    let indicator = strip.querySelector('.inner-tab-indicator') as HTMLElement | null;
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.className = 'inner-tab-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      strip.prepend(indicator);
    }
    const ind = indicator;

    // Move/resize the pill to sit exactly over the active tab. animate=false snaps
    // (first placement + live tracking during responsive resize); true lets the
    // CSS transition animate the trip across the strip.
    const placeIndicator = (animate: boolean) => {
      const active = strip.querySelector('.inner-tab.active') as HTMLElement | null;
      if (!active || active.offsetWidth === 0) return;
      if (!animate) strip.classList.add('inner-tabs--indicator-instant');
      ind.style.width = `${active.offsetWidth}px`;
      ind.style.height = `${active.offsetHeight}px`;
      ind.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
      ind.style.opacity = '1';
      if (!animate) {
        void ind.offsetWidth; // flush the snap before re-enabling transitions
        strip.classList.remove('inner-tabs--indicator-instant');
      }
    };

    // Animate the travel whenever the active tab actually changes.
    let lastActive: Element | null = strip.querySelector('.inner-tab.active');
    const mo = new MutationObserver(() => {
      const active = strip.querySelector('.inner-tab.active');
      if (active && active !== lastActive) {
        lastActive = active;
        placeIndicator(true);
      }
    });
    mo.observe(strip, { subtree: true, attributes: true, attributeFilter: ['class'] });

    // Track width changes (compact/icon mode transitions, window resize, fonts)
    // without animating, so the pill stays glued to the active tab.
    const ro = new ResizeObserver(() => placeIndicator(false));
    ro.observe(strip);

    // First placement under the already-active tab, after layout, without animating in.
    requestAnimationFrame(() => placeIndicator(false));
  }

  innerTabs.forEach(tab => {
    // Show the label tooltip on hover only when collapsed to icons.
    tab.addEventListener('mouseenter', () => {
      if (innerTabsStrip?.classList.contains('is-icons')) scheduleSectionTabTooltip(tab);
    });
    tab.addEventListener('mouseleave', () => hideTabHoverTooltip());
    tab.addEventListener('mousedown', () => hideTabHoverTooltip());

    tab.addEventListener('click', () => {
      const target = tab.dataset.innerTab;
      devLog('Tab clicked:', target);
      
      innerTabs.forEach(t => t.classList.remove('active'));
      innerContents.forEach(c => c.classList.remove('active'));
      
      tab.classList.add('active');
      const targetContent = panel.querySelector(`[data-inner-content="${target}"]`);
      if (targetContent) {
        targetContent.classList.add('active');
      } else {
        rendererError('Tab content not found for:', target);
      }
      
      // Dispatch custom event for tab switch
      panel.dispatchEvent(new CustomEvent('innertabswitch', { detail: { tab: target } }));

      // Opening the Console section acknowledges any unseen debug stop for this device.
      if (target === 'telnet') clearDebugStopForPanel(panel as HTMLElement);

      // Show / hide the floating remote based on the new inner tab.
      refreshFloatingRemote();
    });
  });
}

// ============================================
// Remote Control
// ============================================

/**
 * "Toggle FPS" button in the Remote card header — sends bare `fps_display` (no `0`/`1` argument)
 * over the same port-8080 system telnet connection the Query tab's Plugins/Memory buttons use.
 * The device flips its own current state, so there's nothing for us to track or remember here —
 * no readback command exists anyway, so a stateful checkbox would only ever show a guess.
 */
function setupFpsDisplayToggle(panel: HTMLElement, telnetApi: TelnetSystemRunApi): void {
  const btn = panel.querySelector<HTMLButtonElement>('[data-fps-display-toggle]');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.classList.add('remote-fps-toggle-btn--busy');
    try {
      // `fps_display` is a short-reply command: the runner's own thresholds finish on the prompt.
      const session = await runTelnetSystemCommandSession(telnetApi, 'fps_display');
      if (!session.ok) {
        showToast(S.app.actionFailed(S.app.toggleFps), 'error');
      }
    } catch (err: unknown) {
      showToast(errMessage(err) || S.app.actionFailed(S.app.toggleFps), 'error');
    } finally {
      btn.disabled = false;
      btn.classList.remove('remote-fps-toggle-btn--busy');
    }
  });
}

function setupRemoteControls(panel, device, api) {
  devLog('Setting up remote controls for:', api.ip, api.isRemote ? '(via relay)' : '(direct)');

  const serial = device.serialNumber != null ? String(device.serialNumber).trim() : '';
  const ip = device.ip != null ? String(device.ip).trim() : '';
  const metricsDeviceKey = serial || `ip:${ip || 'unknown'}`;
  setupRemoteTabMetrics(panel, api, {
    developerEnabled: device.developerEnabled === true,
    deviceKey: metricsDeviceKey,
    ip,
    serial: serial || undefined,
    softwareVersion: typeof device.softwareVersion === 'string' ? device.softwareVersion : null,
    isRemote: api.isRemote === true,
    // Same capability the Console TS tab gates on (telnet-console-panel.ts): local + RCE have a 9999
    // route; a relay device only when its server advertises it. Lights up the JS Heap/CPU/Allocations cards.
    tsSupported: api.tsDebuggerSupported ?? !api.isRemote,
    serverUrl: api.serverUrl,
    deviceName: typeof device.name === 'string' ? device.name : ''
  });
  setupFpsDisplayToggle(panel, api as unknown as TelnetSystemRunApi);

  // Auto-screenshot elements and state
  const autoScreenshotCheckbox = panel.querySelector('.auto-screenshot-checkbox');
  const screenshotImage = panel.querySelector('.screenshot-image');
  const screenshotPlaceholder = panel.querySelector('.screenshot-placeholder');
  let screenshotDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  // SCREENSHOT_DEBOUNCE_DELAY is imported from modules/utils/constants.js
  
  // Auto-screenshot function for Remote Section
  async function takeAutoScreenshot() {
    if (!autoScreenshotCheckbox || !autoScreenshotCheckbox.checked) return;
    
    const passwordInput = panel.querySelector('.dev-password');
    const password = passwordInput?.value?.trim();
    if (!password) return;
    
    try {
      const result = await api.screenshot(password);
      if (result.success && result.url) {
        if (screenshotImage) {
          screenshotImage.src = result.url;
          screenshotImage.style.display = 'block';
        }
        if (screenshotPlaceholder) {
          screenshotPlaceholder.style.display = 'none';
        }
      }
    } catch (error) {
      rendererError('Auto screenshot error:', error);
    }
  }
  
  function scheduleAutoScreenshot(delayMs = SCREENSHOT_DEBOUNCE_DELAY) {
    if (!autoScreenshotCheckbox || !autoScreenshotCheckbox.checked) return;
    
    if (screenshotDebounceTimer) {
      clearTimeout(screenshotDebounceTimer);
    }
    screenshotDebounceTimer = setTimeout(takeAutoScreenshot, delayMs);
  }

  registerKeyboardRemoteAutoScreenshotRemote(panel, scheduleAutoScreenshot);

  wireRemoteTabKeyButtons(panel, api, scheduleAutoScreenshot, () => {
    panel.dispatchEvent(new CustomEvent('homePressed', { bubbles: true }));
  });
  wireRemoteTabSendText(panel, api, scheduleAutoScreenshot);
  setupRemoteTabInputs(panel, device, api, scheduleAutoScreenshot);
}

/**
 * Populate the Remote card's TV-inputs panel for TV devices. Roku TVs expose their inputs
 * via /query/apps as `<app id="tvinput.hdmi1">HDMI 1</app>`; we launch them with
 * `api.launch(id)` (the same mechanism the Apps tab uses). The panel stays hidden for
 * non-TV devices and for TVs that report no inputs, so nothing else in the Remote card
 * changes. Works in both the solo and Device Performance layouts — the panel is
 * placed by CSS, not JS.
 */
function setupRemoteTabInputs(
  panel: HTMLElement,
  device: { isTv?: boolean },
  api: {
    query: (path: string) => Promise<{ success?: boolean; data?: string }>;
    launch: (id: string) => Promise<unknown>;
    kind?: string;
    keypress?: (key: string) => Promise<{ success?: boolean; error?: string }>;
    devSettingsCombo?: () => Promise<{ success?: boolean; error?: string }>;
  },
  scheduleAutoScreenshot: (delayMs?: number) => void
): void {
  const inputsPanel = panel.querySelector<HTMLElement>('.remote-inputs-panel');
  const maybeGrid = panel.querySelector<HTMLElement>('.remote-inputs-grid');
  const body = panel.querySelector<HTMLElement>('.remote-card-remote-body');
  if (!inputsPanel || !maybeGrid) return;
  // Re-bind to a non-nullable alias — the narrowing above doesn't flow into the nested
  // `loadTvInputs` function declaration below (only linear control flow in the same scope).
  const grid: HTMLElement = maybeGrid;
  const isRce = isRceDevice(api);

  // Reveal/hide the panel and toggle the cluster-shrink class in one place.
  const setInputsVisible = (visible: boolean): void => {
    inputsPanel.hidden = !visible;
    body?.classList.toggle('has-tv-inputs', visible);
  };

  // RCE-only quick actions ("Wake Device" / "Dev Mode", mirroring Roku's own RCE dashboard),
  // appended into the same row as TV inputs. For an RCE STB (no inputs at all, see the bottom of
  // this function) this row holds ONLY these two buttons.
  function addRceActionButtons(): void {
    if (!isRce) return;
    // Same look as the Dev App card's pair (.devapp-rce-actions-row): accent outline with the zap / wrench glyph.
    const actionButton = (iconId: string, label: string): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'remote-input-btn remote-input-btn--action';
      const icon = document.createElement('span');
      icon.className = 'icon icon-xs';
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      use.setAttribute('href', `#icon-${iconId}`);
      svg.appendChild(use);
      icon.appendChild(svg);
      btn.append(icon, label);
      return btn;
    };
    const wakeBtn = actionButton('zap', S.app.rceWakeDevice);
    wakeBtn.addEventListener('click', async () => {
      wakeBtn.classList.add('pressed');
      try {
        // Not a power key at all — Roku's own RCE web dashboard's "Wake device" fires two
        // ordinary ECP keypresses, `Guide` then `Home` (read directly from its own minified
        // bundle's click handler, 2026-09-14). Any real key wakes an idle emulated device; this
        // pair also reliably lands on the Home screen afterward.
        await api.keypress?.('Guide');
        await api.keypress?.('Home');
        scheduleAutoScreenshot();
      } catch (error) {
        rendererError('RCE wake device error:', error);
      }
      setTimeout(() => wakeBtn.classList.remove('pressed'), 150);
    });
    grid.appendChild(wakeBtn);

    const devModeBtn = actionButton('wrench', S.app.rceDevMode);
    devModeBtn.addEventListener('click', async () => {
      devModeBtn.classList.add('pressed');
      try {
        const result = await api.devSettingsCombo?.();
        if (result && result.success === false) rendererError('Dev mode combo failed:', result.error);
      } catch (error) {
        rendererError('Dev mode combo error:', error);
      }
      setTimeout(() => devModeBtn.classList.remove('pressed'), 150);
    });
    grid.appendChild(devModeBtn);
  }

  // Single render path for every outcome (real inputs found, none found, or the query failed) —
  // an RCE device always ends up visible (its two quick actions alone are reason enough), a
  // physical/LAN-relay device only when it actually reported inputs.
  function renderInputsGrid(inputs: Array<{ id: string; label: string }>): void {
    grid.innerHTML = ''; // clears any prior buttons + their listeners
    for (const inp of inputs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'remote-input-btn';
      btn.dataset.launch = inp.id;
      const displayName = inp.label || inp.id.replace(/^tvinput\./, '');
      btn.textContent = displayName;
      btn.title = S.app.switchToInput(displayName);
      btn.addEventListener('click', async () => {
        btn.classList.add('pressed');
        try {
          await api.launch(inp.id);
          scheduleAutoScreenshot();
        } catch (error) {
          rendererError('TV input launch error:', error);
        }
        setTimeout(() => btn.classList.remove('pressed'), 150);
      });
      grid.appendChild(btn);
    }
    addRceActionButtons();
    setInputsVisible(isRce || inputs.length > 0);
  }

  // Stable order regardless of how the device lists them: sort by input id (e.g. tvinput.cvbs,
  // tvinput.dtv, tvinput.hdmi1…hdmi4 → AV, Live TV, Roku, HDMI 2, …). Layout is CSS-driven
  // (centered flex-wrap): up to ~6 fit on one row, wrapping when there are more or narrower.
  const renderFromResult = (result: AppsAndInputsResult | AppsAndInputsFailure): void => {
    if (!result.success) {
      renderInputsGrid([]);
      return;
    }
    renderInputsGrid([...result.inputs].sort((a, b) => a.id.localeCompare(b.id)));
  };

  // Once per panel: `device-info-refreshed` fires on every successful connection check and this
  // row needs the list once. Every result — the initial one and later reloads (Apps tab Refresh)
  // — lands through the subscription, so a fetch renders this row exactly once (awaiting the
  // promise AND subscribing rendered it twice).
  let tvInputsLoaded = false;
  function loadTvInputs(): void {
    if (tvInputsLoaded) return;
    tvInputsLoaded = true;
    onAppsAndInputsResolved(api, renderFromResult);
    // Joins the Apps tab's fetch (or triggers it, whichever runs first) instead of firing a
    // second independent `/query/apps` call — see `loadAppsAndInputs`'s doc comment.
    void loadAppsAndInputs(api);
  }

  // Non-TV, non-RCE devices: leave the panel hidden — the Remote card is unchanged. A device
  // opened via Sideload Relay auto-connect starts from a minimal fallback object with no `isTv`
  // at all (evaluates false here even on an actual Roku TV); if a later health check confirms it
  // really is a TV, the listener below loads the input-switcher then instead of never.
  //
  // An RCE STB has no TV inputs to query at all (unlike a physical STB, there's no ambiguity to
  // resolve later via device-info-refresh), so it skips straight to just its two quick actions.
  if (device.isTv === true) {
    loadTvInputs();
  } else if (isRce) {
    renderInputsGrid([]);
  } else {
    setInputsVisible(false);
  }

  panel.addEventListener('device-info-refreshed', (e: Event) => {
    const ce = e as CustomEvent<{ device?: { isTv?: boolean } }>;
    if (ce.detail?.device?.isTv === true) loadTvInputs();
  });
}

// ============================================
// Apps
// ============================================

function setupApps(panel, device, api) {
  devLog('Setting up apps for:', api.ip, api.isRemote ? '(via relay)' : '(direct)');

  const appsGrid = panel.querySelector('.installed-apps-grid');
  const appsLoading = panel.querySelector('.apps-loading');
  const appsEmpty = panel.querySelector('.apps-empty');
  const refreshBtn = panel.querySelector('.refresh-apps-btn');
  const inputsSection = panel.querySelector('.installed-inputs-section');
  const inputsGrid = panel.querySelector('.installed-inputs-grid');
  const appsTitle = panel.querySelector('.installed-apps-title');
  const rawListTitle = panel.querySelector('.raw-list-title');
  const setAppsTitle = (hasInputs: boolean) => {
    if (appsTitle) appsTitle.textContent = hasInputs ? S.app.installedAppsAndTvInputs : S.app.installedApps;
    if (rawListTitle) rawListTitle.textContent = hasInputs ? S.app.appsAndInputsList : S.app.rawListOfApps;
  };

  if (!appsGrid || !appsLoading || !appsEmpty || !refreshBtn) {
    rendererError('Apps elements not found:', { appsGrid, appsLoading, appsEmpty, refreshBtn });
    return;
  }

  // Run async tasks with a bounded number running at once. The Roku device's HTTP
  // server drops connections when hit with too many concurrent requests, so firing
  // all ~28 icon fetches at once causes some to fail; a small pool keeps them reliable.
  async function runWithConcurrency(tasks, limit) {
    let next = 0;
    const worker = async () => {
      while (next < tasks.length) {
        const task = tasks[next++];
        await task();
      }
    };
    const workerCount = Math.min(limit, tasks.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  }

  // Build an app/input card button. Returns the button plus a loadIcon() task so
  // icon fetching can be deferred and run through the concurrency pool above.
  function createAppButton(appId, appName) {
    const btn = document.createElement('button');
    btn.className = 'app-btn-dynamic';
    btn.dataset.app = appId;
    btn.title = S.app.appTileTitle(appName, appId);
    // Drag onto the Deep Link card's App ID field instead of typing it (see
    // makeAppIdDropTarget in deeplink-panel.ts). Coexists with the click-to-launch handler
    // below — dragstart only fires on an actual drag gesture, not a plain click.
    // The `.app-icon` <img> below needs `draggable="false"`: <img> is draggable by default in
    // browsers, and starting a drag directly over it lets the browser's own native image-drag
    // take over instead of this button's — using a distorted default ghost of the raw <img> at
    // its unconstrained aspect ratio (squished to the CSS box) rather than the button itself.
    makeAppIdDragSource(btn, appId);

    setSafeHTML(btn, `
      <div class="app-icon-wrapper">
        <img class="app-icon" alt="${escapeHtml(appName)}" draggable="false" style="display: none;">
        <div class="app-icon-placeholder motion-keep">${icon('tv', 'icon-lg', 'icon-muted icon-loading')}</div>
      </div>
      <div class="app-name-wrapper">
        <span class="app-name">${escapeHtml(appName)}</span>
        <span class="app-id">${appId}</span>
      </div>
    `);

    const iconImg = btn.querySelector('.app-icon');
    const placeholder = btn.querySelector('.app-icon-placeholder');

    // Stop the loading animation and show the static fallback icon
    const showFallbackIcon = () => {
      if (!(placeholder instanceof HTMLElement)) return;
      placeholder.style.animation = 'none';
      placeholder.style.background = 'var(--bg-elevated)';
      const loadingIcon = placeholder.querySelector('.icon-loading');
      if (loadingIcon) loadingIcon.classList.remove('icon-loading');
    };

    // Fetch and apply the icon, retrying transient failures (the device drops
    // sockets under load, so a fresh attempt usually succeeds).
    const loadIcon = async () => {
      const maxAttempts = 3;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const result = await api.getIcon(appId);
          if (result && result.success && result.dataUrl) {
            if (iconImg instanceof HTMLImageElement && placeholder instanceof HTMLElement) {
              iconImg.src = result.dataUrl;
              iconImg.style.display = 'block';
              placeholder.style.display = 'none';
            }
            return;
          }
        } catch {
          // fall through to retry
        }
        if (attempt < maxAttempts) {
          await new Promise(resolve => setTimeout(resolve, attempt * 300));
        }
      }
      showFallbackIcon();
    };

    // Add click handler to launch app
    btn.addEventListener('click', async () => {
      btn.style.opacity = '0.5';
      await api.launch(appId);
      setTimeout(() => {
        btn.style.opacity = '1';
      }, 200);
    });

    return { btn, loadIcon };
  }

  // Function to load and display installed apps. Shares its `/query/apps` fetch with the Remote
  // tab's TV-input row via `loadAppsAndInputs` instead of firing its own independent call — see
  // that function's doc comment for why (both used to race the same RCE cold-start 503 window).
  async function loadInstalledApps() {
    appsLoading.style.display = 'block';
    appsGrid.innerHTML = '';
    if (inputsGrid) inputsGrid.innerHTML = '';
    if (inputsSection) inputsSection.style.display = 'none';
    setAppsTitle(false);
    appsEmpty.style.display = 'none';

    const result = await loadAppsAndInputs(api);
    appsLoading.style.display = 'none';

    if (!result.success) {
      appsEmpty.style.display = 'block';
      setSafeHTML(appsEmpty, '<p>' + S.app.failedToLoadApps + ' ' + escapeHtml(result.error) + '</p>');
      return;
    }

    const { apps, inputs } = result;
    if (apps.length === 0 && inputs.length === 0) {
      appsEmpty.style.display = 'block';
      return;
    }

    // Sort apps alphabetically by name
    apps.sort((a, b) => a.name.localeCompare(b.name));

    const iconTasks: Array<() => Promise<void>> = [];
    for (const { id, name } of apps) {
      const { btn, loadIcon } = createAppButton(id, name);
      iconTasks.push(loadIcon);
      appsGrid.appendChild(btn);
    }
    for (const { id, label } of inputs) {
      const { btn, loadIcon } = createAppButton(id, label);
      // Input icons are square-ish glyphs, not 16:9 poster art, so mark them for
      // contain-fit rendering (see .input-tile CSS) to avoid cropping.
      btn.classList.add('input-tile');
      iconTasks.push(loadIcon);
      if (inputsGrid) inputsGrid.appendChild(btn);
    }

    // Only reveal the Inputs section when inputs are actually available, and
    // reflect that in the card title.
    if (inputsSection) inputsSection.style.display = inputs.length > 0 ? 'flex' : 'none';
    setAppsTitle(inputs.length > 0);

    // Fetch icons through a bounded pool so the device isn't overwhelmed.
    // Not awaited: cards are already visible and icons fill in progressively.
    runWithConcurrency(iconTasks, 6);
  }

  // Load apps on panel creation
  loadInstalledApps();

  // Refresh button — re-fetches (or joins a fetch already in flight) so a stale/failed result can be retried.
  refreshBtn.addEventListener('click', () => loadInstalledApps());

  // List installed apps (raw)
  const listAppsBtn = panel.querySelector('.list-apps-btn');
  const appsOutput = panel.querySelector('.installed-apps-output');
  const copyAppsBtn = panel.querySelector('.copy-apps-btn');
  
  // Function to load and display raw apps list. Shares its `/query/apps` fetch with the grid
  // above via `loadAppsAndInputs` instead of re-querying — see that function's doc comment.
  async function loadRawAppsList() {
    const result = await loadAppsAndInputs(api);

    appsOutput.classList.remove('hidden');
    appsOutput.classList.add('visible');
    appsOutput.style.display = 'block';
    copyAppsBtn.style.display = '';

    if (!result.success) {
      appsOutput.textContent = `${S.app.errorPrefix} ${result.error}`;
      return;
    }

    const formatRow = (app: { id: string; version: string }, label: string) => {
      const versionStr = app.version ? ` (v${app.version})` : '';
      return `ID: ${app.id.padEnd(16)} │ ${label}${versionStr}\n`;
    };

    // Sort by name alphabetically within each group (apps, then TV inputs).
    const apps = [...result.apps].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
    const inputs = [...result.inputs].sort((a, b) => a.label.toLowerCase().localeCompare(b.label.toLowerCase()));

    let formatted = S.app.installedAppsHeader + '\n' + '═'.repeat(50) + '\n\n';
    for (const app of apps) {
      formatted += formatRow(app, app.name);
    }

    if (inputs.length > 0) {
      formatted += '\n' + S.app.inputsHeader + '\n' + '═'.repeat(50) + '\n\n';
      for (const input of inputs) {
        formatted += formatRow(input, input.label);
      }
    }

    appsOutput.textContent = formatted;
  }
  
  // Button click handler
  listAppsBtn.addEventListener('click', loadRawAppsList);
  
  // Auto-populate when Apps tab is opened
  panel.addEventListener('innertabswitch', (e) => {
    if (e.detail.tab === 'apps') {
      loadRawAppsList();
    }
  });
  
  // Check if Apps tab is already active on panel creation and auto-populate
  const appsTabContent = panel.querySelector('[data-inner-content="apps"]');
  if (appsTabContent && appsTabContent.classList.contains('active')) {
    loadRawAppsList();
  }
  
  // Copy apps list button handler
  copyAppsBtn.addEventListener('click', async () => {
    const text = appsOutput.textContent;
    if (text) {
      await window.roku.copyToClipboard(text);
      copyAppsBtn.title = S.app.copied;
      setSafeHTML(copyAppsBtn, icon('check', 'icon-xs'));
      copyAppsBtn.classList.add('copied');

      setTimeout(() => {
        copyAppsBtn.title = S.app.copyList;
        setSafeHTML(copyAppsBtn, icon('copy', 'icon-xs'));
        copyAppsBtn.classList.remove('copied');
      }, 2000);
    }
  });
}

// ============================================
// Queries
// ============================================

function setupQueries(panel, api) {
  setupQueriesComponent(panel, api);
}

// ============================================
// App Connector
// ============================================

function setupInspector(panel, device, api) {
  setupInspectorComponent(panel, device, api);
}

function setupActionScripts(panel, device, api) {
  setupActionScriptsComponent(panel, device, api);
}

// Old setupInspector implementation removed - now using modular component
// The old 600+ line function has been split into:
// - components/inspector/integration-guide.js
// - components/inspector/rale-connection.js
// - components/inspector/function-selector.js
// - components/inspector/parameter-inputs.js
// - components/inspector/function-execution.js
// - components/inspector/response-display.js
// - components/inspector/index.js

// ============================================
// Deep Link — see modules/deeplink/deeplink-panel.ts
// ============================================

// ============================================
// Sideload / Dev App Setup (Two-Column Layout)
// ============================================

function setupDevApp(panel, device, api) {
  setupDevAppComponent(panel, device, api);
}

// ============================================
// Periodic device active check (CONNECTION_CHECK_INTERVAL)
// ============================================

let connectionCheckInterval: ReturnType<typeof setInterval> | null = null;

/**
 * Per-device failure-streak state for the periodic check, keyed the same way as
 * `state.connectedDevices` — kept separate rather than folded into that map so this stays purely a
 * within-this-mechanism concern. A device that keeps failing (lost network, out of range, powered
 * off) would otherwise get retried every `CONNECTION_CHECK_INTERVAL` forever; widening its own
 * cadence after repeated misses avoids hammering an unreachable IP for as long as the app stays
 * open, while a single success snaps it straight back to the normal cadence.
 */
const connectionCheckBackoff = new Map<string, { failureStreak: number; nextCheckAt: number }>();
const CONNECTION_CHECK_BACKOFF_MAX_MS = 5 * 60_000;

function recordConnectionCheckResult(deviceKey: string, ok: boolean): void {
  if (ok) {
    connectionCheckBackoff.delete(deviceKey);
    return;
  }
  const failureStreak = (connectionCheckBackoff.get(deviceKey)?.failureStreak ?? 0) + 1;
  // First miss stays at the normal cadence (could be a one-off blip); only doubles once it's
  // clearly not coming back on its own.
  const widenedMs = Math.min(
    CONNECTION_CHECK_INTERVAL * 2 ** Math.max(0, failureStreak - 1),
    CONNECTION_CHECK_BACKOFF_MAX_MS
  );
  connectionCheckBackoff.set(deviceKey, { failureStreak, nextCheckAt: Date.now() + widenedMs });
}

async function checkConnectedDevices() {
  // Prune backoff entries for devices that disconnected since the last tick so this map can't
  // grow unbounded over a long session of connect/disconnect cycles across different devices.
  for (const key of connectionCheckBackoff.keys()) {
    if (!state.connectedDevices.has(key)) connectionCheckBackoff.delete(key);
  }

  const now = Date.now();
  for (const [deviceKey, connection] of state.connectedDevices) {
    const backoff = connectionCheckBackoff.get(deviceKey);
    if (backoff && now < backoff.nextCheckAt) continue; // still backed off — skip this tick

    if (isRceDevice(connection)) {
      // RCE has no ip-reachable ECP port for this generic probe (`window.roku.testConnection`
      // against a synthetic non-network "ip" always fails), so it gets its own per-device
      // Management-API check instead — see `checkConnectedRceDevice`. This used to be skipped
      // entirely on the assumption that the push-based device-state stream
      // (`setupRceDeviceStateListener`) alone was enough, but that stream has no reconnect-on-close
      // and its own doc comment flags the underlying `/ws` auth path as unverified — silently
      // leaving an RCE instance's shutdown (e.g. max_runtime expiry) undetected for the rest of the
      // session. This reuses the same `CONNECTION_CHECK_INTERVAL`/backoff cadence as local/remote,
      // consistent with that setting's own description ("how often connected devices are polled").
      await checkConnectedRceDevice(deviceKey, connection);
      continue;
    }

    // deviceKey is either "ip" for local or "locationId:ip" for remote
    const parts = deviceKey.split(':');
    const ip = parts.length > 1 ? parts[1] : parts[0];
    const locationId = parts.length > 1 ? parts[0] : null;

    await checkDeviceConnection(
      ip,
      connection.isRemote ? connection.serverUrl : null,
      connection.isRemote ? locationId : null
    );
  }
}

/**
 * RCE per-device fallback check — same cadence/backoff as `checkDeviceConnection` but probing via
 * the Management API's individual-device endpoint (`rceGetDevice`, already used at connect time)
 * instead of an ECP ping, since an RCE device has no reachable `ip:8060`. Shares its merge-into-
 * both-places logic with the push-based listener via `applyRceDeviceUpdate`.
 */
async function checkConnectedRceDevice(
  deviceKey: string,
  connection: { locationId?: string; device?: { id?: number } }
): Promise<void> {
  const locationId = connection.locationId;
  const location = locationId ? state.remoteLocations.get(locationId) : null;
  const deviceId = connection.device?.id;
  if (!locationId || !location || !isRceDevice(location) || deviceId == null) return;

  try {
    const result = await window.roku.rceGetDevice(location.accountName, deviceId);
    if (!result.success || !result.device) {
      updateDeviceOfflineState(deviceKey, true, true);
      recordConnectionCheckResult(deviceKey, false);
      return;
    }
    applyRceDeviceUpdate(locationId, deviceId, result.device);
    recordConnectionCheckResult(deviceKey, result.device.status === 'running');
  } catch (error) {
    rendererError('RCE connection check failed for', deviceKey, ':', error);
    updateDeviceOfflineState(deviceKey, true, true);
    recordConnectionCheckResult(deviceKey, false);
  }
}

/**
 * A live op against `ip` just failed at the connection level (main process detected it — see
 * `IPC.DeviceConnectionSuspect`). This is only a hint to re-check *now* instead of waiting for
 * the next scheduled tick — it re-runs the exact same `checkDeviceConnection` probe the 30s
 * timer uses, and only that probe's own result can actually flip the offline state. An isolated
 * service failure (e.g. a crashed channel dropping Telnet) must not mark the device offline on
 * its own; the immediate ECP re-check is what confirms whether it actually is.
 *
 * Only covers directly-connected (non-relay) devices — the signal currently only originates
 * from local ECP/Telnet handlers, which don't know about relay-routed connections.
 */
function wireDeviceConnectionSuspectListener(): void {
  const recheckLocal = (ip: string, onlyIfOffline: boolean): void => {
    for (const [deviceKey, connection] of state.connectedDevices) {
      if (connection.isRemote) continue;
      const deviceIp = deviceKey.includes(':') ? deviceKey.split(':')[1] : deviceKey;
      if (deviceIp !== ip) continue;
      if (onlyIfOffline && connection.isReachable !== false) continue;
      void checkDeviceConnection(ip, null, null);
    }
  };
  window.roku.onDeviceConnectionSuspect(({ ip }: { ip: string }) => recheckLocal(ip, false));
  // The success-side twin: a live request just got an answer from a device this panel still
  // shows as offline (power-cycled with its tab open while the scheduled probe sits in its
  // widened backoff, up to CONNECTION_CHECK_BACKOFF_MAX_MS). Re-probe now so the banner clears
  // on the first thing that works instead of minutes later. Ignored while already online.
  window.roku.onDeviceConnectionAlive(({ ip }: { ip: string }) => recheckLocal(ip, true));
}

/**
 * The "Dev City" welcome-screen background (`.dev-city-bg`) animates purely for decoration —
 * twinkling stars, flickering windows, driving cars — via plain CSS `infinite` animations with no
 * JS timer. Chromium already pauses those when the page is truly hidden/occluded, but NOT when the
 * window is simply open-but-unfocused (e.g. left in the background while the user works in another
 * app) — exactly the state an idle "no devices connected" welcome screen would sit in for hours.
 * Toggling `.is-paused` (which sets `animation-play-state: paused` — see index.html) closes that
 * gap for zero functional cost, since the scene is purely decorative.
 */
function wireDevCityAnimationPause(): void {
  const updateState = (): void => {
    document.body.classList.toggle('dev-city-paused', document.hidden || !document.hasFocus());
  };
  document.addEventListener('visibilitychange', updateState);
  window.addEventListener('blur', updateState);
  window.addEventListener('focus', updateState);
  updateState();
}

function startConnectionMonitoring() {
  // Interval from CONNECTION_CHECK_INTERVAL (Settings: Device Active Check)
  if (connectionCheckInterval) {
    clearInterval(connectionCheckInterval);
  }
  connectionCheckInterval = setInterval(checkConnectedDevices, CONNECTION_CHECK_INTERVAL);
}

function stopConnectionMonitoring() {
  if (connectionCheckInterval) {
    clearInterval(connectionCheckInterval);
    connectionCheckInterval = null;
  }
}

// ============================================
// Keyboard Shortcuts
// ============================================

/** True when any blocking overlay is open so global remote keys must not fire. */
function shouldSuppressGlobalRemoteShortcuts(): boolean {
  // Any open Escape layer (menu, dropdown, modal registered via attachEscToClose) owns the
  // keyboard; the selector checks below cover layers not yet migrated onto that stack.
  if (hasOpenEscapeLayer()) return true;
  if (document.querySelector('.modal-overlay.active')) return true;
  if (document.querySelector('.add-location-modal.active')) return true;
  // Server info lightbox uses flex without `.active`; treat connected overlay as open.
  if (document.querySelector('.server-info-overlay')) return true;
  // File-drop overlay uses `hidden` (no `.active`); a live drag shouldn't also send Home.
  if (document.querySelector('#mainWindowFileDropOverlay:not([hidden])')) return true;
  return false;
}

/** Keyboard Remote applies on the Remote inner tab (with or without Device Performance showing) or Dev App inner tab. */
function isKeyboardRemoteNavigationContextActive(panel: HTMLElement): boolean {
  const devapp = panel.querySelector('.inner-tab-content[data-inner-content="devapp"]');
  if (devapp instanceof HTMLElement && devapp.classList.contains('active')) {
    return true;
  }
  const remote = panel.querySelector('.inner-tab-content[data-inner-content="remote"]');
  return remote instanceof HTMLElement && remote.classList.contains('active');
}

/**
 * Whether global remote-key shortcuts should fire for this panel. Extends
 * `isKeyboardRemoteNavigationContextActive` with the floating-remote case so
 * arrow keys / Enter / etc. still drive the device from Console / Inspector /
 * Action Scripts / Query / Apps while the floating remote is visible.
 *
 * Kept separate from the Tab→Send-Text gate (which intentionally only fires
 * on Remote / Dev App, because those are the only tabs whose Send-Text input
 * is actually focusable in the DOM).
 */
function isKeyboardRemoteShortcutContextActive(panel: HTMLElement): boolean {
  if (isKeyboardRemoteNavigationContextActive(panel)) return true;
  return isFloatingRemoteVisible();
}

/** Remote Section Send Text field, scoped to the active inner pane. */
function queryRemoteSendTextInput(panel: HTMLElement): HTMLInputElement | null {
  const el = panel.querySelector(
    '.inner-tab-content[data-inner-content="remote"] .text-input'
  );
  return el instanceof HTMLInputElement ? el : null;
}

/** Dev App Quick Remote send field. */
function queryDevAppSendTextInput(panel: HTMLElement): HTMLInputElement | null {
  const el = panel.querySelector('.devapp-text-input');
  return el instanceof HTMLInputElement ? el : null;
}

/**
 * Focus Send Text for the active Remote or Dev App inner tab. Does not depend on
 * "Roku Remote - Use Keyboard " so Tab remains a focus shortcut.
 */
function focusSendTextInDevicePanel(panel: HTMLElement): boolean {
  if (!isKeyboardRemoteNavigationContextActive(panel)) return false;
  const devapp = panel.querySelector('.inner-tab-content[data-inner-content="devapp"]');
  if (devapp instanceof HTMLElement && devapp.classList.contains('active')) {
    const input = queryDevAppSendTextInput(panel);
    if (!input) return false;
    input.focus();
    return true;
  }
  const input = queryRemoteSendTextInput(panel);
  if (!input) return false;
  input.focus();
  return true;
}

document.addEventListener('keydown', async (e) => {
  // Handle Ctrl+F / Cmd+F for search in the ECP query Results tab. The find bar (shared
  // simple find bar) lives just above the results output and is only present/visible once
  // results have rendered — focus it when the Query tab is active.
  if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
    if (state.activeTabId) {
      const activePanel = document.getElementById(state.activeTabId);
      if (activePanel) {
        const queryTab = activePanel.querySelector('[data-inner-content="query"]');
        const findInput = activePanel.querySelector('.query-main .find-bar:not([hidden]) .find-bar-input');
        if (
          queryTab &&
          queryTab.classList.contains('active') &&
          findInput instanceof HTMLInputElement
        ) {
          e.preventDefault();
          findInput.focus();
          findInput.select();
          return;
        }
      }
    }
  }
  
  // Don't intercept if typing in an input
  const keyTarget = e.target;
  if (
    keyTarget instanceof HTMLInputElement ||
    keyTarget instanceof HTMLSelectElement ||
    keyTarget instanceof HTMLTextAreaElement
  ) {
    return;
  }

  if (keyTarget instanceof HTMLElement && keyTarget.isContentEditable) {
    return;
  }

  if (shouldSuppressGlobalRemoteShortcuts()) {
    return;
  }

  // Tab → focus Send Text (Remote or Dev App), only when event is from this device panel
  if (e.key === 'Tab' && !e.shiftKey && state.activeTabId) {
    const activePanel = document.getElementById(state.activeTabId);
    const skipTabToSendText =
      keyTarget instanceof HTMLElement && keyTarget.closest('.inner-tabs') != null;
    if (
      !skipTabToSendText &&
      activePanel &&
      keyTarget instanceof Node &&
      activePanel.contains(keyTarget) &&
      focusSendTextInDevicePanel(activePanel)
    ) {
      e.preventDefault();
      return;
    }
  }

  if (!KEYBOARD_REMOTE_SHORTCUTS_ENABLED) {
    return;
  }

  // Only handle if we have an active connected device tab in view
  if (!state.activeTabId) return;

  const activePanel = document.getElementById(state.activeTabId);
  if (!activePanel) return;

  // Go through the panel's registered device API adapter so keypresses on a
  // remote-connected device tab are routed via `remoteKeypress` (relay server)
  // instead of direct LAN `keypress`. Reading `panel.dataset.ip` and calling
  // `window.roku.keypress(ip, …)` would silently hit the wrong transport.
  const panelApi = getPanelApi(activePanel);
  if (!panelApi) return;

  if (!isKeyboardRemoteShortcutContextActive(activePanel)) {
    return;
  }

  // Skip when any application-level modifier is held — Cmd/Ctrl/Alt
  // combinations are reserved for menu accelerators (View > Zoom In/Out
  // is `Cmd+/-`, the BrightScript Fiddle window is `Cmd+B`, Reload is
  // `Cmd+R`, etc.) and for OS-level shortcuts (`Cmd+M` minimize on
  // macOS). Without this guard, e.g. `Cmd+-` fires zoomOut from the menu
  // **and** `VolumeDown` from the keyMap below, because Electron menu
  // accelerators don't suppress the renderer DOM keydown event. Shift
  // alone is fine: it's the typing modifier for several keymap entries
  // (`+`, `*`) and is the trigger for `shiftPForPower`.
  if (e.metaKey || e.ctrlKey || e.altKey) {
    return;
  }

  const rokuKey = resolveRokuKeyFromEvent(e);
  if (rokuKey) {
    e.preventDefault();

    // Visual feedback. Use querySelectorAll so the press lights up *every*
    // button bound to this key in the active panel — both the main Remote
    // panel button and the Dev App's Quick Remote mirror (`.devapp-key`)
    // share the same `data-key`. The previous singular `querySelector` only
    // hit the first one (the Remote panel), so users on the Dev App tab
    // saw no feedback even though the keypress fired.
    const btns = activePanel.querySelectorAll<HTMLElement>(`[data-key="${rokuKey}"]`);
    btns.forEach((btn) => btn.classList.add('pressed'));

    try {
      await panelApi.keypress(rokuKey);
      scheduleKeyboardRemoteAutoScreenshotForActiveInnerTab(activePanel);
    } catch (error) {
      rendererError('Keypress error:', error);
    }

    if (btns.length > 0) {
      setTimeout(() => {
        btns.forEach((btn) => btn.classList.remove('pressed'));
      }, 100);
    }
  }
});

// ============================================
// Manual Connection
// ============================================

async function manualConnect() {
  if (!elements.manualIp || !elements.manualConnectBtn) return;
  const ip = elements.manualIp.value.trim();
  if (!ip) return;
  
  elements.manualConnectBtn.disabled = true;
  elements.manualConnectBtn.textContent = S.app.connecting;
  
  try {
    const result = await window.roku.testConnection(ip);
    
    if (result.success && result.deviceInfo) {
      const device = {
        ip,
        ...result.deviceInfo
      };
      
      // Add to devices list
      state.devices.set(ip, device);
      renderDeviceList();
      
      // Connect to the device
      connectDevice(device);
      
      elements.manualIp.value = '';
    } else {
      showToast(S.app.couldNotConnectToIp(ip), 'error');
    }
  } catch (error) {
    showToast(S.app.connectionError(errMessage(error)), 'error');
  }

  if (elements.manualConnectBtn) {
    elements.manualConnectBtn.disabled = false;
    elements.manualConnectBtn.textContent = S.common.connect;
  }
}

// ============================================
// Utility Functions
// ============================================

// Utility functions are now imported from modules/utils
// escapeHtml, showStatusMessage are imported above

// ============================================
// Remote Location Modal
// ============================================

function setupRemoteLocationModal() {
  const modal = elements.addLocationModal;
  const addBtn = elements.addLocationBtn;
  const confirmBtn = elements.confirmAddLocation;
  const nameInput = elements.locationName;
  const hostInput = elements.locationHost;
  const portInput = elements.locationPort;

  // Tabs (design doc §4: two independent sections — RDS Relay / RCE — inside the one modal,
  // not queried via `elements` since they're only used here).
  const tabRelay = document.getElementById('addLocationTabRelay');
  const tabRce = document.getElementById('addLocationTabRce');
  const panelRelay = document.getElementById('addLocationPanelRelay');
  const panelRce = document.getElementById('addLocationPanelRce');
  const rceNameInput = document.getElementById('rceLocationName');
  const rceTokenInput = document.getElementById('rceToken');
  const forgetInput = document.getElementById('locationForgetOnQuit'); // footer, shared by both tabs

  if (
    !modal || !addBtn || !confirmBtn || !nameInput || !hostInput || !portInput ||
    !(tabRelay instanceof HTMLElement) || !(tabRce instanceof HTMLElement) ||
    !(panelRelay instanceof HTMLElement) || !(panelRce instanceof HTMLElement) ||
    !(rceNameInput instanceof HTMLInputElement) || !(rceTokenInput instanceof HTMLInputElement) ||
    !(forgetInput instanceof HTMLInputElement)
  ) {
    devLog('Remote location modal elements not found');
    return;
  }
  // Re-bind to non-nullable consts — narrowing above doesn't survive into the nested
  // closures below (setActiveTab, submitRelayTab, submitRceTab), same reason `locationModal`
  // already exists as an alias for `modal`.
  const locationModal = modal;
  const confirmButton = confirmBtn;
  const relayName = nameInput;
  const relayHost = hostInput;
  const relayPort = portInput;
  const tabRelayBtn = tabRelay;
  const tabRceBtn = tabRce;
  const relayPanel = panelRelay;
  const rcePanel = panelRce;
  const rceName = rceNameInput;
  const rceToken = rceTokenInput;
  const forgetOnQuitBox = forgetInput;

  let activeTab: 'relay' | 'rce' = 'relay';

  const addLocationForm = locationModal.querySelector('.add-location-form');
  const addLocationError = locationModal.querySelector<HTMLElement>('.add-location-error');

  function setActiveTab(tab: 'relay' | 'rce') {
    activeTab = tab;
    tabRelayBtn.classList.toggle('active', tab === 'relay');
    tabRelayBtn.setAttribute('aria-selected', String(tab === 'relay'));
    tabRceBtn.classList.toggle('active', tab === 'rce');
    tabRceBtn.setAttribute('aria-selected', String(tab === 'rce'));
    // The two panels have a different field count (Relay: name/host/port, RCE: name/token), so
    // switching tabs used to snap the modal to its new height instantly — animate it like the
    // User Info / Start Device modals' own tab/detail expansions do.
    animateHeight(addLocationForm, () => {
      relayPanel.hidden = tab !== 'relay';
      rcePanel.hidden = tab !== 'rce';
    });
  }

  tabRelayBtn.addEventListener('click', () => setActiveTab('relay'));
  tabRceBtn.addEventListener('click', () => setActiveTab('rce'));

  // Open modal
  addBtn.addEventListener('click', (e) => {
    const opener = e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
    prepareModalOpenOrigin(locationModal, opener);
    locationModal.classList.add('active');
    setActiveTab('relay');
    relayName.value = '';
    relayHost.value = '';
    relayPort.value = '4951';
    rceName.value = '';
    rceToken.value = '';
    forgetOnQuitBox.checked = false;
    relayName.focus();
    playModalOpenMotion(locationModal);
  });

  // Close modal
  function closeModal() {
    if (!locationModal.classList.contains('active')) return;
    closeModalWithOriginMotion(locationModal, () => {
      locationModal.classList.remove('active');
      // Hidden surface: reset without animateHeight so a reopen starts clean.
      if (addLocationError) {
        addLocationError.hidden = true;
        addLocationError.textContent = '';
      }
    });
  }

  elements.addLocationClose?.addEventListener('click', closeModal);

  // Close on backdrop click, guarded so a drag that starts inside and releases
  // on the backdrop doesn't dismiss the modal (see modal-backdrop-click.ts).
  attachBackdropClickToClose(locationModal, closeModal);

  // Close on Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && locationModal.classList.contains('active')) {
      closeModal();
    }
  });

  async function submitRelayTab() {
    const name = relayName.value.trim();
    const host = relayHost.value.trim();
    const port = parseInt(relayPort.value) || 4951;

    if (!name) {
      relayName.focus();
      relayName.style.borderColor = 'var(--accent-red)';
      return;
    }
    if (!host) {
      relayHost.focus();
      relayHost.style.borderColor = 'var(--accent-red)';
      return;
    }
    relayName.style.borderColor = '';
    relayHost.style.borderColor = '';

    confirmButton.disabled = true;
    confirmButton.textContent = S.app.connecting;
    try {
      await addRemoteLocation(name, host, port, forgetOnQuitBox.checked);
      closeModal();
    } catch (e) {
      rendererError('Failed to add remote location:', e);
      setErrorLine(addLocationForm, addLocationError, errMessage(e) || S.app.failedToConnectRelay);
    }
    confirmButton.disabled = false;
    confirmButton.textContent = S.app.addLocation;
  }

  async function submitRceTab() {
    const name = rceName.value.trim();
    const token = rceToken.value.trim();

    if (!name) {
      rceName.focus();
      rceName.style.borderColor = 'var(--accent-red)';
      return;
    }
    if (!token) {
      rceToken.focus();
      rceToken.style.borderColor = 'var(--accent-red)';
      return;
    }
    rceName.style.borderColor = '';
    rceToken.style.borderColor = '';

    confirmButton.disabled = true;
    confirmButton.textContent = S.app.connecting;
    try {
      await addRceLocation(name, token, forgetOnQuitBox.checked);
      closeModal();
    } catch (e) {
      rendererError('Failed to add RCE location:', e);
      setErrorLine(addLocationForm, addLocationError, errMessage(e) || S.app.failedToConnectRelay);
    }
    confirmButton.disabled = false;
    confirmButton.textContent = S.app.addLocation;
  }

  // Add location — dispatches on whichever tab is active
  confirmButton.addEventListener('click', async () => {
    if (activeTab === 'rce') {
      await submitRceTab();
    } else {
      await submitRelayTab();
    }
  });

  // Enter key to submit
  [relayName, relayHost, relayPort, rceName, rceToken].forEach(input => {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        confirmButton.click();
      }
    });
  });

  // Clear validation on input
  relayName.addEventListener('input', () => {
    relayName.style.borderColor = '';
  });
  relayHost.addEventListener('input', () => {
    relayHost.style.borderColor = '';
  });
  rceName.addEventListener('input', () => {
    rceName.style.borderColor = '';
  });
  rceToken.addEventListener('input', () => {
    rceToken.style.borderColor = '';
  });
}

// ============================================
// Initialization
// ============================================

let keyboardRemoteHelpModalWired = false;

/** Info modal for keyboard → remote shortcuts (buttons on Remote header + Dev App Quick Remote card). */
function setupKeyboardRemoteHelpModal(): void {
  if (keyboardRemoteHelpModalWired) return;
  const modal = document.getElementById('keyboardRemoteHelpModal');
  const closeBtn = document.getElementById('keyboardRemoteHelpModalClose');
  if (!(modal instanceof HTMLElement) || !(closeBtn instanceof HTMLElement)) return;
  keyboardRemoteHelpModalWired = true;

  const closeKeyboardRemoteHelpModal = () => {
    if (!modal.classList.contains('active')) return;
    closeModalWithOriginMotion(modal, () => {
      modal.classList.remove('active');
      modal.setAttribute('aria-hidden', 'true');
    });
  };

  closeBtn.addEventListener('click', closeKeyboardRemoteHelpModal);
  attachBackdropClickToClose(modal, closeKeyboardRemoteHelpModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('active')) {
      closeKeyboardRemoteHelpModal();
    }
  });

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const btn = t.closest('.keyboard-remote-help-btn');
    if (!btn) return;
    if (!document.body.classList.contains('keyboard-remote-shortcuts-on')) return;
    e.preventDefault();
    const opener = btn instanceof HTMLElement ? btn : null;
    modal.setAttribute('aria-hidden', 'false');
    openModalOverlayActiveFromOpener(modal, opener);
  });
}

let chartInfoModalWired = false;

/** Per-chart "what does this legend mean" modal for the Remote Section's Device Performance cards
 *  (CPU / Memory / BrightScript Objects footers). One shared modal with three content panes
 *  toggled via `data-chart-info-pane`/`data-chart-info-title`, opened from any
 *  `[data-chart-info-btn]` in any device panel (each device tab has its own Remote Section). */
function setupChartInfoModal(): void {
  if (chartInfoModalWired) return;
  const modal = document.getElementById('chartInfoModal');
  const closeBtn = document.getElementById('chartInfoModalClose');
  if (!(modal instanceof HTMLElement) || !(closeBtn instanceof HTMLElement)) return;
  chartInfoModalWired = true;

  // The open modal's poll line tracks its card's data-poll-ms: one observer, re-targeted per open.
  let refillPoll: (() => void) | null = null;
  const pollObserver = new MutationObserver(() => refillPoll?.());
  const closeChartInfoModal = () => {
    if (!modal.classList.contains('active')) return;
    pollObserver.disconnect();
    closeModalWithOriginMotion(modal, () => {
      modal.classList.remove('active');
      modal.setAttribute('aria-hidden', 'true');
    });
  };

  closeBtn.addEventListener('click', closeChartInfoModal);
  attachBackdropClickToClose(modal, closeChartInfoModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('active')) {
      closeChartInfoModal();
    }
  });

  // Docs links (the header's "Learn more" button plus one anchor per data-source endpoint) open
  // in the system browser — target="_blank" alone pops an in-app Electron window here (no
  // setWindowOpenHandler is registered anywhere in this app). Delegated over every http(s) anchor.
  modal.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const link = t.closest('a[href^="http"]');
    if (!(link instanceof HTMLAnchorElement)) return;
    e.preventDefault();
    void window.roku.openExternal(link.href);
  });

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const btn = t.closest('[data-chart-info-btn]');
    if (!btn) return;
    const chart = btn.getAttribute('data-chart-info-btn');
    if (!isPerfChartId(chart)) return;
    e.preventDefault();
    modal.querySelectorAll('[data-chart-info-title]').forEach((el) => {
      el.toggleAttribute('hidden', el.getAttribute('data-chart-info-title') !== chart);
    });
    modal.querySelectorAll('[data-chart-info-pane]').forEach((el) => {
      el.toggleAttribute('hidden', el.getAttribute('data-chart-info-pane') !== chart);
    });
    modal.querySelectorAll('[data-chart-info-footer]').forEach((el) => {
      el.toggleAttribute('hidden', el.getAttribute('data-chart-info-footer') !== chart);
    });
    // Header docs button → the Resource Monitor section for this chart (carried on its title span).
    const docsBtn = modal.querySelector('[data-chart-info-docs]');
    const docsHref = modal.querySelector(`[data-chart-info-title="${chart}"]`)?.getAttribute('data-docs-href');
    if (docsBtn instanceof HTMLAnchorElement) {
      // The Hermes (RSG 2.0) charts are not Resource Monitor data — no docs target, so no button.
      docsBtn.hidden = !docsHref;
      if (docsHref) docsBtn.href = docsHref;
    }
    // Hermes charts sample on the TypeScript Heap Poll cadence; the card stamps the live value (perf-ts-charts.ts)
    // and re-stamps it when the Settings value changes, so an open modal follows along.
    const card = btn.closest<HTMLElement>('[data-perf-chart]');
    const pollEls = modal.querySelectorAll<HTMLElement>(`[data-chart-info-footer="${chart}"] [data-chart-info-poll]`);
    refillPoll = (): void => {
      const pollMs = Number(card?.dataset.pollMs);
      pollEls.forEach((el) => {
        el.hidden = !(Number.isFinite(pollMs) && pollMs > 0);
        if (el.hidden) return;
        const link = document.createElement('button');
        link.type = 'button';
        link.className = 'help-settings-link';
        link.dataset.settingsSection = 'rsg';
        link.dataset.settingsHighlight = 'timingRow-TS_DEBUGGER_HEAP_POLL_MS';
        link.title = S.portTerminal.tsHeapSettingsTitle;
        link.textContent = S.settings.timingLabels.TS_DEBUGGER_HEAP_POLL_MS.title;
        el.replaceChildren(document.createTextNode(`${S.portTerminal.tsHeapPolled(pollMs / 1000)} · `), link);
      });
    };
    refillPoll();
    pollObserver.disconnect();
    if (card) pollObserver.observe(card, { attributes: true, attributeFilter: ['data-poll-ms'] });
    const opener = btn instanceof HTMLElement ? btn : null;
    modal.setAttribute('aria-hidden', 'false');
    openModalOverlayActiveFromOpener(modal, opener);
  });
}

/** Custom title bar: platform class + window controls (Windows / Linux; macOS uses traffic lights). */
function setupFramelessTitlebar(): void {
  const shell = window.rdsShell;
  const platform =
    shell?.platform ??
    (typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform) ? 'darwin' : 'win32');
  if (platform !== 'darwin') {
    document.body.classList.add(`platform-${platform}`);
  } else if (shell) {
    document.body.classList.add(`platform-${shell.platform}`);
  }

  if (!shell && platform !== 'darwin') {
    if (!document.getElementById('titlebarShellWarning')) {
      const banner = document.createElement('div');
      banner.id = 'titlebarShellWarning';
      banner.className = 'titlebar-shell-warning';
      banner.setAttribute('role', 'alert');
      banner.textContent = S.app.windowControlsUnavailable;
      document.body.prepend(banner);
    }
    return;
  }
  if (!shell) return;

  const root = document.querySelector('.titlebar');
  if (!root) return;
  root.querySelector('.titlebar-minimize')?.addEventListener('click', () => shell.minimizeWindow());
  root.querySelector('.titlebar-maximize')?.addEventListener('click', () => shell.toggleMaximizeWindow());
  root.querySelector('.titlebar-close')?.addEventListener('click', () => shell.closeWindow());

  const maximizeBtn = root.querySelector<HTMLButtonElement>('.titlebar-maximize');
  const syncMaximizeButton = (maximized: boolean) => {
    if (!maximizeBtn) return;
    maximizeBtn.classList.toggle('titlebar-maximized', maximized);
    const label = maximized ? S.app.restoreDown : S.app.maximize;
    maximizeBtn.title = label;
    maximizeBtn.setAttribute('aria-label', label);
  };
  if (maximizeBtn && typeof shell.isMainWindowMaximized === 'function') {
    shell.isMainWindowMaximized().then((res) => syncMaximizeButton(!!res?.maximized)).catch(() => {});
  }
  if (typeof shell.onMainWindowMaximizeChanged === 'function') {
    shell.onMainWindowMaximizeChanged(syncMaximizeButton);
  }

  setupTitlebarHamburgerMenu(shell);
}

function setupTitlebarHamburgerMenu(shell: NonNullable<Window['rdsShell']>): void {
  const btn = document.getElementById('titlebarHamburgerBtn');
  const menu = document.getElementById('titlebarHamburgerMenu');
  if (!(btn instanceof HTMLButtonElement) || !(menu instanceof HTMLElement)) return;

  void window.roku
    .isDiagnosticBuild?.()
    .then((res) => {
      if (!res?.enabled) return;
      document.getElementById('titlebarDiagnosticLogFolderItem')?.removeAttribute('hidden');
      const debugToggle = menu.querySelector('[data-menu-action="toggle-debug-logging"]');
      if (debugToggle instanceof HTMLButtonElement) {
        debugToggle.disabled = true;
        debugToggle.setAttribute('aria-checked', 'true');
      }
    })
    .catch(() => {});

  const toggleButtons = Array.from(
    menu.querySelectorAll<HTMLButtonElement>('[data-menu-action^="toggle-"]')
  );

  let detachMenuEsc: (() => void) | null = null;
  const setMenuOpen = (open: boolean) => {
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    menu.classList.toggle('titlebar-hamburger-menu--open', open);
    detachMenuEsc?.();
    detachMenuEsc = null;
    if (open) {
      menu.removeAttribute('hidden');
      // Shared Escape stack: closes only the menu and keeps the key from the keyboard remote.
      detachMenuEsc = attachEscToClose(closeMenu);
    } else {
      menu.setAttribute('hidden', '');
    }
  };

  const syncToggleStates = async () => {
    const [devRes, privacyRes, debugRes] = await Promise.all([
      window.roku.getDeveloperMode().catch(() => ({ enabled: false })),
      window.roku.getPrivacyMode().catch(() => ({ enabled: false })),
      window.roku.isDebugEnabled().catch(() => ({ enabled: false }))
    ]);
    const states: Record<string, boolean> = {
      'toggle-developer': !!devRes?.enabled,
      'toggle-privacy': !!privacyRes?.enabled,
      'toggle-debug-logging': !!debugRes?.enabled
    };
    for (const item of toggleButtons) {
      const action = item.dataset.menuAction;
      if (!action) continue;
      const checked = !!states[action];
      item.setAttribute('aria-checked', checked ? 'true' : 'false');
    }
  };

  const closeMenu = () => setMenuOpen(false);

  const syncHamburgerZoomLabel = () => {
    const pctEl = document.getElementById('titlebarHamburgerZoomPct');
    if (!pctEl) return;
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--app-zoom').trim();
    const factor = Number(raw);
    pctEl.textContent =
      Number.isFinite(factor) && factor > 0 ? `${Math.round(factor * 100)}%` : '100%';
  };

  /** Toggles + zoom adjust in-place; everything else opens a dialog/window or reloads. */
  const menuStaysOpenActions = new Set([
    'toggle-developer',
    'toggle-privacy',
    'toggle-debug-logging',
    'zoom-in',
    'zoom-out',
    'zoom-reset'
  ]);

  const runMenuAction = async (action: string) => {
    switch (action) {
      case 'toggle-developer': {
        const res = await window.roku.getDeveloperMode();
        await window.roku.setDeveloperMode(!res?.enabled);
        break;
      }
      case 'toggle-privacy': {
        const res = await window.roku.getPrivacyMode();
        await window.roku.setPrivacyMode(!res?.enabled);
        break;
      }
      case 'toggle-debug-logging':
        if (typeof shell.appMenuAction === 'function') {
          await shell.appMenuAction('toggle-debug-logging');
        }
        break;
      case 'open-diagnostic-log-folder':
        if (typeof window.roku.openDiagnosticLogFolder === 'function') {
          await window.roku.openDiagnosticLogFolder();
        }
        break;
      case 'open-log-file':
        if (typeof shell.appMenuAction === 'function') {
          await shell.appMenuAction('open-log-file-picker');
        }
        break;
      case 'open-fiddle':
        if (typeof shell.appMenuAction === 'function') {
          await shell.appMenuAction('open-fiddle');
        }
        break;
      case 'settings':
        if (typeof shell.appMenuAction === 'function') {
          await shell.appMenuAction('settings');
        }
        break;
      case 'clear-cache':
        if (typeof shell.appMenuAction === 'function') {
          await shell.appMenuAction('clear-cache');
        }
        break;
      case 'zoom-in':
        shell.zoomIn?.();
        break;
      case 'zoom-out':
        shell.zoomOut?.();
        break;
      case 'zoom-reset':
        shell.zoomReset?.();
        break;
      case 'about':
        if (typeof shell.showAboutDialog === 'function') {
          await shell.showAboutDialog();
        }
        break;
      case 'quit':
        if (typeof shell.appMenuAction === 'function') {
          await shell.appMenuAction('quit');
        }
        break;
      default:
        break;
    }

    if (action.startsWith('toggle-')) {
      await syncToggleStates();
    }
    if (action === 'zoom-in' || action === 'zoom-out' || action === 'zoom-reset') {
      syncHamburgerZoomLabel();
    }
    if (!menuStaysOpenActions.has(action)) {
      closeMenu();
    }
  };

  btn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const willOpen = btn.getAttribute('aria-expanded') !== 'true';
    if (willOpen) {
      void syncToggleStates().then(() => {
        syncHamburgerZoomLabel();
        setMenuOpen(true);
      });
    } else {
      closeMenu();
    }
  });

  menu.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest<HTMLButtonElement>('button[data-menu-action]');
    if (!btn) return;
    const action = btn.dataset.menuAction;
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    void runMenuAction(action);
  });

  document.addEventListener('pointerdown', (event) => {
    if (btn.getAttribute('aria-expanded') !== 'true') return;
    const target = event.target;
    if (target instanceof Node && (btn.contains(target) || menu.contains(target))) return;
    closeMenu();
  });

}

let primarySidebarTitlebarToggleWired = false;

function cancelPostStartupSidebarGraceTimer(): void {
  if (postStartupSidebarGraceTimer != null) {
    clearTimeout(postStartupSidebarGraceTimer);
    postStartupSidebarGraceTimer = null;
  }
}

/** Reset per-launch sidebar startup state; call when a new discovery session begins. */
function resetPostStartupSidebarSessionState(): void {
  rememberedSidebarCollapsedAtLaunch = false;
  try {
    rememberedSidebarCollapsedAtLaunch = localStorage.getItem(RDS_SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    /* ignore */
  }
  postStartupSidebarDecisionComplete = false;
  userToggledSidebarDuringStartup = false;
  startupSidebarStickySuppress = false;
  sidebarSessionKeepExpandedOverride = false;
  cancelPostStartupSidebarGraceTimer();
}

function isPointerOverAppSidebar(): boolean {
  const sidebar = document.getElementById('appSidebar');
  if (!sidebar || lastPointerClientX < 0 || lastPointerClientY < 0) return false;
  const el = document.elementFromPoint(lastPointerClientX, lastPointerClientY);
  return el ? sidebar.contains(el) : false;
}

function isFocusWithinAppSidebar(): boolean {
  const sidebar = document.getElementById('appSidebar');
  if (!sidebar) return false;
  return sidebar.contains(document.activeElement);
}

function schedulePostStartupSidebarCollapseWithGrace(): void {
  cancelPostStartupSidebarGraceTimer();
  postStartupSidebarGraceTimer = window.setTimeout(() => {
    postStartupSidebarGraceTimer = null;
    if (postStartupSidebarDecisionComplete) return;
    if (userToggledSidebarDuringStartup) {
      postStartupSidebarDecisionComplete = true;
      syncPrimarySidebarCollapsedUI();
      return;
    }
    if (startupSidebarStickySuppress) {
      postStartupSidebarDecisionComplete = true;
      sidebarSessionKeepExpandedOverride = true;
      syncPrimarySidebarCollapsedUI();
      return;
    }
    if (state.connectedDevices.size === 0) {
      postStartupSidebarDecisionComplete = true;
      sidebarSessionKeepExpandedOverride = true;
      syncPrimarySidebarCollapsedUI();
      return;
    }
    if (isFocusWithinAppSidebar() || isPointerOverAppSidebar()) {
      postStartupSidebarDecisionComplete = true;
      sidebarSessionKeepExpandedOverride = true;
      syncPrimarySidebarCollapsedUI();
      return;
    }
    const btn = document.getElementById('titlebarSidebarToggle');
    if (!(btn instanceof HTMLButtonElement)) {
      postStartupSidebarDecisionComplete = true;
      return;
    }
    document.body.classList.add('sidebar-collapsed');
    btn.setAttribute('aria-expanded', 'false');
    try {
      localStorage.setItem(RDS_SIDEBAR_COLLAPSED_KEY, '1');
    } catch {
      /* ignore */
    }
    postStartupSidebarDecisionComplete = true;
    sidebarSessionKeepExpandedOverride = false;
  }, POST_STARTUP_SIDEBAR_GRACE_MS);
}

/** After local + remote startup scans, run auto-connect then optional remembered sidebar collapse. */
function handleRememberSidebarPostStartup(): void {
  if (!REMEMBER_SIDEBAR_TOGGLE) return;
  if (postStartupSidebarDecisionComplete) return;
  if (postStartupSidebarGraceTimer != null) return;

  if (userToggledSidebarDuringStartup) {
    postStartupSidebarDecisionComplete = true;
    syncPrimarySidebarCollapsedUI();
    return;
  }

  if (!rememberedSidebarCollapsedAtLaunch) {
    postStartupSidebarDecisionComplete = true;
    syncPrimarySidebarCollapsedUI();
    return;
  }

  if (state.connectedDevices.size === 0 || startupSidebarStickySuppress) {
    postStartupSidebarDecisionComplete = true;
    sidebarSessionKeepExpandedOverride = true;
    syncPrimarySidebarCollapsedUI();
    return;
  }

  if (isPointerOverAppSidebar() || isFocusWithinAppSidebar()) {
    postStartupSidebarDecisionComplete = true;
    sidebarSessionKeepExpandedOverride = true;
    syncPrimarySidebarCollapsedUI();
    return;
  }

  schedulePostStartupSidebarCollapseWithGrace();
}

async function onStartupScansReady(): Promise<void> {
  if (!startupLocalScanComplete || !startupRemoteScanComplete) return;
  if (startupScansReadyPromise) {
    await startupScansReadyPromise;
    return;
  }
  startupScansReadyPromise = (async () => {
    await maybeAutoConnectLastDevice();
    handleRememberSidebarPostStartup();
  })();
  try {
    await startupScansReadyPromise;
  } finally {
    startupScansReadyPromise = null;
  }
}

/** Apply collapsed class + aria from localStorage when {@link REMEMBER_SIDEBAR_TOGGLE} is on, else expanded. */
function syncPrimarySidebarCollapsedUI(): void {
  const btn = document.getElementById('titlebarSidebarToggle');
  if (!(btn instanceof HTMLButtonElement)) return;
  let collapsed = false;
  if (REMEMBER_SIDEBAR_TOGGLE) {
    try {
      collapsed = localStorage.getItem(RDS_SIDEBAR_COLLAPSED_KEY) === '1';
    } catch {
      /* ignore */
    }
    if (sidebarSessionKeepExpandedOverride) collapsed = false;
    if (!postStartupSidebarDecisionComplete && rememberedSidebarCollapsedAtLaunch) collapsed = false;
  }
  document.body.classList.toggle('sidebar-collapsed', collapsed);
  btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  if (!collapsed) closeSidebarPeek();
}

// ---- Devices peek: title-bar Scan caret floats `#sidebarContent` under the button (CSS does the
// re-layout via body.sidebar-peek; see "Devices peek" in index.html). ----
let sidebarPeekEsc: (() => void) | null = null;

function closeSidebarPeek(): void {
  if (!document.body.classList.contains('sidebar-peek')) return;
  document.body.classList.remove('sidebar-peek');
  document.getElementById('titlebarScanPeekBtn')?.setAttribute('aria-expanded', 'false');
  syncSidebarPeekLabel();
  sidebarPeekEsc?.();
  sidebarPeekEsc = null;
}

/** Caret tooltip/aria follow the peek state ("Show" ↔ "Hide Devices"). Also re-run after a locale
 *  switch, whose applyI18n pass resets the static title to "Show". Assigning `title` is enough for
 *  an already-showing instant tooltip: instant-tooltip.ts adopts the change and redraws in place. */
function syncSidebarPeekLabel(): void {
  const btn = document.getElementById('titlebarScanPeekBtn');
  if (!btn) return;
  const label = document.body.classList.contains('sidebar-peek')
    ? S.app.titleBarDevicesPeekHideTitle
    : S.app.titleBarDevicesPeekTitle;
  btn.title = label;
  btn.setAttribute('aria-label', label);
}

function setupSidebarPeek(): void {
  const btn = document.getElementById('titlebarScanPeekBtn');
  const split = document.getElementById('titlebarScanSplit');
  const content = document.getElementById('sidebarContent');
  if (!(btn instanceof HTMLButtonElement) || !split || !content) return;

  const isOpen = () => document.body.classList.contains('sidebar-peek');
  // Left edge follows the split group, clamped so the popover never leaves the viewport.
  const position = () => {
    const width = content.getBoundingClientRect().width;
    const left = Math.max(8, Math.min(split.getBoundingClientRect().left, window.innerWidth - width - 8));
    document.documentElement.style.setProperty('--sidebar-peek-left', `${left}px`);
  };
  const open = () => {
    document.body.classList.add('sidebar-peek');
    position();
    btn.setAttribute('aria-expanded', 'true');
    syncSidebarPeekLabel();
    sidebarPeekEsc?.();
    sidebarPeekEsc = attachEscToClose(closeSidebarPeek);
  };

  btn.addEventListener('click', () => (isOpen() ? closeSidebarPeek() : open()));
  document.addEventListener('pointerdown', (e) => {
    if (!isOpen()) return;
    const t = e.target;
    if (t instanceof Node && (split.contains(t) || content.contains(t))) return;
    closeSidebarPeek();
  });
  window.addEventListener('resize', () => {
    if (isOpen()) position();
  });
}

/** Title bar control: show/hide primary sidebar; persistence follows General → Auto Hide SideBar. */
function setupSidebarTitlebarToggle(): void {
  const btn = document.getElementById('titlebarSidebarToggle');
  const sidebar = document.getElementById('appSidebar');
  if (!(btn instanceof HTMLButtonElement) || !sidebar) return;

  syncPrimarySidebarCollapsedUI();

  if (primarySidebarTitlebarToggleWired) return;
  primarySidebarTitlebarToggleWired = true;

  document.addEventListener(
    'mousemove',
    (e) => {
      lastPointerClientX = e.clientX;
      lastPointerClientY = e.clientY;
    },
    { passive: true }
  );

  const markStickyIfPreDecision = () => {
    if (!REMEMBER_SIDEBAR_TOGGLE) return;
    if (postStartupSidebarDecisionComplete) return;
    startupSidebarStickySuppress = true;
  };
  sidebar.addEventListener('mouseenter', markStickyIfPreDecision);
  sidebar.addEventListener('focusin', markStickyIfPreDecision);

  btn.addEventListener('click', () => {
    closeSidebarPeek();
    if (REMEMBER_SIDEBAR_TOGGLE && !postStartupSidebarDecisionComplete) {
      userToggledSidebarDuringStartup = true;
      cancelPostStartupSidebarGraceTimer();
      postStartupSidebarDecisionComplete = true;
    }
    sidebarSessionKeepExpandedOverride = false;

    const collapsed = !document.body.classList.contains('sidebar-collapsed');
    document.body.classList.toggle('sidebar-collapsed', collapsed);
    btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    // Always record the latest sidebar state so that enabling "Auto Hide SideBar"
    // later can act on it. The setting only controls whether we *read* this value
    // back at launch; writing it unconditionally keeps it fresh.
    try {
      localStorage.setItem(RDS_SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0');
    } catch {
      /* ignore quota / private mode */
    }
  });
}

async function init() {
  // Apply the locale the main process resolved and passed in the loadFile query
  // (?locale=…) SYNCHRONOUSLY here — before the first applyI18n(document) below and
  // before any modal fragment is injected — so the very first paint is already in the
  // chosen language. Without this the shell paints in English (the inline data-i18n
  // fallback) and loadPersistedAppSettings()'s async setLocale (further down) re-renders
  // it, which is the visible English→locale flash + jank on startup. That async apply
  // stays as the source of truth / fallback; this just wins the first frame.
  try {
    const initialLocale = new URLSearchParams(window.location.search).get('locale');
    if (initialLocale) setLocale(initialLocale);
  } catch {
    /* no query locale — loadPersistedAppSettings() will still apply it async */
  }
  setupFramelessTitlebar();
  const { ensureGlobalModalsMounted } = await import('./components/modals/mount-global-modals.js');
  await ensureGlobalModalsMounted();
  // Localize the static index.html shell + the just-injected modal fragments in one
  // pass (elements carry data-i18n* attributes; inline English is the fallback).
  applyI18n(document);
  // One delegated listener on `document` covers every `.help-settings-link` anywhere —
  // the modals just mounted above (Help & Guide, Remote Help, …) and the Network
  // Inspector tab's own dynamically-rendered hints — with no per-container wiring needed
  // as new links are added.
  wireHelpSettingsLinks(document);
  // The local device-count badge is parametrized (S.app.deviceCount), so it can't carry
  // a data-i18n attribute; seed its initial "0 devices" label from the catalog. Later
  // renderDeviceList() calls keep it in sync as devices connect/disconnect.
  const initialDeviceCount = document.getElementById('localDeviceCount');
  if (initialDeviceCount) initialDeviceCount.textContent = S.app.deviceCount(0);
  await initDeeplinkMediaTypes();
  await initDeeplinkPresets();
  setupKeyboardRemoteHelpModal();
  setupChartInfoModal();

  // Developer-mode logging self-initializes in the shared dev-log module on import.
  // Initialize privacy mode
  initPrivacyMode();
  initLanHealth();
  setupRceDeviceStateListener();
  initLocaleLiveSwitch(() => {
    renderDeviceList();
    syncSidebarPeekLabel();
  });
  installCrashCapture({
    windowName: 'main',
    getSetting: window.roku.getSetting,
    getAppInfo: window.roku.getAppInfo,
    openExternal: window.roku.openExternal,
    onMainProcessError: window.roku.onMainProcessError
  });

  devLog('Initializing Roku Dev Studio...');
  
  // Initialize DOM elements
  elements = {
    scanBtn: document.getElementById('scanBtn'),
    titlebarScanBtn: document.getElementById('titlebarScanBtn') as HTMLButtonElement | null,
    deviceList: document.getElementById('localDevicesList'),
    emptyState: document.getElementById('localEmptyState'),
    manualIp: document.getElementById('manualIp') as HTMLInputElement | null,
    manualConnectBtn: document.getElementById('manualConnectBtn') as HTMLButtonElement | null,
    tabBar: document.getElementById('tabBar') as HTMLElement,
    tabContentArea: document.getElementById('tabContentArea') as HTMLElement,
    welcomePanel: document.getElementById('welcomePanel') as HTMLElement,
    devicePanelTemplate: document.getElementById('devicePanelTemplate') as HTMLTemplateElement,
    // Remote location elements
    addLocationBtn: document.getElementById('addLocationBtn'),
    addLocationModal: document.getElementById('addLocationModal'),
    locationName: document.getElementById('locationName') as HTMLInputElement | null,
    locationHost: document.getElementById('locationHost') as HTMLInputElement | null,
    locationPort: document.getElementById('locationPort') as HTMLInputElement | null,
    addLocationClose: document.getElementById('addLocationClose') as HTMLButtonElement | null,
    confirmAddLocation: document.getElementById('confirmAddLocation') as HTMLButtonElement | null,
    remoteLocationsContainer: document.getElementById('remoteLocationsContainer'),
    // Local devices section
    localDevicesSection: document.getElementById('localDevicesSection'),
    localDevicesHeader: document.getElementById('localDevicesHeader'),
    localDevicesBody: document.getElementById('localDevicesBody')
  };
  
  devLog('window.roku available:', !!window.roku);
  devLog('Elements found:', {
    scanBtn: !!elements.scanBtn,
    deviceList: !!elements.deviceList,
    manualIp: !!elements.manualIp,
    manualConnectBtn: !!elements.manualConnectBtn,
    addLocationBtn: !!elements.addLocationBtn
  });
  
  if (!window.roku) {
    rendererError('window.roku is not available! Preload might have failed.');
    return;
  }

  // Hydrate the in-memory developer-password cache from the encrypted store
  // (and migrate the legacy `localStorage["roku-dev-passwords"]` blob on first
  // run). MUST complete before device panels mount — `password-auth.ts`
  // auto-fires `verifyPassword()` synchronously off `getStoredPassword()`,
  // and that read returns `''` until this resolves.
  await hydrateSecretCache();

  await loadPersistedAppSettings();
  // loadPersistedAppSettings() applies the persisted locale (setLocale) — the earlier
  // applyI18n(document) ran before that, so re-drive the static shell now that the
  // active locale is settled (a no-op when the resolved locale is English).
  applyI18n(document);
  resetPostStartupSidebarSessionState();

  setupSidebarTitlebarToggle();
  setupSidebarPeek();
  mountFloatingRemote();
  syncFloatingRemoteToggleButtons();
  setupNetworkInspectorListeners();

  // The shared bus performs `loadPersistedAppSettings()` once and fans out to
  // every subscriber, so the global shell and each device-metrics panel no
  // longer race on N parallel reloads.
  let wasRememberEnabledBeforeUpdate = REMEMBER_SIDEBAR_TOGGLE;
  onAppSettingsChanged(() => {
    rememberedDevices.reset();
    cancelPostStartupSidebarGraceTimer();
    refreshAllNetworkTabVisibility();
    updateTryDemoAppButtonVisibility();
    if (!REMEMBER_SIDEBAR_TOGGLE) {
      postStartupSidebarDecisionComplete = true;
      sidebarSessionKeepExpandedOverride = false;
      userToggledSidebarDuringStartup = false;
      startupSidebarStickySuppress = false;
    } else if (!wasRememberEnabledBeforeUpdate) {
      // Auto Hide SideBar just turned ON. Re-open the "startup" decision window so
      // handleRememberSidebarPostStartup can apply the persisted collapsed state —
      // otherwise the pre-decision override in syncPrimarySidebarCollapsedUI keeps
      // the sidebar forced-expanded forever in this session.
      resetPostStartupSidebarSessionState();
      handleRememberSidebarPostStartup();
    }
    wasRememberEnabledBeforeUpdate = REMEMBER_SIDEBAR_TOGGLE;
    syncPrimarySidebarCollapsedUI();
    stopConnectionMonitoring();
    startConnectionMonitoring();
  });

  // Set up local devices section toggle
  if (elements.localDevicesHeader && elements.localDevicesSection) {
    const localDevicesSection = elements.localDevicesSection;
    elements.localDevicesHeader.addEventListener('click', (e) => {
      // Don't toggle if clicking the scan button
      const t = e.target;
      if (t instanceof Element && t.closest('.location-action-btn')) return;
      
      localDevicesSection.classList.toggle('collapsed');
      
      // Remember collapsed state
      if (!state.collapsedLocations) state.collapsedLocations = new Set();
      if (localDevicesSection.classList.contains('collapsed')) {
        state.collapsedLocations.add('local');
      } else {
        state.collapsedLocations.delete('local');
      }
    });
    
    // Restore collapsed state
    if (state.collapsedLocations && state.collapsedLocations.has('local')) {
      localDevicesSection.classList.add('collapsed');
    }
  }
  
  // Set up event listeners
  if (elements.scanBtn) {
    // Sidebar "Local Devices" Scan button: scans the local network only.
    // Each remote location card has its own per-location refresh button.
    elements.scanBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      void runLocalOnlyUserScan();
    });
  }
  if (elements.titlebarScanBtn) {
    // Title-bar Scan button is only visible when the sidebar is collapsed
    // (see `body.sidebar-collapsed .titlebar-scan-btn` in index.html). With
    // the sidebar hidden the user can't reach the per-section Scan/Refresh
    // buttons, so this button scans everything: local + every remote location.
    elements.titlebarScanBtn.addEventListener('click', () => {
      void runFullUserScan();
    });
  }
  const tryDemoAppBtn = document.getElementById('titlebarTryDemoAppBtn');
  if (tryDemoAppBtn) {
    tryDemoAppBtn.addEventListener('click', () => {
      openTryDemoAppModal({
        initialDevices: buildTryDemoAppDeviceOptions(),
        rescan: buildTryDemoAppDeviceOptions,
        onLaunched: (device) => connectAndOpenConsoleForTryDemoAppDevice(device.id),
        opener: tryDemoAppBtn
      });
    });
  }
  // Settings window's "Demo App" button (shown when the titlebar button is toggled off) relays
  // through main to open the same picker here — the titlebar button itself may be hidden, so
  // this is the only way to reach it in that state.
  if (typeof window.roku.onDemoAppOpenRequested === 'function') {
    window.roku.onDemoAppOpenRequested(() => {
      openTryDemoAppModal({
        initialDevices: buildTryDemoAppDeviceOptions(),
        rescan: buildTryDemoAppDeviceOptions,
        onLaunched: (device) => connectAndOpenConsoleForTryDemoAppDevice(device.id)
      });
    });
  }
  if (elements.manualConnectBtn) {
    elements.manualConnectBtn.addEventListener('click', manualConnect);
  }
  if (elements.manualIp) {
    elements.manualIp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') manualConnect();
    });
  }
  
  // Set up remote location modal
  setupRemoteLocationModal();
  
  startupLocalScanComplete = false;
  startupRemoteScanComplete = false;
  autoConnectLastDeviceAttempted = false;
  rememberedDevices.reset();

  // Start fresh - clear any cached devices
  localStorage.removeItem('roku-devices');
  state.devices.clear();
  renderDeviceList();
  updateTabBarVisibility();
  
  // Load Remote Locations AFTER initial render (non-blocking)
  setTimeout(() => {
    loadRemoteLocations()
      .then(() => {
        renderRemoteLocations();
        if (state.remoteLocations.size === 0) {
          startupRemoteScanComplete = true;
          void onStartupScansReady();
        }
        // Refresh Remote Locations after a short delay
        setTimeout(refreshAllRemoteLocations, 500);
      })
      .catch((e) => {
        rendererError('Failed to load Remote Locations:', e);
        startupRemoteScanComplete = true;
        void onStartupScansReady();
      });
  }, 50);
  
  // Auto-scan on startup - start immediately
  const initialDelay = 50;
  devLog('Scheduling auto-scan in', initialDelay, 'ms...');
  
  setTimeout(() => {
    devLog('Starting auto-scan...');
    startScan().then(() => {
      devLog('Auto-scan complete, found', state.devices.size, 'device(s)');
    }).catch(err => {
      rendererError('Auto-scan failed:', err);
    });
  }, initialDelay);
  
  // Start periodic connection monitoring
  startConnectionMonitoring();
  wireDeviceConnectionSuspectListener();
  wireAutoScanTriggers();
  wireDeviceAnnouncements();
  wireDevCityAnimationPause();
  
  // BrightScript Fiddle: build a snapshot of currently discovered+connected devices and
  // push it to any open Fiddle window. The main menu's "Open Fiddle" action lands here.
  function buildFiddleDeviceSnapshot(): Array<{ id: string; ip: string; serial?: string; name: string; modelName?: string; isRemote: boolean; serverUrl?: string | null; password?: string; softwareVersion?: string }> {
    const out: Array<{ id: string; ip: string; serial?: string; name: string; modelName?: string; isRemote: boolean; serverUrl?: string | null; password?: string; softwareVersion?: string }> = [];
    const seen = new Set<string>();

    const pushDevice = (device: { ip?: string; deviceName?: string; friendlyModelName?: string; modelName?: string; serialNumber?: string; isRemote?: boolean; serverUrl?: string; developerEnabled?: boolean; kind?: string; softwareVersion?: string }) => {
      if (!device || !device.ip) return;
      // RCE devices are included here too (as of the serial-based dispatch fix in
      // bs-fiddle-handlers.ts / demo-app-handlers.ts) — `device.ip` is already the device's serial
      // for RCE (see normalizeRceDevice), and main process resolves it against the RCE device
      // registry before falling back to the physical-only sideloadChannel() path.
      // Fiddle sideloads a dev channel; a non-dev-enabled Roku will reject the
      // /plugin_install POST regardless of password. Filter those out at the
      // source so the dropdown only lists devices the user can actually run on.
      if (device.developerEnabled !== true) return;
      const id = getDeviceId(device);
      if (!id || seen.has(id)) return;
      seen.add(id);
      const password = device.serialNumber ? getStoredPassword(device.serialNumber) : '';
      out.push({
        id,
        ip: device.ip,
        serial: device.serialNumber,
        softwareVersion: device.softwareVersion,
        name: device.deviceName || device.friendlyModelName || device.modelName || 'Roku',
        modelName: device.modelName || device.friendlyModelName,
        isRemote: !!device.isRemote,
        serverUrl: device.serverUrl || null,
        password
      });
    };

    // Local devices discovered over the LAN.
    for (const device of state.devices.values()) pushDevice(device);
    // Remote devices live under each remote location — they're NOT in
    // state.devices.
    for (const location of state.remoteLocations.values()) {
      if (!location || !location.devices) continue;
      for (const device of location.devices.values()) pushDevice(device);
    }

    return out;
  }

  // "Try Demo App" (titlebar button): same underlying device snapshot as
  // Fiddle, reshaped into the modal's {id, label} + sideload-descriptor shape.
  function buildTryDemoAppDeviceOptions(): TryDemoAppDeviceOption[] {
    return buildFiddleDeviceSnapshot().map((d) => ({
      id: d.id,
      label: d.modelName ? `${d.name} (${d.modelName})` : d.name,
      ip: d.ip,
      serial: d.serial,
      isRemote: d.isRemote,
      serverUrl: d.serverUrl,
      password: d.password,
      softwareVersion: d.softwareVersion
    }));
  }

  // "Try Demo App": after a successful sideload, bring the target device's tab up (opening
  // one if it wasn't already), switch to it, and connect its Console — same idempotent
  // connectDevice/connectRemoteDevice + panel.connectTelnet() pattern as
  // registerRelayAutoConnect() and applyScriptToDevice(), so a device that wasn't open in RDS
  // shows up connected with its console live right after the demo channel launches. Unlike the
  // relay's silent background auto-connect, this one action is explicit and single-device, so
  // `activate: true` brings the tab into view — otherwise a device whose tab was already open
  // but not the active one would launch the demo with no visible result at all. The success
  // toast fires from here (not try-demo-app-modal.ts) so it can carry that now-active panel as
  // its device header — the modal itself only knows the launch succeeded, not which tab/panel
  // that resolves to.
  function connectAndOpenConsoleForTryDemoAppDevice(id: string): void {
    for (const device of state.devices.values()) {
      if (getDeviceId(device) === id) {
        const tabId = ensureDeviceConnectedWithConsole(device.ip, { fallbackDevice: device, activate: true });
        showToast(S.tryDemoApp.toastSuccess, 'success', undefined, document.getElementById(tabId));
        return;
      }
    }
    for (const [locationId, location] of state.remoteLocations) {
      if (!location || !location.devices) continue;
      for (const device of location.devices.values()) {
        if (getDeviceId(device) === id) {
          const tabId = ensureDeviceConnectedWithConsole(device.ip, {
            isRemote: true,
            locationId,
            fallbackDevice: device,
            activate: true
          });
          showToast(S.tryDemoApp.toastSuccess, 'success', undefined, document.getElementById(tabId));
          return;
        }
      }
    }
  }

  // "Apply to Device" (from the View & Manage Action Scripts window): show a device picker, then
  // connect/activate the chosen device, switch to its Action Scripts section, and load the script.
  function buildApplyDeviceOptions(): Array<{ id: string; label: string }> {
    const out: Array<{ id: string; label: string }> = [];
    const seen = new Set<string>();
    const PRIVACY_IP_MASK = '•••.•••.•••.•••';
    const push = (device: { ip?: string; deviceName?: string; friendlyModelName?: string; modelName?: string; serialNumber?: string }, isRemote: boolean): void => {
      if (!device || !device.ip) return;
      const id = getDeviceId(device);
      if (!id || seen.has(id)) return;
      seen.add(id);
      const name = device.deviceName || device.friendlyModelName || device.modelName || 'Roku';
      const ip = privacyModeEnabled ? PRIVACY_IP_MASK : device.ip;
      out.push({ id, label: `${isRemote ? '☁ ' : ''}${name} (${ip})` });
    };
    for (const device of state.devices.values()) push(device, false);
    for (const location of state.remoteLocations.values()) {
      if (!location || !location.devices) continue;
      for (const device of location.devices.values()) push(device, true);
    }
    return out;
  }

  function applyScriptToDevice(id: string, json: string): void {
    let tabId: string | null = null;
    for (const device of state.devices.values()) {
      if (getDeviceId(device) === id) {
        connectDevice(device);
        tabId = `tab-${device.ip.replace(/\./g, '-')}`;
        break;
      }
    }
    if (!tabId) {
      for (const [locationId, location] of state.remoteLocations) {
        if (!location || !location.devices) continue;
        for (const device of location.devices.values()) {
          if (getDeviceId(device) === id) {
            connectRemoteDevice(device, locationId);
            tabId = `tab-remote-${locationId}-${device.ip.replace(/\./g, '-')}`;
            break;
          }
        }
        if (tabId) break;
      }
    }
    if (!tabId) return;
    const panel = document.getElementById(tabId);
    if (!(panel instanceof HTMLElement)) return;
    // connectDevice/connectRemoteDevice already activated the tab; switch its inner section to
    // Action Scripts, then hand the JSON to that panel's per-panel load-into-builder listener.
    (panel.querySelector('.inner-tab[data-inner-tab="actionscripts"]') as HTMLElement | null)?.click();
    panel.dispatchEvent(new CustomEvent('action-script-load-into-builder', { detail: { json } }));
  }

  // The "View and Manage Action Scripts" window shows its own device picker but owns no device state:
  // serve its list requests here (optionally running a fresh scan first), and reply over the relay.
  if (typeof window.roku.onRequestApplyDeviceOptions === 'function') {
    window.roku.onRequestApplyDeviceOptions(async ({ reqId, rescan }) => {
      if (rescan && !state.isScanning) {
        try {
          await runFullUserScan();
        } catch (err) {
          rendererError('[ApplyToDevice] rescan failed:', err);
        }
      }
      try {
        window.roku.provideApplyDeviceOptions({ reqId, options: buildApplyDeviceOptions() });
      } catch {
        /* ignore */
      }
    });
  }
  // The picker (over in the viewer window) chose a device — connect/activate it here and load the script.
  if (typeof window.roku.onApplyActionScriptOnMain === 'function') {
    window.roku.onApplyActionScriptOnMain(({ deviceId, json }) => {
      if (typeof deviceId === 'string' && typeof json === 'string') applyScriptToDevice(deviceId, json);
    });
  }

  if (typeof window.roku.onOpenFiddleRequested === 'function') {
    window.roku.onOpenFiddleRequested(() => {
      // Opening Fiddle from the File menu should always default the dropdown
      // to "Select a device" — auto-preselection is reserved for the
      // per-device "Open Fiddle" button in the Developer Queries panel
      // (see __rdsOpenFiddleForDevice below).
      const devices = buildFiddleDeviceSnapshot();
      window.roku.openFiddle({ devices, initialDeviceId: null });
    });
  }
  if (typeof window.roku.onOpenPackagerRequested === 'function') {
    window.roku.onOpenPackagerRequested(() => {
      window.roku.openPackager({ devices: buildFiddleDeviceSnapshot(), initialDeviceId: null });
    });
  }
  // Dev App card key button → Packager window with that device preselected (local devices only).
  window.__rdsOpenPackagerForDevice = (ip) => {
    if (typeof window.roku.openPackager !== 'function') return;
    const devices = buildFiddleDeviceSnapshot();
    const match = devices.find((d) => d.ip === ip && !d.isRemote);
    window.roku.openPackager({ devices, initialDeviceId: match ? match.id : null });
  };
  if (typeof window.roku.onFiddleRefreshRequested === 'function') {
    window.roku.onFiddleRefreshRequested(async () => {
      // Fire a real network + relay rescan (same entry point as the titlebar
      // Scan button), then push the refreshed device list to the Fiddle window.
      try { window.roku.pushFiddleScanStatus({ scanning: true }); } catch { /* ignore */ }
      try {
        await runFullUserScan();
      } catch (err) {
        rendererError('[Fiddle] refresh scan failed:', err);
      } finally {
        try {
          window.roku.pushFiddleDevices({ devices: buildFiddleDeviceSnapshot() });
        } catch { /* ignore */ }
        try { window.roku.pushFiddleScanStatus({ scanning: false }); } catch { /* ignore */ }
      }
    });
  }
  if (typeof window.roku.onFiddleClearPasswordRequested === 'function') {
    window.roku.onFiddleClearPasswordRequested((payload: { deviceId: string }) => {
      if (!payload || !payload.deviceId) return;
      // Walk the same device pools Fiddle's snapshot draws from (local + remote)
      // so we can wipe the stored password regardless of where the device lives.
      const allDevices: Array<{ ip?: string; serialNumber?: string }> = [
        ...Array.from(state.devices.values()),
        ...Array.from(state.remoteLocations.values()).flatMap((loc: { devices?: Map<string, unknown> }) =>
          loc && loc.devices ? (Array.from(loc.devices.values()) as Array<{ ip?: string; serialNumber?: string }>) : []
        )
      ];
      const device = allDevices.find((d) => getDeviceId(d) === payload.deviceId);
      if (!device) return;
      const key = device.serialNumber || device.ip;
      if (!key) return;
      try {
        removePassword(key);
      } catch (err) {
        rendererError('[Fiddle] removePassword failed:', err);
      }
      // Re-push so the Fiddle window sees the now-empty password on its snapshot
      // and prompts the user on the next Run / Stop.
      try {
        if (typeof window.roku.pushFiddleDevices === 'function') {
          window.roku.pushFiddleDevices({ devices: buildFiddleDeviceSnapshot() });
        }
      } catch { /* ignore */ }
    });
  }
  // Push on any device-list change. `renderDeviceList()` itself calls into this.
  (window as unknown as { __rdsFiddlePushDevices?: () => void }).__rdsFiddlePushDevices = () => {
    try {
      if (typeof window.roku.pushFiddleDevices === 'function') {
        window.roku.pushFiddleDevices({ devices: buildFiddleDeviceSnapshot() });
      }
    } catch {
      /* ignore */
    }
  };

  /**
   * Open a Fiddle window with a specific device preselected. Used by the
   * "Open Fiddle" button in the Developer Queries card — when the user
   * launches Fiddle from a device panel, the expectation is that the
   * originating device is already picked in the dropdown.
   *
   * Resolves the device identity by IP (and optionally `isRemote`/`serverUrl`
   * for remote devices that share LAN IP space with a local device). If the
   * device can't be matched to the current Fiddle-eligible snapshot (e.g.
   * developer mode was disabled between the panel loading and the click),
   * falls back to opening Fiddle with no preselection.
   */
  (window as unknown as {
    __rdsOpenFiddleForDevice?: (locator: { ip: string; isRemote?: boolean; serverUrl?: string | null }) => void;
  }).__rdsOpenFiddleForDevice = (locator) => {
    try {
      if (typeof window.roku.openFiddle !== 'function') return;
      const devices = buildFiddleDeviceSnapshot();
      let initialDeviceId: string | null = null;
      if (locator && typeof locator.ip === 'string') {
        const wantRemote = !!locator.isRemote;
        const wantServer = locator.serverUrl || null;
        const match = devices.find((d) => {
          if (d.ip !== locator.ip) return false;
          if (d.isRemote !== wantRemote) return false;
          if (wantRemote && wantServer && d.serverUrl && d.serverUrl !== wantServer) return false;
          return true;
        }) || devices.find((d) => d.ip === locator.ip) || null;
        initialDeviceId = match ? match.id : null;
      }
      window.roku.openFiddle({ devices, initialDeviceId });
    } catch (err) {
      rendererWarn('[Fiddle] __rdsOpenFiddleForDevice failed:', err);
    }
  };

  // View Logs button (shown when File > Debug Logging is enabled)
  const viewLogsBtn = document.getElementById('viewLogsBtn');
  if (viewLogsBtn) {
    const viewLogsBtnEl = viewLogsBtn;
    function setViewLogsVisibility(enabled) {
      viewLogsBtnEl.style.display = enabled ? 'flex' : 'none';
    }
    window.roku.isDebugEnabled().then(result => {
      setViewLogsVisibility(result.enabled);
    });
    window.roku.onDebugLoggingChanged(setViewLogsVisibility);
    viewLogsBtn.addEventListener('click', async () => {
      const openResult = await window.roku.openLogFile();
      if (!openResult.success) {
        showToast(S.app.couldNotOpenLogFile(openResult.error), 'error');
      }
    });
  }
  
  // Help modal functionality
  const helpModal = document.getElementById('helpModal');
  const helpModalClose = document.getElementById('helpModalClose');
  const helpOpeners = [document.getElementById('helpBtn'), document.getElementById('titlebarHelpBtn')].filter(
    (el): el is HTMLElement => el instanceof HTMLElement
  );

  if (helpOpeners.length > 0 && helpModal instanceof HTMLElement && helpModalClose instanceof HTMLElement) {
    const openHelp = (e: Event) => {
      const opener = e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
      openModalOverlayActiveFromOpener(helpModal, opener);
    };
    helpOpeners.forEach(btn => btn.addEventListener('click', openHelp));

    const closeHelpModal = () => {
      if (!helpModal.classList.contains('active')) return;
      closeModalWithOriginMotion(helpModal, () => {
        helpModal.classList.remove('active');
      });
    };

    helpModalClose.addEventListener('click', closeHelpModal);

    // Backdrop-click-to-close, gated on the press ALSO starting on the backdrop.
    // The naive `if (e.target === helpModal) close()` would dismiss the modal
    // when a drag that STARTED inside (e.g. on the search-bar resize handle)
    // releases out on the backdrop — the synthesized click's common ancestor is
    // the overlay. This shared helper latches the mousedown target and skips it.
    attachBackdropClickToClose(helpModal, closeHelpModal);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && helpModal.classList.contains('active')) {
        closeHelpModal();
      }
    });

    // Sidebar nav: click scrolls the matching section into view; the scroll
    // position then drives which nav item is highlighted. We use a plain scroll
    // listener (rAF-throttled) instead of IntersectionObserver because the
    // modal starts as `display: none` and IO with a hidden root can miss the
    // first batch of callbacks until something else nudges it.
    const helpNav = document.getElementById('helpNav');
    const helpContent = document.getElementById('helpContent');
    if (helpNav instanceof HTMLElement && helpContent instanceof HTMLElement) {
      const navItems = Array.from(helpNav.querySelectorAll<HTMLElement>('.help-nav-item'));
      const sections = navItems
        .map(btn => btn.dataset.target ? document.getElementById(btn.dataset.target) : null)
        .filter((el): el is HTMLElement => el instanceof HTMLElement);

      // In-header search across the whole guide. The guide is one scroll
      // container (#helpContent) with every section stacked, so the shared
      // simple find bar — the same engine used by ECP Query results and the
      // Network body panes — highlights matches across all sections and
      // navigates between them. Always visible in the header; Ctrl/Cmd+F
      // focuses it while the modal is open.
      const helpFindBarEl = buildFindBarElement(S.app.searchHelpGuide);
      helpFindBarEl.classList.add('find-bar-header');
      const helpHeader = helpModal.querySelector('.modal-header');
      if (helpHeader instanceof HTMLElement) helpHeader.insertBefore(helpFindBarEl, helpModalClose);
      else helpContent.insertAdjacentElement('beforebegin', helpFindBarEl);
      const helpFindBar = createFindBar({
        bodyEl: helpContent,
        barEl: helpFindBarEl,
        highlightId: 'help-find'
      });
      if (helpFindBar) {
        helpFindBar.setVisible(true);
        bindFindShortcut(helpModal, helpFindBar);
      }
      // Centered, drag-to-resize search box — same behavior as the ECP Query /
      // Network header search bars. Centered on the modal header between the
      // pinned title (left) and close button (right).
      if (helpHeader instanceof HTMLElement) {
        makeCenteredSearchResizable(helpFindBarEl, {
          storageKey: searchWidthKey('help', 'guide'),
          header: helpHeader,
          leftGroupSelector: '.modal-title',
          rightGroupSelector: '.modal-close',
          minWidthPx: 220,
          maxDefaultWidth: 380
        });
      }

      const setActive = (targetId: string | null) => {
        if (!targetId) return;
        for (const btn of navItems) {
          const on = btn.dataset.target === targetId;
          btn.classList.toggle('active', on);
          if (on && helpNav.scrollHeight > helpNav.clientHeight) {
            const top = btn.offsetTop;
            const bottom = top + btn.offsetHeight;
            const visibleTop = helpNav.scrollTop;
            const visibleBottom = visibleTop + helpNav.clientHeight;
            if (top < visibleTop) helpNav.scrollTop = top - 8;
            else if (bottom > visibleBottom) helpNav.scrollTop = bottom - helpNav.clientHeight + 8;
          }
        }
      };

      // Pick the section whose top is closest-to-but-not-past the trigger line
      // (a touch below the scroll container's top edge). Falls back to the
      // first section when the user is scrolled all the way up.
      const TRIGGER_OFFSET_PX = 24;
      const updateActiveFromScroll = () => {
        const containerTop = helpContent.getBoundingClientRect().top + TRIGGER_OFFSET_PX;
        // A short final section (Tips) can never reach the trigger line because the
        // container stops scrolling first — once we're at the bottom, the lowest
        // section is the one being read, so drop the trigger-line constraint.
        const atBottom = helpContent.scrollHeight > helpContent.clientHeight &&
          helpContent.scrollTop + helpContent.clientHeight >= helpContent.scrollHeight - 1;
        let bestId: string | null = null;
        let bestTop = -Infinity;
        for (const section of sections) {
          const top = section.getBoundingClientRect().top;
          if ((atBottom || top <= containerTop) && top > bestTop) {
            bestTop = top;
            bestId = section.id;
          }
        }
        if (!bestId && sections[0]) bestId = sections[0].id;
        if (bestId) setActive(bestId);
      };

      // Scroll-spy. Runs for hand scrolling AND for a nav click's smooth scroll:
      // during the latter it is what walks the highlight item by item from the
      // source entry to the destination, in step with the content. It is
      // deliberately not suppressed while a programmatic scroll is in flight —
      // an earlier suppression window was released by a fixed 800 ms timer,
      // which a long jump outlasted, so the walk only ever showed on the last
      // few entries before the destination. `onScrollActivity` feeds the
      // settle detection in scheduleFlashAfterScroll below.
      let scrollRaf = 0;
      let onScrollActivity: (() => void) | null = null;
      helpContent.addEventListener('scroll', () => {
        onScrollActivity?.();
        if (scrollRaf) return;
        scrollRaf = requestAnimationFrame(() => {
          scrollRaf = 0;
          updateActiveFromScroll();
        });
      });

      // Brief flash on the destination so the user can spot where they
      // landed. Toggling the class off → reflow → on lets repeated clicks on
      // the same nav entry retrigger the CSS animation. The flash duration
      // here matches the CSS keyframes (`helpSectionFlash` at 2.4s).
      const FLASH_MS = 2400;
      let flashTimer = 0;
      const flashSection = (section: HTMLElement) => {
        section.classList.remove('is-highlighted');
        void section.offsetWidth;
        section.classList.add('is-highlighted');
        if (flashTimer) window.clearTimeout(flashTimer);
        flashTimer = window.setTimeout(() => {
          section.classList.remove('is-highlighted');
          flashTimer = 0;
        }, FLASH_MS + 100);
      };

      // Smooth-scroll a section into view, then flash *after* the scroll
      // settles. Without this, long jumps would burn most of the flash
      // animation while the viewport is still in motion and the user
      // wouldn't see the highlight by the time they arrived.
      //
      // "Settled" means the native `scrollend` event (Chromium 114+, fully
      // supported in Electron 33) or, failing that, no `scroll` event for
      // SETTLE_QUIET_MS. The quiet timer is re-armed by every scroll event, so
      // it cannot fire mid-motion the way a fixed fallback did, and it still
      // covers the "already in view — no scroll happens" case where `scrollend`
      // never fires.
      let settleTimer = 0;
      let pendingScrollEnd: (() => void) | null = null;
      const scheduleFlashAfterScroll = (section: HTMLElement) => {
        const SETTLE_QUIET_MS = 200;
        const SETTLE_GRACE_MS = 60;

        const cancel = () => {
          if (pendingScrollEnd) {
            helpContent.removeEventListener('scrollend', pendingScrollEnd);
            pendingScrollEnd = null;
          }
          if (settleTimer) {
            window.clearTimeout(settleTimer);
            settleTimer = 0;
          }
          onScrollActivity = null;
        };
        cancel();

        const fire = () => {
          cancel();
          // The spy's pick can disagree with the clicked entry when the
          // destination's top never reaches the trigger line (the container
          // runs out of scroll first) — once we have landed, the user's choice
          // wins. Hand scrolling afterwards hands control back to the spy.
          setActive(section.id);
          flashSection(section);
        };
        const armSettleTimer = (ms: number) => {
          if (settleTimer) window.clearTimeout(settleTimer);
          settleTimer = window.setTimeout(fire, ms);
        };

        onScrollActivity = () => armSettleTimer(SETTLE_QUIET_MS);
        // Tiny grace window after `scrollend` lets the layout fully settle
        // before we kick off the animation.
        pendingScrollEnd = () => armSettleTimer(SETTLE_GRACE_MS);
        helpContent.addEventListener('scrollend', pendingScrollEnd, { once: true });
        armSettleTimer(SETTLE_QUIET_MS);
      };

      // Click delegation. `e.target` may be the SVG icon (an SVGElement, not
      // HTMLElement), so we walk up via Element.closest to find the button.
      helpNav.addEventListener('click', (e) => {
        const start = e.target instanceof Element ? e.target : null;
        const target = start?.closest<HTMLElement>('.help-nav-item');
        if (!target) return;
        const sectionId = target.dataset.target;
        if (!sectionId) return;
        const section = document.getElementById(sectionId);
        if (!section) return;
        // No immediate setActive here: the scroll-spy highlights each entry as
        // the content passes it, and scheduleFlashAfterScroll's settle step
        // pins the clicked entry once the scroll has landed.
        section.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
        scheduleFlashAfterScroll(section);
      });

      // Reset to the first section every time the modal opens so the user
      // always lands on a predictable starting point.
      const resetToTop = () => {
        helpFindBar?.clear();
        helpContent.scrollTop = 0;
        if (navItems[0]?.dataset.target) setActive(navItems[0].dataset.target);
      };
      helpOpeners.forEach(btn => btn.addEventListener('click', resetToTop));
    }
  }
  
  // Dev Mode Instructions modal functionality
  const devModeModal = document.getElementById('devModeModal');
  const devModeModalClose = document.getElementById('devModeModalClose');
  
  if (devModeModal instanceof HTMLElement && devModeModalClose instanceof HTMLElement) {
    const closeDevModeModal = () => {
      if (!devModeModal.classList.contains('active')) return;
      closeModalWithOriginMotion(devModeModal, () => {
        devModeModal.classList.remove('active');
      });
    };

    devModeModalClose.addEventListener('click', closeDevModeModal);

    attachBackdropClickToClose(devModeModal, closeDevModeModal);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && devModeModal.classList.contains('active')) {
        closeDevModeModal();
      }
    });
  }

  // ECP / Control by Mobile Apps Instructions modal
  const ecpModeModal = document.getElementById('ecpModeModal');
  const ecpModeModalClose = document.getElementById('ecpModeModalClose');
  if (ecpModeModal instanceof HTMLElement && ecpModeModalClose instanceof HTMLElement) {
    const closeEcpModeModal = () => {
      if (!ecpModeModal.classList.contains('active')) return;
      closeModalWithOriginMotion(ecpModeModal, () => {
        ecpModeModal.classList.remove('active');
      });
    };

    ecpModeModalClose.addEventListener('click', closeEcpModeModal);
    attachBackdropClickToClose(ecpModeModal, closeEcpModeModal);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && ecpModeModal.classList.contains('active')) {
        closeEcpModeModal();
      }
    });
  }
  
  devLog('Roku Dev Studio initialized');
}

// ============================================
// Dev Mode Warning Functions (Global Scope)
// ============================================

// Show the Dev Mode Instructions modal (global scope for onclick)
window.showDevModeInstructions = function (opener?: HTMLElement) {
  const modal = document.getElementById('devModeModal');
  if (modal instanceof HTMLElement) {
    openModalOverlayActiveFromOpener(modal, opener ?? null);
  }
};

// Show the ECP / Control by Mobile Apps Instructions modal
window.showEcpModeInstructions = function (opener?: HTMLElement) {
  const modal = document.getElementById('ecpModeModal');
  if (modal instanceof HTMLElement) {
    openModalOverlayActiveFromOpener(modal, opener ?? null);
  }
};

// Event delegation for dev mode warning buttons (works with cloned template content)
document.addEventListener('click', function (e) {
  const t = e.target;
  if (!(t instanceof Element)) return;
  const btn = t.closest('.dev-mode-warning-btn');
  if (btn) {
    e.preventDefault();
    window.showDevModeInstructions?.(btn instanceof HTMLElement ? btn : undefined);
  }
  const ecpBtn = t.closest('.ecp-mode-warning-btn');
  if (ecpBtn) {
    e.preventDefault();
    window.showEcpModeInstructions?.(ecpBtn instanceof HTMLElement ? ecpBtn : undefined);
  }
});

// Update dev mode warnings for a device panel
function updateDevModeWarnings(panel, isDeveloperEnabled) {
  const warnings = panel.querySelectorAll('.dev-mode-warning');
  warnings.forEach(warning => {
    if (isDeveloperEnabled) {
      warning.classList.remove('visible');
    } else {
      warning.classList.add('visible');
    }
  });
  // The Developer Queries "Open Fiddle" button only makes sense when the
  // device is dev-enabled (Fiddle can't sideload anywhere else, and the
  // Fiddle dropdown explicitly filters non-dev devices out). Hide it
  // alongside toggling the warning so the card header stays consistent.
  const fiddleBtns = panel.querySelectorAll('.open-fiddle-btn, .open-packager-btn');
  fiddleBtns.forEach(btn => {
    (btn as HTMLElement).hidden = !isDeveloperEnabled;
  });
}

// ECP mode: one of Disabled, Limited, Permissive, Enabled (backend normalizes; renderer treats unknown as Disabled)
function getEcpMode(device) {
  const mode = (device && device.ecpSettingMode != null) ? String(device.ecpSettingMode).trim() : '';
  const lower = mode.toLowerCase();
  if (lower === 'disabled') return 'Disabled';
  if (lower === 'limited') return 'Limited';
  if (lower === 'permissive') return 'Permissive';
  if (lower === 'enabled') return 'Enabled';
  return 'Disabled';
}

/**
 * Sidebar device-card Dev/ECP badges — shared by `createDeviceCard`/`createRemoteDeviceCard`/
 * `createRceDeviceCard` (previously three near-identical copies) for both the card's initial HTML
 * and its `deviceEnrichmentListeners` patch callback. Gated on `ecpSettingMode != null` (not just
 * `getEcpMode`'s own "unknown treated as Disabled" default) so a not-yet-enriched card shows no
 * badge instead of a wrong "Remote Off" one — same guard `createRceDeviceCard` already used, now
 * applied to all three.
 */
function renderDeviceCardBadges(device): string {
  const devBadge = device.developerEnabled === true
    ? `<span class="dev-badge enabled">${icon('wrench', 'icon-xs')} ${S.app.devBadge}</span>`
    : '';
  const ecpMode = device.ecpSettingMode != null ? getEcpMode(device) : null;
  const ecpBadge = ecpMode === 'Disabled'
    ? `<span class="ecp-badge" title="${S.app.ecpBadgeDisabledTitle}">${icon('tv', 'icon-xs')} ${S.app.remoteOff}</span>`
    : ecpMode === 'Limited'
      ? `<span class="ecp-badge ecp-badge-limited" title="${S.app.ecpBadgeLimitedTitle}">${icon('tv', 'icon-xs')} ${S.app.ecpLimited}</span>`
      : '';
  return `${ecpBadge}${devBadge}`;
}

function canSendText(device) {
  const m = getEcpMode(device);
  return m === 'Limited' || m === 'Permissive' || m === 'Enabled';
}

function canLaunchApps(device) {
  const m = getEcpMode(device);
  return m === 'Limited' || m === 'Permissive' || m === 'Enabled';
}

function canQueryActiveApp(device) {
  const m = getEcpMode(device);
  return m === 'Limited' || m === 'Permissive' || m === 'Enabled';
}

function canUseFullRemoteKeypress(device) {
  const m = getEcpMode(device);
  return m === 'Permissive' || m === 'Enabled';
}

// True when full remote (keypress, etc.) is available. Kept for backward compatibility.
function isEcpEnabled(device) {
  return canUseFullRemoteKeypress(device);
}

// Permissive mode accepts commands only from same subnet; device.sameSubnet is set by main when fetching device info.
function isPermissiveSameSubnet(device) {
  if (getEcpMode(device) !== 'Permissive') return true;
  return device.sameSubnet === true;
}

// Update ECP / Control by Mobile Apps warnings for a device panel (mode-aware messages and visibility)
function updateEcpWarnings(panel, device) {
  const mode = getEcpMode(device);
  const warnings = panel.querySelectorAll('.ecp-mode-warning');
  const showSubnetWarning = mode === 'Permissive' && device.sameSubnet === false;
  warnings.forEach(warning => {
    const titleEl = warning.querySelector('.ecp-mode-warning-title');
    const descEl = warning.querySelector('.ecp-mode-warning-desc');
    const subnetNote = warning.querySelector('.ecp-mode-subnet-note');
    if (mode === 'Disabled') {
      warning.classList.add('visible');
      warning.dataset.ecpVariant = 'disabled';
      if (titleEl) titleEl.textContent = S.app.ecpWarnDisabledTitle;
      if (descEl) setSafeHTML(descEl, S.app.ecpWarnDisabledDesc);
      if (subnetNote) subnetNote.classList.remove('visible');
    } else if (mode === 'Limited') {
      warning.classList.add('visible');
      warning.dataset.ecpVariant = 'limited';
      if (titleEl) titleEl.textContent = S.app.ecpWarnLimitedTitle;
      if (descEl) setSafeHTML(descEl, S.app.ecpWarnLimitedDesc);
      if (subnetNote) subnetNote.classList.remove('visible');
    } else if (mode === 'Permissive' || mode === 'Enabled') {
      if (showSubnetWarning) {
        warning.classList.add('visible');
        warning.dataset.ecpVariant = 'subnet';
        if (titleEl) titleEl.textContent = S.app.ecpWarnSubnetTitle;
        if (descEl) descEl.textContent = S.app.ecpWarnSubnetDesc;
        if (subnetNote) subnetNote.classList.add('visible');
      } else {
        warning.classList.remove('visible');
        if (subnetNote) subnetNote.classList.remove('visible');
      }
    } else {
      warning.classList.remove('visible');
      if (subnetNote) subnetNote.classList.remove('visible');
    }
  });
  panel.dataset.ecpMode = mode;
}

// ============================================
// Integration Guide Functions (Global Scope)
// ============================================

// Open the integration guide modal (if present)
window.toggleIntegrationGuide = function () {
  const modal = document.getElementById('integrationGuideModal');
  if (modal instanceof HTMLElement) {
    openModalOverlayActiveFromOpener(modal, null, () => {
      modal.setAttribute('aria-hidden', 'false');
    });
  }
};

// Save TrackerTask.xml file
window.saveTrackerTask = async function() {
  try {
    // Request the TrackerTask content from main process
    const result = await window.roku.saveTrackerTask();
    if (result.success) {
      showToast(S.app.trackerTaskSaved, 'success', undefined, undefined, result.filePath);
    } else {
      showToast(S.app.failedToSaveTrackerTask + ' ' + (result.error || S.app.unknownError), 'error');
    }
  } catch (err) {
    rendererError('Error saving TrackerTask:', err);
    showToast(S.app.errorSavingTrackerTask + ' ' + errMessage(err), 'error');
  }
};

// Copy integration information to clipboard
window.copyTrackerTaskInfo = function() {
  const integrationInfo = `
=== App Connector Integration Guide ===

1. ADD TO YOUR MainScene.xml INTERFACE:
----------------------------------------
<component name="MainScene" extends="Scene">
    <interface>
        <!-- Required for App Connector -->
        <function name="GetExternalControlFunctions" />
        <function name="ExecuteFunction" />
    </interface>
    <script type="text/brightscript" uri="MainScene.brs" />
</component>

2. IMPLEMENT GetExternalControlFunctions IN MainScene.brs:
----------------------------------------------------------
Function GetExternalControlFunctions(args) as Object
    return [
        {
            name: "YourFunctionName",
            description: "Description of what it does",
            params: [
                { name: "paramName", type: "String" }
            ]
        }
    ]
End Function

3. IMPLEMENT ExecuteFunction IN MainScene.brs:
----------------------------------------------
Function ExecuteFunction(functionName as String, params as Object) as Object
    result = invalid

    if functionName = "YourFunctionName" then
        result = YourFunctionName(params[0])
    end if

    return result
End Function

4. SUPPORTED PARAMETER TYPES:
-----------------------------
Boolean, Integer, LongInteger, Float, Double, String, 
roAssociativeArray, roArray, roList

5. INITIALIZE TrackerTask IN MainScene.brs init():
--------------------------------------------------
Sub init()
    ' Initialize TrackerTask for App Connector
    m.trackerTask = CreateObject("roSGNode", "TrackerTask")
    m.trackerTask.control = "run"

    ' Your other initialization code...
End Sub

=== End of Integration Guide ===
`.trim();

  navigator.clipboard.writeText(integrationInfo).then(() => {
    showToast(S.app.integrationInfoCopied, 'success');
  }).catch(err => {
    rendererError('Failed to copy:', err);
    showToast(S.app.failedToCopyClipboard, 'error');
  });
};

// showToast is now imported from modules/utils/ui.js

/**
 * Mirror the webContents zoom factor into the `--app-zoom` CSS variable on
 * `:root`. The frameless title bar's CSS uses this to inverse-scale itself
 * (via `max(base, calc(base / var(--app-zoom)))`) and stay at a constant
 * screen-pixel size even as the renderer zoom shrinks — otherwise the
 * macOS-drawn traffic lights (and the Win/Linux custom titlebar controls)
 * collide with the content below. Source side: `apps/roku-dev-studio/main.ts`
 * `applyZoomFactor` + the `did-finish-load` initial broadcast.
 *
 * Also drives the title-bar zoom indicator (`-` / `100%` / `+`) — the
 * indicator is the single subscriber that knows the current factor, so it
 * updates its label and toggles its visibility off when factor === 1.
 */
function subscribeToAppZoom() {
  const shell = window.rdsShell;
  if (!shell || typeof shell.onAppZoomChanged !== 'function') return;

  const zoomGroupEl = document.getElementById('titlebarZoom');
  const zoomLabelEl = document.getElementById('titlebarZoomLabel');
  const zoomInEl = document.getElementById('titlebarZoomIn');
  const zoomOutEl = document.getElementById('titlebarZoomOut');
  const hamburgerZoomPctEl = document.getElementById('titlebarHamburgerZoomPct');

  // 1px tolerance vs 1.0 — `Number.isFinite` rules out NaN/±Infinity from
  // a malformed IPC payload, and the epsilon hides the indicator after a
  // round-trip through `setZoomFactor` (which can reply with 0.9999...).
  const isAtDefaultZoom = (factor: number): boolean => Math.abs(factor - 1) < 0.005;

  if (zoomInEl && typeof shell.zoomIn === 'function') {
    zoomInEl.addEventListener('click', () => shell.zoomIn?.());
  }
  if (zoomOutEl && typeof shell.zoomOut === 'function') {
    zoomOutEl.addEventListener('click', () => shell.zoomOut?.());
  }
  if (zoomLabelEl && typeof shell.zoomReset === 'function') {
    // Clicking the percentage resets to 100% — natural counterpart to the
    // ± buttons. The indicator hides itself on the resulting broadcast.
    zoomLabelEl.addEventListener('click', () => shell.zoomReset?.());
  }

  shell.onAppZoomChanged((factor: number) => {
    const safe = Number.isFinite(factor) && factor > 0 ? factor : 1;
    document.documentElement.style.setProperty('--app-zoom', String(safe));
    if (zoomGroupEl) {
      if (isAtDefaultZoom(safe)) {
        zoomGroupEl.setAttribute('hidden', '');
      } else {
        zoomGroupEl.removeAttribute('hidden');
      }
    }
    if (zoomLabelEl) {
      zoomLabelEl.textContent = `${Math.round(safe * 100)}%`;
    }
    if (hamburgerZoomPctEl) {
      hamburgerZoomPctEl.textContent = `${Math.round(safe * 100)}%`;
    }
  });
}

// --- Debug-stop cross-tab alerts (Phase 1) ---------------------------------
// When a debugged app halts on ANY device, draw attention even if the user is on a
// different device tab or a non-Console section: a persistent dot on the device tab
// (blinks briefly, then steady), a pulse on that panel's Console section button, a
// hover-tooltip line, and a clickable toast that jumps straight to that device's
// Console. Suppressed when the user is already watching that device's Console.

/** Compact "File.brs:42" from a stop snapshot's top stack frame (basename only). */
function debugStopLocation(d: { stackFrames?: unknown }): string {
  const frames = Array.isArray(d.stackFrames) ? d.stackFrames : [];
  const top = (frames[0] ?? {}) as Record<string, unknown>;
  const rawFile = String(top.filePath ?? top.fileName ?? top.file ?? top.path ?? '');
  const file = rawFile.replace(/^pkg:\//i, '').split('/').pop() || '';
  const line = top.lineNumber ?? top.line;
  return file ? `${file}${line != null && line !== '' ? `:${line}` : ''}` : '';
}

/** Tab button for a device ip (ip is numeric/dots — safe inside a quoted attr selector). */
function deviceTabForIp(ip: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.tab-item[data-ip="${ip}"]`);
}

/** Mark a device tab as having an unseen debug stop: a dot (re-blinks each stop) + tooltip data. */
function markTabDebugStop(tab: HTMLElement, loc: string): void {
  tab.dataset.debugStop = loc || '1';
  tab.classList.add('tab-item--attn');
  let dot = tab.querySelector<HTMLElement>('.tab-attn-dot');
  if (!dot) {
    dot = document.createElement('span');
    dot.className = 'tab-attn-dot motion-keep';
    dot.setAttribute('aria-hidden', 'true');
    tab.insertBefore(dot, tab.firstChild);
  }
  // Re-trigger the finite blink (reflow so the animation restarts on a repeat stop).
  dot.classList.remove('tab-attn-dot--blink');
  void dot.offsetWidth;
  dot.classList.add('tab-attn-dot--blink');
}

/** Clear the unseen-stop indicators for a device panel (called when its Console is opened). */
function clearDebugStopForPanel(panel: HTMLElement): void {
  panel.querySelector('.inner-tab[data-inner-tab="telnet"]')?.classList.remove('inner-tab--attn');
  const tab = document.querySelector<HTMLElement>(`.tab-item[data-tab-id="${panel.id}"]`);
  if (tab) {
    delete tab.dataset.debugStop;
    tab.classList.remove('tab-item--attn');
    tab.querySelector('.tab-attn-dot')?.remove();
  }
}

/** Jump to a device's Console section (activate its tab, then open the telnet inner-tab). */
function focusDeviceConsole(tabId: string, runtime: 'brs' | 'ts' = 'brs'): void {
  activateTab(tabId);
  const panel = document.getElementById(tabId);
  (panel?.querySelector('.inner-tab[data-inner-tab="telnet"]') as HTMLElement | null)?.click();
  // Open the sidebar on the runtime that halted (telnet-debug-runtimes.ts listens).
  panel?.dispatchEvent(new CustomEvent(DEBUG_RUNTIME_FOCUS_EVENT, { detail: { runtime } }));
  // Pull the eye to where the halt data lands: pulse that runtime's Variables section header once.
  const varHeader = panel?.querySelector<HTMLElement>(runtime === 'ts' ? '[data-tsd-section-header="variables"]' : '[data-debug-section-header="variables"]');
  if (varHeader) {
    varHeader.classList.remove('telnet-debug-section-header--attn');
    void varHeader.offsetWidth; // reflow so the finite pulse restarts on a repeat stop
    varHeader.classList.add('telnet-debug-section-header--attn');
  }
}

function registerDebugStopAlerts(): void {
  const roku = (window as any).roku;
  if (!roku?.onDebuggerStopped) return;
  // Skip non-halt reasons; runtime errors also arrive here (reason RuntimeError), so we
  // don't separately listen to onDebuggerRuntimeError (that would double-fire per crash).
  const SKIP = new Set(['NormalExit', 'NotStopped', 'Undefined']);
  let lastAt = 0;
  let lastIp = '';
  // Returning to the window on a device whose Console is the active section acknowledges any
  // stop that landed while it was unfocused (its sidebar is already showing the halt).
  window.addEventListener('focus', () => {
    const tabId = state.activeTabId;
    const panel = tabId ? document.getElementById(tabId) : null;
    if (panel?.querySelector('.inner-tab[data-inner-tab="telnet"]')?.classList.contains('active')) {
      clearDebugStopForPanel(panel);
    }
  });
  roku.onDebuggerStopped((raw: unknown) => {
    const d = (raw ?? {}) as { ip?: string; reason?: string; stackFrames?: unknown };
    const ip = (d.ip || '').trim();
    if (!ip || (d.reason && SKIP.has(d.reason))) return;
    // De-dup a burst of stops from the same device (stepping / multi-event crash).
    const now = Date.now();
    if (ip === lastIp && now - lastAt < 500) return;
    lastAt = now;
    lastIp = ip;

    const tab = deviceTabForIp(ip);
    if (!tab) return;
    const tabId = tab.dataset.tabId || '';
    const panel = tabId ? document.getElementById(tabId) : null;
    const consoleBtn = panel?.querySelector('.inner-tab[data-inner-tab="telnet"]') ?? null;
    const consoleActive = !!consoleBtn?.classList.contains('active');
    // Suppress when the user is already watching this device's Console (active tab + focused) with the
    // BrightScript runtime tab showing (the sidebar pulses the BRS tab when TypeScript's is in front).
    if (state.activeTabId === tabId && consoleActive && document.hasFocus() && (panel?.dataset.debugActiveRuntime ?? 'brs') === 'brs') return;

    const isError = d.reason === 'RuntimeError' || d.reason === 'CaughtRuntimeError';
    const loc = debugStopLocation(d);
    const name = (tab.dataset.deviceName || tab.dataset.ip || ip).trim();

    markTabDebugStop(tab, loc);
    consoleBtn?.classList.add('inner-tab--attn');
    const msg = isError ? S.debugger.stoppedAlertError(name, loc) : S.debugger.stoppedAlert(name, loc);
    showToast(msg, isError ? 'error' : 'warning', tabId ? () => focusDeviceConsole(tabId, 'brs') : undefined, panel);
  });

  // The TypeScript runtime's analog: a Hermes pause (breakpoint, Pause, uncaught exception) while this
  // device's Console isn't what's on screen. Same suppression rule, same tab mark, same click target.
  if (!roku.onTsDebuggerState) return;
  const tsPaused = new Set<string>();
  roku.onTsDebuggerState((raw: unknown) => {
    const p = (raw ?? {}) as { ip?: string; isRemote?: boolean; serverUrl?: string | null; state?: string; callFrames?: Array<{ url?: string; line?: number; original?: { file: string; line: number } | null }> };
    const ip = (p.ip || '').trim();
    if (!ip) return;
    // Relay frames are tagged with their server; a local tab at the same private IP must not take them.
    const pausedKey = p.serverUrl ? `${p.serverUrl}|${ip}` : ip;
    const wasPaused = tsPaused.has(pausedKey);
    if (p.state === 'paused') tsPaused.add(pausedKey); else tsPaused.delete(pausedKey);
    if (p.state !== 'paused' || wasPaused) return;

    const tab = Array.from(document.querySelectorAll<HTMLElement>(`.tab-item[data-ip="${ip}"]`)).find((t) => {
      const panelEl = t.dataset.tabId ? document.getElementById(t.dataset.tabId) : null;
      return !!panelEl && debugEventTargetsDevice(p, { ip, isRemote: panelEl.dataset.isRemote === 'true', serverUrl: panelEl.dataset.serverUrl || null });
    }) ?? null;
    if (!tab) return;
    const tabId = tab.dataset.tabId || '';
    const panel = tabId ? document.getElementById(tabId) : null;
    const consoleBtn = panel?.querySelector('.inner-tab[data-inner-tab="telnet"]') ?? null;
    const consoleActive = !!consoleBtn?.classList.contains('active');
    if (state.activeTabId === tabId && consoleActive && document.hasFocus() && panel?.dataset.debugActiveRuntime === 'ts') return;

    const top = p.callFrames?.[0];
    const loc = top?.original
      ? `${top.original.file.split('/').pop() || top.original.file}:${top.original.line}`
      : top?.url ? `${top.url.split('/').pop() || top.url}${top.line ? `:${top.line}` : ''}` : '';
    const name = (tab.dataset.deviceName || tab.dataset.ip || ip).trim();
    markTabDebugStop(tab, loc);
    consoleBtn?.classList.add('inner-tab--attn');
    showToast(S.debugger.tsPausedAlert(name, loc), 'warning', tabId ? () => focusDeviceConsole(tabId, 'ts') : undefined, panel);
  });
}

// Start the app when DOM is ready
function runInit() {
  subscribeToAppZoom();
  registerMcpConnectFlow();
  registerRelayAutoConnect();
  registerDebugStopAlerts();
  // A password validated in the Sideload Relay setup (Settings' Setup Devices modal, or the
  // Device Info modal's relay row) is a shared device credential — update this window's cache
  // so the Dev App stops prompting for it, and refresh any already-open panel's Auth card
  // immediately rather than leaving it stale until the tab is closed and reopened.
  (window as any).roku?.onSecretsPasswordUpdated?.((serial: string, password: string) => {
    setCachedPassword(serial, password);
    notifyPanelsPasswordUpdated(serial, password);
  });
  // Same target list, edited from two windows (this one's Device Info modal, and Settings'
  // Setup Devices modal) — reflect a change made in Settings immediately if a Device Info
  // modal happens to be open here, instead of only picking it up on next open.
  (window as any).roku?.onSideloadRelayConfigChanged?.((cfg: unknown) => {
    activeRelayModalRefresh?.(cfg);
  });
  // A relay target's dev password just got invalidated somewhere (Dev App, sideloading,
  // Action Scripts import, …) and main.ts's delete handler dropped it from the target list
  // as a result — surface why, since the config-changed listener above only silently
  // updates state without explaining the change.
  (window as any).roku?.onSideloadRelayDeviceRemoved?.((payload: { name: string }) => {
    if (payload?.name) showToast(S.sideloadRelay.deviceRemovedToast(payload.name), 'error');
  });
  ensureMcpStoredPasswordBridge();
  ensureMcpAgentScreenshotBridge();
  mountUpdateNotification();
  initToolRequestsNotice();
  setupWelcomeFeatureModals();
  setupMainWindowFileDropZone();
  onMcpAgentAction((payload) => {
    if (!payload || typeof payload.summary !== 'string' || !payload.summary) return;
    const variant = payload.level === 'destructive' ? 'warning' : 'info';
    // A new Agent Tool Request: the toast deep-links to it (Settings → MCP Server → the modal, that row).
    const toolRequestId = typeof payload.details?.toolRequestId === 'string' ? payload.details.toolRequestId : null;
    // Device-targeted action: head the toast with that device's panel identity (icon, name, location).
    const tab = typeof payload.ip === 'string' && payload.ip ? deviceTabForIp(payload.ip) : null;
    const panel = tab?.dataset.tabId ? document.getElementById(tab.dataset.tabId) : null;
    showToast(payload.summary, variant, toolRequestId ? () => window.roku?.openSettings?.('mcp-server', 'toolRequestsRow', toolRequestId) : undefined, panel);
  });
  // App-wide instant tooltip for every `[title]`/`[data-tip]`/`[data-tip-html]` in this window,
  // covering both the static template and anything appended later (event-delegated on body) —
  // no per-modal `attachInstantTooltips(...)` call is needed anymore, see instant-tooltip.ts.
  attachInstantTooltips(document.body);
  init().catch((err) => {
    rendererError('App init failed:', err);
    alert(S.app.appInitFailed + ' ' + errMessage(err));
  });
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', runInit);
} else {
  runInit();
}

} catch (err) {
  rendererError('=== FATAL ERROR IN APP.JS ===', err);
  alert(S.app.appInitFailed + ' ' + errMessage(err));
}
