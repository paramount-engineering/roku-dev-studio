/**
 * One-time settings key renames, applied to the parsed `app-settings.json` object the first time a
 * legacy key is seen. Pure: mutates `settings` in place and returns one log line per migration
 * (empty when nothing changed) so the caller decides whether to persist. main/settings.ts is the
 * only caller; `npm run verify:settings-migrations` pins the rules.
 */
import {
  DEBUGGER_ENABLED_DEVICES_KEY,
  LEGACY_DEBUGGER_ENABLED_DEVICES_KEY,
  asDebuggerEnabledList
} from './debugger-enabled.js';
import {
  DEVICE_PERFORMANCE_REMEMBER_KEY,
  DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY,
  LEGACY_DEVICE_PERFORMANCE_REMEMBER_KEY,
  LEGACY_DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY
} from './device-performance-settings.js';

function asRecord(v: unknown): Record<string, unknown> {
  return v != null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export function migrateLegacySettingsKeys(settings: Record<string, unknown>): string[] {
  const log: string[] = [];
  const moved = (from: string, to: string): void => {
    delete settings[from];
    log.push(`[settings] migrated ${from} → ${to}`);
  };

  // Enable Debugger: a list of identity keys — keep the union of both lists.
  if (LEGACY_DEBUGGER_ENABLED_DEVICES_KEY in settings) {
    settings[DEBUGGER_ENABLED_DEVICES_KEY] = [
      ...new Set([
        ...asDebuggerEnabledList(settings[DEBUGGER_ENABLED_DEVICES_KEY]),
        ...asDebuggerEnabledList(settings[LEGACY_DEBUGGER_ENABLED_DEVICES_KEY])
      ])
    ];
    moved(LEGACY_DEBUGGER_ENABLED_DEVICES_KEY, DEBUGGER_ENABLED_DEVICES_KEY);
  }

  // Device Performance shown-per-device map — entries already under the new key were written after
  // the rename, so they win over the legacy copy.
  if (LEGACY_DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY in settings) {
    settings[DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY] = {
      ...asRecord(settings[LEGACY_DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY]),
      ...asRecord(settings[DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY])
    };
    moved(LEGACY_DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY, DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY);
  }

  // Remember toggle: a boolean — an existing new value wins; otherwise only an explicit true carries over.
  if (LEGACY_DEVICE_PERFORMANCE_REMEMBER_KEY in settings) {
    if (typeof settings[DEVICE_PERFORMANCE_REMEMBER_KEY] !== 'boolean') {
      settings[DEVICE_PERFORMANCE_REMEMBER_KEY] = settings[LEGACY_DEVICE_PERFORMANCE_REMEMBER_KEY] === true;
    }
    moved(LEGACY_DEVICE_PERFORMANCE_REMEMBER_KEY, DEVICE_PERFORMANCE_REMEMBER_KEY);
  }

  // 'debug-last-sideload-zip' persisted per-device paths to (and copies of) the user's app so Relaunch
  // could re-sideload after a restart. That silent on-disk store/copy was never a disclosed feature and
  // is gone (RDS keeps only an in-session reference now). Drop the key; the old copies under
  // userData/debug-relaunch/ are removed separately by cleanupLegacyDebugRelaunchCopies() at startup.
  if ('debug-last-sideload-zip' in settings) {
    delete settings['debug-last-sideload-zip'];
    log.push('[settings] removed debug-last-sideload-zip (RDS no longer keeps a local store/copy of loaded apps)');
  }

  return log;
}
