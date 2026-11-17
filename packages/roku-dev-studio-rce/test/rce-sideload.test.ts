/**
 * Unit tests for rceSideload/rceDeleteSideload against a stubbed `global.fetch` — no live instance
 * or real HTTPS server needed. Covers the two-round Digest handshake (bodyless challenge probe,
 * then the real authenticated request) and the `X-Authorization` + `Authorization: Digest` header
 * combination confirmed live 2026-09-12 (see rce-sideload.ts's header comment).
 *
 * Run: `npm test -w roku-dev-studio-rce`
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import * as assert from 'node:assert/strict';

import { rceSideload, rceDeleteSideload } from '../rce-sideload';

type FetchCall = { url: string; init: RequestInit };

const originalFetch = global.fetch;
/** Installer (`/sideload/...`) calls only — the Digest handshake under test. */
let calls: FetchCall[];
/** ECP calls the shared sideload chain makes through the port proxy (`/api/v0/...`). */
let ecpCalls: string[];
let responses: Array<{ status: number; body: string; headers?: Record<string, string> }>;

const fakeResponse = (status: number, body: string, headers?: Record<string, string>) =>
  ({
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name: string) => headers?.[name.toLowerCase()] ?? null },
    text: async () => body,
    arrayBuffer: async () => new ArrayBuffer(0)
  }) as unknown as Response;

/** The chain closes the dev channel (exit-app → app-state) before uploading; answer those like a live OS 13+ device. */
function fakeEcp(url: string): Response {
  if (url.includes('/exit-app/dev')) return fakeResponse(200, '<exit-app><status>OK</status></exit-app>');
  if (url.includes('/query/app-state/dev')) return fakeResponse(200, '<app-state><state>inactive</state><status>OK</status></app-state>');
  if (url.includes('/launch/dev')) return fakeResponse(200, '');
  return fakeResponse(200, '');
}

function installFakeFetch() {
  calls = [];
  ecpCalls = [];
  responses = [];
  global.fetch = (async (url: string, init: RequestInit = {}) => {
    if (url.includes('/api/v0/')) {
      ecpCalls.push(url);
      return fakeEcp(url);
    }
    calls.push({ url, init });
    const next = responses.shift();
    if (!next) throw new Error('No more fake responses queued');
    return fakeResponse(next.status, next.body, next.headers);
  }) as typeof fetch;
}

beforeEach(installFakeFetch);
afterEach(() => {
  global.fetch = originalFetch;
});

const OPTS = { instanceApiUrl: 'https://device.rce.roku.com/instance/abc', rceToken: 'account-token', devPassword: 'dev-pass' };
const CHALLENGE = 'Digest qop="auth", realm="rokudev", nonce="12345"';

describe('rceSideload', () => {
  it('probes without a body, then retries with both X-Authorization and a Digest response', async () => {
    responses.push({ status: 401, body: '', headers: { 'www-authenticate': CHALLENGE } });
    responses.push({ status: 200, body: 'Install Success' });

    const result = await rceSideload(OPTS, Buffer.from('zipbytes'), 'channel.zip');

    assert.equal(result.success, true);
    assert.equal(calls.length, 2);
    // Shared chain: close the running channel over the ECP port proxy first, then Replace (never Install-first, never Delete).
    assert.ok(ecpCalls[0].endsWith('/api/v0/ports/8060/http/exit-app/dev/true'), ecpCalls[0]);
    assert.match(calls[1].init.body!.toString(), /name="mysubmit"\r\n\r\nReplace/);

    const [probe, authed] = calls;
    assert.equal(probe.url, 'https://device.rce.roku.com/instance/abc/sideload/plugin_install');
    assert.equal((probe.init.headers as Record<string, string>)['X-Authorization'], 'Bearer account-token');
    assert.equal(probe.init.body, undefined);

    const authedHeaders = authed.init.headers as Record<string, string>;
    assert.equal(authedHeaders['X-Authorization'], 'Bearer account-token');
    assert.match(authedHeaders['Authorization'], /^Digest username="rokudev", realm="rokudev", nonce="12345"/);
    assert.ok(authed.init.body, 'authenticated request must carry the multipart body');
  });

  it('parses an Install Failure body into a non-success result with the device-reported reason', async () => {
    responses.push({ status: 401, body: '', headers: { 'www-authenticate': CHALLENGE } });
    responses.push({ status: 200, body: 'Install Failure: Compile error on line 4' });

    const result = await rceSideload(OPTS, Buffer.from('zip'), 'c.zip');
    assert.equal(result.success, false);
    assert.equal(result.error, 'Compile error on line 4');
  });

  it('treats a 401 on the authenticated round as a wrong-password auth failure', async () => {
    responses.push({ status: 401, body: '', headers: { 'www-authenticate': CHALLENGE } });
    responses.push({ status: 401, body: '' });

    const result = await rceSideload(OPTS, Buffer.from('zip'), 'c.zip');
    assert.equal(result.success, false);
    assert.equal(result.authFailed, true);
  });

  it('fails cleanly when the device never offers a Digest challenge', async () => {
    responses.push({ status: 401, body: 'no challenge here' });

    const result = await rceSideload(OPTS, Buffer.from('zip'), 'c.zip');
    assert.equal(result.success, false);
  });
});

describe('rceSideload — identical build', () => {
  it('relaunches over ECP launch/dev instead of deleting and reinstalling', async () => {
    responses.push({ status: 401, body: '', headers: { 'www-authenticate': CHALLENGE } });
    responses.push({ status: 200, body: 'Identical to previous version -- not replacing.' });

    const result = await rceSideload(OPTS, Buffer.from('zip'), 'c.zip', true);
    assert.equal(result.success, true);
    assert.equal(calls.length, 2, 'exactly one installer round trip (challenge + Replace)');
    assert.ok(ecpCalls.some((u) => u.endsWith('/api/v0/ports/8060/http/launch/dev')), ecpCalls.join('\n'));
    assert.doesNotMatch(calls[1].init.body!.toString(), /Delete/);
  });

  it('inspect: posts inspect=1 and relaunches with /launch/dev?inspect=true (TypeScript debugger)', async () => {
    responses.push({ status: 401, body: '', headers: { 'www-authenticate': CHALLENGE } });
    responses.push({ status: 200, body: 'Identical to previous version -- not replacing.' });

    const result = await rceSideload(OPTS, Buffer.from('zip'), 'c.zip', true, { inspect: true });
    assert.equal(result.success, true);
    assert.match(calls[1].init.body!.toString(), /name="inspect"[\s\S]{0,8}1/);
    assert.ok(ecpCalls.some((u) => u.endsWith('/api/v0/ports/8060/http/launch/dev?inspect=true')), ecpCalls.join('\n'));
  });
});

describe('rceDeleteSideload', () => {
  it('sends mysubmit=Delete with a placeholder archive field, not a file', async () => {
    responses.push({ status: 401, body: '', headers: { 'www-authenticate': CHALLENGE } });
    responses.push({ status: 200, body: 'Delete Success' });

    const result = await rceDeleteSideload(OPTS);
    assert.equal(result.success, true);

    const bodyText = calls[1].init.body!.toString();
    assert.match(bodyText, /name="mysubmit"/);
    assert.match(bodyText, /Delete/);
    assert.match(bodyText, /name="archive"/);
    assert.doesNotMatch(bodyText, /filename=/);
  });

  it('words a generic 200 Roku page as a delete, not an install', async () => {
    responses.push({ status: 401, body: '', headers: { 'www-authenticate': CHALLENGE } });
    responses.push({ status: 200, body: '<html><title>Roku Development Kit</title><body>Plugin Install</body></html>' });

    const result = await rceDeleteSideload(OPTS);
    assert.equal(result.success, true);
    assert.match(result.message ?? '', /deleted/i);
    assert.doesNotMatch(result.message ?? '', /installed/i);
  });
});
