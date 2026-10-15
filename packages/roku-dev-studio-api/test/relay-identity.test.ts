/**
 * Unit tests for the Sideload Relay self-identity filter (`lib/relay-identity.ts`).
 * Run: `npm test -w roku-dev-studio-api`
 */

import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';

const { isRelaySelfDevice, RELAY_FAKE_SERIAL, RELAY_FAKE_MODEL_NAME } = require('../lib/relay-identity');

describe('isRelaySelfDevice', () => {
  it('matches the relay by serial even when the model name is missing', () => {
    assert.equal(isRelaySelfDevice({ serialNumber: RELAY_FAKE_SERIAL }), true);
  });

  it('matches the relay by model name even when the serial is missing', () => {
    assert.equal(isRelaySelfDevice({ modelName: RELAY_FAKE_MODEL_NAME }), true);
  });

  it('keeps a real Roku', () => {
    assert.equal(
      isRelaySelfDevice({ serialNumber: 'X01700XW0MM1', modelName: 'Streaming Stick 4K' }),
      false
    );
  });

  it('tolerates empty input', () => {
    assert.equal(isRelaySelfDevice(null), false);
    assert.equal(isRelaySelfDevice(undefined), false);
    assert.equal(isRelaySelfDevice({}), false);
  });
});
