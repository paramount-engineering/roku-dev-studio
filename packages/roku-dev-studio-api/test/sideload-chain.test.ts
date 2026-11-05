/**
 * Unit tests for the transport-free sideload chain (`lib/sideload-chain.ts`). A scripted fake
 * transport records every installer POST and ECP call so each rule is pinned by the ORDER of
 * calls, not just the final result — the registry-wiping Delete crept in unnoticed precisely
 * because nothing asserted "no Delete" before.
 *
 * Run: `npm test -w roku-dev-studio-api`
 */

import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';

const { runSideloadChain } = require('../lib/sideload-chain');

type Reply = { statusCode: number; text: string };
type Field = { name: string; value: string };

const OK_INSTALL = { statusCode: 200, text: '<html>Install Success</html>' };
const IDENTICAL = { statusCode: 200, text: '<html>Identical to previous version -- not replacing.</html>' };
const EXIT_OK = { statusCode: 200, text: '<exit-app><status>OK</status></exit-app>' };
const STATE = (s: string) => ({ statusCode: 200, text: `<app-state><app-id>dev</app-id><state>${s}</state><status>OK</status></app-state>` });
const FILES = [{ name: 'archive', filename: 'c.zip', data: Buffer.from('zip') }];

/**
 * `installs` are consumed in order by `postInstall` (keyed by nothing — the test asserts the
 * mysubmit sequence afterwards). `ecp` maps a path to a reply or a queue of replies.
 */
function fakeTransport(installs: Reply[], ecp: Record<string, Reply | Reply[]> = {}) {
  const calls: string[] = [];
  const installQueue = [...installs];
  const take = (path: string): Reply => {
    const v = ecp[path];
    if (Array.isArray(v)) return v.length > 1 ? v.shift()! : v[0];
    if (v) return v;
    return { statusCode: 404, text: '' };
  };
  const t = {
    postInstall: async (fields: Field[], files: unknown[]) => {
      const submit = fields.find((f) => f.name === 'mysubmit')?.value;
      const extras = fields.filter((f) => f.name !== 'mysubmit' && f.name !== 'archive').map((f) => `${f.name}=${f.value}`);
      calls.push(`install:${submit}${extras.length ? `(${extras.join(',')})` : ''}${files.length ? '' : ':nofile'}`);
      const next = installQueue.shift();
      if (!next) throw new Error(`unexpected installer POST: ${submit}`);
      return next;
    },
    ecpPost: async (path: string) => {
      calls.push(`post:${path}`);
      return take(path);
    },
    ecpQuery: async (path: string) => {
      calls.push(`query:${path}`);
      return take(path);
    },
    pressHome: async () => {
      calls.push('home');
    }
  };
  return { t, calls };
}

const noSleep = async () => undefined;
const run = (t: unknown, extra: Record<string, unknown> = {}) => runSideloadChain(t, { files: FILES, sleep: noSleep, ...extra });

describe('runSideloadChain — closing the channel first', () => {
  it('exits the dev channel over ECP, waits for inactive, then Replaces (no Delete)', async () => {
    const { t, calls } = fakeTransport([OK_INSTALL], { '/exit-app/dev/true': EXIT_OK, '/query/app-state/dev': [STATE('active'), STATE('inactive')] });
    const r = await run(t, { extraFields: [{ name: 'remotedebug', value: '1' }] });
    assert.equal(r.success, true);
    assert.deepEqual(calls, ['post:/exit-app/dev/true', 'query:/query/app-state/dev', 'query:/query/app-state/dev', 'install:Replace(remotedebug=1)']);
  });

  it('falls back to a Home press when exit-app is unavailable, and skips the wait when app-state is too', async () => {
    const { t, calls } = fakeTransport([OK_INSTALL], { '/exit-app/dev/true': { statusCode: 403, text: '' }, '/query/app-state/dev': { statusCode: 403, text: '' } });
    const r = await run(t);
    assert.equal(r.success, true);
    assert.deepEqual(calls, ['post:/exit-app/dev/true', 'home', 'query:/query/app-state/dev', 'install:Replace']);
  });

  it('treats an ECP envelope error as unavailable (Home fallback)', async () => {
    const { t, calls } = fakeTransport([OK_INSTALL], { '/exit-app/dev/true': { statusCode: 200, text: '<exit-app><status>FAILED</status><error>Not allowed</error></exit-app>' } });
    await run(t);
    assert.ok(calls.includes('home'));
  });

  it('skips the settle wait when the channel was not running (404)', async () => {
    const { t, calls } = fakeTransport([OK_INSTALL], { '/exit-app/dev/true': { statusCode: 404, text: '' } });
    await run(t);
    assert.deepEqual(calls, ['post:/exit-app/dev/true', 'install:Replace']);
  });

  it('never lets a close failure block the upload', async () => {
    const { calls } = fakeTransport([]);
    const t = {
      postInstall: async () => OK_INSTALL,
      ecpPost: async () => {
        throw new Error('ECP exploded');
      },
      ecpQuery: async () => STATE('inactive'),
      pressHome: async () => undefined
    };
    const r = await run(t);
    assert.equal(r.success, true);
    assert.deepEqual(calls, []);
  });
});

describe('runSideloadChain — identical build', () => {
  it('relaunches with launch/dev instead of deleting', async () => {
    const { t, calls } = fakeTransport([IDENTICAL], { '/exit-app/dev/true': EXIT_OK, '/query/app-state/dev': STATE('inactive'), '/launch/dev': { statusCode: 200, text: '' } });
    const r = await run(t);
    assert.equal(r.success, true);
    assert.match(r.message, /relaunched/);
    assert.deepEqual(calls.filter((c) => c.startsWith('install:')), ['install:Replace']);
    assert.ok(calls.includes('post:/launch/dev'));
    assert.ok(!calls.some((c) => c.includes('Delete')), 'must not Delete');
  });

  it('surfaces a launch failure as an error, still without deleting', async () => {
    const { t, calls } = fakeTransport([IDENTICAL], { '/exit-app/dev/true': EXIT_OK, '/query/app-state/dev': STATE('inactive'), '/launch/dev': { statusCode: 503, text: '' } });
    const r = await run(t);
    assert.equal(r.success, false);
    assert.match(r.error, /could not relaunch/);
    assert.ok(!calls.some((c) => c.includes('Delete')));
  });

  it('also relaunches when the Install retry reports identical', async () => {
    const { t, calls } = fakeTransport([{ statusCode: 200, text: 'something unrecognized' }, IDENTICAL], { '/launch/dev': { statusCode: 200, text: '' } });
    const r = await run(t);
    assert.equal(r.success, true);
    assert.deepEqual(calls.filter((c) => c.startsWith('install:')), ['install:Replace', 'install:Install']);
    assert.ok(calls.includes('post:/launch/dev'));
  });
});

describe('runSideloadChain — failures never delete', () => {
  it('surfaces a compile/install failure as-is', async () => {
    const { t, calls } = fakeTransport([{ statusCode: 200, text: 'Install Failure: Compile error on line 4' }]);
    const r = await run(t);
    assert.equal(r.success, false);
    assert.equal(r.error, 'Compile error on line 4');
    assert.deepEqual(calls.filter((c) => c.startsWith('install:')), ['install:Replace']);
  });

  it('a rejected package is a failure even though the installer page also says "Application Received"', async () => {
    // The dev installer prints the upload line first, then the verdict — one body, both phrases.
    const body = '<html><font color="red">Application Received: 461259 bytes stored.</font><br>' +
      '<font color="red">Install Failure: No manifest. Invalid package.</font></html>';
    const { t, calls } = fakeTransport([{ statusCode: 200, text: body }]);
    const r = await run(t);
    assert.equal(r.success, false);
    assert.equal(r.error, 'No manifest. Invalid package.');
    assert.deepEqual(calls.filter((c) => c.startsWith('install:')), ['install:Replace']);
  });

  it('reads the installer page\'s structured messages when present (real 16.0.4 reply, HTTP 400)', async () => {
    const body = '<html><font color="red">Application Received: 461259 bytes stored.</font><br>' +
      '<font color="red">Install Failure: No manifest. Invalid package.</font>' +
      '<script>document.addEventListener("DOMContentLoaded", function (event) {' +
      ' var params = JSON.parse(\'{"messages":[{"text":"Application Received: 461259 bytes stored.","text_type":"text","type":"success"},' +
      '{"text":"Install Failure: No manifest. Invalid package.","text_type":"text","type":"error"}],' +
      '"metadata":{"dev_id":"d2777d411ed53ad5e1902a46bfd0fab3003dd81f","dev_key":true,"voice_sdk":false},"packages":[]}\');' +
      '});</script></html>';
    const { t, calls } = fakeTransport([{ statusCode: 400, text: body }]);
    const r = await run(t);
    assert.equal(r.success, false);
    assert.equal(r.error, 'No manifest. Invalid package.');
    assert.deepEqual(calls.filter((c) => c.startsWith('install:')), ['install:Replace']);
  });

  it('surfaces an unrecognized body after the Install retry instead of a fallback Delete', async () => {
    const { t, calls } = fakeTransport([{ statusCode: 200, text: 'weird' }, { statusCode: 200, text: 'still weird' }]);
    const r = await run(t);
    assert.equal(r.success, false);
    assert.match(r.error, /Unknown response/);
    assert.deepEqual(calls.filter((c) => c.startsWith('install:')), ['install:Replace', 'install:Install']);
  });

  it('treats an empty 2xx as success (device dropped the socket while launching)', async () => {
    const { t } = fakeTransport([{ statusCode: 200, text: '' }, { statusCode: 200, text: '' }]);
    const r = await run(t);
    assert.equal(r.success, true);
  });

  it('reports a 401 as an auth failure', async () => {
    const { t } = fakeTransport([{ statusCode: 401, text: '' }]);
    const r = await run(t);
    assert.equal(r.success, false);
    assert.equal(r.authFailed, true);
  });
});

describe('runSideloadChain — explicit clean install', () => {
  it('is the only path that deletes: Delete then Install, no ECP close', async () => {
    const { t, calls } = fakeTransport([{ statusCode: 200, text: 'Delete Success' }, OK_INSTALL]);
    const r = await run(t, { cleanInstall: true, extraFields: [{ name: 'remotedebug', value: '1' }] });
    assert.equal(r.success, true);
    assert.deepEqual(calls, ['install:Delete:nofile', 'install:Install(remotedebug=1)']);
  });
});
