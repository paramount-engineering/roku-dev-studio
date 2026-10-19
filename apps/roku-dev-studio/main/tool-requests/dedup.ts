/**
 * Duplicate prevention for Tool Requests (design section 7). Pure functions over already-sanitized
 * text; no I/O. Thresholds come from TOOL_REQUEST_DEDUP (section 18 knobs).
 *
 * The numeric Jaccard score never leaves this module: callers get a similarity BAND (`high` /
 * `medium`) so an agent cannot tune a request to slip just under the threshold.
 */
import * as crypto from 'crypto';
import { TOOL_REQUEST_DEDUP, TOOL_REQUEST_TOOL_NAMES, type ToolRequestFields, type ToolRequestMatch, type ToolRequestRecord } from '../../shared/tool-requests-types';
import { requestIssueStatus } from '../../shared/tool-requests-status';
import { normalizeText } from './sanitize';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'by', 'from', 'at', 'as', 'is', 'are', 'be', 'was',
  'were', 'it', 'its', 'this', 'that', 'these', 'those', 'into', 'not', 'no', 'can', 'could', 'would', 'should', 'when',
  'while', 'which', 'what', 'one', 'all', 'any', 'each', 'than', 'then', 'so', 'if', 'but', 'also', 'i', 'we', 'you',
  'they', 'them', 'their', 'our', 'my', 'has', 'have', 'had', 'do', 'does', 'did', 'up', 'out', 'over', 'about', 'after',
  'before', 'between', 'during', 'without', 'within', 'via', 'per', 'there', 'here', 'only', 'just', 'very', 'more',
  'most', 'some', 'such', 'other', 'tool', 'tools', 'roku'
]);

/**
 * Light suffix stemming for tokens longer than 4 chars: -ing (len > 6) → -ed → -es (only after
 * s/x/z/ch/sh) → -s (unless after s/u), then one trailing `e` when what is left is longer than 4,
 * so device/devices, parse/parsing, response/responses and status/statuses converge.
 */
function stem(token: string): string {
  if (token.length <= 4) return token;
  let t = token;
  if (t.endsWith('ing') && t.length > 6) t = t.slice(0, -3);
  else if (t.endsWith('ed')) t = t.slice(0, -2);
  else if (/(?:s|x|z|ch|sh)es$/.test(t)) t = t.slice(0, -2);
  else if (t.endsWith('s') && !/[su]s$/.test(t)) t = t.slice(0, -1);
  if (t.length > 4 && t.endsWith('e')) t = t.slice(0, -1);
  return t;
}

/** Lowercase, split on non-alphanumerics, drop stop-words and 1-char tokens, light stemming. */
export function tokenize(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 2 || STOP_WORDS.has(raw)) continue;
    out.add(stem(raw));
  }
  return out;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Lowercase, strip non-alphanumerics — `assert_request_status` ≡ `AssertRequestStatus`. */
export function normalizeToolName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const containment = (wanted: ReadonlyArray<string>, doc: Set<string>): number => (wanted.length ? wanted.filter((t) => doc.has(t)).length / wanted.length : 0);

/** The first sentence of a tool description (the joined MCP description string). */
export function firstSentence(description: string): string {
  return description.split(/\.\s|\.$/)[0] ?? description;
}

/**
 * Section 7 step 1: the proposed name IS an existing tool, or the summary is contained in an existing
 * tool's name + description. Containment is IDF-aware: summary tokens that occur in the name +
 * description of `commonTokenDocFreq` or more tools ("network", "device", "return") carry no signal
 * and are ignored; the informative tokens must all be present (≤ 3 of them) or at least
 * `alreadyAvailableContainment` of them, AND the whole summary must still reach that containment —
 * otherwise "Pause capturing network events" would land on `debugger_pause` through "pause" alone.
 * The Tool Requests trio is excluded: its descriptions coach the very vocabulary a request uses.
 * Returns the best-fitting tool's name or null.
 */
export function findAlreadyAvailable(fields: ToolRequestFields, knownTools: ReadonlyArray<{ name: string; description: string }>): string | null {
  const wanted = normalizeToolName(fields.proposed_name);
  const byName = knownTools.find((t) => normalizeToolName(t.name) === wanted);
  if (byName) return byName.name;
  const summary = [...tokenize(fields.summary)];
  if (summary.length < 2) return null;
  // Judge a tool by what it DOES — its name + first sentence. Later sentences cross-reference other
  // tools ("feeds debugger_evaluate", "prefer debugger_get_variables") and would lend a tool the
  // vocabulary of its neighbours: "evaluate an expression in every frame" matched the call-stack tool
  // purely through such a reference.
  const docs = knownTools
    .filter((t) => !(TOOL_REQUEST_TOOL_NAMES as ReadonlyArray<string>).includes(t.name))
    .map((t) => ({ name: t.name, tokens: tokenize(`${t.name.replace(/_/g, ' ')} ${firstSentence(t.description)}`) }));
  const df = new Map<string, number>();
  for (const d of docs) for (const tok of d.tokens) df.set(tok, (df.get(tok) ?? 0) + 1);
  const informative = summary.filter((tok) => (df.get(tok) ?? 0) < TOOL_REQUEST_DEDUP.commonTokenDocFreq);
  if (!informative.length) return null;
  const needed = informative.length <= 3 ? 1 : TOOL_REQUEST_DEDUP.alreadyAvailableContainment;
  let best: { name: string; score: number } | null = null;
  for (const d of docs) {
    const info = containment(informative, d.tokens);
    const all = containment(summary, d.tokens);
    if (info < needed || all < TOOL_REQUEST_DEDUP.alreadyAvailableContainment) continue;
    if (!best || info + all > best.score) best = { name: d.name, score: info + all };
  }
  return best?.name ?? null;
}

/**
 * Section 7 step 3: existing requests (incl. archived + dismissed) whose normalized name matches, or
 * whose summary+problem Jaccard overlap is at/above the threshold AND whose summaries alone overlap
 * by at least `summaryMinOverlap` (a shared boilerplate `problem` is not a duplicate). Best first;
 * band only.
 */
export function findSimilarRequests(
  fields: ToolRequestFields,
  existing: ReadonlyArray<ToolRequestRecord>,
  knownToolNames: ReadonlyArray<string>
): ToolRequestMatch[] {
  const wantedName = normalizeToolName(fields.proposed_name);
  const wanted = tokenize(`${fields.summary} ${fields.problem}`);
  const wantedSummary = tokenize(fields.summary);
  const scored: Array<{ score: number; record: ToolRequestRecord }> = [];
  for (const r of existing) {
    const nameMatch = normalizeToolName(r.proposed_name) === wantedName;
    const score = jaccard(wanted, tokenize(`${r.summary} ${r.problem}`));
    // A name match is the strongest signal: rank it above even a perfect text overlap (score 1).
    if (nameMatch) scored.push({ score: 2, record: r });
    else if (score >= TOOL_REQUEST_DEDUP.similarThreshold && jaccard(wantedSummary, tokenize(r.summary)) >= TOOL_REQUEST_DEDUP.summaryMinOverlap) {
      scored.push({ score, record: r });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.map(({ score, record: r }) => ({
    id: r.id,
    proposed_name: r.proposed_name,
    summary: r.summary,
    state: r.state,
    issue_status: requestIssueStatus(r, knownToolNames),
    archived: r.archived,
    similarity: score >= TOOL_REQUEST_DEDUP.highThreshold ? 'high' : 'medium'
  }));
}

/** sha256 hex of normalized name + '\n' + normalized summary — the only thing kept for "Don't suggest this again". */
export function declinedHash(proposedName: string, summary: string): string {
  return crypto
    .createHash('sha256')
    .update(`${normalizeToolName(proposedName)}\n${normalizeText(summary).toLowerCase()}`)
    .digest('hex');
}
