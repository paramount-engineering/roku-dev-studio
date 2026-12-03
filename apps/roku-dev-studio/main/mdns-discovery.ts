/**
 * Passive mDNS discovery: a Roku that boots or joins the network announces itself on 5353, and its
 * card lands in the sidebar without a scan. Runs only while Settings → Automatic Scans is on AND its
 * "Listen for Device Announcements" row is on (`shouldListenForAnnouncements`); applied at startup and
 * on every Settings save, stopped on quit. A bind failure logs once and gives up — no retry loop.
 * Design: .discussion-docs/packager-8080-mdns-build-design.md §5.
 */
import { AUTO_SCAN_TRIGGERS_KEY, sanitizeAutoScanTriggers, shouldListenForAnnouncements, type AutoScanTriggers } from '../shared/auto-scan-policy';
import { IPC } from '../shared/ipc/channels';
import type { SafeSendFn } from '../shared/ipc/payloads';
import { lanDiscoveryHooks } from './lan-health';
import { loadSettings } from './settings';
import { mainLog } from './log.js';

const { startMdnsListener, describeDiscoveredDevice } = require('roku-dev-studio-api');

type Sighting = { ip: string; serial?: string; name?: string; goodbye: boolean };

/** A Roku re-announces every few seconds after boot; one device-info fetch per ip per window is plenty. */
const DEBOUNCE_MS = 30_000;

let stopListener: (() => void) | null = null;
let send: SafeSendFn | null = null;
const lastSeenAt = new Map<string, number>();

function onSighting(s: Sighting): void {
  if (!send) return;
  if (s.goodbye) {
    lastSeenAt.delete(s.ip);
    mainLog('[mdns] goodbye from', s.serial || s.ip);
    send(IPC.RokuDeviceGoodbye, { ip: s.ip, serial: s.serial });
    return;
  }
  const now = Date.now();
  const prev = lastSeenAt.get(s.ip);
  if (prev !== undefined && now - prev < DEBOUNCE_MS) return;
  lastSeenAt.set(s.ip, now);
  const hooks = lanDiscoveryHooks((device) => send?.(IPC.RokuDeviceAnnounced, device));
  describeDiscoveredDevice(s.ip)
    .then((device: { deviceName?: string } | null) => {
      if (!device) return;
      mainLog('[mdns]', device.deviceName || s.name || s.ip, 'announced itself at', s.ip);
      hooks.onDeviceFound(device);
    })
    .catch((e: unknown) => {
      lastSeenAt.delete(s.ip);
      hooks.onNetworkError(s.ip, (e as NodeJS.ErrnoException)?.code || 'EUNKNOWN');
    });
}

/** Start or stop to match the triggers; a no-op when nothing changed. */
export function applyMdnsTriggers(triggers: AutoScanTriggers): void {
  const want = shouldListenForAnnouncements(triggers);
  if (want === (stopListener !== null)) return;
  if (!want) {
    stopListener?.();
    stopListener = null;
    lastSeenAt.clear();
    mainLog('[mdns] stopped');
    return;
  }
  stopListener = startMdnsListener({
    onSighting,
    onNetworkError: (code: string, message: string) => mainLog(`[mdns] listener failed (${code}): ${message} — not retrying`),
    log: (m: string) => mainLog(m)
  });
}

export function setupMdnsDiscovery(safeSendToRenderer: SafeSendFn): void {
  send = safeSendToRenderer;
  applyMdnsTriggers(sanitizeAutoScanTriggers(loadSettings()[AUTO_SCAN_TRIGGERS_KEY]));
  (require('electron') as typeof import('electron')).app.once('before-quit', () => {
    stopListener?.();
    stopListener = null;
  });
}
