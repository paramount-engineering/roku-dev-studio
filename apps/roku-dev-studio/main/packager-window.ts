/**
 * Standalone window: Application Packager — sign the selected device's dev slot into a `.pkg`,
 * rekey it from a signed package, or generate a signing key. Shell cloned from fiddle-window.ts.
 * Device snapshots ride the Fiddle channels (`FiddlePushDevices` / `FiddleRefreshDevices` /
 * `FiddleScanStatus`) — `ipcMain.on` takes a second listener, so the main renderer needs no
 * Packager-specific wiring beyond the open round trip.
 */

import type { BrowserWindow as ElectronBrowserWindow, IpcMain } from 'electron';
import { childWindowFrameOptions } from './child-window-frame';
import { IPC } from '../shared/ipc/channels';
import { S } from '../shared/strings/index';
import { setupZoomGuards } from './window-zoom';
import { mainError } from './log.js';
import type { FiddleDeviceSnapshotEntry } from './fiddle-window';
import { registerPackagerHandlers, packagerDefaultFolder } from './ipc/packager-handlers';

const fs = require('fs');
const path = require('path');
const { BrowserWindow, screen } = require('electron') as typeof import('electron');

type PackagerWindowState = { devices: FiddleDeviceSnapshotEntry[]; initialDeviceId: string | null };

const windowsById = new Map<number, ElectronBrowserWindow>();
const stateByWindowId = new Map<number, PackagerWindowState>();
let registered = false;

export function registerPackagerIpc(ipcMain: IpcMain): void {
  if (registered) return;
  registered = true;
  registerPackagerHandlers(ipcMain);

  ipcMain.on(IPC.FiddlePushDevices, (_event, payload: { devices?: FiddleDeviceSnapshotEntry[] }) => {
    const devices = Array.isArray(payload?.devices) ? payload.devices : [];
    for (const [winId, state] of stateByWindowId) {
      state.devices = devices;
      windowsById.get(winId)?.webContents.send(IPC.FiddleDevicesUpdate, { devices });
    }
  });
  ipcMain.on(IPC.FiddleScanStatus, (_event, payload: { scanning?: boolean }) => {
    for (const win of windowsById.values()) {
      if (!win.isDestroyed()) win.webContents.send(IPC.FiddleScanStatus, { scanning: !!payload?.scanning });
    }
  });
  ipcMain.on(IPC.PackagerReady, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const state = win && !win.isDestroyed() ? stateByWindowId.get(win.id) : null;
    if (!win || !state) return;
    win.webContents.send(IPC.PackagerInit, { devices: state.devices, initialDeviceId: state.initialDeviceId, folder: packagerDefaultFolder() });
  });
}

export function openPackagerWindow(
  parent: ElectronBrowserWindow | undefined,
  devicesSnapshot: FiddleDeviceSnapshotEntry[],
  initialDeviceId?: string | null
): void {
  const preloadPath = path.join(__dirname, 'packager-preload.bundled.cjs');
  const htmlPath = path.join(__dirname, 'renderer', 'packager.html');
  if (!fs.existsSync(preloadPath) || !fs.existsSync(htmlPath)) {
    mainError('[Packager] bundle missing:', preloadPath, htmlPath, '— run build.');
    return;
  }

  const child = new BrowserWindow({
    width: 1100,
    height: 700,
    minWidth: 820,
    minHeight: 520,
    title: S.packager.heading,
    backgroundColor: '#0a0a12',
    ...childWindowFrameOptions(),
    show: false,
    webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false }
  });
  windowsById.set(child.id, child);
  stateByWindowId.set(child.id, { devices: Array.isArray(devicesSnapshot) ? devicesSnapshot : [], initialDeviceId: initialDeviceId || null });
  setupZoomGuards(child);

  child.once('closed', () => {
    windowsById.delete(child.id);
    stateByWindowId.delete(child.id);
  });

  child.once('ready-to-show', () => {
    if (parent && !parent.isDestroyed()) {
      try {
        const pb = parent.getBounds();
        const [w, h] = child.getSize();
        const { workArea } = screen.getDisplayMatching(pb);
        const x = Math.min(Math.max(workArea.x, Math.round(pb.x + (pb.width - w) / 2)), workArea.x + workArea.width - w);
        const y = Math.min(Math.max(workArea.y, Math.round(pb.y + (pb.height - h) / 2)), workArea.y + workArea.height - h);
        child.setPosition(x, y);
      } catch {
        /* keep OS default placement */
      }
    }
    child.show();
  });

  child.webContents.on('preload-error', (_e: unknown, failedPath: string, error: Error) => {
    mainError('[Packager] Preload failed:', failedPath, error);
  });
  void child.loadFile(htmlPath).catch((err: unknown) => {
    mainError('[Packager] loadFile failed:', err);
    windowsById.delete(child.id);
    stateByWindowId.delete(child.id);
    if (!child.isDestroyed()) child.close();
  });
}
