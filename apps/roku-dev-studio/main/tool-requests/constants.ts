/**
 * Agent-facing protocol text for the Tool Requests feature: `next_step` guidance and `reason`
 * strings that travel back to the MCP client inside `RequestToolResult` / `AddContextResult`.
 *
 * This is NOT user-visible UI text (it is read by the agent, like MCP tool descriptions are), so it
 * deliberately lives here rather than in `@shared/strings`. The Settings window renders its own
 * catalog strings for every state (Link Issue, status-refresh and import-file errors live in
 * `S.toolRequests` too); the only text below the UI ever shows verbatim is sanitizer reasons
 * surfaced from `sanitizer_flags`.
 *
 * Numeric knobs (limits, thresholds) live in `shared/tool-requests-types.ts`; never inline them here.
 */

/** Section 8.4 "Results" / section 7 wording, verbatim where the design dictates it. */
export const NEXT_STEP = {
  created: "Tell the user in one sentence that a request is waiting in Roku Dev Studio's Tool Requests.",
  duplicateOf:
    'A similar request already exists. Show the user the matches and the draft, and ask whether their request is different and worth filing. If they want to file it, give them the link; they create the issue on GitHub themselves. If it is the same request, call add_tool_request_context with the matching id. Do not call request_tool again yourself.',
  alreadyAvailable: (tool: string): string =>
    `This capability already exists as the tool "${tool}". Use it and move on; do not file a request.`,
  previouslyDeclined: 'The user previously declined this request. Drop the idea and continue with your task; do not file it again.'
} as const;

export const REASON = {
  disabled: 'Agent Tool Requests is turned off in Roku Dev Studio (Settings → MCP Server). Continue with your task.',
  sessionLimit: (max: number): string =>
    `This agent session has already filed ${max} tool requests (the per-session maximum). Continue with your task.`,
  dailyLimit: (max: number): string =>
    `Roku Dev Studio has already received ${max} tool requests today (the daily maximum). Continue with your task.`,
  queueFull: (max: number): string =>
    `Roku Dev Studio already holds ${max} unarchived tool requests. The user must clear some before new ones can be filed.`,
  notFound: 'No tool request has that id. Call list_tool_requests to see the current ids.',
  contextSessionLimit: 'You already added a note to this request in this session. Continue with your task.',
  contextTotalLimit: 'This request already holds the maximum number of notes. Continue with your task.'
} as const;
