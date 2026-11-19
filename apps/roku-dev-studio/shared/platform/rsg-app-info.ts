/**
 * RSG 2.0 (TypeScript) app info remembered per device — what the last installed package's manifest
 * said (`ts_path`, `rsg_version`, `hbc_source_map_sha`) and, when the zip was picked from inside an
 * SDK project, where that project lives. ONE predicate + ONE mutator for every consumer (the
 * main-process sideload path writes it; the Dev App card, Console Monitor decode and the TypeScript
 * debugger read it), keyed by `deviceKey()` like every other per-device setting — see
 * shared/platform/debugger-enabled.ts for why the raw IP is never the key.
 *
 * Whether a TypeScript app is RUNNING right now is not persisted here: that is a live probe of the
 * Hermes inspector port (main/ipc/ts-app-handlers.ts), stamped on the device object as
 * `device.tsAppRunning` by renderer/modules/utils/device-rsg-app.ts.
 */
import { deviceKey } from 'roku-dev-studio-platform/device-ref';

/** App-settings key holding `{ [deviceKey]: RsgAppInfo }`. */
export const RSG_APP_INFO_KEY = 'rsg-app-info';

export interface RsgAppInfoRef {
  serial?: string | null;
  ip?: string | null;
}

/** Manifest facts read from the installed zip. */
export interface RsgManifestInfo {
  title?: string;
  /** `ts_path` — `pkg:/source/compiled/index.js` (JavaScript) or `…/index.hbc` (Hermes bytecode). */
  tsPath?: string;
  /** `rsg_version` — `2.0` for an SDK app. */
  rsgVersion?: string;
  /** `hbc_source_map_sha` — names the source map that decodes this build's stack traces. */
  sourceMapSha?: string;
}

/**
 * Manifest facts plus the project the zip came from, when RDS could find one. `projectRoot` and
 * `bundleDir` are persisted on purpose — the owner-accepted exception to the "no app paths in
 * settings" rule — so source-map decode (crash / frame → `.tsx` line) still works after a restart;
 * they reference the user's own project folder, never a copy of the app.
 */
export interface RsgAppInfo extends RsgManifestInfo {
  /** Folder holding `roku-config.*` — found by walking up from the zip's folder. */
  projectRoot?: string;
  /** The build's `bundle/` dir (source maps live under `bundle/source/compiled/`). */
  bundleDir?: string;
  /** When it was installed (ms since epoch). */
  at?: number;
}

type RsgAppInfoMap = Record<string, RsgAppInfo>;

/** Coerce a raw setting value into the map (anything else → empty). */
export function asRsgAppInfoMap(value: unknown): RsgAppInfoMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: RsgAppInfoMap = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k && v && typeof v === 'object' && !Array.isArray(v)) out[k] = v as RsgAppInfo;
  }
  return out;
}

function keyOf(ref: RsgAppInfoRef): string {
  return deviceKey({ serial: ref.serial ?? undefined, ip: ref.ip ?? '' });
}

/** The device's remembered info — by its identity key, else by a raw-IP entry. */
export function getRsgAppInfo(value: unknown, ref: RsgAppInfoRef): RsgAppInfo | undefined {
  const map = asRsgAppInfoMap(value);
  const key = keyOf(ref);
  if (key && map[key]) return map[key];
  const ip = (ref.ip ?? '').trim();
  return ip ? map[ip] : undefined;
}

/**
 * The map with the device's entry replaced (`info`) or removed (`null` — the device now runs a
 * BrightScript-only package). Drops a redundant raw-IP entry either way. Returns a NEW object.
 */
export function withRsgAppInfo(value: unknown, ref: RsgAppInfoRef, info: RsgAppInfo | null): RsgAppInfoMap {
  const map = { ...asRsgAppInfoMap(value) };
  const key = keyOf(ref);
  const ip = (ref.ip ?? '').trim();
  if (ip && ip !== key) delete map[ip];
  if (!key) return map;
  if (info) map[key] = info;
  else delete map[key];
  return map;
}

/** The project half of a record — what a link writes (`projectRoot` + its newest build's `bundle/`). */
export interface RsgProjectLink {
  projectRoot: string;
  bundleDir?: string;
}

/**
 * The device's record with its project replaced (`link`) or removed (`null`), leaving the manifest facts an
 * install recorded untouched. A link onto no record writes a bare SDK record (the chip follows); unlinking a
 * record that held nothing but a link yields `null` (remove it). Pure — main persists the result.
 */
export function withRsgProjectLink(known: RsgAppInfo | undefined, link: RsgProjectLink | null, now = Date.now()): RsgAppInfo | null {
  if (link) {
    const next: RsgAppInfo = { ...(known ?? { rsgVersion: '2.0', at: now }), projectRoot: link.projectRoot };
    if (link.bundleDir) next.bundleDir = link.bundleDir;
    else delete next.bundleDir;
    return next;
  }
  if (!known) return null;
  const rest: RsgAppInfo = { ...known };
  delete rest.projectRoot;
  delete rest.bundleDir;
  return rest.title || rest.tsPath || rest.sourceMapSha ? rest : null;
}

/** Every record with its project link removed ("Link Project Folders" turned off); records that held only a link go. */
export function withoutProjectLinks(value: unknown): RsgAppInfoMap {
  const out: RsgAppInfoMap = {};
  for (const [k, info] of Object.entries(asRsgAppInfoMap(value))) {
    const rest = withRsgProjectLink(info, null);
    if (rest) out[k] = rest;
  }
  return out;
}

/**
 * A reinstall that detected no project keeps the project the record already held — the user linked it by hand, or an
 * earlier install found it — as long as the package is the same app (same manifest title, or no title to compare).
 * A different app installing over it drops the link. Pure; returns `next` itself when nothing carries.
 */
export function withCarriedProject(next: RsgAppInfo, known: RsgAppInfo | undefined): RsgAppInfo {
  if (next.projectRoot || !known?.projectRoot) return next;
  if (known.title && next.title && known.title !== next.title) return next;
  const out: RsgAppInfo = { ...next, projectRoot: known.projectRoot };
  if (known.bundleDir) out.bundleDir = known.bundleDir;
  return out;
}

/** A manifest describes an RSG 2.0 app when it carries a `ts_path` or an `rsg_version` of 2.x. */
export function isRsgManifest(info: RsgManifestInfo | undefined | null): boolean {
  if (!info) return false;
  return !!(info.tsPath && info.tsPath.trim()) || /^2(\.|$)/.test((info.rsgVersion ?? '').trim());
}

/** `ts_path` points at Hermes bytecode — retail devices refuse to launch it without the `rsg_typescript` token. */
export function isHermesBytecodeTsPath(tsPath: string | undefined | null): boolean {
  return /\.hbc\s*$/i.test(tsPath ?? '');
}

/** The agent-facing summary of an installed RSG 2.0 package — the MCP device snapshot's `rsgApp` and the `sideload` result. */
export interface RsgAppSnapshot {
  title?: string;
  /** `ts_path` — `…/index.js` (JavaScript) or `…/index.hbc` (Hermes bytecode). */
  tsPath?: string;
  rsgVersion?: string;
  /** `hbc_source_map_sha` — matches the `source_map_sha=` a Hermes crash prints. */
  sourceMapSha?: string;
  /** Hermes bytecode: retail devices refuse to launch it without the `rsg_typescript` token. */
  bytecode: boolean;
  /** A project folder is on record for this install, so `.tsx` decode (and breakpoints) can work. */
  hasSourceMap: boolean;
  /** Install time (ms since epoch). */
  installedAt?: number;
}

export function toRsgAppSnapshot(info: RsgAppInfo): RsgAppSnapshot {
  return {
    ...(info.title ? { title: info.title } : {}),
    ...(info.tsPath ? { tsPath: info.tsPath } : {}),
    ...(info.rsgVersion ? { rsgVersion: info.rsgVersion } : {}),
    ...(info.sourceMapSha ? { sourceMapSha: info.sourceMapSha } : {}),
    bytecode: isHermesBytecodeTsPath(info.tsPath),
    hasSourceMap: !!(info.bundleDir || info.projectRoot),
    ...(typeof info.at === 'number' ? { installedAt: info.at } : {})
  };
}
