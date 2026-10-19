/**
 * Translation status report for the shared string catalogs (`shared/strings`).
 *
 * The locale catalogs (es, uk, pl, ro, pt) are typechecked against the English shape, so a new or
 * reworded English string is mirrored into every locale **as English** while a feature is being
 * built, marked with an `// i18n-todo` comment on that line. Translating happens later, once the
 * wording has settled (`/update-translations`). This script reports what that later pass has to do:
 *
 *   1. `i18n-todo` markers — keys still carrying the English placeholder.
 *   2. English wording that changed since each locale file was last committed (git) — existing
 *      translations that may now be stale. Entries whose locale file ALSO has uncommitted edits are
 *      listed separately as "re-checked in working tree?" and not counted — right after a
 *      translation pass the locale edits aren't committed yet, so git alone can't tell.
 *   3. Locale values identical to the English value with no marker — usually product names /
 *      tokens that are legitimately the same, listed for a quick eyeball.
 *
 *   cd apps/roku-dev-studio && npm run verify:i18n-translations                   # report, exit 0
 *   cd apps/roku-dev-studio && npm run verify:i18n-translations -- --strict         # exit 1 if 1. or 2. is non-empty
 *   cd apps/roku-dev-studio && npm run verify:i18n-translations -- --show-identical # also list 3. key by key
 */
import { readFileSync, readdirSync, existsSync } from 'fs';
import { execFileSync } from 'child_process';
import path from 'path';
import { S, setLocale, availableLocales, type LocaleCode } from '../shared/strings/index.js';

const appDir = path.resolve(__dirname, '..');
const stringsDir = path.join(appDir, 'shared', 'strings');
const strict = process.argv.includes('--strict');
const showIdentical = process.argv.includes('--show-identical');
const MARKER = /\/\/\s*i18n-todo\b/;
const KEY_AT_LINE_START = /^\s*([A-Za-z_$][\w$]*|'[^']+'|"[^"]+"):/;

type Leaf = string; // string literal, or a function's source text
function collectLeaves(node: unknown, prefix: string, out: Map<string, Leaf>): void {
  if (!node || typeof node !== 'object') return;
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out.set(key, v);
    else if (typeof v === 'function') out.set(key, v.toString());
    else if (v && typeof v === 'object') collectLeaves(v, key, out);
  }
}
function snapshot(locale: LocaleCode): Map<string, Leaf> {
  setLocale(locale);
  const m = new Map<string, Leaf>();
  collectLeaves(S, '', m);
  return m;
}

function git(args: string[]): string {
  try {
    return execFileSync('git', args, { cwd: appDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

/** Area files of one locale dir (or the English root), by area file name. */
function areaFiles(dir: string): string[] {
  return readdirSync(dir).filter((f) => f.endsWith('.ts') && f !== 'index.ts' && f !== 'i18n.ts');
}

/** Keys (leaf names) touched on +/- lines of a git diff of one English area file. */
function changedKeysInDiff(diff: string): Set<string> {
  const keys = new Set<string>();
  for (const line of diff.split('\n')) {
    if (!/^[+-]/.test(line) || /^(\+\+\+|---)/.test(line)) continue;
    const m = KEY_AT_LINE_START.exec(line.slice(1));
    if (m) keys.add(m[1].replace(/^['"]|['"]$/g, ''));
  }
  return keys;
}

const english = snapshot('en');
const locales = availableLocales.map((l) => l.code).filter((c): c is LocaleCode => c !== 'en');

let todoTotal = 0;
let staleTotal = 0;
for (const code of locales) {
  const dir = path.join(stringsDir, code);
  if (!existsSync(dir)) continue;
  const todos: string[] = [];
  const stale: string[] = [];
  const staleButEdited: string[] = [];
  const sameAsEnglish: string[] = [];

  for (const file of areaFiles(dir)) {
    const rel = `shared/strings/${code}/${file}`;
    const src = readFileSync(path.join(dir, file), 'utf8');
    src.split('\n').forEach((line, i) => {
      if (MARKER.test(line)) {
        const m = KEY_AT_LINE_START.exec(line);
        todos.push(`${rel}:${i + 1}  ${m ? m[1] : '(key?)'}`);
      }
    });

    // English wording changed since this locale file last changed?
    const enFile = path.join(stringsDir, file);
    if (existsSync(enFile)) {
      const lastSha = git(['log', '-1', '--format=%H', '--', rel]);
      if (lastSha) {
        const diff = git(['diff', lastSha, '--', `shared/strings/${file}`]);
        const changed = changedKeysInDiff(diff);
        const markedHere = new Set(
          src.split('\n').filter((l) => MARKER.test(l)).map((l) => (KEY_AT_LINE_START.exec(l) || [])[1]).filter(Boolean)
        );
        // Locale file edited in the working tree (uncommitted) → probably already re-checked by a
        // translation pass; report but don't count.
        const localeEdited = git(['status', '--porcelain', '--', rel]) !== '';
        for (const k of changed) {
          if (markedHere.has(k)) continue;
          (localeEdited ? staleButEdited : stale).push(`${rel}  ${k}  (shared/strings/${file} changed since ${lastSha.slice(0, 7)})`);
        }
      }
    }
  }

  const here = snapshot(code);
  for (const [key, val] of here) {
    const enVal = english.get(key);
    if (enVal !== undefined && enVal === val && /[A-Za-z]{4,}/.test(val) && !/^\$\{|=>/.test(val)) sameAsEnglish.push(key);
  }

  todoTotal += todos.length;
  staleTotal += stale.length;
  console.log(`\n== ${code} ==`);
  console.log(`  i18n-todo markers: ${todos.length}`);
  for (const t of todos) console.log('    ' + t);
  console.log(`  English changed since locale last committed: ${stale.length}`);
  for (const s of stale) console.log('    ' + s);
  if (staleButEdited.length) {
    console.log(`  … same, but locale file has uncommitted edits (re-checked in working tree?): ${staleButEdited.length}`);
    for (const s of staleButEdited) console.log('    ' + s);
  }
  console.log(`  identical to English (no marker; usually product names/tokens): ${sameAsEnglish.length}${showIdentical ? '' : '  (--show-identical to list)'}`);
  if (showIdentical) for (const k of sameAsEnglish) console.log('    ' + k);
}
setLocale('en');

console.log(`\nverify:i18n-translations — ${todoTotal} i18n-todo marker(s), ${staleTotal} possibly stale translation(s) across ${locales.length} locales.`);
if (todoTotal === 0 && staleTotal === 0) console.log('✅ Translations are up to date with the English catalog.');
else console.log(`${strict ? '❌' : '⚠️ '} Run /update-translations to translate the marked keys and re-check the stale ones.`);
if (strict && (todoTotal > 0 || staleTotal > 0)) process.exit(1);
