/**
 * File-based settings storage and IPC handlers.
 * Must call initSettings(app) before loadSettings/saveSettings/registerSettingsIpc.
 */

import type { App, IpcMain, IpcMainInvokeEvent } from 'electron';

const path = require('path');
const fs = require('fs');
const { resolveUnderBase } = require('roku-dev-studio-platform/path-safe');
const { mainLog, mainWarn, mainError } = require('./log');
const sharedConstants = require('roku-dev-studio-api/lib/shared-constants') as Record<string, number>;
import { DEBUGGER_ENABLED_DEVICES_KEY } from '../shared/platform/debugger-enabled';
import { RSG_APP_INFO_KEY } from '../shared/platform/rsg-app-info';
import { TS_DEBUGGER_ENABLED_DEVICES_KEY } from '../shared/platform/ts-debugger-enabled';
import { RSG_AGENT_RK_TOOLS_KEY, RSG_JS_CHARTS_KEY, RSG_PROJECT_LINKING_KEY, RSG_TS_DEBUGGER_KEY } from '../shared/platform/rsg-settings';
import { CONSOLE_AUTO_CONNECT_OFF_DEVICES_KEY } from '../shared/platform/console-auto-connect';
import { AUTO_SCAN_TRIGGERS_KEY } from '../shared/auto-scan-policy';
import { migrateLegacySettingsKeys } from '../shared/platform/settings-migrations';
import {
  DEVICE_PERFORMANCE_REMEMBER_KEY,
  DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY
} from '../shared/platform/device-performance-settings';

let settingsDir: string | null = null;
let settingsFile: string | null = null;

/**
 * Initialize settings paths from Electron app userData.
 */
function initSettings(app: App) {
  const userData = app.getPath('userData');
  settingsDir = resolveUnderBase(userData, 'settings') || path.join(userData, 'settings');
  settingsFile = resolveUnderBase(settingsDir, 'app-settings.json') || path.join(settingsDir, 'app-settings.json');
}

function ensureSettingsDir() {
  if (!settingsDir) return;
  try {
    if (!fs.existsSync(settingsDir)) {
      fs.mkdirSync(settingsDir, { recursive: true });
    }
  } catch (e) {
    mainError('Failed to create settings directory:', e);
  }
}

/**
 * Load all settings from file.
 * @returns {object}
 */
function loadSettings(): Record<string, unknown> {
  try {
    ensureSettingsDir();
    if (settingsFile && fs.existsSync(settingsFile)) {
      const data = fs.readFileSync(settingsFile, 'utf-8');
      return migrateLegacyKeys(JSON.parse(data));
    }
  } catch (e) {
    mainError('Failed to load settings:', e);
  }
  return {};
}

/** One-time key renames, applied (and persisted) the first time an old key is seen. */
function migrateLegacyKeys(settings: Record<string, unknown>): Record<string, unknown> {
  // The rules live in shared/platform/settings-migrations.ts (pinned by verify:settings-migrations);
  // this wrapper only persists and logs when something actually moved.
  const log = migrateLegacySettingsKeys(settings);
  if (log.length) {
    saveSettings(settings);
    for (const line of log) mainLog(line);
  }
  return settings;
}

/**
 * Save all settings to file.
 * @param {object} settings
 * @returns {boolean}
 */
function saveSettings(settings: Record<string, unknown>) {
  try {
    ensureSettingsDir();
    if (settingsFile) {
      fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2), 'utf-8');
      return true;
    }
  } catch (e) {
    mainError('Failed to save settings:', e);
  }
  return false;
}

/**
 * Side effects owed to other stores when the renderer writes a settings key. Today just one:
 * `remote-locations` owns the lifecycle of RCE accounts, whose Personal Access Tokens live in the
 * secret store (never in this JSON). Removing/replacing the locations list therefore drops the
 * tokens of any account no `kind: 'rce'` entry names any more — one write, both stores.
 * Lazy require: remote-locations imports this module for load/save.
 */
function cascadeSettingWrite(key: string): void {
  if (key !== 'remote-locations') return;
  const { pruneOrphanedRceAccounts } = require('./remote-locations') as typeof import('./remote-locations');
  pruneOrphanedRceAccounts();
}

/**
 * Allowlist of keys the renderer is permitted to write via the generic settings:set /
 * settings:delete IPC. Keeping this strict prevents a compromised or buggy renderer
 * from overwriting structured/main-owned keys in `app-settings.json`.
 *
 * Keys that are **main-owned** and written exclusively by the Settings window
 * (`settings-window-ipc.ts` → SettingsWindowSave, which bypasses this handler) or by
 * the main process itself are intentionally absent: `debugLoggingEnabled`,
 * `devicePerformanceRememberPerDevice`, `keyboardRemoteShortcutsEnabled`,
 * `autoConnectLastDeviceEnabled`, `rememberSidebarToggle`.
 */
const RENDERER_WRITABLE_KEYS = new Set<string>([
  'rds-timing-overrides',
  'action-script-default-save-folder',
  // Device Performance view shown per device (legacy name folded in by migrateLegacyKeys above).
  DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY,
  'device-performance-layout-v1',
  'remote-locations',
  'autoConnectRememberedDevices',
  // Floating Remote: renderer-owned. `enabled` is flipped by the title-bar
  // toggle button; `position` is persisted on drag-end. Both are read back by
  // `loadPersistedAppSettings()` so they survive across sessions.
  'floating-remote.enabled',
  'floating-remote.position',
  'deeplink-custom-media-types',
  'deeplink-saved-presets',
  // Devices with "Enable Debugger" on — see shared/platform/debugger-enabled.ts (the only
  // predicate/mutator; legacy `sideload-debug-ips` is folded in by migrateLegacyKeys above).
  DEBUGGER_ENABLED_DEVICES_KEY,
  // Devices with Auto Connect → TS on (install RSG 2.0 packages with inspect=1) — shared/platform/ts-debugger-enabled.ts.
  TS_DEBUGGER_ENABLED_DEVICES_KEY,
  // Devices whose Console auto-connect is turned off — shared/platform/console-auto-connect.ts; the tab's
  // debugger-flag module reads and toggles it (without this entry every read was refused at startup).
  CONSOLE_AUTO_CONNECT_OFF_DEVICES_KEY,
  // Managed debugger breakpoints, keyed by device IP → [{ path, line, condition? }].
  'debug-breakpoints',
  // Debugger watch expressions, keyed by device IP → [expr, …].
  'debug-watches',
  // Exception breakpoint filters on per device → ['caught' | 'uncaught', …].
  'debug-exception-breakpoints',
  // Per-device RSG 2.0 (TypeScript) package info — manifest ts_path / rsg_version / source-map SHA plus the
  // detected SDK project. Written by the sideload path, read by the Dev App card; see shared/platform/rsg-app-info.ts.
  RSG_APP_INFO_KEY
]);

/**
 * Keys the renderer may read via settings:get. Superset of the writable allowlist —
 * the renderer needs to read Settings-window–owned flags to sync UI state (e.g. the
 * keyboard shortcut toggle, “remember Device Performance per device” toggle). `debugLoggingEnabled`
 * has its own dedicated IPC (`is-debug-enabled`) and is not exposed here.
 */
const RENDERER_READABLE_KEYS = new Set<string>([
  ...RENDERER_WRITABLE_KEYS,
  DEVICE_PERFORMANCE_REMEMBER_KEY,
  'keyboardRemoteShortcutsEnabled',
  'tryDemoAppEnabled',
  'autoConnectLastDeviceEnabled',
  'rememberSidebarToggle',
  'rememberPasswordsInKeychain',
  'networkInspectorEnabled',
  'crashReportingEnabled',
  // Persisted UI locale ('system' | code). The main window reads this at startup
  // (loadPersistedAppSettings → setLocale) so it renders in the saved language; without
  // this the get is refused and the window falls back to System/English until a manual switch.
  'language',
  // Sidebar auto-scan triggers (Settings-owned; shared/auto-scan-policy.ts) — the sidebar reads them to decide
  // which events start an automatic scan. Read-only here; the Settings window writes it.
  AUTO_SCAN_TRIGGERS_KEY,
  // Settings → RSG 2.0 → "Show JavaScript Charts in Device Performance" — the Hermes cards read it (default on).
  // Read-only here; the Settings window writes it.
  RSG_JS_CHARTS_KEY,
  // Settings → RSG 2.0 → "Enable TypeScript Debugger" — the Console TS pane, the Ports window and the Dev App card's TS
  // knob read it (default on). Read-only here; the Settings window writes it.
  RSG_TS_DEBUGGER_KEY,
  // Settings → RSG 2.0 → "Link Project Folders" — the Dev App project line and the Console TS source-map row hide
  // while off (default on). Read-only here; the Settings window writes it.
  RSG_PROJECT_LINKING_KEY
]);

function isValidSettingsKey(key: unknown): key is string {
  return typeof key === 'string' && key.length > 0 && key.length < 256;
}

/**
 * Register settings IPC handlers (get, set, delete).
 * Logs only for set/delete to avoid noisy read logging.
 * @param {object} ipcMain - Electron ipcMain
 */
function registerSettingsIpc(ipcMain: IpcMain) {
  ipcMain.handle('settings:get', async (_event: IpcMainInvokeEvent, key: string) => {
    if (!isValidSettingsKey(key)) return { success: false, error: 'Invalid key' };
    if (!RENDERER_READABLE_KEYS.has(key)) {
      mainWarn('[Settings] Refused get for non-allowlisted key:', key);
      return { success: false, error: 'Key is not accessible' };
    }
    const settings = loadSettings();
    return { success: true, value: settings[key] };
  });

  ipcMain.handle('settings:set', async (_event: IpcMainInvokeEvent, key: string, value: unknown) => {
    if (!isValidSettingsKey(key)) return { success: false, error: 'Invalid key' };
    if (!RENDERER_WRITABLE_KEYS.has(key)) {
      mainWarn('[Settings] Refused set for non-allowlisted key:', key);
      return { success: false, error: 'Key is not writable' };
    }
    const settings = loadSettings();
    settings[key] = value;
    const saved = saveSettings(settings);
    mainLog('[Settings] Set:', key, '-> saved:', saved);
    cascadeSettingWrite(key);
    return { success: saved };
  });

  ipcMain.handle('settings:delete', async (_event: IpcMainInvokeEvent, key: string) => {
    if (!isValidSettingsKey(key)) return { success: false, error: 'Invalid key' };
    if (!RENDERER_WRITABLE_KEYS.has(key)) {
      mainWarn('[Settings] Refused delete for non-allowlisted key:', key);
      return { success: false, error: 'Key is not writable' };
    }
    const settings = loadSettings();
    delete settings[key];
    const saved = saveSettings(settings);
    mainLog('[Settings] Delete:', key, '-> saved:', saved);
    cascadeSettingWrite(key);
    return { success: saved };
  });
}

/**
 * Read a single sanitized timing override (or the package compile default) without
 * importing the Settings-window save path. The save flow already runs
 * `sanitizeTimingOverrides` (clamps to bounds), so on-disk values are trusted to
 * be in range; we only re-validate type here so a hand-edited bogus entry can't
 * crash a downstream consumer.
 */
function getPersistedTimingValue(key: string): number {
  const settings = loadSettings();
  const raw = settings['rds-timing-overrides'];
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const v = (raw as Record<string, unknown>)[key];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  }
  const def = sharedConstants[key];
  return typeof def === 'number' && Number.isFinite(def) ? def : 0;
}

/** Settings → Action Scripts → "Let AI Agents Run Action Scripts" (MCP `run_action_script`). Default off. */
const ACTION_SCRIPTS_AGENT_RUN_KEY = 'actionScriptsAgentRunEnabled';

export { initSettings, loadSettings, saveSettings, registerSettingsIpc, getPersistedTimingValue, ACTION_SCRIPTS_AGENT_RUN_KEY, RSG_AGENT_RK_TOOLS_KEY, RSG_JS_CHARTS_KEY };
