/**
 * Pins the short-reply console thresholds (`SHORT_REPLY_COMPLETE` in
 * renderer/modules/utils/telnet-system-command-run.ts) against the completion predicate: the Roku
 * answers a bare `fps_display` with a lone `>` and nothing else, and the predicate only runs when
 * bytes arrive — so that single byte must complete the run, or every Toggle FPS waits out the full
 * 15 s wall clock (seen live on the Express, 2026-12-03). Run: `npm run verify:telnet-short-reply`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { isTelnetOutputComplete } from '../renderer/modules/utils/telnet-utils';

const src = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'modules', 'utils', 'telnet-system-command-run.ts'), 'utf8');
const block = /SHORT_REPLY_COMPLETE[^=]*=\s*\{([^}]*)\}/.exec(src)?.[1];
if (!block) { console.error('verify-telnet-short-reply: SHORT_REPLY_COMPLETE not found'); process.exit(1); }
const thresholds = Object.fromEntries([...block.matchAll(/(\w+):\s*(\d+)/g)].map((m) => [m[1], Number(m[2])]));

const cases: Array<[string, string, number, boolean]> = [
  ['>', '>', 100, true],                                   // bare prompt right after send (fps_display)
  ['\r\n>', '>', 100, true],                               // prompt on its own line
  ['target: x\nstatus: No profiling session\n>', 'target: x\nstatus: No profiling session\n>', 300, true], // bsprof-status
  ['', '', 100, false],                                    // nothing yet
  ['partial', 'partial', 100, false],                      // one line, no prompt, still early
  ['partial', 'partial', 1600, true]                       // one line, no prompt, 1.5 s passed
];
let bad = 0;
for (const [raw, trimmed, ms, want] of cases) {
  const got = isTelnetOutputComplete(raw, trimmed, ms, thresholds);
  if (got !== want) { bad++; console.error(`  FAIL ${JSON.stringify(raw)} @${ms}ms → ${got}, want ${want}`); }
}
if (bad) { console.error(`verify-telnet-short-reply: ${bad} failing case(s); thresholds = ${JSON.stringify(thresholds)}`); process.exit(1); }
console.log(`verify-telnet-short-reply: OK (${cases.length} cases, thresholds ${JSON.stringify(thresholds)})`);
