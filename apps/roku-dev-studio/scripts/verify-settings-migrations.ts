/**
 * Check for shared/platform/settings-migrations.ts — the ONE place legacy app-settings keys are
 * folded into their current names (main/settings.ts runs it on load). Pins: each legacy key is
 * removed, its value lands under the new key, values already written under the new key win, and a
 * file with no legacy keys is left untouched. `npm run verify:settings-migrations`.
 */
import assert from 'node:assert/strict';
import { migrateLegacySettingsKeys } from '../shared/platform/settings-migrations';
import { DEBUGGER_ENABLED_DEVICES_KEY, LEGACY_DEBUGGER_ENABLED_DEVICES_KEY } from '../shared/platform/debugger-enabled';
import {
  DEVICE_PERFORMANCE_REMEMBER_KEY,
  DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY,
  LEGACY_DEVICE_PERFORMANCE_REMEMBER_KEY,
  LEGACY_DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY
} from '../shared/platform/device-performance-settings';

// no legacy keys → untouched, nothing logged
const clean: Record<string, unknown> = { language: 'en', [DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY]: { A: true } };
const cleanCopy = structuredClone(clean);
assert.deepEqual(migrateLegacySettingsKeys(clean), []);
assert.deepEqual(clean, cleanCopy);

// Enable Debugger list: union of both, legacy removed
const dbg: Record<string, unknown> = { [LEGACY_DEBUGGER_ENABLED_DEVICES_KEY]: ['10.0.0.1', 'SER1'], [DEBUGGER_ENABLED_DEVICES_KEY]: ['SER1', 'SER2'] };
assert.equal(migrateLegacySettingsKeys(dbg).length, 1);
assert.deepEqual((dbg[DEBUGGER_ENABLED_DEVICES_KEY] as string[]).sort(), ['10.0.0.1', 'SER1', 'SER2']);
assert.equal(LEGACY_DEBUGGER_ENABLED_DEVICES_KEY in dbg, false);

// Device Performance shown-per-device map: legacy entries move, new-key entries win, legacy removed
const shown: Record<string, unknown> = {
  [LEGACY_DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY]: { OLD: true, BOTH: true },
  [DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY]: { NEW: true }
};
migrateLegacySettingsKeys(shown);
assert.deepEqual(shown, { [DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY]: { OLD: true, BOTH: true, NEW: true } });
const shownOnly: Record<string, unknown> = { [LEGACY_DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY]: { X: true } };
migrateLegacySettingsKeys(shownOnly);
assert.deepEqual(shownOnly, { [DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY]: { X: true } });
const shownBad: Record<string, unknown> = { [LEGACY_DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY]: 'nope' };
migrateLegacySettingsKeys(shownBad);
assert.deepEqual(shownBad, { [DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY]: {} });

// Remember toggle: legacy true carries over; an existing new value wins; junk reads as off
const rem: Record<string, unknown> = { [LEGACY_DEVICE_PERFORMANCE_REMEMBER_KEY]: true };
migrateLegacySettingsKeys(rem);
assert.deepEqual(rem, { [DEVICE_PERFORMANCE_REMEMBER_KEY]: true });
const remBoth: Record<string, unknown> = { [LEGACY_DEVICE_PERFORMANCE_REMEMBER_KEY]: true, [DEVICE_PERFORMANCE_REMEMBER_KEY]: false };
migrateLegacySettingsKeys(remBoth);
assert.deepEqual(remBoth, { [DEVICE_PERFORMANCE_REMEMBER_KEY]: false });
const remBad: Record<string, unknown> = { [LEGACY_DEVICE_PERFORMANCE_REMEMBER_KEY]: 'yes' };
migrateLegacySettingsKeys(remBad);
assert.deepEqual(remBad, { [DEVICE_PERFORMANCE_REMEMBER_KEY]: false });

// all three at once → one log line each, naming old → new; only new keys remain
const all: Record<string, unknown> = {
  [LEGACY_DEBUGGER_ENABLED_DEVICES_KEY]: ['A'],
  [LEGACY_DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY]: {},
  [LEGACY_DEVICE_PERFORMANCE_REMEMBER_KEY]: true
};
const log = migrateLegacySettingsKeys(all);
assert.equal(log.length, 3);
assert.ok(log.every((l) => /migrated .+ → .+/.test(l)));
assert.deepEqual(Object.keys(all).sort(), [DEBUGGER_ENABLED_DEVICES_KEY, DEVICE_PERFORMANCE_REMEMBER_KEY, DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY].sort());

// 'debug-last-sideload-zip' is removed outright (RDS keeps no local store/copy of a loaded app) — the
// key is dropped and nothing replaces it.
const dbgZip: Record<string, unknown> = { 'debug-last-sideload-zip': { X01: { zip: '/tmp/a.zip', ip: '1.2.3.4' } }, keep: 1 };
const dbgZipLog = migrateLegacySettingsKeys(dbgZip);
assert.equal(dbgZipLog.length, 1);
assert.equal('debug-last-sideload-zip' in dbgZip, false);
assert.deepEqual(dbgZip, { keep: 1 });

console.log('verify-settings-migrations: OK');
