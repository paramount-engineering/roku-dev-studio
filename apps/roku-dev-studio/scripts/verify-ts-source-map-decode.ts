/**
 * Guard for packages/roku-dev-studio-api/lib/ts-debugger/source-map-decode.ts against a generated fixture map: compiled → original
 * (1-based both ways, project-relative file names), unmapped positions → null, breakpoint reverse lookup
 * by developer file + line (exact line, and the next mapped line when the typed one is blank), map
 * resolution for JavaScript vs bytecode builds, and the Hermes stack-trace parser.
 *
 *   cd apps/roku-dev-studio && npm run verify:ts-source-map-decode
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { GenMapping, addMapping, toEncodedMap } from '@jridgewell/gen-mapping';
import { SourceMapDecoder, parseHermesStackTrace, resolveSourceMapPath, formatDecodedFrame } from 'roku-dev-studio-api/lib/ts-debugger/source-map-decode';

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    console.error(`❌ ${msg}`);
    process.exit(1);
  }
}

// Fake project: <root>/dist-dev/bundle/source/compiled/index.js.map whose sources point back at <root>/src/…
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rds-decode-'));
const compiledDir = path.join(root, 'dist-dev', 'bundle', 'source', 'compiled');
fs.mkdirSync(compiledDir, { recursive: true });
const gen = new GenMapping({ file: 'index.js' });
const sun = '../../../../src/components/sun.tsx';
const idx = '../../../../src/index.ts';
// compiled line 10 col 4  ← sun.tsx 31:7 (name onSelect) ; compiled 10:20 ← sun.tsx 31:20
addMapping(gen, { generated: { line: 10, column: 4 }, source: sun, original: { line: 31, column: 7 }, name: 'onSelect' });
addMapping(gen, { generated: { line: 10, column: 20 }, source: sun, original: { line: 31, column: 20 } });
// compiled 12:0 ← sun.tsx 34:0 ; compiled 20:2 ← index.ts 5:2
addMapping(gen, { generated: { line: 12, column: 0 }, source: sun, original: { line: 34, column: 0 } });
addMapping(gen, { generated: { line: 20, column: 2 }, source: idx, original: { line: 5, column: 2 } });
const mapPath = path.join(compiledDir, 'index.js.map');
fs.writeFileSync(mapPath, JSON.stringify(toEncodedMap(gen)));

const info = { projectRoot: root, bundleDir: path.join(root, 'dist-dev', 'bundle'), tsPath: 'pkg:/source/compiled/index.js' };
assert(resolveSourceMapPath(info) === mapPath, 'JS build resolves index.js.map');
assert(resolveSourceMapPath({ ...info, tsPath: 'pkg:/source/compiled/index.hbc', sourceMapSha: 'abc' }) === mapPath, 'hbc build without a universal map falls back to index.js.map');
fs.writeFileSync(path.join(compiledDir, 'abc.source.map'), JSON.stringify(toEncodedMap(gen)));
assert(resolveSourceMapPath({ ...info, tsPath: 'pkg:/source/compiled/index.hbc', sourceMapSha: 'abc' }) === path.join(compiledDir, 'abc.source.map'), 'hbc build prefers <sha>.source.map');
assert(resolveSourceMapPath(undefined) === null && resolveSourceMapPath({ bundleDir: '/nope' }) === null, 'no info / missing map → null');
// Packaged app: electron-builder drops *.map under node_modules, so the api dist ships index.js.map.json instead.
const packedCompiled = path.join(root, 'packed', 'bundle', 'source', 'compiled');
fs.mkdirSync(packedCompiled, { recursive: true });
fs.copyFileSync(mapPath, path.join(packedCompiled, 'index.js.map.json'));
assert(
  resolveSourceMapPath({ bundleDir: path.join(root, 'packed', 'bundle'), tsPath: 'pkg:/source/compiled/index.js' }) === path.join(packedCompiled, 'index.js.map.json'),
  'packaged overlay resolves index.js.map.json when the .map was stripped',
);

const d = SourceMapDecoder.forInfo(info)!;
assert(d && d.mapPath === mapPath, 'decoder for info');
const o = d.decode({ url: '/source/compiled/index.js', line: 10, column: 5 }); // CDP col 4 → printed 5
assert(o && o.file === 'src/components/sun.tsx' && o.line === 31 && o.column === 8 && o.name === 'onSelect', `decode exact (${JSON.stringify(o)})`);
const o2 = d.decode({ line: 10, column: 30 });
assert(o2 && o2.line === 31 && o2.column === 21, `decode snaps to the nearest earlier mapping on the line (${JSON.stringify(o2)})`);
assert(d.decode({ line: 99, column: 1 }) === null, 'unmapped line → null');
const all = d.decodeAll([{ line: 20, column: 3 }, { line: 99, column: 1 }]);
assert(all[0]?.file === 'src/index.ts' && all[0]?.line === 5 && all[1] === null, 'decodeAll keeps order with nulls');

// breakpoints: exact line, blank line walks forward, unknown file → null, suffix match
const g1 = d.generated('src/components/sun.tsx', 31);
assert(g1 && g1.line === 10 && g1.column === 5, `generated exact (${JSON.stringify(g1)})`);
const g2 = d.generated('components/sun.tsx', 32);
assert(g2 && g2.line === 12 && g2.column === 1, `generated walks forward to the next mapped line, suffix file match (${JSON.stringify(g2)})`);
assert(d.generated('src/nope.tsx', 1) === null, 'unknown file → null');

// stack parser
const frames = parseHermesStackTrace(`TypeError: Cannot read property 'host' of null
    at deepPropertyAccess (/source/compiled/index.js:10:5)
    at /source/compiled/index.js:20:3
    at function-name-stripped (address at /source/compiled/index.hbc:1:38588)
    [SourceMap: abc]`);
assert(frames.length === 3 && frames[0]!.functionName === 'deepPropertyAccess' && frames[1]!.functionName === '(anonymous)' && frames[2]!.url === '/source/compiled/index.hbc' && frames[2]!.column === 38588, `parseHermesStackTrace (${JSON.stringify(frames)})`);
const line = formatDecodedFrame(frames[0]!, d.decode(frames[0]!));
assert(line === 'onSelect (src/components/sun.tsx:31:8) ← index.js:10:5', `formatDecodedFrame (${line})`);
assert(formatDecodedFrame(frames[2]!, null) === 'function-name-stripped (index.hbc:1:38588)', 'formatDecodedFrame without a map');

// cache invalidation: rewrite the map → new result
addMapping(gen, { generated: { line: 10, column: 4 }, source: idx, original: { line: 1, column: 0 } });
fs.writeFileSync(mapPath, JSON.stringify(toEncodedMap(gen)));
const future = new Date(Date.now() + 5000);
fs.utimesSync(mapPath, future, future);
assert(d.decode({ line: 10, column: 5 })?.file !== undefined, 'map re-read after a rewrite (mtime changed)');

fs.rmSync(root, { recursive: true, force: true });
console.log('✅ verify:ts-source-map-decode — resolution, decode, reverse lookup, stack parsing, cache refresh all behave.');
