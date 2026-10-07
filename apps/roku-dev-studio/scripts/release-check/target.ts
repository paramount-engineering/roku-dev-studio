import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFile, spawn, type ChildProcess } from 'child_process';
import { setTimeout as sleep } from 'timers/promises';
import type { ExecResult, Fidelity, Platform, RunOptions, Target } from './types';

const APP = 'Roku Dev Studio';
const UTMCTL = '/Applications/UTM.app/Contents/MacOS/utmctl';
const SSH_OPTS = ['-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=10'];
const HOST_PLATFORM: Partial<Record<NodeJS.Platform, Platform>> = { darwin: 'mac', win32: 'win', linux: 'linux' };
// Both exclude the MCP-server instance of the same binary (…index.cjs) and Electron child processes (--type=).
const WIN_MAIN_PIDS =
  `Get-CimInstance Win32_Process -Filter "Name='${APP}.exe'" | Where-Object { $_.CommandLine -notmatch 'index\\.cjs|--type=' } | Select-Object -ExpandProperty ProcessId`;
const LINUX_MAIN_PIDS = `pgrep -fa '/roku-dev-studio( |$)' | grep -v -e index.cjs -e '--type=' | awk '{print $1}'`;
// Over SSH there is no desktop session; a scheduled task with an interactive principal runs on the logged-in user's desktop.
const WIN_TASK_PRINCIPAL = '(New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive)';
const WIN_FFMPEG = '(Get-Command ffmpeg -ErrorAction SilentlyContinue).Source';
// By name, not PID: the Chocolatey shim's PID is not ffmpeg.exe, and killing only the shim leaves the recorder running.
const WIN_STOP_FFMPEG = 'Get-Process ffmpeg -ErrorAction SilentlyContinue | Stop-Process -Force';
const WIN_VIDEO = '$env:USERPROFILE\\rds-desktop.mkv';
const XVFB_SIZE = '1600x1000';

type Log = (m: string) => void;
type Step = () => Promise<unknown>;

// Matroska stays readable after a hard kill (no trailer needed); mp4 would not. Windows can only stop ffmpeg by
// killing it, so flush a cluster every second — otherwise a short run's whole recording sits in ffmpeg's buffers.
const ffmpegArgs = (grab: string, input: string, size: string | null): string[] =>
  ['-y', '-loglevel', 'error', '-f', grab, ...(size ? ['-video_size', size] : []), '-framerate', '4', '-i', input,
    '-pix_fmt', 'yuv420p', '-f', 'matroska', '-cluster_time_limit', '1000', '-flush_packets', '1'];

function verifyVideo(localPath: string): boolean {
  const size = fs.existsSync(localPath) ? fs.statSync(localPath).size : 0;
  if (size === 0) throw new Error(`${localPath} is empty`);
  return true;
}

export async function createTarget(opts: RunOptions, log: Log): Promise<Target> {
  const platform = opts.platform;
  const remote = Boolean(opts.vm || opts.host);
  if (platform === 'mac') {
    if (remote) throw new Error('mac over SSH is out of scope: run --platform mac on this Mac without --vm/--host');
    if (process.platform !== 'darwin') throw new Error('--platform mac must run on a Mac');
    return new LocalMacTarget(log);
  }
  if (remote) return SshTarget.create(platform, opts, log);
  if (HOST_PLATFORM[process.platform] !== platform) {
    throw new Error(`--platform ${platform} needs --vm <utm-name> or --host [user@]ip (this host is ${process.platform}, not ${platform})`);
  }
  return platform === 'win' ? new LocalWinTarget(log) : new LocalLinuxTarget(log);
}

function run(file: string, args: string[], timeoutMs = 120_000): Promise<ExecResult> {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' }, (err, stdout, stderr) => {
      if (!err) return resolve({ code: 0, stdout, stderr });
      const { code, killed, message } = err as { code?: number | string; killed?: boolean; message: string };
      const note = killed ? `\n[timed out after ${timeoutMs} ms]` : typeof code === 'number' ? '' : `\n${message}`;
      resolve({ code: typeof code === 'number' ? code : -1, stdout, stderr: stderr + note });
    });
  });
}

const psArgs = (cmd: string): string[] => ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(cmd, 'utf16le').toString('base64')];

// Agent/MCP sessions export ELECTRON_RUN_AS_NODE; inherited, it turns the app binary into plain Node ("bad option: --remote-debugging-port").
function appEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

function spawnUntilExit(file: string, args: string[], timeoutMs: number, env?: NodeJS.ProcessEnv): Promise<{ exited: boolean; code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(file, args, { stdio: ['ignore', 'ignore', 'pipe'], env: { ...appEnv(), ...env } });
    let stderr = '';
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });
    const timer = setTimeout(() => { child.kill('SIGKILL'); resolve({ exited: false, code: null, stderr }); }, timeoutMs);
    child.on('close', (code) => { clearTimeout(timer); resolve({ exited: true, code, stderr }); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ exited: true, code: null, stderr: stderr + e.message }); });
  });
}

// The app's own stdout/stderr (main-process stacks, the single-instance message) share the chromium log so finish() collects them.
async function spawnDetached(file: string, args: string[], logPath: string, env?: NodeJS.ProcessEnv): Promise<number | null> {
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const fd = fs.openSync(logPath, 'a');
  try {
    const child = spawn(file, args, { detached: true, stdio: ['ignore', fd, fd], env: { ...appEnv(), ...env } });
    await new Promise<void>((res, rej) => { child.once('spawn', res); child.once('error', rej); });
    child.unref();
    return child.pid ?? null;
  } finally {
    fs.closeSync(fd);
  }
}

async function waitUntil(cond: () => Promise<boolean>, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  do {
    if (await cond()) return true;
    await sleep(500);
  } while (Date.now() < end);
  return false;
}

function parsePids(s: string): number[] {
  return s.split(/\s+/).map(Number).filter((n) => Number.isInteger(n) && n > 0);
}

async function pidsVia(t: Pick<Target, 'exec'>, cmd: string): Promise<number[]> {
  return parsePids((await t.exec(cmd)).stdout);
}

function killAll(pids: number[], sig: NodeJS.Signals): void {
  for (const pid of pids) {
    try { process.kill(pid, sig); } catch { /* already exited */ }
  }
}

// Run each escalation step, waiting graceMs after the first and 3 s after the rest for the app to disappear.
async function stopWith(t: Pick<Target, 'isAppRunning'>, graceMs: number, steps: Step[], where = ''): Promise<void> {
  const gone = () => t.isAppRunning().then((r) => !r);
  if (await gone()) return;
  for (const [i, step] of steps.entries()) {
    await step();
    if (await waitUntil(gone, i === 0 ? graceMs : 3000)) return;
  }
  throw new Error(`${APP} still running${where} after force kill`);
}

function winStopSteps(t: Pick<Target, 'exec'>, pids: () => Promise<number[]>): Step[] {
  return [
    async () => t.exec(`foreach ($id in ${(await pids()).join(',')}) { (Get-Process -Id $id -ErrorAction SilentlyContinue).CloseMainWindow() | Out-Null }`),
    async () => t.exec(`Stop-Process -Id ${(await pids()).join(',')} -Force -ErrorAction SilentlyContinue`),
  ];
}

function mustExist(exePath: string): string {
  if (!fs.existsSync(exePath)) throw new Error(`no executable at ${exePath}`);
  return exePath;
}

function singleApp(dir: string): string {
  const apps = fs.readdirSync(dir).filter((n) => n.endsWith('.app'));
  if (apps.length !== 1) throw new Error(`expected exactly one .app in ${dir}, found ${apps.length}`);
  return apps[0];
}

// Double-quote for bash / PowerShell while leaving `$HOME` / `$env:X` expandable on the guest.
const shq = (s: string): string => `"${s.replace(/(["\\`])/g, '\\$1')}"`;
const psq = (s: string): string => `"${s.replace(/["`]/g, '`$&')}"`;

// The X display the Linux targets run on — an Xvfb we start (and own) when headless, else the real one — plus the
// ffmpeg x11grab recording of it. Local and SSH Linux only differ in how they exec, so both delegate here.
class LinuxDesktop {
  display: string | null = null;
  private xvfbPid: number | null = null;
  private ffmpegPid: number | null = null;
  private outPath = '';

  constructor(
    private readonly t: Pick<Target, 'exec' | 'pullFile' | 'isAppRunning'>,
    private readonly headless: () => boolean,
    private readonly real: { display: string; prelude: string },
    private readonly log: Log,
  ) {}

  get recording(): boolean {
    return this.ffmpegPid !== null;
  }

  async ensure(): Promise<string> {
    if (this.display) return this.display;
    if (!this.headless()) return (this.display = this.real.display);
    const r = await this.t.exec(
      `command -v Xvfb >/dev/null || exit 3; d=99; [ -e /tmp/.X11-unix/X99 ] && d=98; nohup Xvfb :$d -screen 0 ${XVFB_SIZE}x24 -nolisten tcp </dev/null >/dev/null 2>&1 & echo "$d $!"`,
    );
    if (r.code === 3) throw new Error('Xvfb is not installed on the target (sudo apt-get install -y xvfb)');
    const [d, pid] = parsePids(r.stdout);
    if (r.code !== 0 || !d || !pid) throw new Error(`Xvfb start failed: ${r.stderr || r.stdout}`);
    if (!(await waitUntil(async () => (await this.t.exec(`[ -e /tmp/.X11-unix/X${d} ] && kill -0 ${pid}`)).code === 0, 10_000))) {
      throw new Error(`Xvfb :${d} did not come up within 10 s`);
    }
    this.xvfbPid = pid;
    this.display = `:${d}`;
    this.log(`Xvfb ${this.display} pid ${pid}`);
    return this.display;
  }

  // Shell prefix that puts a command on the display (the real one needs the session's Xauthority).
  prelude(): string {
    return this.headless() ? `export DISPLAY=${this.display}; ` : this.real.prelude;
  }

  async startRecording(outPath: string, logPath: string): Promise<{ startedAt: string } | null> {
    const display = await this.ensure();
    const args = ffmpegArgs('x11grab', display, this.headless() ? XVFB_SIZE : null);
    const startedAt = new Date().toISOString();
    const r = await this.t.exec(
      `command -v ffmpeg >/dev/null || exit 3; ${this.prelude()}nohup ffmpeg -nostdin ${args.map(shq).join(' ')} ${shq(outPath)} </dev/null >${shq(logPath)} 2>&1 & echo $!`,
    );
    if (r.code === 3) {
      this.log('desktop recording skipped: ffmpeg is not installed on the target');
      return null;
    }
    const pid = parsePids(r.stdout)[0];
    if (r.code !== 0 || !pid) throw new Error(`ffmpeg start failed: ${r.stderr || r.stdout}`);
    await sleep(1500);
    if ((await this.t.exec(`kill -0 ${pid}`)).code !== 0) {
      throw new Error(`ffmpeg exited immediately: ${(await this.t.exec(`cat ${shq(logPath)}`)).stdout.trim()}`);
    }
    this.ffmpegPid = pid;
    this.outPath = outPath;
    return { startedAt };
  }

  // SIGINT lets ffmpeg write the trailer; the Xvfb is released here only when stop() left it up for the recording.
  async stopRecording(localPath: string): Promise<boolean> {
    const pid = this.ffmpegPid;
    if (!pid) return false;
    this.ffmpegPid = null;
    const gone = async () => (await this.t.exec(`kill -0 ${pid}`)).code !== 0;
    try {
      await this.t.exec(`kill -INT ${pid}`);
      if (!(await waitUntil(gone, 8000))) {
        await this.t.exec(`kill -KILL ${pid}`);
        await waitUntil(gone, 3000);
      }
      await this.t.pullFile(this.outPath, localPath);
    } finally {
      if (!(await this.t.isAppRunning())) await this.stopXvfb();
    }
    return verifyVideo(localPath);
  }

  async stopXvfb(): Promise<void> {
    if (!this.xvfbPid) return;
    await this.t.exec(`kill -TERM ${this.xvfbPid}`);
    this.xvfbPid = null;
    this.display = null;
  }
}

abstract class LocalTarget implements Target {
  abstract readonly kind: Target['kind'];
  abstract readonly platform: Platform;
  abstract readonly fidelity: Fidelity;
  abstract readonly paths: Target['paths'];
  protected readonly tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rds-release-check-'));

  constructor(protected readonly log: Log) {}

  abstract exec(cmd: string, opts?: { timeoutMs?: number }): Promise<ExecResult>;
  abstract install(artifactPath: string): Promise<{ exePath: string }>;
  abstract isAppRunning(): Promise<boolean>;
  abstract stop(graceMs: number): Promise<void>;

  describe(): string {
    return `this machine (${os.hostname()}, ${process.platform} ${os.release()} ${process.arch}, ${this.fidelity})`;
  }

  async putFile(localPath: string, remotePath: string): Promise<void> {
    await fs.promises.mkdir(path.dirname(remotePath), { recursive: true });
    await fs.promises.copyFile(localPath, remotePath);
  }

  async pullFile(remotePath: string, localPath: string): Promise<void> {
    await fs.promises.mkdir(path.dirname(localPath), { recursive: true });
    await fs.promises.copyFile(remotePath, localPath);
  }

  async readFile(remotePath: string): Promise<string | null> {
    try {
      return await fs.promises.readFile(remotePath, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }

  async launch(exePath: string, args: string[]): Promise<{ pid: number | null }> {
    return { pid: await spawnDetached(exePath, args, this.paths.chromiumLog) };
  }

  launchSecondInstance(exePath: string, args: string[], timeoutMs: number) {
    return spawnUntilExit(exePath, args, timeoutMs);
  }

  async forwardPort(): Promise<() => Promise<void>> {
    return async () => {};
  }

  async startDesktopRecording(): Promise<{ startedAt: string } | null> {
    return null;
  }

  async stopDesktopRecording(_localPath: string): Promise<boolean> {
    return false;
  }
}

class LocalMacTarget extends LocalTarget {
  readonly kind = 'local-mac' as const;
  readonly platform = 'mac' as const;
  readonly fidelity = 'native' as const;
  readonly paths: Target['paths'];

  constructor(log: Log) {
    super(log);
    const userData = path.join(os.homedir(), 'Library/Application Support', APP);
    this.paths = { userData, appLog: path.join(userData, 'roku-dev-studio-debug.log'), chromiumLog: path.join(this.tmpDir, 'chromium.log') };
    log(`local mac target; scratch dir ${this.tmpDir}`);
  }

  describe(): string {
    return `this Mac (${os.hostname()}, darwin ${os.release()} ${process.arch})`;
  }

  exec(cmd: string, opts?: { timeoutMs?: number }): Promise<ExecResult> {
    return run('/bin/zsh', ['-lc', cmd], opts?.timeoutMs);
  }

  // Screen capture needs a TCC grant on the user's own Mac; the CDP flipbook covers it.
  async startDesktopRecording(): Promise<null> {
    this.log('desktop recording skipped on the local Mac (needs a Screen Recording permission grant)');
    return null;
  }

  // Excludes the same binary running as the MCP server for the user's AI clients (…/index.cjs).
  private async mainPids(): Promise<number[]> {
    const r = await run('pgrep', ['-fl', `${APP}.app/Contents/MacOS/${APP}`], 10_000);
    return r.stdout.split('\n').filter((l) => l.trim() && !l.includes('index.cjs')).map((l) => Number(l.split(' ')[0])).filter((n) => n > 0);
  }

  async isAppRunning(): Promise<boolean> {
    return (await this.mainPids()).length > 0;
  }

  async install(artifactPath: string): Promise<{ exePath: string }> {
    const artifact = path.resolve(artifactPath);
    let app = artifact;
    if (artifact.endsWith('.dmg')) app = await this.stageDmg(artifact);
    else if (!artifact.endsWith('.app')) app = path.join(artifact, singleApp(artifact));
    return { exePath: mustExist(path.join(app, 'Contents/MacOS', APP)) };
  }

  private async stageDmg(dmg: string): Promise<string> {
    const att = await run('hdiutil', ['attach', '-nobrowse', '-readonly', dmg]);
    const mount = att.stdout.split('\n').map((l) => l.split('\t').pop()?.trim() ?? '').find((f) => f.startsWith('/Volumes/'));
    if (att.code !== 0 || !mount) throw new Error(`hdiutil attach ${dmg} failed: ${att.stderr || att.stdout}`);
    try {
      const name = singleApp(mount);
      fs.mkdirSync(this.tmpDir, { recursive: true });
      const dest = path.join(this.tmpDir, name);
      const cp = await run('ditto', [path.join(mount, name), dest], 300_000);
      if (cp.code !== 0) throw new Error(`ditto failed: ${cp.stderr}`);
      this.log(`staged ${name} from ${dmg} → ${dest}`);
      return dest;
    } finally {
      await run('hdiutil', ['detach', mount]);
    }
  }

  stop(graceMs: number): Promise<void> {
    fs.rmSync(this.tmpDir, { recursive: true, force: true });
    const pids = () => this.mainPids();
    return stopWith(this, graceMs, [
      () => run('osascript', ['-e', `quit app "${APP}"`], 15_000),
      async () => killAll(await pids(), 'SIGTERM'),
      async () => killAll(await pids(), 'SIGKILL'),
    ]);
  }
}

class LocalWinTarget extends LocalTarget {
  readonly kind = 'local-win' as const;
  readonly platform = 'win' as const;
  readonly fidelity: Fidelity = process.arch === 'x64' ? 'native' : 'emulated';
  readonly paths: Target['paths'];
  private rec: { child: ChildProcess; out: string } | null = null;

  constructor(log: Log) {
    super(log);
    const userData = path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), APP);
    this.paths = { userData, appLog: path.join(userData, 'roku-dev-studio-debug.log'), chromiumLog: path.join(this.tmpDir, 'chromium.log') };
    log(`local windows target (${this.fidelity}); scratch dir ${this.tmpDir}`);
  }

  exec(cmd: string, opts?: { timeoutMs?: number }): Promise<ExecResult> {
    return run('powershell', psArgs(cmd), opts?.timeoutMs);
  }

  private mainPids(): Promise<number[]> {
    return pidsVia(this, WIN_MAIN_PIDS);
  }

  async isAppRunning(): Promise<boolean> {
    return (await this.mainPids()).length > 0;
  }

  async install(artifactPath: string): Promise<{ exePath: string }> {
    const artifact = path.resolve(artifactPath);
    const name = path.basename(artifact);
    if (fs.statSync(artifact).isDirectory()) return { exePath: mustExist(path.join(artifact, `${APP}.exe`)) };
    if (/portable.*\.exe$/i.test(name)) return { exePath: artifact };
    if (!/setup.*\.exe$/i.test(name)) throw new Error(`expected Setup*.exe, Portable*.exe or an unpacked dir containing ${APP}.exe, got ${artifact}`);
    const exePath = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Programs', APP, `${APP}.exe`);
    const inst = await this.exec(`Start-Process -FilePath ${psq(artifact)} -ArgumentList '/S' -Wait`, { timeoutMs: 600_000 });
    if (inst.code !== 0) throw new Error(`silent install of ${name} failed: ${inst.stderr || inst.stdout}`);
    if (!(await waitUntil(async () => fs.existsSync(exePath), 120_000))) throw new Error(`silent install left no ${exePath} within 120 s`);
    this.log(`installed ${name} → ${exePath}`);
    return { exePath };
  }

  stop(graceMs: number): Promise<void> {
    return stopWith(this, graceMs, winStopSteps(this, () => this.mainPids()));
  }

  async startDesktopRecording(): Promise<{ startedAt: string } | null> {
    const exe = (await this.exec(WIN_FFMPEG)).stdout.trim();
    if (!exe) {
      this.log('desktop recording skipped: ffmpeg is not on PATH');
      return null;
    }
    const out = path.join(this.tmpDir, 'desktop.mkv');
    const logPath = path.join(this.tmpDir, 'ffmpeg.log');
    const fd = fs.openSync(logPath, 'a');
    const startedAt = new Date().toISOString();
    let child: ChildProcess;
    try {
      child = spawn(exe, [...ffmpegArgs('gdigrab', 'desktop', null), out], { stdio: ['pipe', 'ignore', fd] });
      // A broken stdin pipe (ffmpeg died before our `q`) must log as a lost video, not crash the harness before writeReport.
      child.stdin?.on('error', () => {});
      await new Promise<void>((res, rej) => { child.once('spawn', res); child.once('error', rej); });
    } finally {
      fs.closeSync(fd);
    }
    await sleep(1500);
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`ffmpeg exited immediately: ${fs.readFileSync(logPath, 'utf8').trim()}`);
    }
    this.rec = { child, out };
    return { startedAt };
  }

  async stopDesktopRecording(localPath: string): Promise<boolean> {
    const rec = this.rec;
    if (!rec) return false;
    this.rec = null;
    const { child } = rec;
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise<void>((res) => child.once('exit', () => res()));
      child.stdin?.end('q\n');
      await Promise.race([exited, sleep(8000)]);
    }
    if (child.exitCode === null && child.signalCode === null) {
      await this.exec(WIN_STOP_FFMPEG);
      child.kill();
    }
    await this.pullFile(rec.out, localPath);
    return verifyVideo(localPath);
  }
}

class LocalLinuxTarget extends LocalTarget {
  readonly kind = 'local-linux' as const;
  readonly platform = 'linux' as const;
  readonly fidelity: Fidelity = process.env.XDG_SESSION_TYPE ? 'native' : 'headless';
  readonly paths: Target['paths'];
  private readonly desktop: LinuxDesktop;
  private groupPid: number | null = null;

  constructor(log: Log) {
    super(log);
    const userData = path.join(os.homedir(), '.config', APP);
    this.paths = { userData, appLog: path.join(userData, 'roku-dev-studio-debug.log'), chromiumLog: path.join(this.tmpDir, 'chromium.log') };
    this.desktop = new LinuxDesktop(this, () => !process.env.DISPLAY, { display: process.env.DISPLAY ?? ':0', prelude: '' }, log);
    log(`local linux target (${process.env.DISPLAY ? `DISPLAY ${process.env.DISPLAY}` : 'no DISPLAY; will start Xvfb'}); scratch dir ${this.tmpDir}`);
  }

  exec(cmd: string, opts?: { timeoutMs?: number }): Promise<ExecResult> {
    return run('/bin/bash', ['-lc', cmd], opts?.timeoutMs);
  }

  private mainPids(): Promise<number[]> {
    return pidsVia(this, LINUX_MAIN_PIDS);
  }

  async isAppRunning(): Promise<boolean> {
    return (await this.mainPids()).length > 0;
  }

  async install(artifactPath: string): Promise<{ exePath: string }> {
    const artifact = path.resolve(artifactPath);
    const name = path.basename(artifact);
    if (fs.statSync(artifact).isDirectory()) return { exePath: mustExist(path.join(artifact, 'roku-dev-studio')) };
    if (name.endsWith('.AppImage')) {
      fs.chmodSync(artifact, 0o755);
      return { exePath: artifact };
    }
    if (!name.endsWith('.deb')) throw new Error(`expected a .deb, .AppImage or an unpacked dir containing roku-dev-studio, got ${artifact}`);
    const inst = await this.exec(`sudo -n apt-get install -y ${shq(artifact)}`, { timeoutMs: 600_000 });
    if (inst.code !== 0) throw new Error(`apt-get install ${name} failed (needs passwordless sudo): ${inst.stderr || inst.stdout}`);
    this.log(`installed ${name}`);
    return { exePath: mustExist(`/opt/${APP}/roku-dev-studio`) };
  }

  async launch(exePath: string, args: string[]): Promise<{ pid: number | null }> {
    this.groupPid = await spawnDetached(exePath, args, this.paths.chromiumLog, { DISPLAY: await this.desktop.ensure() });
    return { pid: this.groupPid };
  }

  async launchSecondInstance(exePath: string, args: string[], timeoutMs: number) {
    return spawnUntilExit(exePath, args, timeoutMs, { DISPLAY: await this.desktop.ensure() });
  }

  startDesktopRecording(): Promise<{ startedAt: string } | null> {
    return this.desktop.startRecording(path.join(this.tmpDir, 'desktop.mkv'), path.join(this.tmpDir, 'ffmpeg.log'));
  }

  stopDesktopRecording(localPath: string): Promise<boolean> {
    return this.desktop.stopRecording(localPath);
  }

  async stop(graceMs: number): Promise<void> {
    const pids = () => this.mainPids();
    await stopWith(this, graceMs, [
      async () => killAll(await pids(), 'SIGTERM'),
      async () => killAll(await pids(), 'SIGKILL'),
      // Last resort: the detached launch is its own process group (app + its Electron children).
      async () => killAll(this.groupPid ? [-this.groupPid] : [], 'SIGKILL'),
    ]);
    if (!this.desktop.recording) await this.desktop.stopXvfb();
  }
}

class SshTarget implements Target {
  readonly kind = 'ssh' as const;
  fidelity: Fidelity;
  readonly paths: Target['paths'];
  private readonly desktop: LinuxDesktop;
  private winRecording = false;

  private constructor(
    readonly platform: 'win' | 'linux',
    private readonly user: string,
    private readonly host: string,
    private readonly key: string | null,
    private readonly vm: string | null,
    private readonly log: Log,
  ) {
    this.fidelity = platform === 'win' ? 'emulated' : 'native';
    this.paths = platform === 'win'
      ? { userData: `$env:APPDATA\\${APP}`, appLog: `$env:APPDATA\\${APP}\\roku-dev-studio-debug.log`, chromiumLog: '$env:USERPROFILE\\rds-chromium.log' }
      : { userData: `$HOME/.config/${APP}`, appLog: `$HOME/.config/${APP}/roku-dev-studio-debug.log`, chromiumLog: '$HOME/rds-chromium.log' };
    this.desktop = new LinuxDesktop(this, () => this.fidelity === 'headless', {
      display: ':0',
      prelude: 'export DISPLAY=:0 XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"; [ -f "$XDG_RUNTIME_DIR/gdm/Xauthority" ] && export XAUTHORITY="$XDG_RUNTIME_DIR/gdm/Xauthority"; ',
    }, log);
  }

  static async create(platform: 'win' | 'linux', opts: RunOptions, log: Log): Promise<SshTarget> {
    if (opts.sshKey && !fs.existsSync(opts.sshKey)) {
      throw new Error(`ssh key ${opts.sshKey} not found; pass --ssh-key <path> or create one: ssh-keygen -t ed25519 -f ${opts.sshKey}`);
    }
    let user = 'rds';
    let host: string;
    if (opts.host) {
      const at = opts.host.indexOf('@');
      if (at > 0) user = opts.host.slice(0, at);
      host = opts.host.slice(at + 1);
    } else {
      host = await startVm(opts.vm as string, log);
    }
    const t = new SshTarget(platform, user, host, opts.sshKey, opts.vm, log);
    log(`waiting for sshd on ${user}@${host}`);
    if (!(await waitUntil(async () => (await t.exec('exit 0', { timeoutMs: 20_000 })).code === 0, 60_000))) {
      throw new Error(`sshd on ${user}@${host} not reachable within 60 s: ${(await t.exec('exit 0')).stderr}`);
    }
    if (platform === 'linux' && !(await t.exec('[ -S /tmp/.X11-unix/X0 ] && echo X_OK')).stdout.includes('X_OK')) {
      t.fidelity = 'headless';
      log('no X display :0 in the guest; will start Xvfb (fidelity headless)');
    }
    if (platform === 'win') {
      const arch = (await t.exec('$env:PROCESSOR_ARCHITECTURE')).stdout.trim();
      t.fidelity = /ARM64/i.test(arch) ? 'emulated' : 'native';
      log(`guest arch ${arch || '(unknown)'} → fidelity ${t.fidelity}`);
    }
    return t;
  }

  describe(): string {
    return `${this.user}@${this.host} (${this.platform}${this.vm ? `, UTM vm ${this.vm}` : ''}, ${this.fidelity})`;
  }

  private sshArgs(): string[] {
    return [...(this.key ? ['-i', this.key] : []), ...SSH_OPTS];
  }

  private dest(): string {
    return `${this.user}@${this.host}`;
  }

  exec(cmd: string, opts?: { timeoutMs?: number }): Promise<ExecResult> {
    const remote = this.platform === 'win' ? `powershell ${psArgs(cmd).join(' ')}` : cmd;
    return run('ssh', [...this.sshArgs(), this.dest(), remote], opts?.timeoutMs);
  }

  private home(name: string): string {
    return this.platform === 'win' ? `$HOME\\${name}` : `$HOME/${name}`;
  }

  // scp cannot expand `$HOME`/`$env:X`, so land in the home dir and move with the guest shell.
  async putFile(localPath: string, remotePath: string): Promise<void> {
    const tmp = `rds-put-${process.pid}-${Date.now()}`;
    const cp = await run('scp', [...this.sshArgs(), localPath, `${this.dest()}:${tmp}`], 600_000);
    if (cp.code !== 0) throw new Error(`scp ${localPath} → ${this.host} failed: ${cp.stderr}`);
    const mv = await this.exec(this.platform === 'win'
      ? `New-Item -ItemType Directory -Force -Path (Split-Path -Parent ${psq(remotePath)}) | Out-Null; Move-Item -Force -LiteralPath ${psq(this.home(tmp))} -Destination ${psq(remotePath)}`
      : `mkdir -p "$(dirname ${shq(remotePath)})" && mv -f ${shq(this.home(tmp))} ${shq(remotePath)}`);
    if (mv.code !== 0) throw new Error(`move to ${remotePath} failed: ${mv.stderr || mv.stdout}`);
  }

  // Mirror of putFile: the guest shell expands the path and parks the file in the home dir, scp streams it back binary-safe.
  async pullFile(remotePath: string, localPath: string): Promise<void> {
    const tmp = `rds-pull-${process.pid}-${Date.now()}`;
    const mv = await this.exec(this.platform === 'win'
      ? `Move-Item -Force -LiteralPath ${psq(remotePath)} -Destination ${psq(this.home(tmp))}`
      : `mv -f ${shq(remotePath)} ${shq(this.home(tmp))}`);
    if (mv.code !== 0) throw new Error(`stage ${remotePath} for pull failed: ${mv.stderr || mv.stdout}`);
    fs.mkdirSync(path.dirname(localPath), { recursive: true });
    const cp = await run('scp', [...this.sshArgs(), `${this.dest()}:${tmp}`, localPath], 600_000);
    await this.exec(this.platform === 'win' ? `Remove-Item -Force -LiteralPath ${psq(this.home(tmp))}` : `rm -f ${shq(this.home(tmp))}`);
    if (cp.code !== 0) throw new Error(`scp ${this.host}:${remotePath} → ${localPath} failed: ${cp.stderr}`);
  }

  async readFile(remotePath: string): Promise<string | null> {
    const r = await this.exec(this.platform === 'win'
      ? `if (Test-Path -LiteralPath ${psq(remotePath)}) { Get-Content -Raw -LiteralPath ${psq(remotePath)} } else { exit 3 }`
      : `[ -e ${shq(remotePath)} ] || exit 3; cat ${shq(remotePath)}`);
    if (r.code === 3) return null;
    if (r.code !== 0) throw new Error(`read ${remotePath} failed (${r.code}): ${r.stderr}`);
    return r.stdout;
  }

  private mainPids(): Promise<number[]> {
    return pidsVia(this, this.platform === 'win' ? WIN_MAIN_PIDS : LINUX_MAIN_PIDS);
  }

  async isAppRunning(): Promise<boolean> {
    return (await this.mainPids()).length > 0;
  }

  async install(artifactPath: string): Promise<{ exePath: string }> {
    const name = path.basename(artifactPath);
    const staged = this.home(name);
    await this.putFile(artifactPath, staged);
    this.log(`copied ${name} to ${this.host}`);
    if (this.platform === 'win') {
      if (!/setup/i.test(name)) return { exePath: staged };
      const exePath = `$env:LOCALAPPDATA\\Programs\\${APP}\\${APP}.exe`;
      const inst = await this.exec(`Start-Process -FilePath ${psq(staged)} -ArgumentList '/S' -Wait; Test-Path -LiteralPath ${psq(exePath)}`, { timeoutMs: 600_000 });
      if (!inst.stdout.includes('True')) throw new Error(`silent install left no ${exePath}: ${inst.stderr || inst.stdout}`);
      return { exePath };
    }
    if (name.endsWith('.deb')) {
      const exePath = `/opt/${APP}/roku-dev-studio`;
      const inst = await this.exec(`sudo apt-get install -y ${shq(staged)} && test -x ${shq(exePath)}`, { timeoutMs: 600_000 });
      if (inst.code !== 0) throw new Error(`apt-get install ${name} failed (needs passwordless sudo): ${inst.stderr || inst.stdout}`);
      return { exePath };
    }
    const chmod = await this.exec(`chmod +x ${shq(staged)}`);
    if (chmod.code !== 0) throw new Error(`chmod +x ${staged} failed: ${chmod.stderr}`);
    return { exePath: staged };
  }

  private async linuxCmd(wrapper: string, exePath: string, args: string[]): Promise<string> {
    await this.desktop.ensure();
    return `${this.desktop.prelude()}${wrapper}${[exePath, ...args].map(shq).join(' ')}`;
  }

  // Register + start a task on the interactive desktop; `tail` runs afterwards and its stdout is returned.
  private winTask(name: string, exe: string, args: string, tail: string): Promise<ExecResult> {
    return this.exec([
      `$a = New-ScheduledTaskAction -Execute ${psq(exe)} -Argument ${psq(args)}`,
      `Register-ScheduledTask -TaskName ${name} -Action $a -Principal ${WIN_TASK_PRINCIPAL} -Force | Out-Null`,
      `Start-ScheduledTask -TaskName ${name}`,
      'Start-Sleep -Seconds 3',
      tail,
    ].join('; '));
  }

  async launch(exePath: string, args: string[]): Promise<{ pid: number | null }> {
    if (this.platform === 'win') {
      const r = await this.winTask('RDS', exePath, args.join(' '), WIN_MAIN_PIDS);
      if (r.code !== 0) throw new Error(`scheduled-task launch failed: ${r.stderr || r.stdout}`);
      return { pid: parsePids(r.stdout)[0] ?? null };
    }
    const r = await this.exec(`${await this.linuxCmd('nohup setsid ', exePath, args)} < /dev/null >> ${shq(this.paths.chromiumLog)} 2>&1 & echo $!`);
    if (r.code !== 0) throw new Error(`launch failed: ${r.stderr || r.stdout}`);
    return { pid: parsePids(r.stdout)[0] ?? null };
  }

  async launchSecondInstance(exePath: string, args: string[], timeoutMs: number) {
    if (this.platform === 'win') {
      const r = await this.exec([
        // PowerShell rejects an empty -ArgumentList, so only pass it when there are args.
        `$p = Start-Process -FilePath ${psq(exePath)}${args.length ? ` -ArgumentList ${psq(args.join(' '))}` : ''} -PassThru -RedirectStandardError "$env:TEMP\\rds-second.err" -RedirectStandardOutput "$env:TEMP\\rds-second.out"`,
        // Touching Handle before exit is what makes ExitCode readable on a -PassThru process.
        '$null = $p.Handle',
        `$exited = $p.WaitForExit(${timeoutMs})`,
        'if (-not $exited) { Stop-Process -Id $p.Id -Force }',
        '"__EXITED__$exited"',
        'if ($exited) { "__CODE__$($p.ExitCode)" }',
        'Get-Content -Raw -LiteralPath "$env:TEMP\\rds-second.err" -ErrorAction SilentlyContinue',
      ].join('; '), { timeoutMs: timeoutMs + 30_000 });
      const code = /__CODE__(-?\d+)/.exec(r.stdout);
      return {
        exited: /__EXITED__True/.test(r.stdout),
        code: code ? Number(code[1]) : null,
        stderr: r.stdout.split(/\r?\n/).filter((l) => !l.startsWith('__')).join('\n').trim() + r.stderr,
      };
    }
    const r = await this.exec(
      `${await this.linuxCmd(`timeout ${Math.ceil(timeoutMs / 1000)} `, exePath, args)} > /dev/null; echo "__CODE__$?"`,
      { timeoutMs: timeoutMs + 30_000 },
    );
    const code = Number(/__CODE__(\d+)/.exec(r.stdout)?.[1] ?? r.code);
    return { exited: code !== 124, code: code === 124 ? null : code, stderr: r.stderr };
  }

  async startDesktopRecording(): Promise<{ startedAt: string } | null> {
    if (this.platform === 'linux') return this.desktop.startRecording('$HOME/rds-desktop.mkv', '$HOME/rds-ffmpeg.log');
    const exe = (await this.exec(WIN_FFMPEG)).stdout.trim();
    if (!exe) {
      this.log('desktop recording skipped: ffmpeg is not on the guest PATH');
      return null;
    }
    const startedAt = new Date().toISOString();
    // A console app started by a scheduled task opens a Terminal window ON TOP of the app (it showed up in the video),
    // so run ffmpeg inside a hidden PowerShell; -EncodedCommand sidesteps three layers of quoting.
    const inner = `& '${exe}' ${ffmpegArgs('gdigrab', 'desktop', null).join(' ')} "${WIN_VIDEO}"`;
    const r = await this.winTask(
      'RDSREC',
      'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      `-NoProfile -WindowStyle Hidden -EncodedCommand ${Buffer.from(inner, 'utf16le').toString('base64')}`,
      '(Get-Process ffmpeg -ErrorAction SilentlyContinue | Measure-Object).Count',
    );
    if (r.code !== 0 || !parsePids(r.stdout).length) throw new Error(`ffmpeg did not start via scheduled task: ${r.stderr || r.stdout}`);
    this.winRecording = true;
    return { startedAt };
  }

  async stopDesktopRecording(localPath: string): Promise<boolean> {
    if (this.platform === 'linux') return this.desktop.stopRecording(localPath);
    if (!this.winRecording) return false;
    this.winRecording = false;
    await this.exec(`${WIN_STOP_FFMPEG}; Start-Sleep -Seconds 1`);
    await this.pullFile(WIN_VIDEO, localPath);
    return verifyVideo(localPath);
  }

  async forwardPort(port: number): Promise<() => Promise<void>> {
    const child = spawn('ssh', [...this.sshArgs(), '-N', '-o', 'ExitOnForwardFailure=yes', '-L', `${port}:127.0.0.1:${port}`, this.dest()], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    let exited = false;
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });
    child.on('exit', () => { exited = true; });
    child.on('error', (e) => { exited = true; stderr += e.message; });
    await sleep(1500);
    if (exited) throw new Error(`ssh -L ${port} to ${this.host} failed: ${stderr}`);
    this.log(`forwarding 127.0.0.1:${port} → ${this.host}:${port}`);
    return async () => { child.kill(); };
  }

  async stop(graceMs: number): Promise<void> {
    const pids = () => this.mainPids();
    const steps: Step[] = this.platform === 'win'
      ? winStopSteps(this, pids)
      : [async () => this.exec(`kill -TERM ${(await pids()).join(' ')}`), async () => this.exec(`kill -KILL ${(await pids()).join(' ')}`)];
    await stopWith(this, graceMs, steps, ` on ${this.host}`);
    if (!this.desktop.recording) await this.desktop.stopXvfb();
  }
}

async function startVm(vm: string, log: Log): Promise<string> {
  log(`utmctl start --hide ${vm}`);
  const start = await run(UTMCTL, ['start', '--hide', vm], 60_000);
  if (start.code !== 0 && !/already/i.test(start.stderr + start.stdout)) {
    throw new Error(`utmctl start ${vm} failed: ${start.stderr || start.stdout}\nRun "${UTMCTL} list" to see VM names, or pass --host user@ip for an already-running guest`);
  }
  // Every utmctl call raises the UTM window, so poll the host's vmnet DHCP leases (Shared network) and ask utmctl only every 15 s as a fallback.
  const deadline = Date.now() + 180_000;
  let ip: string | undefined;
  let lastUtm = 0;
  while (!ip && Date.now() < deadline) {
    ip = leaseIp(vm);
    if (!ip && Date.now() - lastUtm >= 15_000) {
      lastUtm = Date.now();
      const r = await run(UTMCTL, ['ip-address', vm], 15_000);
      ip = r.stdout.split('\n').map((s) => s.trim()).find((s) => /^\d+\.\d+\.\d+\.\d+$/.test(s));
    }
    if (!ip) await sleep(3000);
  }
  if (!ip) throw new Error(`no IPv4 for ${vm} within 180 s (no DHCP lease named "${vm}" in /var/db/dhcpd_leases and utmctl ip-address printed nothing) — is the guest hostname "${vm}"? pass --host user@ip`);
  log(`${vm} is at ${ip}`);
  return ip;
}

// macOS vmnet writes `{ name=<hostname> ip_address=... }` records; the guest hostname is the VM name in our seeds.
function leaseIp(hostname: string): string | undefined {
  let text: string;
  try {
    text = fs.readFileSync('/var/db/dhcpd_leases', 'utf8');
  } catch {
    return undefined;
  }
  let found: string | undefined;
  for (const block of text.split('}')) {
    if (!new RegExp(`\\bname=${hostname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(block)) continue;
    const m = /ip_address=(\d+\.\d+\.\d+\.\d+)/.exec(block);
    if (m) found = m[1];
  }
  return found;
}
