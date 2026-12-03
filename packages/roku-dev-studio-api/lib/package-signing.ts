/**
 * Signing through Roku's developer web pages: Application Packager (`/plugin_package`) and the
 * Package Inspector's Rekey form (`/plugin_inspect`). Both are digest-authenticated HTML forms whose
 * replies we regex the way roku-deploy does. Newer firmware renders the same markup from an inline
 * script, so every parser runs on the raw body, never on a tag-stripped copy.
 *
 * Every device round-trip goes through a `DevWebTransport` (lib/dev-web-transport.ts) — the LAN
 * device by default; the desktop app passes an RDS Relay proxy or the Roku Cloud Emulator gateway.
 * The pure parsers are exported for test/package-signing-parse.test.ts.
 */

const fs = require('fs');
const path = require('path');
const { errorMessage } = require('roku-dev-studio-platform');
const { buildMultipartBody, httpDigestRequest, mapDeviceHttpError, responseLooksLikeAuthFailure } = require('./http-digest');
const { query: ecpQuery } = require('../ecp');

type Fail = { success: false; error: string; authFailed?: boolean };
type DevWebTransport = import('./dev-web-transport').DevWebTransport;

/** The LAN device itself: Digest to `http://<ip>:80` and plain ECP. Relay / RCE callers pass their own. */
function localDevWeb(ip: string, password: string): DevWebTransport {
  return {
    request: (o) => httpDigestRequest({ ip, password, ...o }),
    ecp: (p) => ecpQuery(ip, p)
  };
}

const HEX_ID = '([0-9a-f]{20,})';
const mb = (bytes: unknown): string => `${(Number(bytes) / 1048576).toFixed(1)} MB`;

/** `<label>:` followed by its value in static markup (value may sit behind tags / `&nbsp;`). */
function pageValue(html: string, label: string): string | null {
  const m = new RegExp(label + ':\\s*(?:&nbsp;|\\s|<[^>]*>)*([^<"\\\\]+)', 'i').exec(html);
  const v = m ? m[1]!.replace(/&nbsp;/g, ' ').trim() : '';
  return v && !/^none\.?$/i.test(v) ? v : null;
}

/** Body of a JS single-quoted string literal → its text (the page wraps its JSON in `JSON.parse('…')`). */
function unescapeJsString(lit: string): string {
  return lit.replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\s\S])/g, (_, c: string) => {
    if (c[0] === 'u' || c[0] === 'x') return String.fromCharCode(parseInt(c.slice(1), 16));
    return ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '0': '\0' } as Record<string, string>)[c] ?? c;
  });
}

/**
 * GET /plugin_package: the device's developer id and what its dev slot / package slot hold.
 * OS 9+ pages ship the data as `var params = JSON.parse('…')` and build the markup client-side
 * (`metadata.dev_id`; `packages[0]` is the dev slot, its `pkgPath` non-empty once packaged — Express
 * 16.1.4 capture, 2026-12-03). Older firmware rendered the same labels statically; the regex
 * fallback still reads those.
 */
function parsePackagerPage(html: string): { devId: string | null; installedApp: string | null; packagedApp: string | null } {
  const embedded = /JSON\.parse\('((?:\\.|[^'\\])*)'\)/.exec(html);
  if (embedded) {
    try {
      const params = JSON.parse(unescapeJsString(embedded[1]!)) as {
        metadata?: { dev_id?: string };
        packages?: Array<{ archiveFileName?: string; pkgPath?: string; size?: string | number }>;
      };
      const pkg = params.packages?.[0];
      const devId = (params.metadata?.dev_id || '').trim().toLowerCase();
      return {
        devId: /^[0-9a-f]{20,}$/.test(devId) ? devId : null,
        installedApp: pkg ? `${pkg.archiveFileName || 'dev.zip'} · ${mb(pkg.size)}` : null,
        packagedApp: pkg?.pkgPath ? `${pkg.pkgPath.split('/').pop()} · ${mb(pkg.size)}` : null
      };
    } catch {
      /* fall through to the static-markup reader */
    }
  }
  const dev = new RegExp('Your Dev ID:\\s*(?:&nbsp;|\\s|<[^>]*>)*' + HEX_ID, 'i').exec(html);
  return {
    devId: dev ? dev[1]!.toLowerCase() : null,
    installedApp: pageValue(html, 'Currently Installed Application'),
    packagedApp: pageValue(html, 'Currently Packaged Application')
  };
}

/**
 * POST /plugin_package reply: the `pkgs/<file>.pkg` link, or the device's `Failed: …` reason. OS 16 writes the
 * href as `pkgs//P….pkg` (Express 16.1.4, 2026-12-03); the device serves either form, but the relay's dev-web
 * proxy allows exactly one path segment under `pkgs/`, so repeated slashes are collapsed here, once, for every transport.
 */
function parsePackageReply(html: string): { pkgPath: string } | { error: string } {
  const link = /href="(pkgs\/[^"]+\.pkg)"/i.exec(html);
  if (link) return { pkgPath: link[1]!.replace(/\/{2,}/g, '/') };
  const failed = /Failed:\s*([^<"\\]+)/i.exec(html);
  return { error: failed ? `Failed: ${failed[1]!.trim()}` : 'The device returned no package link.' };
}

/** POST /plugin_inspect mysubmit=Rekey reply: the red-font message is `Success.` or the reason. */
function parseRekeyReply(html: string): { success: boolean; message: string } {
  const m = /<font[^>]*color="?red"?[^>]*>\s*([^<]+?)\s*<\/font>/i.exec(html) || /(Success\.)/.exec(html);
  const message = m ? m[1]!.trim() : '';
  return { success: /^Success\.?$/i.test(message), message: message || 'Unknown rekey reply from the device.' };
}

/** 8080 `genkey` transcript → developer id + the password Roku prints exactly once. */
function parseGenkeyOutput(text: string): { devId: string; password: string } | null {
  const id = /DevID:\s*([0-9a-f]+)/i.exec(text);
  const pw = /Password:\s*(\S+)/i.exec(text);
  return id && pw ? { devId: id[1]!.toLowerCase(), password: pw[1]! } : null;
}

/** `/query/apps` XML → the dev slot's name and version, or null when nothing is sideloaded. */
function parseDevApp(xml: string): { name: string; version: string } | null {
  const m = /<app\b([^>]*\bid="dev"[^>]*)>([^<]*)<\/app>/i.exec(xml);
  if (!m) return null;
  const v = /\bversion="([^"]*)"/i.exec(m[1]!);
  const name = m[2]!.trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
  return { name: name || 'dev', version: v ? v[1]! : '' };
}

function authFail(statusCode: number, text: string): Fail | null {
  return statusCode === 401 || responseLooksLikeAuthFailure(statusCode, text)
    ? { success: false, error: 'Authentication failed. Check your developer password.', authFailed: true }
    : null;
}

async function readKeyedDevId(dev: DevWebTransport): Promise<string | null> {
  const r = await dev.ecp('/query/device-info');
  if (!r || !r.success || typeof r.data !== 'string') throw new Error((r && r.error) || 'Device unreachable');
  const m = /<keyed-developer-id>\s*([^<]*?)\s*<\/keyed-developer-id>/i.exec(r.data);
  return m && m[1] ? m[1].toLowerCase() : null;
}

/**
 * What the Packager window needs when a device is selected: the key id (device-info, no auth) and
 * the dev slot (`/query/apps`); with the developer password also the Packager page's installed /
 * packaged lines. `needsPassword` = the page was not read (no password, or it was rejected).
 */
async function getPackagerState(ip: string, password: string, dev: DevWebTransport = localDevWeb(ip, password)): Promise<
  | { success: true; devId: string | null; devApp: { name: string; version: string } | null; installedApp: string | null; packagedApp: string | null; needsPassword: boolean }
  | Fail
> {
  let devId: string | null;
  try {
    devId = await readKeyedDevId(dev);
  } catch (err: unknown) {
    return { success: false, error: errorMessage(err) };
  }
  const apps = await dev.ecp('/query/apps');
  const devApp = apps && apps.success && typeof apps.data === 'string' ? parseDevApp(apps.data) : null;
  let installedApp: string | null = null;
  let packagedApp: string | null = null;
  let needsPassword = !password;
  if (password) {
    try {
      const { statusCode, body } = await dev.request({ path: '/plugin_package', method: 'GET' });
      const text = body.toString('utf8');
      if (authFail(statusCode, text)) needsPassword = true;
      else {
        const page = parsePackagerPage(text);
        installedApp = page.installedApp;
        packagedApp = page.packagedApp;
        devId = devId || page.devId;
      }
    } catch {
      /* the page is informational; the key and dev-slot state above still stand */
    }
  }
  return { success: true, devId, devApp, installedApp, packagedApp, needsPassword };
}

/** Sign the dev slot with the device's key and save the `.pkg` to `outFile` (nothing is kept elsewhere). */
async function createSignedPackage(
  ip: string,
  password: string,
  opts: { signingPassword: string; appName: string; appVersion: string; outFile: string; timeoutMs?: number; transport?: DevWebTransport }
): Promise<{ success: true; outFile: string; size: number; pkgPath: string } | Fail> {
  const timeoutMs = opts.timeoutMs ?? 120000;
  const dev = opts.transport ?? localDevWeb(ip, password);
  const { body, contentType } = buildMultipartBody([
    { name: 'mysubmit', value: 'Package' },
    { name: 'app_name', value: `${opts.appName}/${opts.appVersion}` },
    { name: 'passwd', value: opts.signingPassword },
    { name: 'pkg_time', value: String(Date.now()) }
  ]);
  let reply: { statusCode: number; body: Buffer };
  try {
    reply = await dev.request({ path: '/plugin_package', method: 'POST', body, headers: { 'Content-Type': contentType }, timeoutMs });
  } catch (err: unknown) {
    return mapDeviceHttpError(err, 'Package');
  }
  const text = reply.body.toString('utf8');
  const auth = authFail(reply.statusCode, text);
  if (auth) return auth;
  const parsed = parsePackageReply(text);
  if ('error' in parsed) return { success: false, error: parsed.error };
  let pkg: { statusCode: number; body: Buffer };
  try {
    pkg = await dev.request({ path: '/' + parsed.pkgPath, method: 'GET', timeoutMs, maxResponseBytes: 1024 * 1024 * 1024 });
  } catch (err: unknown) {
    return mapDeviceHttpError(err, 'Package download');
  }
  if (pkg.statusCode !== 200 || pkg.body.length === 0) return { success: false, error: `Package download failed (HTTP ${pkg.statusCode}).` };
  fs.mkdirSync(path.dirname(opts.outFile), { recursive: true });
  fs.writeFileSync(opts.outFile, pkg.body);
  return { success: true, outFile: opts.outFile, size: pkg.body.length, pkgPath: parsed.pkgPath };
}

/** Replace the device's signing key with the one inside a signed `.pkg` (needs that key's password). */
async function rekeyDevice(
  ip: string,
  password: string,
  opts: { signingPassword: string; pkgPath: string; timeoutMs?: number; transport?: DevWebTransport }
): Promise<{ success: true; devId: string | null } | Fail> {
  const dev = opts.transport ?? localDevWeb(ip, password);
  let data: Buffer;
  try {
    data = fs.readFileSync(opts.pkgPath);
  } catch (err: unknown) {
    return { success: false, error: `Cannot read ${opts.pkgPath}: ${errorMessage(err)}` };
  }
  const { body, contentType } = buildMultipartBody(
    [{ name: 'mysubmit', value: 'Rekey' }, { name: 'passwd', value: opts.signingPassword }],
    [{ name: 'archive', filename: path.basename(opts.pkgPath), data, contentType: 'application/octet-stream' }]
  );
  let reply: { statusCode: number; body: Buffer };
  try {
    reply = await dev.request({ path: '/plugin_inspect', method: 'POST', body, headers: { 'Content-Type': contentType }, timeoutMs: opts.timeoutMs ?? 60000 });
  } catch (err: unknown) {
    return mapDeviceHttpError(err, 'Rekey');
  }
  const text = reply.body.toString('utf8');
  const auth = authFail(reply.statusCode, text);
  if (auth) return auth;
  const r = parseRekeyReply(text);
  if (!r.success) return { success: false, error: r.message };
  let devId: string | null = null;
  try {
    devId = await readKeyedDevId(dev);
  } catch {
    /* the rekey itself succeeded; the caller re-reads the state */
  }
  return { success: true, devId };
}

module.exports = {
  parsePackagerPage,
  parsePackageReply,
  parseRekeyReply,
  parseGenkeyOutput,
  parseDevApp,
  getPackagerState,
  createSignedPackage,
  rekeyDevice
};
