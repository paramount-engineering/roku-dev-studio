/**
 * The .zip a device was last debug-sideloaded with THIS SESSION — what the debug sidebar's Restart /
 * Relaunch re-sideloads (clean install, remotedebug=1) so a fresh run waits for the debugger again.
 *
 * IN-MEMORY ONLY, AND BY REFERENCE. RDS keeps no on-disk store and no copy of the user's app — see the
 * "Never keep a local store or copy of a loaded app" rule in CLAUDE.md. The reference lives in the api
 * package's `scan-stops` map (which also feeds the STOP scan) and dies with the app session. After a
 * restart, or when the referenced file is gone (e.g. a Sideload Relay upload's temp zip), Relaunch
 * reports "no previous build" and the user re-sideloads. Nothing is written to settings and nothing is
 * copied into userData.
 *
 * (Earlier builds persisted the paths in `debug-last-sideload-zip` and copied temp uploads into
 * `userData/debug-relaunch/`. That was never a disclosed feature; both are removed, the setting is
 * dropped by migrateLegacySettingsKeys, and {@link cleanupLegacyDebugRelaunchCopies} deletes the old
 * copies on startup.)
 */
const scan = require('roku-dev-studio-api/lib/debugger/scan-stops') as {
  rememberSideloadZip: (ip: string, zipPath: string) => void;
  getRememberedZip: (ip: string) => string | undefined;
};

/** Remember (in memory, by path) the build just debug-sideloaded to `ip`, so Relaunch can re-run it. */
export function rememberDebugZip(ip: string, zip: string): void {
  if (!ip || !zip) return;
  scan.rememberSideloadZip(ip, zip);
}

/** The build to re-sideload for `ip` this session, or undefined (restart / file gone → caller reports it). */
export function recallDebugZip(ip: string): string | undefined {
  return scan.getRememberedZip(ip);
}

/** One-time cleanup of the old `userData/debug-relaunch/` copies RDS used to make. Call once at startup. */
export function cleanupLegacyDebugRelaunchCopies(): void {
  try {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const { app } = require('electron') as typeof import('electron');
    const dir = path.join(app.getPath('userData'), 'debug-relaunch');
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* best-effort cleanup */
  }
}
