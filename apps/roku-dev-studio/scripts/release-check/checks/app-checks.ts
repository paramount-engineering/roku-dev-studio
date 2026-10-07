import { setTimeout as sleep } from 'timers/promises';
import type { CdpPage, CheckDef, Ctx, Evidence, Outcome } from '../types';

const MAIN_PAGE = /renderer\/index\.html|index\.html$/;
const MODULE_ERR_RE =
  /Failed to resolve module specifier|Failed to fetch dynamically imported module|does not provide an export named|ERR_FILE_NOT_FOUND|Preload failed/;
const SECOND_INSTANCE_MSG = 'Another instance of Roku Dev Studio is already running';

/** Every JS expression evaluated in the renderer; exported so a scratch script can syntax-check them with `new Function`. */
export const EXPR = {
  bridgeReady: "typeof window.roku==='object' && typeof window.rdsShell==='object' && document.readyState==='complete'",
  appBooted:
    "typeof window.roku==='object' && typeof window.rdsShell==='object' && document.readyState==='complete' && (document.querySelector('#global-modals-root')?.childElementCount??0)>0",
  platformClass: "document.body.classList.contains('platform-'+window.rdsShell?.platform)",
  noShellWarning: "document.querySelector('#titlebarShellWarning')===null",
  globalModalsMounted: "(document.querySelector('#global-modals-root')?.childElementCount??0)>0",
  deviceCountText: "(document.querySelector('#localDeviceCount')?.textContent||'').trim().length>0",
  sidebarCollapsed: "document.body.classList.contains('sidebar-collapsed')",
  sidebarCollapsedIs: (v: boolean): string => `document.body.classList.contains('sidebar-collapsed')===${v}`,
  welcomeTileVisible: "((document.querySelector('.welcome-features .welcome-feature')?.getBoundingClientRect().width)??0)>0",
  welcomeModalOpen: "!!document.querySelector('.welcome-detail-overlay.is-open .welcome-detail-modal')",
  welcomeModalGone: "document.querySelector('.welcome-detail-overlay')===null",
  moduleResources: "performance.getEntriesByType('resource').filter(e=>/\\/dist\\/.*\\.js$/.test(e.name)).length",
  openAuxWindows: '(window.roku.openSettings(), window.rdsShell.showAboutDialog(), true)',
  closeWindow: 'window.close()',
  alive: '[1+1, document.hasFocus()]'
} as const;

const clip = (arr: string[]): string[] => arr.slice(0, 20).map((s) => s.slice(0, 2000));

function firstFalse(asserts: Record<string, boolean | null>): string | null {
  for (const [k, v] of Object.entries(asserts)) if (v === false) return k;
  return null;
}

async function shot(ctx: Ctx, page: CdpPage, name: string, ev: Evidence): Promise<void> {
  try {
    ev.screenshot = ctx.saveFile(`${name}.png`, await page.screenshotPng());
  } catch (e) {
    ev.screenshotError = (e as Error).message;
  }
}

const moduleFailure = (col: ReturnType<CdpPage['collected']>): string | undefined =>
  [...col.exceptions, ...col.errors].find((e) => MODULE_ERR_RE.test(e));

/** Poll `expression` across the reload (the context is destroyed mid-way); give up early once a module-resolution failure is on record — the renderer will never boot. */
async function waitForBoot(page: CdpPage, expression: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      if ((await page.evaluate<unknown>(expression)) === true) return true;
    } catch {
      /* context not ready yet */
    }
    if (moduleFailure(page.collected()) || Date.now() >= deadline) return false;
    await sleep(250);
  }
}

function needCdp(ctx: Ctx): NonNullable<Ctx['cdp']> {
  if (!ctx.cdp) throw new Error('ctx.cdp is null although the check needs cdp');
  return ctx.cdp;
}

type Body = (ctx: Ctx, ev: Evidence, s: { page?: CdpPage }) => Promise<Outcome>;

function check(def: Omit<CheckDef, 'run'>, body: Body): CheckDef {
  return {
    ...def,
    async run(ctx) {
      const ev: Evidence = {};
      const s: { page?: CdpPage } = {};
      try {
        return await body(ctx, ev, s);
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        if (s.page) await shot(ctx, s.page, def.id, ev);
        return { status: 'fail', reason: err.message, evidence: { ...ev, stack: (err.stack ?? '').slice(0, 4096) } };
      } finally {
        await s.page?.close().catch(() => {});
      }
    }
  };
}

const c01 = check(
  {
    id: 'C-01',
    title: 'Renderer module graph + preload bridge load',
    how: 'cdp',
    severity: 'blocker',
    platforms: ['mac', 'win', 'linux'],
    needs: ['app-running', 'cdp']
  },
  async (ctx, ev, s) => {
    const page = await needCdp(ctx).page(MAIN_PAGE);
    s.page = page;
    ev.url = page.url;
    await page.startCollecting();
    await page.send('Page.reload', { ignoreCache: true });
    await sleep(2000);
    const asserts: Record<string, boolean | null> = {};
    ev.asserts = asserts;
    // Headless/emulated guests boot the renderer several times slower than a native desktop.
    // A cold-booted headless guest has been measured at 59 s; leave headroom.
    const bootMs = ctx.target.fidelity === 'native' ? 15000 : 90000;
    ev.bootTimeoutMs = bootMs;
    const bootStarted = Date.now();
    asserts.bridgeReady = await waitForBoot(page, EXPR.appBooted, bootMs);
    ev.bootMs = Date.now() - bootStarted;

    const col = page.collected();
    ev.exceptions = clip(col.exceptions);
    ev.errors = clip(col.errors);
    ev.dialogs = clip(col.dialogs);
    ev.moduleResources = await page.evaluate<number>(EXPR.moduleResources);
    asserts.noExceptions = col.exceptions.length === 0;
    const moduleError = moduleFailure(col);
    asserts.noModuleErrors = !moduleError;
    asserts.noDialogs = col.dialogs.length === 0;
    if (!asserts.bridgeReady || moduleError) {
      // A renderer that never booted has nothing to click; report the root cause, not the first dead button.
      await shot(ctx, page, 'C-01', ev);
      const cause = moduleError ?? col.exceptions[0] ?? `preload bridge / global modals not ready within ${bootMs} ms`;
      return {
        status: 'fail',
        reason: `renderer did not boot: ${cause.slice(0, 300)}`,
        evidence: { ...ev, expected: 'window.roku + window.rdsShell present, #global-modals-root populated, no module-resolution errors', actual: cause, command: EXPR.appBooted }
      };
    }
    asserts.platformClass = await page.evaluate<boolean>(EXPR.platformClass);
    ev.rdsShellPlatform = await page.evaluate<unknown>('window.rdsShell?.platform');
    asserts.noShellWarning = await page.evaluate<boolean>(EXPR.noShellWarning);
    asserts.globalModalsMounted = await page.evaluate<boolean>(EXPR.globalModalsMounted);
    asserts.deviceCountText = await page.evaluate<boolean>(EXPR.deviceCountText);

    const collapsed = await page.evaluate<boolean>(EXPR.sidebarCollapsed);
    ev.sidebarInitiallyCollapsed = collapsed;
    await page.click('#titlebarSidebarToggle');
    asserts.sidebarToggles = await page.waitFor(EXPR.sidebarCollapsedIs(!collapsed), 5000);
    await page.click('#titlebarSidebarToggle');
    asserts.sidebarRestores = await page.waitFor(EXPR.sidebarCollapsedIs(collapsed), 5000);

    const tileVisible = await page.evaluate<boolean>(EXPR.welcomeTileVisible);
    ev.welcomeTileVisible = tileVisible;
    if (tileVisible) {
      await page.click('.welcome-features .welcome-feature');
      asserts.welcomeModalOpens = await page.waitFor(EXPR.welcomeModalOpen, 5000);
      await sleep(700); // let the 560 ms open flip finish so the close button sits at its final rect
      await page.click('.welcome-detail-close');
      asserts.welcomeModalCloses = await page.waitFor(EXPR.welcomeModalGone, 5000);
    } else {
      // A device tab is active (auto-connect): the welcome panel is hidden, so the tile flow is not applicable.
      asserts.welcomeModalOpens = null;
      asserts.welcomeModalCloses = null;
      ev.welcomeModalSkipped = 'welcome panel not visible (a device tab is active)';
    }

    await shot(ctx, page, 'C-01', ev);
    const failed = firstFalse(asserts);
    if (!failed) return { status: 'pass', evidence: ev };
    const exprFor: Record<string, string> = {
      sidebarToggles: EXPR.sidebarCollapsedIs(!collapsed),
      sidebarRestores: EXPR.sidebarCollapsedIs(collapsed),
      welcomeModalOpens: EXPR.welcomeModalOpen,
      welcomeModalCloses: EXPR.welcomeModalGone,
      noExceptions: 'collected Runtime.exceptionThrown === 0 (see exceptions)',
      noModuleErrors: `no collected error matches ${MODULE_ERR_RE.source} (see errors)`,
      noDialogs: 'collected Page.javascriptDialogOpening === 0 (see dialogs)'
    };
    const expr = exprFor[failed] ?? (EXPR as Record<string, unknown>)[failed];
    const detail = col.exceptions[0] ? ` — ${col.exceptions[0].slice(0, 200)}` : '';
    return { status: 'fail', reason: `assertion failed: ${failed}${detail}`, evidence: { ...ev, expected: true, actual: false, command: String(expr) } };
  }
);

const c02 = check(
  {
    id: 'C-02',
    title: 'Aux windows load without exceptions',
    how: 'cdp',
    severity: 'major',
    platforms: ['mac', 'win', 'linux'],
    needs: ['app-running', 'cdp']
  },
  async (ctx, ev) => {
    const cdp = needCdp(ctx);
    const main = await cdp.page(MAIN_PAGE);
    ev.openedVia = EXPR.openAuxWindows;
    try {
      ev.openResult = await main.evaluate(EXPR.openAuxWindows).catch((e: Error) => `threw: ${e.message}`);
    } finally {
      await main.close().catch(() => {});
    }

    const wanted: Array<{ name: string; match: RegExp }> = [
      { name: 'settings', match: /settings\.html/ },
      { name: 'about', match: /about\.html/ }
    ];
    const deadline = Date.now() + 10000;
    let pending = [...wanted];
    let targetsSeen: string[] = [];
    while (pending.length && Date.now() < deadline) {
      const targets = await cdp.targets();
      targetsSeen = targets.map((t) => `${t.type} ${t.url}`);
      const urls = targets.filter((t) => t.type === 'page').map((t) => t.url);
      pending = pending.filter((w) => !urls.some((u) => w.match.test(u)));
      if (pending.length) await sleep(250);
    }

    const windows: Evidence[] = [];
    let firstFailure: string | null = null;
    for (const w of wanted) {
      if (pending.includes(w)) {
        windows.push({ name: w.name, found: false });
        firstFailure ??= `${w.name}.html target did not appear within 10 s`;
        ev.expected = wanted.map((x) => x.match.source);
        ev.targetsSeen = clip(targetsSeen);
        continue;
      }
      const page = await cdp.page(w.match);
      const entry: Evidence = { name: w.name, url: page.url, found: true };
      try {
        await page.startCollecting();
        await sleep(3000);
        const col = page.collected();
        entry.title = await page.evaluate<string>('document.title').catch(() => null);
        entry.exceptions = clip(col.exceptions);
        entry.errors = clip(col.errors);
        const moduleErrors = [...col.exceptions, ...col.errors].filter((e) => MODULE_ERR_RE.test(e));
        await shot(ctx, page, `C-02-${w.name}`, entry);
        if (col.exceptions.length || moduleErrors.length) {
          const cause = moduleErrors[0] ?? col.exceptions[0];
          firstFailure ??= `${w.name}.html: ${col.exceptions.length} exception(s), ${moduleErrors.length} module-resolution error(s) — ${cause.slice(0, 200)}`;
          ev.screenshot ??= entry.screenshot;
        }
        await page.evaluate(EXPR.closeWindow).catch(() => {});
      } finally {
        await page.close().catch(() => {});
      }
      windows.push(entry);
    }
    ev.windows = windows;
    return firstFailure ? { status: 'fail', reason: firstFailure, evidence: ev } : { status: 'pass', evidence: ev };
  }
);

const c03 = check(
  {
    id: 'C-03',
    title: 'Remote debugging port honored by the packaged binary',
    how: 'ssh-cli',
    severity: 'blocker',
    platforms: ['mac', 'win', 'linux'],
    needs: ['app-running', 'cdp']
  },
  async (ctx, ev) => {
    const v = await needCdp(ctx).version();
    ev.version = { Browser: v.Browser, 'Protocol-Version': v['Protocol-Version'] };
    const sep = ctx.platform === 'win' ? '\\' : '/';
    const file = `${ctx.target.paths.userData}${sep}DevToolsActivePort`;
    const raw = await ctx.target.readFile(file);
    const expected = String(ctx.opts.cdpPort);
    const actual = raw?.split(/\r?\n/)[0]?.trim() ?? null;
    ev.devToolsActivePort = { file, expected, actual };
    if (raw === null) return { status: 'fail', reason: `${file} does not exist`, evidence: ev };
    if (actual !== expected) return { status: 'fail', reason: `DevToolsActivePort is ${actual}, expected ${expected}`, evidence: ev };
    return { status: 'pass', evidence: ev };
  }
);

const LOWERCASE_SIBLING: Record<Ctx['platform'], string> = {
  mac: '$HOME/Library/Application Support/roku-dev-studio',
  linux: '$HOME/.config/roku-dev-studio',
  win: '$env:APPDATA\\roku-dev-studio'
};

/** Prints `missing`, or the newest mtime under `dir` (epoch seconds on mac/linux, ISO-8601 on Windows). */
function newestMtimeCmd(platform: Ctx['platform'], dir: string): string {
  if (platform === 'win') {
    return `if (-not (Test-Path -LiteralPath "${dir}")) { 'missing' } else { $m = (Get-ChildItem -LiteralPath "${dir}" -Recurse -Force -ErrorAction SilentlyContinue | Measure-Object LastWriteTimeUtc -Maximum).Maximum; if (-not $m) { $m = (Get-Item -LiteralPath "${dir}").LastWriteTimeUtc }; $m.ToUniversalTime().ToString('o') }`;
  }
  const stat = platform === 'mac' ? 'stat -f %m' : 'stat -c %Y';
  return `d="${dir}"; [ -d "$d" ] || { echo missing; exit 0; }; find "$d" -exec ${stat} {} + | sort -n | tail -1`;
}

const c04 = check(
  {
    id: 'C-04',
    title: 'userData folder is the product name',
    how: 'ssh-cli',
    severity: 'major',
    platforms: ['mac', 'win', 'linux'],
    needs: ['app-running']
  },
  async (ctx, ev) => {
    const sep = ctx.platform === 'win' ? '\\' : '/';
    const userData = ctx.target.paths.userData;
    const settingsFile = `${userData}${sep}settings${sep}app-settings.json`;
    ev.userDataPath = userData;
    ev.settingsFile = settingsFile;
    const raw = await ctx.target.readFile(settingsFile);
    if (raw === null) return { status: 'fail', reason: `${settingsFile} does not exist`, evidence: ev };
    let keys: string[];
    try {
      keys = Object.keys(JSON.parse(raw) as object);
    } catch (e) {
      ev.settingsExcerpt = raw.slice(0, 4000);
      return { status: 'fail', reason: `app-settings.json is not valid JSON: ${(e as Error).message}`, evidence: ev };
    }
    ev.settingsKeys = keys.length;

    // app-settings.json may have been pre-seeded by the harness; the bridge descriptor is written by the app
    // itself on every launch (main.ts → startMcpBridge, unconditional), so it proves the APP used this userData.
    ev.seeded = ctx.opts.seedSettings;
    const bridgeFile = `${userData}${sep}mcp-bridge.json`;
    ev.bridgeFile = bridgeFile;
    const bridge = await ctx.target.readFile(bridgeFile);
    if (bridge === null) return { status: 'fail', reason: `${bridgeFile} does not exist (the app never wrote into this userData)`, evidence: ev };
    let bridgeStartedAt: string | undefined;
    try {
      bridgeStartedAt = (JSON.parse(bridge) as { startedAt?: string }).startedAt;
    } catch {
      /* reported below as unreadable */
    }
    ev.bridgeStartedAt = bridgeStartedAt ?? null;
    ev.runStartedAt = ctx.startedAt;
    if (!bridgeStartedAt || Date.parse(bridgeStartedAt) < Date.parse(ctx.startedAt)) {
      return { status: 'fail', reason: `mcp-bridge.json was not written by this run (startedAt ${bridgeStartedAt ?? 'unreadable'})`, evidence: ev };
    }

    const dir = LOWERCASE_SIBLING[ctx.platform];
    const cmd = newestMtimeCmd(ctx.platform, dir);
    const r = await ctx.target.exec(cmd, { timeoutMs: 15000 });
    const out = r.stdout.trim();
    ev.lowercaseSibling = { dir, command: cmd, code: r.code, stdout: out, stderr: r.stderr.slice(0, 4000) };
    if (out === 'missing') {
      ev.lowercaseSiblingExists = false;
      return { status: 'pass', evidence: ev };
    }
    const newest = /^\d+$/.test(out) ? Number(out) * 1000 : Date.parse(out);
    if (r.code !== 0 || Number.isNaN(newest)) {
      return { status: 'fail', reason: `sibling probe failed (exit ${r.code}): ${out || r.stderr.slice(0, 200)}`, evidence: ev };
    }
    ev.lowercaseSiblingExists = true;
    ev.lowercaseSiblingNewestWrite = new Date(newest).toISOString();
    ev.runStartedAt = ctx.startedAt;
    if (newest >= Date.parse(ctx.startedAt)) {
      return { status: 'fail', reason: 'this run wrote into the lowercase roku-dev-studio userData sibling', evidence: ev };
    }
    return {
      status: 'pass',
      reason: `stale lowercase sibling from an older build (last written ${ev.lowercaseSiblingNewestWrite}); not touched by this run`,
      evidence: ev
    };
  }
);

const c05 = check(
  {
    id: 'C-05',
    title: 'Single-instance lock: second launch exits and focuses the first',
    how: 'ssh-cli',
    severity: 'major',
    platforms: ['mac', 'win', 'linux'],
    needs: ['app-running', 'cdp']
  },
  async (ctx, ev, s) => {
    if (!ctx.exePath) return { status: 'skip', reason: 'no exePath (app was not installed by this run)', evidence: ev };
    const secondMs = ctx.target.fidelity === 'native' ? 5000 : 20000;
    ev.secondInstanceTimeoutMs = secondMs;
    const second = await ctx.target.launchSecondInstance(ctx.exePath, [], secondMs);
    ev.secondInstance = { exePath: ctx.exePath, exited: second.exited, code: second.code, stderr: second.stderr.slice(0, 4000) };
    if (!second.exited) return { status: 'fail', reason: `second instance did not exit within ${secondMs / 1000} s`, evidence: ev };
    if (second.code !== null && second.code !== 0) {
      return { status: 'fail', reason: `second instance exited with code ${second.code}, expected 0`, evidence: ev };
    }
    if (second.code === null) ev.exitCodeUnavailable = true;
    if (second.stderr.trim() === '') ev.stderrUnavailable = true;
    else if (!second.stderr.includes(SECOND_INSTANCE_MSG)) {
      return { status: 'fail', reason: `second instance stderr lacks "${SECOND_INSTANCE_MSG}"`, evidence: ev };
    }

    const page = await needCdp(ctx).page(MAIN_PAGE);
    s.page = page;
    const [two, focused] = await page.evaluate<[number, boolean]>(EXPR.alive);
    ev.firstInstanceCdpAlive = two === 2;
    ev.mainWindowHasFocus = focused;
    ev.appRunning = await ctx.target.isAppRunning();
    if (two !== 2) return { status: 'fail', reason: 'first instance stopped answering CDP after the second launch', evidence: ev };
    if (!ev.appRunning) return { status: 'fail', reason: 'target.isAppRunning() is false after the second launch', evidence: ev };
    const weak = [ev.exitCodeUnavailable && 'exit code unavailable', ev.stderrUnavailable && 'stderr unavailable'].filter(Boolean).join(', ');
    return {
      status: 'pass',
      reason: weak ? `weak: ${weak}; verified only via exited + first instance still answering CDP` : undefined,
      evidence: ev
    };
  }
);

const EXPR_DISCOVERY = {
  countText: "(document.querySelector('#localDeviceCount')?.textContent||'').trim()",
  cardIps: "[...new Set([...document.querySelectorAll('.device-card')].flatMap(c => (c.textContent||'').match(/\\b\\d{1,3}(?:\\.\\d{1,3}){3}\\b/g) || []))]",
  scanning: "!!document.querySelector('#scanBtn.scanning')"
} as const;

const c50 = check(
  {
    id: 'C-50',
    title: 'Device discovery (SSDP scan) finds the --roku device',
    how: 'cdp',
    severity: 'major',
    platforms: ['mac', 'win', 'linux'],
    needs: ['app-running', 'cdp', 'roku']
  },
  async (ctx, ev, s) => {
    const ip = ctx.opts.rokuIp as string;
    const page = await needCdp(ctx).page(MAIN_PAGE);
    s.page = page;
    const windowMs = ctx.target.fidelity === 'native' ? 30000 : 60000;
    ev.expected = ip;
    ev.windowMs = windowMs;
    const found = async (): Promise<boolean> => ((await page.evaluate<string[]>(EXPR_DISCOVERY.cardIps)) ?? []).includes(ip);
    const waitFound = async (ms: number): Promise<boolean> => {
      const deadline = Date.now() + ms;
      while (Date.now() < deadline) {
        if (await found()) return true;
        await sleep(1000);
      }
      return found();
    };
    // The app scans on its own at startup; give that a chance before forcing a rescan.
    ev.foundByStartupScan = await waitFound(windowMs / 2);
    if (!ev.foundByStartupScan) {
      await page.click('#scanBtn');
      ev.scanClicked = true;
      await page.waitFor(EXPR_DISCOVERY.scanning, 3000).catch(() => false);
      ev.foundAfterScanClick = await waitFound(windowMs);
    }
    ev.countText = await page.evaluate<string>(EXPR_DISCOVERY.countText);
    ev.cardIps = await page.evaluate<string[]>(EXPR_DISCOVERY.cardIps);
    ev.command = EXPR_DISCOVERY.cardIps;
    await shot(ctx, page, 'C-50', ev);
    if (ev.foundByStartupScan || ev.foundAfterScanClick) return { status: 'pass', evidence: ev };
    const others = (ev.cardIps as string[]).filter((x) => x !== ip);
    return {
      status: 'fail',
      reason: `SSDP scan did not find ${ip} within ${windowMs} ms (${ev.countText}; cards: ${others.join(', ') || 'none'}) — is the target on the Roku's LAN? a NAT/Shared VM network cannot see LAN multicast`,
      evidence: { ...ev, actual: ev.cardIps }
    };
  }
);

export const APP_CHECKS: CheckDef[] = [c01, c02, c03, c04, c05, c50];
