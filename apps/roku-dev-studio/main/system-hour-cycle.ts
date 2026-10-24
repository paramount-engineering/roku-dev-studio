import { systemPreferences } from 'electron';
import { execFile } from 'child_process';

export type HourCycle = 'h12' | 'h23';

let cached: Promise<HourCycle | null> | undefined;

/** The OS clock preference (12- or 24-hour), or `null` to leave it to the locale default.
 *  Chromium formats times by locale alone (en-US → "01:05:09 PM" even with macOS's 24-Hour Time
 *  on), so renderers ask main for the real setting and pass it as `hourCycle`.
 *  ponytail: read once per run; a restart picks up a flipped OS toggle. */
export function systemHourCycle(): Promise<HourCycle | null> {
  return (cached ??= detect().catch(() => null));
}

async function detect(): Promise<HourCycle | null> {
  if (process.platform === 'darwin') {
    if (systemPreferences.getUserDefault('AppleICUForce24HourTime', 'boolean')) return 'h23';
    if (systemPreferences.getUserDefault('AppleICUForce12HourTime', 'boolean')) return 'h12';
    return null;
  }
  if (process.platform === 'win32') {
    const out = await run('reg', ['query', 'HKCU\\Control Panel\\International', '/v', 'sShortTime']);
    const pattern = /sShortTime\s+REG_SZ\s+(\S+)/.exec(out)?.[1] ?? '';
    return pattern.includes('H') ? 'h23' : pattern.includes('h') ? 'h12' : null;
  }
  const out = await run('gsettings', ['get', 'org.gnome.desktop.interface', 'clock-format']);
  return out.includes('24h') ? 'h23' : out.includes('12h') ? 'h12' : null;
}

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 3000, windowsHide: true }, (err, stdout) => (err ? reject(err) : resolve(String(stdout))));
  });
}
