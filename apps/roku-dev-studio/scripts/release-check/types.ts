/**
 * Contract for the release-check harness (scripts/release-check/).
 *
 * A run = one platform × one artifact. `run.ts` resolves a Target (this Mac, or a UTM/SSH guest),
 * runs every applicable CheckDef, and writes `reports/<platform>/<runId>/report.json` + `summary.md`
 * — the JSON is the artifact an AI agent analyzes; every failing check must carry enough evidence
 * (expected/actual, log excerpts, screenshot path, the exact command) to diagnose without a rerun.
 *
 * IDs follow .discussion-docs/cross-platform-release-verification-plan.md: C-* common, M-* mac,
 * W-* windows, L-* linux, G-* build-time gates (the plan's "Build-time gates on the Mac" table).
 */

export type Platform = 'mac' | 'win' | 'linux';
export type How = 'build-time' | 'cdp' | 'ssh-cli' | 'manual';
export type Status = 'pass' | 'fail' | 'skip' | 'untestable';
export type Severity = 'blocker' | 'major' | 'minor';
/** native = real OS on real arch; emulated = x64 exe under Windows-on-ARM; headless = xvfb, no desktop session. */
export type Fidelity = 'native' | 'emulated' | 'headless';

/** Free-form JSON. Conventions: `expected`, `actual`, `command`, `stdout`, `stderr`, `logExcerpt`, `screenshot` (path in runDir). */
export type Evidence = Record<string, unknown>;

/** What a check needs before it can run; unmet → status 'skip' with the reason filled in by run.ts. */
export type Need = 'repo' | 'app-running' | 'cdp' | 'unpacked-artifact' | 'roku';

export interface Outcome {
  status: Status;
  reason?: string;
  evidence?: Evidence;
  fidelity?: Fidelity;
}

export interface CheckResult extends Required<Pick<Outcome, 'status' | 'evidence' | 'fidelity'>> {
  id: string;
  title: string;
  how: How;
  severity: Severity;
  reason?: string;
  started_at: string;
  duration_ms: number;
}

export interface CheckDef {
  id: string;
  title: string;
  how: How;
  severity: Severity;
  platforms: Platform[];
  needs: Need[];
  run(ctx: Ctx): Promise<Outcome>;
}

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Where the app runs. This machine (mac / win / linux — e.g. a GitHub Actions runner) or an SSH-reachable guest (optionally started via utmctl). */
export interface Target {
  readonly kind: 'local-mac' | 'local-win' | 'local-linux' | 'ssh';
  readonly platform: Platform;
  readonly fidelity: Fidelity;
  /** Remote-side paths, in the guest's own syntax (PowerShell-expandable on Windows). */
  readonly paths: { userData: string; appLog: string; chromiumLog: string };
  describe(): string;
  /** Run a shell command on the target (bash/zsh locally and on Linux; PowerShell on Windows). */
  exec(cmd: string, opts?: { timeoutMs?: number }): Promise<ExecResult>;
  putFile(localPath: string, remotePath: string): Promise<void>;
  /** Read a remote text file; resolves to null if it does not exist. */
  readFile(remotePath: string): Promise<string | null>;
  /** True if any instance of the app is running on the target. */
  isAppRunning(): Promise<boolean>;
  /** Install/stage the artifact and return the launchable executable path. Mac: a `.app` is used as-is. */
  install(artifactPath: string): Promise<{ exePath: string }>;
  /** Launch with extra Chromium/app args; must return once the process exists (not once CDP is up). */
  launch(exePath: string, args: string[]): Promise<{ pid: number | null }>;
  /** Launch a second instance (single-instance-lock probe); resolves with its exit code once it exits or the timeout passes. */
  launchSecondInstance(exePath: string, args: string[], timeoutMs: number): Promise<{ exited: boolean; code: number | null; stderr: string }>;
  /** Make the guest's CDP port reachable at 127.0.0.1:<port> on this Mac; returns a closer. Local: no-op. */
  forwardPort(port: number): Promise<() => Promise<void>>;
  /** Copy a file from the target to this Mac (binary-safe). */
  pullFile(remotePath: string, localPath: string): Promise<void>;
  /**
   * Start an ffmpeg recording of the target's desktop (the display the app will be launched on) before
   * launch(). Resolves with the UTC start instant, or null when the target cannot record (no ffmpeg, no
   * display, or the user's own Mac) — recording is best-effort and must never fail a run.
   */
  startDesktopRecording(): Promise<{ startedAt: string } | null>;
  /** Stop the recording started above and pull it to `localPath`; resolves false if nothing was recorded. */
  stopDesktopRecording(localPath: string): Promise<boolean>;
  /** Quit the app; escalate to kill after `graceMs`. */
  stop(graceMs: number): Promise<void>;
}

export interface CdpTargetInfo {
  type: string;
  title: string;
  url: string;
  webSocketDebuggerUrl: string;
}

export interface Collected {
  exceptions: string[];
  /** Log.entryAdded with level 'error' + console.error calls, as text. */
  errors: string[];
  /** Page.javascriptDialogOpening messages (auto-accepted so the renderer never blocks). */
  dialogs: string[];
}

export interface CdpPage {
  readonly url: string;
  send<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T>;
  /** Runtime.evaluate with awaitPromise + returnByValue; throws on exceptionDetails. */
  evaluate<T = unknown>(expression: string): Promise<T>;
  /** Real mouse click at the element's center via Input.dispatchMouseEvent; throws if the selector matches nothing. */
  click(selector: string): Promise<void>;
  /** Poll `expression` (must evaluate to boolean) until true or timeout; resolves the final value. */
  waitFor(expression: string, timeoutMs: number, intervalMs?: number): Promise<boolean>;
  screenshotPng(): Promise<Buffer>;
  /** Page.startScreencast (JPEG frames, ~2-4 fps); `onFrame` receives each decoded frame. Idempotent. */
  startScreencast(onFrame: (jpeg: Buffer, timestampMs: number) => void, opts?: { maxWidth?: number; everyNthFrame?: number }): Promise<void>;
  stopScreencast(): Promise<void>;
  /** Runtime.enable + Log.enable + Page.enable; start recording into collected(). Idempotent. */
  startCollecting(): Promise<void>;
  collected(): Collected;
  close(): Promise<void>;
}

export interface Cdp {
  readonly port: number;
  /** GET /json/version; throws if the endpoint is not up. */
  version(): Promise<Record<string, string>>;
  targets(): Promise<CdpTargetInfo[]>;
  /** Attach to the first page whose url (then title) matches; throws if none. */
  page(match: RegExp): Promise<CdpPage>;
  /** Poll /json/version until it answers or timeout. */
  waitUntilUp(timeoutMs: number): Promise<void>;
}

export interface RunOptions {
  platform: Platform;
  /** Path to the artifact: mac `.app` (or a dir containing one), win `Setup*.exe`/`Portable*.exe`, linux `.deb`/`.AppImage`. */
  artifact: string | null;
  /** Where the artifact came from — recorded verbatim (e.g. 'release-v1.3.0', 'ci-run-123', 'mac-local'). */
  artifactSource: string;
  /** UTM VM name (starts it and resolves the IP via utmctl) — implies an SSH target. */
  vm: string | null;
  /** user@host for an already-running guest. */
  host: string | null;
  sshKey: string | null;
  cdpPort: number;
  only: string[] | null;
  skip: string[];
  reportDir: string;
  /** Leave the app running after the checks. */
  keep: boolean;
  /** Quit an already-running instance of the app before launching (required on the Mac: the single-instance lock is per userData, and --user-data-dir is not honored). */
  quitRunning: boolean;
  /** Skip launching the app entirely; only build-time gates run. */
  gatesOnly: boolean;
  /**
   * Before the first launch, write `<userData>/settings/app-settings.json` with
   * `{ debugLoggingEnabled: true, networkInspectorEnabled: false }` so the run logs to the app log and
   * never binds the 0.0.0.0 MITM port (a firewall prompt on Windows). Default: on for every target
   * except the user's own Mac (`local-mac`), whose real settings must never be touched.
   */
  seedSettings: boolean;
  /** Record a CDP screencast of the main window into `<runDir>/screencast/` (frames + index.html player). Default on. */
  record: boolean;
  /** Reachable Roku IP for device-tagged checks; null → those checks 'skip'. */
  rokuIp: string | null;
  /** Print the report JSON to stdout at the end. */
  json: boolean;
  /** Only rebuild `<reportDir>/index.html` + `index.js` (and the per-run `report.js` / `screencast/frames.js` twins) from the runs on disk; no target, no checks. */
  reindex: boolean;
}

export interface Ctx {
  readonly opts: RunOptions;
  readonly platform: Platform;
  /** apps/roku-dev-studio */
  readonly appDir: string;
  readonly repoRoot: string;
  readonly runId: string;
  /** ISO timestamp taken before the app was launched; checks use it to tell this run's writes from older state. */
  readonly startedAt: string;
  /** reports/<platform>/<runId> — every file a check saves goes here. */
  readonly runDir: string;
  readonly target: Target;
  /** Attached once the app is up; null for gates-only runs. */
  readonly cdp: Cdp | null;
  readonly artifact: { path: string | null; sha256: string | null; source: string };
  /** Executable path returned by target.install(); null in gates-only runs. */
  readonly exePath: string | null;
  log(message: string): void;
  /** Persist a file into runDir; returns the path to record in evidence. */
  saveFile(name: string, data: Buffer | string): string;
}

export interface Report {
  schema: 'rds-release-check/1';
  runId: string;
  startedAt: string;
  finishedAt: string;
  platform: Platform;
  target: { kind: Target['kind']; description: string; fidelity: Fidelity };
  artifact: Ctx['artifact'];
  app: { exePath: string | null; version: string | null };
  host: { os: string; arch: string; node: string };
  git: { commit: string | null; dirty: boolean | null };
  summary: Record<Status, number> & { exitCode: number };
  results: CheckResult[];
  /**
   * All paths relative to runDir. `screencast` = the flipbook `index.html` when --record captured frames;
   * `desktopVideo` = the ffmpeg recording of the whole desktop plus its start instant (check `started_at` − `startedAt` = offset into the video).
   */
  files: {
    runLog: string;
    appLog: string | null;
    chromiumLog: string | null;
    screencast: string | null;
    desktopVideo: { path: string; startedAt: string } | null;
  };
}
