/**
 * Linking a device's TypeScript (RSG 2.0) app to its SDK project folder — the link / unlink calls shared by the Dev App
 * card's project line (components/dev-app/rsg-project-line.ts) and the Console sidebar's TypeScript source-map row
 * (modules/telnet/telnet-debug-runtimes.ts). No Settings switch: both surfaces show whenever a TypeScript app is on
 * the device.
 *
 * Why: a package installed from outside RDS (`rk deploy`, an MCP agent) leaves the device's RSG record without a
 * project, so the TypeScript debugger has no source map and Rebuild & Install has nothing to run. The link writes
 * that project into the same per-device record the install path fills (main: rsg-project-detect.ts).
 */
import { S } from '@shared/strings/index.js';
import type { RsgAppInfo } from '@shared/platform/rsg-app-info.js';
import { refreshRsgAppInfo } from './device-rsg-app.js';
import { showToast } from './ui.js';

type IpcResult<T> = { ok: true; data?: T } | { ok: false; error: string };
interface LinkData {
  canceled?: boolean;
  info?: RsgAppInfo;
  hasSourceMap?: boolean;
  manifestTitle?: string;
}

/** Last path segment (`~/Dev/trivia-stages` → `trivia-stages`). */
export function baseName(p: string): string {
  return p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
}

/** The build folder a `bundle/` dir sits in (`…/dist-dev/bundle` → `dist-dev`). */
export function distName(bundleDir: string): string {
  return baseName(bundleDir.replace(/[\\/]+bundle[\\/]*$/, ''));
}

/**
 * Folder dialog (or a Recent Projects pick when `projectRoot` is given) → main validates `roku-config.*` and persists
 * the link → the panel's stamp refreshes so every surface follows. Toasts the outcome. True when linked.
 */
export async function linkRsgProject(panel: HTMLElement, ip: string, serial: string | undefined, projectRoot?: string): Promise<boolean> {
  const res = (await window.roku.rsgProjectLink(ip, serial, projectRoot)) as IpcResult<LinkData>;
  if (!res.ok) {
    showToast(res.error, 'error', undefined, panel);
    return false;
  }
  if (res.data?.canceled) return false;
  await refreshRsgAppInfo(panel);
  const name = baseName(res.data?.info?.projectRoot ?? projectRoot ?? '');
  if (res.data?.hasSourceMap) showToast(S.devApp.rsgProjectLinkedMap(name), 'success', undefined, panel);
  else showToast(S.devApp.rsgProjectLinkedNoBuild(name), 'warning', undefined, panel);
  return true;
}

/** Drop the project from the device's record (the manifest facts stay). Toasts the outcome. */
export async function unlinkRsgProject(panel: HTMLElement, ip: string, serial: string | undefined): Promise<void> {
  const res = (await window.roku.rsgProjectUnlink(ip, serial)) as IpcResult<unknown>;
  if (!res.ok) {
    showToast(res.error, 'error', undefined, panel);
    return;
  }
  await refreshRsgAppInfo(panel);
  showToast(S.devApp.rsgProjectUnlinked, 'info', undefined, panel);
}
