import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFileSync } from 'child_process';
import { parseArgs } from 'util';
import { createCdp } from './cdp';
import { ALL_CHECKS } from './checks/index';
import { reindex, writeReport } from './report';
import { createScreencastRecorder, type ScreencastRecorder } from './screencast';
import { createTarget } from './target';
import type { Cdp, CdpPage, CheckDef, CheckResult, Ctx, Need, Outcome, Platform, Report, RunOptions, Target } from './types';

const APP_DIR = path.resolve(__dirname, '..', '..');
const REPO_ROOT = path.resolve(APP_DIR, '..', '..');
const DEFAULT_MAC_APP = '/Applications/Roku Dev Studio.app';
const RUNNING_MSG =
  'Roku Dev Studio is running; pass --quit-running to quit it first (the single-instance lock is per userData and --user-data-dir is ignored)';

const USAGE = `Usage: npm run release:check -- [flags]

Tests a PACKAGED Roku Dev Studio build on one platform and writes reports/<platform>/<runId>/{report.json,summary.md,run.log}.
Open reports/index.html (double-click works) to browse every run by platform with its screenshots, screencast and logs.

  --platform mac|win|linux    (default mac)
  --artifact <path>           REQUIRED unless --gates-only. mac .app/.dmg (default ${DEFAULT_MAC_APP} if present),
                              win Setup*.exe/Portable*.exe or an unpacked app dir, linux .deb/.AppImage or an unpacked app dir
  --artifact-source <text>    recorded verbatim (default mac-local | unknown)
  --vm <utm name>             start a UTM guest and target it over SSH (win/linux; ssh user rds)
  --host [user@]ip            already-running guest (win/linux; default user rds)
                              win/linux with neither --vm nor --host = this machine (e.g. a GitHub Actions runner)
  --ssh-key <path>            (default ~/.ssh/rds-vm)
  --port <n>                  CDP port (default 9222)
  --only C-01,G-02            run only these check ids
  --skip C-05,...             skip these check ids
  --report-dir <dir>          (default apps/roku-dev-studio/reports)
  --keep                      leave the app running afterwards
  --quit-running              quit an already-running instance first
  --gates-only                build-time gates only; never launches the app
  --no-record                 skip the CDP screencast of the main window (<runDir>/screencast/frames.json) and the
                              ffmpeg desktop recording (<runDir>/desktop.mkv; win/linux targets with ffmpeg installed)
  --seed-settings / --no-seed-settings
                              before launch, write <userData>/settings/app-settings.json {debugLoggingEnabled:true, networkInspectorEnabled:false}
                              (default: on for win/linux; always off — and refused — on your own Mac)
  --roku <ip>                 reachable Roku for device-tagged checks
  --json                      print report.json to stdout at the end
  --reindex                   only rebuild <report-dir>/index.html + index.js (and each run's report.js / screencast/frames.js)
                              from the runs on disk; no target, no checks
  --help

Exit codes: 0 all green · 1 a check failed · 2 harness error (target/launch/CDP) or bad usage · 130 interrupted (SIGINT).`;

function parseCli(argv: string[]): RunOptions {
  let values: Record<string, string | boolean | undefined>;
  try {
    values = parseArgs({
      args: argv,
      strict: true,
      allowPositionals: false,
      allowNegative: true,
      options: {
        platform: { type: 'string', default: 'mac' },
        artifact: { type: 'string' },
        'artifact-source': { type: 'string' },
        vm: { type: 'string' },
        host: { type: 'string' },
        'ssh-key': { type: 'string', default: path.join(os.homedir(), '.ssh', 'rds-vm') },
        port: { type: 'string', default: '9222' },
        only: { type: 'string' },
        skip: { type: 'string' },
        'report-dir': { type: 'string', default: path.join(APP_DIR, 'reports') },
        keep: { type: 'boolean', default: false },
        'quit-running': { type: 'boolean', default: false },
        'gates-only': { type: 'boolean', default: false },
        record: { type: 'boolean', default: true },
        'seed-settings': { type: 'boolean' },
        roku: { type: 'string' },
        json: { type: 'boolean', default: false },
        reindex: { type: 'boolean', default: false },
        help: { type: 'boolean', default: false },
      },
    }).values;
  } catch (e) {
    console.error(`${(e as Error).message}\n\n${USAGE}`);
    process.exit(2);
  }
  if (values.help) {
    console.log(USAGE);
    process.exit(0);
  }
  const platform = values.platform as string;
  if (!['mac', 'win', 'linux'].includes(platform)) {
    console.error(`--platform must be mac|win|linux, got ${platform}\n\n${USAGE}`);
    process.exit(2);
  }
  const port = Number(values.port);
  if (!Number.isInteger(port) || port <= 0) {
    console.error(`--port must be a positive integer, got ${String(values.port)}\n\n${USAGE}`);
    process.exit(2);
  }
  // --platform mac is always this Mac (createTarget rejects mac over SSH), i.e. the user's real settings.
  if (platform === 'mac' && values['seed-settings'] === true) {
    console.error(`--seed-settings on --platform mac: refusing to overwrite your own settings (${DEFAULT_MAC_APP} shares your userData)\n\n${USAGE}`);
    process.exit(2);
  }
  const ids = (v: unknown): string[] => (typeof v === 'string' ? v.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) : []);
  const artifact = (values.artifact as string | undefined) ?? (platform === 'mac' && fs.existsSync(DEFAULT_MAC_APP) ? DEFAULT_MAC_APP : null);
  const opts: RunOptions = {
    platform: platform as Platform,
    artifact: artifact ? path.resolve(artifact) : null,
    artifactSource: (values['artifact-source'] as string | undefined) ?? (artifact === DEFAULT_MAC_APP ? 'mac-local' : 'unknown'),
    vm: (values.vm as string | undefined) ?? null,
    host: (values.host as string | undefined) ?? null,
    sshKey: (values['ssh-key'] as string | undefined) ?? null,
    cdpPort: port,
    only: values.only ? ids(values.only) : null,
    skip: ids(values.skip),
    reportDir: path.resolve(values['report-dir'] as string),
    keep: values.keep as boolean,
    quitRunning: values['quit-running'] as boolean,
    gatesOnly: values['gates-only'] as boolean,
    seedSettings: (values['seed-settings'] as boolean | undefined) ?? platform !== 'mac',
    record: values.record as boolean,
    rokuIp: (values.roku as string | undefined) ?? null,
    json: values.json as boolean,
    reindex: values.reindex as boolean,
  };
  if (opts.reindex) return opts;
  const known = new Set(ALL_CHECKS.map((c) => c.id));
  const bad = [...(opts.only ?? []), ...opts.skip].filter((id) => !known.has(id));
  if (bad.length) {
    console.error(`unknown check id(s): ${bad.join(', ')}; known: ${[...known].join(', ')}\n\n${USAGE}`);
    process.exit(2);
  }
  if (!selectChecks(opts).length) {
    console.error(`no checks selected for --platform ${platform} with the given --only/--skip\n\n${USAGE}`);
    process.exit(2);
  }
  return opts;
}

const toError = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));

function git(args: string[]): string | null {
  try {
    return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function sha256(file: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function unmetNeed(need: Need, opts: RunOptions, cdpUp: boolean): string | null {
  switch (need) {
    case 'repo':
      return fs.existsSync(path.join(APP_DIR, 'scripts', 'build', 'transpile-renderer.ts')) ? null : 'repo checkout not found (scripts/build/transpile-renderer.ts missing)';
    case 'app-running':
    case 'cdp':
      if (opts.gatesOnly) return '--gates-only: the app was not launched';
      return cdpUp ? null : 'app/CDP not up (harness error earlier in this run)';
    case 'roku':
      return opts.rokuIp ? null : 'no --roku <ip> given';
    case 'unpacked-artifact':
      return null;
  }
}

function selectChecks(opts: RunOptions): CheckDef[] {
  return ALL_CHECKS.filter(
    (c) => c.platforms.includes(opts.platform) && (!opts.only || opts.only.includes(c.id)) && !opts.skip.includes(c.id),
  );
}

async function main(): Promise<number> {
  const opts = parseCli(process.argv.slice(2));
  if (opts.reindex) {
    const { runs, platforms } = reindex(opts.reportDir);
    console.log(`reindexed ${runs} run(s) across ${platforms.length} platform(s) [${platforms.join(', ')}] → ${path.join(opts.reportDir, 'index.html')}`);
    return 0;
  }
  const runId = `${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}-${crypto.randomBytes(2).toString('hex')}`;
  const runDir = path.join(opts.reportDir, opts.platform, runId);
  fs.mkdirSync(runDir, { recursive: true });
  const runLog = path.join(runDir, 'run.log');
  const log = (m: string): void => {
    const line = `[${new Date().toISOString()}] ${m}`;
    console.log(line);
    fs.appendFileSync(runLog, line + '\n');
  };
  const startedAt = new Date().toISOString();
  const argvText = process.argv.slice(2).map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ');
  log(`release-check ${runId} · platform ${opts.platform} · ${opts.gatesOnly ? 'gates only' : 'full run'} · runDir ${runDir}`);
  log(`argv: ${argvText}`);

  const results: CheckResult[] = [];
  // Paths inside runDir are recorded relative to it so a downloaded report stays portable.
  const files: Report['files'] = { runLog: 'run.log', appLog: null, chromiumLog: null, screencast: null, desktopVideo: null };
  const artifact: Ctx['artifact'] = { path: opts.artifact, sha256: null, source: opts.artifactSource };
  let target: Target | null = null;
  let cdp: Cdp | null = null;
  let screencast: { page: CdpPage; rec: ScreencastRecorder } | null = null;
  let exePath: string | null = null;
  let version: string | null = null;
  let launched = false;
  let video: { startedAt: string } | null = null;
  let closeForward: () => Promise<void> = async () => {};
  let harnessError: Error | null = null;
  let stage = 'init';
  let failedStage = stage;

  let finishing: Promise<number> | null = null;
  const finish = (): Promise<number> =>
    (finishing ??= (async () => {
      if (screencast) {
        const { page, rec } = screencast;
        screencast = null;
        await page.close().catch((e: Error) => log(`screencast stop failed: ${e.message}`));
        const { frames, framesJson, capped } = rec.finish(
          results.map((r) => ({ id: r.id, status: r.status, start: Date.parse(r.started_at), end: Date.parse(r.started_at) + r.duration_ms })),
        );
        files.screencast = framesJson ? path.relative(runDir, framesJson).split(path.sep).join('/') : null;
        log(`screencast: ${frames} frame(s)${capped ? ' (capped)' : ''}${files.screencast ? ` → ${files.screencast}` : ''}`);
      }
      if (launched && target) {
        for (const [key, remote] of [['appLog', target.paths.appLog], ['chromiumLog', target.paths.chromiumLog]] as const) {
          try {
            const text = await target.readFile(remote);
            if (text !== null) {
              const name = `${key === 'appLog' ? 'app' : 'chromium'}.log`;
              fs.writeFileSync(path.join(runDir, name), text);
              files[key] = name;
            } else log(`${key}: ${remote} not present on target`);
          } catch (e) {
            log(`${key}: read failed: ${(e as Error).message}`);
          }
        }
        await closeForward().catch((e: Error) => log(`port forward close failed: ${e.message}`));
        if (opts.keep) log('--keep: leaving the app running');
        else await target.stop(8000).catch((e: Error) => log(`stop failed: ${e.message}`));
      }
      // After stop() so the quit is on tape.
      if (video && target) {
        const local = path.join(runDir, 'desktop.mkv');
        try {
          if (await target.stopDesktopRecording(local)) {
            files.desktopVideo = { path: 'desktop.mkv', startedAt: video.startedAt };
            log(`desktop video → desktop.mkv (${fs.statSync(local).size} bytes, started ${video.startedAt})`);
          } else log('desktop video: nothing was recorded');
        } catch (e) {
          log(`desktop video not collected: ${toError(e).message}`);
        }
      }
      if (harnessError) {
        results.push({
          id: 'HARNESS',
          title: `Harness error during ${failedStage}`,
          how: 'build-time',
          severity: 'blocker',
          status: 'fail',
          reason: harnessError.message,
          evidence: { stage: failedStage, command: argvText, stack: (harnessError.stack ?? '').slice(0, 4096) },
          fidelity: target?.fidelity ?? 'native',
          started_at: startedAt,
          duration_ms: 0,
        });
      }
      const summary: Report['summary'] = { pass: 0, fail: 0, skip: 0, untestable: 0, exitCode: 0 };
      for (const r of results) summary[r.status]++;
      summary.exitCode = harnessError ? 2 : summary.fail ? 1 : 0;
      const report: Report = {
        schema: 'rds-release-check/1',
        runId,
        startedAt,
        finishedAt: new Date().toISOString(),
        platform: opts.platform,
        target: {
          kind: target?.kind ?? (opts.vm || opts.host ? 'ssh' : `local-${opts.platform}`),
          description: target?.describe() ?? '(target not created)',
          fidelity: target?.fidelity ?? 'native',
        },
        artifact,
        app: { exePath, version },
        host: { os: `${os.type()} ${os.release()}`, arch: os.arch(), node: process.version },
        git: { commit: git(['rev-parse', 'HEAD']), dirty: (() => { const s = git(['status', '--porcelain']); return s === null ? null : s.length > 0; })() },
        summary,
        results,
        files,
      };
      const { jsonPath, mdPath } = writeReport(report, runDir);
      log(`${summary.pass} pass · ${summary.fail} fail · ${summary.skip} skip · ${summary.untestable} untestable → exit ${summary.exitCode}`);
      log(`report: ${jsonPath}\nsummary: ${mdPath}`);
      if (opts.json) console.log(JSON.stringify(report, null, 2));
      return summary.exitCode;
    })());

  process.once('SIGINT', () => {
    if (!harnessError) failedStage = stage;
    harnessError ??= new Error(`interrupted (SIGINT) during ${stage}`);
    log(harnessError.message);
    void finish().then(() => process.exit(130));
  });

  const fail = (e: unknown): void => {
    if (!harnessError) failedStage = stage;
    harnessError ??= toError(e);
    log(`harness error during ${stage}: ${toError(e).message}`);
  };

  try {
    stage = 'createTarget';
    target = await createTarget(opts, log);
    log(`target: ${target.describe()}`);
  } catch (e) {
    fail(e);
    return finish();
  }

  // Install/launch failures must not hide the build-time gates: fall through with cdp null so C-* skip.
  try {
    if (opts.gatesOnly) {
      // G-03 reads native modules out of the installed .app; a local mac install() is path resolution only.
      if (opts.artifact && target.kind === 'local-mac') {
        stage = 'install';
        exePath = (await target.install(opts.artifact)).exePath;
        artifact.sha256 = sha256(fs.statSync(opts.artifact).isDirectory() ? exePath : opts.artifact);
        try {
          version = execFileSync('defaults', ['read', path.resolve(exePath, '../../Info.plist'), 'CFBundleShortVersionString'], { encoding: 'utf8' }).trim();
        } catch (e) {
          log(`app version unavailable: ${toError(e).message}`);
        }
      }
    } else {
      if (!opts.artifact) throw new Error('--artifact <path> is required unless --gates-only');
      stage = 'isAppRunning';
      if (await target.isAppRunning()) {
        if (!opts.quitRunning) throw new Error(RUNNING_MSG);
        log('app is running; --quit-running given, quitting it');
        stage = 'stop-running';
        await target.stop(10_000);
      }
      stage = 'install';
      exePath = (await target.install(opts.artifact)).exePath;
      artifact.sha256 = sha256(fs.statSync(opts.artifact).isDirectory() ? exePath : opts.artifact);
      log(`installed → ${exePath} (sha256 ${artifact.sha256.slice(0, 12)}…)`);

      if (opts.seedSettings) {
        stage = 'seedSettings';
        const seed = { debugLoggingEnabled: true, networkInspectorEnabled: false };
        const remote = [target.paths.userData, 'settings', 'app-settings.json'].join(target.platform === 'win' ? '\\' : '/');
        const tmp = path.join(os.tmpdir(), `rds-seed-${process.pid}.json`);
        fs.writeFileSync(tmp, JSON.stringify(seed, null, 2) + '\n');
        try {
          await target.putFile(tmp, remote);
        } finally {
          fs.rmSync(tmp, { force: true });
        }
        log(`seeded ${remote} ← ${JSON.stringify(seed)}`);
      } else log('settings not seeded (--no-seed-settings or local-mac)');

      if (opts.record) {
        stage = 'desktopRecording';
        try {
          video = await target.startDesktopRecording();
          log(video ? `desktop recording started at ${video.startedAt}` : 'desktop recording unavailable on this target');
        } catch (e) {
          log(`desktop recording not started: ${toError(e).message}`);
        }
      }

      stage = 'launch';
      const args = [`--remote-debugging-port=${opts.cdpPort}`, '--enable-logging', `--log-file=${target.paths.chromiumLog}`];
      if (opts.artifact.endsWith('.AppImage')) args.push('--no-sandbox');
      const { pid } = await target.launch(exePath, args);
      launched = true;
      log(`launched pid ${pid ?? '(unknown; will rely on CDP)'} with ${args.join(' ')}`);

      stage = 'forwardPort';
      closeForward = await target.forwardPort(opts.cdpPort);
      stage = 'cdp.waitUntilUp';
      const c = createCdp(opts.cdpPort);
      await c.waitUntilUp(30_000);
      cdp = c;
      log(`CDP up on 127.0.0.1:${opts.cdpPort}: ${JSON.stringify(await c.version())}`);

      stage = 'app.version';
      try {
        const page = await c.page(/index\.html/);
        version = await page.evaluate<string>('window.roku.getAppInfo().then((i) => String(i.version))').finally(() => page.close());
        log(`app version ${version}`);
      } catch (e) {
        log(`app version unavailable: ${toError(e).message}`);
      }

      if (opts.record) {
        // A failed recording is lost visibility, never a failed run.
        try {
          const rec = createScreencastRecorder(path.join(runDir, 'screencast'));
          const page = await c.page(/index\.html/);
          await page.startScreencast(rec.onFrame);
          screencast = { page, rec };
          log('screencast recording main window → screencast/');
        } catch (e) {
          log(`screencast not started: ${toError(e).message}`);
        }
      }
    }
  } catch (e) {
    fail(e);
  }

  try {
    stage = 'checks';
    const ctx: Ctx = {
      opts,
      platform: opts.platform,
      appDir: APP_DIR,
      repoRoot: REPO_ROOT,
      runId,
      startedAt,
      runDir,
      target,
      cdp,
      artifact,
      exePath,
      log,
      saveFile(name, data) {
        fs.writeFileSync(path.join(runDir, name), data);
        return name.split(path.sep).join('/');
      },
    };
    const checks = selectChecks(opts);
    log(`running ${checks.length} check(s): ${checks.map((c) => c.id).join(', ')}`);
    for (const def of checks) {
      const startedMs = Date.now();
      const started_at = new Date().toISOString();
      let out: Outcome;
      const unmet = def.needs.map((n) => unmetNeed(n, opts, cdp !== null)).find((r) => r !== null);
      if (unmet) out = { status: 'skip', reason: unmet };
      else {
        try {
          out = await def.run(ctx);
        } catch (e) {
          const err = toError(e);
          out = { status: 'fail', reason: err.message, evidence: { stack: (err.stack ?? '').slice(0, 4096) } };
        }
      }
      const result: CheckResult = {
        id: def.id,
        title: def.title,
        how: def.how,
        severity: def.severity,
        status: out.status,
        reason: out.reason,
        evidence: out.evidence ?? {},
        fidelity: out.fidelity ?? target.fidelity,
        started_at,
        duration_ms: Date.now() - startedMs,
      };
      results.push(result);
      log(`${def.id} ${result.status.toUpperCase().padEnd(10)} ${def.title}${result.reason ? ` — ${result.reason}` : ''} (${result.duration_ms} ms)`);
    }
    stage = 'teardown';
  } catch (e) {
    fail(e);
  }
  return finish();
}

main().then(
  (code) => {
    process.exitCode = code;
    // Let stdout drain (--json to a pipe); the unref'd timer only fires if a stray handle keeps the loop alive.
    setTimeout(() => process.exit(code), 5000).unref();
  },
  (e) => {
    console.error(`harness crashed: ${toError(e).stack}`);
    process.exitCode = 2;
  },
);
