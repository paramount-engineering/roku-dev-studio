/**
 * IPC for the Application Packager window: signing operations against the selected device (api
 * lib/package-signing.ts + `genkey` over the 8080 console pool), the folder / .pkg pickers, Show in
 * Folder, and the per-developer-id signing password in the secret store (`signing:<devId>`, the
 * same prefixed-key idiom as rce-account-store.ts). Nothing here logs a password or keeps a copy
 * of a package beyond the folder the user chose.
 *
 * Every device kind runs the same api code: `resolveTarget` only picks the transport — the LAN device
 * itself, an RDS Relay's dev-web proxy, or the Roku Cloud Emulator's `/sideload/…` gateway — and that
 * kind's own held 8080 pool for `genkey`.
 */

import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { DevWebTransport } from 'roku-dev-studio-api/lib/dev-web-transport';
import { rceDevWebTransport } from 'roku-dev-studio-rce';
import { IPC } from '../../shared/ipc/channels';
import { S } from '../../shared/strings/index';
import { runSystemTelnetCommandOnce } from './telnet-handlers';
import { relayDevWebTransport, runRemoteSystemTelnetCommandOnce } from './remote-handlers';
import { runRceSystemTelnetCommandOnce } from './rce-handlers';
import { resolveRceDeviceBySerial, resolveRceInstanceBySerial } from '../rce-device-registry';
import { remoteHttpRequest } from '../remote-http';
import { defaultPackageFileName } from '../../shared/package-file-name';
import { packageOutFile } from './package-out-file';

const { app, dialog, shell, BrowserWindow } = require('electron') as typeof import('electron');
const secretStore = require('../secret-store') as typeof import('../secret-store');
const { getPackagerState, createSignedPackage, rekeyDevice, parseGenkeyOutput } = require('roku-dev-studio-api');

const SIGNING_KEY_PREFIX = 'signing:';
/** Last chosen save folder — in memory for the app's life, never persisted. */
let lastFolder: string | null = null;

export function packagerDefaultFolder(): string {
  return lastFolder ?? app.getPath('downloads');
}

function openDialog(event: IpcMainInvokeEvent, options: Electron.OpenDialogOptions) {
  const win = BrowserWindow.fromWebContents(event.sender);
  return win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options);
}

/** `ip` + how to reach it: `serverUrl` = an RDS Relay location; an `ip` the RCE registry knows = a cloud device (its serial). */
type PackagerDevice = { ip: string; password: string; serverUrl?: string | null };
type ConsoleRun = (command: string, timeoutMs: number, isComplete: (text: string) => boolean) => Promise<{ success: boolean; data?: string; error?: string }>;
type Target = { transport?: DevWebTransport; console: ConsoleRun };

/**
 * Pick the transport for `p`: an RDS Relay location goes through the relay's `/dev-web` proxy (an older relay
 * without it is reported up front, not discovered mid-package), a Roku Cloud Emulator device through its
 * instance gateway, anything else is the LAN device itself (the api default). `genkey` uses the same kind's pool.
 */
async function resolveTarget(p: PackagerDevice): Promise<Target | { error: string }> {
  const { ip, password } = p;
  if (p.serverUrl) {
    const serverUrl = p.serverUrl;
    const caps = await remoteHttpRequest(serverUrl, '/capabilities');
    if (!caps || !caps.success) return { error: (caps && typeof caps.error === 'string' && caps.error) || 'Relay request failed' };
    if (caps.capabilities?.devWeb !== true) return { error: S.packager.relayNeedsUpdate };
    return {
      transport: relayDevWebTransport(serverUrl, ip, password),
      console: (cmd, timeoutMs, done) => runRemoteSystemTelnetCommandOnce(serverUrl, ip, cmd, timeoutMs, done)
    };
  }
  if (resolveRceDeviceBySerial(ip)) {
    const r = await resolveRceInstanceBySerial(ip);
    if (!r.success) return { error: r.error };
    const { instanceApiUrl, token } = r.instance;
    return {
      transport: rceDevWebTransport({ instanceApiUrl, rceToken: token, devPassword: password }),
      console: (cmd, timeoutMs, done) => runRceSystemTelnetCommandOnce({ instanceApiUrl, token, ip }, cmd, timeoutMs, done)
    };
  }
  return { console: (cmd, timeoutMs, done) => runSystemTelnetCommandOnce(ip, cmd, timeoutMs, done) };
}

type PackageFail = { success: false; error: string; authFailed?: boolean; code?: 'no_signing_key' | 'no_dev_app' | 'signing_password_missing' };
/**
 * MCP `create_package` (main/mcp-bridge.ts): the Packager's own flow with the signing password the user saved for
 * this device's key — the secret never crosses the bridge — into the Packager's folder, never an agent-chosen path.
 */
export async function createPackageWithSavedKey(p: PackagerDevice & { fileName?: string }): Promise<{ success: true; outFile: string; size: number } | PackageFail> {
  const t = await resolveTarget(p);
  if ('error' in t) return { success: false, error: t.error };
  const st = await getPackagerState(p.ip, p.password, t.transport);
  if (!st.success) return st;
  if (!st.devId) return { success: false, code: 'no_signing_key', error: 'This device has no signing key. The user can add one in File → Application Packager (Generate New Key or Rekey from .pkg).' };
  if (!st.devApp) return { success: false, code: 'no_dev_app', error: 'Nothing is sideloaded on this device. Install a build first (sideload).' };
  const signingPassword = secretStore.getAllPasswords()[SIGNING_KEY_PREFIX + st.devId] ?? '';
  if (!signingPassword) {
    return { success: false, code: 'signing_password_missing', error: `No signing password is saved for this device's key (${st.devId.slice(0, 8)}…). Ask the user to open File → Application Packager, enter it and turn on Remember.` };
  }
  const { name, version } = st.devApp;
  const outFile = packageOutFile(packagerDefaultFolder(), (p.fileName ?? '').trim() || defaultPackageFileName(name, version));
  return createSignedPackage(p.ip, p.password, { signingPassword, appName: name, appVersion: version, outFile, transport: t.transport });
}

export function registerPackagerHandlers(ipcMain: IpcMain): void {
  ipcMain.handle(IPC.PackagerInspectDevice, async (_e, p: PackagerDevice) => {
    const t = await resolveTarget(p);
    return 'error' in t ? { success: false, error: t.error } : getPackagerState(p.ip, p.password || '', t.transport);
  });

  ipcMain.handle(IPC.PackagerCreate, async (_e, p: PackagerDevice & { signingPassword: string; appName: string; appVersion: string; folder: string; fileName: string }) => {
    const t = await resolveTarget(p);
    if ('error' in t) return { success: false, error: t.error };
    return createSignedPackage(p.ip, p.password, {
      signingPassword: p.signingPassword,
      appName: p.appName,
      appVersion: p.appVersion,
      outFile: packageOutFile(p.folder, p.fileName),
      transport: t.transport
    });
  });

  ipcMain.handle(IPC.PackagerRekey, async (_e, p: PackagerDevice & { signingPassword: string; pkgPath: string }) => {
    const t = await resolveTarget(p);
    if ('error' in t) return { success: false, error: t.error };
    return rekeyDevice(p.ip, p.password, { signingPassword: p.signingPassword, pkgPath: p.pkgPath, transport: t.transport });
  });

  // genkey prints `Password:` first, then `DevID:`, seconds in and before any prompt (Express, OS 16.1.4):
  // complete once both parse, never on the first line.
  ipcMain.handle(IPC.PackagerGenkey, async (_e, p: { ip: string; serverUrl?: string | null }) => {
    const t = await resolveTarget({ ...p, password: '' });
    if ('error' in t) return { success: false, error: t.error };
    const r = await t.console('genkey', 45000, (text) => !!parseGenkeyOutput(text));
    if (!r.success) return r;
    const parsed = parseGenkeyOutput(r.data ?? '');
    return parsed ? { success: true, ...parsed } : { success: false, error: 'genkey returned no key. Try again from the Console on port 8080.' };
  });

  ipcMain.handle(IPC.PackagerChooseFolder, async (e, current?: string) => {
    const r = await openDialog(e, { properties: ['openDirectory', 'createDirectory'], defaultPath: current || packagerDefaultFolder() });
    if (r.canceled || !r.filePaths[0]) return null;
    lastFolder = r.filePaths[0];
    return lastFolder;
  });

  ipcMain.handle(IPC.PackagerChoosePkg, async (e) => {
    const r = await openDialog(e, { properties: ['openFile'], filters: [{ name: 'Roku Package', extensions: ['pkg'] }] });
    return r.canceled ? null : r.filePaths[0] ?? null;
  });

  ipcMain.handle(IPC.PackagerReveal, (_e, file: string) => {
    if (typeof file === 'string' && file) shell.showItemInFolder(file);
  });

  ipcMain.handle(IPC.PackagerSigningSecret, (_e, p: { devId: string; action: 'get' | 'set' | 'delete'; password?: string }) => {
    if (!p || typeof p.devId !== 'string' || !p.devId) return null;
    const key = SIGNING_KEY_PREFIX + p.devId.toLowerCase();
    if (p.action === 'set' && typeof p.password === 'string' && p.password) secretStore.setPassword(key, p.password);
    else if (p.action === 'delete') secretStore.deletePassword(key);
    return secretStore.getAllPasswords()[key] ?? null;
  });
}
