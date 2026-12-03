import type { IpcRendererEvent } from 'electron';
import { IPC } from './shared/ipc/channels';

const { contextBridge, ipcRenderer } = require('electron');

const on = <T,>(channel: string) => (callback: (data: T) => void) => {
  const handler = (_event: IpcRendererEvent, data: T) => callback(data);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('packager', {
  setPrivacyMode: (enabled: boolean) => ipcRenderer.invoke(IPC.SetPrivacyMode, enabled),
  /** Window loaded → main replies with `onInit` (device snapshot, initial selection, save folder). */
  ready: () => ipcRenderer.send(IPC.PackagerReady),
  /** Ask the main renderer for a fresh device scan; the result arrives via `onDevicesUpdate`. */
  refreshDevices: () => ipcRenderer.send(IPC.FiddleRefreshDevices),

  // `serverUrl` marks an RDS Relay device; a cloud device's `ip` is its serial — main resolves the transport.
  inspectDevice: (payload: { ip: string; serverUrl?: string | null; password: string }) => ipcRenderer.invoke(IPC.PackagerInspectDevice, payload),
  createPackage: (payload: { ip: string; serverUrl?: string | null; password: string; signingPassword: string; appName: string; appVersion: string; folder: string; fileName: string }) =>
    ipcRenderer.invoke(IPC.PackagerCreate, payload),
  rekey: (payload: { ip: string; serverUrl?: string | null; password: string; signingPassword: string; pkgPath: string }) => ipcRenderer.invoke(IPC.PackagerRekey, payload),
  genkey: (payload: { ip: string; serverUrl?: string | null }) => ipcRenderer.invoke(IPC.PackagerGenkey, payload),
  chooseFolder: (current: string | null) => ipcRenderer.invoke(IPC.PackagerChooseFolder, current),
  choosePkg: () => ipcRenderer.invoke(IPC.PackagerChoosePkg),
  reveal: (file: string) => ipcRenderer.invoke(IPC.PackagerReveal, file),
  signingSecret: (payload: { devId: string; action: 'get' | 'set' | 'delete'; password?: string }) =>
    ipcRenderer.invoke(IPC.PackagerSigningSecret, payload),

  onInit: on<unknown>(IPC.PackagerInit),
  onDevicesUpdate: on<unknown>(IPC.FiddleDevicesUpdate),
  onScanStatus: on<{ scanning: boolean }>(IPC.FiddleScanStatus),

  // Privacy Mode + live locale + crash capture: the same surface every child window exposes.
  getPrivacyMode: () => ipcRenderer.invoke(IPC.GetPrivacyMode) as Promise<{ enabled: boolean }>,
  onPrivacyModeChanged: (callback: (enabled: boolean) => void) => on<boolean>(IPC.PrivacyModeChanged)((v) => callback(!!v)),
  getLocale: () => ipcRenderer.invoke(IPC.GetLocale) as Promise<string>,
  onLocaleChanged: on<string>(IPC.LocaleChanged),
  getSetting: (key: string) => ipcRenderer.invoke(IPC.SettingsGet, key),
  getAppInfo: () => ipcRenderer.invoke(IPC.GetAppInfo),
  openExternal: (url: string) => ipcRenderer.invoke(IPC.ShellOpenExternal, url)
});
