/**
 * Check for shared/platform/lan-health.ts — the classifier behind the sidebar's "Local Network Access
 * Blocked" card. Pins: instant refusals on two same-subnet hosts flip it (certain); timeouts flip it
 * only when the hosts answered recently (likely); one failing device, an off-subnet host, or any LAN
 * success inside the window keep it clear; samples age out. `npm run verify:lan-health`.
 */
import assert from 'node:assert/strict';
import { classifyLan, isLocalSubnet, lanErrorCode, LAN_WINDOW_MS, LAN_RECENT_OK_MS, LAN_CONFIRM_MS } from '../shared/platform/lan-health.js';

const ifaces = {
  lo0: [{ family: 'IPv4', internal: true, address: '127.0.0.1', netmask: '255.0.0.0' }],
  en0: [{ family: 'IPv4', internal: false, address: '192.168.1.181', netmask: '255.255.255.0' }],
  utun0: [{ family: 'IPv4', internal: false, address: '10.20.5.7', netmask: '255.255.0.0' }]
};
assert.equal(isLocalSubnet('192.168.1.75', ifaces), true);
assert.equal(isLocalSubnet('10.20.200.1', ifaces), true, 'netmask, not /24, decides');
assert.equal(isLocalSubnet('10.21.0.1', ifaces), false);
assert.equal(isLocalSubnet('192.168.2.75', ifaces), false);
assert.equal(isLocalSubnet('not-an-ip', ifaces), false);

const now = 1_000_000;
const s = (ip: string, code: string | null, ok = false, at = now, lastOkAt: number | null = null, failingSince: number | null = ok ? null : at - LAN_CONFIRM_MS) =>
  ({ ip, ok, code, at, lastOkAt, failingSince });

// Two hosts refused instantly → certain.
assert.deepEqual(classifyLan([s('192.168.1.75', 'EHOSTUNREACH'), s('192.168.1.154', 'EHOSTUNREACH')], now), { blocked: true, confidence: 'certain', code: 'EHOSTUNREACH' });
// One host is just one host.
assert.equal(classifyLan([s('192.168.1.75', 'EHOSTUNREACH')], now).blocked, false);
// Same host twice does not count twice.
assert.equal(classifyLan([s('192.168.1.75', 'EHOSTUNREACH'), s('192.168.1.75', 'ENETUNREACH')], now).blocked, false);
// Any LAN success inside the window clears it.
assert.equal(classifyLan([s('192.168.1.75', 'EHOSTUNREACH'), s('192.168.1.154', 'EHOSTUNREACH'), s('192.168.1.182', null, true)], now).blocked, false);
// Refusals that aged out no longer count.
assert.equal(classifyLan([s('192.168.1.75', 'EHOSTUNREACH', false, now - LAN_WINDOW_MS - 1), s('192.168.1.154', 'EHOSTUNREACH', false, now - LAN_WINDOW_MS - 1)], now).blocked, false);
// Timeouts: likely only when both hosts answered recently (Windows Firewall drops silently).
assert.deepEqual(classifyLan([s('192.168.1.75', 'ETIMEDOUT', false, now, now - 30_000), s('192.168.1.154', 'ETIMEDOUT', false, now, now - 30_000)], now), { blocked: true, confidence: 'likely', code: 'ETIMEDOUT' });
assert.equal(classifyLan([s('192.168.1.75', 'ETIMEDOUT', false, now, null), s('192.168.1.154', 'ETIMEDOUT', false, now, now - 30_000)], now).blocked, false, 'a device that never answered is just off');
assert.equal(classifyLan([s('192.168.1.75', 'ETIMEDOUT', false, now, now - LAN_RECENT_OK_MS - 1), s('192.168.1.154', 'ETIMEDOUT', false, now, now - LAN_RECENT_OK_MS - 1)], now).blocked, false, 'stale successes do not make a timeout suspicious');
// ECONNREFUSED is a live host saying no, never a block.
assert.equal(classifyLan([s('192.168.1.75', 'ECONNREFUSED'), s('192.168.1.154', 'ECONNREFUSED')], now).blocked, false);
// A run of failures must last LAN_CONFIRM_MS before a host counts: a Wi-Fi roam / wake refuses instantly, then recovers.
assert.equal(classifyLan([s('192.168.1.75', 'EHOSTUNREACH', false, now, null, now), s('192.168.1.154', 'EHOSTUNREACH', false, now, null, now)], now).blocked, false, 'first failures never flip it');
assert.equal(classifyLan([s('192.168.1.75', 'EHOSTUNREACH', false, now, null, now - LAN_CONFIRM_MS + 1), s('192.168.1.154', 'EHOSTUNREACH')], now).blocked, false, 'both hosts must be confirmed');
assert.equal(classifyLan([s('192.168.1.75', 'EHOSTUNREACH', false, now, null, now - LAN_CONFIRM_MS), s('192.168.1.154', 'EHOSTUNREACH')], now).blocked, true, 'kept failing → counts');

assert.equal(lanErrorCode('EHOSTUNREACH'), 'EHOSTUNREACH');
assert.equal(lanErrorCode(undefined, 'Request timed out'), 'ETIMEDOUT');
assert.equal(lanErrorCode(undefined, 'connect ECONNREFUSED'), null);
console.log('verify-lan-health: ok');
