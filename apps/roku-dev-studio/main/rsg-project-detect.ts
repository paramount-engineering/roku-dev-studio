/**
 * RSG 2.0 package inspection for the sideload path: read the zip's manifest for the SDK keys, and
 * find the project the zip was picked from by walking up to the nearest `roku-config.*`. Both are
 * best-effort and synchronous (the zip is already opened once per install for the STOP scan).
 *
 * Nothing here talks to a device; the live "is a TypeScript app running" signal is the Hermes
 * inspector probe in ipc/ts-app-handlers.ts.
 */
import { RSG_APP_INFO_KEY, asRsgAppInfoMap, getRsgAppInfo, isRsgManifest, withRsgAppInfo, withRsgProjectLink, type RsgAppInfo, type RsgManifestInfo, type RsgProjectLink } from '../shared/platform/rsg-app-info';
import { mainLog, mainWarn } from './log.js';

const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');

/** The project facts a caller may already know (Rebuild & Install, the demo) instead of walking up from the zip. */
export type RsgProjectInfo = Pick<RsgAppInfo, 'projectRoot' | 'bundleDir'>;

/**
 * Records are keyed by serial when known. A caller that only has the ip (the debugger sidebar's Relaunch, a local
 * delete, every Cloud Emulator path) must still address the same entry: fall back to the local discovery registry,
 * then to the renderer's device snapshot — the only place main learns a Cloud Emulator or relay device's serial.
 * Without the second fallback an RCE install wrote and cleared ip-keyed entries while Try Demo App had recorded the
 * same device under its serial, so a BrightScript install could never retire the TypeScript record.
 */
function resolveRecordSerial(ip: string, serial: string | undefined): string | undefined {
  if (serial) return serial;
  try {
    const api = require('roku-dev-studio-api') as { resolveDeviceSerial: (ip: string) => string | undefined };
    const bridge = require('./mcp-bridge') as { knownDeviceSerial: (ip: string) => string | undefined };
    return api.resolveDeviceSerial(ip) ?? bridge.knownDeviceSerial(ip);
  } catch {
    return undefined;
  }
}

/** The persisted RSG 2.0 record for a device — what the Dev App card's chip and the MCP `sideload` result read. */
export function readRsgAppInfo(ip: string, serial?: string): RsgAppInfo | undefined {
  try {
    const settingsMod = require('./settings') as { loadSettings: () => Record<string, unknown> };
    return getRsgAppInfo(settingsMod.loadSettings()[RSG_APP_INFO_KEY], { serial: resolveRecordSerial(ip, serial), ip });
  } catch {
    return undefined;
  }
}

/** `roku-config.ts` is what `rk create` writes; the SDK also loads `.js/.mjs/.cjs/.cts/.mts` variants. */
const ROKU_CONFIG_NAMES = ['roku-config.ts', 'roku-config.mts', 'roku-config.cts', 'roku-config.js', 'roku-config.mjs', 'roku-config.cjs'];
const MAX_WALK_UP = 8;

/** Parse Roku's `key=value` manifest text (comments and blank lines ignored). */
export function parseManifestText(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return out;
}

/** The SDK-relevant manifest entries of a `.zip` package, or undefined when there is no manifest. */
export function readZipManifestInfo(zipPath: string): RsgManifestInfo | undefined {
  if (!/\.zip$/i.test(zipPath)) return undefined;
  let zip: { getEntries: () => Array<{ entryName: string; isDirectory: boolean; getData: () => Buffer }> };
  try {
    zip = new AdmZip(zipPath);
  } catch {
    return undefined;
  }
  const entry = zip.getEntries().find((e) => !e.isDirectory && e.entryName.toLowerCase() === 'manifest');
  if (!entry) return undefined;
  let text: string;
  try {
    text = entry.getData().toString('utf8');
  } catch {
    return undefined;
  }
  const m = parseManifestText(text);
  const info: RsgManifestInfo = {};
  if (m.title) info.title = m.title;
  if (m.ts_path) info.tsPath = m.ts_path;
  if (m.rsg_version) info.rsgVersion = m.rsg_version;
  if (m.hbc_source_map_sha) info.sourceMapSha = m.hbc_source_map_sha;
  return info;
}

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function isDir(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function mtimeOf(p: string): number {
  try {
    return fs.statSync(p).mtimeMs;
  } catch {
    return 0;
  }
}

/** The nearest folder at or above `startDir` holding `roku-config.*`, within MAX_WALK_UP levels. */
export function findRsgProjectRoot(startDir: string): string | undefined {
  let dir = path.resolve(startDir);
  for (let i = 0; i <= MAX_WALK_UP; i++) {
    if (ROKU_CONFIG_NAMES.some((n) => isFile(path.join(dir, n)))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return undefined;
}

/** The newest of `dist-dev/bundle` / `dist-build/bundle` under the project (source maps live under it). */
function newestBundleDir(projectRoot: string): string | undefined {
  return ['dist-dev', 'dist-build']
    .map((d) => path.join(projectRoot, d, 'bundle'))
    .filter(isDir)
    .sort((a, b) => mtimeOf(b) - mtimeOf(a))[0];
}

/**
 * The SDK project a zip came from: the nearest ancestor folder holding `roku-config.*` and the
 * matching `bundle/` directory (source maps). A zip the user built from `dist-dev/pkg-dir` resolves
 * to `dist-dev/bundle`; otherwise the newest of `dist-dev/bundle` / `dist-build/bundle` under the
 * project.
 */
export function detectRsgProject(zipPath: string): RsgProjectInfo | undefined {
  const projectRoot = findRsgProjectRoot(path.dirname(path.resolve(zipPath)));
  if (!projectRoot) return undefined;

  const out: RsgProjectInfo = { projectRoot };
  const zipDir = path.dirname(path.resolve(zipPath));
  const sibling = path.basename(zipDir) === 'pkg-dir' ? path.join(path.dirname(zipDir), 'bundle') : null;
  if (sibling && isDir(sibling)) {
    out.bundleDir = sibling;
  } else {
    const newest = newestBundleDir(projectRoot);
    if (newest) out.bundleDir = newest;
  }
  return out;
}

/**
 * Remember what was just installed on the device: the manifest's SDK keys plus the project the zip came
 * from (`project` when the caller knows it, else found by walking up to `roku-config.*`). An explicit
 * `null` zip, or a readable manifest that is not RSG 2.0, clears the entry (the device now runs a
 * BrightScript-only package). A manifest that cannot be read (`.pkg`, unreadable zip) is a no-op — we
 * learned nothing, so the last record stands. Pass `manifest` when already read to spare a zip parse.
 * Keyed by device identity like every other per-device setting; never throws (best-effort bookkeeping).
 */
export function recordRsgAppInfo(
  ip: string,
  serial: string | undefined,
  zipPath: string | null,
  manifest?: RsgManifestInfo,
  project?: RsgProjectInfo
): void {
  try {
    serial = resolveRecordSerial(ip, serial);
    let info: RsgAppInfo | null = null;
    if (zipPath) {
      manifest ??= readZipManifestInfo(zipPath);
      if (!manifest) return;
      if (isRsgManifest(manifest)) info = { ...manifest, ...(project ?? detectRsgProject(zipPath) ?? {}), at: Date.now() };
    }
    const settingsMod = require('./settings') as {
      loadSettings: () => Record<string, unknown>;
      saveSettings: (s: Record<string, unknown>) => boolean;
    };
    const settings = settingsMod.loadSettings();
    settings[RSG_APP_INFO_KEY] = withRsgAppInfo(settings[RSG_APP_INFO_KEY], { serial, ip }, info);
    settingsMod.saveSettings(settings);
    if (info) mainLog(`[sideload] rsg 2.0 package ip=${ip} ts_path=${info.tsPath ?? '-'} project=${info.projectRoot ?? '-'}`);
  } catch (e) {
    mainWarn('[sideload] rsg app info', e instanceof Error ? e.message : String(e));
  }
}

/** What a freshly linked project's build output holds (the project line's toast). */
export interface RsgProjectCheck {
  /** `bundle/source/compiled/index.js.map` exists — `.tsx` decode and breakpoints work right away. */
  hasSourceMap: boolean;
  /** `title` from the build's `pkg-dir/manifest`, when a build exists. */
  manifestTitle?: string;
}

/**
 * A folder the user picked as a device's SDK project (Dev App project line, TypeScript source-map row): the nearest
 * `roku-config.*` at or above it, its newest build's `bundle/` dir, and what that build holds. Undefined when no
 * project is found — the caller reports it; nothing is persisted.
 */
export function inspectRsgProjectDir(dir: string): (RsgProjectLink & RsgProjectCheck) | undefined {
  const projectRoot = findRsgProjectRoot(dir);
  if (!projectRoot) return undefined;
  const out: RsgProjectLink & RsgProjectCheck = { projectRoot, hasSourceMap: false };
  const bundleDir = newestBundleDir(projectRoot);
  if (!bundleDir) return out;
  out.bundleDir = bundleDir;
  out.hasSourceMap = isFile(path.join(bundleDir, 'source', 'compiled', 'index.js.map'));
  const manifest = path.join(path.dirname(bundleDir), 'pkg-dir', 'manifest');
  if (isFile(manifest)) {
    try {
      const title = parseManifestText(fs.readFileSync(manifest, 'utf8')).title;
      if (title) out.manifestTitle = title;
    } catch {
      /* a build without a readable manifest just shows no title */
    }
  }
  return out;
}

/**
 * Attach a project to (or detach it from) the device's RSG record (rule: `withRsgProjectLink`), under the same
 * per-device key as every other write to the record. Returns what is now persisted.
 */
export function setRsgProjectLink(ip: string, serial: string | undefined, project: RsgProjectLink | null): RsgAppInfo | undefined {
  serial = resolveRecordSerial(ip, serial);
  const settingsMod = require('./settings') as {
    loadSettings: () => Record<string, unknown>;
    saveSettings: (s: Record<string, unknown>) => boolean;
  };
  const settings = settingsMod.loadSettings();
  const next = withRsgProjectLink(getRsgAppInfo(settings[RSG_APP_INFO_KEY], { serial, ip }), project);
  settings[RSG_APP_INFO_KEY] = withRsgAppInfo(settings[RSG_APP_INFO_KEY], { serial, ip }, next);
  settingsMod.saveSettings(settings);
  mainLog(`[rsg-project] ${project ? 'link' : 'unlink'} ip=${ip} project=${project?.projectRoot ?? '-'}`);
  return next ?? undefined;
}

/** Distinct project folders on record across devices that still exist on disk, most recently installed first. */
export function listRsgProjectRoots(): string[] {
  const settingsMod = require('./settings') as { loadSettings: () => Record<string, unknown> };
  const newest = new Map<string, number>();
  for (const info of Object.values(asRsgAppInfoMap(settingsMod.loadSettings()[RSG_APP_INFO_KEY]))) {
    if (info.projectRoot) newest.set(info.projectRoot, Math.max(newest.get(info.projectRoot) ?? 0, info.at ?? 0));
  }
  return [...newest.entries()].sort((a, b) => b[1] - a[1]).map(([root]) => root).filter(isDir);
}
