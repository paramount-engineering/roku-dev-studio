/**
 * UI strings for the Agent Tool Requests modal (Settings → MCP Server → Open Tool Requests;
 * renderer/components/settings/tool-requests-modal.ts). The Settings-row copy and the three
 * MCP tool descriptions live in `settings` next to their siblings.
 *
 * Parametrized strings are functions returning the composed text. Generic words (Save, Cancel,
 * Close, Delete, Refresh, Search, Clear, …) come from `common` — only Tool Requests copy belongs
 * here. Enum labels are keyed by the protocol value so the modal can look them up directly.
 */
export const toolRequests = {
  // Modal chrome
  modalTitle: 'Tool Requests',
  modalAria: 'Agent tool requests',
  countOf: (shown: number, total: number): string => `${shown} of ${total}`,

  // Toolbar: search, Show (All + the state labels below + archivedBadge), Sort
  searchPlaceholder: 'Search Name, Summary, Problem, Output, Notes…',
  showLabel: 'Show',
  showAll: 'All',
  sortLabel: 'Sort',
  selectAllVisible: 'Select All Shown Requests',

  sort: {
    newest: 'Newest',
    oldest: 'Oldest',
    reports: 'Most Reported',
    impact: 'Impact (Blocking First)',
    name: 'Name (A to Z)',
  },

  // Enum labels (badges, detail selects, Show options)
  filterGroups: {
    // Detail-pane meta label ("Origin: Agent").
    origin: 'Origin',
  },
  state: {
    new: 'New',
    reviewed: 'Reviewed',
    submitted: 'Submitted',
    dismissed: 'Dismissed',
  },
  issueStatus: {
    open: 'Open',
    in_progress: 'In Progress',
    done: 'Done',
    declined: 'Declined',
    duplicate: 'Duplicate',
    available: 'Available',
  },
  impact: {
    blocking: 'Blocking',
    slowed_down: 'Slowed Down',
    nice_to_have: 'Nice to Have',
  },
  token: {
    none: 'None',
    moderate: 'Moderate',
    significant: 'Significant',
  },
  // Category values are the protocol enum; shown as labels here.
  category: {
    network: 'Network',
    debugger: 'Debugger',
    console: 'Console',
    device: 'Device',
    scripts: 'Scripts',
    other: 'Other',
  },
  origin: {
    agent: 'Agent',
    imported: 'Imported',
  },
  extras: {
    // Row badge for requests the sanitizer flagged on open/edit.
    flagged: 'Flagged by Sanitizer',
  },
  archivedBadge: 'Archived',

  // List rows
  reportsCount: (n: number): string => `${n} report${n === 1 ? '' : 's'}`,
  reportsHint: (n: number): string => (n === 1 ? 'Reported once: the original request.' : `Reported ${n} times: the original request plus ${n - 1} agent note${n - 1 === 1 ? '' : 's'} (see Extra Context).`),
  tokenBadge: (label: string): string => `Tokens: ${label}`,
  selectRow: 'Select Request',

  // Empty states (design §13.1 / §14.1)
  emptyEnabled: 'No tool requests yet. When an agent suggests a tool that would make its work faster or more efficient, the request will appear here for you to review.',
  emptyDisabled: 'Agent Tool Requests is turned off. Turn it on in Settings → MCP Server to let agents suggest tools.',
  emptyFiltered: 'No requests match these filters',
  detailPlaceholder: 'Select a request to review it.',
  closeDetails: 'Close Details',
  groupRequest: 'Request',
  groupExisting: 'Existing Tools',
  groupProposal: 'Proposal',
  groupClassification: 'Classification',

  // Detail pane — field labels
  fields: {
    proposed_name: 'Proposed Name',
    summary: 'Summary',
    problem: 'Problem',
    existing_tools_considered: 'Existing Tools Considered',
    why_insufficient: 'Why They Were Not Enough',
    workaround_used: 'Workaround Used',
    proposed_inputs: 'Proposed Inputs',
    expected_output: 'Expected Output',
    example_call: 'Example Call',
    category: 'Category',
    impact: 'Impact',
    efficiency_impact: 'Token Impact',
    efficiency_note: 'Token Impact Note',
    reported_model: 'Reported Model',
  },
  existingToolsHint: 'Comma-separated tool names',
  inputName: 'Name',
  inputType: 'Type',
  inputRequired: 'Required',
  inputDescription: 'Description',
  addInput: 'Add Input',
  removeInput: 'Remove input',
  noInputs: 'No inputs proposed.',
  notReported: 'not reported',
  agentLabel: 'Agent',
  agentUnknown: 'Unknown client',
  rdsVersion: (v: string): string => `RDS v${v}`,
  saveChanges: 'Save Changes',
  discardChanges: 'Discard',
  unsavedChanges: 'Unsaved changes',
  discardedChanges: (name: string): string => `Changes to ${name} discarded`,
  saved: 'Changes saved.',
  sanitizerFlag: (reason: string): string => `Flagged by sanitizer: ${reason}`,
  fieldRejected: (reason: string): string => `Rejected: ${reason}`,

  // Detail pane — sections
  sectionExtraContext: 'Extra Context',
  noteMeta: (agent: string, model: string): string => `${agent} · model (self-reported): ${model}`,
  sectionIssue: 'GitHub Issue',
  issueNotLinked: 'Not linked to an issue yet.',
  issueNumber: (n: number): string => `Issue #${n}`,
  lastChecked: (when: string): string => `Last checked ${when}`,
  neverChecked: 'Not checked yet',
  markAvailable: 'Mark as Available',
  markedAvailable: 'Marked as Available',
  markAvailableDesc: 'Tool names can change during review. Mark this request available when the tool ships under another name.',
  sectionHistory: 'History',
  history: {
    created: 'Created',
    edited: 'Edited',
    linked: 'Issue linked',
    status_changed: 'Status changed',
    archived: 'Archived',
    unarchived: 'Unarchived',
    dismissed: 'Dismissed',
    undismissed: 'Restored',
    imported: 'Imported',
    merged: 'Merged',
    submitted: 'Marked as submitted',
    unsubmitted: 'Submission unmarked',
    marked_available: 'Marked as available',
    unmarked_available: 'Available mark removed',
    context_added: 'Note added by an agent',
  },
  metaCreated: (when: string): string => `Created ${when}`,
  metaUpdated: (when: string): string => `Updated ${when}`,

  // Footer actions (markSubmitted is the secondary button inside the Link Issue sheet)
  submitRequest: 'Submit',
  linkIssue: 'Link Issue',
  markSubmitted: 'Mark as Submitted',
  markedSubmitted: 'Marked as Submitted',
  archiveAction: 'Archive',
  unarchive: 'Unarchive',
  dismiss: 'Dismiss',
  restore: 'Restore',
  merge: 'Merge',
  moreActions: 'More Actions',

  // Submit to GitHub sheet (design §10)
  submitTitle: 'Submit MCP Tool Request',
  issueTitleLabel: 'Title',
  issueBodyLabel: 'Body',
  previewTab: 'Preview',
  markdownTab: 'Markdown',
  includeAgentInfo: 'Include Agent Info',
  submitConfirmLine: 'Issue once created will be public. Remove names, URLs, or any info that identifies your project.',
  submitCopiedBody: 'The issue body was too long for the link, so it was copied to your clipboard. Paste it into the issue on GitHub.',
  submitOpened: 'GitHub opened in your browser. Paste the issue URL below once it is created.',
  submitFailed: 'Could not open GitHub.',
  draftUnavailable: 'Could not build the issue draft.',

  // Link issue sheet (design §11)
  linkIssueIntro: 'Paste the URL of the issue you created so its status can be tracked here.',
  issueUrlPlaceholder: 'https://github.com/…/issues/123',
  linkAction: 'Link',
  linkFailed: 'Could not link this issue.',
  linkSuggest: (n: number, name: string): string => `Link issue #${n} to ${name}?`,

  // Delete sheet (design §9)
  deleteTitle: (n: number): string => (n === 1 ? 'Delete this request?' : `Delete ${n} requests?`),
  deleteBody: 'Deleting is permanent once the undo window passes.',
  dontSuggestAgain: "Don't Suggest this Again",
  dontSuggestAgainHint: 'Keeps only a hash of the name and summary so agents get a "previously declined" answer.',
  deletedToast: (n: number): string => (n === 1 ? 'Request deleted' : `${n} requests deleted`),
  undo: 'Undo',

  // Merge sheet
  mergeTitle: (n: number): string => `Merge ${n} Requests`,
  mergeIntro: 'Pick the primary request. The others are folded into it: report counts are added, notes are combined, and the primary keeps its issue link.',
  mergeAction: 'Merge into Primary',
  mergeNeedsTwo: 'Select at least two requests to merge.',
  merged: (n: number): string => `${n} requests merged.`,

  // Status refresh (design §11)
  statusChangedToast: (n: number): string => (n === 1 ? '1 request changed status' : `${n} requests changed status`),
  refreshNoChanges: 'Statuses are up to date.',
  refreshErrors: (n: number): string => (n === 1 ? '1 issue could not be checked.' : `${n} issues could not be checked.`),

  // Bulk confirmations (count-aware, design §14.1)
  confirmArchive: (n: number): string => (n === 1 ? 'Archive this request?' : `Archive ${n} requests?`),
  confirmUnarchive: (n: number): string => (n === 1 ? 'Unarchive this request?' : `Unarchive ${n} requests?`),
  confirmDismiss: (n: number): string => (n === 1 ? 'Dismiss this request?' : `Dismiss ${n} requests?`),
  confirmRestore: (n: number): string => (n === 1 ? 'Restore this request?' : `Restore ${n} requests?`),

  // Generic
  actionFailed: 'Something went wrong. Please try again.',

  // First-launch notice (design §13.2) — main-window banner, renderer/components/modals/tool-requests-notice.ts.
  // `linkHtml` is the trusted "Settings → MCP Server" button markup the module builds from `noticeLink`.
  noticeBodyHtml: (linkHtml: string): string => `Agents can now suggest new tools. Review them in ${linkHtml}. You can turn this off there.`,
  noticeLink: 'Settings → MCP Server',
  pendingNoticeBodyHtml: (n: number, linkHtml: string): string => `${n === 1 ? 'One tool request is' : `${n} tool requests are`} waiting for your review. ${linkHtml}`,
  pendingNoticeLink: 'Review Requests',

  // Link Issue / status refresh / import errors raised in main (main/tool-requests/{issue,status,service}.ts)
  // and shown verbatim in the modal. `linkErrorOtherRepo` wording is fixed by design §11.
  linkErrorOtherRepo: "This issue isn't in this app's repository.",
  linkErrorPullRequest: 'That is a pull request URL. Paste the issue URL instead.',
  linkErrorNotIssueUrl: (repoUrl: string): string => `Paste an issue URL from ${repoUrl}/issues.`,
  statusErrorPullRequest: 'The linked number is a pull request, not an issue.',
  statusErrorRateLimit: (remaining: string | null): string =>
    `GitHub's unauthenticated rate limit was reached${remaining !== null ? ` (${remaining} requests remaining)` : ''}. Status refresh will work again within the hour.`,
  statusErrorHttp: (status: number): string => `GitHub returned HTTP ${status}.`,
  statusErrorBadBody: 'GitHub returned an unexpected response body.',
  importNotExportFile: (format: string): string => `Not a ${format} export file.`,
  importNewerVersion: (version: number, supported: number): string =>
    `Export file version ${version} is newer than this app supports (${supported}).`,
  importNotARequest: 'Not a tool request object with an id.',

  // Main-window toast when an agent files a request over the MCP bridge (main/mcp-bridge.ts)
  agentRequestedToast: (summary: string): string => `AI agent requested a new tool: ${summary}. Click to review.`,

  // Export / import file dialogs (main/tool-requests/ipc.ts)
  jsonFileFilter: 'JSON Files',
  importFileTooLarge: (maxMb: number): string => `The file is larger than ${maxMb} MB and was not imported.`,
  importFileUnreadable: 'The file could not be read as JSON.',
} as const;
