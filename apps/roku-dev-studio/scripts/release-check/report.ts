import * as fs from 'fs';
import * as path from 'path';
import type { CheckResult, Evidence, Platform, Report, Severity } from './types';
import { VIEWER_HTML } from './viewer';

const SEVERITY_ORDER: Record<Severity, number> = { blocker: 0, major: 1, minor: 2 };
const EXCERPT_CAP = 4096;
const CELL_CAP = 120;
const PLATFORMS: Platform[] = ['mac', 'win', 'linux'];

export function writeReport(report: Report, runDir: string): { jsonPath: string; mdPath: string } {
  fs.mkdirSync(runDir, { recursive: true });
  const json = JSON.stringify(report, null, 2) + '\n';
  const jsonPath = path.join(runDir, 'report.json');
  const mdPath = path.join(runDir, 'summary.md');
  fs.writeFileSync(jsonPath, json);
  fs.writeFileSync(mdPath, renderSummaryMarkdown(report, runDir));
  const reportDir = path.dirname(path.dirname(runDir));
  const latest = path.join(reportDir, report.platform, 'latest.json');
  fs.mkdirSync(path.dirname(latest), { recursive: true });
  fs.writeFileSync(latest, json);
  writeRunTwins(runDir);
  writeIndex(reportDir);
  return { jsonPath, mdPath };
}

/** Rebuild the root viewer (index.html + index.js) and backfill every run's script twins from what is on disk. */
export function reindex(reportDir: string): { runs: number; platforms: string[] } {
  let runs = 0;
  const platforms: string[] = [];
  for (const platform of PLATFORMS) {
    let n = 0;
    for (const runDir of runDirs(reportDir, platform)) {
      if (writeRunTwins(runDir)) n++;
    }
    if (n) {
      runs += n;
      platforms.push(platform);
    }
  }
  writeIndex(reportDir);
  return { runs, platforms };
}

/**
 * fetch() is blocked over file://, so the viewer loads data through <script> tags: report.js and
 * screencast/frames.js mirror the .json files (which agents keep reading) as window globals.
 */
function writeRunTwins(runDir: string): boolean {
  const reportJson = path.join(runDir, 'report.json');
  if (!fs.existsSync(reportJson)) return false;
  fs.writeFileSync(path.join(runDir, 'report.js'), `window.RDS_REPORT = ${fs.readFileSync(reportJson, 'utf8').trim()};\n`);
  const framesJson = path.join(runDir, 'screencast', 'frames.json');
  if (fs.existsSync(framesJson)) {
    fs.writeFileSync(path.join(runDir, 'screencast', 'frames.js'), `window.RDS_FRAMES = ${fs.readFileSync(framesJson, 'utf8').trim()};\n`);
  }
  return true;
}

function runDirs(reportDir: string, platform: Platform): string[] {
  const dir = path.join(reportDir, platform);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => path.join(dir, d.name));
}

function writeIndex(reportDir: string): void {
  const platforms: Record<string, unknown[]> = {};
  for (const platform of PLATFORMS) {
    const entries: { startedAt: string; [k: string]: unknown }[] = [];
    for (const runDir of runDirs(reportDir, platform)) {
      const file = path.join(runDir, 'report.json');
      if (!fs.existsSync(file)) continue;
      try {
        const r = JSON.parse(fs.readFileSync(file, 'utf8')) as Report;
        entries.push({
          runId: r.runId,
          startedAt: r.startedAt,
          finishedAt: r.finishedAt,
          summary: r.summary,
          exitCode: r.summary.exitCode,
          artifactSource: r.artifact.source,
          appVersion: r.app.version,
          fidelity: r.target.fidelity,
          dir: `${platform}/${path.basename(runDir)}`,
        });
      } catch (e) {
        console.warn(`reports index: skipping unreadable ${file}: ${(e as Error).message}`);
      }
    }
    if (entries.length) platforms[platform] = entries.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }
  const data = { generatedAt: new Date().toISOString(), platforms };
  fs.writeFileSync(path.join(reportDir, 'index.js'), `window.RDS_REPORTS = ${JSON.stringify(data)};\n`);
  fs.writeFileSync(path.join(reportDir, 'index.html'), VIEWER_HTML);
}

export function renderSummaryMarkdown(report: Report, runDir: string): string {
  const link = (p: string): string => {
    const rel = path.isAbsolute(p) ? path.relative(runDir, p) : p;
    return `[${rel}](${rel.split(path.sep).join('/')})`;
  };
  const isRunDirFile = (v: unknown): v is string =>
    typeof v === 'string' && (v.startsWith(runDir + path.sep) || (!path.isAbsolute(v) && !v.includes('\n') && /\.(png|log|txt|json)$/.test(v)));

  const out: string[] = [];
  const { summary: s, artifact: a } = report;
  out.push(`# Release check: ${report.platform} · ${report.runId}`, '');
  out.push(`- **Platform:** ${report.platform}`);
  out.push(`- **Target:** ${report.target.description} (${report.target.kind}, fidelity: ${report.target.fidelity})`);
  out.push(`- **Artifact:** ${a.path ? `\`${a.path}\`` : '(none)'} · sha256 ${a.sha256 ? `\`${a.sha256}\`` : 'n/a'} · source \`${a.source}\``);
  out.push(`- **App:** version ${report.app.version ?? 'unknown'}${report.app.exePath ? ` · \`${report.app.exePath}\`` : ''}`);
  out.push(`- **Git:** ${report.git.commit ? `\`${report.git.commit}\`` : 'unknown'}${report.git.dirty === null ? '' : report.git.dirty ? ' (dirty)' : ' (clean)'}`);
  out.push(`- **Host:** ${report.host.os} ${report.host.arch} · node ${report.host.node}`);
  out.push(`- **Run:** ${report.startedAt} → ${report.finishedAt} (${fmtMs(Date.parse(report.finishedAt) - Date.parse(report.startedAt))}) · exit code ${s.exitCode}`);
  out.push('');
  out.push(`**Results:** ${s.pass} pass · ${s.fail} fail · ${s.skip} skip · ${s.untestable} untestable`, '');

  const failures = report.results
    .filter((r) => r.status === 'fail')
    .sort((x, y) => SEVERITY_ORDER[x.severity] - SEVERITY_ORDER[y.severity]);
  out.push(`## Failures (${failures.length})`, '');
  if (failures.length === 0) out.push('None.', '');
  for (const r of failures) {
    out.push(`### ${r.id} ${r.title}`, '');
    out.push(`- **Severity:** ${r.severity} · **How:** ${r.how} · **Fidelity:** ${r.fidelity} · **Duration:** ${fmtMs(r.duration_ms)}`);
    out.push(`- **Reason:** ${r.reason ?? '(none given)'}`);
    const { expected, actual, command, ...rest } = r.evidence;
    if (expected !== undefined) out.push(`- **Expected:** ${inline(expected)}`);
    if (actual !== undefined) out.push(`- **Actual:** ${inline(actual)}`);
    if (command !== undefined) out.push(`- **Reproduce:** \`${String(command)}\``);
    out.push(...renderEvidence(rest, link, isRunDirFile), '');
  }

  out.push('## All results', '');
  out.push('| ID | Status | Sev | How | Duration | Reason / notes |', '|---|---|---|---|---|---|');
  for (const r of report.results) {
    out.push(`| ${r.id} | ${r.status} | ${r.severity} | ${r.how} | ${fmtMs(r.duration_ms)} | ${cell(noteFor(r))} |`);
  }
  out.push('');

  out.push('## Files', '');
  out.push(`- Run log: ${link(report.files.runLog)}`);
  out.push(`- App log: ${report.files.appLog ? link(report.files.appLog) : '(not collected)'}`);
  out.push(`- Chromium log: ${report.files.chromiumLog ? link(report.files.chromiumLog) : '(not collected)'}`);
  if (report.files.screencast) {
    out.push(`- Screencast: ${link(report.files.screencast)} (\`t\` = ms since epoch; \`checks[]\` gives each check's start/end; play it in reports/index.html)`);
  }
  const video = report.files.desktopVideo;
  if (video) out.push(`- Desktop video: ${link(video.path)} · started ${video.startedAt} — offset into the video = check started_at − this`);
  const shots = report.results.flatMap((r) => screenshotsOf(r.evidence).map((p) => `${r.id}: ${link(p)}`));
  out.push(`- Screenshots:${shots.length ? '' : ' (none)'}`);
  for (const shot of shots) out.push(`  - ${shot}`);
  out.push('');
  return out.join('\n');
}

function renderEvidence(ev: Evidence, link: (p: string) => string, isFile: (v: unknown) => v is string): string[] {
  const keys = Object.keys(ev);
  if (keys.length === 0) return [];
  const lines = ['- **Evidence:**'];
  for (const k of keys) {
    const v = ev[k];
    if (isFile(v)) lines.push(`  - ${k}: ${link(v)}`);
    else if (Array.isArray(v) && v.every(isFile)) lines.push(`  - ${k}: ${v.map(link).join(', ')}`);
    else if (typeof v === 'string' && (v.includes('\n') || v.length > CELL_CAP)) lines.push(`  - ${k}:`, '', fence(v), '');
    else if (v !== null && typeof v === 'object') lines.push(`  - ${k}:`, '', fence(JSON.stringify(v, null, 2), 'json'), '');
    else lines.push(`  - ${k}: ${inline(v)}`);
  }
  return lines;
}

function screenshotsOf(ev: Evidence): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(ev)) {
    for (const item of Array.isArray(v) ? v : [v]) {
      if (typeof item === 'string' && (k === 'screenshot' || item.endsWith('.png'))) out.push(item);
    }
  }
  return out;
}

function noteFor(r: CheckResult): string {
  if (r.reason) return r.reason;
  if (r.status === 'pass') {
    const { actual } = r.evidence;
    return actual === undefined ? '' : inline(actual, false);
  }
  return '';
}

function inline(v: unknown, code = true): string {
  if (v === '') return '(empty)';
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  const one = s.replace(/\s*\n\s*/g, ' ⏎ ');
  return code ? `\`${one}\`` : one;
}

function cell(s: string): string {
  const one = s.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|');
  return one.length > CELL_CAP ? one.slice(0, CELL_CAP - 1) + '…' : one;
}

function fence(text: string, lang = ''): string {
  const body = text.length > EXCERPT_CAP ? text.slice(0, EXCERPT_CAP) + `\n… (${text.length - EXCERPT_CAP} more chars truncated)` : text;
  const ticks = body.includes('```') ? '````' : '```';
  return `${ticks}${lang}\n${body.replace(/\n$/, '')}\n${ticks}`;
}

function fmtMs(ms: number): string {
  if (!Number.isFinite(ms)) return 'n/a';
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`;
}
