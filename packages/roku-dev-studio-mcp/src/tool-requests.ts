/**
 * Agent Tool Requests — the three MCP tools (`list_tool_requests`, `request_tool`,
 * `add_tool_request_context`) plus the per-process state the rest of the server needs: the client
 * identity captured from `initialize`, the session id for rate limits, the cached enabled-state
 * probe, and the "unsupported operation" hint.
 *
 * Design: .discussion-docs/agent-tool-requests-design.md (sections 7, 8, 13). Wire contract:
 * apps/roku-dev-studio/shared/tool-requests-types.ts — imported, never redeclared. Every result
 * code travels in an HTTP 200 body; main validates and sanitizes every field, this file only
 * forwards the call and maps result codes onto MCP `isError`.
 */

import { randomUUID } from 'crypto';
import { bridgeRequest } from './bridge-client.js';
// Type-only: tools.ts imports this module at runtime, so a value import here would be a cycle.
import type { Tool, ToolInputSchema, ToolResult } from './tools.js';
import {
  TOOL_REQUEST_NAME_PATTERN,
  TOOL_REQUEST_CATEGORIES,
  TOOL_REQUEST_EFFICIENCY_IMPACTS,
  TOOL_REQUEST_IMPACTS,
  TOOL_REQUEST_INPUT_TYPES,
  TOOL_REQUEST_ISSUE_STATUSES,
  TOOL_REQUEST_LIMITS,
  TOOL_REQUEST_STATES,
  TOOL_REQUEST_TOOL_NAMES,
  type AddContextResult,
  type BridgeAddContextBody,
  type BridgeListBody,
  type BridgeRequestToolBody,
  type RequestToolResult,
  type RequestToolResultCode,
  type ToolRequestAgentClient,
  type ToolRequestListEntry
} from '../../../apps/roku-dev-studio/shared/tool-requests-types.js';

// The three names live in the shared contract (main excludes them from `already_available`); re-exported
// for resources.ts and the capability bundle.
export { TOOL_REQUEST_TOOL_NAMES };

/** One line appended to unsupported-operation errors (design 8.4, layer 3). */
export const TOOL_REQUEST_UNSUPPORTED_HINT =
  'If this missing capability is blocking you, you can propose it with `request_tool`.';

/** The "agent session" for rate limits — minted once per MCP server process. */
export const TOOL_REQUESTS_SESSION_ID = randomUUID();

// Runtime lists of the result codes (the contract only has them as types). The `satisfies` keeps
// each list exactly in sync with the union: a missing or extra code is a type error here.
export const REQUEST_TOOL_RESULT_CODES = Object.keys({
  created: 1, duplicate_of: 1, already_available: 1, previously_declined: 1, rejected_sensitive: 1,
  invalid_field: 1, rate_limited: 1, queue_full: 1, disabled: 1
} satisfies Record<RequestToolResultCode, 1>) as RequestToolResultCode[];
export const ADD_CONTEXT_RESULT_CODES = Object.keys({
  updated: 1, not_found: 1, rejected_sensitive: 1, invalid_field: 1, rate_limited: 1, disabled: 1
} satisfies Record<AddContextResult['result'], 1>) as Array<AddContextResult['result']>;

let clientInfo: ToolRequestAgentClient | null = null;

/** Capture `initialize` params.clientInfo — the agent cannot misstate this. Missing version → null. */
export function setClientInfo(info: unknown): void {
  if (!info || typeof info !== 'object') return;
  const { name, version } = info as Record<string, unknown>;
  if (typeof name !== 'string' || !name.trim()) return;
  clientInfo = { name: name.trim(), version: typeof version === 'string' && version.trim() ? version.trim() : null };
}

/** Last known enabled state; null until the bridge has answered (the probe or any tool result). */
let enabledState: boolean | null = null;
const STATUS_PROBE_TIMEOUT_MS = 1500;

/**
 * GET /tool-requests/status with a short timeout, cached for the process. `null` = unknown (bridge
 * down, route missing) — callers treat unknown as enabled so a closed app never hides the option.
 */
export async function probeToolRequestsEnabled(): Promise<boolean | null> {
  if (enabledState !== null) return enabledState;
  const res = await bridgeRequest<{ enabled?: unknown }>({
    method: 'GET',
    pathname: '/tool-requests/status',
    timeoutMs: STATUS_PROBE_TIMEOUT_MS
  });
  if (res.ok && res.body && typeof res.body === 'object' && typeof res.body.enabled === 'boolean') {
    enabledState = res.body.enabled;
  }
  return enabledState;
}

/**
 * Calibrated to the system's real unsupported-operation errors, never to generic failures:
 * the bridge's RCE refusal (`"sideload" is not yet supported for RCE devices via MCP…`), the api's
 * `RokuOpError('unsupported')` (`Operation "x" runs only in the Electron renderer…`), and HTTP 501,
 * which `RokuOpError.toHttpStatus()` reserves for that code.
 */
const UNSUPPORTED_ERROR_RE = /\bnot yet supported\b|\bruns only in the electron renderer\b|\(HTTP 501\)/i;

/** The hint line for an error message, or null for ordinary failures / when the feature is off. */
export function unsupportedOperationHint(text: string): string | null {
  if (enabledState === false) return null;
  return UNSUPPORTED_ERROR_RE.test(text) ? TOOL_REQUEST_UNSUPPORTED_HINT : null;
}

// ============================================================================
// Tools
// ============================================================================

export type ToolRequestHelpers = {
  jsonResult: (value: unknown) => ToolResult;
  errorResult: (message: string, structured?: unknown) => ToolResult;
  bridgeToolFailure: (label: string, res: { ok: false; status: number; error: string }) => ToolResult;
  /** The server's live tool list — a thunk because TOOLS is assembled after these tools register. */
  knownTools: () => ReadonlyArray<{ name: string; description: string }>;
};

function callContext(): { agent_client: ToolRequestAgentClient | null; session_id: string } {
  return { agent_client: clientInfo, session_id: TOOL_REQUESTS_SESSION_ID };
}

/** Result codes that are answers, not failures — the agent follows the body's `next_step`. */
const NON_ERROR_RESULTS: ReadonlySet<string> = new Set([
  'created', 'duplicate_of', 'already_available', 'previously_declined', 'updated'
]);

/** Map a bridge result body onto an MCP result: answers → plain, everything else → isError + body. */
function mapResult(h: ToolRequestHelpers, label: string, body: unknown): ToolResult {
  const r = body && typeof body === 'object' ? (body as { result?: unknown; field?: unknown; reason?: unknown }) : null;
  const code = r && typeof r.result === 'string' ? r.result : null;
  if (!code) return h.errorResult(`${label}: unexpected response from the Roku Dev Studio bridge.`, body);
  // Any answer from main tells us the feature's state — keeps the hint gate honest after a toggle.
  enabledState = code !== 'disabled';
  if (NON_ERROR_RESULTS.has(code)) return h.jsonResult(body);
  const detail = [r?.field, r?.reason].filter((v) => typeof v === 'string' && v).join(': ');
  return h.errorResult(`${label} returned ${code}${detail ? ` — ${detail}` : ''}`, body);
}

async function listToolRequests(h: ToolRequestHelpers, args: Record<string, unknown>): Promise<ToolResult> {
  // Main validates the filter (toolRequestsListFilter); this side only forwards the three known keys untyped.
  const body: BridgeListBody = {
    ...callContext(),
    filter: { category: args.category, include_archived: args.include_archived, query: args.query },
    known_tool_names: h.knownTools().map((t) => t.name)
  };
  const res = await bridgeRequest<{ requests: ToolRequestListEntry[] } | { result: 'disabled'; reason: string }>({
    method: 'POST',
    pathname: '/tool-requests/list',
    body
  });
  if (!res.ok) return h.bridgeToolFailure('list_tool_requests', res);
  // The contract answers `{ requests }`; a `{ result: 'disabled' }` body (design 8.3: all three
  // tools return disabled when off) is mapped like the other tools' codes.
  if (res.body && typeof res.body === 'object' && 'result' in res.body) return mapResult(h, 'list_tool_requests', res.body);
  enabledState = true;
  return h.jsonResult(res.body);
}

async function requestTool(h: ToolRequestHelpers, args: Record<string, unknown>): Promise<ToolResult> {
  const body: BridgeRequestToolBody = {
    ...callContext(),
    input: args,
    known_tools: h.knownTools().map((t) => ({ name: t.name, description: t.description }))
  };
  const res = await bridgeRequest<RequestToolResult>({ method: 'POST', pathname: '/tool-requests/request', body });
  if (!res.ok) return h.bridgeToolFailure('request_tool', res);
  return mapResult(h, 'request_tool', res.body);
}

async function addToolRequestContext(h: ToolRequestHelpers, args: Record<string, unknown>): Promise<ToolResult> {
  const body: BridgeAddContextBody = { ...callContext(), id: args.id, note: args.note };
  if (args.reported_model !== undefined) body.reported_model = args.reported_model;
  const res = await bridgeRequest<AddContextResult>({ method: 'POST', pathname: '/tool-requests/context', body });
  if (!res.ok) return h.bridgeToolFailure('add_tool_request_context', res);
  return mapResult(h, 'add_tool_request_context', res.body);
}

const CATEGORY_PROP = { type: 'string', enum: [...TOOL_REQUEST_CATEGORIES] } as const;
const REPORTED_MODEL_PROP = {
  type: 'string',
  maxLength: TOOL_REQUEST_LIMITS.reportedModel,
  description: 'Optional. The model you believe you are.'
} as const;

const PLACEHOLDER_RULE =
  'Replace project-specific names (components, tasks, nodes, fields, functions, endpoints) with placeholders like <component>, <task>, <endpoint>, <function>, <field>.';

/** Design section 5, with the limits from TOOL_REQUEST_LIMITS. */
const REQUEST_TOOL_INPUT_SCHEMA: ToolInputSchema = {
  type: 'object',
  properties: {
    proposed_name: {
      type: 'string',
      maxLength: TOOL_REQUEST_LIMITS.proposedName,
      pattern: TOOL_REQUEST_NAME_PATTERN,
      description: 'Generic snake_case capability name. No app or company names.'
    },
    summary: {
      type: 'string',
      maxLength: TOOL_REQUEST_LIMITS.summary,
      description: 'One line, verb + object, generic. No app, channel, company, product, URL, or file names.'
    },
    problem: {
      type: 'string',
      maxLength: TOOL_REQUEST_LIMITS.problem,
      description: `2 to 4 sentences describing the general situation and the missing capability. ${PLACEHOLDER_RULE}`
    },
    existing_tools_considered: {
      type: 'array',
      maxItems: TOOL_REQUEST_LIMITS.existingToolsConsidered,
      items: { type: 'string' },
      description: 'Real Roku Dev Studio tool names you considered (from tools/list).'
    },
    why_insufficient: {
      type: 'string',
      maxLength: TOOL_REQUEST_LIMITS.whyInsufficient,
      description: `Why those tools were not enough. Same rules as problem.`
    },
    workaround_used: {
      type: ['string', 'null'],
      maxLength: TOOL_REQUEST_LIMITS.workaroundUsed,
      description: 'Optional. What you did instead. Same rules as problem.'
    },
    proposed_inputs: {
      type: 'array',
      maxItems: TOOL_REQUEST_LIMITS.proposedInputs,
      description: 'Optional. The inputs the new tool would take.',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', maxLength: TOOL_REQUEST_LIMITS.inputName },
          type: { type: 'string', enum: [...TOOL_REQUEST_INPUT_TYPES] },
          required: { type: 'boolean' },
          description: { type: 'string', maxLength: TOOL_REQUEST_LIMITS.inputDescription }
        },
        required: ['name', 'type', 'required', 'description'],
        additionalProperties: false
      }
    },
    expected_output: {
      type: 'string',
      maxLength: TOOL_REQUEST_LIMITS.expectedOutput,
      description: 'Shape and fields of the result.'
    },
    example_call: {
      type: 'string',
      maxLength: TOOL_REQUEST_LIMITS.exampleCall,
      description: 'One example invocation. Placeholders only.'
    },
    category: CATEGORY_PROP,
    impact: {
      type: 'string',
      enum: [...TOOL_REQUEST_IMPACTS],
      description: 'How much the gap affected your task.'
    },
    efficiency_impact: {
      type: 'string',
      enum: [...TOOL_REQUEST_EFFICIENCY_IMPACTS],
      default: 'none',
      description:
        'Token saving the tool would bring. Use significant only when one call would replace many calls or large outputs, or would return filtered or summarized results.'
    },
    efficiency_note: {
      type: ['string', 'null'],
      maxLength: TOOL_REQUEST_LIMITS.efficiencyNote,
      description:
        'Optional. Generic description of the token saving, e.g. "replaces repeated list-and-parse calls with one filtered call". No token counts, sizes, or numbers from this session.'
    },
    reported_model: REPORTED_MODEL_PROP
  },
  required: ['proposed_name', 'summary', 'problem', 'why_insufficient', 'expected_output', 'example_call', 'category', 'impact'],
  additionalProperties: false
};

export function buildToolRequestTools(h: ToolRequestHelpers): Tool[] {
  return [
    {
      name: 'list_tool_requests',
      title: 'Tool Requests: List',
      description: [
        'List tool requests already filed in this Roku Dev Studio install, with their status.',
        'Call this before `request_tool` and do not request something that is listed, available, or declined.',
        'Returns compact entries only.'
      ],
      inputSchema: {
        type: 'object',
        properties: {
          category: CATEGORY_PROP,
          include_archived: { type: 'boolean', default: false },
          query: {
            type: 'string',
            maxLength: TOOL_REQUEST_LIMITS.listQuery,
            description: 'Optional keywords to filter by name or summary'
          }
        },
        additionalProperties: false
      },
      outputSchema: {
        type: 'object',
        properties: {
          requests: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                proposed_name: { type: 'string' },
                summary: { type: 'string' },
                state: { type: 'string', enum: [...TOOL_REQUEST_STATES] },
                issue_status: { type: ['string', 'null'], enum: [...TOOL_REQUEST_ISSUE_STATUSES, null] },
                reports_count: { type: 'number' }
              },
              required: ['id', 'proposed_name', 'summary', 'state', 'issue_status', 'reports_count'],
              additionalProperties: false
            }
          }
        },
        required: ['requests'],
        additionalProperties: false
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      handler: async (args) => listToolRequests(h, args)
    },
    {
      name: 'request_tool',
      title: 'Tool Requests: Request a New Tool',
      description: [
        'Request a new Roku Dev Studio tool that would have helped you while debugging.',
        'Use this only when a missing capability actually slowed or blocked your work and no existing tool or combination of tools can do it, or when a new tool would significantly reduce token usage (for example, replacing many calls or large outputs with one compact call, or returning filtered or summarized results).',
        'Call `list_tool_requests` first.',
        'This request is published publicly by the user, so describe the tool and the general situation, not the project you are working on.',
        'Do not include app, company, or channel names, URLs, hostnames, IDs, file, folder, component, task, node, field, or function names, log lines, or payloads.',
        'Replace any project-specific name with a placeholder such as <component> or <endpoint>, and re-read your request for leftover names before sending it.',
        'You cannot submit anything to GitHub. The user reviews all requests first.',
        'If the result is `duplicate_of`, show the user the matches and the draft and let them decide; do not retry on your own.'
      ],
      inputSchema: REQUEST_TOOL_INPUT_SCHEMA,
      // One of the RequestToolResult shapes (shared/tool-requests-types.ts) — discriminated by `result`.
      outputSchema: {
        type: 'object',
        properties: {
          result: { type: 'string', enum: REQUEST_TOOL_RESULT_CODES },
          id: { type: 'string' },
          next_step: { type: 'string' },
          tool: { type: 'string' },
          matches: { type: 'array' },
          issue_draft: { type: 'object', additionalProperties: true },
          field: { type: 'string' },
          reason: { type: 'string' }
        },
        required: ['result'],
        additionalProperties: false
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      handler: async (args) => requestTool(h, args)
    },
    {
      name: 'add_tool_request_context',
      title: 'Tool Requests: Add Context',
      description: [
        'Add a short note to an existing tool request when you hit the same gap again in a different situation.',
        'Use this instead of filing a new request.',
        'Same privacy rules as `request_tool`.'
      ],
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          note: { type: 'string', maxLength: TOOL_REQUEST_LIMITS.contextNote },
          reported_model: REPORTED_MODEL_PROP
        },
        required: ['id', 'note'],
        additionalProperties: false
      },
      outputSchema: {
        type: 'object',
        properties: {
          result: { type: 'string', enum: ADD_CONTEXT_RESULT_CODES },
          id: { type: 'string' },
          reports_count: { type: 'number' },
          field: { type: 'string' },
          reason: { type: 'string' }
        },
        required: ['result'],
        additionalProperties: false
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      handler: async (args) => addToolRequestContext(h, args)
    }
  ];
}
