/**
 * LAN health state for this machine: "Roku Dev Studio itself is being refused local network access"
 * — the macOS Local Network permission, a firewall, an endpoint agent — as opposed to one device being
 * off. Fed by every local ECP result (reachability checks, wrapped commands) and by discovery; the
 * verdict comes from the pure classifier in `shared/platform/lan-health.ts`. Consumers: the sidebar
 * card (via IPC), the MCP bridge (`lanHealth` on /health, /devices and scans).
 *
 * Detection only. The app never tries to route around the block; it tells the user where to look.
 */
import os from 'os';
import { execFile } from 'child_process';
import type { Shell } from 'electron';
import { classifyLan, isLocalSubnet, lanErrorCode, LAN_RECENT_OK_MS, type LanSample, type LanVerdict } from '../shared/platform/lan-health';
import { IPC } from '../shared/ipc/channels';
import type { SafeSendFn } from '../shared/ipc/payloads';
import { openExternalUrl } from './open-external-url';
import { mainLog } from './log.js';

export interface LanHealthState extends LanVerdict {
  /** When the block was first seen (ms since epoch), null when clear. */
  since: number | null;
  platform: NodeJS.Platform;
}

const hosts = new Map<string, LanSample>();
const listeners = new Set<(state: LanHealthState) => void>();
let current: LanHealthState = { blocked: false, confidence: null, code: null, since: null, platform: process.platform };

// os.networkInterfaces() is a syscall per call; the reachability loop samples several devices a second.
let ifaceCache: { at: number; value: ReturnType<typeof os.networkInterfaces> } | null = null;
function interfaces(): ReturnType<typeof os.networkInterfaces> {
  const now = Date.now();
  if (!ifaceCache || now - ifaceCache.at > 5000) ifaceCache = { at: now, value: os.networkInterfaces() };
  return ifaceCache.value;
}

/**
 * Record the outcome of one request to a LAN host. Off-subnet targets (relay servers, RCE) are ignored —
 * they say nothing about this machine's local network access.
 */
export function recordLanResult(ip: unknown, ok: boolean, code?: unknown, message?: unknown): void {
  if (typeof ip !== 'string' || !isLocalSubnet(ip, interfaces() as Record<string, Array<{ family: string | number; internal: boolean; address: string; netmask?: string }> | undefined>)) return;
  const now = Date.now();
  const prev = hosts.get(ip);
  hosts.set(ip, {
    ip, ok, code: ok ? null : lanErrorCode(code, message), at: now,
    lastOkAt: ok ? now : (prev?.lastOkAt ?? null),
    failingSince: ok ? null : (prev?.failingSince ?? now)
  });
  // A subnet sweep lands a sample per probed IP (~250 in 3 s). Prune by age — evicting the oldest entries
  // threw away the successes that keep the verdict clear and the sweep's noise flipped it back and forth.
  if (hosts.size > 64) for (const h of hosts.values()) if (now - h.at > LAN_RECENT_OK_MS) hosts.delete(h.ip);
  const v = classifyLan(hosts.values(), now);
  if (v.blocked === current.blocked && v.confidence === current.confidence) return;
  current = { ...v, since: v.blocked ? (current.since ?? now) : null, platform: process.platform };
  mainLog(v.blocked ? `[lan-health] local network access looks blocked (${v.confidence}, ${v.code})` : '[lan-health] local network access restored');
  for (const cb of listeners) {
    try { cb(current); } catch (e) { mainLog('[lan-health] listener failed:', e instanceof Error ? e.message : String(e)); }
  }
}

/**
 * Hooks for `ssdpDiscover` / `subnetScan`: every found device is a LAN success, every send or request
 * failure a sample. `onDeviceFound` runs after the sample is recorded.
 */
export function lanDiscoveryHooks(onDeviceFound?: (device: unknown) => void): {
  onDeviceFound: (device: unknown) => void;
  onNetworkError: (ip: string, code: string) => void;
} {
  return {
    onDeviceFound: (device) => {
      recordLanResult((device as { ip?: unknown })?.ip, true);
      onDeviceFound?.(device);
    },
    onNetworkError: (ip, code) => recordLanResult(ip, false, code)
  };
}

export function getLanHealth(): LanHealthState {
  return current;
}

export function onLanHealthChange(cb: (state: LanHealthState) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Fixed system URI for System Settings → Privacy & Security → Local Network (not user input). */
const MAC_LOCAL_NETWORK_PANE = 'x-apple.systempreferences:com.apple.preference.security?Privacy_LocalNetwork';
/** No settings page to deep-link on Linux: the docs explain ufw / firewalld / sandbox permissions. */
const LINUX_HELP_URL = 'https://paramount-engineering.github.io/roku-dev-studio/install.html#troubleshooting';

/** Open where the fix lives on this platform. Detection never works around the block; this only points at it. */
export function openLanSettings(shell: Shell): Promise<void> {
  if (process.platform === 'darwin') return shell.openExternal(MAC_LOCAL_NETWORK_PANE);
  if (process.platform === 'win32') {
    // "Allow an app or feature through Windows Defender Firewall" has no URL scheme; the control panel page does.
    return new Promise((resolve, reject) =>
      execFile('control.exe', ['/name', 'Microsoft.WindowsFirewall', '/page', 'pageConfigureApps'], { windowsHide: true }, (err) => (err ? reject(err) : resolve()))
    );
  }
  return openExternalUrl(shell, LINUX_HELP_URL);
}

/** IPC: current verdict on demand, change pushes, and the settings action. */
export function setupLanHealth(safeSendToRenderer: SafeSendFn): void {
  const { ipcMain, shell } = require('electron') as typeof import('electron');
  ipcMain.handle(IPC.LanHealthGet, async () => getLanHealth());
  ipcMain.handle(IPC.LanOpenSettings, async () => {
    try {
      await openLanSettings(shell);
      return { success: true };
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : String(e) };
    }
  });
  onLanHealthChange((state) => safeSendToRenderer(IPC.LanHealthChanged, state));
}
