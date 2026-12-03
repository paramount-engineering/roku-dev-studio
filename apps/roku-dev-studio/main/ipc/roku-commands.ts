// Basic Roku ECP command handlers — delegate to roku-dev-studio-api

import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import type {
  GetDeviceInfoFn,
  IpAppIdPayload,
  IpAppParamsPayload,
  IpDeeplinkPayload,
  IpEndpointPayload,
  IpKeyPayload,
  IpTextPayload
} from '../../shared/ipc/payloads';
import { IPC } from '../../shared/ipc/channels';
import { withReachabilityHint } from '../device-connection-suspect';
import { recordLanResult } from '../lan-health';
import { attachTsDebuggerWhenUp, launchInspectFor } from './ts-debugger-handlers';

const {
  keypress,
  launch,
  query,
  post,
  inputText,
  deeplink,
  testConnection,
  getIcon,
  getDeviceHardwareImage
} = require('roku-dev-studio-api');

type IpOnly = { ip: string };

/** Launch params arrive as a query string or an object; return a query string with `key=value` added. */
function withQueryParam(params: unknown, key: string, value: string): string {
  const q = typeof params === 'string'
    ? new URLSearchParams(params)
    : params && typeof params === 'object'
      ? new URLSearchParams(params as Record<string, string>)
      : new URLSearchParams();
  q.set(key, value);
  return q.toString();
}

/**
 * Setup basic Roku command IPC handlers
 */
function setupRokuCommands(_mainWindow: BrowserWindow | undefined, _getDeviceInfo: GetDeviceInfoFn) {
  const { ipcMain } = require('electron');

  ipcMain.handle(IPC.RokuKeypress, async (_event: IpcMainInvokeEvent, { ip, key }: IpKeyPayload) =>
    withReachabilityHint(ip, () => keypress(ip, key)));

  ipcMain.handle(IPC.RokuLaunch, async (_event: IpcMainInvokeEvent, { ip, appId, params }: IpAppParamsPayload) =>
    withReachabilityHint(ip, async () => {
      // Auto Connect → TS: a dev-app launch from RDS carries `inspect=true` and main attaches the TypeScript
      // Debugger as soon as the inspector answers — the 9999 analog of what `remotedebug` + the 8081 cue do.
      const ts = launchInspectFor(appId, ip);
      const query = ts.inspect ? withQueryParam(params, 'inspect', 'true') : params;
      const r = await launch(ip, appId, query);
      if (ts.inspect) void attachTsDebuggerWhenUp(ip, ts.serial);
      return r;
    }));

  ipcMain.handle(IPC.RokuQuery, async (_event: IpcMainInvokeEvent, { ip, endpoint }: IpEndpointPayload) =>
    withReachabilityHint(ip, () => query(ip, endpoint)));

  ipcMain.handle(IPC.RokuPost, async (_event: IpcMainInvokeEvent, { ip, endpoint }: IpEndpointPayload) =>
    withReachabilityHint(ip, () => post(ip, endpoint)));

  ipcMain.handle(IPC.RokuInputText, async (_event: IpcMainInvokeEvent, { ip, text }: IpTextPayload) =>
    withReachabilityHint(ip, () => inputText(ip, text)));

  ipcMain.handle(IPC.RokuDeeplink, async (_event: IpcMainInvokeEvent, payload: IpDeeplinkPayload) =>
    withReachabilityHint(payload.ip, () =>
      deeplink(payload.ip, payload.appId, payload.contentId, payload.mediaType, { extraParams: payload.params })));

  // Deliberately NOT wrapped: testConnection IS the reachability check itself (wrapping it would
  // just notify-then-immediately-recheck the same thing), and getIcon failures are routine for
  // channels with no custom icon — noisy, not a reachability signal.
  ipcMain.handle(IPC.RokuTestConnection, async (_event: IpcMainInvokeEvent, { ip }: IpOnly) => {
    const r = (await testConnection(ip)) as { success?: boolean; code?: unknown; error?: unknown };
    recordLanResult(ip, r.success === true, r.code, r.error); // the reachability probe is the richest LAN-health feed
    return r;
  });

  ipcMain.handle(IPC.RokuGetIcon, async (_event: IpcMainInvokeEvent, { ip, appId }: IpAppIdPayload) =>
    getIcon(ip, appId));

  // Fetches through Node's http module in this process, not a renderer <img src> — see
  // getDeviceHardwareImage's own doc comment for why the renderer can't do this directly.
  ipcMain.handle(IPC.RokuGetDeviceHardwareImage, async (_event: IpcMainInvokeEvent, { ip }: IpOnly) =>
    getDeviceHardwareImage(ip));
}

export { setupRokuCommands };
