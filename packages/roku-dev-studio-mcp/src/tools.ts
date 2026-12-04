/**
 * MCP tool catalog. Three tiers:
 *
 *   1. **Discovery / meta** — hand-written tools that expose the static
 *      catalogs (list_action_types, get_capability_bundle, authoring rules).
 *      These are pure data lookups against `roku-dev-studio-api/lib/catalogs`.
 *
 *   2. **Auto-generated op-backed tools** — every entry in `ALL_OPS` is
 *      exposed as a tool via `opToMcpTool`. Names, titles, descriptions,
 *      input schemas, and the destructive flag all come from the
 *      descriptor — zero per-tool boilerplate here. Main-direct ops route
 *      through the bridge's `POST /op/<id>`; renderer ops go through
 *      `POST /tool`.
 *
 *   3. **Bespoke tools** — Dev Studio-specific helpers that don't fit the
 *      "device op" shape (probe_bridge, list_devices, connect_device,
 *      send_script_to_builder, validate_script, ...). Hand-written; each
 *      explained inline.
 */

import { statSync } from 'node:fs';
import { validateScript } from './validator.js';
import { bridgeRequest, getBridgeStatus } from './bridge-client.js';
import type { BridgeResponse } from './bridge-client.js';
import { wrapValidationForAgent, formatValidationErrorsForAgent } from './agent-contract.js';
import { buildCapabilityBundle } from './resources.js';
import { SKILLS, SKILL_NAMES, SKILLS_INSTALL_COMMAND, getSkill, skillIndex, skillResourceUri } from './skills.js';
import { logOutputSchemaIssues, validateOutput } from './output-schema-validator.js';
import { mcpError } from './log.js';
import { buildToolRequestTools, unsupportedOperationHint } from './tool-requests.js';

// DOM-free `/query/app-ui` parser shared with the Action Script runtimes (same package).
const appUi = require('roku-dev-studio-api/lib/app-ui-tree') as {
  parseAppUiXml: (xml: unknown) => AppUiRoot | null;
  flattenAppUiNodes: (root: AppUiRoot) => unknown[];
  condenseAppUiNodes: (root: AppUiRoot, filter: Record<string, unknown>, attributes?: readonly string[]) => unknown[];
  formatAppUiTreeText: (root: AppUiRoot, maxDepth?: number) => string;
  appUiReadiness: (root: AppUiRoot, expectAppId?: string, filter?: Record<string, unknown>) => AppUiReadiness;
};
type AppUiRoot = { type: string; attrs: Record<string, string>; children: unknown[]; depth: number };
type AppUiReadiness = { appId?: string; nodeCount: number; matched?: number; rendered: boolean; ready: boolean };

// Single source of truth for catalogs + op descriptors.
const catalogs = require('roku-dev-studio-api/lib/catalogs') as {
  STEP_SCHEMA: Record<string, { required: readonly string[]; optional: readonly string[]; label: string; description: string }>;
  SCRIPT_VERSIONS: readonly string[];
  KEYPRESS_GROUPS: ReadonlyArray<{ label: string; keys: ReadonlyArray<{ value: string; label: string }> }>;
  KEYPRESS_OPTIONS: readonly string[];
  QUERY_PRESETS: ReadonlyArray<{ endpoint: string; label: string }>;
  POST_PRESETS: ReadonlyArray<{ endpoint: string; label: string }>;
  MEDIA_PLAYER_STATES: ReadonlyArray<{ value: string; label: string }>;
  ACTIVE_APP_IF_ATTRIBUTES: ReadonlyArray<{ value: string; label: string }>;
  APP_UI_NODE_ATTRIBUTES: ReadonlyArray<{ value: string; label: string }>;
  WAIT_SOURCES: readonly string[];
  IF_SOURCES: readonly string[];
  DEVICE_PERFORMANCE_CHART_IDS: readonly string[];
  NODE_FIELD_OPERATOR_DEFS: ReadonlyArray<{ operator: string; requiresValue: boolean; description: string }>;
  RALE_BUILTINS: ReadonlyArray<{ command: string; label: string; destructive: boolean; args: ReadonlyArray<unknown> }>;
  AUTHORING_RULES: ReadonlyArray<{ id: string; rule: string; rationale: string }>;
};

type RokuOpDescriptor = {
  id: string;
  title: string;
  description: string;
  runIn: 'main' | 'renderer';
  destructive: boolean;
  /**
   * True only for genuine reads. Distinct from `!destructive`: a mutating-but-
   * non-destructive op (keypress, launch_app, input_text) is
   * `readOnly: false, destructive: false`. Drives `readOnlyHint` /
   * `idempotentHint` — do NOT fall back to `!destructive` here.
   */
  readOnly: boolean;
  /** Mutating ops that leave the same end state on repeat opt in here; drives `idempotentHint`. */
  idempotent?: boolean;
  inputSchema: ToolInputSchema;
  /**
   * Each op declares the JSON-Schema shape of its 2xx response body.
   * `output-schema-validator.ts` consumes it (warn-only) so a regression
   * that silently changes the response shape shows up in the host log.
   */
  outputSchema: ToolInputSchema;
};

const operations = require('roku-dev-studio-api/lib/operations') as {
  ALL_OPS: ReadonlyArray<RokuOpDescriptor>;
  MAIN_OPS: ReadonlyArray<RokuOpDescriptor>;
  RENDERER_OPS: ReadonlyArray<RokuOpDescriptor>;
};

type StepType = keyof typeof catalogs.STEP_SCHEMA;

// ============================================================================
// Tool plumbing
// ============================================================================

export type ToolInputSchema = {
  type: 'object';
  properties?: Record<string, unknown>;
  required?: string[];
  /** Mutually exclusive inputs: each branch lists what it requires (see JsonSchemaObject in operations.ts). */
  oneOf?: Array<{ required: string[] }>;
  additionalProperties?: boolean;
};

/**
 * MCP (2025-03-26) tool behavioural hints. Lets hosts render badges / prompts
 * without re-parsing prose descriptions, and saves per-tool tokens.
 */
export type ToolAnnotations = {
  /** `true` = tool does not mutate state; safe for autonomous use. */
  readOnlyHint?: boolean;
  /** `true` = tool may have destructive side effects (reinstall, reboot, launch). */
  destructiveHint?: boolean;
  /** `true` = calling twice with same args is a no-op after the first success. */
  idempotentHint?: boolean;
  /** `true` = tool touches the outside world (device, network) vs pure computation. */
  openWorldHint?: boolean;
};

export type Tool = {
  name: string;
  title?: string;
  /**
   * A single paragraph, or an array of discrete points — write the array form for anything with
   * more than two or three distinct facts (response shape, related tools, caveats, ...), since a
   * wall of comma/semicolon-spliced clauses is hard for both a human and an agent to parse back
   * out. `index.ts`'s `toolToWire` joins the array with spaces for the real MCP wire response
   * (the protocol's `description` field is a plain string); docs/assets/mcp-tools.js renders the
   * array form as a bullet list instead of one blob.
   */
  description: string | string[];
  inputSchema: ToolInputSchema;
  /**
   * Declared response shape, docs/validation-only — NOT sent on the real MCP `tools/list`
   * response (see `toolToWire` in index.ts), same as op-backed tools' `outputSchema` in
   * `roku-dev-studio-api/lib/operations.ts`. Optional because several bespoke tools' handlers
   * pass through an opaque, channel/renderer-defined payload with no fixed shape to declare.
   */
  outputSchema?: ToolInputSchema;
  annotations?: ToolAnnotations;
  handler: (args: Record<string, unknown>) => Promise<ToolResult>;
};

type TextContent = { type: 'text'; text: string };
type ImageContent = { type: 'image'; data: string; mimeType: string };

export type ToolResult = {
  content: Array<TextContent | ImageContent>;
  isError?: boolean;
  structuredContent?: unknown;
};

function jsonResult(
  value: unknown,
  options?: { preamble?: string; isError?: boolean }
): ToolResult {
  const body = JSON.stringify(value, null, 2);
  const text = options?.preamble ? `${options.preamble}\n\n${body}` : body;
  return {
    content: [{ type: 'text', text }],
    structuredContent: value,
    ...(options?.isError ? { isError: true as const } : {})
  };
}

/**
 * Tool-level failure: always set isError so hosts surface this to the user/agent.
 * Put the human-readable story in `message`; machine fields in `structured`.
 */
function errorResult(message: string, structured?: unknown): ToolResult {
  const text =
    structured !== undefined
      ? `${message}\n\n--- structured ---\n${JSON.stringify(structured, null, 2)}`
      : message;
  return { content: [{ type: 'text', text }], isError: true, structuredContent: structured };
}

/**
 * If the bridge payload contains `imageBase64` + `imageMimeType`, build a
 * ToolResult that includes an MCP image content block so hosts (Cursor, Claude
 * Desktop, etc.) can render the screenshot inline without any agent-side
 * decoding. The base64 blob is stripped from the JSON summary to avoid
 * duplicating ~88 KB of text.
 *
 * We also lead with a one-line text content block summarizing the capture
 * (ip / filename / size). Hosts that collapse tool-result cards by default
 * (Claude Desktop, Cursor, ChatGPT Desktop) show the first text content as
 * the card preview, so that line is what the user sees before clicking to
 * expand and view the actual image.
 */
function imageResultIfPresent(body: unknown): ToolResult | null {
  if (body == null || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const base64 = typeof b.imageBase64 === 'string' ? b.imageBase64 : null;
  const mimeType = typeof b.imageMimeType === 'string' ? b.imageMimeType : 'image/jpeg';
  if (!base64) return null;
  const { imageBase64: _dropped, ...meta } = b;
  const ip = typeof meta.ip === 'string' && meta.ip ? (meta.ip as string) : '';
  const filename = typeof meta.filename === 'string' && meta.filename ? (meta.filename as string) : '';
  const bytes = typeof meta.bytes === 'number' && Number.isFinite(meta.bytes) ? (meta.bytes as number) : 0;
  const summary =
    'Screenshot' +
    (ip ? ` from ${ip}` : '') +
    (filename ? ` — ${filename}` : '') +
    (bytes ? `, ${formatBytes(bytes)}` : '') +
    ` (${mimeType})`;
  return {
    content: [
      { type: 'text', text: summary },
      { type: 'image', data: base64, mimeType }
    ],
    structuredContent: meta
  };
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function optionalDevice(args: Record<string, unknown>): string | undefined {
  return trimmedArg(args, 'device');
}

/** A non-empty, trimmed string argument, else undefined. */
function trimmedArg(args: Record<string, unknown>, key: string): string | undefined {
  const v = args[key];
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  return s || undefined;
}

/**
 * Tool-level failure from a bridge call — the one choke point for every bridge-backed tool
 * (bespoke, debugger, op-backed), so the Tool Requests "unsupported operation" hint (design 8.4
 * layer 3) is appended in exactly one place, and only for unsupported-operation errors.
 */
function bridgeToolFailure(
  label: string,
  res: { ok: false; status: number; error: string; code?: string; suggestion?: string },
  extra?: Record<string, unknown>
): ToolResult {
  // The bridge's own `suggestion` (e.g. "call connect_device({ device })") is the most specific next step, so it
  // leads; the generic probe/focus reminder follows.
  const next = res.suggestion ? ` ${res.suggestion}` : '';
  const message = `${label}: ${res.error}${next} (HTTP ${res.status}). If you have not already, call probe_bridge once to confirm Roku Dev Studio is running; also confirm the correct device tab is focused (or pass device).`;
  const hint = unsupportedOperationHint(message);
  return errorResult(hint ? `${message}\n${hint}` : message, {
    ...extra,
    httpStatus: res.status,
    bridgeError: res.error,
    ...(res.code ? { code: res.code } : {}),
    ...(res.suggestion ? { suggestion: res.suggestion } : {})
  });
}

/**
 * Warn-only output-schema check. Validates the bridge's response body
 * against the op's declared `outputSchema`; mismatches are logged to
 * stderr (the host's diagnostic pane) but the response still flows back
 * to the agent unchanged. We deliberately keep this non-failing while
 * the schemas themselves are still being tightened — converting to a
 * hard reject is a one-line change once the noise floor is zero.
 */
function warnOnOutputSchemaMismatch(op: RokuOpDescriptor, body: unknown): void {
  if (!op.outputSchema) return;
  try {
    const issues = validateOutput(body, op.outputSchema as Parameters<typeof validateOutput>[1]);
    logOutputSchemaIssues(op.id, issues);
  } catch (e) {
    // Validator should never throw; if it does, treat as warn-only.
    // eslint-disable-next-line no-console
    mcpError(`[output-schema] ${op.id}: validator threw`, e);
  }
}

// ============================================================================
// Auto-generated op-backed tool factory
// ============================================================================

/**
 * Translate an op's strict `ip` schema into the agent-friendly `device`
 * field. Agents see `device: "<IP or serial>"`; the bridge resolves to ip
 * before dispatching the op. Keeps the op descriptor pure while the tool
 * catalog stays ergonomic for LLMs.
 */
function agentFacingSchema(schema: ToolInputSchema): ToolInputSchema {
  const props: Record<string, unknown> = schema.properties ? { ...schema.properties } : {};
  const hadIp = 'ip' in props;
  if (hadIp) {
    delete props.ip;
    props.device = {
      type: 'string',
      description:
        'Target device — IP (e.g. "192.168.1.137") or serial (e.g. "X0004EX9Q7M"). Omit to use the focused device.'
    };
  }
  const required = (schema.required || []).filter((r) => r !== 'ip');
  return {
    type: 'object',
    properties: props,
    ...(required.length > 0 ? { required } : {}),
    ...(schema.oneOf ? { oneOf: schema.oneOf } : {}),
    additionalProperties: schema.additionalProperties ?? false
  };
}

/**
 * Translate a `RokuOp` descriptor into a live MCP tool. Every main-direct op
 * routes to the bridge's `POST /op/<id>`. Renderer ops go through
 * `POST /tool` so the renderer's per-device handler receives the call.
 */
function opToMcpTool(op: RokuOpDescriptor): Tool {
  // `readOnlyHint` derives from the op's explicit `readOnly` axis, NOT from
  // `!destructive`. A mutating-but-non-destructive op (keypress, launch_app,
  // input_text, deep_link) is `readOnly: false, destructive: false` — deriving
  // the hint from `!destructive` would mislabel it read-only and contradict its
  // description. Per MCP semantics `destructiveHint`/`idempotentHint` are only
  // meaningful when `readOnlyHint` is false; reads are inherently idempotent, and a
  // mutating op only claims it via its explicit `idempotent` axis (see RokuOp).
  const annotations: ToolAnnotations = {
    readOnlyHint: op.readOnly,
    destructiveHint: op.destructive,
    idempotentHint: op.idempotent ?? op.readOnly,
    openWorldHint: true
  };
  return {
    name: op.id,
    title: op.title,
    description: op.description,
    inputSchema: agentFacingSchema(op.inputSchema as ToolInputSchema),
    // Docs/validation-only (see the `Tool` type) — not copied onto the real MCP wire response.
    outputSchema: op.outputSchema as ToolInputSchema,
    annotations,
    handler: async (args: Record<string, unknown>) => {
      try {
        if (op.runIn === 'main') {
          const res = await bridgeRequest({
            method: 'POST',
            pathname: `/op/${op.id}`,
            body: args
          });
          if (!res.ok) return bridgeToolFailure(`Tool "${op.id}" failed`, res, { tool: op.id });
          warnOnOutputSchemaMismatch(op, res.body);
          return imageResultIfPresent(res.body) ?? jsonResult(res.body);
        }
        // Renderer-routed: shape the payload `/tool` expects (tool name + args + device).
        const device = optionalDevice(args);
        const payload: Record<string, unknown> = { tool: op.id, args };
        if (device) payload.device = device;
        const res = await bridgeRequest({ method: 'POST', pathname: '/tool', body: payload });
        if (!res.ok) return bridgeToolFailure(`Tool "${op.id}" failed`, res, { tool: op.id });
        warnOnOutputSchemaMismatch(op, res.body);
        return imageResultIfPresent(res.body) ?? jsonResult(res.body);
      } catch (e) {
        return errorResult(e instanceof Error ? e.message : String(e));
      }
    }
  };
}

const OP_BACKED_TOOLS: Tool[] = operations.ALL_OPS.map((op) => opToMcpTool(op));

// ============================================================================
// Tier 1: Discovery / meta tools (pure catalog lookups; always available)
// ============================================================================

function listActionTypes(): ToolResult {
  const types = (Object.keys(catalogs.STEP_SCHEMA) as StepType[]).map((type) => ({
    type,
    label: catalogs.STEP_SCHEMA[type].label,
    description: catalogs.STEP_SCHEMA[type].description,
    required: catalogs.STEP_SCHEMA[type].required,
    optional: catalogs.STEP_SCHEMA[type].optional
  }));
  return jsonResult({ scriptVersions: [...catalogs.SCRIPT_VERSIONS], actions: types });
}

function getActionSchema(args: Record<string, unknown>): ToolResult {
  const type = String(args.type || '').trim();
  if (!type || !(type in catalogs.STEP_SCHEMA)) {
    return errorResult(
      `Unknown step type "${type || '(empty)'}". Required argument "type" must be one of the keys from list_action_types.`,
      { code: 'unknown_action_type', argument: 'type', received: type || null, expected: Object.keys(catalogs.STEP_SCHEMA) }
    );
  }
  return jsonResult({ type, ...catalogs.STEP_SCHEMA[type as StepType] });
}

function getCapabilityBundle(): ToolResult {
  // Delegates to the shared builder in resources.ts so this tool and the
  // capability-bundle.json resource always return the same payload.
  return jsonResult(buildCapabilityBundle());
}

// ============================================================================
// Tier 3: Bespoke bridge tools (not device ops)
// ============================================================================

/**
 * This server binary's mtime when the process started. An app update or rebuild replaces `dist/index.cjs` on disk
 * while the host keeps the old process in memory — the observed failure mode is new tool parameters answered with
 * `additionalProperties` errors. `probe_bridge` compares and tells the agent to restart the host.
 */
const SERVER_FILE_MTIME_AT_START = (() => {
  try {
    return statSync(__filename).mtimeMs;
  } catch {
    return 0;
  }
})();

function serverBuildReplaced(): boolean {
  try {
    return SERVER_FILE_MTIME_AT_START > 0 && statSync(__filename).mtimeMs !== SERVER_FILE_MTIME_AT_START;
  } catch {
    return false;
  }
}

async function probeBridge(): Promise<ToolResult> {
  const status = await getBridgeStatus();
  if (status.live) {
    // Settings → Action Scripts → "Let AI Agents Run Action Scripts" — tells the agent up front
    // whether run_action_script is available or scripts must go through send_script_to_builder.
    const health = await bridgeRequest<{ actionScriptAgentRun?: boolean; rkTools?: { enabled?: boolean; project?: string }; lanHealth?: { blocked?: boolean } }>({ method: 'GET', pathname: '/health' });
    const body = health.ok && health.body && typeof health.body === 'object' ? health.body : null;
    const actionScriptAgentRun = body ? body.actionScriptAgentRun === true : false;
    const rkTools = { enabled: body?.rkTools?.enabled === true, ...(typeof body?.rkTools?.project === 'string' ? { project: body.rkTools.project } : {}) };
    return jsonResult({
      live: true,
      pid: status.descriptor.pid,
      port: status.descriptor.port,
      startedAt: status.descriptor.startedAt,
      actionScriptAgentRun,
      rkTools,
      // `lanHealth.blocked: true` = this machine is refusing the app local network access — the reason behind empty
      // scans and unreachable devices; tell the user where to look (the sidebar card does) rather than retrying.
      ...(body?.lanHealth && typeof body.lanHealth === 'object' ? { lanHealth: body.lanHealth } : {}),
      ...(serverBuildReplaced()
        ? {
            restartRequired: true,
            restartReason:
              'The Roku Dev Studio MCP server binary was updated after this process started (the app was updated or rebuilt). Tool schemas in this process may be stale — ask the user to restart the MCP host/client (reload the server) before relying on new parameters.'
          }
        : {})
    });
  }
  return jsonResult({ live: false, reason: status.reason });
}

async function getSelectedDevice(): Promise<ToolResult> {
  const res = await bridgeRequest({ method: 'GET', pathname: '/selected-device' });
  if (!res.ok) return bridgeToolFailure('get_selected_device', res);
  return jsonResult(res.body);
}

async function listDevices(): Promise<ToolResult> {
  const res = await bridgeRequest({ method: 'GET', pathname: '/devices' });
  if (!res.ok) return bridgeToolFailure('list_devices', res);
  return jsonResult(res.body);
}

async function listAppConnectorFunctions(args: Record<string, unknown>): Promise<ToolResult> {
  const device = optionalDevice(args);
  const pathname = device
    ? `/app-connector/functions?device=${encodeURIComponent(device)}`
    : '/app-connector/functions';
  const res = await bridgeRequest({ method: 'GET', pathname });
  if (!res.ok) return bridgeToolFailure('list_app_connector_functions', res);
  return jsonResult(res.body);
}

async function connectDeviceTool(args: Record<string, unknown>): Promise<ToolResult> {
  const device = optionalDevice(args);
  if (!device) {
    return errorResult(
      'Missing required argument "device". Pass a string: Roku IP (e.g. "192.168.1.68") or serial from list_devices.',
      { code: 'missing_device', argument: 'device' }
    );
  }
  const res = await bridgeRequest({ method: 'POST', pathname: '/connect-device', body: { device } });
  if (!res.ok) return bridgeToolFailure('connect_device', res);
  return jsonResult(res.body);
}

function validateScriptTool(args: Record<string, unknown>): ToolResult {
  let script: unknown = args.script;
  if (typeof script === 'string') {
    try {
      script = JSON.parse(script);
    } catch (e) {
      return errorResult(
        `Invalid input: could not parse argument "script" as JSON — ${e instanceof Error ? e.message : String(e)}. Pass a JSON object or a string containing the full script JSON.`,
        { code: 'script_parse_error', argument: 'script' }
      );
    }
  }
  if (script == null) {
    return errorResult(
      'Invalid input: missing required argument "script". Provide the Action Script as a JSON object (preferred) or as a JSON string.',
      { code: 'missing_script', argument: 'script' }
    );
  }
  if (typeof script !== 'object' || Array.isArray(script)) {
    return errorResult(
      'Invalid input: "script" must be a JSON object with at least a "steps" array, not an array or primitive.',
      { code: 'script_not_object', received: typeof script }
    );
  }
  const raw = validateScript(script);
  const payload = wrapValidationForAgent(raw);
  if (!payload.ok) {
    return jsonResult(payload, {
      preamble:
        'Action Script validation failed (ok=false). Fix every entry in `errors` (use `path` and `code`). `humanSummary` duplicates the same issues in plain text. See `referenceTools` for which discovery tools to call next.',
      isError: true
    });
  }
  return jsonResult(payload, {
    preamble:
      'Action Script validation succeeded (ok=true). Before handing this script to the Builder with send_script_to_builder, confirm appFunction names still match list_app_connector_functions for that channel. (Reminder: for a single deterministic action, prefer the matching direct op — keypress / launch_app / ecp_post / rale_command / screenshot — over an Action Script.)'
  });
}

/**
 * Parse + validate the `script` argument shared by send_script_to_builder and run_action_script:
 * accepts an object or a JSON string, and runs the same structural checks as validate_script.
 */
function parseValidatedScriptArg(
  args: Record<string, unknown>,
  toolName: string
): { script: Record<string, unknown> } | { error: ToolResult } {
  let script: unknown = args.script;
  if (typeof script === 'string') {
    try {
      script = JSON.parse(script);
    } catch (e) {
      return {
        error: errorResult(
          `Invalid input: could not parse "script" as JSON — ${e instanceof Error ? e.message : String(e)}.`,
          { code: 'script_parse_error', argument: 'script' }
        )
      };
    }
  }
  if (script == null) {
    return {
      error: errorResult('Invalid input: missing required argument "script".', {
        code: 'missing_script',
        argument: 'script'
      })
    };
  }
  if (typeof script !== 'object' || Array.isArray(script)) {
    return {
      error: errorResult('Invalid input: "script" must be a JSON object with a "steps" array.', {
        code: 'script_not_object'
      })
    };
  }
  const validation = validateScript(script);
  if (!validation.ok) {
    const wrapped = wrapValidationForAgent(validation);
    return {
      error: errorResult(
        `Refusing to ${toolName === 'run_action_script' ? 'run' : 'send'}: the same structural checks as validate_script failed.\n\n${formatValidationErrorsForAgent(validation.errors)}\n\nCall validate_script with this script, fix every error until ok=true, then retry ${toolName}.`,
        wrapped
      )
    };
  }
  return { script: script as Record<string, unknown> };
}

async function sendScriptToBuilder(args: Record<string, unknown>): Promise<ToolResult> {
  const parsed = parseValidatedScriptArg(args, 'send_script_to_builder');
  if ('error' in parsed) return parsed.error;
  const { script } = parsed;
  const device = optionalDevice(args);
  const res = await bridgeRequest({
    method: 'POST',
    pathname: '/builder/drop-script',
    body: device ? { script, device } : { script }
  });
  if (!res.ok) {
    return errorResult(
      `Bridge refused drop-script: ${res.error} (HTTP ${res.status}). Dev Studio must be running with Action Scripts / Builder available on the target tab.`,
      { httpStatus: res.status, bridgeError: res.error, device: device || null }
    );
  }
  return jsonResult({
    delivered: true,
    note: 'Script handed off to the Roku Dev Studio Builder. Ask the user to review and run.',
    bridge: res.body,
    inputReminder:
      'Arguments used: script (object), device (optional). Same script shape as validate_script; see get_capability_bundle.actionScriptAgentContract.'
  });
}

/**
 * Run a validated script in Dev Studio's Executor. Main enforces the user's
 * "Let AI Agents Run Action Scripts" setting (403 when off); the renderer starts the run and
 * answers immediately with a runId — scripts with `wait` steps can take minutes, far past the
 * bridge request timeout, so progress is read back with get_action_script_run.
 */
async function runActionScriptTool(args: Record<string, unknown>): Promise<ToolResult> {
  // A script the user saved in Dev Studio (Builder → Save) runs by name — no JSON travels through the chat.
  const savedName = typeof args.savedName === 'string' && args.savedName.trim() ? args.savedName.trim() : '';
  let scriptArgs: Record<string, unknown>;
  if (savedName) {
    scriptArgs = { savedName };
  } else {
    const parsed = parseValidatedScriptArg(args, 'run_action_script');
    if ('error' in parsed) return parsed.error;
    scriptArgs = { script: parsed.script };
  }
  const device = optionalDevice(args);
  const payload: Record<string, unknown> = { tool: 'run_action_script', args: scriptArgs };
  if (device) payload.device = device;
  const res = await bridgeRequest<{ runId?: unknown; stepCount?: unknown }>({ method: 'POST', pathname: '/tool', body: payload });
  if (!res.ok) {
    if (res.status === 403) {
      return errorResult(
        `Not allowed: ${res.error}\n\nFall back to send_script_to_builder so the user can review and run the script, and tell them the setting to turn on if they want you to run scripts directly.`,
        { code: 'agent_run_disabled', httpStatus: 403, fallback: 'send_script_to_builder', device: device || null }
      );
    }
    return errorResult(
      `Bridge refused run_action_script: ${res.error} (HTTP ${res.status}). Dev Studio must be running with the target device tab open and reachable.`,
      { httpStatus: res.status, bridgeError: res.error, device: device || null }
    );
  }
  const body = res.body && typeof res.body === 'object' ? res.body : {};
  return jsonResult({
    started: true,
    runId: String(body.runId ?? ''),
    stepCount: typeof body.stepCount === 'number' ? body.stepCount : 0,
    note: 'Run started in Roku Dev Studio\'s Executor; the user can watch, pause or stop it there. Poll get_action_script_run({ runId }) every few seconds until status is no longer "running".'
  });
}

async function getActionScriptRunTool(args: Record<string, unknown>): Promise<ToolResult> {
  const runId = String(args.runId ?? '').trim();
  if (!runId) {
    return errorResult('Missing required argument "runId" (from run_action_script).', { code: 'missing_run_id', argument: 'runId' });
  }
  const device = optionalDevice(args);
  const payload: Record<string, unknown> = { tool: 'get_action_script_run', args: { runId } };
  if (device) payload.device = device;
  const res = await bridgeRequest({ method: 'POST', pathname: '/tool', body: payload });
  if (!res.ok) return bridgeToolFailure('get_action_script_run', res);
  return jsonResult(res.body);
}

/**
 * Convenience wrapper around `rale_command` for the most common read-only
 * lookup. Agents can call this directly; it just translates to the full
 * rale_command under the hood.
 */
async function raleGetNodeByIdTool(args: Record<string, unknown>): Promise<ToolResult> {
  const path = Array.isArray(args.path) ? args.path : [];
  const id = String(args.id || '').trim();
  if (!id) {
    return errorResult('Missing required argument "id" (non-empty string).', {
      code: 'missing_id',
      argument: 'id'
    });
  }
  const strings = (v: unknown): string[] =>
    (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((f): f is string => typeof f === 'string' && f.trim() !== '');
  const fields = strings(args.fields);
  const expand = strings(args.expand);
  const expandDepth = Math.max(0, Math.min(3, Math.floor(Number(args.expandDepth) || 0)));
  const device = optionalDevice(args);
  const payload: Record<string, unknown> = {
    tool: 'rale_command',
    args: { command: 'getNodeById', args: { path, id }, ...(expand.length ? { expand, expandDepth } : {}) }
  };
  if (device) payload.device = device;
  const res = await bridgeRequest({ method: 'POST', pathname: '/tool', body: payload });
  if (!res.ok) return bridgeToolFailure('rale_get_node_by_id', res);
  return jsonResult(fields.length ? pickNodeFields(res.body, fields) : res.body);
}

/**
 * `fields` filter for a RALE node body (`{ item, path, fieldlist, childlist, layout, expanded? }`): keep the
 * node's identity (`item`, `path`), only the requested `fieldlist` entries, and any `expanded` values, so an
 * agent that needs three fields of a 200-field node does not pay for all of them. Other shapes (an error
 * object, a wrapped node under `fields` / `node`) keep the older key-level pick.
 */
function pickNodeFields(body: unknown, fields: string[]): unknown {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const o = body as Record<string, unknown>;
  const fl = o.fieldlist ?? o.fieldList;
  if (fl && typeof fl === 'object' && !Array.isArray(fl)) {
    const want = new Set(fields);
    const out: Record<string, unknown> = {
      item: o.item,
      path: o.path,
      fieldlist: Object.fromEntries(Object.entries(fl as Record<string, unknown>).filter(([k]) => want.has(k)))
    };
    for (const k of ['expanded', 'expandInfo', 'error']) if (k in o) out[k] = o[k];
    return out;
  }
  const want = new Set([...fields, 'id', 'subtype', 'type', 'name']);
  const pick = (m: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(m).filter(([k]) => want.has(k)));
  for (const key of ['fields', 'node']) {
    const inner = o[key];
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) return { ...o, [key]: pick(inner as Record<string, unknown>) };
  }
  return pick(o);
}

type AppUiFetch =
  | { root: AppUiRoot }
  | { bridge: Extract<BridgeResponse, { ok: false }> }
  | { error: string; code: 'ecp_query_failed' | 'no_app_ui' | 'app_ui_error'; raw?: string };

/**
 * One `/query/app-ui` read, parsed. Same op route as ecp_query — the bridge's per-device routing
 * (local / relay / RCE) and password fill apply. Shared by `query_app_ui` and `wait_for_app_ui`.
 */
async function fetchAppUiRoot(device: string | undefined): Promise<AppUiFetch> {
  const payload: Record<string, unknown> = { endpoint: '/query/app-ui' };
  if (device) payload.device = device;
  const res = await bridgeRequest<{ success?: boolean; data?: unknown; error?: string }>({ method: 'POST', pathname: '/op/ecp_query', body: payload });
  if (!res.ok) return { bridge: res };
  const r = res.body;
  if (!r || !r.success || r.data == null) return { error: `/query/app-ui failed: ${r?.error ?? 'no response'}`, code: 'ecp_query_failed' };
  const root = appUi.parseAppUiXml(r.data);
  if (!root) return { error: 'No <app-ui> tree in the response — is an app in the foreground?', code: 'no_app_ui', raw: String(r.data).slice(0, 400) };
  // `<app-ui><status>FAILED</status><error>No active app</error></app-ui>`: the home screen, or a launch still in flight.
  const failed = /<error>([^<]*)<\/error>/i.exec(String(r.data));
  if (failed && !(root.children as AppUiRoot[]).some((c) => c.type.toLowerCase() === 'topscreen')) {
    return { error: `/query/app-ui: ${failed[1].trim() || 'FAILED'}`, code: 'app_ui_error' };
  }
  return { root };
}

/** The `name` / `type` / `text` node filter shared by `query_app_ui` and `wait_for_app_ui`. */
function appUiNodeFilter(args: Record<string, unknown>): { name?: string; type?: string; text?: string } {
  const name = trimmedArg(args, 'name');
  const type = trimmedArg(args, 'type');
  const text = trimmedArg(args, 'text');
  return { ...(name ? { name } : {}), ...(type ? { type } : {}), ...(text ? { text } : {}) };
}

/**
 * `query_app_ui`: the rendered SceneGraph tree (ECP `/query/app-ui`) condensed for an agent — a flat,
 * filtered node list (and the indented text tree when unfiltered) instead of the raw XML `ecp_query`
 * would return. Read-only; works for BrightScript and TypeScript (RSG 2.0) apps, no App Connector.
 */
async function queryAppUiTool(args: Record<string, unknown>): Promise<ToolResult> {
  const device = optionalDevice(args);
  const got = await fetchAppUiRoot(device);
  if ('bridge' in got) return bridgeToolFailure('query_app_ui', got.bridge);
  if ('error' in got) return errorResult(got.error, { code: got.code, ...(got.raw ? { raw: got.raw } : {}) });
  const root = got.root;
  const maxDepth = typeof args.maxDepth === 'number' && args.maxDepth >= 1 ? Math.floor(args.maxDepth) : undefined;
  const filter = {
    ...appUiNodeFilter(args),
    ...(args.focusedOnly === true ? { focusedOnly: true } : {}),
    ...(maxDepth !== undefined ? { maxDepth } : {})
  };
  const attributes = Array.isArray(args.attributes) ? args.attributes.filter((a): a is string => typeof a === 'string') : undefined;
  const filtered = Object.keys(filter).some((k) => k !== 'maxDepth');
  // One representation by default (token budget): the text tree for an unfiltered overview, the node list when
  // filtering; `format` overrides. The list is capped at `maxNodes` (default 500) with `truncated: true`.
  const format = args.format === 'list' || args.format === 'tree' || args.format === 'both' ? args.format : filtered ? 'list' : 'tree';
  const maxNodes = typeof args.maxNodes === 'number' && args.maxNodes >= 1 ? Math.floor(args.maxNodes) : 500;
  const all = appUi.condenseAppUiNodes(root, filter, attributes);
  const nodes = format === 'tree' ? [] : all.slice(0, maxNodes);
  return jsonResult({
    ...(device ? { device } : {}),
    nodeCount: appUi.flattenAppUiNodes(root).length,
    matched: all.length,
    nodes,
    ...(format !== 'tree' && all.length > nodes.length ? { truncated: true } : {}),
    ...(format !== 'list' ? { tree: appUi.formatAppUiTreeText(root, maxDepth) } : {}),
    ...(args.focusChain === true ? { focusChain: focusChainOf(root) } : {})
  });
}

/** Root → deepest `focused="true"` node, as `{ type, depth, name? }` — the scene's focus path (queued agent request). */
function focusChainOf(root: AppUiRoot): Array<{ type: string; depth: number; name?: string }> {
  let best: AppUiRoot[] = [];
  const walk = (n: AppUiRoot, path: AppUiRoot[]): void => {
    for (const child of n.children as AppUiRoot[]) {
      const p = [...path, child];
      if (child.attrs.focused === 'true' && p.length > best.length) best = p;
      walk(child, p);
    }
  };
  walk(root, []);
  return best.map((n) => ({ type: n.type, depth: n.depth, ...(n.attrs.name ? { name: n.attrs.name } : {}) }));
}

/**
 * `wait_for_app_ui`: poll `/query/app-ui` until the foreground app has drawn something below its scene (or a
 * `name` / `type` / `text` node exists), so an agent does not guess readiness from screenshots after
 * `launch_app`. `appId` keeps the previous app's tree (or the home screen) from counting while the launch is
 * still in flight. A timeout is a normal `ready: false` result — like `debugger_wait_for_stop`'s `stopped: false`.
 */
async function waitForAppUiTool(args: Record<string, unknown>): Promise<ToolResult> {
  const device = optionalDevice(args);
  const appId = trimmedArg(args, 'appId');
  const filter = appUiNodeFilter(args);
  const int = (key: string, def: number, min: number, max: number): number => {
    const v = args[key];
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : def;
  };
  const timeoutMs = int('timeoutMs', 30_000, 500, 60_000); // hosts commonly cap a tool call at 60 s
  const pollMs = int('pollMs', 500, 250, 5_000);
  const started = Date.now();
  let attempts = 0;
  let lastError: string | undefined;
  let last: AppUiReadiness | undefined;
  for (;;) {
    attempts++;
    const got = await fetchAppUiRoot(device);
    if ('bridge' in got) return bridgeToolFailure('wait_for_app_ui', got.bridge);
    if ('error' in got) {
      lastError = got.error; // the device refuses the query while a launch is in flight — keep polling
    } else {
      lastError = undefined;
      last = appUi.appUiReadiness(got.root, appId, filter);
      if (last.ready) return jsonResult({ ...last, elapsedMs: Date.now() - started, attempts, ...(device ? { device } : {}) });
    }
    const elapsedMs = Date.now() - started;
    if (elapsedMs + pollMs > timeoutMs) {
      const reason = lastError ? 'query_failed' : appId && last?.appId !== appId ? 'other_app' : Object.keys(filter).length ? 'no_match' : 'scene_empty';
      return jsonResult({ ...last, ready: false, reason, elapsedMs, attempts, ...(lastError ? { lastError } : {}), ...(device ? { device } : {}) });
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

// ----------------------------------------------------------------------------
// Network Inspector (read-only). Whole-hotspot packet/HTTP capture that Dev
// Studio runs in its main process — or, for a device connected through an RDS
// Relay location, that the relay server runs (the bridge forwards to the relay's
// own capture; responses then carry `relayServerUrl`). Roku Cloud Emulator
// devices have no Network Inspector (409). All gated on the feature being
// enabled where the capture runs; when disabled the bridge returns structured
// remediation (surface it to the user). HTTPS request/response bodies are only present when the MITM proxy is
// active (CA injected into the sideloaded channel); otherwise expect HTTP plus
// DNS/TLS metadata only.
// ----------------------------------------------------------------------------

/** `?device=` for the two GET routes — the bridge resolves it like the POST tools' `device` body field. */
function networkInspectorDeviceQuery(args: Record<string, unknown>): string {
  const device = typeof args.device === 'string' ? args.device.trim() : '';
  return device ? `?device=${encodeURIComponent(device)}` : '';
}

async function networkInspectorStatusTool(args: Record<string, unknown>): Promise<ToolResult> {
  const res = await bridgeRequest({ method: 'GET', pathname: `/network-inspector/status${networkInspectorDeviceQuery(args)}` });
  if (!res.ok) return bridgeToolFailure('network_inspector_status', res);
  return jsonResult(res.body);
}

async function networkInspectorListEventsTool(args: Record<string, unknown>): Promise<ToolResult> {
  const res = await bridgeRequest({ method: 'POST', pathname: '/network-inspector/events', body: args });
  if (!res.ok) return bridgeToolFailure('network_inspector_list_events', res);
  return jsonResult(res.body);
}

async function networkInspectorGetEventDetailTool(args: Record<string, unknown>): Promise<ToolResult> {
  const id = String(args.id || '').trim();
  if (!id) {
    return errorResult('Missing required argument "id" (an event id from network_inspector_list_events).', {
      code: 'missing_id',
      argument: 'id'
    });
  }
  const res = await bridgeRequest({ method: 'POST', pathname: '/network-inspector/event-detail', body: args });
  if (!res.ok) return bridgeToolFailure('network_inspector_get_event_detail', res);
  return jsonResult(res.body);
}

async function networkInspectorAnalyzeTool(args: Record<string, unknown>): Promise<ToolResult> {
  const res = await bridgeRequest({ method: 'POST', pathname: '/network-inspector/analyze', body: args });
  if (!res.ok) return bridgeToolFailure('network_inspector_analyze', res);
  return jsonResult(res.body);
}

async function networkInspectorFindTool(args: Record<string, unknown>): Promise<ToolResult> {
  const query = String(args.query || '').trim();
  if (!query) {
    return errorResult('Missing required argument "query" (the text or regex to search for).', {
      code: 'missing_query',
      argument: 'query'
    });
  }
  const res = await bridgeRequest({ method: 'POST', pathname: '/network-inspector/find', body: args });
  if (!res.ok) return bridgeToolFailure('network_inspector_find', res);
  return jsonResult(res.body);
}

async function networkInspectorGetCaInfoTool(args: Record<string, unknown>): Promise<ToolResult> {
  const res = await bridgeRequest({ method: 'GET', pathname: `/network-inspector/ca-info${networkInspectorDeviceQuery(args)}` });
  if (!res.ok) return bridgeToolFailure('network_inspector_get_ca_info', res);
  return jsonResult(res.body);
}

const NETWORK_FIND_SCOPES = ['url', 'reqHeaders', 'reqBody', 'respHeaders', 'respBody'] as const;

const NETWORK_EVENT_TYPES = [
  'dns-query',
  'dns-response',
  'tls-handshake',
  'tcp-connection',
  'udp-datagram',
  'http-transaction'
] as const;

const NETWORK_STATUS_CLASSES = ['2xx', '3xx', '4xx', '5xx'] as const;

/** Shared schema fragment: an array of values, OR'd together. Deliberately NOT a scalar-or-array
 *  `oneOf` — that shape is ambiguous for JSON-Schema-to-tool-call serialization (a client can send
 *  a single value as a bare string instead of a one-element array, which the backend then silently
 *  treats as "no filter"). An array is unambiguous; the backend still tolerates a bare scalar too. */
function orArray(itemSchema: Record<string, unknown>): Record<string, unknown> {
  return { type: 'array', items: itemSchema, description: 'One or more values to match (OR).' };
}

/** Fields on `roku-dev-studio-network-inspector`'s `ParsedNetworkEvent` — reused by every NI tool
 *  below whose response embeds one or more captured events, so the shape is declared once. */
const NETWORK_EVENT_PROPERTIES = {
  id: { type: 'string' },
  type: { type: 'string', enum: NETWORK_EVENT_TYPES as unknown as string[] },
  deviceIp: { type: 'string' },
  timestamp: { type: 'string' },
  hostname: { type: 'string' },
  resolvedIps: { type: 'array', items: { type: 'string' } },
  sni: { type: 'string' },
  destIp: { type: 'string' },
  destPort: { type: 'number' },
  ttl: { type: 'number' },
  flowId: { type: 'string' },
  httpRequest: { type: 'object', additionalProperties: true },
  httpResponse: { type: 'object', additionalProperties: true },
  mitm: { type: 'boolean' },
  replay: { type: 'boolean' },
  durationMs: { type: 'number' },
  // DNS/Connect/TLS/Send/Wait/Download phase breakdown for a proxied HTTP transaction — see
  // NetworkTimingPhases in roku-dev-studio-network-inspector/types.ts. Absent whenever a phase
  // (or the whole object) couldn't be measured.
  timing: {
    type: 'object',
    properties: {
      dnsMs: { type: 'number' },
      connectMs: { type: 'number' },
      tlsMs: { type: 'number' },
      sendMs: { type: 'number' },
      waitMs: { type: 'number' },
      receiveMs: { type: 'number' }
    },
    additionalProperties: false
  },
  detailAvailable: { type: 'boolean' },
  note: { type: 'string' }
} as const;

const NETWORK_INSPECTOR_TOOLS: Tool[] = [
  {
    name: 'network_inspector_status',
    title: 'Network Inspector: Status',
    description: [
      'Report whether the Network Inspector serving `device` is enabled and actively capturing, plus connected Roku clients, packet/event counts, MITM (HTTPS decryption) state, and `prerequisites[]` remediation.',
      'Dev Studio\'s own capture for a local Roku; the relay server\'s capture (`relayServerUrl`) for a Roku connected through an RDS Relay location.',
      '**Call this first** before the other network_inspector_* tools — if `ready` is false, relay `notice` / `remediation` to the user (enable the feature, grant capture access, connect the Roku to the hotspot).',
      'Reads return nothing useful until `ready` is true.'
    ],
    inputSchema: { type: 'object', properties: { device: { type: 'string', description: 'Optional Roku IP or serial. Omit to use the focused Dev Studio tab (a device connected through an RDS Relay location is read from that relay\'s Network Inspector).' } }, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        // `status` has many more platform/MITM/hotspot fields (see NetworkInspectorStatus in
        // roku-dev-studio-network-inspector/types.ts) — only the ones most relevant to an agent
        // are declared; additionalProperties covers the rest.
        status: {
          type: 'object',
          properties: {
            enabled: { type: 'boolean' },
            captureActive: { type: 'boolean' },
            mitmEnabled: { type: 'boolean' },
            mitmActive: { type: 'boolean' },
            eventsBuffered: { type: 'number' },
            packetsCaptured: { type: 'number' },
            packetsDropped: { type: 'number' },
            connectedClients: { type: 'array' },
            matchedSerials: { type: 'array', items: { type: 'string' } },
            lastError: { type: 'string' }
          },
          additionalProperties: true
        },
        ready: { type: 'boolean' },
        notice: { type: 'string' },
        remediation: { type: 'array', items: { type: 'string' } },
        deviceIp: { type: 'string' },
        // Present only when the device is connected through an RDS Relay location: the read was served by
        // that relay's own Network Inspector (its capture, its CA), not the desktop's.
        relayServerUrl: { type: 'string' },
      },
      required: ['status', 'ready'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => networkInspectorStatusTool(args)
  },
  {
    name: 'network_inspector_list_events',
    title: 'Network Inspector: List Events',
    description: [
      'List captured network events as lightweight summaries (no full headers/body — drill down with network_inspector_get_event_detail using an event `id`).',
      'Summary-first by design to protect context.',
      'All filters optional and AND-combined across fields; give a field an array to OR within it (e.g. `status: [404, 500]`): `device` (IP or serial; omit for all Rokus on the hotspot), `host` (case-insensitive substring of hostname/SNI/URL), `method` (GET/POST/…), `type` (one of the network event types), `status` (exact HTTP response status code(s)), `statusClass` (\'2xx\'|\'3xx\'|\'4xx\'|\'5xx\'), `contentType` (case-insensitive substring against the response Content-Type, e.g. "json"), `errorsOnly` (HTTP status >= 400 — a shortcut for statusClass 4xx+5xx), `mitmOnly` (decrypted-HTTPS transactions only), `limit` (default 200, max 2000).',
      'Returns most-recent events.',
      'Requires Network Inspector enabled (see network_inspector_status).'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        device: { type: 'string', description: 'Optional Roku IP or serial. Omit to include every Roku on Dev Studio\'s hotspot (or, when the focused tab is an RDS Relay device, that relay\'s capture for it).' },
        host: { type: 'string', description: 'Optional case-insensitive substring matched against hostname, TLS SNI, or request URL.' },
        method: { type: 'string', description: 'Optional HTTP method filter (e.g. "GET", "POST").' },
        type: { type: 'string', description: 'Optional event type filter.', enum: NETWORK_EVENT_TYPES as unknown as string[] },
        status: orArray({ type: 'number', description: 'Exact HTTP response status code, e.g. 404.' }),
        statusClass: orArray({ type: 'string', description: 'Response status class.', enum: NETWORK_STATUS_CLASSES as unknown as string[] }),
        contentType: orArray({ type: 'string', description: 'Case-insensitive substring against the response Content-Type (falls back to the request\'s), e.g. "json" or "image".' }),
        errorsOnly: { type: 'boolean', description: 'Only HTTP transactions with a response status >= 400.' },
        mitmOnly: { type: 'boolean', description: 'Only decrypted-HTTPS transactions captured via the MITM proxy.' },
        limit: { type: 'number', description: 'Max events to return (default 200, max 2000).' }
      },
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        events: {
          type: 'array',
          items: { type: 'object', properties: { ...NETWORK_EVENT_PROPERTIES }, additionalProperties: true }
        },
        count: { type: 'number' },
        // Echoes the resolved filter — `null` when no `device` argument was given/resolved.
        deviceIp: { type: ['string', 'null'] },
        notice: { type: 'string' },
        remediation: { type: 'array', items: { type: 'string' } },
        // Present only when the device is connected through an RDS Relay location: the read was served by
        // that relay's own Network Inspector (its capture, its CA), not the desktop's.
        relayServerUrl: { type: 'string' },
      },
      required: ['events', 'count', 'deviceIp'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => networkInspectorListEventsTool(args)
  },
  {
    name: 'network_inspector_get_event_detail',
    title: 'Network Inspector: Event Detail',
    description: [
      'Fetch the full headers and body for one captured event by `id` (from network_inspector_list_events).',
      'Bodies are capped at `maxBodyChars` (default 4096) and the response lists `warnings` when truncated; pass `includeFullBody: true` to override.',
      'DNS/TLS/TCP events have no body and may return 404.',
      'Pass the same `device` you listed with when it is connected through an RDS Relay location — the id lives in that relay\'s capture.',
      'Requires Network Inspector enabled.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Required. Event id from network_inspector_list_events.' },
        device: { type: 'string', description: 'Optional Roku IP or serial. Omit to use the focused Dev Studio tab (a device connected through an RDS Relay location is read from that relay\'s Network Inspector).' },
        includeFullBody: { type: 'boolean', description: 'Return untruncated request/response bodies (can be large).' },
        maxBodyChars: { type: 'number', description: 'Per-side body character cap when includeFullBody is not set (default 4096).' }
      },
      required: ['id'],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        event: { type: 'object', properties: { ...NETWORK_EVENT_PROPERTIES }, additionalProperties: true },
        warnings: { type: 'array', items: { type: 'string' } },
        // Present only when the device is connected through an RDS Relay location: the read was served by
        // that relay's own Network Inspector (its capture, its CA), not the desktop's.
        relayServerUrl: { type: 'string' },
      },
      required: ['event', 'warnings'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => networkInspectorGetEventDetailTool(args)
  },
  {
    name: 'network_inspector_analyze',
    title: 'Network Inspector: Analyze',
    description: [
      'Aggregate the captured buffer into hotspots and rollups in one call — counts by event type, by HTTP status class (2xx/3xx/4xx/5xx), top hosts (with error counts), top content types, total HTTP/MITM transactions, error count, and the largest responses.',
      'Use this to orient on a session before drilling into individual events.',
      'Accepts the same optional filters as network_inspector_list_events (`device`, `host`, `method`, `type`, `status`, `statusClass`, `contentType`, `errorsOnly`, `mitmOnly`).',
      'Requires Network Inspector enabled.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        device: { type: 'string', description: 'Optional Roku IP or serial. Omit to include every Roku on Dev Studio\'s hotspot (or, when the focused tab is an RDS Relay device, that relay\'s capture for it).' },
        host: { type: 'string', description: 'Optional case-insensitive substring matched against hostname, TLS SNI, or request URL.' },
        method: { type: 'string', description: 'Optional HTTP method filter.' },
        type: { type: 'string', description: 'Optional event type filter.', enum: NETWORK_EVENT_TYPES as unknown as string[] },
        status: orArray({ type: 'number', description: 'Exact HTTP response status code, e.g. 404.' }),
        statusClass: orArray({ type: 'string', description: 'Response status class.', enum: NETWORK_STATUS_CLASSES as unknown as string[] }),
        contentType: orArray({ type: 'string', description: 'Case-insensitive substring against the response Content-Type (falls back to the request\'s), e.g. "json" or "image".' }),
        errorsOnly: { type: 'boolean', description: 'Only count HTTP transactions with a response status >= 400.' },
        mitmOnly: { type: 'boolean', description: 'Only count decrypted-HTTPS transactions.' }
      },
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        analysis: {
          type: 'object',
          properties: {
            totalMatched: { type: 'number' },
            byType: { type: 'object', additionalProperties: true },
            byStatusClass: { type: 'object', additionalProperties: true },
            topHosts: {
              type: 'array',
              items: {
                type: 'object',
                properties: { host: { type: 'string' }, count: { type: 'number' }, errors: { type: 'number' } },
                required: ['host', 'count', 'errors'],
                additionalProperties: false
              }
            },
            topContentTypes: {
              type: 'array',
              items: {
                type: 'object',
                properties: { contentType: { type: 'string' }, count: { type: 'number' } },
                required: ['contentType', 'count'],
                additionalProperties: false
              }
            },
            httpTransactions: { type: 'number' },
            mitmTransactions: { type: 'number' },
            errors: { type: 'number' },
            largestResponses: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  host: { type: 'string' },
                  url: { type: 'string' },
                  status: { type: 'number' },
                  bytes: { type: 'number' }
                },
                required: ['id', 'bytes'],
                additionalProperties: false
              }
            }
          },
          required: [
            'totalMatched', 'byType', 'byStatusClass', 'topHosts', 'topContentTypes',
            'httpTransactions', 'mitmTransactions', 'errors', 'largestResponses'
          ],
          additionalProperties: false
        },
        // Echoes the resolved filter — `null` when no `device` argument was given/resolved.
        deviceIp: { type: ['string', 'null'] },
        notice: { type: 'string' },
        remediation: { type: 'array', items: { type: 'string' } },
        // Present only when the device is connected through an RDS Relay location: the read was served by
        // that relay's own Network Inspector (its capture, its CA), not the desktop's.
        relayServerUrl: { type: 'string' },
      },
      required: ['analysis', 'deviceIp'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => networkInspectorAnalyzeTool(args)
  },
  {
    name: 'network_inspector_find',
    title: 'Network Inspector: Find in Content',
    description: [
      'Search the FULL content of captured transactions — request/response URL, headers, and bodies — for `query`, unlike network_inspector_list_events\' `host` filter which only matches hostname/SNI/URL.',
      'This is the tool for "which request(s) contain X" (a session id, an error string, a specific JSON field/value) across the whole buffer, without paging through every event with get_event_detail.',
      'Each result carries `total` (match count), `scopes` (per-scope breakdown: url/reqHeaders/reqBody/respHeaders/respBody), and the matching event\'s summary (host/url/method/status) inline.',
      '`query` is required; `scopes` optionally narrows which parts are searched (omit for all); `caseSensitive` (default false); `regex` treats `query` as a JS regex (a dangerous/over-long pattern safely degrades to a literal search rather than erroring).',
      '`device` optional — omit to search every Roku with captured traffic. `limit` caps results (default 50, max 500).',
      'Requires Network Inspector enabled (see network_inspector_status).'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        device: { type: 'string', description: 'Optional Roku IP or serial. Omit to search every Roku with captured traffic on Dev Studio\'s hotspot (or, when the focused tab is an RDS Relay device, that relay\'s capture for it).' },
        query: { type: 'string', description: 'Required. Text (or regex, with `regex: true`) to search for.' },
        scopes: {
          type: 'array',
          items: { type: 'string', enum: NETWORK_FIND_SCOPES as unknown as string[] },
          description: 'Optional. Which parts to search: url, reqHeaders, reqBody, respHeaders, respBody. Omit for all.'
        },
        caseSensitive: { type: 'boolean', description: 'Case-sensitive match (default false).' },
        regex: { type: 'boolean', description: 'Treat `query` as a JS regular expression (default false).' },
        limit: { type: 'number', description: 'Max matching events to return (default 50, max 500).' }
      },
      required: ['query'],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        matches: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              total: { type: 'number' },
              scopes: { type: 'object', additionalProperties: true },
              // Always present (a single-term request is still routed through the multi-term
              // matcher), keyed by term id — `{q1: {total, scopes}}` for this tool's one implicit term.
              terms: { type: 'object', additionalProperties: true },
              // `null` when the matched event fell outside the summary lookup window used to
              // enrich matches with host/url/method/status (see mcp-bridge.ts's `/network-inspector/find` route).
              event: { type: ['object', 'null'], properties: { ...NETWORK_EVENT_PROPERTIES }, additionalProperties: true }
            },
            required: ['id', 'total', 'scopes', 'terms', 'event'],
            additionalProperties: false
          }
        },
        count: { type: 'number' },
        // Echoes the resolved filter — `null` when no `device` argument was given/resolved.
        deviceIp: { type: ['string', 'null'] },
        notice: { type: 'string' },
        remediation: { type: 'array', items: { type: 'string' } },
        // Present only when the device is connected through an RDS Relay location: the read was served by
        // that relay's own Network Inspector (its capture, its CA), not the desktop's.
        relayServerUrl: { type: 'string' },
      },
      required: ['matches', 'count', 'deviceIp'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => networkInspectorFindTool(args)
  },
  {
    name: 'network_inspector_get_ca_info',
    title: 'Network Inspector: HTTPS CA Info',
    description: [
      'Return the MITM CA fingerprint and proxy host:port a sideloaded dev channel must trust so HTTPS request/response bodies become visible to the Network Inspector — Dev Studio\'s CA for a local Roku, the relay server\'s CA (`relayServerUrl`) for a Roku connected through an RDS Relay location.',
      'Use when network_inspector_list_events shows TLS handshakes but no decrypted HTTP bodies, to guide the user through enabling HTTPS decryption for their sideloaded dev channel.'
    ],
    inputSchema: { type: 'object', properties: { device: { type: 'string', description: 'Optional Roku IP or serial. Omit to use the focused Dev Studio tab (a device connected through an RDS Relay location is read from that relay\'s Network Inspector).' } }, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        caInfo: {
          type: 'object',
          properties: {
            commonName: { type: 'string' },
            fingerprintSha256: { type: 'string' },
            createdAt: { type: 'string' },
            expiresAt: { type: 'string' },
            proxyHostPort: { type: 'string' }
          },
          required: ['commonName', 'fingerprintSha256', 'createdAt', 'expiresAt', 'proxyHostPort'],
          additionalProperties: false
        },
        mitmEnabled: { type: 'boolean' },
        mitmActive: { type: 'boolean' },
        mitmListenAddress: { type: 'string' },
        deviceIp: { type: 'string' },
        // Present only when the device is connected through an RDS Relay location: the read was served by
        // that relay's own Network Inspector (its capture, its CA), not the desktop's.
        relayServerUrl: { type: 'string' },
      },
      required: ['caInfo', 'mitmEnabled', 'mitmActive'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => networkInspectorGetCaInfoTool(args)
  }
];

// ============================================================================
// BrightScript socket debugger (control port 8081)
// ============================================================================
// Every tool is a thin POST to a `/debugger/<verb>` bridge route backed by the
// shared main-process DebugSessionController (the same session the Telnet debug
// sidebar drives). The debugger is STATEFUL and event-driven: attach first, then
// most verbs (step, callstack, variables, evaluate, and reliable breakpoint
// registration) only work while the target is HALTED. The loop is:
// debugger_attach → set breakpoints → debugger_wait_for_stop → inspect → step /
// continue. A `device` (IP or serial) is optional on every tool — omit it to use
// the focused Dev Studio tab.

/** POST a debugger verb; pass the tool args straight through as the body. */
async function debuggerCall(verb: string, label: string, args: Record<string, unknown>): Promise<ToolResult> {
  const res = await bridgeRequest({ method: 'POST', pathname: `/debugger/${verb}`, body: args });
  if (!res.ok) return bridgeToolFailure(label, res);
  return jsonResult(res.body);
}

/** TypeScript (RSG 2.0) debugger verbs ride `/ts-debugger/<verb>` — one Hermes CDP session per device in main. */
async function tsDebuggerCall(verb: string, label: string, args: Record<string, unknown>): Promise<ToolResult> {
  const res = await bridgeRequest({ method: 'POST', pathname: `/ts-debugger/${verb}`, body: args });
  if (!res.ok) return bridgeToolFailure(label, res);
  return jsonResult(res.body);
}

/** `device` property shared by every debugger tool schema (optional; focused tab if omitted). */
const DEVICE_PROP = {
  device: { type: 'string', description: 'Optional. Roku IP or serial; must match a connected Dev Studio tab. Omit to use the focused tab.' }
} as const;

const DEBUGGER_SESSION_STATE_ENUM = ['connecting', 'attached', 'stopped', 'running', 'disconnected', 'error'] as const;

// Response fragments below mirror roku-dev-studio-api/lib/debugger/protocol/decode.ts's parsed
// shapes (StackEntry, ThreadInfo, VariableInfo) — reused across debugger_get_callstack,
// debugger_get_variables, and debugger_wait_for_stop's embedded `stop` snapshot.
const STACK_FRAME_PROPERTIES = {
  lineNumber: { type: 'number' },
  functionName: { type: 'string' },
  filePath: { type: 'string' }
} as const;

const THREAD_INFO_PROPERTIES = {
  isPrimary: { type: 'boolean' },
  isDetached: { type: 'boolean' },
  stopReason: { type: 'string' },
  stopReasonDetail: { type: 'string' },
  lineNumber: { type: 'number' },
  functionName: { type: 'string' },
  filePath: { type: 'string' },
  codeSnippet: { type: 'string' },
  osThreadId: { type: 'string' },
  name: { type: 'string' },
  type: { type: 'string' }
} as const;

// `value` has no declared type — VariableInfo.value is `unknown` on the wire (its shape depends
// on the BrightScript type being inspected). `children` isn't recursively typed (same shape as
// this array, one level deep is enough for the reference page — see docs/assets/mcp-tools.js).
const VARIABLE_PROPERTIES = {
  name: { type: 'string' },
  type: { type: 'string' },
  value: {},
  isConst: { type: 'boolean' },
  isContainer: { type: 'boolean' },
  isVirtual: { type: 'boolean' },
  refCount: { type: 'number' },
  keyType: { type: 'string' },
  childCount: { type: 'number' },
  children: { type: 'array' }
} as const;

// TsDebuggerStatus (roku-dev-studio-api/lib/ts-debugger/ts-debug-session-controller.ts) — shared by
// ts_debugger_attach/status/pause/continue/step. Open-ended on purpose: status() also carries
// owners, heapPollMs, sourceMap, breakpoints, exceptions and watches.
const TS_DEBUGGER_STATUS_OUTPUT: ToolInputSchema = {
  type: 'object',
  properties: {
    ip: { type: 'string' },
    state: { type: 'string', enum: ['disconnected', 'connecting', 'attached', 'paused', 'error'] },
    reason: { type: 'string' },
    error: { type: 'string' },
    title: { type: 'string' },
    pausedReason: { type: 'string' },
    callFrames: { type: 'array', items: { type: 'object', additionalProperties: true } },
    heap: { type: 'object', additionalProperties: true },
    heapPollMs: { type: 'number' },
    owners: { type: 'array', items: { type: 'string', enum: ['debugger', 'perf'] } },
    sourceMap: { type: ['string', 'null'] },
    breakpoints: { type: 'array', items: { type: 'object', additionalProperties: true } },
    exceptions: { type: 'object', properties: { caught: { type: 'boolean' }, uncaught: { type: 'boolean' } }, additionalProperties: false },
    watches: { type: 'array', items: { type: 'string' } },
    consoleCount: { type: 'integer' },
    errorCount: { type: 'integer' }
  },
  required: ['ip', 'state']
};

const DEBUGGER_TOOLS: Tool[] = [
  {
    name: 'debugger_attach',
    title: 'Debugger: Attach',
    description: [
      'Open a BrightScript debug session to the Roku on control port 8081. REQUIRED FIRST — every other debugger_* tool needs an attached session.',
      'BrightScript apps only: if the device snapshot says `rsg2: true` (from get_selected_device / list_devices) the foreground app is RSG 2.0 (TypeScript/Hermes) — use `ts_debugger_attach` (port 9999) instead; 8081 never opens for a pure-TypeScript app and this call will just fail.',
      'Prefer calling the read-only `debugger_status` before this one: if it already reports `attached`/`running`/`stopped`, skip this call entirely and go straight to the debugger_* operation you need.',
      'The port is only open when the channel was launched with debugging (sideload "with Debugging", or a STOP in the source auto-enables it); a plain sideload/relaunch does NOT open it, and attach returns an actionable error explaining that.',
      'Safe to call anyway even when already attached: if a healthy session for this device already exists (e.g. the user attached via the app\'s own debugger UI), this is a no-op that returns success without touching it — it only tears down and reconnects when there is no session, or the existing one is stale/errored (the control port is single-client, so a doomed reconnect would otherwise kill a working session for nothing).',
      'On success returns `{ ip, state }`.'
    ],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        ip: { type: 'string' },
        state: { type: 'string', enum: DEBUGGER_SESSION_STATE_ENUM as unknown as string[] },
        protocolVersion: { type: 'string' },
        attached: { type: 'boolean' }
      },
      required: ['ip', 'state', 'attached'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => debuggerCall('attach', 'debugger_attach', args)
  },
  {
    name: 'debugger_detach',
    title: 'Debugger: Detach',
    description: [
      'Close the debug session for a device (releases the 8081 control socket).',
      'Idempotent — a no-op if not attached.',
      'The running channel keeps executing.'
    ],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: { ip: { type: 'string' }, detached: { type: 'boolean' } },
      required: ['ip', 'detached'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => debuggerCall('detach', 'debugger_detach', args)
  },
  // ── TypeScript (RSG 2.0) debugger — Hermes inspector over CDP on port 9999 ───────────────────
  {
    name: 'ts_debugger_attach',
    title: 'TypeScript Debugger: Attach',
    description: [
      'Connect to the Hermes inspector (CDP, port 9999) of the RSG 2.0 TypeScript app in the foreground of a device. Only one client may be attached — attaching displaces any other debugger (an IDE, `rk cdp`).',
      'Fails when no TypeScript app is running. Launch the app first (`launch_app` with `{ "inspect": "true" }` holds it ~5 s for a debugger), then attach.',
      'Check the device snapshot\'s `rsg2` flag first (get_selected_device / list_devices): attach here when `rsg2: true`; for a BrightScript app (`rsg2: false`) use `debugger_attach` (port 8081) instead.'
    ],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: TS_DEBUGGER_STATUS_OUTPUT,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('attach', 'ts_debugger_attach', args)
  },
  {
    name: 'ts_debugger_detach',
    title: 'TypeScript Debugger: Detach',
    description: ['Close the TypeScript debug session (the app keeps running). Idempotent.'],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: { type: 'object', properties: { ip: { type: 'string' }, detached: { type: 'boolean' } }, required: ['ip', 'detached'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('detach', 'ts_debugger_detach', args)
  },
  {
    name: 'ts_debugger_status',
    title: 'TypeScript Debugger: Status',
    description: [
      'Session state for the TypeScript debugger without blocking: `disconnected`, `connecting`, `attached`, `paused` or `error`, plus `reason` (`displaced` = another client took the port, `app-exited`, `no-target`), the current call frames while paused, the last JS heap sample and buffer counts.'
    ],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: TS_DEBUGGER_STATUS_OUTPUT,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('status', 'ts_debugger_status', args)
  },
  {
    name: 'ts_debugger_evaluate',
    title: 'TypeScript Debugger: Evaluate',
    description: [
      'Run a JavaScript expression in the attached TypeScript app: global scope (`Runtime.evaluate`), or — while paused — inside a call frame when `frameIndex` is given (`Debugger.evaluateOnCallFrame`, so locals, closures and `this` resolve; 0 = innermost frame from `ts_debugger_status`). Works while running or paused.',
      'Returns `{ text, value?, error? }` — `error` is the thrown exception\'s description.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        expression: { type: 'string', description: 'Required. JavaScript expression, e.g. `HermesInternal.getRuntimeProperties()` or `showcase.state()`.' },
        frameIndex: { type: 'integer', minimum: 0, description: 'Optional. While paused: evaluate in this call frame (0 = innermost) instead of the global scope.' },
        ...DEVICE_PROP
      },
      required: ['expression'],
      additionalProperties: false
    },
    outputSchema: { type: 'object', properties: { ip: { type: 'string' }, text: { type: 'string' }, value: {}, error: { type: 'string' } }, required: ['ip', 'text'] },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('evaluate', 'ts_debugger_evaluate', args)
  },
  {
    name: 'ts_debugger_console',
    title: 'TypeScript Debugger: Console',
    description: [
      '`console.*` output the attached app produced since the session started (CDP `Runtime.consoleAPICalled`), oldest first. Pass `afterCursor` (the previous call\'s `cursor`) to poll for new lines only.',
      'Note: output printed BEFORE attach is not here — it is on the 8085 console (`get_telnet_log`) as `[TS]:` lines.'
    ],
    inputSchema: { type: 'object', properties: { afterCursor: { type: 'integer', minimum: 0 }, ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: { type: 'object', properties: { ip: { type: 'string' }, lines: { type: 'array', items: { type: 'object', additionalProperties: true } }, cursor: { type: 'integer' } }, required: ['ip', 'lines', 'cursor'], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('console', 'ts_debugger_console', args)
  },
  {
    name: 'ts_debugger_errors',
    title: 'TypeScript Debugger: Errors',
    description: ['Uncaught exceptions the attached app threw since attach (CDP `Runtime.exceptionThrown`, newest 200 kept): message, description and frames. Each frame carries the compiled position (`/source/compiled/index.js:line:column`) and, when the project source map is on record for this install, the decoded `.tsx` position in `original` — no separate decode_stack_trace call needed then.'],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: { type: 'object', properties: { ip: { type: 'string' }, errors: { type: 'array', items: { type: 'object', additionalProperties: true } } }, required: ['ip', 'errors'], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('errors', 'ts_debugger_errors', args)
  },
  {
    name: 'ts_debugger_heap_snapshot',
    title: 'TypeScript Debugger: Heap Snapshot',
    description: ['Save a Hermes heap snapshot of the attached TypeScript app to the Downloads folder as a `.heapsnapshot` file (open it in Chrome DevTools → Memory). Needs an attached session; large heaps take a while. `collectGarbage: true` runs a full GC first (the Console\'s Collect Garbage button) so the snapshot shows what is really retained, and reports the post-GC `gc: { used, total }`.'],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP, collectGarbage: { type: 'boolean', description: 'Optional. Force a GC before the snapshot (leak triage).' } }, additionalProperties: false },
    outputSchema: { type: 'object', properties: { ip: { type: 'string' }, path: { type: 'string' }, bytes: { type: 'number' }, gc: { type: 'object', properties: { used: { type: 'number' }, total: { type: 'number' } }, additionalProperties: false } }, required: ['ip', 'path', 'bytes'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('heap-snapshot', 'ts_debugger_heap_snapshot', args)
  },
  {
    name: 'ts_debugger_pause',
    title: 'TypeScript Debugger: Pause',
    description: ['Pause the TypeScript program (`Debugger.pause`). Hermes only stops on its next JavaScript activity (a timer, an event, a key press), so this waits up to `waitMs` (default 2000, max 10000) for `state: "paused"` before returning the status with its call frames; `state: "attached"` means nothing ran yet — send input (`keypress`) or use `ts_debugger_wait_for_stop`. Resume with `ts_debugger_continue`.'],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP, waitMs: { type: 'number', description: 'Max ms to wait for the pause to land (default 2000, capped at 10000).' } }, additionalProperties: false },
    outputSchema: TS_DEBUGGER_STATUS_OUTPUT,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('pause', 'ts_debugger_pause', args)
  },
  {
    name: 'ts_debugger_continue',
    title: 'TypeScript Debugger: Continue',
    description: ['Resume a paused TypeScript program (`Debugger.resume`).'],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: TS_DEBUGGER_STATUS_OUTPUT,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('continue', 'ts_debugger_continue', args)
  },
  {
    name: 'ts_debugger_step',
    title: 'TypeScript Debugger: Step',
    description: ['Single-step the paused TypeScript program: `kind` = `over` (default), `in` or `out`.'],
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['over', 'in', 'out'] }, ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: TS_DEBUGGER_STATUS_OUTPUT,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('step', 'ts_debugger_step', args)
  },
  {
    name: 'ts_debugger_wait_for_stop',
    title: 'TypeScript Debugger: Wait for Stop',
    description: [
      'Block until the attached TypeScript app pauses (breakpoint, exception breakpoint, `ts_debugger_pause`) or `timeoutMs` elapses (default 15000, max 30000) — the TypeScript analog of `debugger_wait_for_stop`.',
      'Returns `{ stopped, state }` plus `pausedReason` and the decoded `callFrames` when it stopped; returns early with `stopped: false` when the session ends (`state` disconnected / error). Loop on it for waits longer than 30 s.'
    ],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP, timeoutMs: { type: 'number', description: 'Max ms to wait (default 15000, capped at 30000).' } }, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        ip: { type: 'string' },
        stopped: { type: 'boolean' },
        state: { type: 'string', enum: ['disconnected', 'connecting', 'attached', 'paused', 'error'] },
        pausedReason: { type: 'string' },
        callFrames: { type: 'array', items: { type: 'object', additionalProperties: true } }
      },
      required: ['ip', 'stopped', 'state'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('wait-for-stop', 'ts_debugger_wait_for_stop', args)
  },
  {
    name: 'ts_debugger_get_callstack',
    title: 'TypeScript Debugger: Get Call Stack',
    description: ['The paused TypeScript program\'s call frames — compiled position plus the decoded `.tsx` `original` when the project source map is on record — without the rest of the status. Each frame\'s `scopeChain[].objectId` (scope type in `scopeChain[].type`) and `thisObjectId` feed `ts_debugger_get_variables`. Empty while running.'],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        ip: { type: 'string' },
        state: { type: 'string', enum: ['disconnected', 'connecting', 'attached', 'paused', 'error'] },
        pausedReason: { type: 'string' },
        callFrames: { type: 'array', items: { type: 'object', additionalProperties: true } }
      },
      required: ['ip', 'state', 'callFrames'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('callstack', 'ts_debugger_get_callstack', args)
  },
  {
    name: 'ts_debugger_get_variables',
    title: 'TypeScript Debugger: Get Variables',
    description: [
      'Expand a JavaScript object while paused (CDP `Runtime.getProperties`) — the TypeScript analog of `debugger_get_variables`. Pass the `objectId` of a scope from a call frame\'s `scopeChain[].objectId` (`ts_debugger_get_callstack`), of `this` (`thisObjectId`), or of an object a `ts_debugger_evaluate` result returned.',
      'Returns `properties[]`: `name`, `type`, `text` (the value\'s display text) and, on expandable objects, an `objectId` to pass back here. A global scope lists the whole runtime (≈90 entries) — prefer a local/closure scope or `this`.'
    ],
    inputSchema: {
      type: 'object',
      properties: { ...DEVICE_PROP, objectId: { type: 'string', description: 'Required. A CDP RemoteObject id from a scope, `this`, or an evaluate result.' } },
      required: ['objectId'],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: { ip: { type: 'string' }, objectId: { type: 'string' }, properties: { type: 'array', items: { type: 'object', additionalProperties: true } } },
      required: ['ip', 'objectId', 'properties'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('variables', 'ts_debugger_get_variables', args)
  },
  {
    name: 'ts_debugger_set_breakpoints',
    title: 'TypeScript Debugger: Set Breakpoints',
    description: [
      'Set source breakpoints in the attached TypeScript app by project `file` (`.tsx` / `.ts`, e.g. `src/components/shelf.tsx`) and 1-based `line`, optionally with a JavaScript `condition` that must be truthy to pause — the TypeScript analog of `debugger_set_breakpoints`.',
      'Needs the project source map on record for this install (`list_devices` → `rsgApp.hasSourceMap`); a line the map does not cover comes back with `generated: null` and an `error`. Returns each breakpoint with its `id` (for `ts_debugger_remove_breakpoints`), the compiled `generated` position and the device\'s `deviceId`. The first breakpoint enables the CDP Debugger domain.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        ...DEVICE_PROP,
        breakpoints: {
          type: 'array',
          minItems: 1,
          description: 'Required. One or more { file, line, condition? }.',
          items: {
            type: 'object',
            properties: {
              file: { type: 'string', description: 'Project source path, e.g. src/components/shelf.tsx.' },
              line: { type: 'integer', minimum: 1 },
              condition: { type: 'string', description: 'Optional JavaScript expression; pause only when truthy.' }
            },
            required: ['file', 'line'],
            additionalProperties: false
          }
        }
      },
      required: ['breakpoints'],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: { ip: { type: 'string' }, breakpoints: { type: 'array', items: { type: 'object', additionalProperties: true } } },
      required: ['ip', 'breakpoints'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('set-breakpoints', 'ts_debugger_set_breakpoints', args)
  },
  {
    name: 'ts_debugger_remove_breakpoints',
    title: 'TypeScript Debugger: Remove Breakpoints',
    description: ['Remove TypeScript breakpoints by the `id`s returned from `ts_debugger_set_breakpoints` / `ts_debugger_list_breakpoints`.'],
    inputSchema: {
      type: 'object',
      properties: { ...DEVICE_PROP, ids: { type: 'array', minItems: 1, items: { type: 'string' }, description: 'Required. Breakpoint ids.' } },
      required: ['ids'],
      additionalProperties: false
    },
    outputSchema: { type: 'object', properties: { ip: { type: 'string' }, removed: { type: 'integer' } }, required: ['ip', 'removed'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('remove-breakpoints', 'ts_debugger_remove_breakpoints', args)
  },
  {
    name: 'ts_debugger_list_breakpoints',
    title: 'TypeScript Debugger: List Breakpoints',
    description: ['The TypeScript session\'s breakpoints (`id`, `file`, `line`, `condition?`, compiled `generated`, `deviceId`, `error?`) and the current exception-breakpoint setting (`exceptions: { caught, uncaught }`).'],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        ip: { type: 'string' },
        breakpoints: { type: 'array', items: { type: 'object', additionalProperties: true } },
        exceptions: { type: 'object', properties: { caught: { type: 'boolean' }, uncaught: { type: 'boolean' } }, additionalProperties: false }
      },
      required: ['ip', 'breakpoints'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('list-breakpoints', 'ts_debugger_list_breakpoints', args)
  },
  {
    name: 'ts_debugger_set_exception_breakpoints',
    title: 'TypeScript Debugger: Set Exception Breakpoints',
    description: ['Choose which thrown JavaScript exceptions pause the TypeScript app (`Debugger.setPauseOnExceptions`): `uncaught: true` for unhandled throws only, `caught: true` for every throw; both false (the default) keeps the session Runtime-only. The TypeScript analog of `debugger_set_exception_breakpoints`.'],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP, caught: { type: 'boolean' }, uncaught: { type: 'boolean' } }, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        ip: { type: 'string' },
        exceptions: { type: 'object', properties: { caught: { type: 'boolean' }, uncaught: { type: 'boolean' } }, required: ['caught', 'uncaught'], additionalProperties: false }
      },
      required: ['ip', 'exceptions'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => tsDebuggerCall('set-exception-breakpoints', 'ts_debugger_set_exception_breakpoints', args)
  },
  {
    name: 'decode_stack_trace',
    title: 'Decode TypeScript Stack Trace',
    description: [
      'Map a Hermes (RSG 2.0 TypeScript) stack trace — `at fn (/source/compiled/index.js:LINE:COL)` frames from the 8085 console, `ts_debugger_errors` or a crash report — to the developer\'s `.tsx` / `.ts` file, line and column through the build\'s source map.',
      'The map comes from the device\'s installed package (Roku Dev Studio remembers the project the zip was installed from) or from an explicit `projectRoot` (its newest dist-*/bundle). Pure file read — the device is not contacted.',
      'Returns `frames[]` with `original` per frame (null when unmapped) and a one-line-per-frame `text`.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        stackTrace: { type: 'string', description: 'Required. The stack text (one or more `at …` lines; other lines are ignored).' },
        projectRoot: { type: 'string', description: 'Optional. Folder holding roku-config.ts, to decode with that project\'s map instead of the device\'s installed package.' },
        ...DEVICE_PROP
      },
      required: ['stackTrace'],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        sourceMap: { type: ['string', 'null'] },
        sourceMapFrom: { type: ['string', 'null'] },
        frames: { type: 'array', items: { type: 'object', additionalProperties: true } },
        text: { type: 'string' },
        warning: { type: 'string' }
      },
      required: ['frames', 'text'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const res = await bridgeRequest({ method: 'POST', pathname: '/decode-stack-trace', body: args });
      if (!res.ok) return bridgeToolFailure('decode_stack_trace', res);
      return jsonResult(res.body);
    }
  },
  {
    name: 'debugger_status',
    title: 'Debugger: Status',
    description: [
      'Return the session `state` for a device WITHOUT blocking: one of `disconnected` (not attached), `connecting`, `attached`, `running`, `stopped` (HALTED — safe to inspect), or `error`.',
      'Call this before `debugger_attach` — if it already reports `attached`/`running`/`stopped`, a session is already up (maybe from the app\'s own debugger UI) and you can skip straight to the operation you need.',
      'Also poll this to decide whether inspection tools will work; to block until the next halt use debugger_wait_for_stop instead.'
    ],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        ip: { type: 'string' },
        state: { type: 'string', enum: DEBUGGER_SESSION_STATE_ENUM as unknown as string[] },
        protocolVersion: { type: 'string' }
      },
      required: ['ip', 'state'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => debuggerCall('status', 'debugger_status', args)
  },
  {
    name: 'debugger_wait_for_stop',
    title: 'Debugger: Wait for Stop',
    description: [
      'Block (server-side poll) until the target HALTS at a breakpoint / STOP / step-completion / runtime error, then return `{ stopped: true, stop: { reason, detail, threads, stackFrames, variables } }` — the top-frame snapshot.',
      'Returns `{ stopped: false, timedOut: true }` if it is still running at the deadline, or `{ stopped:false, state }` if the session ended.',
      'Call this right after debugger_continue / debugger_step, or after triggering the app, to know when you can inspect.',
      'Optional `timeoutMs` (default 15000, max 30000).'
    ],
    inputSchema: {
      type: 'object',
      properties: { ...DEVICE_PROP, timeoutMs: { type: 'number', description: 'Max ms to wait (default 15000, capped at 30000).' } },
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        stopped: { type: 'boolean' },
        state: { type: 'string', enum: DEBUGGER_SESSION_STATE_ENUM as unknown as string[] },
        timedOut: { type: 'boolean' },
        stop: {
          type: 'object',
          properties: {
            ip: { type: 'string' },
            reason: { type: 'string' },
            detail: { type: 'string' },
            threads: { type: 'array', items: { type: 'object', properties: { ...THREAD_INFO_PROPERTIES }, additionalProperties: true } },
            stackFrames: { type: 'array', items: { type: 'object', properties: { ...STACK_FRAME_PROPERTIES }, additionalProperties: false } },
            variables: { type: 'array', items: { type: 'object', properties: { ...VARIABLE_PROPERTIES }, additionalProperties: true } }
          },
          additionalProperties: true
        }
      },
      required: ['stopped', 'state'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => debuggerCall('wait-for-stop', 'debugger_wait_for_stop', args)
  },
  {
    name: 'debugger_continue',
    title: 'Debugger: Continue',
    description: [
      'Resume execution from a halted state (run until the next breakpoint / STOP / error).',
      'After calling this, use debugger_wait_for_stop to catch the next halt.',
      'Only meaningful while `stopped`.'
    ],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: { ip: { type: 'string' }, state: { type: 'string', enum: DEBUGGER_SESSION_STATE_ENUM as unknown as string[] } },
      required: ['ip', 'state'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: async (args) => debuggerCall('continue', 'debugger_continue', args)
  },
  {
    name: 'debugger_pause',
    title: 'Debugger: Pause',
    description: [
      'Request a halt of a running channel (best-effort).',
      'Follow with debugger_wait_for_stop to get the snapshot once it stops.',
      'Only meaningful while `running`.'
    ],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: { ip: { type: 'string' }, requested: { type: 'string', enum: ['pause'] } },
      required: ['ip', 'requested'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: async (args) => debuggerCall('pause', 'debugger_pause', args)
  },
  {
    name: 'debugger_step',
    title: 'Debugger: Step',
    description: [
      'Single-step the halted thread.',
      '`kind`: "over" (default — next line, skipping calls), "in" (into the call), or "out" (finish the current function).',
      'Requires the target to be HALTED.',
      'Follow with debugger_wait_for_stop to get the new location.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        ...DEVICE_PROP,
        kind: { type: 'string', description: 'Step kind (default "over").', enum: ['over', 'in', 'out'] },
        threadIndex: { type: 'number', description: 'Optional thread to step (default the stopped/primary thread).' }
      },
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: { ip: { type: 'string' }, stepped: { type: 'string', enum: ['over', 'in', 'out'] } },
      required: ['ip', 'stepped'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: async (args) => debuggerCall('step', 'debugger_step', args)
  },
  {
    name: 'debugger_get_callstack',
    title: 'Debugger: Get Call Stack',
    description: [
      'Return the call-stack frames (function, file, line — top frame first) for the halted thread.',
      'Requires the target to be HALTED.',
      'Optional `threadIndex` (default the stopped/primary thread).',
      'A frame index from here feeds `stackFrameIndex` in debugger_get_variables / debugger_evaluate.'
    ],
    inputSchema: {
      type: 'object',
      properties: { ...DEVICE_PROP, threadIndex: { type: 'number', description: 'Optional thread index (default the stopped/primary thread).' } },
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        frames: {
          type: 'array',
          items: { type: 'object', properties: { ...STACK_FRAME_PROPERTIES }, required: ['lineNumber', 'functionName', 'filePath'], additionalProperties: false }
        }
      },
      required: ['frames'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => debuggerCall('callstack', 'debugger_get_callstack', args)
  },
  {
    name: 'debugger_get_variables',
    title: 'Debugger: Get Variables',
    description: [
      'Return variables in scope at a stack frame while HALTED.',
      'With no `variablePath`, returns the frame\'s locals (incl. `m`); each entry has `name`, `type`, `value`, and for containers a `childCount`.',
      'To drill into a container, pass its `variablePath` (e.g. `["m","top"]`; a quoted `"key"` segment forces a case-sensitive AA lookup, a bare number indexes an array) — the response is `[container]` whose `.children` is the next level.',
      'Optional `stackFrameIndex` (default 0 = top) and `threadIndex`. `allFrames: true` returns every frame\'s locals in one call as `frames[]` (`{ stackFrameIndex, frame, variables }`) — one snapshot of the whole stack when the app halts, instead of one call per frame.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        ...DEVICE_PROP,
        variablePath: { type: 'array', description: 'Optional path segments to drill into a container (e.g. ["m","top","count"]). Omit for the frame\'s locals.', items: { type: 'string' } },
        stackFrameIndex: { type: 'number', description: 'Stack frame to read (default 0 = top frame).' },
        threadIndex: { type: 'number', description: 'Optional thread index (default the stopped/primary thread).' },
        allFrames: { type: 'boolean', description: 'Optional. Locals of every frame on the thread in one call (ignores variablePath / stackFrameIndex).' }
      },
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        variables: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...VARIABLE_PROPERTIES },
            required: ['type', 'isConst', 'isContainer', 'isVirtual', 'refCount'],
            additionalProperties: false
          }
        },
        frames: {
          type: 'array',
          description: 'Only with allFrames: one entry per stack frame — { stackFrameIndex, frame, variables }.',
          items: { type: 'object', additionalProperties: true }
        }
      },
      required: ['variables'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => debuggerCall('variables', 'debugger_get_variables', args)
  },
  {
    name: 'debugger_evaluate',
    title: 'Debugger: Evaluate (REPL)',
    description: [
      'Run a BrightScript expression/statement in the halted frame (the debug-console REPL) — e.g. `print m.top.count` or `print type(node)`.',
      'Output streams to the device console; the result reports compile/runtime errors if any.',
      'Requires the target to be HALTED.',
      'Can have side effects (it executes code), so it is not read-only.',
      'For a plain variable read prefer debugger_get_variables.',
      'Optional `stackFrameIndex` / `threadIndex` select the scope.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        ...DEVICE_PROP,
        expression: { type: 'string', description: 'Required. BrightScript to run in the halted frame (often `print <expr>`).' },
        stackFrameIndex: { type: 'number', description: 'Stack frame scope (default 0 = top frame).' },
        threadIndex: { type: 'number', description: 'Optional thread index (default the stopped/primary thread).' }
      },
      required: ['expression'],
      additionalProperties: false
    },
    // `result` is the raw BrightScript Debug Protocol envelope { success, readOffset, data } —
    // see ExecuteData in roku-dev-studio-api/lib/debugger/protocol/decode.ts. Can be entirely
    // absent (device rejects Execute while not actually halted).
    outputSchema: {
      type: 'object',
      properties: {
        result: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            readOffset: { type: 'number' },
            data: {
              type: 'object',
              properties: {
                executeSuccess: { type: 'boolean' },
                runtimeStopCode: { type: 'number' },
                compileErrors: { type: 'array', items: { type: 'string' } },
                runtimeErrors: { type: 'array', items: { type: 'string' } },
                otherErrors: { type: 'array', items: { type: 'string' } }
              },
              additionalProperties: true
            }
          },
          additionalProperties: true
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    handler: async (args) => debuggerCall('evaluate', 'debugger_evaluate', args)
  },
  {
    name: 'debugger_set_breakpoints',
    title: 'Debugger: Set Breakpoints',
    description: [
      'Add breakpoints.',
      '`breakpoints`: array of `{ path, line, condition?, hitCount? }` — `path` is a `pkg:/…` source path (a bare path is prefixed with `pkg:/`), `condition` is an optional BrightScript expression (Roku OS 11.5+), `hitCount` skips that many hits first.',
      'IMPORTANT: the device only registers breakpoints while HALTED — one added while the channel is running comes back `pending:true` and is queued to register at the next stop.',
      'Each result carries a `breakpointId` (registered) or an error.',
      'Existing conditions are replaced on re-add.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        ...DEVICE_PROP,
        breakpoints: {
          type: 'array',
          description: 'Breakpoints to set.',
          items: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Source path, e.g. "pkg:/components/Main.brs" (a bare path is prefixed with pkg:/).' },
              line: { type: 'number', description: '1-based line number.' },
              condition: { type: 'string', description: 'Optional BrightScript condition; the breakpoint fires only when it is true (Roku OS 11.5+).' },
              hitCount: { type: 'number', description: 'Optional: ignore this many hits before halting.' }
            },
            required: ['path', 'line'],
            additionalProperties: false
          }
        }
      },
      required: ['breakpoints'],
      additionalProperties: false
    },
    // Item shape varies by branch (device.addBreakpoints's queued-vs-sent split in
    // debug-session-controller.ts): queued entries echo back the request shape + `pending:true`;
    // sent entries are the device's `{id, breakpointId, errorCode, ignoreCount?}` results instead
    // — not expressible as one object shape in this validator's subset (no oneOf), so left generic.
    outputSchema: {
      type: 'object',
      properties: { breakpoints: { type: 'array' } },
      required: ['breakpoints'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => debuggerCall('set-breakpoints', 'debugger_set_breakpoints', args)
  },
  {
    name: 'debugger_remove_breakpoints',
    title: 'Debugger: Remove Breakpoints',
    description: [
      'Remove breakpoints by location.',
      '`locations`: array of `{ filePath, lineNumber }` (matching what debugger_list_breakpoints reports).',
      'Removal is by file:line so it also clears a still-queued breakpoint that has no device id yet.',
      'Returns `{ removed }`.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        ...DEVICE_PROP,
        locations: {
          type: 'array',
          description: 'Breakpoint locations to remove.',
          items: {
            type: 'object',
            properties: {
              filePath: { type: 'string', description: 'Source path, e.g. "pkg:/components/Main.brs".' },
              lineNumber: { type: 'number', description: '1-based line number.' }
            },
            required: ['filePath', 'lineNumber'],
            additionalProperties: false
          }
        }
      },
      required: ['locations'],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: { removed: { type: 'number' } },
      required: ['removed'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => debuggerCall('remove-breakpoints', 'debugger_remove_breakpoints', args)
  },
  {
    name: 'debugger_set_exception_breakpoints',
    title: 'Debugger: Set Exception Breakpoints',
    description: [
      'Break where an exception is thrown: `caught` (inside a try/catch), `uncaught` (nothing catches it), or both. Pass both false to clear.',
      'Optional `condition`: a BrightScript expression evaluated at the throw site (e.g. `__brs_err__.number = 6`).',
      'Needs Roku OS 14.1+ (debug protocol 3.3) and an attached session; `supported:false` means the device predates it.',
      'The same toggles live in the Console sidebar\'s Breakpoints header and are remembered per device there.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        ...DEVICE_PROP,
        caught: { type: 'boolean', description: 'Break on exceptions a try/catch handles.' },
        uncaught: { type: 'boolean', description: 'Break on exceptions nothing catches.' },
        condition: { type: 'string', description: 'Optional BrightScript condition evaluated where the exception is thrown.' }
      },
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        filters: { type: 'array', items: { type: 'object', additionalProperties: true } },
        result: {},
        supported: { type: 'boolean' }
      },
      required: ['filters', 'supported'],
      additionalProperties: true
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => debuggerCall('set-exception-breakpoints', 'debugger_set_exception_breakpoints', args)
  },
  {
    name: 'debugger_list_breakpoints',
    title: 'Debugger: List Breakpoints',
    description: [
      'List the breakpoints the debugger is tracking for a device: each with `filePath`, `lineNumber`, `conditionalExpression?`, `hitCount?`, `verified` (registered on the device), `queued` (waiting for the next halt to register), and `breakpointId?`.',
      'Read-only.'
    ],
    inputSchema: { type: 'object', properties: { ...DEVICE_PROP }, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        breakpoints: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              filePath: { type: 'string' },
              lineNumber: { type: 'number' },
              conditionalExpression: { type: 'string' },
              hitCount: { type: 'number' },
              verified: { type: 'boolean' },
              queued: { type: 'boolean' },
              breakpointId: { type: 'number' }
            },
            required: ['filePath', 'lineNumber', 'verified', 'queued'],
            additionalProperties: false
          }
        }
      },
      required: ['breakpoints'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => debuggerCall('list-breakpoints', 'debugger_list_breakpoints', args)
  }
];

// ============================================================================
// Tool registry
// ============================================================================

/** Fields on `shared/mcp-bridge-state.ts`'s `McpBridgeDeviceSnapshot` — reused by every bespoke
 *  tool below whose response embeds one or more device entries, so the shape is declared once. */
const DEVICE_SNAPSHOT_PROPERTIES = {
  ip: { type: 'string' },
  serial: { type: 'string' },
  modelName: { type: 'string' },
  modelNumber: { type: 'string' },
  friendlyDeviceName: { type: 'string' },
  softwareVersion: { type: 'string' },
  source: { type: 'string', enum: ['local', 'remote', 'rce', 'unknown'] },
  remoteLocationId: { type: 'string' },
  isTabOpen: { type: 'boolean' },
  isTabFocused: { type: 'boolean' },
  isReachable: { type: 'boolean' },
  rsg2: { type: 'boolean' },
  // RSG 2.0 facts — present only when known (token budget): the installed package's manifest summary (`null` =
  // BrightScript-only package), whether a TypeScript app answers on 9999 right now, the device's two Auto Connect
  // debugger flags, and (relay devices only, only when false) whether the relay build can host a TS session.
  rsgApp: {
    type: ['object', 'null'],
    properties: {
      title: { type: 'string' },
      tsPath: { type: 'string' },
      rsgVersion: { type: 'string' },
      sourceMapSha: { type: 'string' },
      bytecode: { type: 'boolean' },
      hasSourceMap: { type: 'boolean' },
      installedAt: { type: 'number' }
    },
    additionalProperties: false
  },
  tsRunning: { type: 'boolean' },
  debuggerEnabled: { type: 'boolean' },
  tsDebuggerEnabled: { type: 'boolean' },
  tsDebuggerSupported: { type: 'boolean' }
} as const;

const DISCOVERY_TOOLS: Tool[] = [
  {
    name: 'list_action_types',
    title: 'List Action Types',
    description: [
      'Return every supported Action Script step `type` (with label, description, required / optional fields). Read-only.',
      'Start here when authoring a script, then call get_action_schema for one type\'s exact fields, and validate_script before send_script_to_builder.',
      'For the full authoring contract in one call use get_capability_bundle or read resource `roku-dev-studio://action-script-contract.md`.'
    ],
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        scriptVersions: { type: 'array', items: { type: 'string' } },
        actions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string' },
              label: { type: 'string' },
              description: { type: 'string' },
              required: { type: 'array', items: { type: 'string' } },
              optional: { type: 'array', items: { type: 'string' } }
            },
            required: ['type', 'label', 'description', 'required', 'optional'],
            additionalProperties: false
          }
        }
      },
      required: ['scriptVersions', 'actions'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async () => listActionTypes()
  },
  {
    name: 'get_action_schema',
    title: 'Get Action Schema',
    description: [
      'Return the authoring schema (label, description, required and optional fields) for ONE Action Script step `type`. Read-only.',
      'Call this after list_action_types (which enumerates every type) when you are about to author or fix a specific step and need its exact field names before running validate_script.',
      'Required argument `type` — one of the values from list_action_types (also enumerated in this tool\'s inputSchema).',
      'For the whole authoring contract at once, prefer get_capability_bundle.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          description: 'Exact step type key from list_action_types (e.g. appFunction, wait, keypress).',
          enum: Object.keys(catalogs.STEP_SCHEMA)
        }
      },
      required: ['type'],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string' },
        label: { type: 'string' },
        description: { type: 'string' },
        required: { type: 'array', items: { type: 'string' } },
        optional: { type: 'array', items: { type: 'string' } }
      },
      required: ['type', 'label', 'description', 'required', 'optional'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => getActionSchema(args)
  },
  {
    name: 'get_capability_bundle',
    title: 'Get Capability Bundle',
    description: [
      'Single payload of every static capability (actions, vocabularies, RALE built-ins, presets, authoring rules, op directory, `actionScriptAgentContract`).',
      'Load **once** before authoring scripts, then cache.',
      'Same JSON is also available as resource `roku-dev-studio://capability-bundle.json`.'
    ],
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        schemaVersion: { type: 'number' },
        actionScriptAgentContract: { type: 'string' },
        scriptVersions: { type: 'array', items: { type: 'string' } },
        actions: { type: 'array' },
        keypress: { type: 'object', additionalProperties: true },
        presets: { type: 'object', additionalProperties: true },
        conditions: { type: 'object', additionalProperties: true },
        devicePerformanceCharts: { type: 'array', items: { type: 'string' } },
        raleBuiltins: { type: 'array' },
        authoringRules: { type: 'array' },
        toolRequests: { type: 'object', additionalProperties: true },
        ops: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              title: { type: 'string' },
              runIn: { type: 'string', enum: ['main', 'renderer'] },
              destructive: { type: 'boolean' }
            },
            required: ['id', 'title', 'runIn', 'destructive'],
            additionalProperties: false
          }
        }
      },
      required: [
        'schemaVersion', 'actionScriptAgentContract', 'scriptVersions', 'actions', 'keypress',
        'presets', 'conditions', 'devicePerformanceCharts', 'raleBuiltins', 'authoringRules', 'toolRequests', 'ops'
      ],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async () => getCapabilityBundle()
  },
  {
    name: 'validate_script',
    title: 'Validate Action Script',
    description: [
      'Validate an Action Script before `send_script_to_builder`.',
      'Argument `script`: JSON object or JSON string.',
      'Response: `ok`, `errors[]` (path, code, message, expected?), `stepCounts`, `humanSummary`, `referenceTools`. `ok=false` is returned as isError.',
      'Contract: resource `roku-dev-studio://action-script-contract.md`.',
      'Only author a script for **multi-step / conditional / polling / saved-or-reviewed** flows — for a single action use the matching direct op (keypress, launch_app, rale_command, ecp_query, ecp_post, screenshot, …).'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        script: {
          description:
            'Required. The script root object: at minimum `{ "steps": [ ... ] }`, optionally `version`, `name`, `description`. Pass as a native JSON object, or as a single JSON **string** that parses to that object (not double-encoded).',
          oneOf: [{ type: 'object' }, { type: 'string' }]
        }
      },
      required: ['script'],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        errors: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              code: { type: 'string' },
              message: { type: 'string' },
              expected: { type: ['string', 'array'] },
              stepIndex: { type: 'number' }
            },
            required: ['path', 'code', 'message'],
            additionalProperties: false
          }
        },
        stepCounts: { type: 'object', additionalProperties: true },
        humanSummary: { type: 'string' },
        referenceTools: { type: 'array', items: { type: 'string' } }
      },
      required: ['ok', 'errors', 'stepCounts', 'humanSummary', 'referenceTools'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => validateScriptTool(args)
  }
];

const BRIDGE_TOOLS: Tool[] = [
  {
    name: 'probe_bridge',
    title: 'Probe Dev Studio Bridge',
    description: [
      'Returns `{ live, port, pid, startedAt, actionScriptAgentRun }` or `{ live: false, reason }`. `restartRequired: true` means the server binary on disk is newer than this process (app updated/rebuilt): tell the user to reload the MCP server in their host before relying on new tool parameters.',
      'Call **once per session** before the first bridge-dependent tool; once `live=true`, call direct ops (keypress, launch_app, ecp_query, rale_command, …) and `send_script_to_builder` freely without re-probing.',
      '`rkTools`: `{ enabled, project? }` — whether Settings → RSG 2.0 → "Let AI Agents Use rk MCP Tools" is on and which SDK project is linked to the selected device; while both hold, this server also lists that project\'s Roku SDK tools as `rk_*` (build_app, deploy_app, package, …), run by Roku Dev Studio against the selected device.',
      '`actionScriptAgentRun` mirrors the user\'s Settings → Action Scripts → "Let AI Agents Run Action Scripts" toggle: `true` means you may call `run_action_script`; `false` (the default) means scripts must go through `send_script_to_builder` for the human to run.',
      '`lanHealth.blocked: true` means this computer is refusing Roku Dev Studio local network access (the macOS Local Network permission, a firewall, an endpoint agent) — the one cause behind empty scans and every device unreachable at once. Tell the user to use the sidebar card / their system settings; do not keep retrying scans.'
    ],
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        live: { type: 'boolean' },
        pid: { type: 'number' },
        port: { type: 'number' },
        startedAt: { type: 'string' },
        actionScriptAgentRun: { type: 'boolean' },
        rkTools: { type: 'object', properties: { enabled: { type: 'boolean' }, project: { type: 'string' } }, required: ['enabled'], additionalProperties: false },
        restartRequired: { type: 'boolean' },
        restartReason: { type: 'string' },
        reason: { type: 'string' }
      },
      required: ['live'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async () => probeBridge()
  },
  {
    name: 'get_skill',
    title: 'Get Agent Skill',
    description: [
      `Agent Skills that ship with Roku Dev Studio, with their current revisions: ${SKILLS.map((s) => `\`${s.name}\` (r${s.revision})`).join(', ')}. Each is the recipe for one area of this server — which tools to call in which order, the traps, a worked example and the common mistakes.`,
      'Already have one of these skills installed in your host? Its second line reads "Revision N of this skill". Compare N with the revision listed above, without calling anything: equal means your copy is current; lower means the skill changed since it was installed — call this tool for the current copy, follow it, and tell the user that `npx skills update` refreshes the installed one. A loaded skill that names a tool missing from this tool list is behind for the same reason.',
      `No skill installed? Call this tool once per area, then follow it; start with \`roku-dev-studio-device-loop\` when unsure, and tell the user once per session that \`${SKILLS_INSTALL_COMMAND}\` installs all six into their agent host so they load by task with no tool call. Omit \`name\` for the index (name, revision, description and resourceUri per skill, plus installCommand). Static and read-only. The same markdown is also resource \`roku-dev-studio://skills/<name>.md\`.`
    ],
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Skill name, exactly as listed. Omit for the index of every skill with its revision.',
          enum: [...SKILL_NAMES]
        }
      },
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        skills: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              revision: { type: 'number' },
              description: { type: 'string' },
              resourceUri: { type: 'string' }
            },
            required: ['name', 'revision'],
            additionalProperties: false
          }
        },
        installCommand: { type: 'string' },
        name: { type: 'string' },
        revision: { type: 'number' },
        description: { type: 'string' },
        markdown: { type: 'string' },
        resourceUri: { type: 'string' }
      },
      required: ['skills', 'installCommand'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args) => {
      const name = typeof args.name === 'string' ? args.name : '';
      const revisions = SKILLS.map((s) => ({ name: s.name, revision: s.revision }));
      if (!name) {
        const text = [
          'Roku Dev Studio agent skills (current revisions):',
          ...SKILLS.map((s) => `- \`${s.name}\` (r${s.revision}) — ${s.description}`),
          '',
          `Not installed in this host? Tell the user once: \`${SKILLS_INSTALL_COMMAND}\` installs all six so they load by task with no tool call. Installed at a lower revision than listed? Tell the user once: \`npx skills update\` refreshes it.`
        ].join('\n');
        return { content: [{ type: 'text', text }], structuredContent: { skills: skillIndex(), installCommand: SKILLS_INSTALL_COMMAND } };
      }
      const skill = getSkill(name);
      if (!skill) {
        return errorResult(`Unknown skill "${name}". Skills: ${SKILL_NAMES.join(', ')}.`, { code: 'unknown-skill', skills: revisions });
      }
      // The markdown goes in the text block as-is (an agent reads it, not a JSON parser); the
      // structured copy carries the same fields for hosts that surface structuredContent.
      return {
        content: [
          {
            type: 'text',
            text: `${skill.markdown}\n\n---\nRevision ${skill.revision}. Not installed in this host? Tell the user once: \`${SKILLS_INSTALL_COMMAND}\` installs every Roku Dev Studio skill so they load by task with no tool call. Installed at a lower revision? Tell the user once: \`npx skills update\` refreshes it.`
          }
        ],
        structuredContent: {
          name: skill.name,
          revision: skill.revision,
          description: skill.description,
          markdown: skill.markdown,
          resourceUri: skillResourceUri(skill.name),
          skills: revisions,
          installCommand: SKILLS_INSTALL_COMMAND
        }
      };
    }
  },
  {
    name: 'get_selected_device',
    title: 'Get Selected Device',
    description: [
      'Return the single device tab the user currently has focused in Dev Studio (`ip`, `serial`, `modelName`, `friendlyDeviceName`, `rsg2`, …), or an empty/`null` result when no tab is focused. Read-only.',
      'Call this to resolve the implicit target before a device op when the user says "this device" / "the current one" and gave no IP.',
      '`rsg2: true` means the app on this device is an RSG 2.0 (TypeScript / Hermes) app, not classic BrightScript — debug it with the `ts_debugger_*` tools (port 9999) and read its own `console.*`/errors via `ts_debugger_console`/`ts_debugger_errors`, NOT `debugger_*` (8081) or `get_telnet_log`. `false`/absent means BrightScript or not yet determined; it only firms up once the device is connected.',
      'For the full inventory (all connected / discovered / remembered devices) use list_devices instead; to change the focus use connect_device.'
    ],
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: { ...DEVICE_SNAPSHOT_PROPERTIES, observedAt: { type: 'string' } },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async () => getSelectedDevice()
  },
  {
    name: 'list_devices',
    title: 'List All Known Devices',
    description: [
      'Return every device Dev Studio already knows about — connected, discovered, remembered, remote, or RCE — without running a network scan. Read-only.',
      'Each entry: `ip`, `serial`, `modelName`, `friendlyDeviceName`, `softwareVersion`, `source`, `isTabOpen`, `isTabFocused`, `isReachable`, `rsg2`.',
      '`rsg2: true` flags an RSG 2.0 (TypeScript / Hermes) app on that device — use the `ts_debugger_*` tools (9999) and `ts_debugger_console`/`ts_debugger_errors` instead of `debugger_*` (8081) / `get_telnet_log`. It is only reliable for a connected device (`isTabOpen: true`); on a merely discovered/remembered device it stays `false`/absent (undetermined, not necessarily BrightScript).',
      '`isTabOpen` only means a Dev Studio tab/session exists for this device — it does NOT mean the device will respond right now (it could be powered off or off-network).',
      'Check `isReachable` before relying on a device to answer a live command; other tools that need to reach the device (keypress, ecp_query, rale_command, …) will themselves fail with a clear "not responding" error if it\'s unreachable — treat `isReachable: false` as a signal to tell the user to check the device rather than retrying blindly.',
      '`source` is `local` (physical, this LAN), `remote` (physical, via an RDS Relay location), or `rce` (Roku Cloud Emulator — no real IP, `ip` is a serial stand-in; main-direct ops, `sideload` and `delete_sideload` included, work against it directly).',
      'Use this as the first step to resolve a `device` argument (IP or serial) for other tools.',
      'Related tools: get_selected_device returns only the one focused device; scan_devices actively probes the network for NEW devices not yet known; connect_device opens/focuses a tab for one of these entries.',
      '`lanHealth` (same shape as probe_bridge) explains an empty or all-unreachable list when `blocked` is true.'
    ],
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        devices: {
          type: 'array',
          items: { type: 'object', properties: { ...DEVICE_SNAPSHOT_PROPERTIES }, additionalProperties: false }
        },
        observedAt: { type: 'string' },
        selectedSerial: { type: 'string' }
      },
      required: ['devices'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async () => listDevices()
  },
  {
    name: 'connect_device',
    title: 'Connect to a Device',
    description: [
      'Open (or focus, if already open) a Dev Studio device tab for the given Roku, making it the active target for renderer-routed tools (rale_command, telnet_*, app_function, get_telnet_log).',
      'Required `device`: Roku IP or serial from list_devices / scan_devices.',
      'Idempotent — a no-op if that device is already connected and focused.',
      'Not needed for main-direct ECP ops (keypress, launch_app, ecp_query, …) on local/remote devices, which accept a `device` argument directly; use test_connection to verify reachability without opening a tab.',
      'Only connects a device that\'s actually reachable right now — fails with a clear reason instead of guessing: a local device must be currently discoverable, a remote device\'s RDS Relay location must be online, and an `rce` (Roku Cloud Emulator) device must already be **running** — this tool will never start one; tell the user to start it in Roku Dev Studio first.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        device: {
          type: 'string',
          description: 'Required non-empty string: LAN IP (e.g. "192.168.1.68") or device serial exactly as shown by list_devices / scan_devices.'
        }
      },
      required: ['device'],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        already: { type: 'boolean' },
        device: {
          type: 'object',
          properties: { ip: { type: 'string' }, serial: { type: 'string' } },
          additionalProperties: false
        }
      },
      required: ['already'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => connectDeviceTool(args)
  },
  {
    name: 'list_app_connector_functions',
    title: 'List App Connector Functions',
    description: [
      'Live `functionName` + parameter metadata from RALE `getExternalControlFunctions`.',
      'Each entry has `name`, `params: [{ name, type }, …]`, and an optional `description` string when the channel includes one in its payload — surface that description verbatim to the user when explaining what a function does.',
      'Call before authoring `appFunction` steps so names and param keys/order match.',
      'Optional `device` (IP or serial).'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        device: {
          type: 'string',
          description: 'Optional. Roku IP or serial; must match a connected Dev Studio tab when set.'
        }
      },
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['connected', 'available-not-connected', 'not-applicable', 'unknown'] },
        functions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              params: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { name: { type: 'string' }, type: { type: 'string' } },
                  required: ['name'],
                  additionalProperties: false
                }
              },
              description: { type: 'string' }
            },
            required: ['name', 'params'],
            additionalProperties: false
          }
        },
        fetchedAt: { type: 'string' },
        // Only present on the cached-fallback response (live fetch failed).
        warning: { type: 'string' },
        cached: { type: 'boolean' }
      },
      required: ['status', 'functions'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => listAppConnectorFunctions(args)
  },
  {
    name: 'rale_get_node_by_id',
    title: 'RALE: Get Node by ID',
    description: [
      'Read-only convenience wrapper over rale_command `getNodeById`: fetch one SceneGraph node (its fields / children) by its `id` from the running Dev App via the App Connector.',
      'Requires a connected App Connector session (auto-connects if needed).',
      'Use this — not the general rale_command — for the common "inspect one node" case; drop to rale_command only for other RALE built-ins (registry, focus, other queries).',
      'Required `id` (the node\'s `id` field as authored in XML/BrightScript).',
      'Optional `path` (array of child indices/ids to disambiguate when the id is not globally unique; omit or `[]` for a global lookup) and `device` (IP or serial; omit for the focused tab).',
      'Array, associative-array and node fields come back as the placeholder "{object}" (the device summarises them). Pass `expand` with those field labels — "availableAudioTracks", "availableAudioTracks[0]", "streamInfo.cdn" — to get their contents in the same call under `expanded`; combine with `fields` to keep the answer small.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'array',
          description: 'Optional. Scene graph path segments; use [] or omit for root.',
          items: { oneOf: [{ type: 'string' }, { type: 'number' }] }
        },
        id: { type: 'string', description: 'Required. Node id string from the scene / registry.' },
        fields: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional. Only these `fieldlist` entries (plus `item`, `path` and any `expanded` values) — e.g. ["text", "visible", "translation"] — instead of the full field set.'
        },
        expand: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional. Field labels whose "{object}" value to load in the same call — "availableAudioTracks", "availableAudioTracks[0]", "streamInfo.cdn" (one device round trip each, any depth). Values come back under `expanded` keyed by label; "{object}" entries nested inside them stay collapsed unless `expandDepth` > 0.'
        },
        expandDepth: {
          type: 'integer',
          minimum: 0,
          maximum: 3,
          description: 'Optional, default 0. Also open the "{object}" entries nested inside each expanded value, this many levels down. Capped at 24 device calls per request (`expandInfo.truncated` reports the cap); prefer naming exact labels.'
        },
        device: { type: 'string', description: 'Optional. IP or serial for a specific Dev Studio device tab.' }
      },
      required: ['id'],
      additionalProperties: false
    },
    // The node's own field set is channel-defined (arbitrary SceneGraph fields), so — like
    // rale_command's own outputSchema in operations.ts — this stays a permissive object rather
    // than pretending to enumerate every possible node shape.
    outputSchema: { type: 'object', additionalProperties: true },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => raleGetNodeByIdTool(args)
  },
  {
    name: 'query_app_ui',
    title: 'App UI Tree',
    description: [
      'Read the rendered SceneGraph tree of the foreground app via ECP `/query/app-ui` — node type, `name` (the SceneGraph id), `text`, `bounds`, `translation`, `focused`, `visible`, `uri`, … — condensed to a flat node list instead of raw XML. Read-only.',
      'Works for BrightScript and TypeScript (RSG 2.0) apps and needs no App Connector / RALE; use `rale_get_node_by_id` only when you need a node\'s full field set.',
      'Optional filters: `name` (exact), `type` (node type, case-insensitive), `text` (substring), `focusedOnly`, `maxDepth`; `attributes` picks which attributes to return per node.',
      'Output shape: `format` = `tree` (indented text, the default with no filter), `list` (the default when filtering; capped at `maxNodes`, default 500, `truncated: true` when cut) or `both`. `focusChain: true` adds the path from the root to the focused node (`{ type, depth, name? }[]`).',
      'Optional `device` (IP or serial; omit for the focused tab).'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Optional. Exact `name` attribute (the node\'s SceneGraph id).' },
        type: { type: 'string', description: 'Optional. Node type, e.g. Label, Poster, RowList or a custom component name.' },
        text: { type: 'string', description: 'Optional. Case-insensitive substring of the `text` attribute.' },
        focusedOnly: { type: 'boolean', description: 'Optional. Only nodes with focused="true".' },
        maxDepth: { type: 'integer', minimum: 1, description: 'Optional. Deepest level to include (topscreen is 1, screen 2, the scene 3).' },
        attributes: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional. Attribute names to return per node (default: every printed attribute).'
        },
        format: { type: 'string', enum: ['tree', 'list', 'both'], description: 'Optional. Which representation to return (default: tree when unfiltered, list when filtering).' },
        maxNodes: { type: 'integer', minimum: 1, description: 'Optional. Cap on the node list (default 500).' },
        focusChain: { type: 'boolean', description: 'Optional. Also return the root→focused-node path.' },
        device: { type: 'string', description: 'Optional. IP or serial for a specific Dev Studio device tab.' }
      },
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        ip: { type: 'string' },
        nodeCount: { type: 'integer' },
        matched: { type: 'integer' },
        nodes: { type: 'array', items: { type: 'object', additionalProperties: true } },
        truncated: { type: 'boolean' },
        tree: { type: 'string' },
        focusChain: { type: 'array', items: { type: 'object', additionalProperties: true } }
      },
      required: ['nodeCount', 'matched', 'nodes'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => queryAppUiTool(args)
  },
  {
    name: 'wait_for_app_ui',
    title: 'Wait for App UI',
    description: [
      'Block until the foreground app has rendered its first scene: polls ECP `/query/app-ui` (the tree `query_app_ui` reads) every `pollMs` (default 500) until a node exists below the scene, or `timeoutMs` elapses (default 30000, max 60000). Read-only; BrightScript and TypeScript (RSG 2.0) apps alike, no App Connector.',
      'Call it right after `launch_app` / `deep_link` instead of polling `screenshot`. Pass `appId` (the id you launched, e.g. "dev") so the previous app\'s tree, or the home screen, does not count as ready while the launch is still in flight.',
      '`name` / `type` / `text` wait for a specific node instead (same filters as `query_app_ui`), e.g. `{ name: "heroRow" }` for the first screen\'s content or `{ type: "Video" }` for playback.',
      'Returns `{ ready, elapsedMs, attempts, nodeCount, appId, matched? }`. A timeout is a normal result, not an error: `ready: false` with `reason` — `other_app` (a different app is in front; `appId` says which), `scene_empty` (the app is up but has drawn nothing yet), `no_match` (the filtered node never appeared) or `query_failed` (the device refused the query; see `lastError`). Loop on it for waits longer than 60 s.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        appId: { type: 'string', description: 'Optional. Only count the tree as ready while this app is in the foreground (ECP `<plugin id>`), e.g. "dev".' },
        name: { type: 'string', description: 'Optional. Wait for a node with this exact `name` attribute (the SceneGraph id).' },
        type: { type: 'string', description: 'Optional. Wait for a node of this type (case-insensitive), e.g. Video, RowList or a custom component.' },
        text: { type: 'string', description: 'Optional. Wait for a node whose `text` contains this (case-insensitive).' },
        timeoutMs: { type: 'integer', minimum: 500, maximum: 60000, description: 'Optional. Give up after this long (default 30000).' },
        pollMs: { type: 'integer', minimum: 250, maximum: 5000, description: 'Optional. Time between checks (default 500).' },
        device: { type: 'string', description: 'Optional. IP or serial for a specific Dev Studio device tab.' }
      },
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        ready: { type: 'boolean' },
        reason: { type: 'string', enum: ['other_app', 'scene_empty', 'no_match', 'query_failed'] },
        elapsedMs: { type: 'integer' },
        attempts: { type: 'integer' },
        nodeCount: { type: 'integer' },
        matched: { type: 'integer' },
        rendered: { type: 'boolean' },
        appId: { type: 'string' },
        lastError: { type: 'string' },
        device: { type: 'string' }
      },
      required: ['ready', 'elapsedMs', 'attempts'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => waitForAppUiTool(args)
  },
  {
    name: 'send_script_to_builder',
    title: 'Send Script to Builder',
    description: [
      'Drop a validated Action Script into Dev Studio Builder for human review (does not auto-run). Runs the same validation as `validate_script`.',
      'This is the default hand-off. Only if `probe_bridge` reported `actionScriptAgentRun: true` and the user wants the script executed now, use `run_action_script` instead.',
      'Arguments: `script` (object or JSON string), optional `device`.',
      '**Use only for multi-step / conditional / saved-or-reviewed flows** — if the task is a single deterministic action (one keypress, one launch, one RALE command, one ECP query/POST, one screenshot), call the matching direct op (`keypress`, `launch_app`, `rale_command`, `ecp_query`, `ecp_post`, `screenshot`, …) directly instead of wrapping it in a one-step script.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        script: {
          description:
            'Required. Same shape as for validate_script: object with `steps` array, or a JSON string that parses to that object.',
          oneOf: [{ type: 'object' }, { type: 'string' }]
        },
        device: {
          type: 'string',
          description:
            'Optional. Target Roku IP (e.g. 192.168.1.68) or serial. Must match an open Dev Studio device tab when provided.'
        }
      },
      required: ['script'],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        delivered: { type: 'boolean' },
        note: { type: 'string' },
        // Builder-drop confirmation payload from the bridge; not otherwise schematized.
        bridge: { type: 'object', additionalProperties: true },
        inputReminder: { type: 'string' }
      },
      required: ['delivered', 'note', 'bridge', 'inputReminder'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => sendScriptToBuilder(args)
  },
  {
    name: 'run_action_script',
    title: 'Run Action Script',
    description: [
      'Run a validated Action Script on a device **right now**, inside Dev Studio\'s Executor (the user sees every step and can pause or stop it). Runs the same validation as `validate_script`.',
      'Gated by the user: only works while Settings → Action Scripts → "Let AI Agents Run Action Scripts" is On. `probe_bridge` reports that toggle as `actionScriptAgentRun`; when it is false the bridge answers 403 — use `send_script_to_builder` instead and ask the user to run it (or to turn the setting on).',
      'Returns as soon as the run starts: `{ started, runId, stepCount }`. Poll `get_action_script_run({ runId })` for step status and results — scripts with `wait` steps can take minutes.',
      'Arguments: `script` (object or JSON string) OR `savedName` (an Action Script the user saved in Dev Studio\'s Builder — runs it by name, no JSON needed; an unknown name lists the saved ones), optional `device`. Never embed `devPassword`; Dev Studio supplies the stored one. One run per device tab at a time.'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        script: {
          description:
            'Same shape as for validate_script: object with `steps` array, or a JSON string that parses to that object. Omit when passing savedName.',
          oneOf: [{ type: 'object' }, { type: 'string' }]
        },
        savedName: {
          type: 'string',
          description: 'Name of an Action Script the user saved in Dev Studio (Builder → Save). Alternative to script.'
        },
        device: {
          type: 'string',
          description:
            'Optional. Target Roku IP (e.g. 192.168.1.68) or serial. Must match an open Dev Studio device tab when provided.'
        }
      },
      oneOf: [{ required: ['script'] }, { required: ['savedName'] }],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        started: { type: 'boolean' },
        runId: { type: 'string' },
        stepCount: { type: 'number' },
        note: { type: 'string' }
      },
      required: ['started', 'runId', 'stepCount', 'note'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    handler: async (args) => runActionScriptTool(args)
  },
  {
    name: 'get_action_script_run',
    title: 'Get Action Script Run',
    description: [
      'Status and per-step results of an Action Script run started with `run_action_script`.',
      'Returns `{ runId, status, startedAt, finishedAt?, stepCount, steps: [{ index, step, status, detail? }], summary: { done, error, skipped }, error? }` where `status` is `running` | `completed` | `stopped` | `failed`.',
      'Poll every few seconds while `status` is `running`. Only the last few runs per device tab are kept.',
      'Arguments: `runId` (from run_action_script), optional `device` (the device the run was started on).'
    ],
    inputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string', description: 'Required. The `runId` returned by run_action_script.' },
        device: {
          type: 'string',
          description: 'Optional. Target Roku IP or serial — the device tab the run was started on.'
        }
      },
      required: ['runId'],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string' },
        status: { type: 'string', enum: ['running', 'completed', 'stopped', 'failed'] },
        startedAt: { type: 'string' },
        finishedAt: { type: 'string' },
        stepCount: { type: 'number' },
        steps: { type: 'array' },
        summary: { type: 'object', additionalProperties: true },
        error: { type: 'string' }
      },
      required: ['runId', 'status', 'startedAt', 'stepCount', 'steps', 'summary'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: async (args) => getActionScriptRunTool(args)
  }
];

// Public registry: bespoke + auto-generated, deduped by name.
// Op-backed tools should win when there's overlap so new catalog additions
// propagate automatically. In practice there's no overlap today.
const byName: Map<string, Tool> = new Map();
function registerTools(tools: Tool[]): void {
  for (const t of tools) byName.set(t.name, t);
}
registerTools(DISCOVERY_TOOLS);
registerTools(BRIDGE_TOOLS);
registerTools(NETWORK_INSPECTOR_TOOLS);
registerTools(DEBUGGER_TOOLS);
registerTools(OP_BACKED_TOOLS);
// Last so the catalog order matches TOOL_CATEGORY_GROUPS (Tool Requests is the final group).
// `knownTools` is a thunk: TOOLS below is assembled from the registry after this call.
registerTools(buildToolRequestTools({ jsonResult, errorResult, bridgeToolFailure, knownTools: () => TOOLS.map((t) => ({ name: t.name, description: toolDescriptionText(t) })) }));

export const TOOLS: Tool[] = Array.from(byName.values());

/** The MCP protocol's `description` is a plain string — a tool authored as an array of points joins into one. */
export function toolDescriptionText(t: Pick<Tool, 'description'>): string {
  return Array.isArray(t.description) ? t.description.join(' ') : t.description;
}

// Human-facing catalog groups, as rendered by the docs site (scripts/gen-docs-entry.ts →
// docs/mcp-tools.json → docs/assets/mcp-tools.js). Keyed by tool name rather than derived from
// the source arrays above because those don't map to how a person browses capabilities —
// OP_BACKED_TOOLS alone spans remote control, sideloading, telnet and RALE. Mirrors the in-app
// "View MCP Tools" modal (apps/roku-dev-studio/renderer/components/settings/mcp-tools-modal.ts,
// which renders the generated MCP_TOOLS_CATALOG) group-for-group and in the same order: `npm run verify:mcp-tools` (in
// apps/roku-dev-studio) fails when the two drift, and gen-docs fails on any tool missing here.
export const TOOL_CATEGORY_GROUPS: Record<string, readonly string[]> = {
  'Device Connection & Discovery': [
    'probe_bridge', 'get_skill', 'scan_devices', 'list_devices', 'connect_device', 'test_connection', 'get_selected_device'
  ],
  'Remote Control & ECP': [
    'keypress', 'input_text', 'launch_app', 'deep_link', 'ecp_query', 'query_app_ui', 'wait_for_app_ui', 'ecp_post', 'screenshot',
    'get_app_icon', 'device_performance_metrics'
  ],
  Sideloading: ['sideload', 'delete_sideload', 'create_package'],
  'Telnet & Console': ['telnet_connect', 'telnet_disconnect', 'get_telnet_log', 'console_monitor_findings'],
  'App Connector & RALE': [
    'app_connector_connect', 'app_connector_disconnect', 'app_function', 'list_app_connector_functions', 'rale_command',
    'rale_get_node_by_id'
  ],
  Debugger: [
    'debugger_attach', 'debugger_status', 'debugger_set_breakpoints', 'debugger_list_breakpoints', 'debugger_remove_breakpoints', 'debugger_set_exception_breakpoints',
    'debugger_pause', 'debugger_continue', 'debugger_step', 'debugger_wait_for_stop', 'debugger_get_callstack',
    'debugger_get_variables', 'debugger_evaluate', 'debugger_detach',
    'ts_debugger_attach', 'ts_debugger_status', 'ts_debugger_set_breakpoints', 'ts_debugger_list_breakpoints', 'ts_debugger_remove_breakpoints',
    'ts_debugger_set_exception_breakpoints', 'ts_debugger_pause', 'ts_debugger_continue', 'ts_debugger_step', 'ts_debugger_wait_for_stop',
    'ts_debugger_get_callstack', 'ts_debugger_get_variables', 'ts_debugger_evaluate', 'ts_debugger_console', 'ts_debugger_errors',
    'ts_debugger_heap_snapshot', 'ts_debugger_detach', 'decode_stack_trace'
  ],
  'Network Inspector': [
    'network_inspector_status', 'network_inspector_list_events', 'network_inspector_get_event_detail', 'network_inspector_find',
    'network_inspector_analyze', 'network_inspector_get_ca_info'
  ],
  'Action Scripts': [
    'list_action_types', 'get_action_schema', 'get_capability_bundle', 'validate_script', 'send_script_to_builder',
    'run_action_script', 'get_action_script_run'
  ],
  'Tool Requests': ['list_tool_requests', 'request_tool', 'add_tool_request_context']
};
export const TOOL_CATEGORIES: Record<string, string> = {};
for (const [category, names] of Object.entries(TOOL_CATEGORY_GROUPS)) {
  for (const name of names) TOOL_CATEGORIES[name] = category;
}

export function findTool(name: string): Tool | undefined {
  return byName.get(name);
}
