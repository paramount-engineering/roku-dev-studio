#!/usr/bin/env node
/**
 * Guard for skills/<name>/SKILL.md — the Agent Skills shipped for users of the MCP server.
 *
 *  - Frontmatter follows the Agent Skills spec: `name` equals the folder, kebab-case, ≤ 64 chars;
 *    `description` present and ≤ 1024 chars; body ≤ 500 lines.
 *  - Every MCP tool a skill names exists in the server's catalog (the generated
 *    apps/roku-dev-studio/shared/mcp-tools-catalog.ts), so a renamed or removed tool fails here
 *    instead of teaching agents a name that no longer exists. `rk_*` names are the forwarded
 *    Roku SDK tools, whose list depends on the linked project, so they are accepted by prefix.
 *    Checked: every backticked token containing an underscore, and the leading token of each
 *    line inside a non-JSON fenced block (the `tool { args }` example form).
 *  - Every body has a "Revision N of this skill." line and skills/revisions.json (the lock: revision +
 *    hash of the rest of the body) agrees with it, so an unnoticed content change fails. A deliberate edit
 *    re-locks with `npm run verify:skills -- --update`; the revision number is bumped only when a release
 *    is published (installed copies compare it against `get_skill`'s listing).
 *  - skills/README.md lists every skill folder, the MCP server inlines every folder
 *    (packages/roku-dev-studio-mcp/src/skills.ts) and its instructions index names every skill.
 *
 *   npm run verify:skills
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skillsDir = path.join(root, 'skills');
const catalogPath = path.join(root, 'apps/roku-dev-studio/shared/mcp-tools-catalog.ts');

const catalogText = readFileSync(catalogPath, 'utf8');
const catalog = JSON.parse(catalogText.slice(catalogText.indexOf('=') + 1).trim().replace(/;\s*$/, ''));
const toolNames = new Set(catalog.tools.map((t) => t.name));
const isTool = (name) => toolNames.has(name) || name.startsWith('rk_');

const update = process.argv.includes('--update');
const lockPath = path.join(skillsDir, 'revisions.json');
const lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8')) : {};
const nextLock = {};
// Same pattern as packages/roku-dev-studio-mcp/src/skills.ts.
const REVISION_LINE = /^Revision (\d+) of this skill\./m;

const errors = [];
const fail = (file, msg) => errors.push(`${path.relative(root, file)}: ${msg}`);

const readme = readFileSync(path.join(skillsDir, 'README.md'), 'utf8');
const serverSkillsPath = path.join(root, 'packages/roku-dev-studio-mcp/src/skills.ts');
const serverSkills = readFileSync(serverSkillsPath, 'utf8');
const instructionsPath = path.join(root, 'packages/roku-dev-studio-mcp/src/prose/server-instructions.md');
const instructions = readFileSync(instructionsPath, 'utf8');
const dirs = readdirSync(skillsDir).filter((d) => statSync(path.join(skillsDir, d)).isDirectory());
if (dirs.length === 0) fail(skillsDir, 'no skill folders found');

for (const dir of dirs) {
  const file = path.join(skillsDir, dir, 'SKILL.md');
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    fail(file, 'missing SKILL.md');
    continue;
  }
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!fm) {
    fail(file, 'no YAML frontmatter');
    continue;
  }
  const field = (key) => (new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(fm[1]) || [])[1]?.trim();
  const name = field('name');
  const description = field('description');
  if (name !== dir) fail(file, `frontmatter name "${name}" must equal the folder name "${dir}"`);
  if (!name || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 64) fail(file, `invalid skill name "${name}"`);
  if (!description) fail(file, 'missing description');
  else if (description.length > 1024) fail(file, `description is ${description.length} chars (max 1024)`);

  const body = text.slice(fm[0].length);
  const lines = body.split('\n');
  const rev = REVISION_LINE.exec(body);
  if (!rev) fail(file, 'missing the "Revision N of this skill." line under the title');
  const revision = rev ? Number(rev[1]) : 0;
  // Hash everything but the revision sentence, whitespace-insensitive, so only wording changes count.
  const sha256 = createHash('sha256').update(body.replace(rev?.[0] ?? '', '').replace(/\s+/g, ' ').trim()).digest('hex');
  nextLock[dir] = { revision, sha256 };
  const locked = lock[dir];
  if (!locked) {
    if (!update) fail(lockPath, `${dir} is not in the lock — run \`npm run verify:skills -- --update\``);
  } else if (locked.revision === revision && locked.sha256 === sha256) {
    // unchanged
  } else if (revision < locked.revision) {
    fail(file, `revision ${revision} is lower than the lock's ${locked.revision}`);
  } else if (revision === locked.revision) {
    // Between releases the revision stays put: a deliberate edit re-locks the hash with --update; an unnoticed one fails here.
    if (!update) fail(file, `content changed since revision ${revision} — run \`npm run verify:skills -- --update\` (bump the Revision line only when publishing a release)`);
  } else if (!update) {
    fail(lockPath, `${dir} is at revision ${revision} but the lock says ${locked.revision} — run \`npm run verify:skills -- --update\``);
  }
  if (lines.length > 500) fail(file, `body is ${lines.length} lines (keep under 500)`);

  const seen = new Set();
  const check = (token) => {
    if (seen.has(token) || isTool(token)) return;
    seen.add(token);
    fail(file, `mentions unknown MCP tool \`${token}\``);
  };
  for (const m of body.matchAll(/`([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b[^`]*`/g)) check(m[1]);
  for (const block of body.matchAll(/^```([a-z]*)\n([\s\S]*?)^```/gm)) {
    if (block[1] === 'json') continue;
    for (const line of block[2].split('\n')) {
      const lead = /^([a-z][a-z0-9_]*)\b/.exec(line);
      if (lead && (lead[1].includes('_') || toolNames.has(lead[1]))) check(lead[1]);
    }
  }
  if (!readme.includes(`\`${dir}\``)) fail(path.join(skillsDir, 'README.md'), `does not list ${dir}`);
  if (!serverSkills.includes(`skills/${dir}/SKILL.md`)) fail(serverSkillsPath, `does not import skills/${dir}/SKILL.md (the MCP server would not serve it)`);
  if (!instructions.includes(`\`${dir}\``)) fail(instructionsPath, `skills index does not name ${dir}`);
}
for (const m of serverSkills.matchAll(/skills\/([a-z0-9-]+)\/SKILL\.md/g)) {
  if (!dirs.includes(m[1])) fail(serverSkillsPath, `imports skills/${m[1]}/SKILL.md, which does not exist`);
}

for (const name of Object.keys(lock)) {
  if (!dirs.includes(name) && !update) fail(lockPath, `${name} is in the lock but has no folder — run \`npm run verify:skills -- --update\``);
}
if (update && errors.length === 0) {
  const sorted = Object.fromEntries(Object.keys(nextLock).sort().map((k) => [k, nextLock[k]]));
  writeFileSync(lockPath, JSON.stringify(sorted, null, 2) + '\n');
  console.log(`verify-skills: wrote ${path.relative(root, lockPath)}`);
}

if (errors.length) {
  console.error(`verify-skills: ${errors.length} problem(s)\n  ` + errors.join('\n  '));
  process.exit(1);
}
console.log(`verify-skills: ${dirs.length} skills OK against ${toolNames.size} catalog tools`);
