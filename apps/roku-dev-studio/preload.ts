import type { IpcRendererEvent } from 'electron';
import { IPC } from './shared/ipc/channels';
import { debuggerBridge } from './shared/ipc/debugger-bridge';
import { tsDebuggerBridge } from './shared/ipc/ts-debugger-bridge';
import type { ActionScriptWriteFilePayload } from './shared/ipc/payloads';

const { contextBridge, ipcRenderer, webUtils } = require('electron');
// The main window hosts every device panel, and each panel subscribes to the shared push channels
// (debugger / ts-debugger state, perf, console, …) and disposes them on close. With several device
// tabs open that legitimately exceeds Node's default 10-listener-per-event cap, which only emits a
// warning — raise it so a real leak still trips it, well above realistic panel counts.
ipcRenderer.setMaxListeners(200);
// Resolved at esbuild bundle time (see scripts/build/transpile-main-process.ts). Do not use bare
// `roku-dev-studio-api/...` here — workspace hoisting breaks it; the bundle inlines these files.
const {
  normalizeRaleFunctions,
  positionalizeFunctionParams,
  parseGetExternalControlFunctionsResponse
} = require('../../packages/roku-dev-studio-api/dist/lib/rale-functions-normalize.js');
const actionScriptWaitCore = require('../../packages/roku-dev-studio-api/dist/lib/action-script-wait-core.js');
const actionScriptVariables = require('../../packages/roku-dev-studio-api/dist/lib/action-script-variables.js');
const actionScriptIfEval = require('../../packages/roku-dev-studio-api/dist/lib/action-script-if-eval.js');
const appUiTree = require('../../packages/roku-dev-studio-api/dist/lib/app-ui-tree.js');
const actionScriptValidator = require('../../packages/roku-dev-studio-api/dist/lib/validate-action-script.js');
const actionScriptRaleCommandArgs = require('../../packages/roku-dev-studio-api/dist/lib/rale-command-args.js');
const actionScriptNodeFieldConstants = require('../../packages/roku-dev-studio-api/dist/lib/action-script-node-field-constants.js');
const sharedConstants = require('../../packages/roku-dev-studio-api/dist/lib/shared-constants.js');
// Canonical catalogs (STEP_SCHEMA, keypress, presets, etc.) — single source
// of truth. Exposed through the preload bridge so the renderer can read the
// same shapes the MCP server and the future remote server use.
const catalogs = require('../../packages/roku-dev-studio-api/dist/lib/catalogs.js');

contextBridge.exposeInMainWorld('rdsCatalogs', catalogs);

contextBridge.exposeInMainWorld(
  'rdsSharedConstants',
  Object.freeze({
    DEFAULT_RALE_PORT: sharedConstants.DEFAULT_RALE_PORT,
    SCREENSHOT_DEBOUNCE_DELAY: sharedConstants.SCREENSHOT_DEBOUNCE_DELAY,
    SCREENSHOT_AFTER_LAUNCH_DELAY: sharedConstants.SCREENSHOT_AFTER_LAUNCH_DELAY,
    TELNET_TIMEOUT: sharedConstants.TELNET_TIMEOUT,
    CONNECTION_CHECK_INTERVAL: sharedConstants.CONNECTION_CHECK_INTERVAL,
    DEVICE_METRICS_SAMPLE_INTERVAL_MS: sharedConstants.DEVICE_METRICS_SAMPLE_INTERVAL_MS,
    DEVICE_METRICS_CHART_HISTORY_MS: sharedConstants.DEVICE_METRICS_CHART_HISTORY_MS,
    TOAST_DISPLAY_DURATION: sharedConstants.TOAST_DISPLAY_DURATION,
    STATUS_MESSAGE_DURATION: sharedConstants.STATUS_MESSAGE_DURATION
  })
);

// Expose protected methods to the renderer process
contextBridge.exposeInMainWorld('roku', {
  // ============================================
  // Device Discovery
  // ============================================
  
  // Discover Roku devices on the network (SSDP multicast)
  discover: () => ipcRenderer.invoke(IPC.RokuDiscover),
  
  // Fallback: Scan subnet for Roku devices (HTTP-based, works on unsigned apps)
  scanSubnet: () => ipcRenderer.invoke(IPC.RokuScanSubnet),
  
  // Listen for device found events during discovery
  onDeviceFound: (callback: (device: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, device: unknown) => callback(device);
    ipcRenderer.on(IPC.RokuDeviceFound, handler);
    // Return cleanup function
    return () => ipcRenderer.removeListener(IPC.RokuDeviceFound, handler);
  },

  // Passive mDNS: a Roku announced itself (device shape as onDeviceFound) / said goodbye ({ ip, serial? })
  onDeviceAnnounced: (callback: (device: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, device: unknown) => callback(device);
    ipcRenderer.on(IPC.RokuDeviceAnnounced, handler);
    return () => ipcRenderer.removeListener(IPC.RokuDeviceAnnounced, handler);
  },
  onDeviceGoodbye: (callback: (data: { ip: string; serial?: string }) => void) => {
    const handler = (_event: IpcRendererEvent, data: { ip: string; serial?: string }) => callback(data);
    ipcRenderer.on(IPC.RokuDeviceGoodbye, handler);
    return () => ipcRenderer.removeListener(IPC.RokuDeviceGoodbye, handler);
  },
  
  // Test connection to a specific IP
  testConnection: (ip: string) => ipcRenderer.invoke(IPC.RokuTestConnection, { ip }),
  
  // Get app icon as data URL
  getIcon: (ip: string, appId: string) => ipcRenderer.invoke(IPC.RokuGetIcon, { ip, appId }),

  // Get device hardware photo as a data URL — fetched via Node in the main process, not a
  // renderer <img src>, since a direct renderer request to a LAN device can be silently blocked.
  getDeviceHardwareImage: (ip: string) => ipcRenderer.invoke(IPC.RokuGetDeviceHardwareImage, { ip }),
  
  // ============================================
  // ECP Commands
  // ============================================
  
  // Send a key press command
  keypress: (ip: string, key: string) => ipcRenderer.invoke(IPC.RokuKeypress, { ip, key }),
  
  // Launch an app by ID
  launch: (ip: string, appId: string, params: unknown) => ipcRenderer.invoke(IPC.RokuLaunch, { ip, appId, params }),
  
  // Query device info
  query: (ip: string, endpoint: string) => ipcRenderer.invoke(IPC.RokuQuery, { ip, endpoint }),
  /** Hermes inspector probe (port 9999): `{ running }` — true only while an RSG 2.0 app is in the foreground. */
  tsAppProbe: (ip: string) => ipcRenderer.invoke(IPC.TsAppProbe, { ip }),
  /** RSG 2.0 Rebuild & Install: run the detected project's rk, zip pkg-dir, sideload (progress via onRsgRebuildOutput). */
  rsgRebuildInstall: (ip: string, serial: string | undefined, password: string | undefined) =>
    ipcRenderer.invoke(IPC.RsgRebuildInstall, { ip, serial, password }),
  onRsgRebuildOutput: (callback: (p: { ip: string; line: string; stream: 'stdout' | 'stderr' | 'rds' }) => void) => {
    const handler = (_e: IpcRendererEvent, p: { ip: string; line: string; stream: 'stdout' | 'stderr' | 'rds' }) => callback(p);
    ipcRenderer.on(IPC.RsgRebuildOutput, handler);
    return () => ipcRenderer.removeListener(IPC.RsgRebuildOutput, handler);
  },
  /** Link a device's TypeScript app to its SDK project folder — folder dialog, or `projectRoot` from Recent Projects. */
  rsgProjectLink: (ip: string, serial: string | undefined, projectRoot?: string) =>
    ipcRenderer.invoke(IPC.RsgProjectLink, { ip, serial, projectRoot }),
  rsgProjectUnlink: (ip: string, serial: string | undefined) => ipcRenderer.invoke(IPC.RsgProjectUnlink, { ip, serial }),
  rsgProjectRecent: () => ipcRenderer.invoke(IPC.RsgProjectRecent),
  rsgProjectOpen: (projectRoot: string) => ipcRenderer.invoke(IPC.RsgProjectOpen, { projectRoot }),
  
  // POST request (for sgrendezvous track/untrack, etc.)
  post: (ip: string, endpoint: string) => ipcRenderer.invoke(IPC.RokuPost, { ip, endpoint }),
  
  // Sideload channel package
  selectSideloadFile: () => ipcRenderer.invoke(IPC.RokuSelectSideloadFile),
  resolveSideloadFile: (filePath: string) =>
    ipcRenderer.invoke(IPC.RokuResolveSideloadFile, { filePath }),
  /** Resolve a drag-dropped File via preload (renderer cannot read `file.path` in modern Electron). */
  resolveDroppedSideloadFile: (file: File) => {
    try {
      const filePath = webUtils.getPathForFile(file);
      return ipcRenderer.invoke(IPC.RokuResolveSideloadFile, { filePath });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return Promise.resolve({ success: false, error: message || 'Could not read the dropped file path' });
    }
  },
  /** Files dropped onto the main window (see `renderer/modules/utils/main-window-file-drop.ts`).
   *  Same `webUtils.getPathForFile` pattern as `resolveDroppedSideloadFile` above — resolves each
   *  File to a real path here in preload, then hands the paths to main to open. */
  openDroppedAssociatedFiles: (files: File[]) => {
    const filePaths: string[] = [];
    for (const file of files) {
      try {
        filePaths.push(webUtils.getPathForFile(file));
      } catch {
        /* not a real, readable file — main will just never see it */
      }
    }
    return ipcRenderer.invoke(IPC.OpenDroppedFiles, { filePaths });
  },
  sideload: (ip: string, filePath: string, password: string | undefined, remoteDebug?: boolean, serial?: string) =>
    ipcRenderer.invoke(IPC.RokuSideload, { ip, filePath, password, remoteDebug, serial }),
  deleteSideload: (ip: string, password: string | undefined) =>
    ipcRenderer.invoke(IPC.RokuDeleteSideload, { ip, password }),
  launchDemoApp: (payload: { ip: string; serial?: string; isRemote?: boolean; serverUrl?: string | null; password: string; app?: 'brs' | 'ts' }) =>
    ipcRenderer.invoke(IPC.DemoAppLaunch, payload),
  /** The Settings window's "Demo App" button asked main to open the picker here. */
  onDemoAppOpenRequested: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on(IPC.DemoAppOpenOnMain, handler);
    return () => ipcRenderer.removeListener(IPC.DemoAppOpenOnMain, handler);
  },

  // Device dev-portal operations (require the developer password)
  reboot: (ip: string, password: string | undefined) =>
    ipcRenderer.invoke(IPC.RokuReboot, { ip, password }),
  checkForUpdate: (ip: string, password: string | undefined) =>
    ipcRenderer.invoke(IPC.RokuCheckUpdate, { ip, password }),

  // Screenshot (optional options.waitAfterTriggerMs for slow/HUD screens)
  screenshot: (ip: string, password: string | undefined, options: { waitAfterTriggerMs?: number } | undefined) =>
    ipcRenderer.invoke(IPC.RokuScreenshot, { ip, password, waitAfterTriggerMs: options?.waitAfterTriggerMs }),
  verifyDevAuth: (ip: string, password: string | undefined) =>
    ipcRenderer.invoke(IPC.RokuVerifyDevAuth, { ip, password }),
  saveScreenshot: (tempFile: string, dataUrl: string) =>
    ipcRenderer.invoke(IPC.RokuSaveScreenshot, { tempFile, dataUrl }),
  // Session-gallery screenshot storage — persists a capture that has no device-written file of
  // its own (canvas frame-grab / agent-driven) to a temp file, and deletes a temp file once its
  // history entry is cleared or its device tab disconnects. See screenshots.ts.
  persistScreenshotDataUrl: (dataUrl: string) => ipcRenderer.invoke(IPC.PersistScreenshotDataUrl, { dataUrl }),
  deleteScreenshotTempFile: (tempFile: string) => ipcRenderer.invoke(IPC.DeleteScreenshotTempFile, { tempFile }),

  // Deep link to content
  deeplink: (ip: string, appId: string, contentId: string, mediaType?: string, params?: Record<string, string>) =>
    ipcRenderer.invoke(IPC.RokuDeeplink, { ip, appId, contentId, mediaType, params }),
  
  // Send text input
  inputText: (ip: string, text: string) => ipcRenderer.invoke(IPC.RokuInputText, { ip, text }),
  
  // ============================================
  // RALE (Roku Advanced Layout Editor) Inspector
  // ============================================
  
  // Wake up RALE TrackerTask
  raleWake: (ip: string, port: number) => ipcRenderer.invoke(IPC.RokuRaleWake, { ip, port }),
  
  // Connect to RALE
  raleConnect: (ip: string, port: number) => ipcRenderer.invoke(IPC.RokuRaleConnect, { ip, port }),
  
  // Send RALE command
  raleCommand: (connectionId: string, command: string, args: unknown) => 
    ipcRenderer.invoke(IPC.RokuRaleCommand, { connectionId, command, args }),
  
  // Disconnect RALE
  raleDisconnect: (connectionId: string) => 
    ipcRenderer.invoke(IPC.RokuRaleDisconnect, { connectionId }),
  
  // Check RALE connection status
  raleStatus: (connectionId: string) => 
    ipcRenderer.invoke(IPC.RokuRaleStatus, { connectionId }),
  
  // Listen for RALE disconnect events
  onRaleDisconnected: (callback: (data: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on(IPC.RaleDisconnected, handler);
    return () => ipcRenderer.removeListener(IPC.RaleDisconnected, handler);
  },
  
  // ============================================
  // Context Menu & Clipboard
  // ============================================
  
  // Show context menu with items
  showContextMenu: (items: unknown) => ipcRenderer.invoke(IPC.ShowContextMenu, items),
  
  // Copy text to clipboard
  copyToClipboard: (text: string) => ipcRenderer.invoke(IPC.ClipboardWrite, text),
  
  // Open URL in default browser
  openExternal: (url: string) => ipcRenderer.invoke(IPC.ShellOpenExternal, url),

  // Local-network health (main/lan-health.ts): current verdict, change events, per-platform settings action.
  getLanHealth: () => ipcRenderer.invoke(IPC.LanHealthGet),
  openLanSettings: () => ipcRenderer.invoke(IPC.LanOpenSettings),
  onLanHealthChanged: (callback: (state: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, state: unknown) => callback(state);
    ipcRenderer.on(IPC.LanHealthChanged, handler);
    return () => ipcRenderer.removeListener(IPC.LanHealthChanged, handler);
  },
  
  // Check if debug logging is enabled
  isDebugEnabled: () => ipcRenderer.invoke(IPC.IsDebugEnabled),

  // Whether verbose logging is forced on by the RDS_DEBUG env flag (read once at startup).
  getVerboseDebug: () => ipcRenderer.invoke(IPC.GetVerboseDebug),

  // Open debug log file (only works if debug enabled)
  openLogFile: () => ipcRenderer.invoke(IPC.OpenLogFile),

  // Open an arbitrary previously-saved file with the OS default app (toast "Open" button).
  openFile: (filePath: string) => ipcRenderer.invoke(IPC.OpenFile, { filePath }),

  isDiagnosticBuild: () => ipcRenderer.invoke(IPC.IsDiagnosticBuild),
  openDiagnosticLogFolder: () => ipcRenderer.invoke(IPC.OpenDiagnosticLogFolder),
  
  // ============================================
  // TrackerTask Management
  // ============================================
  
  // Save TrackerTask.xml file
  saveTrackerTask: () => ipcRenderer.invoke(IPC.RokuSaveTrackerTask),
  
  // Save arbitrary text (e.g. console logs, a query / App Connector response) to a file.
  saveTextFile: (opts: { content: string; defaultName?: string; dialogTitle?: string }) =>
    ipcRenderer.invoke(IPC.RokuSaveTextFile, opts),

  // Save raw binary bytes (base64) to a file — e.g. an image/video response body.
  saveBinaryFile: (opts: { base64: string; defaultName?: string; dialogTitle?: string }) =>
    ipcRenderer.invoke(IPC.RokuSaveBinaryFile, opts),

  // Copy an image (data URL) to the clipboard as an actual picture.
  copyImage: (opts: { dataUrl: string }) => ipcRenderer.invoke(IPC.RokuCopyImage, opts),

  // Console scrollback spill — disk-backed history past the in-memory cap.
  // See `main/console-spill.ts` for the file lifecycle. The renderer calls
  // `Start` on Connect, `Append` per scrollback trim, `Read` on a one-shot
  // "user scrolled near top of in-memory range, materialize the spill" load,
  // and `Clear` on the Clear button or device-tab teardown.
  consoleSpillStart: (tag: string) => ipcRenderer.invoke(IPC.ConsoleSpillStart, { tag }),
  consoleSpillAppend: (spillId: string, entries: ReadonlyArray<Record<string, unknown>>) =>
    ipcRenderer.invoke(IPC.ConsoleSpillAppend, { spillId, entries }),
  consoleSpillRead: (spillId: string) => ipcRenderer.invoke(IPC.ConsoleSpillRead, { spillId }),
  consoleSpillClear: (spillId: string) => ipcRenderer.invoke(IPC.ConsoleSpillClear, { spillId }),

  // Action Scripts: select folder for run outputs (screenshots, console log)
  actionScriptShowSaveFolder: () => ipcRenderer.invoke(IPC.RokuActionScriptShowSaveFolder),
  // Write file: (folderPath, filename, content, encoding) or ({ filePath, content, encoding })
  actionScriptWriteFile: (folderPathOrOpts: string | ActionScriptWriteFilePayload, filename?: string, content?: string, encoding?: string) => {
    if (typeof folderPathOrOpts === 'object') {
      return ipcRenderer.invoke(IPC.RokuActionScriptWriteFile, folderPathOrOpts);
    }
    return ipcRenderer.invoke(IPC.RokuActionScriptWriteFile, {
      folderPath: folderPathOrOpts,
      filename,
      content,
      encoding: encoding || 'utf8'
    });
  },
  // Action Script Builder: save script dialog and write
  actionScriptShowSaveScriptDialog: () => ipcRenderer.invoke(IPC.RokuActionScriptShowSaveScriptDialog),
  // App-managed Action Scripts library (userData/action-scripts): list index, read one, upsert-by-id
  actionScriptsList: () => ipcRenderer.invoke(IPC.RokuActionScriptsList),
  actionScriptsRead: (id: string) => ipcRenderer.invoke(IPC.RokuActionScriptsRead, id),
  actionScriptsSave: (payload: { id: string; name: string; script: unknown }) =>
    ipcRenderer.invoke(IPC.RokuActionScriptsSave, payload),
  actionScriptsDelete: (id: string) => ipcRenderer.invoke(IPC.RokuActionScriptsDelete, id),
  // Viewer window: fetch / rescan the main window's discovered devices to populate its OWN picker,
  // then apply the script to the chosen device (which brings the main window forward + loads it there).
  getApplyDeviceOptions: () => ipcRenderer.invoke(IPC.RokuActionScriptGetDeviceOptions),
  rescanApplyDeviceOptions: () => ipcRenderer.invoke(IPC.RokuActionScriptRescanDeviceOptions),
  applyActionScriptToDevice: (deviceId: string, json: string) =>
    ipcRenderer.invoke(IPC.RokuActionScriptApplyToDevice, { deviceId, json }),
  // Main window renderer (owns device state): serve the viewer's device-option requests over the
  // relay, and perform the connect + load when a device is chosen.
  onRequestApplyDeviceOptions: (callback: (payload: { reqId: number; rescan: boolean }) => void) => {
    const handler = (_event: IpcRendererEvent, payload: { reqId: number; rescan: boolean }) => callback(payload);
    ipcRenderer.on(IPC.ActionScriptRequestDeviceOptions, handler);
    return () => ipcRenderer.removeListener(IPC.ActionScriptRequestDeviceOptions, handler);
  },
  provideApplyDeviceOptions: (payload: { reqId: number; options: Array<{ id: string; label: string }> }) =>
    ipcRenderer.send(IPC.ActionScriptProvideDeviceOptions, payload),
  onApplyActionScriptOnMain: (callback: (payload: { deviceId: string; json: string }) => void) => {
    const handler = (_event: IpcRendererEvent, payload: { deviceId: string; json: string }) => callback(payload);
    ipcRenderer.on(IPC.ActionScriptApplyToDeviceOnMain, handler);
    return () => ipcRenderer.removeListener(IPC.ActionScriptApplyToDeviceOnMain, handler);
  },
  // Check file exists (for sideload step validation)
  actionScriptCheckFileExists: (filePath: string) => ipcRenderer.invoke(IPC.RokuActionScriptCheckFileExists, { filePath }),
  // Read file as base64 (for PDF screenshot embedding)
  readFileAsBase64: (filePathOrUrl: string) => ipcRenderer.invoke(IPC.RokuReadFileAsBase64, { filePathOrUrl }),
  /** Crop the invoking window’s page (CSS / DIP rect from `getBoundingClientRect()`) to a PNG data URL. */
  captureViewRect: (payload: { x: number; y: number; width: number; height: number }) =>
    ipcRenderer.invoke(IPC.RokuCaptureViewRect, payload),
  // Save Action Script results as PDF (images embedded; displays in all viewers)
  saveResultsPdf: (payload: unknown) => ipcRenderer.invoke(IPC.RokuSaveResultsPdf, { payload }),

  // ============================================
  // Remote Location APIs
  // ============================================

  // Discover devices on a remote server
  remoteDiscover: (serverUrl: string) => 
    ipcRenderer.invoke(IPC.RemoteDiscover, { serverUrl }),

  // Get cached devices from remote server (fast)
  remoteDevicesCached: (serverUrl: string) => 
    ipcRenderer.invoke(IPC.RemoteDevicesCached, { serverUrl }),

  // Health check for remote server
  remoteHealth: (serverUrl: string) => 
    ipcRenderer.invoke(IPC.RemoteHealth, { serverUrl }),

  // Get server capabilities/features
  remoteCapabilities: (serverUrl: string) =>
    ipcRenderer.invoke(IPC.RemoteCapabilities, { serverUrl }),

  // Roku Cloud Emulator (RCE) — Phase 1: account add/validate, device listing.
  rceValidateToken: (token: string) => ipcRenderer.invoke(IPC.RceValidateToken, { token }),
  rceAddAccount: (name: string, token: string) => ipcRenderer.invoke(IPC.RceAddAccount, { name, token }),
  rceListAccounts: () => ipcRenderer.invoke(IPC.RceListAccounts),
  // User/org info + quota (GET /user/me) for the "User Info" button on an RCE location.
  rceGetUserInfo: (name: string) => ipcRenderer.invoke(IPC.RceGetUserInfo, { name }),
  rceGetUsage: (name: string, start: string, end: string, interval: '1h' | '24h' | '1w' | '1mo') =>
    ipcRenderer.invoke(IPC.RceGetUsage, { name, start, end, interval }),
  rceListDevices: (name: string) => ipcRenderer.invoke(IPC.RceListDevices, { name }),
  rceGetDevice: (name: string, deviceId: number) => ipcRenderer.invoke(IPC.RceGetDevice, { name, deviceId }),
  rceStartDevice: (
    name: string,
    deviceId: number,
    hint?: {
      deviceType?: string | null;
      /** Explicit pick from the "Run device" modal's snapshot dropdown — overrides the default. */
      snapshotId?: number | null;
      /** Explicit pick from the "Run device" modal's firmware dropdown — overrides deriving it
       *  from the chosen snapshot, since a snapshot's own recorded firmware can be retired
       *  entirely (not just mismatched) on Roku's side. */
      firmwareVersionId?: string | null;
      /** Explicit pick from the "Run device" modal's Max Run Time fields, in seconds. */
      maxRuntimeSeconds?: number | null;
    }
  ) => ipcRenderer.invoke(IPC.RceStartDevice, { name, deviceId, ...hint }),
  rceStopDevice: (name: string, deviceId: number) => ipcRenderer.invoke(IPC.RceStopDevice, { name, deviceId }),
  // "Run device" modal's snapshot dropdown (GET /devices/{id}/snapshots).
  rceListSnapshots: (name: string, deviceId: number) => ipcRenderer.invoke(IPC.RceListSnapshots, { name, deviceId }),
  // Account-wide firmware list, all device types in one call — fetched once per location on
  // connect (renderer's refreshRceLocation) and cached, not per-device like snapshots.
  rceListFirmwareVersions: (name: string) => ipcRenderer.invoke(IPC.RceListFirmwareVersions, { name }),

  // ECP over an RCE instance's Device API — see rce-handlers.ts for why `instanceApiUrl` travels
  // with every call instead of being cached main-process-side.
  rceKeypress: (name: string, instanceApiUrl: string, key: string) =>
    ipcRenderer.invoke(IPC.RceKeypress, { name, instanceApiUrl, key }),
  rceDevSettingsCombo: (name: string, instanceApiUrl: string) =>
    ipcRenderer.invoke(IPC.RceDevSettingsCombo, { name, instanceApiUrl }),
  rceLaunch: (name: string, instanceApiUrl: string, appId: string, params?: string, ip?: string) =>
    ipcRenderer.invoke(IPC.RceLaunch, { name, instanceApiUrl, appId, params, ip }),
  rceQuery: (name: string, instanceApiUrl: string, endpoint: string) =>
    ipcRenderer.invoke(IPC.RceQuery, { name, instanceApiUrl, endpoint }),
  rcePost: (name: string, instanceApiUrl: string, endpoint: string) =>
    ipcRenderer.invoke(IPC.RcePost, { name, instanceApiUrl, endpoint }),
  rceInputText: (name: string, instanceApiUrl: string, text: string) =>
    ipcRenderer.invoke(IPC.RceInputText, { name, instanceApiUrl, text }),
  rceDeeplink: (name: string, instanceApiUrl: string, appId: string, contentId?: string, mediaType?: string, params?: Record<string, string>) =>
    ipcRenderer.invoke(IPC.RceDeeplink, { name, instanceApiUrl, appId, contentId, mediaType, params }),
  rceGetIcon: (name: string, instanceApiUrl: string, appId: string) =>
    ipcRenderer.invoke(IPC.RceGetIcon, { name, instanceApiUrl, appId }),
  rceGetHardwareImage: (name: string, instanceApiUrl: string) =>
    ipcRenderer.invoke(IPC.RceGetHardwareImage, { name, instanceApiUrl }),
  rceScreenshot: (name: string, instanceApiUrl: string, password: string | undefined, options: { waitAfterTriggerMs?: number } | undefined) =>
    ipcRenderer.invoke(IPC.RceScreenshot, { name, instanceApiUrl, password, waitAfterTriggerMs: options?.waitAfterTriggerMs }),
  rceVerifyDevAuth: (name: string, instanceApiUrl: string, password: string | undefined) =>
    ipcRenderer.invoke(IPC.RceVerifyDevAuth, { name, instanceApiUrl, password }),

  // Telnet system console (port 8080) via the Device API's ports-bridge. Data arrives on the
  // existing `onTelnetSystemData` listener (below) — no separate RCE listener needed.
  rceTelnetSystemConnect: (name: string, instanceApiUrl: string, ip: string) =>
    ipcRenderer.invoke(IPC.RceTelnetSystemConnect, { name, instanceApiUrl, ip }),
  rceTelnetSystemDisconnect: (ip: string) =>
    ipcRenderer.invoke(IPC.RceTelnetSystemDisconnect, { ip }),
  rceTelnetSystemSend: (ip: string, command: string) =>
    ipcRenderer.invoke(IPC.RceTelnetSystemSend, { ip, command }),

  // BrightScript debug console (port 8085) via the same ports-bridge. Data arrives on the
  // existing `onTelnetData`/`onTelnetConnected`/`onTelnetDisconnected`/`onTelnetError` listeners
  // the Console tab already uses for physical/LAN devices — no separate RCE listener needed.
  rceTelnetConnect: (name: string, instanceApiUrl: string, ip: string) =>
    ipcRenderer.invoke(IPC.RceTelnetConnect, { name, instanceApiUrl, ip }),
  rceTelnetDisconnect: (ip: string) => ipcRenderer.invoke(IPC.RceTelnetDisconnect, { ip }),

  // App Connector (RALE, port 49200) via the same ports-bridge. Wake and connect are RCE-specific;
  // once connected, the device's synthetic `ip` IS the connectionId, so raleCommand/raleDisconnect
  // above (the local-device RALE IPC, already connectionId-generic) are reused unchanged.
  rceRaleWake: (name: string, instanceApiUrl: string, port: number) =>
    ipcRenderer.invoke(IPC.RceRaleWake, { name, instanceApiUrl, port }),
  rceRaleConnect: (name: string, instanceApiUrl: string, ip: string, port: number) =>
    ipcRenderer.invoke(IPC.RceRaleConnect, { name, instanceApiUrl, ip, port }),

  // Sideload (design doc §6 item 7) — POST /sideload/plugin_install on the Device API.
  rceSideload: (name: string, instanceApiUrl: string, filePath: string, password: string, remoteDebug?: boolean, ip?: string) =>
    ipcRenderer.invoke(IPC.RceSideload, { name, instanceApiUrl, filePath, password, remoteDebug, ip }),
  rceDeleteSideload: (name: string, instanceApiUrl: string, password: string, ip?: string) =>
    ipcRenderer.invoke(IPC.RceDeleteSideload, { name, instanceApiUrl, password, ip }),

  // Live video preview (Janus/WebRTC signaling, design doc §7). The offer/status arrive on the
  // onRceVideoOffer/onRceVideoStatus listeners below; the renderer's RTCPeerConnection answers
  // back through rceVideoAnswer/rceVideoCandidate/rceVideoCandidatesComplete.
  rceVideoStart: (name: string, deviceId: number) => ipcRenderer.invoke(IPC.RceVideoStart, { name, deviceId }),
  rceVideoStop: (name: string, deviceId: number) => ipcRenderer.invoke(IPC.RceVideoStop, { name, deviceId }),
  rceVideoAnswer: (name: string, deviceId: number, answer: { type: string; sdp: string }) =>
    ipcRenderer.invoke(IPC.RceVideoAnswer, { name, deviceId, answer }),
  rceVideoCandidate: (name: string, deviceId: number, candidate: unknown) =>
    ipcRenderer.invoke(IPC.RceVideoCandidate, { name, deviceId, candidate }),
  rceVideoCandidatesComplete: (name: string, deviceId: number) =>
    ipcRenderer.invoke(IPC.RceVideoCandidatesComplete, { name, deviceId }),
  onRceVideoOffer: (
    callback: (payload: { name: string; deviceId: number; offer: { type: string; sdp: string }; iceServers: unknown[] }) => void
  ) => {
    const handler = (
      _event: IpcRendererEvent,
      payload: { name: string; deviceId: number; offer: { type: string; sdp: string }; iceServers: unknown[] }
    ) => callback(payload);
    ipcRenderer.on(IPC.RceVideoOffer, handler);
    return () => ipcRenderer.removeListener(IPC.RceVideoOffer, handler);
  },
  onRceVideoStatus: (callback: (payload: { name: string; deviceId: number; status: string; error?: string }) => void) => {
    const handler = (_event: IpcRendererEvent, payload: { name: string; deviceId: number; status: string; error?: string }) => callback(payload);
    ipcRenderer.on(IPC.RceVideoStatus, handler);
    return () => ipcRenderer.removeListener(IPC.RceVideoStatus, handler);
  },

  // Push-based RCE device state (design doc §5)
  rceWatchDeviceState: (name: string, deviceId: number) => ipcRenderer.invoke(IPC.RceWatchDeviceState, { name, deviceId }),
  rceUnwatchDeviceState: (name: string, deviceId: number) => ipcRenderer.invoke(IPC.RceUnwatchDeviceState, { name, deviceId }),
  onRceDeviceStateChanged: (callback: (payload: { name: string; deviceId: number; stateVersion: number; device: unknown }) => void) => {
    const handler = (_event: IpcRendererEvent, payload: { name: string; deviceId: number; stateVersion: number; device: unknown }) => callback(payload);
    ipcRenderer.on(IPC.RceDeviceStateChanged, handler);
    return () => ipcRenderer.removeListener(IPC.RceDeviceStateChanged, handler);
  },

  // Remote Network Inspector (proxies the server's /network/* endpoints)
  remoteNetworkStatus: (serverUrl: string) =>
    ipcRenderer.invoke(IPC.RemoteNetworkStatus, { serverUrl }),
  remoteNetworkGetConfig: (serverUrl: string) =>
    ipcRenderer.invoke(IPC.RemoteNetworkGetConfig, { serverUrl }),
  remoteNetworkSetConfig: (serverUrl: string, config: Record<string, unknown>) =>
    ipcRenderer.invoke(IPC.RemoteNetworkSetConfig, { serverUrl, config }),
  remoteNetworkEvents: (serverUrl: string, deviceIp: string, limit?: number) =>
    ipcRenderer.invoke(IPC.RemoteNetworkEvents, { serverUrl, deviceIp, limit }),
  remoteNetworkEventDetail: (serverUrl: string, id: string) =>
    ipcRenderer.invoke(IPC.RemoteNetworkEventDetail, { serverUrl, id }),
  remoteNetworkClear: (serverUrl: string, deviceIps?: string[]) =>
    ipcRenderer.invoke(IPC.RemoteNetworkClear, { serverUrl, deviceIps }),
  remoteNetworkSetupCapture: (serverUrl: string) =>
    ipcRenderer.invoke(IPC.RemoteNetworkSetupCapture, { serverUrl }),
  // Live SSE relay — `holder` should be the calling device panel's tabId so the main-process
  // ref-count releases the connection only once every panel watching that server has gone away.
  remoteNetworkStreamConnect: (serverUrl: string, holder?: string) =>
    ipcRenderer.invoke(IPC.RemoteNetworkStreamConnect, { serverUrl, holder }),
  remoteNetworkStreamDisconnect: (serverUrl: string, holder?: string) =>
    ipcRenderer.invoke(IPC.RemoteNetworkStreamDisconnect, { serverUrl, holder }),
  remoteNetworkSetEventNote: (serverUrl: string, id: string, note: string) =>
    ipcRenderer.invoke(IPC.RemoteNetworkSetEventNote, { serverUrl, id, note }),
  remoteNetworkGetTrafficRules: (serverUrl: string) =>
    ipcRenderer.invoke(IPC.RemoteNetworkGetTrafficRules, { serverUrl }),
  remoteNetworkSetDeviceTrafficRules: (serverUrl: string, deviceIp: string, rules: unknown) =>
    ipcRenderer.invoke(IPC.RemoteNetworkSetDeviceTrafficRules, { serverUrl, deviceIp, rules }),
  remoteNetworkReplayRequest: (
    serverUrl: string,
    payload: { deviceIp?: string; input: unknown; applyTrafficRules?: boolean; timeoutMs?: number }
  ) => ipcRenderer.invoke(IPC.RemoteNetworkReplayRequest, { serverUrl, ...payload }),
  remoteNetworkFind: (serverUrl: string, deviceIp: string, options: unknown) =>
    ipcRenderer.invoke(IPC.RemoteNetworkFind, { serverUrl, deviceIp, options }),
  remoteNetworkSetRecording: (serverUrl: string, deviceIps: string[], recording: boolean) =>
    ipcRenderer.invoke(IPC.RemoteNetworkSetRecording, { serverUrl, deviceIps, recording }),
  remoteNetworkExportPcap: (serverUrl: string, deviceIps?: string[]) =>
    ipcRenderer.invoke(IPC.RemoteNetworkExportPcap, { serverUrl, deviceIps }),
  remoteNetworkGetCaInfo: (serverUrl: string) =>
    ipcRenderer.invoke(IPC.RemoteNetworkGetCaInfo, { serverUrl }),
  remoteNetworkExportCaPem: (serverUrl: string) =>
    ipcRenderer.invoke(IPC.RemoteNetworkExportCaPem, { serverUrl }),
  remoteNetworkExportCaCert: (serverUrl: string) =>
    ipcRenderer.invoke(IPC.RemoteNetworkExportCaCert, { serverUrl }),

  // Get device info from remote location
  remoteDeviceInfo: (serverUrl: string, ip: string) => 
    ipcRenderer.invoke(IPC.RemoteDeviceInfo, { serverUrl, ip }),

  // Send key press via remote server
  remoteKeypress: (serverUrl: string, ip: string, key: string) => 
    ipcRenderer.invoke(IPC.RemoteKeypress, { serverUrl, ip, key }),

  // Launch app via remote server
  remoteLaunch: (serverUrl: string, ip: string, appId: string, params: unknown) => 
    ipcRenderer.invoke(IPC.RemoteLaunch, { serverUrl, ip, appId, params }),

  // Query device via remote server
  remoteQuery: (serverUrl: string, ip: string, endpoint: string) => 
    ipcRenderer.invoke(IPC.RemoteQuery, { serverUrl, ip, endpoint }),

  // POST to device via remote server
  remotePost: (serverUrl: string, ip: string, endpoint: string) => 
    ipcRenderer.invoke(IPC.RemotePost, { serverUrl, ip, endpoint }),

  // Input text via remote server
  remoteInputText: (serverUrl: string, ip: string, text: string) => 
    ipcRenderer.invoke(IPC.RemoteInputText, { serverUrl, ip, text }),

  // Deep link via remote server
  remoteDeeplink: (serverUrl: string, ip: string, appId: string, contentId: string, mediaType?: string, params?: Record<string, string>) =>
    ipcRenderer.invoke(IPC.RemoteDeeplink, { serverUrl, ip, appId, contentId, mediaType, params }),

  // Get app icon via remote server
  remoteGetIcon: (serverUrl: string, ip: string, appId: string) => 
    ipcRenderer.invoke(IPC.RemoteGetIcon, { serverUrl, ip, appId }),

  // Screenshot via remote server
  remoteScreenshot: (serverUrl: string, ip: string, password: string | undefined, options: { waitAfterTriggerMs?: number } | undefined) =>
    ipcRenderer.invoke(IPC.RemoteScreenshot, { serverUrl, ip, password, waitAfterTriggerMs: options?.waitAfterTriggerMs }),
  remoteVerifyDevAuth: (serverUrl: string, ip: string, password: string | undefined) =>
    ipcRenderer.invoke(IPC.RemoteVerifyDevAuth, { serverUrl, ip, password }),

  // Sideload via remote server with file upload from local machine. remoteDebug/serial
  // mirror the local `sideload(ip, filePath, password, remoteDebug, serial)` signature —
  // previously dropped here, which silently prevented "Enable Debugger" from
  // ever opening port 8081 on a remote-managed device.
  remoteSideloadUpload: (serverUrl: string, ip: string, filePath: string, password: string | undefined, remoteDebug?: boolean, serial?: string) =>
    ipcRenderer.invoke(IPC.RemoteSideloadUpload, { serverUrl, ip, filePath, password, remoteDebug, serial }),

  // Delete sideload via remote server
  remoteDeleteSideload: (serverUrl: string, ip: string, password: string | undefined) => 
    ipcRenderer.invoke(IPC.RemoteDeleteSideload, { serverUrl, ip, password }),

  // RALE wake via remote server
  remoteRaleWake: (serverUrl: string, ip: string, port: number) => 
    ipcRenderer.invoke(IPC.RemoteRaleWake, { serverUrl, ip, port }),

  // RALE connect via remote server
  remoteRaleConnect: (serverUrl: string, ip: string, port: number) => 
    ipcRenderer.invoke(IPC.RemoteRaleConnect, { serverUrl, ip, port }),

  // RALE command via remote server
  remoteRaleCommand: (serverUrl: string, connectionId: string, command: string, args: unknown) => 
    ipcRenderer.invoke(IPC.RemoteRaleCommand, { serverUrl, connectionId, command, args }),

  // RALE disconnect via remote server
  remoteRaleDisconnect: (serverUrl: string, connectionId: string) => 
    ipcRenderer.invoke(IPC.RemoteRaleDisconnect, { serverUrl, connectionId }),

  // ============================================
  // Telnet Debug Console (Port 8085)
  // ============================================
  
  // Connect to local device telnet (idempotent — reuses a healthy 8085 socket)
  telnetConnect: (ip: string) => ipcRenderer.invoke(IPC.TelnetConnect, { ip }),
  
  // Disconnect local telnet
  telnetDisconnect: (ip: string) => ipcRenderer.invoke(IPC.TelnetDisconnect, { ip }),
  /** One-way: a device tab was closed — main runs its per-device cleanup (removes our Fiddle channel). */
  deviceTabClosed: (ip: string) => ipcRenderer.send(IPC.DeviceTabClosed, { ip }),
  
  // Send command to local telnet
  telnetSend: (ip: string, command: string) => ipcRenderer.invoke(IPC.TelnetSend, { ip, command }),
  
  // Check local telnet status
  telnetStatus: (ip: string) => ipcRenderer.invoke(IPC.TelnetStatus, { ip }),
  
  // Connect to remote telnet via relay
  remoteTelnetConnect: (
    serverUrl: string,
    ip: string,
    options?: { skipRelayBuffer?: boolean }
  ) => ipcRenderer.invoke(IPC.RemoteTelnetConnect, { serverUrl, ip, skipRelayBuffer: options?.skipRelayBuffer }),
  
  // Disconnect remote telnet
  remoteTelnetDisconnect: (serverUrl: string, ip: string) => 
    ipcRenderer.invoke(IPC.RemoteTelnetDisconnect, { serverUrl, ip }),
  
  // Send command to remote telnet
  remoteTelnetSend: (serverUrl: string, ip: string, command: string) => 
    ipcRenderer.invoke(IPC.RemoteTelnetSend, { serverUrl, ip, command }),
  
  // Check remote telnet status
  remoteTelnetStatus: (serverUrl: string, ip: string) => 
    ipcRenderer.invoke(IPC.RemoteTelnetStatus, { serverUrl, ip }),

  // Clear relay-side telnet log buffer (8085 session stays open)
  remoteTelnetClearBuffer: (serverUrl: string, ip: string) =>
    ipcRenderer.invoke(IPC.RemoteTelnetClearBuffer, { serverUrl, ip }),
  
  // Telnet system consoles (8080 default / 8087) — Remote via IPC. Data is pushed on the same
  // `onTelnetSystemData` listener local devices use (main polls the relay's buffer itself).
  remoteTelnetSystemConnect: (serverUrl: string, ip: string, port?: number) =>
    ipcRenderer.invoke(IPC.RemoteTelnetSystemConnect, { serverUrl, ip, port }),

  remoteTelnetSystemDisconnect: (serverUrl: string, ip: string, port?: number) =>
    ipcRenderer.invoke(IPC.RemoteTelnetSystemDisconnect, { serverUrl, ip, port }),

  remoteTelnetSystemSend: (serverUrl: string, ip: string, command: string, port?: number) =>
    ipcRenderer.invoke(IPC.RemoteTelnetSystemSend, { serverUrl, ip, command, port }),

  remoteTelnetSystemStatus: (serverUrl: string, ip: string, port?: number) =>
    ipcRenderer.invoke(IPC.RemoteTelnetSystemStatus, { serverUrl, ip, port }),
  
  // Listen for telnet events
  onTelnetConnected: (callback: (data: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on(IPC.TelnetConnected, handler);
    return () => ipcRenderer.removeListener(IPC.TelnetConnected, handler);
  },
  
  onTelnetData: (callback: (data: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on(IPC.TelnetData, handler);
    return () => ipcRenderer.removeListener(IPC.TelnetData, handler);
  },
  
  onTelnetError: (callback: (data: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on(IPC.TelnetError, handler);
    return () => ipcRenderer.removeListener(IPC.TelnetError, handler);
  },
  
  onTelnetDisconnected: (callback: (data: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on(IPC.TelnetDisconnected, handler);
    return () => ipcRenderer.removeListener(IPC.TelnetDisconnected, handler);
  },

  onDeviceConnectionSuspect: (callback: (data: { ip: string }) => void) => {
    const handler = (_event: IpcRendererEvent, data: { ip: string }) => callback(data);
    ipcRenderer.on(IPC.DeviceConnectionSuspect, handler);
    return () => ipcRenderer.removeListener(IPC.DeviceConnectionSuspect, handler);
  },
  onDeviceConnectionAlive: (callback: (data: { ip: string }) => void) => {
    const handler = (_event: IpcRendererEvent, data: { ip: string }) => callback(data);
    ipcRenderer.on(IPC.DeviceConnectionAlive, handler);
    return () => ipcRenderer.removeListener(IPC.DeviceConnectionAlive, handler);
  },
  onSystemResumed: (callback: (data: { networkChanged: boolean }) => void) => {
    const handler = (_event: IpcRendererEvent, data: { networkChanged: boolean }) => callback(data);
    ipcRenderer.on(IPC.SystemResumed, handler);
    return () => ipcRenderer.removeListener(IPC.SystemResumed, handler);
  },

  // ============================================
  // BrightScript Debugger (debug protocol, port 8081) — local + remote session control, push events
  // ============================================
  // One shared definition for both windows that host the debug sidebar (see shared/ipc/debugger-bridge.ts).
  ...debuggerBridge(ipcRenderer),
  // TypeScript (RSG 2.0) debugger — same single-definition pattern (shared/ipc/ts-debugger-bridge.ts).
  ...tsDebuggerBridge(ipcRenderer),
  // Remote server debugger event stream lease (device panels hold it while open):
  remoteDebuggerStreamConnect: (serverUrl: string, holder?: string) =>
    ipcRenderer.invoke(IPC.RemoteDebuggerStreamConnect, { serverUrl, holder }),
  remoteDebuggerStreamDisconnect: (serverUrl: string, holder?: string) =>
    ipcRenderer.invoke(IPC.RemoteDebuggerStreamDisconnect, { serverUrl, holder }),

  // ============================================
  // Telnet System Consoles (8080 default / 8087)
  // ============================================

  // Connect to a local device text console. `{ reused: true }` means the Ports window already holds
  // the socket (no banner follows).
  telnetSystemConnect: (ip: string, port?: number) => ipcRenderer.invoke(IPC.TelnetSystemConnect, { ip, port }),

  // Disconnect — a no-op (`{ held: true }`) while the Ports window owns the socket.
  telnetSystemDisconnect: (ip: string, port?: number) => ipcRenderer.invoke(IPC.TelnetSystemDisconnect, { ip, port }),

  // Send a command line
  telnetSystemSend: (ip: string, command: string, port?: number) => ipcRenderer.invoke(IPC.TelnetSystemSend, { ip, command, port }),

  // Check local console status
  telnetSystemStatus: (ip: string, port?: number) => ipcRenderer.invoke(IPC.TelnetSystemStatus, { ip, port }),

  // Listen for console data events — `{ ip, port, connectionId, data, isRemote?, serverUrl? }`, local and remote alike
  onTelnetSystemData: (callback: (data: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on(IPC.TelnetSystemData, handler);
    return () => ipcRenderer.removeListener(IPC.TelnetSystemData, handler);
  },

  // Open (or focus) the Ports window for one device — the Console card header's pop-out button.
  openPortTerminal: (device: { ip: string; kind?: 'local' | 'remote' | 'rce'; serverUrl?: string | null; accountName?: string; name?: string; serialNumber?: string; locationName?: string; debuggerSupported?: boolean }) =>
    ipcRenderer.invoke(IPC.PortTerminalOpen, device),
  // Pop a viewer modal (formatted JSON/XML, URL, Queries Tree View) out into its own window (main/viewer-window.ts).
  openViewer: (payload: unknown) => ipcRenderer.invoke(IPC.ViewerOpen, payload),

  // ============================================
  // Settings Storage (file-based)
  // ============================================
  
  // Get a setting value
  getSetting: (key: string) => ipcRenderer.invoke(IPC.SettingsGet, key),
  
  // Set a setting value
  setSetting: (key: string, value: unknown) => ipcRenderer.invoke(IPC.SettingsSet, key, value),
  
  // Delete a setting
  deleteSetting: (key: string) => ipcRenderer.invoke(IPC.SettingsDelete, key),

  // ============================================
  // Encrypted Secret Store (developer passwords)
  // Backed by Electron `safeStorage` in the main process. The renderer
  // hydrates an in-memory cache from `secretsGetAll` on boot, then uses the
  // sync `getStoredPassword/savePassword/removePassword` helpers in
  // `renderer/modules/utils/storage.ts`. Writes fan out as fire-and-forget
  // IPC calls below.
  // ============================================
  secretsStatus: () => ipcRenderer.invoke(IPC.SecretsStatus),
  secretsGetAll: () => ipcRenderer.invoke(IPC.SecretsGetAll),
  secretsSetPassword: (serial: string, password: string) =>
    ipcRenderer.invoke(IPC.SecretsSetPassword, { serial, password }),
  secretsDeletePassword: (serial: string) =>
    ipcRenderer.invoke(IPC.SecretsDeletePassword, { serial }),
  secretsMigrateLegacy: (entries: Record<string, string>) =>
    ipcRenderer.invoke(IPC.SecretsMigrateLegacy, { entries }),
  onSecretsPasswordUpdated: (callback: (serial: string, password: string) => void) => {
    const handler = (_e: IpcRendererEvent, payload: { serial: string; password: string }) =>
      callback(payload?.serial, payload?.password);
    ipcRenderer.on(IPC.SecretsPasswordUpdated, handler);
    return () => ipcRenderer.removeListener(IPC.SecretsPasswordUpdated, handler);
  },
  
  // ============================================
  // Developer Mode
  // ============================================
  
  // Get developer mode state
  getDeveloperMode: () => ipcRenderer.invoke(IPC.GetDeveloperMode),
  
  // Set developer mode state
  setDeveloperMode: (enabled: boolean) => ipcRenderer.invoke(IPC.SetDeveloperMode, enabled),
  
  // Listen for developer mode changes from menu
  onDeveloperModeChanged: (callback: (enabled: boolean) => void) => {
    const handler = (_event: IpcRendererEvent, enabled: boolean) => callback(enabled);
    ipcRenderer.on(IPC.DeveloperModeChanged, handler);
    return () => ipcRenderer.removeListener(IPC.DeveloperModeChanged, handler);
  },

  // ============================================
  // Privacy Mode
  // ============================================
  
  // Get privacy mode state
  getPrivacyMode: () => ipcRenderer.invoke(IPC.GetPrivacyMode),
  
  // Set privacy mode state
  setPrivacyMode: (enabled: boolean) => ipcRenderer.invoke(IPC.SetPrivacyMode, enabled),
  
  // Listen for privacy mode changes from menu
  onPrivacyModeChanged: (callback: (enabled: boolean) => void) => {
    const handler = (_event: IpcRendererEvent, enabled: boolean) => callback(enabled);
    ipcRenderer.on(IPC.PrivacyModeChanged, handler);
    return () => ipcRenderer.removeListener(IPC.PrivacyModeChanged, handler);
  },

  // Listen for language changes so the window can retranslate in place (no reload).
  onLocaleChanged: (callback: (pref: string) => void) => {
    const handler = (_event: IpcRendererEvent, pref: string) => callback(pref);
    ipcRenderer.on(IPC.LocaleChanged, handler);
    return () => ipcRenderer.removeListener(IPC.LocaleChanged, handler);
  },

  // Listen for debug logging changes from File menu
  onDebugLoggingChanged: (callback: (enabled: boolean) => void) => {
    const handler = (_event: IpcRendererEvent, enabled: boolean) => callback(enabled);
    ipcRenderer.on(IPC.DebugLoggingChanged, handler);
    return () => ipcRenderer.removeListener(IPC.DebugLoggingChanged, handler);
  },

  // Listen for an uncaught main-process error (crash-report modal)
  onMainProcessError: (
    callback: (payload: { message: string; stack: string; timestamp: number }) => void
  ) => {
    const handler = (_event: IpcRendererEvent, payload: { message: string; stack: string; timestamp: number }) =>
      callback(payload);
    ipcRenderer.on(IPC.MainProcessError, handler);
    return () => ipcRenderer.removeListener(IPC.MainProcessError, handler);
  },

  // App version + OS platform/release (crash-report modal Environment section)
  getAppInfo: () => ipcRenderer.invoke(IPC.GetAppInfo),

  // Persisted app settings changed (Settings window save) — reload timing + connection poll
  /** Main → renderer: a device's RSG project record changed (install, link, unlink from any window). */
  onRsgProjectsChanged: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on(IPC.RsgProjectsChanged, handler);
    return () => ipcRenderer.removeListener(IPC.RsgProjectsChanged, handler);
  },
  onAppSettingsUpdated: (callback: (data: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on(IPC.AppSettingsUpdated, handler);
    return () => ipcRenderer.removeListener(IPC.AppSettingsUpdated, handler);
  },

  // ============================================
  // Network Inspector (local hotspot traffic capture)
  // ============================================
  networkInspectorGetStatus: () => ipcRenderer.invoke(IPC.NetworkInspectorGetStatus),
  networkInspectorGetEvents: (deviceIp: string, limit?: number, sinceSeq?: number) =>
    ipcRenderer.invoke(IPC.NetworkInspectorGetEvents, { deviceIp, limit, sinceSeq }),
  networkInspectorGetEventDetail: (id: string) =>
    ipcRenderer.invoke(IPC.NetworkInspectorGetEventDetail, { id }),
  networkInspectorSetEventNote: (payload: { id: string; note: string }) =>
    ipcRenderer.invoke(IPC.NetworkInspectorSetEventNote, payload),
  networkInspectorFind: (deviceIp: string, options: unknown) =>
    ipcRenderer.invoke(IPC.NetworkInspectorFind, { deviceIp, options }),
  networkInspectorClearEvents: (deviceIps?: string[]) =>
    ipcRenderer.invoke(IPC.NetworkInspectorClearEvents, { deviceIps }),
  networkInspectorSetRecording: (payload: { deviceIps: string[]; recording: boolean }) =>
    ipcRenderer.invoke(IPC.NetworkInspectorSetRecording, payload),
  networkInspectorExportPcap: (deviceIps?: string[]) =>
    ipcRenderer.invoke(IPC.NetworkInspectorExportPcap, { deviceIps }),
  networkInspectorGetCaInfo: () => ipcRenderer.invoke(IPC.NetworkInspectorGetCaInfo),
  networkInspectorExportCaPem: () => ipcRenderer.invoke(IPC.NetworkInspectorExportCaPem),
  networkInspectorExportCaCert: () => ipcRenderer.invoke(IPC.NetworkInspectorExportCaCert),
  networkInspectorInstallBpfAccess: () => ipcRenderer.invoke(IPC.NetworkInspectorInstallBpfAccess),
  networkInspectorGetTrafficRules: () => ipcRenderer.invoke(IPC.NetworkInspectorGetTrafficRules),
  /** Open the Settings window, optionally navigated to a section (e.g. 'network-inspector'). */
  openSettings: (section?: string, highlightId?: string, toolRequestId?: string) => ipcRenderer.send(IPC.SettingsOpen, { section, highlightId, toolRequestId }),
  networkInspectorSetDeviceTrafficRules: (deviceIp: string, rules: unknown) =>
    ipcRenderer.invoke(IPC.NetworkInspectorSetDeviceTrafficRules, { deviceIp, rules }),
  /** Replay / Edit & Resend — re-issue a captured request from the host; result arrives as a new
   *  'Replayed' row on the existing capture-events channel (the invoke return lets the renderer
   *  select it immediately). */
  networkInspectorReplayRequest: (payload: {
    deviceIp: string;
    input: unknown;
    applyTrafficRules?: boolean;
    timeoutMs?: number;
  }) => ipcRenderer.invoke(IPC.NetworkInspectorReplayRequest, payload),
  /** Map Local — open a native file picker for a mock rule's response-body source file. */
  networkInspectorPickMockFile: () => ipcRenderer.invoke(IPC.NetworkInspectorPickMockFile),
  onNetworkInspectorStatus: (callback: (status: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, status: unknown) => callback(status);
    ipcRenderer.on(IPC.NetworkInspectorStatus, handler);
    return () => ipcRenderer.removeListener(IPC.NetworkInspectorStatus, handler);
  },
  onNetworkInspectorCaptureEvents: (callback: (events: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, events: unknown) => callback(events);
    ipcRenderer.on(IPC.NetworkInspectorCaptureEvents, handler);
    return () => ipcRenderer.removeListener(IPC.NetworkInspectorCaptureEvents, handler);
  },
  onNetworkInspectorDeviceJoined: (callback: (payload: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on(IPC.NetworkInspectorDeviceJoined, handler);
    return () => ipcRenderer.removeListener(IPC.NetworkInspectorDeviceJoined, handler);
  },
  onNetworkInspectorDeviceLeft: (callback: (payload: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on(IPC.NetworkInspectorDeviceLeft, handler);
    return () => ipcRenderer.removeListener(IPC.NetworkInspectorDeviceLeft, handler);
  },
  onNetworkInspectorDeviceDiscovered: (callback: (payload: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on(IPC.NetworkInspectorDeviceDiscovered, handler);
    return () => ipcRenderer.removeListener(IPC.NetworkInspectorDeviceDiscovered, handler);
  },
  // `payload` carries `{ isRemote, serverUrl }` when this came from a remote server's relay
  // (see createSseRelay/networkStreamRelay in main/ipc/remote-handlers.ts); undefined for a
  // local-origin clear. Forwarded (not discarded) so app.ts's fan-out can scope which panels react.
  onNetworkInspectorClientsCleared: (callback: (payload?: { isRemote?: boolean; serverUrl?: string }) => void) => {
    const handler = (_event: IpcRendererEvent, payload?: { isRemote?: boolean; serverUrl?: string }) => callback(payload);
    ipcRenderer.on(IPC.NetworkInspectorClientsCleared, handler);
    return () => ipcRenderer.removeListener(IPC.NetworkInspectorClientsCleared, handler);
  },

  // ============================================
  // Sideload Relay (push one build to many devices)
  // ============================================

  sideloadRelayGetStatus: () => ipcRenderer.invoke(IPC.SideloadRelayGetStatus),
  sideloadRelayGetConfig: () => ipcRenderer.invoke(IPC.SideloadRelayGetConfig),
  sideloadRelayApplySettings: (payload: unknown) =>
    ipcRenderer.invoke(IPC.SideloadRelayApplySettings, payload),
  sideloadRelaySeedTargets: (includeSubnetScan?: boolean) =>
    ipcRenderer.invoke(IPC.SideloadRelaySeedTargets, { includeSubnetScan }),
  sideloadRelayValidatePassword: (payload: {
    ip: string;
    serial?: string;
    remote?: boolean;
    serverUrl?: string;
    password: string;
  }) => ipcRenderer.invoke(IPC.SideloadRelayValidatePassword, payload),
  sideloadRelayToggleDevice: (payload: {
    ip: string;
    serial?: string;
    name?: string;
    location?: string;
    remote?: boolean;
    serverUrl?: string;
    locationId?: string;
    enabled: boolean;
  }) => ipcRenderer.invoke(IPC.SideloadRelayToggleDevice, payload),
  onSideloadRelayStatus: (callback: (status: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, status: unknown) => callback(status);
    ipcRenderer.on(IPC.SideloadRelayStatus, handler);
    return () => ipcRenderer.removeListener(IPC.SideloadRelayStatus, handler);
  },
  onSideloadRelayConfigChanged: (callback: (config: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, config: unknown) => callback(config);
    ipcRenderer.on(IPC.SideloadRelayConfigChanged, handler);
    return () => ipcRenderer.removeListener(IPC.SideloadRelayConfigChanged, handler);
  },
  onSideloadRelayDeviceRemoved: (callback: (payload: { name: string }) => void) => {
    const handler = (_event: IpcRendererEvent, payload: { name: string }) => callback(payload);
    ipcRenderer.on(IPC.SideloadRelayDeviceRemoved, handler);
    return () => ipcRenderer.removeListener(IPC.SideloadRelayDeviceRemoved, handler);
  },
  onSideloadRelayRunStarted: (callback: (run: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, run: unknown) => callback(run);
    ipcRenderer.on(IPC.SideloadRelayRunStarted, handler);
    return () => ipcRenderer.removeListener(IPC.SideloadRelayRunStarted, handler);
  },
  onSideloadRelayResult: (callback: (result: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, result: unknown) => callback(result);
    ipcRenderer.on(IPC.SideloadRelayResult, handler);
    return () => ipcRenderer.removeListener(IPC.SideloadRelayResult, handler);
  },

  // ============================================
  // BrightScript Fiddle (standalone window)
  // ============================================

  /** File menu "Open Fiddle" → main asks renderer for a device snapshot, renderer responds with openFiddle. */
  onOpenFiddleRequested: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on(IPC.FiddleOpen, handler);
    return () => ipcRenderer.removeListener(IPC.FiddleOpen, handler);
  },

  /** Open the Fiddle window with a device snapshot supplied by the main renderer. */
  openFiddle: (payload: { devices: unknown[]; initialDeviceId?: string | null }) =>
    ipcRenderer.send(IPC.FiddleOpen, payload),

  /** File menu "Application Packager" → same round trip as Fiddle; the Packager window then rides the Fiddle device pushes. */
  onOpenPackagerRequested: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on(IPC.PackagerOpen, handler);
    return () => ipcRenderer.removeListener(IPC.PackagerOpen, handler);
  },
  openPackager: (payload: { devices: unknown[]; initialDeviceId?: string | null }) =>
    ipcRenderer.send(IPC.PackagerOpen, payload),

  /** Push fresh device snapshots to any open Fiddle windows. */
  pushFiddleDevices: (payload: { devices: unknown[] }) =>
    ipcRenderer.send(IPC.FiddlePushDevices, payload),

  /** Push a scan status (e.g. spinner on/off) to any open Fiddle windows. */
  pushFiddleScanStatus: (payload: { scanning: boolean }) =>
    ipcRenderer.send(IPC.FiddleScanStatus, payload),

  /** Fiddle window asked for a fresh device list. */
  onFiddleRefreshRequested: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on(IPC.FiddleRefreshDevices, handler);
    return () => ipcRenderer.removeListener(IPC.FiddleRefreshDevices, handler);
  },

  /** Main process detected an auth failure for `deviceId` and wants the
   * renderer to wipe the persisted developer password so subsequent Fiddle
   * (or other) actions re-prompt rather than silently retrying a stale
   * password. */
  onFiddleClearPasswordRequested: (
    callback: (payload: { deviceId: string }) => void
  ) => {
    const handler = (_event: IpcRendererEvent, payload: { deviceId: string }) =>
      callback(payload);
    ipcRenderer.on(IPC.FiddleClearPasswordRequest, handler);
    return () => ipcRenderer.removeListener(IPC.FiddleClearPasswordRequest, handler);
  }
});

// Shared pure logic from roku-dev-studio-api (renderer has nodeIntegration: false)
contextBridge.exposeInMainWorld('rokuNormalize', {
  normalizeRaleFunctions: (raw: unknown) => normalizeRaleFunctions(raw),
  positionalizeFunctionParams: (fns: unknown, functionName: string, raw: unknown) => positionalizeFunctionParams(fns as never, functionName, raw),
  parseGetExternalControlFunctionsResponse: (raleResult: unknown) =>
    parseGetExternalControlFunctionsResponse(raleResult)
});

contextBridge.exposeInMainWorld('actionScriptWaitCore', {
  parseMediaPlayerXml: (xmlText: string) => actionScriptWaitCore.parseMediaPlayerXml(xmlText),
  evaluateWaitCheck: (check: unknown, data: unknown) => actionScriptWaitCore.evaluateWaitCheck(check, data),
  sleepWithStop: (ms: number, shouldStop: unknown, chunkMs?: number) =>
    actionScriptWaitCore.sleepWithStop(ms, shouldStop, chunkMs),
  isValidMediaPlayerState: (state: unknown) => actionScriptWaitCore.isValidMediaPlayerState(state),
  resolveMediaPlayerWaitExpectedState: (condition: unknown) =>
    actionScriptWaitCore.resolveMediaPlayerWaitExpectedState(condition)
});

contextBridge.exposeInMainWorld('actionScriptVariables', {
  isValidOutputName: (name: unknown) => actionScriptVariables.isValidOutputName(name),
  getAssignToVarName: (step: unknown) => actionScriptVariables.getAssignToVarName(step),
  validateOutputFields: (script: unknown) => actionScriptVariables.validateOutputFields(script),
  resolveStepWithVariables: (step: unknown, variables: unknown) =>
    actionScriptVariables.resolveStepWithVariables(step, variables),
  raleCommandSupportsAssignToVar: (command: unknown) => actionScriptVariables.raleCommandSupportsAssignToVar(command),
  parseVariableDotPath: (pathStr: unknown) => actionScriptVariables.parseVariableDotPath(pathStr)
});

// Canonical Action Script validator — single source of truth for the rules
// the Builder, the headless CLI, and the MCP `validate_script` tool all
// enforce. See `.discussion-docs/unified-action-script-validation.md`.
contextBridge.exposeInMainWorld('actionScriptValidator', {
  validateScript: (input: unknown, options?: unknown) => actionScriptValidator.validateScript(input, options || {}),
  /**
   * Validate + normalize wire args for a `raleCommand` step. The renderer's
   * Action Script Executor (`executor-engine.ts`) and the Builder UI both
   * call this through the preload bridge so the rules stay in lock-step
   * with the canonical validator's deep raleCommand check.
   */
  validateRaleCommandArgs: (command: unknown, args: unknown) =>
    actionScriptRaleCommandArgs.validateAndNormalizeRaleCommandArgs(command, args)
});

contextBridge.exposeInMainWorld('actionScriptIf', {
  evaluateIfConditionOnce: (
    condition: unknown,
    variables: unknown,
    api: unknown,
    raleCommand: unknown
  ) =>
    actionScriptIfEval.evaluateIfConditionOnce(
      condition,
      variables,
      api,
      typeof raleCommand === 'function' ? raleCommand : null
    ),
  evaluateIfStepOnce: (step: unknown, variables: unknown, api: unknown, raleCommand: unknown) =>
    actionScriptIfEval.evaluateIfStepOnce(
      step,
      variables,
      api,
      typeof raleCommand === 'function' ? raleCommand : null
    ),
  validateIfConditionShape: (cond: unknown, mediaPlayerStateValues: unknown) =>
    actionScriptIfEval.validateIfConditionShape(cond, mediaPlayerStateValues || []),
  RALE_NODE_FIELD_OPERATORS: actionScriptNodeFieldConstants.RALE_NODE_FIELD_OPERATORS,
  OPS_NEED_VALUE: Array.from(actionScriptNodeFieldConstants.OPS_NEED_VALUE),
  // `app-ui-node` conditions (ECP /query/app-ui) — pure helpers shared with the headless runner.
  checkAppUiNodeCondition: (cond: unknown) => appUiTree.checkAppUiNodeCondition(cond),
  evaluateAppUiNodeCondition: (cond: unknown, xml: unknown) => appUiTree.evaluateAppUiNodeCondition(cond, xml),
  describeAppUiNodeCondition: (cond: unknown) => appUiTree.describeAppUiNodeCondition(cond)
});

const rdsPlatform =
  typeof process !== 'undefined' && typeof process.platform === 'string' ? process.platform : 'unknown';
contextBridge.exposeInMainWorld('rdsShell', {
  platform: rdsPlatform,
  appMenuAction: (action: string) => ipcRenderer.invoke(IPC.AppMenuAction, action),
  showAboutDialog: () => ipcRenderer.invoke(IPC.ShowAboutDialog),
  minimizeWindow: () => ipcRenderer.send(IPC.MainWindowMinimize),
  toggleMaximizeWindow: () => ipcRenderer.send(IPC.MainWindowToggleMaximize),
  closeWindow: () => ipcRenderer.send(IPC.MainWindowClose),
  isMainWindowMaximized: () => ipcRenderer.invoke(IPC.IsMainWindowMaximized) as Promise<{ maximized?: boolean }>,
  onMainWindowMaximizeChanged: (callback: (maximized: boolean) => void) => {
    const handler = (_event: IpcRendererEvent, maximized: boolean) => callback(!!maximized);
    ipcRenderer.on(IPC.MainWindowMaximizeChanged, handler);
    return () => ipcRenderer.removeListener(IPC.MainWindowMaximizeChanged, handler);
  },
  /**
   * Subscribe to webContents zoom-factor changes (View > Zoom In/Out/Reset,
   * ⌘=/⌘-/⌘0, Ctrl+wheel). Main also fires this once on `did-finish-load`
   * so the renderer can sync `--app-zoom` before first paint and the
   * frameless title bar starts at the correct screen-pixel size. Returns
   * an unsubscribe fn. See `apps/roku-dev-studio/main.ts::applyZoomFactor`.
   */
  onAppZoomChanged: (callback: (factor: number) => void) => {
    const handler = (_event: IpcRendererEvent, payload: { factor: number }) => {
      const factor = payload && typeof payload.factor === 'number' ? payload.factor : 1;
      callback(factor);
    };
    ipcRenderer.on(IPC.AppZoomChanged, handler);
    return () => ipcRenderer.removeListener(IPC.AppZoomChanged, handler);
  },
  /**
   * Request a zoom step from the title-bar indicator. Main re-uses its
   * `zoomIn`/`zoomOut`/`resetZoom` (clamped + broadcast via `AppZoomChanged`),
   * so the renderer never sets the zoom factor itself — the indicator label
   * + visibility update from the broadcast above.
   */
  zoomIn: () => ipcRenderer.send(IPC.AppZoomChange, { direction: 'in' }),
  zoomOut: () => ipcRenderer.send(IPC.AppZoomChange, { direction: 'out' }),
  zoomReset: () => ipcRenderer.send(IPC.AppZoomChange, { direction: 'reset' })
});

// MCP bridge: renderer pushes selected-device + App Connector state to main so
// the bundled MCP server can serve live tools. Main may also push a "drop this
// Action Script into the Builder" request from an external agent.
contextBridge.exposeInMainWorld('rdsMcpBridge', {
  reportState: (payload: unknown) => ipcRenderer.send(IPC.McpBridgeReportState, payload),
  ackDrop: (payload: { correlationId: string; ok: boolean; error?: string }) =>
    ipcRenderer.send(IPC.McpBridgeDropScriptResult, payload),
  onDropScript: (
    callback: (payload: {
      correlationId: string;
      script: unknown;
      targetSerial?: string;
      targetIp?: string;
    }) => void
  ) => {
    const handler = (
      _event: IpcRendererEvent,
      payload: { correlationId: string; script: unknown; targetSerial?: string; targetIp?: string }
    ) => callback(payload);
    ipcRenderer.on(IPC.McpBridgeDropScript, handler);
    return () => ipcRenderer.removeListener(IPC.McpBridgeDropScript, handler);
  },
  ackFunctions: (payload: {
    correlationId: string;
    ok: boolean;
    status?: string;
    functions?: unknown[];
    error?: string;
  }) => ipcRenderer.send(IPC.McpBridgeFunctionsResult, payload),
  onFunctionsRequest: (
    callback: (payload: { correlationId: string; targetSerial?: string; targetIp?: string }) => void
  ) => {
    const handler = (
      _event: IpcRendererEvent,
      payload: { correlationId: string; targetSerial?: string; targetIp?: string }
    ) => callback(payload);
    ipcRenderer.on(IPC.McpBridgeFunctionsRequest, handler);
    return () => ipcRenderer.removeListener(IPC.McpBridgeFunctionsRequest, handler);
  },
  ackConnect: (payload: { correlationId: string; ok: boolean; device?: unknown; error?: string }) =>
    ipcRenderer.send(IPC.McpBridgeConnectResult, payload),
  onConnectRequest: (
    callback: (payload: { correlationId: string; targetSerial?: string; targetIp?: string }) => void
  ) => {
    const handler = (
      _event: IpcRendererEvent,
      payload: { correlationId: string; targetSerial?: string; targetIp?: string }
    ) => callback(payload);
    ipcRenderer.on(IPC.McpBridgeConnectRequest, handler);
    return () => ipcRenderer.removeListener(IPC.McpBridgeConnectRequest, handler);
  },
  ackTool: (payload: { correlationId: string; ok: boolean; data?: unknown; error?: string }) =>
    ipcRenderer.send(IPC.McpBridgeToolResult, payload),
  onToolRequest: (
    callback: (payload: {
      correlationId: string;
      tool: string;
      args: unknown;
      targetSerial?: string;
      targetIp?: string;
    }) => void
  ) => {
    const handler = (
      _event: IpcRendererEvent,
      payload: {
        correlationId: string;
        tool: string;
        args: unknown;
        targetSerial?: string;
        targetIp?: string;
      }
    ) => callback(payload);
    ipcRenderer.on(IPC.McpBridgeToolRequest, handler);
    return () => ipcRenderer.removeListener(IPC.McpBridgeToolRequest, handler);
  },
  onAgentAction: (
    callback: (payload: {
      level: 'info' | 'destructive';
      summary: string;
      ip?: string | null;
      details?: Record<string, unknown>;
    }) => void
  ) => {
    const handler = (
      _event: IpcRendererEvent,
      payload: {
        level: 'info' | 'destructive';
        summary: string;
        ip?: string | null;
        details?: Record<string, unknown>;
      }
    ) => callback(payload);
    ipcRenderer.on(IPC.McpBridgeAgentAction, handler);
    return () => ipcRenderer.removeListener(IPC.McpBridgeAgentAction, handler);
  },
  onAgentScreenshot: (
    callback: (payload: {
      ip: string;
      dataUrl: string;
      filename: string;
      bytes: number;
      mimeType: string;
    }) => void
  ) => {
    const handler = (
      _event: IpcRendererEvent,
      payload: { ip: string; dataUrl: string; filename: string; bytes: number; mimeType: string }
    ) => callback(payload);
    ipcRenderer.on(IPC.McpBridgeAgentScreenshot, handler);
    return () => ipcRenderer.removeListener(IPC.McpBridgeAgentScreenshot, handler);
  },
  ackStoredPassword: (payload: { correlationId: string; password?: string }) =>
    ipcRenderer.send(IPC.McpBridgeStoredPasswordResult, payload),
  onStoredPasswordRequest: (
    callback: (payload: { correlationId: string; serial: string }) => void
  ) => {
    const handler = (
      _event: IpcRendererEvent,
      payload: { correlationId: string; serial: string }
    ) => callback(payload);
    ipcRenderer.on(IPC.McpBridgeStoredPasswordRequest, handler);
    return () => ipcRenderer.removeListener(IPC.McpBridgeStoredPasswordRequest, handler);
  }
});

/**
 * Agent Tool Requests — main-window surface. Only the one-time first-launch notice lives here
 * (design §13.2); the queue itself is managed from the Settings window (preload-settings.ts).
 */
contextBridge.exposeInMainWorld('rdsToolRequests', {
  /** Main asks this window to show the dismissible "Agents can now suggest new tools" notice. */
  onFirstLaunchNotice: (callback: () => void) => {
    const handler = (_event: IpcRendererEvent) => callback();
    ipcRenderer.on(IPC.ToolRequestsFirstLaunchNotice, handler);
    return () => ipcRenderer.removeListener(IPC.ToolRequestsFirstLaunchNotice, handler);
  },
  /** The notice was dismissed or its link followed — record it as seen, forever. */
  noticeSeen: () => ipcRenderer.invoke(IPC.ToolRequestsNoticeSeen),
  /** Once per load, a few seconds in: New requests are waiting (count + the newest id to land on). */
  onPendingNotice: (callback: (payload: { count: number; latestId: string }) => void) => {
    const handler = (_event: IpcRendererEvent, payload: { count: number; latestId: string }) => callback(payload);
    ipcRenderer.on(IPC.ToolRequestsPendingNotice, handler);
    return () => ipcRenderer.removeListener(IPC.ToolRequestsPendingNotice, handler);
  }
});

contextBridge.exposeInMainWorld('rdsUpdater', {
  check: () => ipcRenderer.invoke(IPC.UpdaterCheck),
  download: () => ipcRenderer.invoke(IPC.UpdaterDownload),
  install: () => ipcRenderer.invoke(IPC.UpdaterInstall),
  getLatestReleaseInfo: () => ipcRenderer.invoke(IPC.UpdaterLatestReleaseInfo),
  getStatus: () => ipcRenderer.invoke(IPC.UpdaterStatus),
  onStatus: (callback: (status: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, status: unknown) => callback(status);
    ipcRenderer.on(IPC.UpdaterStatus, handler);
    return () => ipcRenderer.removeListener(IPC.UpdaterStatus, handler);
  }
});
