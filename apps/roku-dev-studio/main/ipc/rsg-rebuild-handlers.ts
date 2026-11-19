/**
 * Rebuild & Install for an RSG 2.0 (TypeScript) project: run the project's own `rk dev --no-sideload`
 * (the SDK's build, no device step), zip the resulting `dist-dev/pkg-dir`, and hand the zip to the
 * Dev App card's normal sideload path (`sideloadPackageFile`) — so the Console attach, debug flags,
 * RSG record and debugger reattach all happen exactly as for a picked zip.
 *
 * `rk` resolution: the project's `node_modules/@roku-sdk/tooling` (its `bin.rk` → `bin/rk.mjs`) run
 * under Electron's own Node (`ELECTRON_RUN_AS_NODE=1`, so no system Node is needed); else `rk` on the
 * user's PATH / `~/.local/bin`. RDS never bundles the SDK. Build output streams to the renderer line by
 * line ({@link IPC.RsgRebuildOutput}) so the card can show progress and the Console-style log.
 */
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { IPC } from '../../shared/ipc/channels';
import { RSG_APP_INFO_KEY, getRsgAppInfo, type RsgAppInfo } from '../../shared/platform/rsg-app-info';
import { S } from '../../shared/strings/index';
import { mainError, mainLog } from '../log.js';
import { approveSideloadPath, sideloadPackageFile } from './dev-app-handlers';
import { inspectRsgProjectDir, listRsgProjectRoots, setRsgProjectLink } from '../rsg-project-detect';
import { loadSettings } from '../settings';
import { RSG_PROJECT_LINKING_KEY, rsgProjectLinkingEnabledFrom } from '../../shared/platform/rsg-settings';
import { getTsDebugSessionController } from './ts-debugger-handlers';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const AdmZip = require('adm-zip') as new () => { addLocalFolder: (dir: string) => void; writeZip: (p: string) => void };

interface RebuildPayload { ip?: string; serial?: string; password?: string }
type Result = { ok: true; data?: unknown } | { ok: false; error: string };

let mainWindowRef: BrowserWindow | undefined;
const running = new Set<string>();

function emitLine(ip: string, line: string, stream: 'stdout' | 'stderr' | 'rds'): void {
  if (mainWindowRef && !mainWindowRef.isDestroyed()) mainWindowRef.webContents.send(IPC.RsgRebuildOutput, { ip, line, stream });
}

/**
 * `{ exec, args }` for the project's rk, or the general one (falls back to a bare `rk` on PATH — spawn reports a miss).
 * The project copy is looked up on disk, not with `require.resolve`: `@roku-sdk/tooling` has an `exports` map that does
 * not expose its package.json, so resolve throws even when the package is right there. Parents are tried too for a
 * workspace that hoists it. The symlink pnpm leaves in node_modules is fine — Node realpaths the script it runs.
 */
export function resolveRkCommand(projectRoot: string): { exec: string; args: string[]; via: 'project' | 'path' } {
  let dir = path.resolve(projectRoot);
  for (let i = 0; i < 4; i++) {
    const pkgPath = path.join(dir, 'node_modules', '@roku-sdk', 'tooling', 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { bin?: Record<string, string> | string };
        const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.rk;
        if (bin) return { exec: process.execPath, args: [path.join(path.dirname(pkgPath), bin)], via: 'project' };
      } catch {
        /* unreadable manifest — try a parent, then PATH */
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  const home = os.homedir();
  const candidates = [path.join(home, '.local', 'bin', 'rk'), '/opt/homebrew/bin/rk', '/usr/local/bin/rk'];
  const found = candidates.find((p) => fs.existsSync(p));
  if (found) return { exec: found, args: [], via: 'path' };
  return process.platform === 'win32' ? { exec: 'rk.cmd', args: [], via: 'path' } : { exec: 'rk', args: [], via: 'path' };
}

function runRkDev(ip: string, projectRoot: string, cmd: { exec: string; args: string[]; via: 'project' | 'path' }): Promise<number> {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } as NodeJS.ProcessEnv;
    if (cmd.via === 'project') env.ELECTRON_RUN_AS_NODE = '1';
    else delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(cmd.exec, [...cmd.args, 'dev', '--no-sideload', '--no-typecheck'], { cwd: projectRoot, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let tail = '';
    const pump = (stream: NodeJS.ReadableStream | null, kind: 'stdout' | 'stderr'): void => {
      if (!stream) return;
      let buf = '';
      stream.setEncoding('utf8');
      stream.on('data', (chunk: string) => {
        buf += chunk;
        let i: number;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, '');
          buf = buf.slice(i + 1);
          if (line.trim()) {
            emitLine(ip, line, kind);
            tail = line;
          }
        }
      });
      stream.on('end', () => { if (buf.trim()) { emitLine(ip, buf, kind); tail = buf; } });
    };
    pump(child.stdout, 'stdout');
    pump(child.stderr, 'stderr');
    child.on('error', (e) => reject(new Error(S.devApp.rsgRebuildErrStart(cmd.exec, e.message))));
    child.on('close', (code) => {
      if (code === 0) resolve(0);
      else reject(new Error(S.devApp.rsgRebuildErrExit(String(code ?? '?'), tail.trim().slice(0, 200))));
    });
  });
}

/** Newest `dist-<kind>/pkg-dir` under the project (rk dev writes `dist-dev` by default). Also used by the bridge
 *  to record what an rk deploy forwarded through RDS just installed. */
export function findPkgDir(projectRoot: string, bundleDir?: string): string | null {
  if (bundleDir) {
    const sibling = path.join(path.dirname(bundleDir), 'pkg-dir');
    if (fs.existsSync(path.join(sibling, 'manifest'))) return sibling;
  }
  const dists = fs.readdirSync(projectRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^dist-/.test(d.name))
    .map((d) => path.join(projectRoot, d.name, 'pkg-dir'))
    .filter((p) => fs.existsSync(path.join(p, 'manifest')))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return dists[0] ?? null;
}

export async function rebuildAndInstall(payload: RebuildPayload): Promise<unknown> {
  const ip = (payload.ip || '').trim();
  if (!ip) throw new Error(S.devApp.rsgRebuildErrNoIp);
  if (running.has(ip)) throw new Error(S.devApp.rsgRebuildErrAlreadyRunning);
  const { loadSettings } = require('../settings') as { loadSettings: () => Record<string, unknown> };
  const info: RsgAppInfo | undefined = getRsgAppInfo(loadSettings()[RSG_APP_INFO_KEY], { ip, serial: payload.serial });
  if (!info?.projectRoot) throw new Error(S.devApp.rsgRebuildErrNoProject);
  const projectRoot = info.projectRoot;
  const cmd = resolveRkCommand(projectRoot);
  running.add(ip);
  // The zip is RDS's own transient build artifact: it lives in a temp dir (never in the user's dist-dev/) and is
  // removed once the install finishes — no copy of the app outlives this call.
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rds-rebuild-'));
  try {
    emitLine(ip, `rk dev --no-sideload --no-typecheck  (${cmd.via === 'project' ? 'project rk' : cmd.exec}) in ${projectRoot}`, 'rds');
    mainLog(`[rsg-rebuild] ${ip}: ${cmd.exec} ${cmd.args.join(' ')} dev --no-sideload (cwd ${projectRoot})`);
    const started = Date.now();
    await runRkDev(ip, projectRoot, cmd);
    const pkgDir = findPkgDir(projectRoot, info.bundleDir);
    if (!pkgDir) throw new Error(S.devApp.rsgRebuildErrNoPkgDir);
    const zipPath = path.join(tmpDir, 'rds-rebuild.zip');
    const zip = new AdmZip();
    zip.addLocalFolder(pkgDir);
    zip.writeZip(zipPath);
    emitLine(ip, `Built in ${((Date.now() - started) / 1000).toFixed(1)} s from ${pkgDir}`, 'rds');
    // The zip is outside the project, so hand the project facts to the install instead of letting it walk up.
    const bundleDir = path.join(path.dirname(pkgDir), 'bundle');
    approveSideloadPath(zipPath);
    const result = await sideloadPackageFile({
      ip,
      filePath: zipPath,
      password: payload.password,
      serial: payload.serial,
      rsgProject: { projectRoot, bundleDir: fs.existsSync(bundleDir) ? bundleDir : info.bundleDir }
    });
    return { result };
  } finally {
    running.delete(ip);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function setupRsgRebuildHandlers(mainWindow: BrowserWindow | undefined): void {
  const { ipcMain } = require('electron') as typeof import('electron');
  mainWindowRef = mainWindow;
  ipcMain.handle(IPC.RsgRebuildInstall, async (_e: IpcMainInvokeEvent, payload: RebuildPayload): Promise<Result> => {
    try {
      return { ok: true, data: await rebuildAndInstall(payload) };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      mainError('[rsg-rebuild] failed:', error);
      if (payload?.ip) emitLine(payload.ip, error, 'stderr');
      return { ok: false, error };
    }
  });

  // ── Project link (Dev App tab "Link Project Folder…" / Console TS pane; under Settings → RSG 2.0 → "Link Project Folders") ─────────────────────────────────────
  // The Dev App card's project line and the TypeScript pane's source-map row. A package installed from outside RDS
  // (`rk deploy`, an MCP agent) leaves the record without a project; the link fills it so decode and this file's
  // rebuild work. `projectRoot` given = a "Recent Projects" pick; otherwise the folder dialog.
  const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : String(e) });
  const refreshLiveSession = (ip: string): void => {
    try {
      getTsDebugSessionController().refreshSourceMap(ip);
    } catch {
      /* no controller yet — the next attach resolves the map itself */
    }
  };
  ipcMain.handle(IPC.RsgProjectLink, async (event: IpcMainInvokeEvent, payload: { ip?: string; serial?: string; projectRoot?: string }): Promise<Result> => {
    try {
      const ip = (payload?.ip || '').trim();
      if (!ip) throw new Error(S.devApp.rsgRebuildErrNoIp);
      // The link controls hide while the master is off; a stale window or a scripted call still gets a plain refusal.
      if (!rsgProjectLinkingEnabledFrom(loadSettings()[RSG_PROJECT_LINKING_KEY])) throw new Error(S.devApp.rsgLinkErrOff);
      let dir = typeof payload.projectRoot === 'string' ? payload.projectRoot.trim() : '';
      if (!dir) {
        const { dialog, BrowserWindow } = require('electron') as typeof import('electron');
        const win = BrowserWindow.fromWebContents(event.sender);
        const opts: Electron.OpenDialogOptions = { title: S.devApp.rsgLinkProjectDialogTitle, properties: ['openDirectory'] };
        const r = await (win ? dialog.showOpenDialog(win, opts) : dialog.showOpenDialog(opts));
        if (r.canceled || !r.filePaths[0]) return { ok: true, data: { canceled: true } };
        dir = r.filePaths[0];
      }
      const project = inspectRsgProjectDir(dir);
      if (!project) throw new Error(S.devApp.rsgLinkErrNoConfig(dir));
      const info = setRsgProjectLink(ip, payload.serial, { projectRoot: project.projectRoot, bundleDir: project.bundleDir });
      refreshLiveSession(ip);
      return { ok: true, data: { info, hasSourceMap: project.hasSourceMap, manifestTitle: project.manifestTitle } };
    } catch (e) {
      return fail(e);
    }
  });
  ipcMain.handle(IPC.RsgProjectUnlink, async (_e: IpcMainInvokeEvent, payload: { ip?: string; serial?: string }): Promise<Result> => {
    try {
      const ip = (payload?.ip || '').trim();
      if (!ip) throw new Error(S.devApp.rsgRebuildErrNoIp);
      const info = setRsgProjectLink(ip, payload.serial, null);
      refreshLiveSession(ip);
      return { ok: true, data: { info } };
    } catch (e) {
      return fail(e);
    }
  });
  ipcMain.handle(IPC.RsgProjectRecent, async (): Promise<Result> => {
    try {
      return { ok: true, data: listRsgProjectRoots() };
    } catch (e) {
      return fail(e);
    }
  });
  ipcMain.handle(IPC.RsgProjectOpen, async (_e: IpcMainInvokeEvent, payload: { projectRoot?: string }): Promise<Result> => {
    const root = typeof payload?.projectRoot === 'string' ? payload.projectRoot : '';
    // Only a folder on record opens — never an arbitrary path handed in by the renderer.
    if (!root || !listRsgProjectRoots().includes(root)) return { ok: false, error: S.devApp.rsgLinkErrNoConfig(root) };
    const { shell } = require('electron') as typeof import('electron');
    const err = await shell.openPath(root);
    return err ? { ok: false, error: err } : { ok: true };
  });
}
