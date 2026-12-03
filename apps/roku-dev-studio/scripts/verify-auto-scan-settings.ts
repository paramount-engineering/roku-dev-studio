/**
 * Check for shared/auto-scan-policy.ts — the Automatic Scans settings behind event-driven sidebar
 * rescans. Pins: an absent key is "everything on, 30 min"; unknown fields are dropped and partial
 * objects merge over defaults; the background dropdown snaps to its fixed option set; the master
 * switch silences every trigger while Off (0) silences only the background one; a burst of reasons
 * groups by event with counts. `npm run verify:auto-scan-settings`.
 */
import assert from 'node:assert/strict';
import {
  AUTO_SCAN_BACKGROUND_OPTIONS,
  AUTO_SCAN_TRIGGER_DEFAULTS,
  groupAutoScanReasons,
  sanitizeAutoScanTriggers,
  shouldAutoScan,
  shouldListenForAnnouncements,
  type AutoScanReason,
  type AutoScanTrigger
} from '../shared/auto-scan-policy';

const TRIGGERS: AutoScanTrigger[] = [
  'onReachabilityFlip',
  'onSystemResume',
  'returnFromBackground',
  'onNetworkChange',
  'onRemoteLocationOnline'
];

// 1. Absent / garbage → defaults: every switch on, 30 min, toast on.
for (const raw of [undefined, null, 'x', 42, [], true]) {
  assert.deepEqual(sanitizeAutoScanTriggers(raw), { ...AUTO_SCAN_TRIGGER_DEFAULTS }, `defaults for ${String(raw)}`);
}
assert.equal(AUTO_SCAN_TRIGGER_DEFAULTS.backgroundAfterMinutes, 30);
for (const [k, v] of Object.entries(AUTO_SCAN_TRIGGER_DEFAULTS)) {
  if (k !== 'backgroundAfterMinutes') assert.equal(v, true, `${k} defaults on`);
}
for (const t of TRIGGERS) assert.equal(shouldAutoScan(AUTO_SCAN_TRIGGER_DEFAULTS, t), true, `${t} on by default`);

// 2. Partial object merges over defaults; unknown fields dropped; non-boolean switch values ignored.
const partial = sanitizeAutoScanTriggers({ onSystemResume: false, bogus: 1, toastOnRun: 'yes' });
assert.equal(partial.onSystemResume, false);
assert.equal(partial.toastOnRun, true);
assert.equal('bogus' in partial, false);
assert.equal(partial.onNetworkChange, true);

// 3. The dropdown snaps to the fixed option set (numbers only — the Settings window posts Number()).
assert.equal(sanitizeAutoScanTriggers({ backgroundAfterMinutes: 45 }).backgroundAfterMinutes, 30);
assert.equal(sanitizeAutoScanTriggers({ backgroundAfterMinutes: '60' }).backgroundAfterMinutes, 30);
assert.equal(sanitizeAutoScanTriggers({ backgroundAfterMinutes: -10 }).backgroundAfterMinutes, 30);
for (const m of AUTO_SCAN_BACKGROUND_OPTIONS) {
  assert.equal(sanitizeAutoScanTriggers({ backgroundAfterMinutes: m }).backgroundAfterMinutes, m);
}

// 4. Master off silences every trigger (values kept); Off (0) silences only the background trigger.
const masterOff = sanitizeAutoScanTriggers({ enabled: false });
assert.equal(masterOff.onReachabilityFlip, true, 'child values survive master off');
for (const t of TRIGGERS) assert.equal(shouldAutoScan(masterOff, t), false, `${t} silenced by master`);
const bgOff = sanitizeAutoScanTriggers({ backgroundAfterMinutes: 0 });
assert.equal(shouldAutoScan(bgOff, 'returnFromBackground'), false);
assert.equal(shouldAutoScan(bgOff, 'onSystemResume'), true);
assert.equal(shouldAutoScan(sanitizeAutoScanTriggers({ onNetworkChange: false }), 'onNetworkChange'), false);
// 4b. The passive mDNS listener rides the same setting: on by default, its own row turns it off, master off silences it.
assert.equal(shouldListenForAnnouncements(AUTO_SCAN_TRIGGER_DEFAULTS), true);
assert.equal(shouldListenForAnnouncements(sanitizeAutoScanTriggers({ listenForAnnouncements: false })), false);
assert.equal(shouldListenForAnnouncements(masterOff), false);
assert.equal(masterOff.listenForAnnouncements, true, 'row value survives master off');

// 5. Burst grouping: one group per kind of event, counted, first-appearance order; flips split by direction.
const flip = (label: string, nowReachable: boolean): AutoScanReason => ({
  kind: 'reachabilityFlip',
  deviceKey: label,
  label,
  nowReachable
});
assert.deepEqual(
  groupAutoScanReasons([flip('A', false), flip('B', false), flip('C', true), { kind: 'systemResume' }, flip('D', false)]),
  [
    { kind: 'offline', count: 3 },
    { kind: 'online', count: 1 },
    { kind: 'systemResume', count: 1 }
  ]
);
assert.deepEqual(groupAutoScanReasons([]), []);

console.log('verify-auto-scan-settings: OK');
