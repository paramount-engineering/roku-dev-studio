/**
 * Pins the per-thread `app-object-counts` parsing rules (`?format=app-and-group-totals`):
 *  - type rows and totals come from `<totals>` only (the per-thread `<groups>` repeat every type,
 *    so an unscoped parse would double-count);
 *  - each `<group>` yields id / name / totals / its own Top-10;
 *  - `mergeObjectGroupsByName` folds same-named groups (Roku OS 14.5, no stable thread ids);
 *  - `softwareVersionBelow` drives the 14.6 gate.
 * Run: npm run verify:object-counts-groups
 */
import assert from 'node:assert/strict';
import {
  mergeObjectGroupsByName,
  parseObjectCountsBreakdown,
  softwareVersionBelow
} from '../renderer/components/dev-app/remote-metrics-charts.js';

const obj = (type: string, count: number, bytes: number) =>
  `<object><type>${type}</type><count>${count}</count><num-bytes-physical>${bytes}</num-bytes-physical></object>`;
const group = (name: string, id: string, count: number, bytes: number, objects: string) =>
  `<group><name>${name}</name><thread-id>${id}</thread-id><objects-count>${count}</objects-count>` +
  `<objects-num-bytes-physical>${bytes}</objects-num-bytes-physical><objects>${objects}</objects></group>`;

const totals =
  `<totals><objects-count>10</objects-count><objects-num-bytes-physical>1000</objects-num-bytes-physical>` +
  `<objects>${obj('roArray', 6, 600)}${obj('roString', 4, 400)}</objects></totals>`;
const groups =
  `<groups>` +
  group('ui:Main', 'AA', 7, 700, obj('roArray', 5, 500) + obj('roString', 2, 200)) +
  group('HelperTask', 'BB', 2, 200, obj('roArray', 1, 100) + obj('roString', 1, 100)) +
  group('HelperTask', 'CC', 1, 100, obj('roString', 1, 100)) +
  `</groups>`;
const grouped = `<app-object-counts><objects-counts>${totals}${groups}</objects-counts><status>OK</status></app-object-counts>`;

// Grouped document: rows + totals scoped to <totals>, groups parsed.
const bd = parseObjectCountsBreakdown(grouped);
assert.equal(bd.total, 10, 'total comes from <totals>, not the group sum');
assert.equal(bd.totalBytes, 1000);
assert.deepEqual(
  bd.rows.map((r) => [r.label, r.count]),
  [['roArray', 6], ['roString', 4]],
  'type rows must not include the per-thread repeats'
);
assert.ok(bd.groups && bd.groups.length === 3, 'three thread groups');
const main = bd.groups![0];
assert.equal(main.id, 'AA');
assert.equal(main.name, 'ui:Main');
assert.equal(main.count, 7);
assert.equal(main.bytes, 700);
assert.deepEqual(main.rows.map((r) => [r.label, r.count]), [['roArray', 5], ['roString', 2]]);

// Same-name merge (14.5 fallback): HelperTask BB + CC → one group keyed by name.
const merged = mergeObjectGroupsByName(bd.groups!);
assert.equal(merged.length, 2);
const helper = merged.find((g) => g.name === 'HelperTask')!;
assert.equal(helper.id, 'HelperTask');
assert.equal(helper.count, 3);
assert.equal(helper.bytes, 300);
assert.deepEqual(helper.rows.map((r) => [r.label, r.count, r.bytes]), [['roString', 2, 200], ['roArray', 1, 100]]);
assert.equal(bd.groups![1].count, 2, 'merge must not mutate the source groups');

// Plain (pre-14.5 / no format param) document: unchanged behaviour, no groups key.
const plain = parseObjectCountsBreakdown(
  `<app-object-counts><objects-count>10</objects-count><objects>${obj('roArray', 6, 600)}${obj('roString', 4, 400)}</objects></app-object-counts>`
);
assert.equal(plain.total, 10);
assert.equal(plain.rows.length, 2);
assert.equal(plain.groups, undefined);

// Firmware gate.
assert.equal(softwareVersionBelow('14.5.4 build 4164', 14, 6), true);
assert.equal(softwareVersionBelow('14.6.0', 14, 6), false);
assert.equal(softwareVersionBelow('16.0.4', 14, 6), false);
assert.equal(softwareVersionBelow('13.0.0', 14, 6), true);
assert.equal(softwareVersionBelow(null, 14, 6), false, 'unknown version is not "known to be below"');

console.log('verify-object-counts-groups: OK');
