/**
 * Derived status of a tool request's linked GitHub issue (design section 11, "Status mapping").
 * ONE mapping used by main (agent-facing `issue_status` in list_tool_requests / duplicate matches,
 * the status-change detector in the refresh loop) and by the Settings window (status badges,
 * filters, saved views) — so the two can never disagree about what "Available" means.
 *
 * Pure + dependency-free (no Node, no DOM). `knownToolNames` is whichever live tool list the caller
 * has: the MCP server's TOOLS (sent over the bridge) in main, the in-app MCP Tools catalog in the
 * renderer. `Available` relies ONLY on that list plus the user's manual "Mark as Available" (which
 * overrides every issue state — the tool shipped even if the maintainer has not closed the issue).
 */
import type { ToolRequestIssue, ToolRequestIssueStatus, ToolRequestRecord } from './tool-requests-types.js';

const IN_PROGRESS_LABEL = /in[\s_-]?progress/i;

export function mapIssueStatus(
  issue: ToolRequestIssue | null,
  proposedName: string,
  knownToolNames: ReadonlyArray<string>,
  markedAvailable: boolean
): ToolRequestIssueStatus | null {
  // The user's manual "Mark as Available" is an override: it wins over whatever the issue says.
  if (markedAvailable) return 'available';
  if (!issue) return null;
  if (issue.state === 'open') {
    if (issue.assignee || issue.labels.some((l) => IN_PROGRESS_LABEL.test(l))) return 'in_progress';
    return 'open';
  }
  switch (issue.state_reason) {
    case 'not_planned':
      return 'declined';
    case 'duplicate':
      return 'duplicate';
    case 'completed':
    default:
      // A closed issue with no reason (older GitHub data) reads as completed.
      return knownToolNames.includes(proposedName) ? 'available' : 'done';
  }
}

/** Convenience over a stored record. */
export function requestIssueStatus(
  request: Pick<ToolRequestRecord, 'issue' | 'proposed_name' | 'marked_available'>,
  knownToolNames: ReadonlyArray<string>
): ToolRequestIssueStatus | null {
  return mapIssueStatus(request.issue, request.proposed_name, knownToolNames, request.marked_available);
}
