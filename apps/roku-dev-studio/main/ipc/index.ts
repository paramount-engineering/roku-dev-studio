// IPC handlers index - wires all IPC handler modules together

import { wireSystemResumeSignal } from '../system-resume-signal';
import type { App, BrowserWindow, Clipboard, Dialog } from 'electron';
import type { GetDeviceIdFn, GetDeviceInfoFn, SafeSendFn } from '../../shared/ipc/payloads';
import { setupDeviceDiscovery } from './device-discovery';
import { setupLanHealth } from '../lan-health';
import { setupMdnsDiscovery } from '../mdns-discovery';
import { setupRokuCommands } from './roku-commands';
import { setupRaleHandlers } from './rale-handlers';
import { setupDevAppHandlers } from './dev-app-handlers';
import { setupTelnetHandlers } from './telnet-handlers';
import { setupRemoteHandlers } from './remote-handlers';
import { setupSystemHandlers } from './system-handlers';
import { setupNetworkInspectorHandlers } from './network-inspector-handlers';
import { setupRelayHandlers } from './relay-handlers';
import { setupDebuggerHandlers } from './debugger-handlers';
import { setupRceHandlers } from './rce-handlers';
import { setupRceVideoHandlers } from './rce-video-handlers';
import { setupTsAppHandlers } from './ts-app-handlers';
import { setupTsDebuggerHandlers } from './ts-debugger-handlers';
import { setupRsgRebuildHandlers } from './rsg-rebuild-handlers';
import { cleanupStaleTempFiles } from '../startup-temp-cleanup';

type AppWindowState = {
  developerModeEnabled: boolean;
  privacyModeEnabled: boolean;
  debugLoggingEnabled: boolean;
  logFile: string | null;
};

/**
 * ipcMain.handle() throws if the same channel is registered twice. `main.ts` calls
 * setupIpcHandlers once in whenReady and again from `activate` if the main window was
 * recreated; without this guard the second call crashes the main process.
 */
let ipcHandlersRegistered = false;

function setupIpcHandlers(
  mainWindow: BrowserWindow | undefined,
  getDeviceInfo: GetDeviceInfoFn,
  getDeviceId: GetDeviceIdFn,
  safeSendToRenderer: SafeSendFn,
  dialog: Dialog,
  Menu: typeof import('electron').Menu,
  clipboard: Clipboard,
  app: App,
  state: AppWindowState
) {
  if (ipcHandlersRegistered) return;
  ipcHandlersRegistered = true;
  // Wipe stale temp artifacts (screenshots, fiddle zips) left by a prior crashed run before any
  // handler can write new ones. Guarded once via `ipcHandlersRegistered`.
  cleanupStaleTempFiles();
  setupDeviceDiscovery(mainWindow, getDeviceInfo, getDeviceId, safeSendToRenderer);
  setupLanHealth(safeSendToRenderer);
  setupMdnsDiscovery(safeSendToRenderer);
  setupRokuCommands(mainWindow, getDeviceInfo);
  setupRaleHandlers(mainWindow, safeSendToRenderer);
  setupDevAppHandlers(mainWindow, dialog);
  setupTelnetHandlers(mainWindow, safeSendToRenderer);
  setupRemoteHandlers(mainWindow, safeSendToRenderer);
  setupSystemHandlers(mainWindow, dialog, Menu, clipboard, app, state);
  setupNetworkInspectorHandlers(mainWindow, safeSendToRenderer, dialog, app.getPath('userData'));
  setupRelayHandlers(mainWindow, safeSendToRenderer, state);
  wireSystemResumeSignal(safeSendToRenderer);
  setupDebuggerHandlers(mainWindow);
  setupRceHandlers();
  setupRceVideoHandlers();
  setupTsAppHandlers();
  setupTsDebuggerHandlers(mainWindow);
  setupRsgRebuildHandlers(mainWindow);
}

export { setupIpcHandlers };
