/**
 * Tells the renderer the machine woke from sleep, and whether the host's IPv4 addresses changed
 * while it slept — the two automatic-scan triggers only main can observe (powerMonitor; the
 * renderer's `online` event does not fire for a Wi-Fi switch that stays "online"). Policy — whether
 * to scan at all — lives in the renderer's Automatic Scans settings; this only reports.
 */
import { IPC } from '../shared/ipc/channels';
import type { SafeSendFn } from '../shared/ipc/payloads';
import { onSystemResume, onSystemSuspend } from './power-state';

const os = require('os') as typeof import('os');

/** DHCP / Wi-Fi re-association settles a little after wake; sampling too early reads as "unchanged". */
const RESUME_SETTLE_MS = 3000;

function interfaceSignature(): string {
  const ifaces = os.networkInterfaces();
  const addrs: string[] = [];
  for (const name of Object.keys(ifaces)) {
    for (const info of ifaces[name] || []) {
      if (info && info.family === 'IPv4' && !info.internal) addrs.push(`${name}=${info.address}`);
    }
  }
  return addrs.sort().join('|');
}

export function wireSystemResumeSignal(safeSend: SafeSendFn): void {
  let beforeSleep = interfaceSignature();
  onSystemSuspend(() => {
    beforeSleep = interfaceSignature();
  });
  onSystemResume(() => {
    setTimeout(() => {
      safeSend(IPC.SystemResumed, { networkChanged: interfaceSignature() !== beforeSleep });
    }, RESUME_SETTLE_MS);
  });
}
