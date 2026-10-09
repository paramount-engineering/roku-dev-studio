/**
 * Agent Tool Requests — the ONE contract shared by every layer of the feature:
 *
 *   MCP server (packages/roku-dev-studio-mcp)  ──HTTP bridge──▶  main/tool-requests/* (store, sanitizer,
 *   dedup, issue builder, status refresh)  ──IPC──▶  Settings window (renderer/components/settings/
 *   tool-requests-modal.ts) and the main window (first-launch notice).
 *
 * Design: .discussion-docs/agent-tool-requests-design.md. This file holds types + constants ONLY
 * (no runtime logic beyond constant tables) so it is safe to `import type` from the renderer and
 * to `import` from main/preload. Top-level `shared/` file → auto-emitted to renderer/dist/shared.
 *
 * Vocabulary (section 4/5 of the design): every agent-supplied text field is published publicly,
 * so the sanitizer in main is the gate — nothing here is trusted until it has been through
 * `sanitizeToolRequestInput` (main/tool-requests/sanitize.ts).
 */

// ─── Enumerations ────────────────────────────────────────────────────────────────────────────────

export const TOOL_REQUEST_STATES = ['new', 'reviewed', 'submitted', 'dismissed'] as const;
export type ToolRequestState = (typeof TOOL_REQUEST_STATES)[number];

export const TOOL_REQUEST_ORIGINS = ['agent', 'imported'] as const;
export type ToolRequestOrigin = (typeof TOOL_REQUEST_ORIGINS)[number];

export const TOOL_REQUEST_CATEGORIES = ['network', 'debugger', 'console', 'device', 'scripts', 'other'] as const;
export type ToolRequestCategory = (typeof TOOL_REQUEST_CATEGORIES)[number];

export const TOOL_REQUEST_IMPACTS = ['blocking', 'slowed_down', 'nice_to_have'] as const;
export type ToolRequestImpact = (typeof TOOL_REQUEST_IMPACTS)[number];

export const TOOL_REQUEST_EFFICIENCY_IMPACTS = ['none', 'moderate', 'significant'] as const;
export type ToolRequestEfficiencyImpact = (typeof TOOL_REQUEST_EFFICIENCY_IMPACTS)[number];

export const TOOL_REQUEST_INPUT_TYPES = ['string', 'integer', 'number', 'boolean', 'array', 'object'] as const;
export type ToolRequestInputType = (typeof TOOL_REQUEST_INPUT_TYPES)[number];

/** Derived (never stored) status of the linked GitHub issue — see `mapIssueStatus` in
 *  shared/tool-requests-status.ts (section 11 status mapping). */
export const TOOL_REQUEST_ISSUE_STATUSES = ['open', 'in_progress', 'done', 'declined', 'duplicate', 'available'] as const;
export type ToolRequestIssueStatus = (typeof TOOL_REQUEST_ISSUE_STATUSES)[number];

/** The three MCP tools of this feature (packages/roku-dev-studio-mcp/src/tool-requests.ts registers
 *  them; main excludes them from the `already_available` containment pass — their descriptions
 *  coach exactly the vocabulary a request uses). */
export const TOOL_REQUEST_TOOL_NAMES = ['list_tool_requests', 'request_tool', 'add_tool_request_context'] as const;

export type ToolRequestHistoryEvent =
  | 'created'
  | 'edited'
  | 'linked'
  | 'status_changed'
  | 'archived'
  | 'unarchived'
  | 'dismissed'
  | 'undismissed'
  | 'imported'
  | 'merged'
  | 'submitted'
  | 'unsubmitted'
  | 'marked_available'
  | 'unmarked_available'
  | 'context_added';

export type ToolRequestSimilarity = 'high' | 'medium';

// ─── Stored record ───────────────────────────────────────────────────────────────────────────────

export type ToolRequestAgentClient = {
  /** From the MCP `initialize` handshake `clientInfo.name` (e.g. "cursor"). */
  name: string;
  /** `clientInfo.version`; null for clients that do not send one. */
  version: string | null;
};

export type ToolRequestProposedInput = {
  name: string;
  type: ToolRequestInputType;
  required: boolean;
  description: string;
};

export type ToolRequestExtraContext = {
  at: string;
  agent_client: ToolRequestAgentClient | null;
  reported_model: string | null;
  /** One line, sanitized. */
  note: string;
};

export type ToolRequestIssue = {
  url: string;
  number: number;
  state: 'open' | 'closed';
  state_reason: (typeof TOOL_REQUEST_ISSUE_STATE_REASONS)[number] | null;
  labels: string[];
  assignee: string | null;
  /** GitHub `updated_at` of the issue from the last successful refresh. */
  updated_at: string | null;
  etag: string | null;
  last_checked: string | null;
  last_error: string | null;
};

export type ToolRequestHistoryEntry = { at: string; event: ToolRequestHistoryEvent };

/** The agent-authored fields (the `request_tool` input after sanitization). Field rules: section 5. */
export type ToolRequestFields = {
  proposed_name: string;
  summary: string;
  problem: string;
  existing_tools_considered: string[];
  why_insufficient: string;
  workaround_used: string | null;
  proposed_inputs: ToolRequestProposedInput[];
  expected_output: string;
  example_call: string;
  category: ToolRequestCategory;
  impact: ToolRequestImpact;
  efficiency_impact: ToolRequestEfficiencyImpact;
  efficiency_note: string | null;
};

export type ToolRequestRecord = ToolRequestFields & {
  id: string;
  created_at: string;
  updated_at: string;
  state: ToolRequestState;
  archived: boolean;
  reports_count: number;
  origin: ToolRequestOrigin;
  agent_client: ToolRequestAgentClient | null;
  /** Self-reported by the agent (MCP does not tell the server the model). Shown as "self-reported". */
  reported_model: string | null;
  rds_version: string;
  extra_context: ToolRequestExtraContext[];
  issue: ToolRequestIssue | null;
  history: ToolRequestHistoryEntry[];
  /** User pressed "Mark as Available" (tool names can change during review). */
  marked_available: boolean;
  /** ISO time the derived issue status last changed (drives "Status changed since last visit"). */
  status_changed_at: string | null;
  /** Set when a (now stricter) sanitizer flags stored text on open/edit; cleared by a passing edit. */
  sanitizer_flags: Array<{ field: string; reason: string }>;
};

/** On-disk queue file: `<userData>/tool-requests.json`. Separate from app-settings.json so an older
 *  RDS after a downgrade ignores it safely. */
export type ToolRequestsFile = {
  schema_version: 1;
  requests: ToolRequestRecord[];
  /** sha256 of normalized name + summary — content never kept ("Don't suggest this again"). */
  declined_hashes: string[];
  /** Rolling per-day counter for the 20/day cap (persisted so an app restart does not reset it). */
  daily: { day: string; count: number };
};

/** Export file (section 12). `issue.etag` / `issue.last_checked` and `history` are stripped. */
export type ToolRequestExportRecord = Omit<ToolRequestRecord, 'history' | 'issue' | 'sanitizer_flags' | 'status_changed_at'> & {
  issue: Omit<ToolRequestIssue, 'etag' | 'last_checked' | 'last_error'> | null;
};
export type ToolRequestsExportFile = {
  format: 'rds-tool-requests';
  version: 1;
  exported_at: string;
  rds_version: string;
  requests: ToolRequestExportRecord[];
};

// ─── Agent-facing results (MCP tools ⇄ bridge) ──────────────────────────────────────────────────

export type ToolRequestListEntry = {
  id: string;
  proposed_name: string;
  summary: string;
  state: ToolRequestState;
  issue_status: ToolRequestIssueStatus | null;
  reports_count: number;
};

export type ToolRequestMatch = {
  id: string;
  proposed_name: string;
  summary: string;
  state: ToolRequestState;
  issue_status: ToolRequestIssueStatus | null;
  archived: boolean;
  /** A band, never the numeric score. */
  similarity: ToolRequestSimilarity;
};

export type ToolRequestIssueDraft = {
  title: string;
  body: string;
  /** Prefilled new-issue URL; when `body_in_url` is false it carries only the title (URL too long). */
  url: string;
  body_in_url: boolean;
};

/** Main → main window reminder payload: how many New requests wait, and the newest one to land on. */
export type ToolRequestsPendingNotice = { count: number; latestId: string };

/** Title/body as edited in the Submit sheet; a blank field means "use the generated text". */
export type ToolRequestIssueEdits = { title: string; body: string };

export type RequestToolResultCode =
  | 'created'
  | 'duplicate_of'
  | 'already_available'
  | 'previously_declined'
  | 'rejected_sensitive'
  | 'invalid_field'
  | 'rate_limited'
  | 'queue_full'
  | 'disabled';

export type RequestToolResult =
  | { result: 'created'; id: string; next_step: string }
  | { result: 'duplicate_of'; matches: ToolRequestMatch[]; issue_draft: ToolRequestIssueDraft; next_step: string }
  | { result: 'already_available'; tool: string; next_step: string }
  | { result: 'previously_declined'; next_step: string }
  | { result: 'rejected_sensitive'; field: string; reason: string }
  | { result: 'invalid_field'; field: string; reason: string }
  | { result: 'rate_limited'; reason: string }
  | { result: 'queue_full'; reason: string }
  | { result: 'disabled'; reason: string };

export type AddContextResult =
  | { result: 'updated'; id: string; reports_count: number }
  | { result: 'not_found'; reason: string }
  | { result: 'rejected_sensitive'; field: string; reason: string }
  | { result: 'invalid_field'; field: string; reason: string }
  | { result: 'rate_limited'; reason: string }
  | { result: 'disabled'; reason: string };

export type ListToolRequestsFilter = {
  category?: ToolRequestCategory;
  include_archived?: boolean;
  query?: string;
};

/** Per-call context the MCP server attaches to every tool-requests bridge call. */
export type AgentCallContext = {
  agent_client: ToolRequestAgentClient | null;
  /** Random id minted once per MCP server process — the "agent session" for rate limits. */
  session_id: string;
};

/**
 * Bridge wire contract (main/mcp-bridge.ts ⇄ packages/roku-dev-studio-mcp/src/tool-requests.ts).
 * All four routes answer HTTP 200 with the body shapes below (result codes travel in the body, never
 * as HTTP status); 400 only for unparseable JSON.
 *
 *   GET  /tool-requests/status            → { enabled: boolean }
 *   POST /tool-requests/list              body BridgeListBody         → { requests: ToolRequestListEntry[] }
 *   POST /tool-requests/request           body BridgeRequestToolBody  → RequestToolResult
 *   POST /tool-requests/context           body BridgeAddContextBody   → AddContextResult
 */
export type BridgeListBody = AgentCallContext & {
  /** Raw `list_tool_requests` arguments; main validates them (mcp-bridge toolRequestsListFilter). */
  filter: Record<string, unknown>;
  /** The server's live tool list (names only) — drives the derived `available` status. */
  known_tool_names: string[];
};
export type BridgeRequestToolBody = AgentCallContext & {
  /** Raw `request_tool` arguments; main validates + sanitizes every field. */
  input: Record<string, unknown>;
  /** The server's live tool list — drives `already_available` and `existing_tools_considered` validation. */
  known_tools: Array<{ name: string; description: string }>;
};
export type BridgeAddContextBody = AgentCallContext & {
  id: unknown;
  note: unknown;
  reported_model?: unknown;
};

// ─── Sanitizer / dedup results (main-internal, but the UI shows them) ───────────────────────────

export type SanitizeFailure = {
  code: 'rejected_sensitive' | 'invalid_field';
  field: string;
  reason: string;
};

// ─── Settings keys (app-settings.json) ──────────────────────────────────────────────────────────

/**
 * `enabled` is TRI-STATE: absent = unset (behaves as on), true/false only once the user toggles it,
 * so an explicit choice is never overwritten by an update (section 13.3).
 */
export const TOOL_REQUESTS_SETTING_KEYS = {
  enabled: 'toolRequestsEnabled',
  noticeSeen: 'toolRequestsNoticeSeen',
  /** The MCP server's tool names as last reported over the bridge, remembered across launches so
   *  stored requests naming hand-written tools are not flagged "unknown tool" before an agent connects. */
  knownToolNames: 'toolRequestsKnownToolNames'
} as const;

export type ToolRequestsEnabledSetting = 'unset' | 'on' | 'off';

// ─── Settings-window IPC payloads ───────────────────────────────────────────────────────────────

export type ToolRequestUpdatePatch = Partial<ToolRequestFields> & { reported_model?: string | null };

export type ToolRequestUpdateResult =
  | { ok: true; request: ToolRequestRecord }
  | { ok: false; error: SanitizeFailure | { code: 'not_found'; field?: undefined; reason: string } };

export type ToolRequestLinkResult = { ok: true; request: ToolRequestRecord } | { ok: false; error: string };

export type ToolRequestSubmitResult = {
  /** Browser opened with the prefilled URL. */
  opened: boolean;
  /** Body was too long for the URL and was copied to the clipboard instead. */
  copiedBody: boolean;
  url: string;
  error?: string;
};

export type ToolRequestRefreshResult = {
  changed: string[];
  errors: Array<{ id: string; error: string }>;
  /** Ids skipped because they were checked less than the throttle window ago (and not forced). */
  throttled: string[];
};

export type ToolRequestImportCandidate = {
  /** Index in the import file, for the summary. */
  index: number;
  /** Fully validated + re-sanitized record (what would be stored). */
  request: ToolRequestRecord;
  classification:
    | { kind: 'new' }
    | { kind: 'same_id'; existingId: string; incomingIsNewer: boolean }
    | { kind: 'similar'; matches: ToolRequestMatch[] };
};
export type ToolRequestImportPreview = {
  candidates: ToolRequestImportCandidate[];
  rejected: Array<{ index: number; reason: string }>;
  /** Version of the import file, after migration. */
  fileVersion: number;
};
export type ToolRequestImportDecision = {
  candidate: ToolRequestImportCandidate;
  /** For `similar`: merge into the first match, keep both, or skip. `same_id` honours newer-wins
   *  automatically; `new` is always added. */
  action: 'add' | 'merge' | 'keep_both' | 'skip';
  mergeIntoId?: string;
};
export type ToolRequestImportSummary = {
  added: number;
  merged: number;
  skipped: number;
  rejected: number;
  /** False when the queue file refused the write (size cap / disk error) — memory and disk now differ. */
  saved?: boolean;
};

export type ToolRequestExportResult = { saved: boolean; path?: string; count?: number; error?: string };

/**
 * `window.settingsApi.toolRequests` — the preload surface the Settings window codes against
 * (preload-settings.ts implements it over the IPC channels in shared/ipc/channels.ts; main's
 * handlers live in main/tool-requests/ipc.ts).
 */
export type ToolRequestsSettingsApi = {
  list: () => Promise<ToolRequestRecord[]>;
  update: (id: string, patch: ToolRequestUpdatePatch) => Promise<ToolRequestUpdateResult>;
  setArchived: (ids: string[], archived: boolean) => Promise<void>;
  setDismissed: (ids: string[], dismissed: boolean) => Promise<void>;
  /** Permanent. `dontSuggestAgain` stores only a hash in `declined_hashes`. */
  delete: (ids: string[], dontSuggestAgain: boolean) => Promise<void>;
  merge: (primaryId: string, otherIds: string[]) => Promise<ToolRequestRecord | null>;
  issueDraft: (id: string, includeAgentInfo: boolean) => Promise<ToolRequestIssueDraft | null>;
  /** Opens the prefilled new-issue page in the system browser (clipboard fallback for long bodies). */
  submit: (id: string, includeAgentInfo: boolean, edits?: ToolRequestIssueEdits) => Promise<ToolRequestSubmitResult>;
  linkIssue: (id: string, url: string) => Promise<ToolRequestLinkResult>;
  /** One clipboard read (main-side); an issue URL of this repo → { number, url }, anything else → null. */
  clipboardIssueUrl: () => Promise<{ number: number; url: string } | null>;
  /** Toggle the "submitted" mark set without a link; unmarking is refused while an issue is linked. */
  markSubmitted: (id: string, submitted: boolean) => Promise<void>;
  markAvailable: (id: string, available: boolean) => Promise<void>;
  refreshStatus: (ids?: string[], force?: boolean) => Promise<ToolRequestRefreshResult>;
  /** Save dialog in main; `ids` omitted = all requests. */
  exportRequests: (ids?: string[]) => Promise<ToolRequestExportResult>;
  /** Open dialog in main; null when cancelled. */
  importPreview: () => Promise<ToolRequestImportPreview | null>;
  importApply: (decisions: ToolRequestImportDecision[]) => Promise<ToolRequestImportSummary>;
  /** Unreviewed (`new`, not archived) count for the badges. */
  getBadgeCount: () => Promise<number>;
  /** Main fans `tool-requests:changed` to every window whenever the store changes. */
  onChanged: (callback: () => void) => () => void;
};

// ─── Named defaults (section 18) — change here, never inline ────────────────────────────────────

export const TOOL_REQUEST_LIMITS = {
  proposedName: 40,
  summary: 140,
  problem: 500,
  whyInsufficient: 300,
  workaroundUsed: 300,
  expectedOutput: 300,
  exampleCall: 200,
  efficiencyNote: 200,
  reportedModel: 60,
  contextNote: 200,
  existingToolsConsidered: 5,
  proposedInputs: 8,
  inputName: 40,
  inputDescription: 140,
  listQuery: 100
} as const;

export const TOOL_REQUEST_DEDUP = {
  /** Jaccard on summary + problem tokens (stop-words removed, light stemming). */
  similarThreshold: 0.55,
  /** At or above → similarity band `high`; between similarThreshold and this → `medium`. */
  highThreshold: 0.75,
  /** Containment of the request's summary tokens in an existing tool's name + description. */
  alreadyAvailableContainment: 0.7,
  /** Summary tokens found in the name + description of this many tools or more carry no signal for
   *  `already_available` ("network", "device", "return") and are ignored by the containment pass. */
  commonTokenDocFreq: 5,
  /** A text (non-name) `duplicate_of` match also needs this much summary-only Jaccard overlap, so two
   *  requests sharing a boilerplate `problem` preamble do not collide. */
  summaryMinOverlap: 0.25
} as const;

export const TOOL_REQUEST_RATE_LIMITS = {
  perSession: 5,
  perDay: 20,
  maxNonArchived: 100,
  contextNotesPerRequestPerSession: 1,
  contextNotesPerRequestTotal: 3
} as const;

/** Conservative ceiling for the encoded `issues/new` URL (section 10). */
export const TOOL_REQUEST_ISSUE_URL_MAX_LENGTH = 6000;
export const TOOL_REQUEST_ISSUE_TITLE_PREFIX = '[MCP Tool Request] ';
/** GitHub's issue-title limit; the Submit sheet's input and the service both cap on it. */
export const TOOL_REQUEST_ISSUE_TITLE_MAX_LENGTH = 256;
/** The body's trailing Agent line starts with this — the Submit sheet splices exactly that line in and out. */
export const TOOL_REQUEST_ISSUE_AGENT_MARKER = '**Agent:**';
/** Tool names are snake_case. Plain JSON-schema form (no escapes) so the same string feeds `new RegExp`,
 *  the MCP input schema's `pattern`, and the sanitizer's rejection hint. */
export const TOOL_REQUEST_NAME_PATTERN = '^[a-z][a-z0-9_]*$';
/** GitHub's `state_reason` values we keep; anything else is stored as null. */
export const TOOL_REQUEST_ISSUE_STATE_REASONS = ['completed', 'not_planned', 'duplicate'] as const;
export const TOOL_REQUEST_ISSUE_LABELS = 'tool-request,agent-generated';
/** Status refresh throttle per linked issue when the modal opens (manual Refresh forces). */
export const TOOL_REQUEST_STATUS_THROTTLE_MS = 10 * 60 * 1000;
/** Size cap for the queue file (atomic write refuses beyond this). */
export const TOOL_REQUESTS_FILE_MAX_BYTES = 4 * 1024 * 1024;
export const TOOL_REQUESTS_FILE_NAME = 'tool-requests.json';
