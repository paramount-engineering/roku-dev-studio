/**
 * Check for renderer/modules/utils/modal-backdrop-click.ts — the ONE Escape layer stack every
 * modal / menu / dropdown pushes onto. Locks the rules the UI relies on: only the most recently
 * opened layer closes on Escape, the event is stopped there (so the keyboard remote never turns a
 * menu-closing Escape into a Home press and a modal underneath never closes too), layers can be
 * disposed out of order, and with nothing open the key passes through untouched.
 * `npm run verify:escape-layers`.
 */
import assert from 'node:assert/strict';

type FakeEvent = { key: string; prevented: boolean; stopped: boolean; preventDefault(): void; stopImmediatePropagation(): void };
type Listener = (e: FakeEvent) => void;
const listeners: Listener[] = [];
// The module installs its document listener at evaluation time; give it a document first.
(globalThis as { document?: unknown }).document = {
  addEventListener: (type: string, fn: Listener): void => {
    if (type === 'keydown') listeners.push(fn);
  }
};

function press(key = 'Escape'): FakeEvent {
  const e: FakeEvent = {
    key,
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true; },
    stopImmediatePropagation() { this.stopped = true; }
  };
  for (const l of listeners) l(e);
  return e;
}

async function main(): Promise<void> {
  const { attachEscToClose, hasOpenEscapeLayer } = await import('../renderer/modules/utils/modal-backdrop-click');
  assert.equal(listeners.length, 1, 'exactly one document keydown listener is installed at module load');

  // Nothing open: Escape passes through untouched and nothing claims it.
  assert.equal(hasOpenEscapeLayer(), false);
  let e = press();
  assert.equal(e.prevented, false);
  assert.equal(e.stopped, false);

  // Two stacked layers: only the top one closes, the event is stopped, the bottom one survives.
  const closed: string[] = [];
  const offA = attachEscToClose(() => closed.push('A'));
  const offB = attachEscToClose(() => closed.push('B'));
  assert.equal(hasOpenEscapeLayer(), true);
  e = press();
  assert.deepEqual(closed, ['B']);
  assert.equal(e.prevented && e.stopped, true);
  // A layer that did not dispose itself in its close stays the top until it does.
  offB();
  e = press();
  assert.deepEqual(closed, ['B', 'A']);
  offA();
  assert.equal(hasOpenEscapeLayer(), false);

  // Non-Escape keys are ignored even with a layer open.
  const offX = attachEscToClose(() => closed.push('X'));
  e = press('Enter');
  assert.equal(e.stopped, false);
  assert.deepEqual(closed, ['B', 'A']);
  offX();

  // Out-of-order dispose (a menu under a modal closes on outside click): the remaining top wins.
  closed.length = 0;
  const off1 = attachEscToClose(() => closed.push('1'));
  const off2 = attachEscToClose(() => closed.push('2'));
  const off3 = attachEscToClose(() => closed.push('3'));
  off2();
  press();
  off3(); // the closed layer leaves the stack; the next Escape reaches the one below
  press();
  assert.deepEqual(closed, ['3', '1']);
  off1();
  off2(); // double dispose is harmless
  assert.equal(hasOpenEscapeLayer(), false);

  // Same close function pushed twice gets two independent entries.
  closed.length = 0;
  const same = (): void => { closed.push('S'); };
  const offS1 = attachEscToClose(same);
  const offS2 = attachEscToClose(same);
  offS1();
  assert.equal(hasOpenEscapeLayer(), true);
  press();
  assert.deepEqual(closed, ['S']);
  offS2();
  assert.equal(hasOpenEscapeLayer(), false);

  // A close that disposes itself synchronously (hotspot-setup style) is fine mid-dispatch.
  closed.length = 0;
  let offSelf: () => void = () => {};
  offSelf = attachEscToClose(() => { closed.push('self'); offSelf(); });
  press();
  assert.deepEqual(closed, ['self']);
  assert.equal(hasOpenEscapeLayer(), false);

  console.log('verify-escape-layers: OK');
}

void main();
