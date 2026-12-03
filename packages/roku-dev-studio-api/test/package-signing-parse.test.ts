import { test } from 'node:test';
import assert from 'node:assert/strict';

const {
  parsePackagerPage, parsePackageReply, parseRekeyReply, parseGenkeyOutput, parseDevApp
} = require('../lib/package-signing');

const ID = '2a3b4c5d6e7f4a1b9c0d1e2f3a4b5c6d7e8f9a0b';

test('parsePackagerPage: OS 9+ page with embedded JSON (Express 16.1.4 capture)', () => {
  const json = (pkgPath: string) => JSON.stringify({ messages: null, metadata: { dev_id: ID, dev_key: true, voice_sdk: false },
    packages: [{ appType: 'channel', archiveFileName: 'roku-deploy.zip', fileType: 'zip', id: '0', location: 'nvram', md5: '51b5', pkgPath, size: '1779201' }] });
  const jsLit = (t: string) => t.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const page = (j: string) => `<script>document.addEventListener("DOMContentLoaded", function (event) {\n      var params = JSON.parse('${jsLit(j)}');\n      devDiv.innerHTML = \`<label>Your Dev ID: &nbsp;</label> \${params.metadata.dev_id}</label>\`;</script>`;
  assert.deepEqual(parsePackagerPage(page(json(''))), { devId: ID, installedApp: 'roku-deploy.zip · 1.7 MB', packagedApp: null });
  assert.deepEqual(parsePackagerPage(page(json('pkgs/Pd51c8dea6d911aa446db1959e9e7be9a.pkg'))),
    { devId: ID, installedApp: 'roku-deploy.zip · 1.7 MB', packagedApp: 'Pd51c8dea6d911aa446db1959e9e7be9a.pkg · 1.7 MB' });
  // Unkeyed device: dev_id is empty → null, never the `${…}` template placeholder from the script.
  assert.equal(parsePackagerPage(page(json('').replace(ID, ''))).devId, null);
});

test('parsePackagerPage: legacy static markup, None → null', () => {
  const html = `<div>Your Dev ID: &nbsp;<font face="Courier">${ID}</font><br>
    Currently Installed Application:&nbsp;<font face="Courier">dev.zip (1778688 bytes)</font><br>
    Currently Packaged Application:&nbsp;<font face="Courier">None</font></div>`;
  assert.deepEqual(parsePackagerPage(html), { devId: ID, installedApp: 'dev.zip (1778688 bytes)', packagedApp: null });
  // Newer firmware emits the same markup inside an inline script string.
  const js = `node.innerHTML = "Your Dev ID: <font face=\\"Courier\\">${ID}</font> Currently Packaged Application: <b>Avia_1.1.pkg</b>";`;
  assert.equal(parsePackagerPage(js).devId, ID);
  assert.equal(parsePackagerPage(js).packagedApp, 'Avia_1.1.pkg');
  assert.deepEqual(parsePackagerPage('<html></html>'), { devId: null, installedApp: null, packagedApp: null });
});

test('parsePackageReply: link on success, Failed reason otherwise', () => {
  // OS 16 writes `pkgs//P….pkg` — collapsed so the relay proxy's single-segment allowlist accepts the download.
  assert.deepEqual(parsePackageReply('<a href="pkgs//Pba8a4a249604cc4f82d0c2389502f86e.pkg">x</a>'), { pkgPath: 'pkgs/Pba8a4a249604cc4f82d0c2389502f86e.pkg' });
  assert.deepEqual(parsePackageReply('<a href="pkgs/Avia_1.1.pkg">Avia_1.1.pkg</a>'), { pkgPath: 'pkgs/Avia_1.1.pkg' });
  assert.deepEqual(parsePackageReply('<font color="red">Failed: Invalid Password.</font>'), { error: 'Failed: Invalid Password.' });
  assert.deepEqual(parsePackageReply('<html/>'), { error: 'The device returned no package link.' });
});

test('parseRekeyReply', () => {
  assert.deepEqual(parseRekeyReply('<font color="red">Success.</font>'), { success: true, message: 'Success.' });
  assert.deepEqual(parseRekeyReply('<font color="red">Failed: Invalid password.</font>'), { success: false, message: 'Failed: Invalid password.' });
  assert.equal(parseRekeyReply('').success, false);
});

test('parseGenkeyOutput', () => {
  const out = `Generating developer key... (might take a few seconds)\nDevID: ${ID.toUpperCase()}\nPassword: 9AbCdEfGhIjK\n\n>`;
  assert.deepEqual(parseGenkeyOutput(out), { devId: ID, password: '9AbCdEfGhIjK' });
  assert.equal(parseGenkeyOutput('Generating developer key...'), null);
  // Real transcript order (Express, OS 16.1.4): RSA progress dots, then Password BEFORE DevID, then the prompt.
  const real = `..+.....+++*\r\n...+\r\nPassword: Ab+cD/eF0123456789gh==\r\nDevID: 0e7b7b25e3f48267268f66498d837a1c44291af8\r\n>`;
  assert.deepEqual(parseGenkeyOutput(real), { devId: '0e7b7b25e3f48267268f66498d837a1c44291af8', password: 'Ab+cD/eF0123456789gh==' });
  assert.equal(parseGenkeyOutput(real.split('DevID')[0]!), null, 'the Password line alone is not complete');
});

test('parseDevApp: dev slot name + version, none when not sideloaded', () => {
  const xml = `<apps><app id="837" type="appl" version="2.0">YouTube</app><app id="dev" subtype="rsga" type="appl" version="1.1.1">Avia &amp; Co</app></apps>`;
  assert.deepEqual(parseDevApp(xml), { name: 'Avia & Co', version: '1.1.1' });
  assert.equal(parseDevApp('<apps><app id="837" type="appl" version="2.0">YouTube</app></apps>'), null);
});
