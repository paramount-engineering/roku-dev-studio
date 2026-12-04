/**
 * Viewer window: one of the shared viewer modals (formatted JSON / XML, URL breakdown, Queries XML
 * Tree View) popped out of the window it opened in, so several can stay open side by side while the
 * user keeps working. The window is an empty shell that opens the very same modal docked
 * (renderer/components/viewer/viewer.ts) — no second renderer to keep in sync.
 *
 * One window per pop-out, deliberately not a singleton: popping out twice gives two windows. The
 * content is a string snapshot keyed on the BrowserWindow and dropped when it closes.
 */
import type { BrowserWindow as ElectronBrowserWindow, IpcMain, IpcMainInvokeEvent } from 'electron';
import { childWindowFrameOptions } from './child-window-frame';
import { IPC } from '../shared/ipc/channels';
import { isViewerPayload, type ViewerPayload } from '../shared/ipc/viewer-payload';
import { setupZoomGuards } from './window-zoom';
import { mainError } from './log.js';

const fs = require('fs');
const path = require('path');
const { BrowserWindow, screen } = require('electron') as typeof import('electron');

const payloadByWindowId = new Map<number, ViewerPayload>();
let viewerIpcRegistered = false;

export function registerViewerIpc(ipcMain: IpcMain): void {
  if (viewerIpcRegistered) return;
  viewerIpcRegistered = true;

  // Any window that hosts one of these modals (main, Log File Viewer, Ports, Network Session Viewer)
  // asks for a pop-out; the new window centers on whichever one asked.
  ipcMain.handle(IPC.ViewerOpen, (event: IpcMainInvokeEvent, payload: unknown): { success: boolean; error?: string } => {
    if (!isViewerPayload(payload)) return { success: false, error: 'Invalid viewer payload' };
    const parent = BrowserWindow.fromWebContents(event.sender);
    openViewerWindow(parent, payload);
    return { success: true };
  });

  ipcMain.handle(IPC.ViewerGetPayload, (event: IpcMainInvokeEvent): ViewerPayload | null => {
    const win = BrowserWindow.fromWebContents(event.sender);
    return (win && payloadByWindowId.get(win.id)) ?? null;
  });
}

export function openViewerWindow(parent: ElectronBrowserWindow | null | undefined, payload: ViewerPayload): ElectronBrowserWindow | undefined {
  const preloadPath = path.join(__dirname, 'viewer-preload.bundled.cjs');
  const htmlPath = path.join(__dirname, 'renderer', 'viewer.html');
  if (!fs.existsSync(preloadPath)) {
    mainError('[Viewer] Preload bundle missing at', preloadPath, '— run build.');
    return;
  }

  const child = new BrowserWindow({
    width: 960,
    height: 700,
    minWidth: 480,
    minHeight: 320,
    title: payload.title,
    backgroundColor: '#0a0a12',
    ...childWindowFrameOptions(),
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  payloadByWindowId.set(child.id, payload);
  child.once('closed', () => {
    payloadByWindowId.delete(child.id);
  });
  setupZoomGuards(child);

  child.once('ready-to-show', () => {
    // Center on the opener's display (clamped to its work area) — no `parent:` option, a child
    // window mis-stacks across displays (see log-file-viewer-window.ts).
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
    mainError('[Viewer] Preload failed:', failedPath, error);
  });

  void child.loadFile(htmlPath).catch((err: unknown) => {
    mainError('[Viewer] loadFile failed:', err);
    payloadByWindowId.delete(child.id);
    if (!child.isDestroyed()) child.close();
  });

  return child;
}
