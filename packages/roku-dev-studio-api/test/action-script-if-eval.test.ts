/**
 * Unit tests for `evaluateIfStepOnce` (`lib/action-script-if-eval.ts`): the single-`condition` form is
 * unchanged, `conditions[]` combine by `match` (all / any), evaluation short-circuits, and a condition
 * that cannot be evaluated fails the step naming its index. Variables-source conditions only, so no
 * device or RALE calls are involved. Run: `npm test -w roku-dev-studio-api`.
 */

import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';

const { evaluateIfStepOnce } = require('../lib/action-script-if-eval');

const api = {
  query: async () => {
    throw new Error('no device calls expected');
  }
};
const vars = { a: 1, b: 'x' };
const is = (variablePath: string, value: unknown) => ({ source: 'variables', variablePath, operator: 'is', value });
const broken = { source: 'variables' }; // no path / operator → cannot be evaluated

describe('evaluateIfStepOnce', () => {
  it('keeps the single-condition form', async () => {
    const ev = await evaluateIfStepOnce({ type: 'if', condition: is('a', 1) }, vars, api, null);
    assert.equal(ev.ok, true);
    assert.equal(ev.branchThen, true);
  });

  it('all (default): every condition must hold', async () => {
    const no = await evaluateIfStepOnce({ type: 'if', conditions: [is('a', 1), is('b', 'y')] }, vars, api, null);
    assert.equal(no.ok, true);
    assert.equal(no.branchThen, false);
    const yes = await evaluateIfStepOnce({ type: 'if', conditions: [is('a', 1), is('b', 'x')] }, vars, api, null);
    assert.equal(yes.ok, true);
    assert.equal(yes.branchThen, true);
  });

  it('any: one true condition suffices', async () => {
    const ev = await evaluateIfStepOnce(
      { type: 'if', match: 'any', conditions: [is('a', 2), is('b', 'x')] },
      vars,
      api,
      null
    );
    assert.equal(ev.ok, true);
    assert.equal(ev.branchThen, true);
  });

  it('short-circuits once the outcome is decided', async () => {
    const any = await evaluateIfStepOnce({ type: 'if', match: 'any', conditions: [is('a', 1), broken] }, vars, api, null);
    assert.equal(any.ok, true, 'second condition never evaluated after a true under any');
    assert.equal(any.branchThen, true);
    const all = await evaluateIfStepOnce({ type: 'if', match: 'all', conditions: [is('a', 2), broken] }, vars, api, null);
    assert.equal(all.ok, true, 'second condition never evaluated after a false under all');
    assert.equal(all.branchThen, false);
  });

  it('an unevaluable condition fails the step and names its index', async () => {
    const ev = await evaluateIfStepOnce({ type: 'if', conditions: [is('a', 1), broken] }, vars, api, null);
    assert.equal(ev.ok, false);
    assert.match(ev.error, /conditions\[1\]/);
  });

  it('rejects an empty conditions array', async () => {
    const ev = await evaluateIfStepOnce({ type: 'if', conditions: [] }, vars, api, null);
    assert.equal(ev.ok, false);
  });

  it('names the match mode and the evaluated conditions in the runtime summary', async () => {
    const ev = await evaluateIfStepOnce(
      { type: 'if', match: 'any', conditions: [is('a', 2), is('b', 'x')] },
      vars,
      api,
      null
    );
    assert.equal(ev.ok, true);
    assert.match(ev.runtimeSummary, /^If \(any\) · \[1\] .* · \[2\] .* · took then$/);
  });
});
