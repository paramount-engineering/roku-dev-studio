/**
 * Check for shared/platform/console-auto-connect.ts — the ONE "Auto Connect → Console/8085"
 * predicate/mutator. ON by default (the stored list is the opt-OUT list), keyed like Enable Debugger.
 * `npm run verify:console-auto-connect`.
 */
import assert from 'node:assert/strict';
import { isConsoleAutoConnect, withConsoleAutoConnect } from '../shared/platform/console-auto-connect';

const express = { serial: 'X00400EX7Q2M', ip: '192.168.1.137' };

// default on: no setting, garbage, or an empty list
assert.equal(isConsoleAutoConnect(undefined, express), true);
assert.equal(isConsoleAutoConnect('not-a-list', express), true);
assert.equal(isConsoleAutoConnect([], express), true);
// opted out by identity key (serial) even though the raw IP is not listed
assert.equal(isConsoleAutoConnect(['X00400EX7Q2M'], express), false);
// a legacy raw-IP entry also counts as opted out
assert.equal(isConsoleAutoConnect(['192.168.1.137'], { ip: '192.168.1.137' }), false);
// another device's entry does not affect this one
assert.equal(isConsoleAutoConnect(['OTHER'], express), true);

// unticking stores the key; re-ticking removes it (and any raw-IP form); never mutates the input
const src: string[] = [];
const off = withConsoleAutoConnect(src, express, false);
assert.deepEqual(off, ['X00400EX7Q2M']);
assert.deepEqual(src, []);
assert.deepEqual(withConsoleAutoConnect(['X00400EX7Q2M', '192.168.1.137', 'OTHER'], express, true), ['OTHER']);
// no serial → keyed by IP
assert.deepEqual(withConsoleAutoConnect([], { ip: '1.2.3.4' }, false), ['1.2.3.4']);

console.log('verify-console-auto-connect: OK');
