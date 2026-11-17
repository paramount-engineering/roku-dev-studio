/**
 * Hermes inspector probe — the live "is an RSG 2.0 (TypeScript) app in the foreground" signal.
 *
 * An SDK app's TypeScript engine serves the Chrome DevTools Protocol on port 9999 only while that
 * app is in the foreground: `GET /json/list` answers with one "Roku Hermes Bridgeless" target, and
 * the port refuses connections on the home screen, after Home exits the dev app, or while any
 * BrightScript-only app runs (verified on Roku OS 16.0.4, 2026-11-06). No developer password is
 * involved. A refusal means "unknown or not TypeScript" — a firewall gives the same answer — so
 * callers must never read it as a positive "BrightScript" claim.
 */
import type { IpcMainInvokeEvent } from 'electron';
import { IPC } from '../../shared/ipc/channels';
import type { IpPayload } from '../../shared/ipc/payloads';
import { RceSocket } from 'roku-dev-studio-rce';
import { HERMES_INSPECTOR_PORT, fetchHermesTargets, type HermesCreateConnection } from 'roku-dev-studio-api/lib/ts-debugger/hermes-cdp-client';
import { resolveRceDeviceBySerial, resolveRceInstanceBySerial } from '../rce-device-registry';

export { HERMES_INSPECTOR_PORT };
const PROBE_TIMEOUT_MS = 1500;

export interface TsAppProbeResult {
  running: boolean;
  /** CDP target id (changes on every app launch). */
  id?: string;
  title?: string;
  webSocketDebuggerUrl?: string;
  /** Why the probe said no, for the developer log; absent on a clean refusal. */
  error?: string;
}

/**
 * How to reach port 9999 on this device. An RCE device has no address (`ip` is its serial): the inspector
 * is tunneled through the instance's ports bridge, `wss://<instance>/api/v0/ports/9999` — the same tunnel
 * the BrightScript debugger uses for 8081 (debugger-handlers.ts). Physical devices dial TCP: undefined.
 * Rejects when the RCE instance cannot be resolved (device not running).
 */
export async function hermesCreateConnection(ip: string): Promise<HermesCreateConnection | undefined> {
  if (!resolveRceDeviceBySerial(ip)) return undefined;
  const r = await resolveRceInstanceBySerial(ip);
  if (!r.success) throw new Error(r.error);
  const { instanceApiUrl, token } = r.instance;
  return () => new RceSocket({ instanceApiUrl, token, port: HERMES_INSPECTOR_PORT });
}

/** One `GET /json/list` on 9999, bounded by {@link PROBE_TIMEOUT_MS}. Never throws. */
export async function probeTsApp(ip: string, timeoutMs = PROBE_TIMEOUT_MS, createConnection?: HermesCreateConnection): Promise<TsAppProbeResult> {
  try {
    const targets = await fetchHermesTargets(ip, timeoutMs, HERMES_INSPECTOR_PORT, createConnection ?? (await hermesCreateConnection(ip)));
    const first = targets?.[0];
    return first ? { running: true, ...first } : { running: false };
  } catch (e) {
    return { running: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export function setupTsAppHandlers(): void {
  const { ipcMain } = require('electron') as typeof import('electron');
  ipcMain.handle(IPC.TsAppProbe, async (_event: IpcMainInvokeEvent, payload: IpPayload): Promise<TsAppProbeResult> => {
    const ip = typeof payload?.ip === 'string' ? payload.ip.trim() : '';
    if (!ip) return { running: false, error: 'ip required' };
    return probeTsApp(ip);
  });
}
