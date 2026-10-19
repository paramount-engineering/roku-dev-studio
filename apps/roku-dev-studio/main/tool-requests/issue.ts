/**
 * GitHub issue draft + link parsing for Tool Requests (design sections 10 and 11). The repository is
 * the app's single configured one (shared/github-repo.ts) — the same identity the auto-updater,
 * crash reports and the About dialog use, so a fork gets its own flow with no extra setting.
 *
 * Nothing here talks to GitHub: the draft is a prefilled `issues/new` URL the user opens in their
 * browser, and the user presses Create there.
 */
import { GITHUB_OWNER, GITHUB_REPO, GITHUB_REPO_URL } from '../../shared/github-repo';
import { TOOL_REQUEST_ISSUE_AGENT_MARKER,
  TOOL_REQUEST_ISSUE_LABELS,
  TOOL_REQUEST_ISSUE_TITLE_PREFIX,
  TOOL_REQUEST_ISSUE_URL_MAX_LENGTH,
  type ToolRequestIssueDraft,
  type ToolRequestMatch,
  type ToolRequestRecord
} from '../../shared/tool-requests-types';
import { S } from '../../shared/strings/index';

/**
 * GitHub renders the body as GFM + inline HTML, so every agent-written value is made literal:
 * backslash-escape the ASCII punctuation markdown interprets (`\ \` * _ [ ] < > # ! | ~`) plus a
 * leading list/quote marker (`-`, `+`, `>`, `1.`). `<host>` placeholders therefore render as text
 * instead of vanishing as unknown HTML tags, and no heading, link, image or blockquote can be
 * injected; `|` stays escaped so a table cell cannot split its row.
 */
export function escapeMarkdown(text: string): string {
  return text
    .replace(/[\\`*_[\]<>#!|~]/g, (ch) => `\\${ch}`)
    .replace(/^(\d+)\./, '$1\\.')
    .replace(/^[-+]/, (ch) => `\\${ch}`);
}

/** Section 10 body template, verbatim. Token impact omitted when `none`; Agent line per checkbox. */
export function buildIssueBody(record: ToolRequestRecord, opts: { includeAgentInfo: boolean; possibleDuplicateOf?: ToolRequestMatch[] }): string {
  const e = escapeMarkdown;
  const lines: string[] = [
    `> Generated from an AI agent request in Roku Dev Studio (v${record.rds_version}). Reviewed and edited by the user before posting.`,
    ''
  ];
  if (opts.possibleDuplicateOf?.length) {
    for (const m of opts.possibleDuplicateOf) lines.push(`Possible duplicate of an existing request: ${e(m.proposed_name)} — ${e(m.summary)}`);
    lines.push('');
  }
  lines.push('## Summary', e(record.summary), '');
  lines.push('## Problem', e(record.problem));
  // Notes added later via add_tool_request_context (and folded in by merges) belong with the problem.
  if (record.extra_context.length) {
    lines.push('', 'Additional context from later reports:');
    for (const c of record.extra_context) lines.push(`- ${e(c.note)}`);
  }
  lines.push('');
  lines.push('## Existing tools considered');
  if (record.existing_tools_considered.length) for (const t of record.existing_tools_considered) lines.push(`- ${e(t)}`);
  else lines.push('none');
  lines.push('');
  lines.push('## Why they were not enough', e(record.why_insufficient), '');
  lines.push('## Workaround used', record.workaround_used ? e(record.workaround_used) : 'none', '');
  lines.push('## Proposed inputs', '| Name | Type | Required | Description |', '| --- | --- | --- | --- |');
  for (const i of record.proposed_inputs) lines.push(`| ${e(i.name)} | ${i.type} | ${i.required ? 'yes' : 'no'} | ${e(i.description)} |`);
  lines.push('');
  lines.push('## Expected output', e(record.expected_output), '');
  lines.push('## Example call', e(record.example_call), '');
  if (record.efficiency_impact !== 'none') {
    lines.push('## Token impact', `${record.efficiency_impact}: ${record.efficiency_note ? e(record.efficiency_note) : 'none'}`, '');
  }
  lines.push(`**Category:** ${record.category}  **Impact:** ${record.impact}  **Reported:** ${record.reports_count} time(s)`);
  if (opts.includeAgentInfo) {
    const agent = record.agent_client ? e(`${record.agent_client.name}${record.agent_client.version ? ` ${record.agent_client.version}` : ''}`) : 'unknown';
    lines.push(`${TOOL_REQUEST_ISSUE_AGENT_MARKER} ${agent}, model (self-reported): ${record.reported_model ? e(record.reported_model) : 'unknown'}`);
  }
  return lines.join('\n');
}

/**
 * Title + body → prefilled URL. When the encoded URL would exceed TOOL_REQUEST_ISSUE_URL_MAX_LENGTH
 * the URL carries only title + labels (`body_in_url: false`) and the caller copies the body instead.
 */
export function buildIssueUrl(title: string, body: string): ToolRequestIssueDraft {
  const base = `${GITHUB_REPO_URL}/issues/new?title=${encodeURIComponent(title)}`;
  const labels = `&labels=${encodeURIComponent(TOOL_REQUEST_ISSUE_LABELS)}`;
  const full = `${base}&body=${encodeURIComponent(body)}${labels}`;
  if (full.length <= TOOL_REQUEST_ISSUE_URL_MAX_LENGTH) return { title, body, url: full, body_in_url: true };
  return { title, body, url: `${base}${labels}`, body_in_url: false };
}

export function buildIssueDraft(record: ToolRequestRecord, opts: { includeAgentInfo: boolean; possibleDuplicateOf?: ToolRequestMatch[] }): ToolRequestIssueDraft {
  return buildIssueUrl(`${TOOL_REQUEST_ISSUE_TITLE_PREFIX}${record.summary}`, buildIssueBody(record, opts));
}

const ISSUE_URL_RE = /^https?:\/\/(?:www\.)?github\.com\/([^/\s]+)\/([^/\s]+)\/(issues|pull)\/(\d+)\/?(?:[?#].*)?$/i;

/** Section 11: accepts only `github.com/<owner>/<repo>/issues/<n>` for THIS app's repository. */
export function parseIssueUrl(url: string): { ok: true; number: number; url: string } | { ok: false; error: string } {
  const m = ISSUE_URL_RE.exec(String(url ?? '').trim());
  if (!m) return { ok: false, error: S.toolRequests.linkErrorNotIssueUrl(GITHUB_REPO_URL) };
  const [, owner, repo, kind, num] = m;
  if (owner.toLowerCase() !== GITHUB_OWNER.toLowerCase() || repo.toLowerCase() !== GITHUB_REPO.toLowerCase()) {
    return { ok: false, error: S.toolRequests.linkErrorOtherRepo };
  }
  if (kind.toLowerCase() === 'pull') return { ok: false, error: S.toolRequests.linkErrorPullRequest };
  const number = Number(num);
  if (!Number.isSafeInteger(number) || number <= 0) return { ok: false, error: S.toolRequests.linkErrorNotIssueUrl(GITHUB_REPO_URL) };
  return { ok: true, number, url: `${GITHUB_REPO_URL}/issues/${number}` };
}
