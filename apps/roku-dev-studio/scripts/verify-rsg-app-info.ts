/**
 * Check for shared/platform/rsg-app-info.ts — the ONE per-device "what RSG 2.0 package is installed"
 * predicate/mutator. Locks the rules every consumer relies on: match by identity key (serial when known,
 * else IP), honor a raw-IP entry, drop it once a serial-keyed one is written, and clear on `null`.
 * `npm run verify:rsg-app-info`.
 */
import assert from 'node:assert/strict';
import { asRsgAppInfoMap, getRsgAppInfo, isRsgManifest, withCarriedProject, withRsgAppInfo, withRsgProjectLink, withoutProjectLinks, type RsgAppInfo } from '../shared/platform/rsg-app-info';

const express = { serial: 'X00400EX7Q2M', ip: '192.168.1.137' };
const ts: RsgAppInfo = { tsPath: 'pkg:/source/compiled/index.js', rsgVersion: '2.0', projectRoot: '/p', bundleDir: '/p/dist-dev/bundle', at: 1 };
const legacy: RsgAppInfo = { tsPath: 'pkg:/source/compiled/index.hbc', at: 0 };
const map = { X00400EX7Q2M: ts, '10.20.30.40': legacy };

// identity key (serial) matches even though the raw IP has no entry
assert.equal(getRsgAppInfo(map, express), ts);
// raw-IP entry still matches when the serial is unknown or absent from the map
assert.equal(getRsgAppInfo(map, { serial: 'UNKNOWN', ip: '10.20.30.40' }), legacy);
assert.equal(getRsgAppInfo(map, { ip: '10.20.30.40' }), legacy);
// neither form → undefined; garbage input → undefined
assert.equal(getRsgAppInfo(map, { serial: 'NOPE', ip: '1.2.3.4' }), undefined);
assert.equal(getRsgAppInfo(undefined, express), undefined);
assert.equal(getRsgAppInfo('not-a-map', express), undefined);
assert.deepEqual(asRsgAppInfoMap({ a: ts, b: 'junk', c: null, d: [1] }), { a: ts });

// writing under the serial key drops the now-redundant raw-IP entry
const written = withRsgAppInfo({ '10.20.30.40': legacy, OTHER: ts }, { serial: 'YL00EX294817', ip: '10.20.30.40' }, ts);
assert.deepEqual(Object.keys(written).sort(), ['OTHER', 'YL00EX294817']);
// `null` clears both forms
assert.deepEqual(withRsgAppInfo({ YL00EX294817: ts, '10.20.30.40': legacy, OTHER: ts }, { serial: 'YL00EX294817', ip: '10.20.30.40' }, null), { OTHER: ts });
// never mutates the input; no serial → keyed by IP
const src = { A: ts };
assert.deepEqual(withRsgAppInfo(src, { ip: '1.2.3.4' }, legacy), { A: ts, '1.2.3.4': legacy });
assert.deepEqual(src, { A: ts });

// manifest predicate: ts_path or rsg_version 2.x; an unreadable manifest (undefined) is not RSG
assert.equal(isRsgManifest({ tsPath: 'pkg:/source/compiled/index.js' }), true);
assert.equal(isRsgManifest({ rsgVersion: '2.0' }), true);
assert.equal(isRsgManifest({ rsgVersion: '1.3' }), false);
assert.equal(isRsgManifest(undefined), false);

console.log('verify-rsg-app-info: OK');

// project link (Dev App project line / TypeScript source-map row): the project half changes, the manifest half stays
const installed: RsgAppInfo = { title: 'Trivia', tsPath: 'pkg:/source/compiled/index.js', rsgVersion: '2.0', sourceMapSha: 'abc', at: 5 };
assert.deepEqual(withRsgProjectLink(installed, { projectRoot: '/p', bundleDir: '/p/dist-dev/bundle' }), { ...installed, projectRoot: '/p', bundleDir: '/p/dist-dev/bundle' });
// relinking to a project with no build yet drops the stale bundleDir
assert.deepEqual(withRsgProjectLink({ ...installed, projectRoot: '/old', bundleDir: '/old/dist-dev/bundle' }, { projectRoot: '/p' }), { ...installed, projectRoot: '/p' });
// no record yet (an rk deploy RDS never saw) → a bare SDK record carrying the link
assert.deepEqual(withRsgProjectLink(undefined, { projectRoot: '/p' }, 42), { rsgVersion: '2.0', at: 42, projectRoot: '/p' });
// unlink keeps the manifest facts, removes a link-only record, and is a no-op on nothing
assert.deepEqual(withRsgProjectLink({ ...installed, projectRoot: '/p', bundleDir: '/b' }, null), installed);
assert.equal(withRsgProjectLink({ rsgVersion: '2.0', at: 42, projectRoot: '/p' }, null), null);
assert.equal(withRsgProjectLink(undefined, null), null);
// never mutates the input
const before = { ...installed, projectRoot: '/p' };
withRsgProjectLink(before, null);
assert.deepEqual(before, { ...installed, projectRoot: '/p' });

// a reinstall keeps a link the record already held (same title, or none to compare), drops it for a different app,
// never overrides a project the new install detected itself, and carries nothing from a record without one
const prior: RsgAppInfo = { title: 'App', rsgVersion: '2.0', at: 1, projectRoot: '/p', bundleDir: '/b' };
assert.deepEqual(withCarriedProject({ title: 'App', rsgVersion: '2.0', at: 2 }, prior), { title: 'App', rsgVersion: '2.0', at: 2, projectRoot: '/p', bundleDir: '/b' });
assert.deepEqual(withCarriedProject({ rsgVersion: '2.0', at: 2 }, prior), { rsgVersion: '2.0', at: 2, projectRoot: '/p', bundleDir: '/b' });
assert.deepEqual(withCarriedProject({ title: 'Other', rsgVersion: '2.0', at: 2 }, prior), { title: 'Other', rsgVersion: '2.0', at: 2 });
assert.deepEqual(withCarriedProject({ title: 'App', rsgVersion: '2.0', at: 2, projectRoot: '/q' }, prior), { title: 'App', rsgVersion: '2.0', at: 2, projectRoot: '/q' });
assert.deepEqual(withCarriedProject({ title: 'App', rsgVersion: '2.0', at: 2 }, { title: 'App', rsgVersion: '2.0', at: 1 }), { title: 'App', rsgVersion: '2.0', at: 2 });

// "Link Project Folders" off forgets every link: manifest facts stay, link-only records go, junk input → {}
assert.deepEqual(
  withoutProjectLinks({ A: { ...installed, projectRoot: '/p', bundleDir: '/b' }, B: { rsgVersion: '2.0', at: 1, projectRoot: '/q' }, C: installed }),
  { A: installed, C: installed }
);
assert.deepEqual(withoutProjectLinks(null), {});

console.log('verify-rsg-app-info: OK (incl. project link + carried project + forget-all)');
