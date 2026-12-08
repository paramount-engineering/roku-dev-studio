/**
 * The six Agent Skills in <repo>/skills/, served from the MCP server so an agent gets the same
 * recipes without installing anything in its host: `get_skill` (a tool, because every host can
 * call tools) and `roku-dev-studio://skills/<name>.md` (resources, for hosts that let the model
 * read them). The SKILL.md files stay the single source — esbuild's text loader inlines them at
 * build time, exactly like the prose under src/prose/. Adding a skill folder means adding one
 * import here; `npm run verify:skills` (repo root) fails when the two drift.
 */
import DEVICE_LOOP from '../../../skills/roku-dev-studio-device-loop/SKILL.md';
import DEBUGGING from '../../../skills/roku-dev-studio-debugging/SKILL.md';
import UI_INSPECTION from '../../../skills/roku-dev-studio-ui-inspection/SKILL.md';
import NETWORK_INSPECTOR from '../../../skills/roku-dev-studio-network-inspector/SKILL.md';
import ACTION_SCRIPTS from '../../../skills/roku-dev-studio-action-scripts/SKILL.md';
import PERFORMANCE from '../../../skills/roku-dev-studio-performance/SKILL.md';

export type Skill = {
  /** Frontmatter `name` — also the folder name and the host's skill id. */
  name: string;
  /** Frontmatter `description` — what the skill is for; hosts match tasks against it. */
  description: string;
  /** From the body's "Revision N of this skill." line — bumped on every content change (verify:skills enforces it). */
  revision: number;
  /** The skill body (frontmatter stripped), ready to follow. */
  markdown: string;
};

/** One command installs the same files host-natively, so the host auto-loads them by task. */
export const SKILLS_INSTALL_COMMAND = 'npx skills add paramount-engineering/roku-dev-studio -g';

/** Same pattern as scripts/verify-skills.mjs (which cannot import this TS module). */
const REVISION_LINE = /^Revision (\d+) of this skill\./m;

function parseSkill(raw: string): Skill {
  raw = raw.replace(/\r\n/g, '\n');
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(raw);
  if (!fm) throw new Error('SKILL.md without frontmatter');
  const field = (key: string): string => (new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(fm[1]) || [])[1]?.trim() ?? '';
  const markdown = raw.slice(fm[0].length).trim();
  const rev = REVISION_LINE.exec(markdown);
  if (!rev) throw new Error(`skill ${field('name')}: no "Revision N of this skill." line`);
  return { name: field('name'), description: field('description'), revision: Number(rev[1]), markdown };
}

export const SKILLS: readonly Skill[] = [
  DEVICE_LOOP,
  DEBUGGING,
  UI_INSPECTION,
  NETWORK_INSPECTOR,
  ACTION_SCRIPTS,
  PERFORMANCE
].map(parseSkill);

export const SKILL_NAMES: readonly string[] = SKILLS.map((s) => s.name);

export function getSkill(name: string): Skill | undefined {
  return SKILLS.find((s) => s.name === name);
}

export const SKILL_RESOURCE_PREFIX = 'roku-dev-studio://skills/';

export type SkillIndexEntry = { name: string; revision: number; description: string; resourceUri: string };

/** What `get_skill` with no name returns: enough to pick a skill and to see whether a loaded copy is behind. */
export function skillIndex(): SkillIndexEntry[] {
  return SKILLS.map((s) => ({ name: s.name, revision: s.revision, description: s.description, resourceUri: skillResourceUri(s.name) }));
}

export function skillResourceUri(name: string): string {
  return `${SKILL_RESOURCE_PREFIX}${name}.md`;
}

/** The skill a `roku-dev-studio://skills/<name>.md` URI names, if any. */
export function skillForResourceUri(uri: string): Skill | undefined {
  if (!uri.startsWith(SKILL_RESOURCE_PREFIX) || !uri.endsWith('.md')) return undefined;
  return getSkill(uri.slice(SKILL_RESOURCE_PREFIX.length, -'.md'.length));
}
