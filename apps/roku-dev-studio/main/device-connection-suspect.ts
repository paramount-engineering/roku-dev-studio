/**
 * Fans out reachability *hints* about a device IP to every open window, so the renderer can re-run
 * its real reachability probe (`checkDeviceConnection`) immediately instead of waiting for the next
 * scheduled poll. Two directions:
 *
 *  - suspect — a live request just failed at the connection level (the device may have gone away);
 *  - alive   — a live request just got an answer (the device is back; if the renderer still shows
 *              it offline, the scheduled probe is sitting in its widened backoff and would
 *              otherwise leave the "Device Offline" banner up for minutes).
 *
 * This module is NOT the source of truth for "is the device offline" — it only decides *when* to
 * ask; the renderer's own ECP probe still decides the answer. See `IPC.DeviceConnectionSuspect` /
 * `IPC.DeviceConnectionAlive` in `shared/ipc/channels.ts`.
 *
 * Debounced per IP and direction: several call sites (a failed ECP query, a dropped Telnet
 * socket, …) can all notice the same outage within milliseconds of each other, and a healthy
 * device answers constantly — the renderer ignores alive hints for devices it already shows online.
 */

import { IPC } from '../shared/ipc/channels';
import { recordLanResult } from './lan-health';

const { BrowserWindow } = require('electron') as typeof import('electron');

const DEBOUNCE_MS = 2000;
const lastSuspectAtMs = new Map<string, number>();
const lastAliveAtMs = new Map<string, number>();

function fanOut(channel: string, ip: string, lastAtMs: Map<string, number>): void {
  const now = Date.now();
  const last = lastAtMs.get(ip);
  if (last != null && now - last < DEBOUNCE_MS) return;
  lastAtMs.set(ip, now);

  for (const win of BrowserWindow.getAllWindows()) {
    if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
      win.webContents.send(channel, { ip });
    }
  }
}

export function notifyDeviceConnectionSuspect(ip: string): void {
  fanOut(IPC.DeviceConnectionSuspect, ip, lastSuspectAtMs);
}

export function notifyDeviceConnectionAlive(ip: string): void {
  fanOut(IPC.DeviceConnectionAlive, ip, lastAliveAtMs);
}

/**
 * `ecpRequest` (roku-dev-studio-api/ecp.ts) sets `statusCode` only when the device actually
 * responded (including 4xx/5xx) — a connection-level failure (ECONNREFUSED, EHOSTDOWN, a
 * timeout, …) never gets that far, so it never has one. That absence is a cleaner signal than
 * string-matching the error text. The Digest-based APIs (dev auth, screenshot, sideload) carry no
 * `statusCode` but flag a 401 as `authFailed`, which likewise proves the device answered.
 */
export function isConnectionLevelFailure(result: unknown): boolean {
  if (result == null || typeof result !== 'object') return false;
  const r = result as { success?: unknown; statusCode?: unknown; authFailed?: unknown };
  return r.success === false && r.statusCode == null && r.authFailed !== true;
}

function deviceResponded(result: unknown): boolean {
  if (result == null || typeof result !== 'object') return false;
  const r = result as { success?: unknown; statusCode?: unknown; authFailed?: unknown };
  return r.success === true || r.statusCode != null || r.authFailed === true;
}

/** Classify a live request's result and send the matching hint (if any). */
export function hintReachabilityFromResult(ip: string, result: unknown): void {
  const r = (result ?? {}) as { code?: unknown; error?: unknown };
  recordLanResult(ip, deviceResponded(result), r.code, r.error); // LAN-health classifier (blocked vs. one device off)
  if (isConnectionLevelFailure(result)) notifyDeviceConnectionSuspect(ip);
  else if (deviceResponded(result)) notifyDeviceConnectionAlive(ip);
}

/** Runs `fn` and hints from its result — the wrapper form of `hintReachabilityFromResult`. */
export async function withReachabilityHint<T>(ip: string, fn: () => Promise<T>): Promise<T> {
  const result = await fn();
  hintReachabilityFromResult(ip, result);
  return result;
}
