/**
 * RSG 2.0 package inspection for the sideload path: read the zip's manifest for the SDK keys, and
 * find the project the zip was picked from by walking up to the nearest `roku-config.*`. Both are
 * best-effort and synchronous (the zip is already opened once per install for the STOP scan).
 *
 * Nothing here talks to a device; the live "is a TypeScript app running" signal is the Hermes
 * inspector probe in ipc/ts-app-handlers.ts.
 */
import { RSG_APP_INFO_KEY, getRsgAppInfo, isRsgManifest, withRsgAppInfo, type RsgAppInfo, type RsgManifestInfo } from '../shared/platform/rsg-app-info';
import { mainLog, mainWarn } from './log.js';

const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');

/** The project facts a caller may already know (Rebuild & Install, the demo) instead of walking up from the zip. */
export type RsgProjectInfo = Pick<RsgAppInfo, 'projectRoot' | 'bundleDir'>;

/** The persisted RSG 2.0 record for a device — what the Dev App card's chip and the MCP `sideload` result read. */
export function readRsgAppInfo(ip: string, serial?: string): RsgAppInfo | undefined {
  try {
    const settingsMod = require('./settings') as { loadSettings: () => Record<string, unknown> };
    return getRsgAppInfo(settingsMod.loadSettings()[RSG_APP_INFO_KEY], { serial, ip });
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

/**
 * The SDK project a zip came from: the nearest ancestor folder holding `roku-config.*` and the
 * matching `bundle/` directory (source maps). A zip the user built from `dist-dev/pkg-dir` resolves
 * to `dist-dev/bundle`; otherwise the newest of `dist-dev/bundle` / `dist-build/bundle` under the
 * project.
 */
export function detectRsgProject(zipPath: string): RsgProjectInfo | undefined {
  let dir = path.dirname(path.resolve(zipPath));
  let projectRoot: string | undefined;
  for (let i = 0; i <= MAX_WALK_UP; i++) {
    if (ROKU_CONFIG_NAMES.some((n) => isFile(path.join(dir, n)))) {
      projectRoot = dir;
      break;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  if (!projectRoot) return undefined;

  const out: RsgProjectInfo = { projectRoot };
  const zipDir = path.dirname(path.resolve(zipPath));
  const sibling = path.basename(zipDir) === 'pkg-dir' ? path.join(path.dirname(zipDir), 'bundle') : null;
  if (sibling && isDir(sibling)) {
    out.bundleDir = sibling;
  } else {
    const candidates = ['dist-dev', 'dist-build']
      .map((d) => path.join(projectRoot as string, d, 'bundle'))
      .filter(isDir)
      .sort((a, b) => mtimeOf(b) - mtimeOf(a));
    if (candidates[0]) out.bundleDir = candidates[0];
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
    // Records are keyed by serial when known; a caller that only has the ip (the debugger sidebar's Relaunch, a
    // local delete) must still address the same entry, so fall back to the local discovery registry's serial.
    serial ??= (require('roku-dev-studio-api') as { resolveDeviceSerial: (ip: string) => string | undefined }).resolveDeviceSerial(ip);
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
