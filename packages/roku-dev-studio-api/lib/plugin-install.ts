/**
 * Shared logic for Roku plugin_install (sideload + delete sideload) on a physical device.
 * Used by both the Electron main process and the remote server.
 *
 * The sideload decision chain itself (close → Replace → relaunch-if-identical → …) lives in
 * `./sideload-chain` and is shared with the RCE transport; this module binds it to HTTP Digest on
 * `http://ip:80` and ECP on `ip:8060`.
 */

import type { HttpReply, SideloadTransport } from './sideload-chain';

const fs = require('fs');
const path = require('path');
const { isValidIp, validateDevPassword } = require('roku-dev-studio-platform/validation');
const {
  buildMultipartBody,
  httpDigestRequest,
  mapDeviceHttpError,
  responseLooksLikeAuthFailure
} = require('./http-digest');
const { runSideloadChain, isInstallSuccessReply, isIdenticalBuildReply } = require('./sideload-chain');
const { post: ecpPost, query: ecpQuery, keypress: ecpKeypress } = require('../ecp');

type LogFn = (msg: string) => void;

export interface SideloadChannelOpts {
  ip: string;
  /** Path to the .zip on this machine. Alternatively pass `zipData` (+ `filename`). */
  filePath?: string;
  /**
   * The .zip bytes already in memory — e.g. the remote server forwarding a multipart upload
   * straight to the device, without a temp-file round-trip through its disk (which failed with
   * ENOENT whenever the host's tmp cleaner had pruned the upload directory).
   */
  zipData?: Buffer;
  /** Archive filename sent to the device with `zipData` (sanitized; defaults to `channel.zip`). */
  filename?: string;
  password: string;
  log?: LogFn;
  /**
   * Optional extra multipart form fields sent alongside `mysubmit` + `archive`
   * (e.g. `remotedebug=1`). The Dev App sideload and the Sideload Relay fan-out
   * both forward this for "Enable Debugger" devices. Carried through every
   * attempt (Replace and the Install retry) so a debug sideload keeps opening
   * port 8081 on whichever path lands.
   */
  extraFields?: { name: string; value: string }[];
  /**
   * Explicit Delete-then-Install. This RESETS the dev channel's registry (every stored
   * login), so nothing passes it automatically — it exists for a user-requested clean
   * install (CLI / MCP). Debug sideloads do not need it: the chain closes the running
   * channel first, so Replace launches fresh with `remotedebug=1` honored.
   */
  cleanInstall?: boolean;
  /** ECP path for the identical-build relaunch (default `/launch/dev`). */
  launchPath?: string;
}

interface DeleteSideloadOpts {
  ip: string;
  password: string;
  log?: LogFn;
}

interface DevPortalOpts {
  ip: string;
  password: string;
  log?: LogFn;
}

const SIDELOAD_TIMEOUT_MS = 120000;
const DELETE_TIMEOUT_MS = 30000;
const SWUP_TIMEOUT_MS = 30000;

type DevRequestError = { success: false; error: string };

/**
 * Shared entry guard for every dev-portal request (sideload / delete / reboot /
 * check-update): the device IP must be valid and a developer password present
 * and well-formed. Returns an error result to hand straight back to the caller,
 * or `null` when the request may proceed.
 */
function validateDevRequest(ip: string, password: string): DevRequestError | null {
  if (!isValidIp(ip)) {
    return { success: false, error: 'Invalid device IP address' };
  }
  const pwdCheck = validateDevPassword(password);
  if (!pwdCheck.valid) {
    return { success: false, error: pwdCheck.error || 'Invalid developer password' };
  }
  return null;
}

/**
 * Detect the dev portal's "wrong developer password" response (HTTP 401 or a
 * login page in the body) and return the shared auth-failure result, else null.
 */
function authFailureResult(statusCode: number, text: string): (DevRequestError & { authFailed: true }) | null {
  if (statusCode === 401 || responseLooksLikeAuthFailure(statusCode, text)) {
    return { success: false, error: 'Authentication failed. Check your developer password.', authFailed: true };
  }
  return null;
}

/** ECP helpers resolve `{success, status|statusCode, data}` and never throw — flatten to the chain's reply shape. */
function toHttpReply(r: unknown): HttpReply {
  const o = (r ?? {}) as { status?: unknown; statusCode?: unknown; data?: unknown };
  const statusCode = typeof o.status === 'number' ? o.status : typeof o.statusCode === 'number' ? o.statusCode : 0;
  return { statusCode, text: typeof o.data === 'string' ? o.data : '' };
}

async function postPluginInstall(
  ip: string,
  password: string,
  fields: { name: string; value: string }[],
  files: { name: string; filename: string; data: Buffer }[],
  timeoutMs: number,
  log: LogFn
): Promise<{ statusCode: number; text: string }> {
  const { body, contentType } = buildMultipartBody(fields, files);
  // Log the small text fields (mysubmit, remotedebug, …) — NOT the file — so the log
  // shows exactly what launch flags went to the device (e.g. `mysubmit=Install remotedebug=1`).
  log(`plugin_install: posting ${fields.map((f) => `${f.name}=${f.value}`).join(' ')}${files.length ? ` + ${files.length} file(s)` : ''}`);
  const { statusCode, body: responseBody } = await httpDigestRequest({
    ip,
    password,
    path: '/plugin_install',
    method: 'POST',
    body,
    headers: { 'Content-Type': contentType },
    timeoutMs
  });
  return { statusCode, text: responseBody.toString('utf8') };
}

/**
 * Sideload a channel package to a Roku device.
 */
async function sideloadChannel({ ip, filePath, zipData, filename, password, log = (_m: string) => undefined, extraFields = [], cleanInstall = false, launchPath }: SideloadChannelOpts) {
  const guard = validateDevRequest(ip, password);
  if (guard) return guard;
  let normalizedPath = '';
  if (zipData) {
    if (!Buffer.isBuffer(zipData) || zipData.length === 0) {
      return { success: false, error: 'Package data is empty' };
    }
  } else {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      return { success: false, error: 'File path is required' };
    }
    normalizedPath = path.normalize(filePath.trim());
    // Reject only actual `..` path segments, not directory names that merely contain
    // ".." (e.g. `/Users/x/my..app/chan.zip`). After normalize, a legit path has no
    // standalone `..` segment, so this catches traversal without false-positives.
    if (normalizedPath.split(path.sep).includes('..')) {
      return { success: false, error: 'Invalid file path' };
    }
    if (!fs.existsSync(normalizedPath)) {
      return { success: false, error: 'File not found' };
    }
  }

  try {
    const fileData: Buffer = zipData ?? fs.readFileSync(normalizedPath);
    // An uploaded name is untrusted input headed into a multipart header — keep it to a safe charset.
    const archiveName = zipData
      ? (filename || '').replace(/[^A-Za-z0-9._-]/g, '') || 'channel.zip'
      : path.basename(normalizedPath);
    const files = [{ name: 'archive', filename: archiveName, data: fileData }];
    const transport: SideloadTransport = {
      postInstall: (fields, f) => postPluginInstall(ip, password, fields, f, f.length ? SIDELOAD_TIMEOUT_MS : DELETE_TIMEOUT_MS, log),
      ecpPost: async (p) => toHttpReply(await ecpPost(ip, p)),
      ecpQuery: async (p) => toHttpReply(await ecpQuery(ip, p)),
      pressHome: () => ecpKeypress(ip, 'Home')
    };
    return await runSideloadChain(transport, { files, extraFields, cleanInstall, log, ...(launchPath ? { launchPath } : {}) });
  } catch (error: unknown) {
    // Branch on the original error code/message — `mapDeviceHttpError` collapses
    // these into a single generic string, so matching its output for
    // "Connection refused" / "timed out" would never hit (the cause of the
    // misdiagnosed sideload failures after the curl → native-HTTP migration).
    const code = (error as NodeJS.ErrnoException)?.code;
    const rawMsg = error instanceof Error ? error.message : String(error);
    if (code === 'ECONNREFUSED' || /connection refused/i.test(rawMsg)) {
      return { success: false, error: 'Connection refused. Make sure Developer Mode is enabled.' };
    }
    if (code === 'ETIMEDOUT' || /timed out|timeout/i.test(rawMsg)) {
      return { success: false, error: 'Connection timed out. Check the device IP address.' };
    }
    return mapDeviceHttpError(error, 'Upload');
  }
}

/**
 * Delete the sideloaded channel from a Roku device.
 */
async function deleteSideload({ ip, password, log = (_m: string) => undefined }: DeleteSideloadOpts) {
  const guard = validateDevRequest(ip, password);
  if (guard) return guard;

  try {
    const { statusCode, text } = await postPluginInstall(
      ip,
      password,
      [
        { name: 'mysubmit', value: 'Delete' },
        { name: 'archive', value: ';' }
      ],
      [],
      DELETE_TIMEOUT_MS,
      log
    );

    const authFail = authFailureResult(statusCode, text);
    if (authFail) return authFail;
    if (text.includes('Delete Success') || (text.includes('Roku') && !text.includes('Failure'))) {
      return { success: true, message: 'Sideloaded channel deleted successfully!' };
    }
    return { success: true, message: 'Delete command sent. Check your Roku device.' };
  } catch (error: unknown) {
    return mapDeviceHttpError(error, 'Delete');
  }
}

/**
 * POST to the device's Developer Application Installer "software update" page
 * (`/plugin_swup`). Reboot and Check-for-updates are the same request with a
 * different `mysubmit` value + an empty `archive` field — this mirrors what the
 * RokuCommunity `roku-deploy` tooling (used by the BrightScript VS Code
 * extension) does for its "Restart Device" / "Check for updates" commands.
 */
async function postPluginSwup(
  ip: string,
  password: string,
  submit: string,
  timeoutMs: number,
  log: LogFn
): Promise<{ statusCode: number; text: string }> {
  const { body, contentType } = buildMultipartBody(
    [
      { name: 'mysubmit', value: submit },
      { name: 'archive', value: '' }
    ],
    []
  );
  log(`plugin_swup: posting mysubmit=${submit}`);
  const { statusCode, body: responseBody } = await httpDigestRequest({
    ip,
    password,
    path: '/plugin_swup',
    method: 'POST',
    body,
    headers: { 'Content-Type': contentType },
    timeoutMs
  });
  return { statusCode, text: responseBody.toString('utf8') };
}

/**
 * Reboot a Roku device via the Developer Application Installer (requires the
 * developer password / Developer Mode).
 */
async function rebootDevice({ ip, password, log = (_m: string) => undefined }: DevPortalOpts) {
  const guard = validateDevRequest(ip, password);
  if (guard) return guard;
  try {
    const { statusCode, text } = await postPluginSwup(ip, password, 'Reboot', SWUP_TIMEOUT_MS, log);
    const authFail = authFailureResult(statusCode, text);
    if (authFail) return authFail;
    return { success: true, message: 'Restart command sent — the device is rebooting.' };
  } catch (error: unknown) {
    // Rebooting frequently kills the socket before the response is fully read;
    // a dropped connection here means the command reached the device, so treat
    // it as success rather than an error.
    const code = (error as NodeJS.ErrnoException)?.code;
    const rawMsg = error instanceof Error ? error.message : String(error);
    if (code === 'ECONNRESET' || code === 'ECONNABORTED' || /socket hang up|ECONNRESET/i.test(rawMsg)) {
      return { success: true, message: 'Restart command sent — the device is rebooting.' };
    }
    return mapDeviceHttpError(error, 'Restart');
  }
}

/**
 * Ask a Roku device to check for a software update via the Developer
 * Application Installer (requires the developer password / Developer Mode).
 */
async function checkForUpdate({ ip, password, log = (_m: string) => undefined }: DevPortalOpts) {
  const guard = validateDevRequest(ip, password);
  if (guard) return guard;
  try {
    const { statusCode, text } = await postPluginSwup(ip, password, 'CheckUpdate', SWUP_TIMEOUT_MS, log);
    const authFail = authFailureResult(statusCode, text);
    if (authFail) return authFail;
    return { success: true, message: 'Asked the device to check for software updates.' };
  } catch (error: unknown) {
    return mapDeviceHttpError(error, 'Check for updates');
  }
}

module.exports = { sideloadChannel, deleteSideload, rebootDevice, checkForUpdate, isInstallSuccessReply, isIdenticalBuildReply };
