/**
 * Source-map decode for RSG 2.0 (TypeScript) apps: compiled Hermes positions
 * (`/source/compiled/index.js:LINE:COL`, or `index.hbc:1:OFFSET` for bytecode builds) ↔ the `.tsx` /
 * `.ts` the developer wrote. Maps come from the project RDS detected at install (shared/platform/
 * rsg-app-info.ts → `bundleDir`): `dist-dev/bundle/source/compiled/index.js.map` (or the dist-build / dist-hbc twin) for JavaScript builds,
 * the SHA-named universal map next to it for bytecode builds (`<hbc_source_map_sha>.source.map`,
 * single-step HBC → TS, the same file `rk decode-stack` reads).
 *
 * Used by the TypeScript debugger (paused frames, exceptions, breakpoints by `.tsx:line`), the Console
 * Monitor's Hermes crash cards, and the MCP `decode_stack_trace` tool. `@jridgewell/trace-mapping` only —
 * the SDK's `@roku-sdk/stack-decoder` drags in its whole tooling package.
 */
import * as fs from 'fs';
import * as path from 'path';
import {
  TraceMap,
  originalPositionFor,
  generatedPositionFor,
  LEAST_UPPER_BOUND
} from '@jridgewell/trace-mapping';

export interface CompiledPosition {
  /** Script URL / path as the device prints it (`/source/compiled/index.js`); may be empty. */
  url?: string;
  line: number;
  column: number;
}

export interface OriginalPosition {
  /** The map's `sources` entry (relative to the map file). */
  source: string;
  /** Project-relative when it resolves under the project root (`src/components/sun.tsx`), else `source`. */
  file: string;
  line: number;
  column: number;
  name?: string;
}

export interface ParsedHermesFrame extends CompiledPosition {
  functionName: string;
  raw: string;
}

/** `at fn (/source/compiled/index.js:5079:11)`, `at /source/compiled/index.js:5139:16`, or the bytecode
 *  `at fn (address at /source/compiled/index.hbc:1:38588)`. Same shape the Console Monitor's crash scanner matches. */
const HERMES_FRAME_RE = /\bat\s+(?:(.+?)\s+\()?(?:address at )?(\/[^\s():]+):(\d+):(\d+)\)?\s*$/;

export function parseHermesStackTrace(text: string): ParsedHermesFrame[] {
  const out: ParsedHermesFrame[] = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const m = HERMES_FRAME_RE.exec(raw);
    if (!m) continue;
    out.push({ functionName: (m[1] ?? '').trim() || '(anonymous)', url: m[2]!, line: Number(m[3]), column: Number(m[4]), raw: raw.trim() });
  }
  return out;
}

/** Just the fields of the per-device RSG record that decide which source map to load — a plain shape so
 *  this package does not depend on the app's `rsg-app-info` module. */
export interface SourceMapHint {
  bundleDir?: string;
  tsPath?: string;
  sourceMapSha?: string;
  projectRoot?: string;
}

/** Which map decodes this device's installed package, or null when nothing is known / on disk. */
export function resolveSourceMapPath(info: SourceMapHint | undefined | null): string | null {
  if (!info?.bundleDir) return null;
  const compiled = path.join(info.bundleDir, 'source', 'compiled');
  const candidates: string[] = [];
  if (/\.hbc\s*$/i.test(info.tsPath ?? '')) {
    if (info.sourceMapSha) candidates.push(path.join(compiled, `${info.sourceMapSha}.source.map`));
    candidates.push(path.join(compiled, 'index.hbc.map'));
  }
  candidates.push(path.join(compiled, 'index.js.map'));
  // electron-builder drops every *.map under node_modules when packaging the desktop app, so the api dist ships
  // the demo overlay's map as index.js.map.json too (written by build.mjs). Dev builds and user projects hit the
  // .map above; the packaged Showcase TS falls through to the .json twin.
  candidates.push(path.join(compiled, 'index.js.map.json'));
  return candidates.find((p) => isFile(p)) ?? null;
}

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

const cache = new Map<string, { mtimeMs: number; map: TraceMap }>();

/** Parsed map for a path, re-read when the file changed (a rebuild writes a new one in place). */
export function loadTraceMap(mapPath: string): TraceMap | null {
  let mtimeMs: number;
  try {
    mtimeMs = fs.statSync(mapPath).mtimeMs;
  } catch {
    return null;
  }
  const hit = cache.get(mapPath);
  if (hit && hit.mtimeMs === mtimeMs) return hit.map;
  try {
    const map = new TraceMap(JSON.parse(fs.readFileSync(mapPath, 'utf8')) as ConstructorParameters<typeof TraceMap>[0]);
    cache.set(mapPath, { mtimeMs, map });
    return map;
  } catch {
    return null;
  }
}

/** `../../../../src/components/sun.tsx` relative to the map → `src/components/sun.tsx` under the project. */
function projectRelative(source: string, mapPath: string, projectRoot: string | undefined): string {
  if (/^[a-z]+:/i.test(source)) return source; // `image:/…` and other pseudo-schemes
  const abs = path.resolve(path.dirname(mapPath), source);
  if (projectRoot) {
    const rel = path.relative(projectRoot, abs);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
  }
  return source;
}

export class SourceMapDecoder {
  constructor(public readonly mapPath: string, private readonly projectRoot?: string) {}

  static forInfo(info: SourceMapHint | undefined | null): SourceMapDecoder | null {
    const p = resolveSourceMapPath(info);
    return p ? new SourceMapDecoder(p, info?.projectRoot) : null;
  }

  private map(): TraceMap | null {
    return loadTraceMap(this.mapPath);
  }

  /** Compiled (1-based line, 1-based column) → original, or null when the position is unmapped. */
  decode(pos: CompiledPosition): OriginalPosition | null {
    const map = this.map();
    if (!map || !(pos.line > 0)) return null;
    const o = originalPositionFor(map, { line: pos.line, column: Math.max(0, pos.column - 1) });
    if (!o || o.source == null || o.line == null) return null;
    return {
      source: o.source,
      file: projectRelative(o.source, this.mapPath, this.projectRoot),
      line: o.line,
      column: (o.column ?? 0) + 1,
      ...(o.name ? { name: o.name } : {})
    };
  }

  decodeAll<T extends CompiledPosition>(frames: readonly T[]): Array<OriginalPosition | null> {
    return frames.map((f) => this.decode(f));
  }

  /** The map `sources` entry for a developer-typed file (`src/components/sun.tsx`, or any unique suffix). */
  findSource(file: string): string | null {
    const map = this.map();
    if (!map) return null;
    const want = file.replace(/\\/g, '/').replace(/^\.\//, '');
    const sources = map.sources.filter((s): s is string => typeof s === 'string');
    const exact = sources.find((s) => projectRelative(s, this.mapPath, this.projectRoot) === want || s === want);
    if (exact) return exact;
    const suffix = sources.filter((s) => s.endsWith('/' + want));
    return suffix.length === 1 ? suffix[0]! : null;
  }

  /** `.tsx` line → the first compiled position on or after it (what a breakpoint needs). 1-based in and out. */
  generated(file: string, line: number): { source: string; line: number; column: number } | null {
    const map = this.map();
    const source = this.findSource(file);
    if (!map || !source) return null;
    // The typed line, then (blank / comment lines carry no mapping) the next few lines.
    for (let l = line; l <= line + 10; l++) {
      const g = generatedPositionFor(map, { source, line: l, column: 0, bias: LEAST_UPPER_BOUND });
      if (g && g.line != null && g.column != null) return { source, line: g.line, column: g.column + 1 };
    }
    return null;
  }
}

/** One-line rendering for logs / MCP: `fn (src/components/sun.tsx:31:7) ← index.js:2994:30`. */
export function formatDecodedFrame(frame: ParsedHermesFrame, original: OriginalPosition | null): string {
  const compiled = `${(frame.url ?? '').split('/').pop() || frame.url}:${frame.line}:${frame.column}`;
  if (!original) return `${frame.functionName} (${compiled})`;
  return `${original.name || frame.functionName} (${original.file}:${original.line}:${original.column}) ← ${compiled}`;
}
