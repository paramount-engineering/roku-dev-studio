/**
 * `ssdpTargets` (`lib/discovery.ts`): the multicast group first, then one directed broadcast per
 * IPv4 interface (deduped), skipping loopback, IPv6 and interfaces without a netmask. The broadcast
 * fallback is what still finds Rokus on hosts whose filter refuses multicast.
 *
 * Run: `npm test -w roku-dev-studio-api`
 */
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';

const { ssdpTargets } = require('../lib/discovery');

describe('ssdpTargets', () => {
  it('multicast first, then each IPv4 interface broadcast, deduped', () => {
    const t = ssdpTargets({
      lo0: [{ family: 'IPv4', internal: true, address: '127.0.0.1', netmask: '255.0.0.0' }],
      en0: [
        { family: 'IPv6', internal: false, address: 'fe80::1', netmask: 'ffff:ffff:ffff:ffff::' },
        { family: 'IPv4', internal: false, address: '192.168.1.181', netmask: '255.255.255.0' }
      ],
      en1: [{ family: 'IPv4', internal: false, address: '192.168.1.50', netmask: '255.255.255.0' }],
      utun0: [{ family: 'IPv4', internal: false, address: '10.20.5.7', netmask: '255.255.0.0' }],
      bad: [{ family: 'IPv4', internal: false, address: '172.16.0.9' }]
    });
    assert.deepEqual(t, ['239.255.255.250', '192.168.1.255', '10.20.255.255']);
  });
  it('is just the multicast group with no usable interface', () => {
    assert.deepEqual(ssdpTargets({}), ['239.255.255.250']);
  });
});
