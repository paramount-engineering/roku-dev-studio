/**
 * Unit tests for the shared TS auto-attach waiter (`lib/ts-debugger/auto-attach.ts`), run by both Electron
 * main and the RDS Relay server after an `inspect` install/launch. A fake controller pins the three rules:
 * attach once the probe says the inspector is up (single-flight per ip), leave a live session alone, and
 * give up when the probe itself rejects.
 *
 * Run: `npm test -w roku-dev-studio-api`
 */

import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';

const { attachTsDebuggerWhenUp } = require('../lib/ts-debugger/auto-attach');

function fakeController(state = 'disconnected') {
  const attaches: Array<{ ip: string; serial?: string }> = [];
  return {
    attaches,
    status: (ip: string) => ({ ip, state }),
    attach: async (ip: string, serial?: string) => {
      attaches.push({ ip, serial });
      state = 'attached';
      return { ip, state, error: undefined };
    }
  };
}

describe('attachTsDebuggerWhenUp', () => {
  it('attaches once the probe reports the inspector up, once per ip while waiting', async () => {
    const c = fakeController();
    let probes = 0;
    const logs: string[] = [];
    const opts = { serial: 'S1', probe: async () => ({ running: ++probes >= 2 }), log: (m: string) => logs.push(m) };
    const a = attachTsDebuggerWhenUp(c, '10.0.0.1', opts);
    const b = attachTsDebuggerWhenUp(c, '10.0.0.1', opts);
    assert.equal(a, b, 'second caller joins the in-flight waiter');
    await a;
    assert.deepEqual(c.attaches, [{ ip: '10.0.0.1', serial: 'S1' }]);
    assert.equal(probes, 2);
    assert.match(logs.join('\n'), /auto-attach 10\.0\.0\.1 → attached/);
  });

  it('leaves an already live session alone', async () => {
    const c = fakeController('attached');
    let probes = 0;
    await attachTsDebuggerWhenUp(c, '10.0.0.2', { probe: async () => ({ running: ++probes > 0 }), log: () => undefined });
    assert.equal(probes, 0);
    assert.equal(c.attaches.length, 0);
  });

  it('gives up when the probe rejects (transport unresolvable) and on timeout', async () => {
    const c = fakeController();
    const logs: string[] = [];
    await attachTsDebuggerWhenUp(c, '10.0.0.3', { probe: async () => { throw new Error('no instance'); }, log: (m: string) => logs.push(m) });
    assert.equal(c.attaches.length, 0);
    assert.match(logs[0], /no instance/);

    await attachTsDebuggerWhenUp(c, '10.0.0.4', { probe: async () => ({ running: false }), log: (m: string) => logs.push(m), timeoutMs: 10 });
    assert.equal(c.attaches.length, 0);
    assert.match(logs[1], /did not answer within 10 ms/);
  });
});
