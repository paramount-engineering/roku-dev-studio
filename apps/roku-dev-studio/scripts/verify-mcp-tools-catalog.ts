/**
 * Guard: every tool name `roku-dev-studio-mcp` actually registers must appear in every place that
 * lists them for a human — the in-app "View MCP Tools" reference modal and the MCP package's own
 * README — and vice versa. Both are hand-maintained by design: their
 * prose/descriptions are curated copy (the in-app modal's is even translated), not the tool's long
 * agent-facing `description`, so this does not generate any of them; it just fails loudly when one
 * drifts from the real catalog.
 *
 * The real tool catalog can't be `import`ed directly here: tools.ts pulls in a custom esbuild
 * loader (`.md` prose files) that only its own build.mjs configures, and evaluating the whole
 * MCP server module graph is more than a name-list check needs. Instead this statically scans
 * source text for the same declarative patterns both sides already use:
 *   - packages/roku-dev-studio-api/lib/operations.ts: every `RokuOp.id` (auto-wrapped into an
 *     MCP tool by `opToMcpTool` in tools.ts — `OP_BACKED_TOOLS`).
 *   - packages/roku-dev-studio-mcp/src/tools.ts: every hand-written `Tool.name` in
 *     DISCOVERY_TOOLS / BRIDGE_TOOLS / NETWORK_INSPECTOR_TOOLS / DEBUGGER_TOOLS.
 *   - apps/roku-dev-studio/shared/mcp-tools-catalog.ts: the GENERATED module the in-app
 *     "View MCP Tools" modal renders from (written by the MCP package's gen-docs next to
 *     docs/mcp-tools.json) — it goes stale when tools.ts changes without `npm run docs`.
 *   - shared/strings/settings.ts `mcpToolDescriptions`: the translated one-line summary the
 *     modal shows per tool — one key per real tool.
 *   - packages/roku-dev-studio-mcp/README.md: every backtick-quoted name in a "## Tool catalog"
 *     table's first cell, plus the ALL_OPS enumeration paragraph and the "refresh" count sentence.
 *
 * It also pins the GROUPING: the generated catalog's categories must equal tools.ts's
 * TOOL_CATEGORY_GROUPS (same groups, same order, same members), docs/mcp-tools.json must list the
 * same tools as the generated module, and the modal's CATEGORY_KEYS map must cover exactly those
 * category names with keys that exist in S.settings.mcpToolCategories.
 *
 *   cd apps/roku-dev-studio && npm run verify:mcp-tools
 */
import { readFileSync } from 'fs';
import path from 'path';

const appDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appDir, '../..');

const operationsPath = path.join(repoRoot, 'packages/roku-dev-studio-api/lib/operations.ts');
const toolsPath = path.join(repoRoot, 'packages/roku-dev-studio-mcp/src/tools.ts');
// Hand-written tools also live in src/tool-requests.ts (the Agent Tool Requests trio, registered
// from tools.ts via buildToolRequestTools). Its names are scanned the same way; TOOL_CATEGORY_GROUPS
// still lives in tools.ts alone.
const toolRequestsPath = path.join(repoRoot, 'packages/roku-dev-studio-mcp/src/tool-requests.ts');
const modalPath = path.join(appDir, 'renderer/components/settings/mcp-tools-modal.ts');
const catalogPath = path.join(appDir, 'shared/mcp-tools-catalog.ts');
const docsJsonPath = path.join(repoRoot, 'docs/mcp-tools.json');
const mcpReadmePath = path.join(repoRoot, 'packages/roku-dev-studio-mcp/README.md');
const settingsStringsPath = path.join(appDir, 'shared/strings/settings.ts');

/** All `<key>: '<snake_case>'` matches at the start of a line (ignoring leading whitespace) —
 *  matches how every `RokuOp.id` / hand-written `Tool.name` is declared: one per line, as the
 *  first thing after the property name, a plain string literal (never an interpolation). */
function scanLeadingKeyValues(src: string, key: string): Set<string> {
  const re = new RegExp(`^\\s*${key}:\\s*'([a-zA-Z][a-zA-Z0-9_]*)'`, 'gm');
  const out = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) out.add(m[1]);
  return out;
}

const operationsSrc = readFileSync(operationsPath, 'utf8');
const toolsSrc = readFileSync(toolsPath, 'utf8');
const toolRequestsSrc = readFileSync(toolRequestsPath, 'utf8');
const mcpReadmeSrc = readFileSync(mcpReadmePath, 'utf8');

const opBackedNames = scanLeadingKeyValues(operationsSrc, 'id');
const bespokeNames = scanLeadingKeyValues(`${toolsSrc}\n${toolRequestsSrc}`, 'name');
const realNames = new Set<string>();
opBackedNames.forEach((n) => realNames.add(n));
bespokeNames.forEach((n) => realNames.add(n));

function diffAgainstReal(surfaceNames: Set<string>): { missing: string[]; stale: string[] } {
  const missing: string[] = [];
  realNames.forEach((n) => {
    if (!surfaceNames.has(n)) missing.push(n);
  });
  missing.sort();
  const stale: string[] = [];
  surfaceNames.forEach((n) => {
    if (!realNames.has(n)) stale.push(n);
  });
  stale.sort();
  return { missing, stale };
}

// ── Surface 1: the generated catalog the in-app "View MCP Tools" modal renders from ──────────
type CatalogTool = { name: string; category: string };
type Catalog = { categories: string[]; tools: CatalogTool[] };
function parseCatalogModule(src: string): Catalog {
  const at = src.indexOf('= {');
  if (at < 0) throw new Error('shared/mcp-tools-catalog.ts: object literal not found');
  return JSON.parse(src.slice(at + 2).replace(/;\s*$/, '')) as Catalog;
}
const catalog = parseCatalogModule(readFileSync(catalogPath, 'utf8'));
const catalogNames = new Set(catalog.tools.map((t) => t.name));
const docsJsonNames = new Set((JSON.parse(readFileSync(docsJsonPath, 'utf8')) as Catalog).tools.map((t) => t.name));
const summaryNames = new Set<string>();
{
  const settingsSrc = readFileSync(settingsStringsPath, 'utf8');
  const block = /mcpToolDescriptions:\s*\{([\s\S]*?)\n  \},/.exec(settingsSrc)?.[1] ?? '';
  const keyRe = /^\s*([a-zA-Z][a-zA-Z0-9_]*):\s*['"`]/gm;
  let km: RegExpExecArray | null;
  while ((km = keyRe.exec(block)) !== null) summaryNames.add(km[1]);
}

// ── Surface 2: packages/roku-dev-studio-mcp/README.md ───────────────────────
const readmeNames = new Set<string>();
let readmeStatedCounts: { total: number; handWritten: number; opBacked: number } | null = null;
{
  const sectionMatch = /## Tool catalog[\s\S]*?(?=\n## )/.exec(mcpReadmeSrc);
  const section = sectionMatch ? sectionMatch[0] : '';
  // Markdown table rows whose first cell is one or more backtick-quoted plain identifiers
  // (excludes rows like `| \`readOnlyHint: true\` | ... |`, whose backtick content isn't a
  // bare identifier, and any table outside this section since matching stops at the next `## `).
  const rowRe = /^\|\s*((?:`[a-zA-Z][a-zA-Z0-9_]*`,?\s*)+)\|/gm;
  let rm: RegExpExecArray | null;
  while ((rm = rowRe.exec(section)) !== null) {
    const nameRe = /`([a-zA-Z][a-zA-Z0-9_]*)`/g;
    let nm: RegExpExecArray | null;
    while ((nm = nameRe.exec(rm[1])) !== null) readmeNames.add(nm[1]);
  }
  // The comma-separated ALL_OPS enumeration paragraph.
  const listMatch = /Today that produces these tools[^\n]*\n\n([^\n]+)\./.exec(section);
  if (listMatch) {
    const nameRe = /`([a-zA-Z][a-zA-Z0-9_]*)`/g;
    let nm: RegExpExecArray | null;
    while ((nm = nameRe.exec(listMatch[1])) !== null) readmeNames.add(nm[1]);
  }
  const countMatch = /(\d+)\s+tools\s+\((\d+)\s+bespoke\s*\+\s*(\d+)\s+op-backed\)/.exec(mcpReadmeSrc);
  if (countMatch) {
    readmeStatedCounts = {
      total: parseInt(countMatch[1], 10),
      handWritten: parseInt(countMatch[2], 10),
      opBacked: parseInt(countMatch[3], 10)
    };
  }
}

console.log(
  `verify:mcp-tools — ${realNames.size} real tools (${opBackedNames.size} op-backed, ` +
    `${bespokeNames.size} hand-written).`
);

let failed = false;

function reportSurface(label: string, names: Set<string>): void {
  const { missing, stale } = diffAgainstReal(names);
  if (missing.length === 0 && stale.length === 0) {
    console.log(`✅ ${label}: ${names.size} tools listed, matches the real catalog.`);
    return;
  }
  failed = true;
  console.error(`\n❌ ${label}: ${names.size} tools listed, but drifted from the real catalog.`);
  if (missing.length) {
    console.error(`   Missing (exist but not listed):`);
    for (const n of missing) console.error('     ' + n);
  }
  if (stale.length) {
    console.error(`   Stale (listed but no longer exist):`);
    for (const n of stale) console.error('     ' + n);
  }
}

reportSurface('shared/mcp-tools-catalog.ts (generated — run `npm run docs -w roku-dev-studio-mcp`)', catalogNames);
reportSurface('docs/mcp-tools.json (generated by the same command)', docsJsonNames);
reportSurface('settings.ts mcpToolDescriptions (one-line summaries)', summaryNames);
reportSurface('roku-dev-studio-mcp/README.md', readmeNames);

if (readmeStatedCounts) {
  const wantTotal = realNames.size;
  const wantHandWritten = bespokeNames.size;
  const wantOpBacked = opBackedNames.size;
  if (
    readmeStatedCounts.total !== wantTotal ||
    readmeStatedCounts.handWritten !== wantHandWritten ||
    readmeStatedCounts.opBacked !== wantOpBacked
  ) {
    failed = true;
    console.error(
      `\n❌ roku-dev-studio-mcp/README.md's refresh-count sentence says ` +
        `"${readmeStatedCounts.total} tools (${readmeStatedCounts.handWritten} bespoke + ${readmeStatedCounts.opBacked} op-backed)" ` +
        `— real is "${wantTotal} tools (${wantHandWritten} bespoke + ${wantOpBacked} op-backed)".`
    );
  }
}

// ── Grouping parity: generated catalog ↔ tools.ts TOOL_CATEGORY_GROUPS; modal label map ↔ both ──
{
  type Group = { label: string; names: string[] };
  const namesIn = (src: string): string[] => {
    const out: string[] = [];
    const re = /'([a-zA-Z][a-zA-Z0-9_]*)'/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) out.push(m[1]);
    return out;
  };

  const docsGroups: Group[] = [];
  const groupsBlock = /TOOL_CATEGORY_GROUPS[^=]*=\s*\{([\s\S]*?)\n\};/.exec(toolsSrc)?.[1] ?? '';
  // Keys are either quoted ('Telnet & Console') or bare identifiers (Sideloading).
  const docsRe = /(?:'([^']+)'|([A-Za-z]+)):\s*\[([\s\S]*?)\]/g;
  let dm: RegExpExecArray | null;
  while ((dm = docsRe.exec(groupsBlock)) !== null) docsGroups.push({ label: dm[1] ?? dm[2], names: namesIn(dm[3]) });

  const catalogGroups: Group[] = catalog.categories.map((label) => ({
    label,
    names: catalog.tools.filter((t) => t.category === label).map((t) => t.name)
  }));

  const fmt = (g: Group[]): string => g.map((x) => `${x.label}: ${x.names.join(', ')}`).join('\n     ');
  if (catalogGroups.length === 0 || JSON.stringify(catalogGroups) !== JSON.stringify(docsGroups)) {
    failed = true;
    console.error('\n❌ Grouping drift between the generated catalog and tools.ts TOOL_CATEGORY_GROUPS — rerun `npm run docs -w roku-dev-studio-mcp`.');
    console.error('   generated:\n     ' + fmt(catalogGroups));
    console.error('   tools.ts:\n     ' + fmt(docsGroups));
  } else {
    console.log(`✅ grouping: ${docsGroups.length} groups identical between the generated catalog and tools.ts.`);
  }

  // The modal maps each English category name to a translated label key.
  const modalSrc = readFileSync(modalPath, 'utf8');
  const mapBlock = /CATEGORY_KEYS[^=]*=\s*\{([\s\S]*?)\n\};/.exec(modalSrc)?.[1] ?? '';
  const mapRe = /(?:'([^']+)'|([A-Za-z]+)):\s*'([a-zA-Z]+)'/g;
  const mapped = new Map<string, string>();
  let mm: RegExpExecArray | null;
  while ((mm = mapRe.exec(mapBlock)) !== null) mapped.set(mm[1] ?? mm[2], mm[3]);
  const settingsSrc = readFileSync(settingsStringsPath, 'utf8');
  const catBlock = /mcpToolCategories:\s*\{([\s\S]*?)\n\s*\}/.exec(settingsSrc)?.[1] ?? '';
  const labelKeys = new Set<string>();
  const labelRe = /^\s*([a-zA-Z]+):\s*'/gm;
  let lm: RegExpExecArray | null;
  while ((lm = labelRe.exec(catBlock)) !== null) labelKeys.add(lm[1]);

  const wantLabels = docsGroups.map((g) => g.label);
  const missingLabels = wantLabels.filter((l) => !mapped.has(l));
  const staleLabels = [...mapped.keys()].filter((l) => !wantLabels.includes(l));
  const badKeys = [...mapped.values()].filter((k) => !labelKeys.has(k));
  if (missingLabels.length || staleLabels.length || badKeys.length) {
    failed = true;
    console.error('\n❌ mcp-tools-modal.ts CATEGORY_KEYS drifted.');
    if (missingLabels.length) console.error('   Categories with no label key: ' + missingLabels.join(', '));
    if (staleLabels.length) console.error('   Mapped categories that no longer exist: ' + staleLabels.join(', '));
    if (badKeys.length) console.error('   Label keys missing from S.settings.mcpToolCategories: ' + badKeys.join(', '));
  } else {
    console.log(`✅ category labels: ${mapped.size} categories mapped to S.settings.mcpToolCategories.`);
  }
}

if (failed) process.exit(1);
