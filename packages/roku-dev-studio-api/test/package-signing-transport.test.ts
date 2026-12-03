/**
 * lib/package-signing.ts through an injected DevWebTransport (lib/dev-web-transport.ts) — the seam the desktop
 * uses to sign on RDS Relay and Roku Cloud Emulator devices. Pins: every round-trip goes through the transport
 * (nothing dials the LAN), the developer-web paths it emits are exactly the ones the relay proxy allows and the
 * RCE gateway prefixes, and the three operations read the device the same way they do locally.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { getPackagerState, createSignedPackage, rekeyDevice } = require('../lib/package-signing');

const ID = '2a3b4c5d6e7f4a1b9c0d1e2f3a4b5c6d7e8f9a0b';
/** Mirror of roku-remote-server.ts DEV_WEB_PROXY_PATHS — the relay refuses anything else with 400. */
const RELAY_ALLOWED = /^\/(plugin_package|plugin_inspect|pkgs\/[\w.-]+\.pkg)$/;
const PAGE = `<script>var params = JSON.parse('${JSON.stringify({ metadata: { dev_id: ID }, packages: [{ archiveFileName: 'app.zip', pkgPath: '', size: '2097152' }] })}');</script>`;

function fakeDevice(o: { keyed?: boolean; app?: boolean; ecpDown?: boolean } = {}) {
  const calls: Array<{ kind: 'ecp' | 'web'; path: string; method?: string }> = [];
  let webBody = '';
  const transport = {
    ecp: async (p: string) => {
      calls.push({ kind: 'ecp', path: p });
      if (o.ecpDown) return { success: false, error: 'Device unreachable' };
      if (p === '/query/device-info') return { success: true, data: `<device-info><keyed-developer-id>${o.keyed === false ? '' : ID}</keyed-developer-id></device-info>` };
      if (p === '/query/apps') return { success: true, data: o.app === false ? '<apps></apps>' : '<apps><app id="dev" version="1.2.3">My &amp; App</app></apps>' };
      return { success: false, error: `unexpected ${p}` };
    },
    request: async (r: { path: string; method: string; body?: Buffer }) => {
      calls.push({ kind: 'web', path: r.path, method: r.method });
      webBody = r.body ? r.body.toString('latin1') : '';
      if (r.path === '/plugin_package' && r.method === 'GET') return { statusCode: 200, body: Buffer.from(PAGE) };
      if (r.path === '/plugin_package' && r.method === 'POST') return { statusCode: 200, body: Buffer.from('<a href="pkgs/P1234.pkg">P1234.pkg</a>') };
      if (r.path === '/pkgs/P1234.pkg') return { statusCode: 200, body: Buffer.from('PKG-BYTES') };
      if (r.path === '/plugin_inspect' && r.method === 'POST') return { statusCode: 200, body: Buffer.from('<font color="red">Success.</font>') };
      return { statusCode: 404, body: Buffer.alloc(0) };
    }
  };
  return { transport, calls, lastBody: () => webBody };
}

test('getPackagerState reads key, dev slot and the Packager page through the transport only', async () => {
  const d = fakeDevice();
  const st = await getPackagerState('203.0.113.9', 'pw', d.transport);
  assert.deepEqual(st, { success: true, devId: ID, devApp: { name: 'My & App', version: '1.2.3' }, installedApp: 'app.zip · 2.0 MB', packagedApp: null, needsPassword: false });
  assert.deepEqual(d.calls.map((c) => c.kind + ' ' + c.path), ['ecp /query/device-info', 'ecp /query/apps', 'web /plugin_package']);
  // Unkeyed + empty slot still report, and an unreachable device is a failure, not a throw.
  assert.deepEqual((await getPackagerState('x', '', fakeDevice({ keyed: false, app: false }).transport)), { success: true, devId: null, devApp: null, installedApp: null, packagedApp: null, needsPassword: true });
  assert.deepEqual(await getPackagerState('x', 'pw', fakeDevice({ ecpDown: true }).transport), { success: false, error: 'Device unreachable' });
});

test('createSignedPackage posts the form, downloads the .pkg and writes it — paths the relay allows', async () => {
  const d = fakeDevice();
  const outFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-')), 'My App_1.2.3.pkg');
  const r = await createSignedPackage('203.0.113.9', 'pw', { signingPassword: 'sign', appName: 'My App', appVersion: '1.2.3', outFile, transport: d.transport });
  assert.deepEqual(r, { success: true, outFile, size: 9, pkgPath: 'pkgs/P1234.pkg' });
  assert.equal(fs.readFileSync(outFile, 'utf8'), 'PKG-BYTES');
  const web = d.calls.filter((c) => c.kind === 'web');
  assert.deepEqual(web.map((c) => `${c.method} ${c.path}`), ['POST /plugin_package', 'GET /pkgs/P1234.pkg']);
  for (const c of web) assert.match(c.path, RELAY_ALLOWED);
});

test('rekeyDevice uploads the .pkg to /plugin_inspect and re-reads the key over ECP', async () => {
  const d = fakeDevice();
  const pkgPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-')), 'signed.pkg');
  fs.writeFileSync(pkgPath, 'SIGNED');
  const r = await rekeyDevice('203.0.113.9', 'pw', { signingPassword: 'sign', pkgPath, transport: d.transport });
  assert.deepEqual(r, { success: true, devId: ID });
  assert.match(d.lastBody(), /name="mysubmit"\r\n\r\nRekey/);
  assert.match(d.lastBody(), /filename="signed.pkg"[\s\S]*SIGNED/);
  assert.deepEqual(d.calls.map((c) => c.kind + ' ' + c.path), ['web /plugin_inspect', 'ecp /query/device-info']);
  assert.match('/plugin_inspect', RELAY_ALLOWED);
});
