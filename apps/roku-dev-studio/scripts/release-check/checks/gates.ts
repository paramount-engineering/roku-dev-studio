import * as fs from 'fs';
import * as path from 'path';
import { sharedAliasSpecifierPrefix } from '../../build/transpile-renderer';
import type { CheckDef, Ctx, Outcome, Platform } from '../types';

const EXCERPT_CAP = 4096;

function guarded(run: (ctx: Ctx) => Promise<Outcome> | Outcome): (ctx: Ctx) => Promise<Outcome> {
  return async (ctx) => {
    try {
      return await run(ctx);
    } catch (err) {
      const e = err as Error;
      return { status: 'fail', reason: e.message, evidence: { stack: (e.stack ?? '').slice(0, EXCERPT_CAP) } };
    }
  };
}

const ALIAS_CASES: Array<{ pathImpl: 'win32' | 'posix'; fileDir: string; expected: string }> = [
  { pathImpl: 'win32', fileDir: 'C:\\a\\renderer\\dist\\components\\x', expected: '../../shared' },
  { pathImpl: 'win32', fileDir: 'C:\\a\\renderer\\dist', expected: './shared' },
  { pathImpl: 'win32', fileDir: 'C:\\a\\renderer\\dist\\modules', expected: '../shared' },
  { pathImpl: 'posix', fileDir: '/a/renderer/dist/components/x', expected: '../../shared' },
  { pathImpl: 'posix', fileDir: '/a/renderer/dist', expected: './shared' },
  { pathImpl: 'posix', fileDir: '/a/renderer/dist/modules', expected: '../shared' },
];

function sharedAliasRewrite(): Outcome {
  const cases = ALIAS_CASES.map((c) => {
    const p = path[c.pathImpl];
    const sharedDir = c.pathImpl === 'win32' ? 'C:\\a\\renderer\\dist\\shared' : '/a/renderer/dist/shared';
    const actual = sharedAliasSpecifierPrefix(c.fileDir, sharedDir, p);
    const ok = actual === c.expected;
    // What the browser sees once the raw rel is pasted into a JS string literal: `\.` collapses to `.`.
    const browserSees = ok ? undefined : (new Function(`return "${actual}/strings/i18n.js"`)() as string);
    return { pathImpl: c.pathImpl, fileDir: c.fileDir, expected: c.expected, actual, ok, browserSees };
  });
  const failing = cases.filter((c) => !c.ok);
  const source = 'scripts/build/transpile-renderer.ts sharedAliasSpecifierPrefix() (called from rewriteSharedAlias)';
  if (!failing.length) return { status: 'pass', evidence: { cases, source } };
  return {
    status: 'fail',
    reason: 'path.relative() separators are written raw into ESM specifiers on a Windows build host (PR #74)',
    evidence: {
      expected: failing[0].expected,
      actual: failing[0].actual,
      browserSees: failing[0].browserSees,
      fix: "sharedAliasSpecifierPrefix(): return rel.split(p.sep).join('/')",
      source,
      cases,
    },
  };
}

const SPECIFIER_RE = /(?:\bfrom\s*|\bimport\s*\(?\s*)(["'])((?:(?!\1).)+)\1/g;
const HTML_MODULE_RE = /<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']([^"']+)["']/g;

interface Violation {
  file: string;
  line: number | null;
  specifier: string;
  problem: string;
}

function checkSpecifier(spec: string, fromDir: string, dist: string, realDist: string, isHtml: boolean): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(spec) || spec.startsWith('/')) return 'absolute URL or root path';
  if (spec.includes('\\')) return 'contains a backslash (Windows build-host path.sep leaked into an ESM specifier)';
  if (!isHtml && !spec.startsWith('./') && !spec.startsWith('../')) return 'bare specifier (browser cannot resolve)';
  const resolved = path.resolve(fromDir, spec);
  if (!fs.existsSync(resolved)) return 'target file does not exist';
  const real = fs.realpathSync.native(resolved);
  if (path.relative(realDist, real) !== path.relative(dist, resolved)) return `case mismatch on disk: ${path.relative(dist, real)}`;
  return null;
}

function emittedEsmGraph(ctx: Ctx): Outcome {
  const renderer = path.join(ctx.appDir, 'renderer');
  const dist = path.join(renderer, 'dist');
  if (!fs.existsSync(dist)) return { status: 'skip', reason: 'run npm run build:bundle first', evidence: { expected: dist } };
  const realDist = fs.realpathSync.native(dist);

  const jsFiles = fs
    .readdirSync(dist, { recursive: true })
    .map(String)
    .filter((rel) => rel.endsWith('.js') && rel.split(path.sep)[0] !== 'vendor')
    .map((rel) => path.join(dist, rel));
  const htmlFiles = fs.readdirSync(renderer).filter((f) => f.endsWith('.html')).map((f) => path.join(renderer, f));

  const violations: Violation[] = [];
  let specifiers = 0;
  let sharedSpecifiers = 0;
  let atSharedLeft = 0;
  const lineOf = (text: string, index: number): number => text.slice(0, index).split('\n').length;
  const push = (file: string, line: number | null, specifier: string, problem: string): void => {
    if (violations.length < 50) violations.push({ file: path.relative(ctx.appDir, file), line, specifier, problem });
  };

  for (const file of jsFiles) {
    const code = fs.readFileSync(file, 'utf-8');
    const atShared = code.split('@shared/').length - 1;
    if (atShared) {
      atSharedLeft += atShared;
      push(file, lineOf(code, code.indexOf('@shared/')), '@shared/', `${atShared} unrewritten @shared/ alias(es)`);
    }
    for (const m of code.matchAll(SPECIFIER_RE)) {
      const spec = m[2];
      specifiers++;
      if (/(^|\/)shared\//.test(spec)) sharedSpecifiers++;
      const problem = checkSpecifier(spec, path.dirname(file), dist, realDist, false);
      if (problem) push(file, lineOf(code, m.index), spec, problem);
    }
  }
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, 'utf-8');
    for (const m of html.matchAll(HTML_MODULE_RE)) {
      specifiers++;
      const problem = checkSpecifier(m[1], path.dirname(file), dist, realDist, true);
      if (problem) push(file, lineOf(html, m.index), m[1], problem);
    }
  }

  const counts = { files: jsFiles.length + htmlFiles.length, specifiers, sharedSpecifiers, violations: violations.length, atSharedLeft };
  const evidence = {
    counts,
    violations,
    expected: { violations: 0, sharedSpecifiersAtLeast: 100, atSharedLeft: 0 },
    command: 'npm run build:bundle && npx tsx scripts/release-check/run.ts --gates-only --only G-02',
  };
  if (violations.length) return { status: 'fail', reason: `${violations.length} unresolvable/malformed specifier(s) in renderer/dist`, evidence };
  if (sharedSpecifiers < 100) return { status: 'fail', reason: 'suspiciously few shared/ specifiers', evidence };
  return { status: 'pass', evidence };
}

const PE_MACHINE: Record<number, string> = { 0x8664: 'PE32+ x86-64', 0xaa64: 'PE32+ ARM64', 0x14c: 'PE32 x86' };
const ELF_MACHINE: Record<number, string> = { 0x3e: 'x86-64', 0xb7: 'aarch64', 0x03: 'x86', 0x28: 'arm' };
const MACHO_CPU: Record<number, string> = { 0x0100000c: 'arm64', 0x01000007: 'x86_64' };
const SNIFF_BYTES = 64 * 1024;

/** `file -b`-style one-liner for a PE / ELF / Mach-O / fat Mach-O header; pure Node so it runs on Windows runners. */
export function describeBinary(buf: Buffer): string {
  const unknown = `unknown (${buf.subarray(0, 8).toString('hex')})`;
  if (buf.length < 0x40) return unknown;
  if (buf[0] === 0x4d && buf[1] === 0x5a) {
    const pe = buf.readUInt32LE(0x3c);
    if (pe + 6 > buf.length || buf.readUInt32BE(pe) !== 0x50450000) return unknown;
    const machine = buf.readUInt16LE(pe + 4);
    return PE_MACHINE[machine] ?? `PE machine 0x${machine.toString(16)}`;
  }
  if (buf.readUInt32BE(0) === 0x7f454c46) {
    const machine = buf.readUInt16LE(0x12);
    return `ELF${buf[4] === 2 ? 64 : 32} ${ELF_MACHINE[machine] ?? `machine 0x${machine.toString(16)}`}`;
  }
  const magicLE = buf.readUInt32LE(0);
  if (magicLE === 0xfeedfacf || magicLE === 0xfeedface) {
    const cpu = buf.readInt32LE(4);
    return `Mach-O ${magicLE === 0xfeedfacf ? 64 : 32}-bit ${MACHO_CPU[cpu] ?? `cputype 0x${cpu.toString(16)}`}`;
  }
  if (buf.readUInt32BE(0) === 0xcafebabe) {
    const n = buf.readUInt32BE(4);
    const arches: string[] = [];
    for (let i = 0; i < n && 8 + i * 20 + 4 <= buf.length; i++) {
      const cpu = buf.readUInt32BE(8 + i * 20);
      arches.push(MACHO_CPU[cpu] ?? `cputype 0x${cpu.toString(16)}`);
    }
    return `Mach-O universal (${arches.join(', ')})`;
  }
  return unknown;
}

const ARCH_WORD: Record<Platform, Record<'x64' | 'arm64', string>> = {
  mac: { x64: 'x86_64', arm64: 'arm64' },
  win: { x64: 'x86-64', arm64: 'ARM64' },
  linux: { x64: 'x86-64', arm64: 'aarch64' },
};
const CONTAINER: Record<Platform, string> = { mac: 'Mach-O ', win: 'PE32\\+ ', linux: 'ELF64 ' };

/** The machine that runs the app: this host for local targets; UTM guests are ARM64 unless the exe runs under x64 emulation. */
function expectedArch(ctx: Ctx): RegExp {
  const arch: 'x64' | 'arm64' =
    ctx.target.kind === 'ssh' ? (ctx.target.fidelity === 'emulated' ? 'x64' : 'arm64') : process.arch === 'arm64' ? 'arm64' : 'x64';
  return new RegExp(`^${CONTAINER[ctx.platform]}.*\\b${ARCH_WORD[ctx.platform][arch]}\\b`);
}

function unpackedDirFor(platform: Platform, exePath: string): string {
  return platform === 'mac'
    ? path.resolve(exePath, '..', '..', 'Resources', 'app.asar.unpacked')
    : path.join(path.dirname(exePath), 'resources', 'app.asar.unpacked');
}

function readHead(file: string): Buffer {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(SNIFF_BYTES);
    const n = fs.readSync(fd, buf, 0, SNIFF_BYTES, 0);
    return buf.subarray(0, n);
  } finally {
    fs.closeSync(fd);
  }
}

function nativeModuleArch(ctx: Ctx): Outcome {
  if (!ctx.exePath) return { status: 'skip', reason: 'no exePath (gates-only run or install failed)' };
  const unpacked = unpackedDirFor(ctx.platform, ctx.exePath);
  if (!fs.existsSync(unpacked)) {
    return ctx.platform === 'mac'
      ? { status: 'fail', reason: 'app.asar.unpacked missing from the .app', evidence: { expected: unpacked } }
      : { status: 'skip', reason: 'requires the unpacked artifact on this machine', evidence: { expected: unpacked } };
  }
  const expect = expectedArch(ctx);
  const modules = fs
    .readdirSync(unpacked, { recursive: true })
    .map(String)
    .filter((rel) => rel.endsWith('.node'))
    .map((rel) => {
      const fileOutput = describeBinary(readHead(path.join(unpacked, rel)));
      return { path: rel, fileOutput, ok: expect.test(fileOutput) };
    });
  const bad = modules.filter((m) => !m.ok);
  const evidence = { unpacked, expected: expect.source, modules };
  if (!modules.length) return { status: 'fail', reason: 'no *.node modules found under app.asar.unpacked', evidence };
  if (bad.length) return { status: 'fail', reason: `${bad.length} native module(s) built for the wrong arch`, evidence };
  return { status: 'pass', evidence };
}

const gate = (id: string, title: string, severity: CheckDef['severity'], needs: CheckDef['needs'], run: (ctx: Ctx) => Outcome): CheckDef => ({
  id,
  title,
  how: 'build-time',
  severity,
  platforms: ['mac', 'win', 'linux'],
  needs,
  run: guarded(run),
});

export const GATES: CheckDef[] = [
  gate('G-01', 'Shared-alias rewrite is build-host independent', 'blocker', ['repo'], sharedAliasRewrite),
  gate('G-02', 'Emitted renderer ESM graph resolves', 'blocker', ['repo'], emittedEsmGraph),
  gate('G-03', 'Native module arch matches the artifact', 'major', ['repo', 'unpacked-artifact'], nativeModuleArch),
];
