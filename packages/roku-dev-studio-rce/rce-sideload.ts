/**
 * Sideload (install/delete a dev channel) against an RCE instance's Device API. Confirmed live
 * 2026-09-12: `POST /sideload/plugin_install` returns a real `401 Digest qop="auth",
 * realm="rokudev"` challenge, and a hand-built Digest response (wrong password, to avoid needing
 * real credentials for the test) got a clean second `401` rather than a structural error — proving
 * this reaches genuine device-level Digest auth, not a routing dead end.
 *
 * **Two auth headers, not one** (per a user-shared narrative-guide page, cross-checked against the
 * live 401 above): `X-Authorization: Bearer <rceToken>` (the RCE account token — same header
 * `roku-deploy`'s reference implementation uses for every Device-API call, see `rce-socket.ts`'s
 * header) *and* classic HTTP Digest (`Authorization: Digest ...`, username `rokudev`, password =
 * the device's own dev password — the same credential a physical device's installer uses).
 *
 * Deliberately NOT a branch inside `roku-dev-studio-api/lib/plugin-install.ts`: that module's
 * `httpDigestRequest` is hardcoded to raw `http.request({host: ip, port: 80, ...})` — RCE needs
 * HTTPS to a full instance URL plus the extra `X-Authorization` header, a genuinely different
 * transport, the same reasoning `rce-ecp.ts`'s header gives for not forcing ECP into
 * `roku-dev-studio-api/ecp.ts`. This file reuses that package's transport-agnostic *pure* helpers
 * (digest math, challenge parsing, multipart body building) via its `./lib/http-digest` subpath
 * export rather than re-implementing them — and the sideload decision chain itself
 * (`./lib/sideload-chain`: close the channel → Replace → relaunch-if-identical → …), bound here to
 * the RCE transports so physical and RCE sideloads cannot drift apart again.
 *
 * Roku's installer always answers HTTP 200 with an HTML body, even on failure — status code alone
 * never tells you whether it worked; the body must be parsed (`parseSideloadResponse` below, using
 * the same exported reply matchers `plugin-install.ts` uses for physical devices).
 */

import { errorMessage } from 'roku-dev-studio-platform';
import { normalizeInstanceApiUrl, RceEcpClient } from './rce-ecp';
import type { RceEcpResult } from './rce-ecp';
import type { HttpReply, SideloadTransport } from 'roku-dev-studio-api/lib/sideload-chain';
import type { DevWebTransport } from 'roku-dev-studio-api/lib/dev-web-transport';

const {
  DEV_USERNAME,
  buildDigestAuthorizationHeader,
  parseDigestChallenge,
  findDigestChallengeHeader,
  buildMultipartBody,
  responseLooksLikeAuthFailure
} = require('roku-dev-studio-api/lib/http-digest');
const { runSideloadChain, isInstallSuccessReply, isIdenticalBuildReply } = require('roku-dev-studio-api/lib/sideload-chain');

const SIDELOAD_PATH = '/sideload/plugin_install';
const DEFAULT_TIMEOUT_MS = 120000;
const AUTH_FAIL: RceSideloadResult = { success: false, error: 'Authentication failed. Check the dev password.', authFailed: true };

export interface RceSideloadOptions {
  instanceApiUrl: string;
  /** RCE account bearer token — sent as `X-Authorization`, not the Digest credential. */
  rceToken: string;
  /** The device's own dev password (set when Developer Mode was enabled) — the Digest credential. */
  devPassword: string;
  timeoutMs?: number;
  /** Receives the chain's `Sideload[Close|Replace|Launch|…]` lines, same as the physical path. */
  log?: (msg: string) => void;
}

export interface RceSideloadResult {
  success: boolean;
  message?: string;
  error?: string;
  authFailed?: boolean;
}

/** `operation` only picks the wording of the generic "200 with a Roku page" fallback — a delete reply
 *  that lacks the explicit "Delete Succe…" marker must not read as "Channel installed!". */
function parseSideloadResponse(text: string, operation: 'install' | 'delete' = 'install'): RceSideloadResult {
  if (isInstallSuccessReply(text)) {
    return { success: true, message: 'Channel installed successfully!' };
  }
  if (/Delete Succe/i.test(text)) {
    return { success: true, message: 'Sideloaded channel deleted successfully!' };
  }
  if (text.includes('Install Failure')) {
    const match = text.match(/Install Failure:\s*([^<\n]+)/);
    return { success: false, error: match ? match[1].trim() : 'Installation failed' };
  }
  // The device kept the OLD instance running — nothing relaunched (reads as a success page otherwise).
  if (isIdenticalBuildReply(text)) {
    return { success: false, error: 'Identical to previous version — the device did not relaunch the channel.' };
  }
  if (responseLooksLikeAuthFailure(0, text)) {
    return AUTH_FAIL;
  }
  if (text.includes('Roku') && !text.includes('Failure')) {
    return {
      success: true,
      message: operation === 'delete' ? 'Sideloaded channel deleted successfully!' : 'Channel installed! Check the device.'
    };
  }
  return { success: false, error: 'Unknown response from device.' };
}

/**
 * One authenticated HTTP round through the digest challenge/response dance, over HTTPS to the
 * RCE instance URL instead of `plugin-install.ts`'s hardcoded `http://ip:80`. `path` must be the
 * exact request path (e.g. `/sideload/plugin_install`, `/sideload/plugin_inspect`,
 * `/sideload/pkgs/dev.jpg?...`) — it's part of the Digest hash, not just the URL, so a mismatch
 * between the two silently produces a bad auth header instead of an obvious error.
 */
async function digestRequest(
  opts: RceSideloadOptions,
  path: string,
  options: { method: 'GET' | 'POST'; body?: Buffer; contentType?: string }
): Promise<{ statusCode: number; response: Response }> {
  const { instanceApiUrl, rceToken, devPassword, timeoutMs = DEFAULT_TIMEOUT_MS } = opts;
  const url = `https://${normalizeInstanceApiUrl(instanceApiUrl)}${path}`;
  const baseHeaders: Record<string, string> = { 'X-Authorization': `Bearer ${rceToken}` };
  const { method, body, contentType } = options;

  // Bodyless probe first to get the Digest challenge — avoids uploading a multi-MB zip on a
  // request guaranteed to 401, same reasoning `http-digest.ts` gives for physical devices.
  const controller1 = new AbortController();
  const timeout1 = setTimeout(() => controller1.abort(), timeoutMs);
  let probe: Response;
  try {
    probe = await fetch(url, { method, headers: baseHeaders, signal: controller1.signal });
  } finally {
    clearTimeout(timeout1);
  }
  if (probe.status !== 401) {
    // No auth required (unexpected, but handle gracefully) — return whatever came back.
    return { statusCode: probe.status, response: probe };
  }
  const challengeHeader = findDigestChallengeHeader(probe.headers.get('www-authenticate') ?? undefined);
  if (!challengeHeader) {
    // Drain the real body (avoids leaking the connection) but hand back a synthetic Response —
    // a `Response`'s body can only be read once, and this fixed message is more useful than
    // whatever HTML the device sent for a plain 401 with no Digest challenge.
    await probe.text().catch(() => undefined);
    return { statusCode: 401, response: new Response('Device did not offer HTTP Digest authentication.') };
  }
  const challenge = parseDigestChallenge(challengeHeader);
  const authHeader = buildDigestAuthorizationHeader({
    username: DEV_USERNAME,
    password: devPassword,
    method,
    uri: path,
    challenge
  });

  const controller2 = new AbortController();
  const timeout2 = setTimeout(() => controller2.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: { ...baseHeaders, Authorization: authHeader, ...(contentType ? { 'Content-Type': contentType } : {}) },
      body,
      signal: controller2.signal
    });
    return { statusCode: res.status, response: res };
  } finally {
    clearTimeout(timeout2);
  }
}

/** Text-body convenience wrapper — every sideload/delete/verify response is HTML. */
async function digestRequestText(
  opts: RceSideloadOptions,
  path: string,
  options: { method: 'GET' | 'POST'; body?: Buffer; contentType?: string }
): Promise<{ statusCode: number; text: string }> {
  const { statusCode, response } = await digestRequest(opts, path, options);
  return { statusCode, text: await response.text() };
}

async function postPluginInstall(
  opts: RceSideloadOptions,
  fields: { name: string; value: string }[],
  files: { name: string; filename: string; data: Buffer }[]
): Promise<{ statusCode: number; text: string }> {
  const { body, contentType } = buildMultipartBody(fields, files);
  return digestRequestText(opts, SIDELOAD_PATH, {
    method: 'POST',
    body,
    contentType
  });
}

/** Non-destructive credential check — a bodyless GET, same page a browser would load, no
 *  multipart/install side effects. Mirrors `verifyDeveloperDigestAuth`'s `GET /` shape for
 *  physical devices, just against the RCE instance's sideload path (confirmed live to 401 with a
 *  real Digest challenge, same as the POST route). */
export async function rceVerifyDevAuth(opts: RceSideloadOptions): Promise<RceSideloadResult> {
  try {
    const { statusCode, response } = await digestRequest(opts, SIDELOAD_PATH, {
      method: 'GET'
    });
    await response.text().catch(() => undefined);
    if (statusCode === 401) return AUTH_FAIL;
    if (statusCode >= 200 && statusCode < 300) return { success: true };
    return { success: false, error: `Unexpected HTTP status ${statusCode} from the device.` };
  } catch (error: unknown) {
    return { success: false, error: errorMessage(error) };
  }
}

/** `RceEcpClient` results never throw — flatten to the chain's reply shape. */
function toHttpReply(r: RceEcpResult): HttpReply {
  return { statusCode: r.status ?? 0, text: r.data ?? '' };
}

/** Sideload a channel package to a running RCE instance — the exact same decision chain as the
 *  physical-device `sideloadChannel` (`roku-dev-studio-api/lib/sideload-chain`), bound to the RCE
 *  transports: the installer through the instance's `/sideload` Digest proxy, ECP through the
 *  port-8060 proxy (`exit-app/dev/true` to close the running channel before Replace, `launch/dev`
 *  when the device reports an identical build) and the dedicated input route for the Home-key
 *  fallback. An instance stays up across many sideloads within a session, so closing first matters
 *  here as much as on a physical device: a channel whose previous run had a socket debugger attached
 *  keeps its print output bound to that (closed) debugger until it relaunches.
 *
 *  Never deletes on its own — `mysubmit=Delete` wipes the dev channel's registry. `cleanInstall`
 *  is the explicit opt-in for that.
 *
 *  `remoteDebug` forwards `remotedebug=1`, the same multipart field the physical/LAN-relay
 *  sideload paths use for "Enable Debugger" — it opens the debug control port (8081) on
 *  launch, tunneled the same ports-bridge way as the telnet consoles (see `rce-socket.ts`).
 *  `chain.inspect` is the RSG 2.0 analog: `inspect=1` plus `/launch/dev?inspect=true` on an identical
 *  build, so the TypeScript program waits for a debugger on 9999 (tunneled the same way). */
export async function rceSideload(
  opts: RceSideloadOptions,
  zipData: Buffer,
  filename: string,
  remoteDebug?: boolean,
  chain: { cleanInstall?: boolean; inspect?: boolean } = {}
): Promise<RceSideloadResult> {
  const ecp = new RceEcpClient(opts.instanceApiUrl, opts.rceToken);
  const transport: SideloadTransport = {
    postInstall: (fields, files) => postPluginInstall(opts, fields, files),
    ecpPost: async (p) => toHttpReply(await ecp.post(p)),
    ecpQuery: async (p) => toHttpReply(await ecp.query(p)),
    pressHome: () => ecp.keypress('Home')
  };
  try {
    return await runSideloadChain(transport, {
      files: [{ name: 'archive', filename, data: zipData }],
      extraFields: [
        ...(remoteDebug ? [{ name: 'remotedebug', value: '1' }] : []),
        ...(chain.inspect ? [{ name: 'inspect', value: '1' }] : [])
      ],
      ...(chain.inspect ? { launchPath: '/launch/dev?inspect=true' } : {}),
      cleanInstall: chain.cleanInstall,
      log: opts.log
    });
  } catch (error: unknown) {
    return { success: false, error: errorMessage(error) };
  }
}

/** Delete the sideloaded channel from a running RCE instance. */
export async function rceDeleteSideload(opts: RceSideloadOptions): Promise<RceSideloadResult> {
  try {
    const { statusCode, text } = await postPluginInstall(
      opts,
      [
        { name: 'mysubmit', value: 'Delete' },
        { name: 'archive', value: ';' }
      ],
      []
    );
    if (statusCode === 401) return AUTH_FAIL;
    return parseSideloadResponse(text, 'delete');
  } catch (error: unknown) {
    return { success: false, error: errorMessage(error) };
  }
}

// ── Screenshot (design doc — ported from the reference `roku-deploy` implementation the RokuCommunity
// VS Code extension uses for RCE devices, confirmed by reading its bundled dist/) ───────────────────
//
// Same classic `plugin_inspect` dev-web-installer flow physical devices use
// (`roku-dev-studio-api/lib/screenshot.ts`), just proxied through the RCE instance's `/sideload`
// path instead of a raw `http://ip:80` — POST `mysubmit=Screenshot` to trigger the device to render
// and save a screenshot file, then GET the on-device image path the response body embeds. The
// device needs a moment to actually write the file, so the download is retried a few times, same
// as the physical-device implementation.

const SCREENSHOT_TRIGGER_PATH = '/sideload/plugin_inspect';
const SCREENSHOT_MIN_VALID_BYTES = 1000;
const SCREENSHOT_RETRY_WAIT_MS = 1500;
const SCREENSHOT_MAX_RETRIES = 4;

export interface RceScreenshotOptions extends RceSideloadOptions {
  waitAfterTriggerMs?: number;
  /** Delay between download retries when the file hasn't been written yet. Exposed mainly so
   *  tests don't have to sit through the real 1.5s default. */
  retryWaitMs?: number;
}

export interface RceScreenshotResult {
  success: boolean;
  imageBuffer?: Buffer;
  error?: string;
  authFailed?: boolean;
}

/** Binary counterpart to {@link digestRequestText} — `res.text()` would corrupt the screenshot's
 *  JPEG/PNG bytes, the same pitfall `rce-ecp.ts`'s `rceEcpFetchBinary` exists to avoid for icons. */
async function digestRequestBinary(
  opts: RceSideloadOptions,
  path: string,
  options: { method: 'GET' | 'POST'; body?: Buffer; contentType?: string }
): Promise<{ statusCode: number; buffer: Buffer }> {
  const { statusCode, response } = await digestRequest(opts, path, options);
  return { statusCode, buffer: Buffer.from(await response.arrayBuffer()) };
}

/**
 * The instance's developer-web gateway as the `DevWebTransport` `roku-dev-studio-api/lib/package-signing` runs on
 * (Application Packager + MCP `create_package` for a cloud device): `/plugin_package`, `/plugin_inspect` and
 * `/pkgs/<file>.pkg` live under `/sideload/…` here — the same gateway the screenshot's `/sideload/plugin_inspect` +
 * `/sideload/pkgs/dev.jpg` already use — and ECP goes through the Device API like every other RCE query.
 */
export function rceDevWebTransport(opts: RceSideloadOptions): DevWebTransport {
  const ecp = new RceEcpClient(opts.instanceApiUrl, opts.rceToken);
  return {
    request: async (o) => {
      const { statusCode, buffer } = await digestRequestBinary(
        { ...opts, timeoutMs: o.timeoutMs ?? opts.timeoutMs },
        '/sideload' + o.path,
        { method: o.method, body: o.body, contentType: o.headers?.['Content-Type'] }
      );
      return { statusCode, body: buffer };
    },
    ecp: (path) => ecp.query(path)
  };
}

/** Capture a screenshot from a running RCE instance. A dev channel must be running (same
 *  requirement as a physical device) or the trigger response won't embed an image URL. */
export async function rceCaptureScreenshot(opts: RceScreenshotOptions): Promise<RceScreenshotResult> {
  try {
    const { body, contentType } = buildMultipartBody([{ name: 'mysubmit', value: 'Screenshot' }, { name: 'archive', value: '' }], []);
    const trigger = await digestRequestText(opts, SCREENSHOT_TRIGGER_PATH, {
      method: 'POST',
      body,
      contentType
    });
    if (trigger.statusCode === 401) return AUTH_FAIL;

    // The response body embeds the on-device image path, e.g. `pkgs/dev.jpg?t=...` — same pattern
    // the reference `roku-deploy` implementation extracts (see file header).
    const match = /["'](pkgs\/dev(\.jpg|\.png)\?[^"']+)["']/i.exec(trigger.text);
    if (!match) {
      return { success: false, error: 'No screenshot URL returned from device. Make sure a sideloaded channel is running.' };
    }
    const imagePath = `/sideload/${match[1]}`;

    const downloadOnce = async (): Promise<Buffer> => {
      const download = await digestRequestBinary(opts, imagePath, { method: 'GET' });
      if (download.statusCode === 401) throw Object.assign(new Error('auth'), { authFailed: true });
      return download.buffer;
    };

    const retryWaitMs = opts.retryWaitMs ?? SCREENSHOT_RETRY_WAIT_MS;
    await new Promise((r) => setTimeout(r, opts.waitAfterTriggerMs ?? 1500));
    let imageBuffer = await downloadOnce();
    for (let attempt = 0; imageBuffer.length < SCREENSHOT_MIN_VALID_BYTES && attempt < SCREENSHOT_MAX_RETRIES; attempt++) {
      await new Promise((r) => setTimeout(r, retryWaitMs));
      imageBuffer = await downloadOnce();
    }

    if (imageBuffer.length < SCREENSHOT_MIN_VALID_BYTES) {
      return { success: false, error: 'Screenshot file is empty or invalid. Make sure a sideloaded channel is running.' };
    }
    return { success: true, imageBuffer };
  } catch (error: unknown) {
    if (error && typeof error === 'object' && (error as { authFailed?: boolean }).authFailed) return AUTH_FAIL;
    return { success: false, error: errorMessage(error) };
  }
}
