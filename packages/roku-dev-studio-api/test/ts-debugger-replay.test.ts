/**
 * `lib/ts-debugger/ts-debug-session-controller.ts`: Hermes replays its console / exception history to every new
 * inspector client, so a re-attach must not append lines the session rings already hold. Run: `npm test -w roku-dev-studio-api`.
 */

import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';

const { armReplayFilter, isReplayed } = require('../lib/ts-debugger/ts-debug-session-controller');

describe('ts debugger console replay filter', () => {
  const mounted = { timestamp: 1796274408, text: 'ShowcaseShelf (TypeScript) mounted' };
  const crash = { timestamp: 1796275040773, text: "TypeError: Cannot read property 'host' of null" };

  it('a first attach has nothing to drop', () => {
    assert.equal(armReplayFilter({ console: [], errors: [] }), undefined);
    assert.equal(isReplayed(undefined, 'c|1|x'), false);
  });

  it('drops replayed history inside the window, keeps new lines', () => {
    const f = armReplayFilter({ console: [mounted], errors: [crash] }, 1000);
    assert.equal(isReplayed(f, `c|${mounted.timestamp}|${mounted.text}`, 1500), true);
    assert.equal(isReplayed(f, `e|${crash.timestamp}|${crash.text}`, 1500), true);
    assert.equal(isReplayed(f, `c|${mounted.timestamp + 1}|${mounted.text}`, 1500), false, 'same text, later timestamp = a new line');
    assert.equal(isReplayed(f, `c|${mounted.timestamp}|other`, 1500), false);
  });

  it('the same line after the window is a real repeat', () => {
    const f = armReplayFilter({ console: [mounted], errors: [] }, 1000);
    assert.equal(isReplayed(f, `c|${mounted.timestamp}|${mounted.text}`, 1000 + 3000), true, 'window edge is inclusive');
    assert.equal(isReplayed(f, `c|${mounted.timestamp}|${mounted.text}`, 1000 + 3001), false);
  });
});
