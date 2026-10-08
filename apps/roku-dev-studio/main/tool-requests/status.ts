/**
 * Unauthenticated GitHub issue status read for Tool Requests (design section 11). One conditional
 * GET per linked issue (`If-None-Match` from the stored ETag) so unchanged issues do not spend the
 * 60/hour anonymous quota. Reads ONLY state, state_reason, labels, assignee, updated_at — no request
 * text is ever sent. Never throws: every failure lands in `issue.last_error` so the modal can show
 * the last known status with a quiet inline message.
 */
import { GITHUB_API_REPO_URL } from '../../shared/github-repo';
import { TOOL_REQUEST_ISSUE_STATE_REASONS, type ToolRequestIssue } from '../../shared/tool-requests-types';
import { oneOf } from './sanitize';
import { S } from '../../shared/strings/index';

export type IssueStatusFetch = { kind: 'updated' | 'not_modified' | 'error'; issue: ToolRequestIssue };

export async function fetchIssueStatus(issue: ToolRequestIssue, fetchImpl: typeof fetch = fetch, now: () => Date = () => new Date()): Promise<IssueStatusFetch> {
  const checked = now().toISOString();
  const fail = (error: string): IssueStatusFetch => ({ kind: 'error', issue: { ...issue, last_checked: checked, last_error: error } });
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'roku-dev-studio' };
  if (issue.etag) headers['If-None-Match'] = issue.etag;

  let res: Response;
  try {
    res = await fetchImpl(`${GITHUB_API_REPO_URL}/issues/${issue.number}`, { headers });
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
  if (res.status === 304) return { kind: 'not_modified', issue: { ...issue, last_checked: checked, last_error: null } };
  if (res.status === 403 || res.status === 429) return fail(S.toolRequests.statusErrorRateLimit(res.headers.get('x-ratelimit-remaining')));
  if (!res.ok) return fail(S.toolRequests.statusErrorHttp(res.status));

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await res.json();
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return fail(S.toolRequests.statusErrorBadBody);
    body = parsed as Record<string, unknown>;
  } catch {
    return fail(S.toolRequests.statusErrorBadBody);
  }
  if ('pull_request' in body) return fail(S.toolRequests.statusErrorPullRequest);
  if (body.state !== 'open' && body.state !== 'closed') return fail(S.toolRequests.statusErrorBadBody);

  const reason = body.state_reason;
  const labels = Array.isArray(body.labels)
    ? body.labels.map((l: unknown) => (typeof l === 'object' && l !== null ? (l as { name?: unknown }).name : l)).filter((n): n is string => typeof n === 'string')
    : [];
  const assignee = typeof body.assignee === 'object' && body.assignee !== null ? (body.assignee as { login?: unknown }).login : null;
  return {
    kind: 'updated',
    issue: {
      ...issue,
      state: body.state,
      state_reason: oneOf(reason, TOOL_REQUEST_ISSUE_STATE_REASONS, null),
      labels,
      assignee: typeof assignee === 'string' ? assignee : null,
      updated_at: typeof body.updated_at === 'string' ? body.updated_at : null,
      etag: res.headers.get('etag'),
      last_checked: checked,
      last_error: null
    }
  };
}
