/**
 * Preload for the Viewer window (renderer/viewer.html): a popped-out viewer modal. The window is
 * bound to its snapshot by main (`viewer-window.ts` keys it on the BrowserWindow), so the bridge only
 * fetches it. No `openViewer` here on purpose — a pop-out cannot pop out again.
 */
import { IPC } from './shared/ipc/channels';
import type { IpcRendererEvent } from 'electron';

const { contextBridge, ipcRenderer } = require('electron');
// `renderer/modules/utils/constants.ts` (reached through the utils barrel the Queries tree modal imports)
// throws at import time unless the preload exposed these — same subset the main preload publishes.
const sharedConstants = require('../../packages/roku-dev-studio-api/dist/lib/shared-constants.js');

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

contextBridge.exposeInMainWorld('roku', {
  setPrivacyMode: (enabled: boolean) => ipcRenderer.invoke(IPC.SetPrivacyMode, enabled),
  /** The snapshot this window was opened for (`ViewerPayload`), or null if main has none for it. */
  getViewerPayload: () => ipcRenderer.invoke(IPC.ViewerGetPayload),
  // The modals' own Copy / Open in Browser buttons.
  copyToClipboard: (text: string) => ipcRenderer.invoke(IPC.ClipboardWrite, text),
  openExternal: (url: string) => ipcRenderer.invoke(IPC.ShellOpenExternal, url),
  // Crash capture + live locale: the same surface every child window exposes.
  getSetting: (key: string) => ipcRenderer.invoke(IPC.SettingsGet, key),
  getAppInfo: () => ipcRenderer.invoke(IPC.GetAppInfo),
  getLocale: () => ipcRenderer.invoke(IPC.GetLocale) as Promise<string>,
  onLocaleChanged: (callback: (pref: string) => void) => {
    const handler = (_e: IpcRendererEvent, pref: string) => callback(pref);
    ipcRenderer.on(IPC.LocaleChanged, handler);
    return () => ipcRenderer.removeListener(IPC.LocaleChanged, handler);
  }
});
