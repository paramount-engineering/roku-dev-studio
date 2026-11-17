/**
 * Guard for the console line classifier and the crash scanner on Hermes (TypeScript) output, from a real
 * RCE_TV capture (2026-11-16): a camelCase "Crash" is not a crash line, and one uncaught TypeError — the
 * Hermes stack, its `[SourceMap: index:<sha>]` tag, the runtime's `[ERROR] [dev.plugin.dev]` re-log with
 * `source_map_sha=`, then the fatal exit — is ONE crash entry carrying the frame, the SHA and `exited`.
 *
 *   cd apps/roku-dev-studio && npm run verify:console-crash-scanner
 */
import { detectBrsCrashes } from '../shared/console/brightscript-error-catalog';
import { classifyLogLine } from '../renderer/modules/console-log/console-log-classify';

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    console.error(`❌ ${msg}`);
    process.exit(1);
  }
}

const SHA = '02a444abb9ff8dcb76506e186729d6bda30944a7248075c69edab77540ed4094';
const LOG = [
  '[TS]: ShowcaseShelf (TypeScript) mounted — inputs: crashNonce=0 allocMb=0',
  '[SHOWCASE] App Connector call: TriggerTsCrash',
  "TypeError: Cannot read property 'host' of null",
  '    at /source/compiled/index.js:3236:33',
  `    [SourceMap: index:${SHA}]`,
  "11-16 20-51-33.854 [ERROR] [dev.plugin.dev] [1] TypeError: Cannot read property 'host' of null",
  `11-16 20-51-33.854 [ERROR] [dev.plugin.dev] [1] source_map_sha=${SHA}`,
  '11-16 20-51-33.870 app  thread teardown',
  "11-16 20-51-33.905 app  UI: Exiting 'Roku Dev Studio Showcase TS', id 'dev', EXIT_JAVASCRIPT_EXCEPTION, thrd 1538"
];

// ---- classifier
assert(classifyLogLine(LOG[0]!) !== 'crash', 'crashNonce=0 is not a crash line');
assert(classifyLogLine(LOG[1]!) !== 'crash', 'TriggerTsCrash is not a crash line');
assert(classifyLogLine("UI: Exiting 'App', id 'dev', EXIT_BRIGHTSCRIPT_CRASH, thrd 1538") === 'crash', 'EXIT_BRIGHTSCRIPT_CRASH is a crash line');
assert(classifyLogLine('Channel crashed, restarting') === 'crash' && classifyLogLine('FATAL: out of memory') === 'crash', 'plain crash/fatal words still classify');

// ---- crash scanner
const crashes = detectBrsCrashes(LOG);
assert(crashes.length === 1, `one crash entry for the stack + re-log pair (${JSON.stringify(crashes.map((c) => c.message))})`);
const c = crashes[0]!;
assert(c.message === "TypeError: Cannot read property 'host' of null", `message (${c.message})`);
assert(c.backtrace.length === 1 && c.backtrace[0]!.file === '/source/compiled/index.js' && c.backtrace[0]!.line === 3236 && c.backtrace[0]!.column === 33, `frame kept (${JSON.stringify(c.backtrace)})`);
assert(c.sourceMapSha === SHA, `SHA read from the bundle-named tag (${c.sourceMapSha})`);
assert(c.exited === true && c.app === 'Roku Dev Studio Showcase TS' && c.count === 1, `fatal exit folded in (${JSON.stringify({ exited: c.exited, app: c.app, count: c.count })})`);
assert([2, 3, 4, 5, 6, 8].every((i) => c.indices.includes(i)), `every line of the crash is indexed (${c.indices.join(',')})`);

// A stack-less re-log with no stack before it is still its own crash (frames only print with exception tagging).
const alone = detectBrsCrashes(LOG.slice(5, 7));
assert(alone.length === 1 && alone[0]!.backtrace.length === 0 && alone[0]!.sourceMapSha === SHA, 'stack-less pair alone is one crash');

// Order-independence: the SAME device run can emit the `[ERROR] [dev.plugin.dev]` re-log BEFORE the
// Hermes stack (observed live on RCE_TV 2026-11-16). Still one crash, carrying the frame + exit.
const REVERSED = [
  LOG[1]!,
  "11-16 20-51-33.854 [ERROR] [dev.plugin.dev] [1] TypeError: Cannot read property 'host' of null",
  `11-16 20-51-33.854 [ERROR] [dev.plugin.dev] [1] source_map_sha=${SHA}`,
  "TypeError: Cannot read property 'host' of null",
  '    at /source/compiled/index.js:3236:33',
  `    [SourceMap: index:${SHA}]`,
  "11-16 20-51-33.905 app  UI: Exiting 'Roku Dev Studio Showcase TS', id 'dev', EXIT_JAVASCRIPT_EXCEPTION, thrd 1538"
];
const rev = detectBrsCrashes(REVERSED);
assert(rev.length === 1, `re-log-before-stack is still one crash (${JSON.stringify(rev.map((c) => c.message))})`);
assert(rev[0]!.backtrace.length === 1 && rev[0]!.line === 3236, 'merged crash keeps the stack frame');
assert(rev[0]!.sourceMapSha === SHA && rev[0]!.exited === true, 'merged crash keeps the SHA and exit');

// A Hermes stack with NO exit and NO `source_map_sha=` re-log is a caught error the app logged itself
// (`console.error(e.stack)`, an ErrorBoundary) — not a crash. The catalog findings cover it instead.
const CAUGHT = [
  '[TS]: ErrorBoundary caught:',
  "TypeError: Cannot read property 'host' of null",
  '    at render (/source/compiled/index.js:3236:33)',
  '    at /source/compiled/index.js:100:5',
  `    [SourceMap: index:${SHA}]`,
  '[TS]: showing fallback UI'
];
const caught = detectBrsCrashes(CAUGHT);
assert(caught.length === 0, `uncorrelated Hermes stack is not a crash (${JSON.stringify(caught.map((c) => c.message))})`);
// …but the same stack followed by the fatal exit IS one (exit correlates it even without the re-log).
const exited = detectBrsCrashes([...CAUGHT.slice(0, 5), LOG[8]!]);
assert(exited.length === 1 && exited[0]!.exited === true && exited[0]!.backtrace.length === 2, 'exit-correlated Hermes stack stays a crash');

console.log('✅ verify:console-crash-scanner — classifier letter bounds, bundle-named SourceMap tag, re-log pair merged into one crash, uncorrelated stack dropped.');
