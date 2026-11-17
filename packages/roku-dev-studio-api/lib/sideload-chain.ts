/**
 * The sideload decision chain, independent of transport.
 *
 * Physical devices (`plugin-install.ts`: HTTP Digest to `http://ip:80`, ECP to `ip:8060`) and
 * Roku Cloud Emulator instances (`roku-dev-studio-rce/rce-sideload.ts`: HTTPS to the instance URL
 * with a bearer token, ECP through the port proxy) talk to the SAME on-device installer, so they
 * share this chain and bind only the four transport calls in `SideloadTransport`. Keeping one
 * chain is what stops the two paths from drifting (RCE was still Install-first and deleting on
 * every debug run after the physical path had moved on).
 *
 * The chain, in order:
 *  0. `cleanInstall` (explicit opt-in only — CLI/MCP) → Delete, then Install. The ONLY path that
 *     deletes. `mysubmit=Delete` wipes the dev channel's registry (every stored login), so it is
 *     never used automatically — see the 2021 RokuCommunity regression that forced the same rule
 *     onto roku-debug ("Deleting a channel before launch can result in the registry data being
 *     purged. We shouldn't delete it.").
 *  1. Close the running dev channel: ECP `exit-app/dev/true` (Roku OS 13+, needs "Control by
 *     mobile apps"; the `/true` terminates an Instant Resume channel instead of suspending it),
 *     else a Home keypress. Then wait briefly for `query/app-state/dev` to read `inactive`.
 *     Replacing a channel that is NOT running launches it fresh with every form field honored
 *     (incl. `remotedebug=1`) — this is the step the Delete used to stand in for.
 *  2. `mysubmit=Replace` (+ extra fields). Atomic swap + launch on current firmware.
 *  3. "Identical to previous version -- not replacing." → the device kept the installed build and
 *     did not launch it; ECP `launch/dev` relaunches it. Verified live (Roku OS 16.0.4): a channel
 *     installed with `remotedebug=1` reopens port 8081 on a plain `launch/dev`, so even a debug
 *     restart of identical bytes needs no reinstall.
 *  4. Unrecognized Replace body (older firmware) → retry with `mysubmit=Install`.
 *  5. Empty 2xx (device dropped the socket while launching) → success.
 *  6. Explicit "Install Failure" (compile error …) → surfaced as-is.
 *  7. Anything else → surfaced as an error. Never a fallback Delete.
 */

const { responseLooksLikeAuthFailure } = require('./http-digest');

export type LogFn = (msg: string) => void;
export type SideloadField = { name: string; value: string };
export type SideloadFile = { name: string; filename: string; data: Buffer };

/** One HTTP reply in the only two dimensions the chain reads. `statusCode` 0 = no response. */
export interface HttpReply {
  statusCode: number;
  text: string;
}

export interface SideloadTransport {
  /**
   * POST multipart to the installer (`/plugin_install`). `files` is empty for Delete. May throw on
   * transport errors — the binding maps those to its own error result.
   */
  postInstall(fields: SideloadField[], files: SideloadFile[]): Promise<HttpReply>;
  /** ECP POST on port 8060 (e.g. `/exit-app/dev/true`, `/launch/dev`). Must resolve, never throw. */
  ecpPost(path: string): Promise<HttpReply>;
  /** ECP GET on port 8060 (e.g. `/query/app-state/dev`). Must resolve, never throw. */
  ecpQuery(path: string): Promise<HttpReply>;
  /** Press Home — separate from `ecpPost` because RCE has a dedicated input route for keys. */
  pressHome(): Promise<unknown>;
}

export interface SideloadChainOpts {
  /** The archive — exactly one `archive` entry for a sideload. */
  files: SideloadFile[];
  /** Extra multipart fields sent with every Replace/Install (e.g. `remotedebug=1`). */
  extraFields?: SideloadField[];
  /** Explicit Delete-then-Install. Resets the dev channel's registry — opt-in only. */
  cleanInstall?: boolean;
  log?: LogFn;
  /** ECP path used to relaunch an identical build (default `/launch/dev`; e.g. `/launch/dev?inspect=true`). */
  launchPath?: string;
  /** Test seam for the app-state poll delay. */
  sleep?: (ms: number) => Promise<void>;
}

export type SideloadResult = { success: true; message: string } | { success: false; error: string; authFailed?: boolean };

const AUTH_FAIL: SideloadResult = { success: false, error: 'Authentication failed. Check your developer password.', authFailed: true };

/** How long to wait for the closed channel to report `inactive` before uploading anyway. */
export const CLOSE_SETTLE_TIMEOUT_MS = 2000;
const CLOSE_POLL_MS = 200;

/**
 * Roku's installer answers HTTP 200 with an HTML body even on failure, so the outcome is decided
 * by these body phrases. An explicit "Install Failure" wins outright: the installer page reports
 * the upload ("Application Received: N bytes stored.") and THEN the verdict, so a rejected package
 * (no manifest, bad zip …) carries a success phrase and the failure in the same body — read
 * success-first, that reported "installed" for a device that has nothing on it.
 */
export function isInstallSuccessReply(text: string): boolean {
  if (/Install Failure/i.test(text)) return false;
  return text.includes('Install Success') || text.includes('Application Received') || text.includes('Conversion complete');
}

/**
 * Roku refuses to Replace a byte-identical build — it keeps the installed one and returns
 * "Identical to previous version -- not replacing." (reads as success in the body, but nothing
 * launched).
 */
export function isIdenticalBuildReply(text: string): boolean {
  return /identical to previous version/i.test(text);
}

/**
 * Current firmware's installer page also carries its verdict as data — a `messages` array inside
 * a `JSON.parse('…')` in the page script, each entry `{ text, type: "success" | "error" }`
 * (captured 2026-11-05 from a 16.0.4 device for a manifest-less zip, HTTP 400:
 * `[{text:"Application Received: 461259 bytes stored.",type:"success"},
 *   {text:"Install Failure: No manifest. Invalid package.",type:"error"}]`). Returns the first
 * error-typed text, or null when the page has no such array (older firmware) or no error entry.
 */
export function installerErrorMessage(response: string): string | null {
  const m = response.match(/JSON\.parse\('(\{"messages":.*?\})'\)/);
  if (!m) return null;
  try {
    const parsed = JSON.parse(m[1]) as { messages?: Array<{ text?: unknown; type?: unknown }> };
    const err = parsed.messages?.find((e) => e && e.type === 'error' && typeof e.text === 'string');
    return err ? String(err.text) : null;
  } catch {
    return null;
  }
}

export function parsePluginInstallResponse(response: string): SideloadResult {
  const structuredError = installerErrorMessage(response);
  if (structuredError) {
    return { success: false, error: structuredError.replace(/^Install Failure:\s*/i, '').trim() || 'Installation failed' };
  }
  if (isInstallSuccessReply(response)) {
    return { success: true, message: 'Channel installed successfully!' };
  }
  if (response.includes('Install Failure')) {
    const errorMatch = response.match(/Install Failure:\s*([^<\n]+)/);
    return { success: false, error: errorMatch ? errorMatch[1].trim() : 'Installation failed' };
  }
  if (responseLooksLikeAuthFailure(0, response)) {
    return AUTH_FAIL;
  }
  // Install-only parser (Delete parses its own response). A generic success page ("Roku" present,
  // no "Failure") means the install landed.
  if (response.includes('Roku') && !response.includes('Failure')) {
    return { success: true, message: 'Channel installed! Check your Roku device.' };
  }
  return { success: false, error: 'Unknown response from device. Check your Roku to see if the channel was installed.' };
}

// An explicit device-side failure (compile error / install failure).
const isFailureBody = (t: string) => /Install Failure|Failure/i.test(t);
const snippet = (t: string) => JSON.stringify(t.replace(/\s+/g, ' ').trim().slice(0, 800));
const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** `<status>OK</status>` inside an ECP envelope, or null when the body has none. */
function ecpEnvelopeStatus(text: string): string | null {
  const m = text.match(/<status>\s*([^<\s]+)\s*<\/status>/i);
  return m ? m[1] : null;
}

/** `<state>active|background|inactive</state>` from `query/app-state`, or null. */
function appState(text: string): string | null {
  const m = text.match(/<state>\s*([^<\s]+)\s*<\/state>/i);
  return m ? m[1].toLowerCase() : null;
}

/**
 * Best-effort: stop the running dev channel so the upload launches a fresh process. Never fails
 * the sideload — a device without `exit-app` gets a Home press, a device without `app-state`
 * skips the settle wait.
 */
async function closeDevChannel(t: SideloadTransport, log: LogFn, sleep: (ms: number) => Promise<void>): Promise<void> {
  try {
    const exit = await t.ecpPost('/exit-app/dev/true');
    if (exit.statusCode === 404) {
      log('Sideload[Close]: dev channel not running');
      return;
    }
    const envelope = ecpEnvelopeStatus(exit.text);
    const exited = exit.statusCode === 200 && (envelope === null || /^ok$/i.test(envelope));
    if (exited) {
      log('Sideload[Close]: exit-app ok');
    } else {
      log(`Sideload[Close]: exit-app unavailable (status=${exit.statusCode}${envelope ? ` ${envelope}` : ''}) — pressing Home`);
      await t.pressHome();
    }
    const deadline = Date.now() + CLOSE_SETTLE_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const probe = await t.ecpQuery('/query/app-state/dev');
      if (probe.statusCode !== 200) return; // pre-13 firmware or ECP restricted — can't poll
      const state = appState(probe.text);
      if (state === null || state === 'inactive') return;
      await sleep(CLOSE_POLL_MS);
    }
    log(`Sideload[Close]: channel still running after ${CLOSE_SETTLE_TIMEOUT_MS}ms — uploading anyway`);
  } catch (e) {
    log(`Sideload[Close]: ${e instanceof Error ? e.message : String(e)} — uploading anyway`);
  }
}

/** The device already has this exact build and did not launch it — launch it over ECP. */
async function launchDev(t: SideloadTransport, log: LogFn, why: string, launchPath = '/launch/dev'): Promise<SideloadResult> {
  log(`Sideload: ${why} — relaunching the installed channel (${launchPath}) instead of reinstalling.`);
  const r = await t.ecpPost(launchPath);
  const ok = r.statusCode >= 200 && r.statusCode < 300;
  log(ok ? `Sideload[Launch]: status=${r.statusCode} ok` : `Sideload[Launch]: status=${r.statusCode} body=${snippet(r.text)}`);
  if (ok) return { success: true, message: 'Same build already installed — channel relaunched on the device.' };
  return {
    success: false,
    error: `The device already has this build but could not relaunch it (launch/dev → HTTP ${r.statusCode}). Open the channel from the home screen, or delete it and sideload again.`
  };
}

export async function runSideloadChain(t: SideloadTransport, opts: SideloadChainOpts): Promise<SideloadResult> {
  const { files, extraFields = [], cleanInstall = false, log = () => undefined, sleep = defaultSleep, launchPath = '/launch/dev' } = opts;
  const postWith = (submit: string) => t.postInstall([{ name: 'mysubmit', value: submit }, ...extraFields], files);
  const postDelete = () =>
    t.postInstall(
      [
        { name: 'mysubmit', value: 'Delete' },
        { name: 'archive', value: ';' }
      ],
      []
    );

  // One place to see EXACTLY what the device replied. Success stays terse; anything unexpected
  // dumps the (whitespace-collapsed, truncated) body so a "didn't reload" report is diagnosable.
  const logResp = (tag: string, sc: number, text: string, ok: boolean) => {
    log(ok ? `Sideload[${tag}]: status=${sc} ok` : `Sideload[${tag}]: status=${sc} body=${snippet(text)}`);
  };

  const deleteThenInstall = async (why: string): Promise<SideloadResult> => {
    log(`Sideload: ${why} — Delete then Install (this resets the dev channel's registry).`);
    try {
      const del = await postDelete();
      logResp('Delete', del.statusCode, del.text, del.statusCode >= 200 && del.statusCode < 300);
    } catch (e) {
      log(`Sideload: Delete before reinstall failed (continuing to Install): ${e instanceof Error ? e.message : String(e)}`);
    }
    const inst = await postWith('Install');
    if (inst.statusCode === 401) {
      logResp('Install(after Delete)', inst.statusCode, inst.text, false);
      return AUTH_FAIL;
    }
    const parsed = parsePluginInstallResponse(inst.text);
    const emptyOk = inst.statusCode >= 200 && inst.statusCode < 300 && !isFailureBody(inst.text) && !inst.text.trim();
    logResp('Install(after Delete)', inst.statusCode, inst.text, parsed.success || emptyOk);
    if (parsed.success) return { success: true, message: 'Channel reinstalled on the device.' };
    if (emptyOk) return { success: true, message: 'Channel reinstalled. Verifying on device…' };
    return parsed;
  };

  // 0) Explicit clean install — the only path that deletes.
  if (cleanInstall) return deleteThenInstall('clean install requested');

  // 1) Close the running channel so the upload launches a fresh process.
  await closeDevChannel(t, log, sleep);

  // 2) Replace — atomic, launches the channel on current firmware.
  let { statusCode, text } = await postWith('Replace');
  if (statusCode === 401) {
    logResp('Replace', statusCode, text, false);
    return AUTH_FAIL;
  }

  // 3) Identical build: nothing launched — relaunch what is installed.
  const replaceIdentical = isIdenticalBuildReply(text);
  let parsed = parsePluginInstallResponse(text);
  logResp('Replace', statusCode, text, !replaceIdentical && parsed.success);
  if (replaceIdentical) return launchDev(t, log, 'device reported an identical build', launchPath);

  // 4) Unrecognized Replace body (older firmware) — retry Install.
  if (!parsed.success && !parsed.authFailed && !isFailureBody(text)) {
    const retry = await postWith('Install');
    if (retry.statusCode === 401) {
      logResp('Install', retry.statusCode, retry.text, false);
      return AUTH_FAIL;
    }
    const retryIdentical = isIdenticalBuildReply(retry.text);
    const retryParsed = parsePluginInstallResponse(retry.text);
    logResp('Install', retry.statusCode, retry.text, !retryIdentical && retryParsed.success);
    statusCode = retry.statusCode;
    text = retry.text;
    if (retryIdentical) return launchDev(t, log, 'device reported an identical build', launchPath);
    parsed = retryParsed;
  }

  if (parsed.success) return parsed;

  // 5) The device frequently drops the connection right after a successful install (it is busy
  //    launching the channel), leaving an empty 2xx body — treat as success.
  if (statusCode >= 200 && statusCode < 300 && !isFailureBody(text) && !text.trim()) {
    return { success: true, message: 'Channel uploaded. Verifying on device…' };
  }

  // 6) A genuine device-reported failure (compile/install error) — surface it as-is.
  if (isFailureBody(text)) {
    log(`Sideload: device reported a failure (status=${statusCode}).`);
    return parsed;
  }

  // 7) Neither Replace nor Install clearly landed. Surface it; never fall back to a Delete here —
  //    that wiped the installed channel's registry on every unclear reply.
  log(`Sideload: Replace and Install did not clearly succeed (status=${statusCode}); leaving the installed channel alone.`);
  return parsed;
}
