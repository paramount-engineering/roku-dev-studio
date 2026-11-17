/**
 * "Link RSG 2.0 Project Folders" (Settings → MCP Server): the feature switch and the link / unlink calls shared by
 * the Dev App card's project line (components/dev-app/rsg-project-line.ts) and the Console sidebar's TypeScript
 * source-map row (modules/telnet/telnet-debug-runtimes.ts). The setting is read once and re-read on every Settings
 * save; surfaces subscribe to it instead of each calling getSetting.
 *
 * Why: a package installed from outside RDS (`rk deploy`, an MCP agent) leaves the device's RSG record without a
 * project, so the TypeScript debugger has no source map and Rebuild & Install has nothing to run. The link writes
 * that project into the same per-device record the install path fills (main: rsg-project-detect.ts).
 */
import { S } from '@shared/strings/index.js';
import type { RsgAppInfo } from '@shared/platform/rsg-app-info.js';
import { onAppSettingsChanged } from './app-settings-change-bus.js';
import { refreshRsgAppInfo } from './device-rsg-app.js';
import { showToast } from './ui.js';

/** App-settings key (main/settings.ts RSG_PROJECT_LINKING_KEY). Default off. */
export const RSG_PROJECT_LINKING_KEY = 'rsgProjectLinkingEnabled';

let enabled = false;
let started = false;
const listeners = new Set<() => void>();

async function load(): Promise<void> {
  try {
    const res = (await window.roku.getSetting(RSG_PROJECT_LINKING_KEY)) as { value?: unknown } | undefined;
    enabled = res?.value === true;
  } catch {
    enabled = false;
  }
  for (const fn of listeners) fn();
}

function start(): void {
  if (started) return;
  started = true;
  void load();
  onAppSettingsChanged(() => {
    void load();
  });
}

/** The cached switch — false until the first read lands (subscribe to learn when it does). */
export function isRsgProjectLinkingEnabled(): boolean {
  start();
  return enabled;
}

/** Fires after every (re)read of the setting. Returns the unsubscribe. */
export function onRsgProjectLinkingChanged(fn: () => void): () => void {
  listeners.add(fn);
  start();
  return () => {
    listeners.delete(fn);
  };
}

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
