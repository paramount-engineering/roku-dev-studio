/**
 * Transport-agnostic operation descriptors.
 *
 * Each Roku operation (keypress, launch, sideload, screenshot, …) is
 * described **once** below as a `RokuOp<P, R>`. Transports (Electron IPC,
 * HTTP bridge, MCP tool) mount the same ops through thin adapters.
 *
 * Adding a new device op is a one-file change here + one import on each
 * transport's registration loop. Validation, description, destructive flag,
 * JSON Schema (for the MCP tool) and HTTP path all derive from the
 * descriptor.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { keypress, launch, query, post, inputText, deeplink, testConnection, getIcon } = require('../ecp');
const { TELNET_COMMANDS, telnetCommandForQueryEndpoint } = require('./catalogs');
const { runSystemTelnetCommand } = require('./system-telnet-command');
const { sideloadChannel, deleteSideload: apiDeleteSideload } = require('./plugin-install');
const { captureRokuScreenshot } = require('./screenshot');
const { ssdpDiscover, subnetScan } = require('./discovery');
const { isValidIp, validateDevPassword } = require('roku-dev-studio-platform/validation');
const {
  KEYPRESS_OPTIONS,
  DEVICE_PERFORMANCE_CHART_IDS
} = require('./catalogs');
const { RokuOpError, toRokuOpError } = require('./errors');

/**
 * Path prefixes that strongly suggest the agent is running in a remote
 * cloud sandbox (Claude.ai, ChatGPT web, etc.) where uploaded files only
 * exist inside the agent's container — not on the user's machine where
 * Roku Dev Studio (and this MCP server) actually runs. We surface a
 * targeted error before attempting the sideload so the agent gets an
 * actionable message rather than a generic "file not found".
 */
const AGENT_SANDBOX_PATH_PREFIXES: readonly string[] = [
  '/mnt/user-data/',
  '/mnt/skills/',
  '/mnt/uploads/',
  '/mnt/data/',
  '/sandbox/',
  '/tmp/sandbox/',
  '/home/sandbox/',
  '/home/agent/',
  '/workspace/agent/'
];

function looksLikeAgentSandboxPath(p: string): boolean {
  if (!p) return false;
  const norm = p.replace(/\\/g, '/').toLowerCase();
  return AGENT_SANDBOX_PATH_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

/**
 * Verify that an agent-supplied local path actually exists, is a regular
 * file, and is readable by this process — so we can return a precise,
 * actionable error before invoking curl. Returns `null` when the file is
 * sideload-ready, otherwise a `{ code, message }` describing the problem.
 *
 * Recognized failures:
 *   - ENOENT  → file missing (typo, not yet downloaded, browser appended " (1)")
 *   - EISDIR  → path resolved to a directory
 *   - EACCES  → file exists but Roku Dev Studio can't read it (macOS TCC,
 *               unix mode, network volume)
 *   - non_zip → wrong extension (caught here so the agent doesn't get a
 *               cryptic Roku web UI failure for, e.g., a .ipa or .dmg)
 *   - empty   → 0-byte file (corrupted download)
 */
type PreflightFailure = { code: string; message: string } | null;
function preflightLocalFile(filePath: string): PreflightFailure {
  let stat: { isFile?: () => boolean; isDirectory?: () => boolean; size?: number };
  try {
    stat = fs.statSync(filePath);
  } catch (e: unknown) {
    const err = e as NodeJS.ErrnoException;
    if (err && err.code === 'ENOENT') {
      return {
        code: 'ENOENT',
        message:
          `Sideload file not found at \`${filePath}\`. Verify the absolute path on the user's machine — common causes: (1) browser appended \` (1)\` or stripped characters when saving, (2) file is in a different folder (Desktop / iCloud Drive instead of Downloads), (3) the upload was never actually saved locally. Ask the user to drag the .zip from Finder into Terminal to get the canonical path, or pass the bytes inline via \`contentBase64\` + \`filename\` instead.`
      };
    }
    if (err && err.code === 'EACCES') {
      return {
        code: 'EACCES',
        message:
          `Permission denied reading \`${filePath}\`. On macOS, Roku Dev Studio may need Full Disk Access (System Settings → Privacy & Security → Full Disk Access → enable Roku Dev Studio) — typical for files under Downloads / Documents / Desktop. Or the file's unix mode prevents reads.`
      };
    }
    return {
      code: 'STAT_FAILED',
      message: `Could not stat \`${filePath}\`: ${err && err.message ? err.message : String(e)}`
    };
  }
  if (typeof stat.isDirectory === 'function' && stat.isDirectory()) {
    return {
      code: 'EISDIR',
      message: `\`${filePath}\` is a directory, not a file. Pass the absolute path of the .zip itself.`
    };
  }
  if (typeof stat.isFile === 'function' && !stat.isFile()) {
    return {
      code: 'NOT_REGULAR_FILE',
      message: `\`${filePath}\` is not a regular file (symlink target missing, socket, fifo, …).`
    };
  }
  if (typeof stat.size === 'number' && stat.size === 0) {
    return {
      code: 'EMPTY_FILE',
      message: `\`${filePath}\` is 0 bytes — likely a failed/incomplete download. Re-download the .zip and retry.`
    };
  }
  // Confirm read access (covers cases stat allowed but open() would not).
  try {
    fs.accessSync(filePath, fs.constants.R_OK);
  } catch (e: unknown) {
    const err = e as NodeJS.ErrnoException;
    if (err && err.code === 'EACCES') {
      return {
        code: 'EACCES',
        message:
          `Permission denied reading \`${filePath}\`. On macOS, Roku Dev Studio may need Full Disk Access (System Settings → Privacy & Security → Full Disk Access → enable Roku Dev Studio).`
      };
    }
    return {
      code: 'ACCESS_FAILED',
      message: `Could not open \`${filePath}\` for reading: ${err && err.message ? err.message : String(e)}`
    };
  }
  if (!filePath.toLowerCase().endsWith('.zip')) {
    return {
      code: 'NOT_ZIP',
      message: `\`${filePath}\` does not have a \`.zip\` extension. Roku sideload expects a channel .zip (manifest + components/ + …). Verify the file.`
    };
  }
  return null;
}

// =============================================================================
// Types
// =============================================================================

/** JSON Schema compatible input shape (subset; what MCP tools expect). */
type JsonSchemaType = 'string' | 'number' | 'boolean' | 'object' | 'array';
interface JsonSchemaProperty {
  type?: JsonSchemaType | JsonSchemaType[];
  description?: string;
  enum?: readonly (string | number | boolean)[];
  default?: unknown;
  /** Numeric bounds (page sizes, caps) — carried into the MCP tool schema so hosts validate before the call. */
  minimum?: number;
  maximum?: number;
  items?: JsonSchemaProperty | { oneOf?: Array<{ type: JsonSchemaType }> };
  additionalProperties?: boolean | JsonSchemaProperty;
  properties?: Record<string, JsonSchemaProperty>;
}
interface JsonSchemaObject {
  type: 'object';
  properties?: Record<string, JsonSchemaProperty>;
  required?: string[];
  /**
   * Conditional requirement for mutually exclusive inputs (sideload: `filePath` XOR
   * `contentBase64`), which a flat `required` list cannot express. Each branch names the
   * field(s) that branch requires. Passed through to the MCP tool definition and the docs.
   */
  oneOf?: Array<{ required: string[] }>;
  additionalProperties?: boolean;
}

/** Thrown by validators. Always catchable as RokuOpError. */
type ValidationIssue = { path: string; message: string };

/**
 * Where the op executes. Main-direct ops run wherever this package is
 * loaded (Node main process, remote server). Renderer-only ops need the
 * Electron renderer because they depend on renderer-owned state
 * (AppConnector session, telnet socket, Builder modal).
 */
type OpRunLocation = 'main' | 'renderer';

interface RokuOp<P extends Record<string, unknown> = Record<string, unknown>, R = unknown> {
  /** Stable snake_case identifier. Used as tool name, HTTP route segment, IPC channel. */
  id: string;
  /** Human-readable title. */
  title: string;
  /**
   * Longer description; shown verbatim in the MCP tool catalog. A single paragraph, or an array
   * of discrete points for anything with more than a couple distinct facts (response shape,
   * caveats, related ops, ...) — `opToMcpTool` (roku-dev-studio-mcp/src/tools.ts) joins the array
   * with spaces for the real MCP wire response; docs/assets/mcp-tools.js renders it as a bullet
   * list instead of one blob.
   */
  description: string | string[];
  /** Where the op runs; see OpRunLocation. */
  runIn: OpRunLocation;
  /** True if the op changes device state. Drives toast policy + audit flags. */
  destructive: boolean;
  /**
   * True only for genuine reads that never modify device / session state
   * (ecp_query, test_connection, get_app_icon, get_telnet_log, …). This is a
   * distinct axis from `destructive`: an op can be non-destructive yet still
   * mutating (keypress moves the UI, launch_app starts a channel, input_text
   * types) — those are `readOnly: false, destructive: false`. Drives the MCP
   * `readOnlyHint` / `idempotentHint` annotations, which must NOT be derived
   * from `!destructive` (that mislabels every mutating-but-safe op as
   * read-only and confuses agents/hosts about side effects).
   */
  readOnly: boolean;
  /**
   * Repeating the call with the same input leaves the same end state (a connect that is a no-op
   * when already connected, a delete that still ends with nothing installed, a screenshot that just
   * returns the current frame). Drives MCP `idempotentHint`; defaults to `readOnly` (reads are
   * inherently idempotent) so mutating ops must opt in explicitly.
   */
  idempotent?: boolean;
  /** JSON Schema describing the input object. Used by MCP tool definitions. */
  inputSchema: JsonSchemaObject;
  /**
   * JSON Schema describing the **success-path response body** the op
   * returns through the HTTP bridge / `/op/<id>` dispatcher. Used by the
   * MCP server's output-schema check (warn-only) so a regression that
   * silently changes the response shape is surfaced in the host log
   * instead of silently confusing the agent.
   *
   * Must describe what `runOpForHttp` produces on the 2xx path: the op's
   * raw return value if it's an object, otherwise `{ result: <value> }`.
   * Most ops return either a stable shape (`SCREENSHOT`, `SIDELOAD`,
   * `SCAN_DEVICES`, …) or an `ecpRequest`-shaped envelope; permissive
   * `additionalProperties: true` is fine where the underlying call's
   * shape is opaque (renderer-routed ops, generic RALE).
   */
  outputSchema: JsonSchemaObject;
  /**
   * Programmatic validation beyond JSON Schema (cross-field rules, dev
   * password format, etc.). Return an array of issues; empty = ok.
   */
  validate?: (params: Partial<P>) => ValidationIssue[];
  /**
   * Run the op. Main-direct ops are called directly. Renderer ops are only
   * defined for MCP tool-surface reasons; their `execute` throws UNSUPPORTED
   * so callers know to use a renderer transport.
   */
  execute: (params: P) => Promise<R>;
}

// =============================================================================
// Common output schemas (shared across ops)
// =============================================================================

/**
 * Shape of an `ecpRequest` resolution — every ECP-style op (keypress,
 * launch, ecp_query, ecp_post, deep_link) goes through this. The library
 * never throws for HTTP errors; instead it sets `success: false` plus an
 * `error` string, so both shapes have to be representable here.
 *
 * `additionalProperties: true` because some ECP responses include
 * device-specific extras (`headers` on raw query, etc.) that we don't
 * want to spuriously flag.
 */
const ECP_RESPONSE_OUTPUT_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    success: { type: 'boolean' },
    data: { type: 'string' },
    status: { type: 'number' },
    error: { type: 'string' },
    statusCode: { type: 'number' },
    authFailed: { type: 'boolean' }
  },
  additionalProperties: true
};

/**
 * Permissive baseline: response is at minimum a JSON object. Used for
 * renderer-routed ops whose output shape is fully owned by the renderer
 * dispatcher and varies by tool — the value of the schema check there
 * is "the renderer didn't accidentally return a string / null / array".
 */
const PERMISSIVE_OBJECT_OUTPUT_SCHEMA: JsonSchemaObject = {
  type: 'object',
  additionalProperties: true
};

// =============================================================================
// Helpers
// =============================================================================

function requireNonEmptyString(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new RokuOpError('invalid_arg', `Missing or empty \`${name}\`.`);
  }
  return value.trim();
}

function requireString(value: unknown, name: string): string {
  if (typeof value !== 'string') {
    throw new RokuOpError('invalid_arg', `\`${name}\` must be a string.`);
  }
  return value;
}

function requireIp(value: unknown, name = 'ip'): string {
  const s = requireNonEmptyString(value, name);
  if (!isValidIp(s)) {
    throw new RokuOpError('invalid_arg', `\`${name}\` is not a valid IPv4 address: "${s}".`);
  }
  return s;
}

function requireDevPassword(value: unknown, name = 'password'): string {
  const s = requireString(value, name);
  if (!s) throw new RokuOpError('invalid_arg', `\`${name}\` is required.`);
  const v = validateDevPassword(s);
  if (!v.valid) throw new RokuOpError('invalid_arg', v.error || `\`${name}\` failed validation.`);
  return s;
}

/** After optional bridge fill from Dev Studio storage; still missing → clear error. */
function requireDevPasswordParam(value: unknown, name = 'password'): string {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    throw new RokuOpError(
      'invalid_arg',
      `Missing \`${name}\`. Save the developer password for this device in Roku Dev Studio (device tab, verify with Remember checked), or pass \`${name}\` in the request.`,
      {
        suggestion:
          'Open the device panel, enter the Dev Password, authenticate, and enable Remember — or pass password explicitly for this call.'
      }
    );
  }
  return requireDevPassword(value, name);
}

function rendererOnlyExecute(opId: string) {
  return async () => {
    throw new RokuOpError(
      'unsupported',
      `Operation "${opId}" runs only in the Electron renderer and cannot execute main-side.`,
      {
        suggestion:
          'Invoke this via the MCP bridge or the renderer IPC handler; main-direct transport cannot run renderer-owned operations.'
      }
    );
  };
}

// =============================================================================
// Ops (main-direct)
// =============================================================================

const KEYPRESS: RokuOp<{ ip: string; key: string }, unknown> = {
  id: 'keypress',
  title: 'Send Remote Key',
  description: [
    'Send one ECP remote key (e.g. "Home", "Up", "Select", "Play") to a Roku device — mirrors a physical remote press.',
    'Mutates on-screen state: each key advances the UI, so repeated calls are NOT a no-op.',
    'Use keypress for navigation/transport keys; to type characters into a focused text field use input_text (far faster than sending "Lit_" keys one at a time).'
  ],
  runIn: 'main',
  destructive: false,
  readOnly: false,
  inputSchema: {
    type: 'object',
    properties: {
      ip: { type: 'string', description: 'Device IPv4 address.' },
      key: {
        type: 'string',
        description: 'ECP key name. See list_keypress_options for the full set.',
        enum: KEYPRESS_OPTIONS as readonly string[]
      }
    },
    required: ['ip', 'key'],
    additionalProperties: false
  },
  outputSchema: ECP_RESPONSE_OUTPUT_SCHEMA,
  validate: (p) => {
    const issues: ValidationIssue[] = [];
    if (typeof p.key === 'string' && !(KEYPRESS_OPTIONS as readonly string[]).includes(p.key)) {
      issues.push({
        path: 'key',
        message: `Unknown key "${p.key}". Call list_keypress_options.`
      });
    }
    return issues;
  },
  execute: async (p) => {
    const ip = requireIp(p.ip);
    const key = requireNonEmptyString(p.key, 'key');
    return await keypress(ip, key);
  }
};

const LAUNCH: RokuOp<{ ip: string; appId: string; params?: Record<string, string>; inspect?: boolean }, unknown> = {
  id: 'launch_app',
  title: 'Launch Roku App',
  description: [
    'Launch a channel / app on the device to its home screen by app id.',
    'Discover ids with ecp_query "/query/apps"; "dev" is the sideloaded Dev App.',
    'Changes device state (foregrounds the app).',
    'To open the app directly on a specific title use deep_link instead; optional launch params are passed through as ECP query params.',
    'RSG 2.0 (TypeScript) dev app: `inspect: true` launches with `inspect=true` — the device holds the app ~5 s for a debugger on port 9999 and Dev Studio auto-attaches its TypeScript debugger. Omitted, a `dev` launch follows the device\'s TypeScript Debugger setting exactly like the Dev App tab\'s Launch. Putting `inspect` inside `params` yourself also holds the app, but then Dev Studio does NOT auto-attach — attach within the hold.'
  ],
  runIn: 'main',
  destructive: false,
  readOnly: false,
  inputSchema: {
    type: 'object',
    properties: {
      ip: { type: 'string' },
      appId: { type: 'string', description: 'Channel id (e.g. "837" for YouTube, "dev" for sideloaded).' },
      params: {
        type: 'object',
        description: 'Optional URL-encoded launch params.',
        additionalProperties: { type: 'string' }
      },
      inspect: {
        type: 'boolean',
        description: 'Optional. Hold the (TypeScript) app for the debugger on 9999 and let Dev Studio auto-attach. Omit to follow the device\'s TypeScript Debugger setting.'
      }
    },
    required: ['ip', 'appId'],
    additionalProperties: false
  },
  outputSchema: ECP_RESPONSE_OUTPUT_SCHEMA,
  execute: async (p) => {
    const ip = requireIp(p.ip);
    const appId = requireNonEmptyString(p.appId, 'appId');
    return await launch(ip, appId, p.inspect === true ? { ...(p.params ?? {}), inspect: 'true' } : p.params);
  }
};

const INPUT_TEXT: RokuOp<{ ip: string; text: string }, unknown> = {
  id: 'input_text',
  title: 'Send Text Input',
  description: [
    'Type a literal text string into whatever input field is currently focused on the device (ECP /input endpoint).',
    'Requires a text field to already be focused — use keypress to navigate into one first.',
    'Mutates the focused field: repeated calls append, so this is NOT read-only or idempotent.',
    'Use this instead of sending characters as individual keypress keys.'
  ],
  runIn: 'main',
  destructive: false,
  readOnly: false,
  inputSchema: {
    type: 'object',
    properties: {
      ip: { type: 'string' },
      text: { type: 'string', description: 'Text to send.' }
    },
    required: ['ip', 'text'],
    additionalProperties: false
  },
  outputSchema: {
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      status: { type: 'number' },
      results: { type: 'array' },
      error: { type: 'string' }
    },
    additionalProperties: true
  },
  execute: async (p) => {
    const ip = requireIp(p.ip);
    const text = requireString(p.text, 'text');
    if (!text) throw new RokuOpError('invalid_arg', '`text` cannot be empty.');
    return await inputText(ip, text);
  }
};

const DEEP_LINK: RokuOp<
  { ip: string; appId: string; contentId?: string; mediaType?: string; params?: Record<string, string> },
  unknown
> = {
  id: 'deep_link',
  title: 'Deep-Link into an App',
  description: [
    'Launch an app straight into a specific piece of content via ECP Deep-Link (contentId + mediaType, plus any extra params the channel expects).',
    'Equivalent to /launch/<appId>?contentId=...&mediaType=...&<extra params>.',
    'Changes device state (foregrounds the app on the requested content).',
    'Use this when you have a content id to open; to just open an app to its home screen use launch_app instead.'
  ],
  runIn: 'main',
  destructive: false,
  readOnly: false,
  inputSchema: {
    type: 'object',
    properties: {
      ip: { type: 'string' },
      appId: {
        type: 'string',
        description: 'Channel id to launch (e.g. "837" for YouTube, "dev" for the sideloaded Dev App). Discover ids with ecp_query "/query/apps".'
      },
      contentId: {
        type: 'string',
        description: 'App-specific content identifier to deep-link to (the value the channel expects for this title/episode). Omit for a plain launch.'
      },
      mediaType: { type: 'string', description: 'Content kind, e.g. "movie", "episode", "series", "season", "short-form".' },
      params: {
        type: 'object',
        additionalProperties: { type: 'string' },
        description: 'Extra key/value query params beyond contentId/mediaType, for channels that expect additional launch args (e.g. { "season": "2" }).'
      }
    },
    required: ['ip', 'appId'],
    additionalProperties: false
  },
  outputSchema: ECP_RESPONSE_OUTPUT_SCHEMA,
  execute: async (p) => {
    const ip = requireIp(p.ip);
    const appId = requireNonEmptyString(p.appId, 'appId');
    return await deeplink(ip, appId, p.contentId, p.mediaType, { extraParams: p.params });
  }
};

const ECP_QUERY: RokuOp<{ ip: string; endpoint: string }, unknown> = {
  id: 'ecp_query',
  title: 'ECP Query (read-only)',
  description: [
    'Run a read-only ECP GET against a device (device info, installed apps, active app, media player state, …), or one port-8080 console command as telnet:<command> (telnet:plugins, telnet:free, telnet:logrendezvous on, telnet:fps_display 1, telnet:bsprof-status, …; the allowlist is presets.query in get_capability_bundle).',
    'Pick an endpoint from list_query_presets or pass any /query/* path.',
    'Read-only — does not change device state.',
    'This is the go-to inspection tool; for state-changing POSTs use ecp_post, and to enumerate app ids call this with "/query/apps".'
  ],
  runIn: 'main',
  destructive: false,
  readOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      ip: { type: 'string' },
      endpoint: { type: 'string', description: 'ECP path (e.g. /query/active-app) or an allowlisted console command as telnet:<command> (e.g. telnet:plugins, telnet:logrendezvous on).' }
    },
    required: ['ip', 'endpoint'],
    additionalProperties: false
  },
  outputSchema: ECP_RESPONSE_OUTPUT_SCHEMA,
  execute: async (p) => {
    const ip = requireIp(p.ip);
    const endpoint = requireNonEmptyString(p.endpoint, 'endpoint');
    if (endpoint.startsWith('telnet:')) {
      const cmd = telnetCommandForQueryEndpoint(endpoint);
      if (!cmd) {
        throw new RokuOpError('invalid_arg', `Unknown console command "${endpoint}". Allowed: ${TELNET_COMMANDS.map((c: { command: string }) => `telnet:${c.command}`).join(', ')}.`);
      }
      return await runSystemTelnetCommand(ip, cmd);
    }
    return await query(ip, endpoint);
  }
};

const ECP_POST: RokuOp<{ ip: string; endpoint: string }, unknown> = {
  id: 'ecp_post',
  title: 'ECP POST (raw)',
  description: [
    'POST to an arbitrary ECP endpoint (e.g. /sgrendezvous/track).',
    'Side-effecting — prefer an endpoint from the capability bundle\'s `presets.post` list (`get_capability_bundle`).',
    'For read-only lookups use ecp_query instead.'
  ],
  runIn: 'main',
  destructive: true,
  readOnly: false,
  inputSchema: {
    type: 'object',
    properties: {
      ip: { type: 'string' },
      endpoint: {
        type: 'string',
        description:
          'ECP path to POST to (e.g. "/sgrendezvous/track", "/input/12345"). Prefer a value from the capability bundle\'s `presets.post`; arbitrary paths are sent verbatim.'
      }
    },
    required: ['ip', 'endpoint'],
    additionalProperties: false
  },
  outputSchema: ECP_RESPONSE_OUTPUT_SCHEMA,
  execute: async (p) => {
    const ip = requireIp(p.ip);
    const endpoint = requireNonEmptyString(p.endpoint, 'endpoint');
    return await post(ip, endpoint);
  }
};

const TEST_CONNECTION: RokuOp<{ ip: string }, unknown> = {
  id: 'test_connection',
  title: 'Test Device Connection',
  description: [
    'Probe one known device IP for ECP reachability and return basic device info.',
    'Does not require a Dev Studio tab to be open — use it to confirm a specific IP is a reachable Roku before connect_device.',
    'Read-only.',
    'Differs from its siblings: probe_bridge checks whether Dev Studio itself is running (not a device); scan_devices discovers unknown devices on the network; test_connection verifies one address you already have.'
  ],
  runIn: 'main',
  destructive: false,
  readOnly: true,
  inputSchema: {
    type: 'object',
    properties: { ip: { type: 'string' } },
    required: ['ip'],
    additionalProperties: false
  },
  outputSchema: {
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      deviceInfo: { type: 'object', additionalProperties: true },
      error: { type: 'string' }
    },
    additionalProperties: true
  },
  execute: async (p) => {
    const ip = requireIp(p.ip);
    return await testConnection(ip);
  }
};

const GET_APP_ICON: RokuOp<{ ip: string; appId: string }, unknown> = {
  id: 'get_app_icon',
  title: 'Get App Icon',
  description: [
    'Fetch the 336x210 app icon for one installed channel on the device, returned as base64 / data URL (ECP /query/icon/<appId>).',
    'Read-only.',
    'Discover valid app ids with ecp_query "/query/apps" (or launch_app\'s notes); "dev" is the sideloaded Dev App.',
    'Use this to preview a channel\'s branding — for a picture of the current screen use screenshot instead.'
  ],
  runIn: 'main',
  destructive: false,
  readOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      ip: { type: 'string' },
      appId: {
        type: 'string',
        description:
          'Channel id whose icon to fetch (e.g. "837" for YouTube, "dev" for the sideloaded Dev App). Get ids from ecp_query "/query/apps".'
      }
    },
    required: ['ip', 'appId'],
    additionalProperties: false
  },
  outputSchema: PERMISSIVE_OBJECT_OUTPUT_SCHEMA,
  execute: async (p) => {
    const ip = requireIp(p.ip);
    const appId = requireNonEmptyString(p.appId, 'appId');
    return await getIcon(ip, appId);
  }
};

const SIDELOAD: RokuOp<
  {
    ip: string;
    filePath?: string;
    contentBase64?: string;
    filename?: string;
    password?: string;
    remoteDebug?: boolean;
  },
  unknown
> = {
  id: 'sideload',
  title: 'Sideload Channel Package',
  description: [
    'Upload and install a .zip channel package on the device.',
    'Destructive: replaces any currently sideloaded Dev App (readOnly false; not safe for autonomous use without user intent).',
    'Provide the zip via `filePath` — an absolute path to a .zip on the SAME machine that runs Roku Dev Studio. Do NOT use this when running in a remote agent sandbox (Claude.ai, ChatGPT web) where files only exist inside the agent\'s container — the path will not resolve on the user\'s machine.',
    'OR via `contentBase64` + `filename` — the .zip bytes inline; this server writes them to a temp file on the user\'s machine, sideloads, and cleans up. Use this whenever the agent has file content but no shared filesystem with Roku Dev Studio.',
    'Password is optional when Dev Studio has remembered it for this device.',
    'Installs exactly like the Dev App tab: the BrightScript debug port (8081) opens when the device\'s "Enable Debugger" setting is on or the zip contains STOP statements (or `remoteDebug: true` forces it), and an RSG 2.0 (TypeScript) package follows the device\'s TypeScript Debugger setting.'
  ],
  runIn: 'main',
  destructive: true,
  inputSchema: {
    type: 'object',
    properties: {
      ip: { type: 'string' },
      filePath: {
        type: 'string',
        description:
          'Absolute path to a .zip on the same machine that runs Roku Dev Studio. Mutually exclusive with `contentBase64`. Will fail with an actionable error if the path looks like an agent sandbox path (e.g. /mnt/user-data/...).'
      },
      contentBase64: {
        type: 'string',
        description:
          'Zip bytes encoded as base64. The server writes them to a temp file on the user\'s machine, sideloads, then deletes the temp file. Use this when running in a remote agent sandbox so file content travels through MCP rather than relying on a shared filesystem. Provide `filename` alongside.'
      },
      filename: {
        type: 'string',
        description:
          'Suggested filename for the temp file when using `contentBase64` (e.g. "my-app.zip"). Optional but recommended; if omitted, "agent-upload.zip" is used.'
      },
      password: {
        type: 'string',
        description:
          'Developer password. Omit if Roku Dev Studio has saved it for this device (Remember on the device tab).'
      },
      remoteDebug: {
        type: 'boolean',
        description:
          'Install with the BrightScript debug port (8081) open. Omit to follow the device\'s "Enable Debugger" setting and automatic STOP detection, exactly like the Dev App tab.'
      }
    },
    required: ['ip'],
    // Exactly one payload form — the handler enforces it at runtime; declaring it here lets agents
    // (and the docs page's example/required column) see the requirement instead of an all-optional input.
    oneOf: [{ required: ['filePath'] }, { required: ['contentBase64'] }],
    additionalProperties: false
  },
  readOnly: false,
  outputSchema: {
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      error: { type: 'string' }
    },
    additionalProperties: true
  },
  execute: async (p) => {
    const ip = requireIp(p.ip);
    const password = requireDevPasswordParam(p.password);
    const src = resolveSideloadSource(p as Record<string, unknown>);
    try {
      const result = await sideloadChannel({ ip, filePath: src.filePath, password });
      if (!result || result.success === false) {
        throw new RokuOpError(
          'device_error',
          (result && result.error) || 'Sideload failed.',
          { details: { ip, filePath: src.filePath } }
        );
      }
      return result;
    } finally {
      src.cleanup();
    }
  }
};

/**
 * Resolve the `sideload` op's source arguments — `filePath` XOR `contentBase64` + `filename` — to one readable
 * on-disk path. The op's own `execute` and the desktop MCP bridge (which installs through the Dev App tab's
 * per-surface paths instead of `sideloadChannel`) both go through here, so the agent-sandbox-path detection,
 * readability preflight and filename sanitising are applied exactly once. Throws RokuOpError. Inline bytes land
 * in a fresh temp dir that `cleanup()` removes — call it in `finally`.
 */
function resolveSideloadSource(p: Record<string, unknown>): { filePath: string; cleanup: () => void } {
  const hasFilePath = typeof p.filePath === 'string' && p.filePath.trim() !== '';
  const hasBase64 = typeof p.contentBase64 === 'string' && p.contentBase64.trim() !== '';
  if (!hasFilePath && !hasBase64) {
    throw new RokuOpError(
      'validation_error',
      'sideload requires either `filePath` (absolute path on the same machine as Roku Dev Studio) or `contentBase64` + `filename` (zip bytes encoded as base64).',
      { details: { argument: 'filePath|contentBase64' } }
    );
  }
  if (hasFilePath && hasBase64) {
    throw new RokuOpError(
      'validation_error',
      'sideload accepts EITHER `filePath` OR `contentBase64` (not both). Pick one.',
      { details: { argument: 'filePath|contentBase64' } }
    );
  }

  if (hasBase64) {
    const base64 = (p.contentBase64 as string).trim();
    let buffer: Buffer;
    try {
      buffer = Buffer.from(base64, 'base64');
    } catch (e) {
      throw new RokuOpError(
        'validation_error',
        'sideload `contentBase64` is not valid base64.',
        { details: { argument: 'contentBase64' } }
      );
    }
    if (buffer.length === 0) {
      throw new RokuOpError(
        'validation_error',
        'sideload `contentBase64` decoded to zero bytes.',
        { details: { argument: 'contentBase64' } }
      );
    }
    const safeName = sanitizeUploadFilename(p.filename) || 'agent-upload.zip';
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rds-sideload-'));
    const tempPath = path.join(tempDir, safeName);
    fs.writeFileSync(tempPath, buffer);
    return {
      filePath: tempPath,
      cleanup: () => {
        try {
          fs.rmSync(tempDir, { recursive: true, force: true });
        } catch {
          /* best-effort cleanup; temp dir gets reclaimed by the OS */
        }
      }
    };
  }

  const filePath = requireNonEmptyString(p.filePath, 'filePath');
  if (looksLikeAgentSandboxPath(filePath)) {
    throw new RokuOpError(
      'validation_error',
      `sideload \`filePath\` looks like a remote agent sandbox path (\`${filePath}\`). Roku Dev Studio runs on the user's machine and cannot read files from a hosted AI container. Either (a) ask the user to download the .zip locally and re-run with the absolute local path, (b) drag the .zip into Roku Dev Studio's install drop zone, or (c) re-call sideload using \`contentBase64\` + \`filename\` so the bytes travel through MCP.`,
      { details: { filePath, sandbox: true } }
    );
  }
  // Pre-flight readability check so we surface a precise error instead of
  // letting curl bubble up as a generic "(26) Failed to open/read local data".
  const preflight = preflightLocalFile(filePath);
  if (preflight) {
    throw new RokuOpError('validation_error', preflight.message, {
      details: { filePath, code: preflight.code }
    });
  }
  return { filePath, cleanup: () => {} };
}

/**
 * Strip any path separators and disallowed characters from an
 * agent-supplied filename so we can safely combine it with our temp
 * directory. Falls back to empty string for the caller to default.
 */
function sanitizeUploadFilename(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const base = raw.replace(/\\/g, '/').split('/').pop() || '';
  const trimmed = base.trim();
  if (!trimmed) return '';
  // Conservative whitelist: letters, digits, dot, dash, underscore, space.
  const cleaned = trimmed.replace(/[^A-Za-z0-9._\- ]+/g, '_');
  return cleaned.slice(0, 120);
}

const DELETE_SIDELOAD: RokuOp<{ ip: string; password?: string }, unknown> = {
  id: 'delete_sideload',
  title: 'Delete Sideloaded Channel',
  description: [
    'Remove the currently sideloaded Dev App from the device.',
    'Password optional when Dev Studio has remembered it for this device.',
    'Destructive; idempotent (deleting when nothing is sideloaded still ends with no Dev App).',
    'To install/replace a Dev App use sideload — you do not need to delete first, since sideload overwrites.'
  ],
  runIn: 'main',
  destructive: true,
  readOnly: false,
  idempotent: true,
  inputSchema: {
    type: 'object',
    properties: {
      ip: { type: 'string' },
      password: {
        type: 'string',
        description: 'Omit if Roku Dev Studio has saved the Dev Password for this device (Remember on the device tab).'
      }
    },
    required: ['ip'],
    additionalProperties: false
  },
  outputSchema: {
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      error: { type: 'string' }
    },
    additionalProperties: true
  },
  execute: async (p) => {
    const ip = requireIp(p.ip);
    const password = requireDevPasswordParam(p.password);
    const result = await apiDeleteSideload({ ip, password });
    if (!result || result.success === false) {
      throw new RokuOpError('device_error', (result && result.error) || 'Delete sideload failed.');
    }
    return result;
  }
};

const CREATE_PACKAGE: RokuOp<{ ip: string; password?: string; fileName?: string }, unknown> = {
  id: 'create_package',
  title: 'Create Signed Package',
  description: [
    'Sign the sideloaded Dev App with the device\'s signing key and save the `.pkg` on the user\'s machine, in the Application Packager\'s folder (the last one chosen there, else Downloads). Returns `outFile` and `size`.',
    'The signing password is never an argument: Roku Dev Studio uses the one the user saved for this device\'s key in File → Application Packager (the Remember toggle). Without it, or without a signing key or a sideloaded app, the call fails with `code` `signing_password_missing`, `no_signing_key` or `no_dev_app` and a message to relay to the user.',
    'Dev Password optional when Dev Studio has remembered it for this device. Works for devices on this LAN, through an RDS Relay location and in the Roku Cloud Emulator alike (an older relay server without the developer-web proxy reports that it needs an update).',
    'Mutating but not destructive: a second run with the same name writes `<name> (2).pkg`, never overwrites.'
  ],
  runIn: 'main',
  destructive: false,
  readOnly: false,
  idempotent: false,
  inputSchema: {
    type: 'object',
    properties: {
      ip: { type: 'string' },
      password: {
        type: 'string',
        description: 'Omit if Roku Dev Studio has saved the Dev Password for this device (Remember on the device tab).'
      },
      fileName: {
        type: 'string',
        description: 'Optional. Defaults to `<App Name>_<version>.pkg`. Kept inside the Packager\'s folder; `.pkg` is added when missing.'
      }
    },
    required: ['ip'],
    additionalProperties: false
  },
  outputSchema: {
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      outFile: { type: 'string', description: 'Absolute path of the saved package.' },
      size: { type: 'number', description: 'Bytes written.' },
      error: { type: 'string' },
      code: { type: 'string' }
    },
    additionalProperties: true
  },
  execute: async (p) => {
    requireIp(p.ip);
    // Needs the signing password from the desktop app's secret store: main/mcp-bridge.ts runs this op in-process.
    throw new RokuOpError('unsupported', 'create_package runs only inside Roku Dev Studio.');
  }
};

const SCREENSHOT: RokuOp<
  { ip: string; password?: string; waitAfterTriggerMs?: number; returnImageBase64?: boolean },
  unknown
> = {
  id: 'screenshot',
  title: 'Capture Screenshot',
  description: [
    'Capture a screenshot of the current device screen and return it inline as an MCP image content block (JPEG, base64).',
    'Hosts (Cursor, Claude Desktop, etc.) render this image to the user, so for any human-facing capture **let `returnImageBase64` default to true** (or omit it).',
    'Set `returnImageBase64: false` ONLY for batch / metadata-only flows where no one will view the screenshot; in that case the response is just `{ success, filename, bytes }` and the image will not appear in the chat.',
    'Password is optional when Dev Studio has remembered it for this device.'
  ],
  runIn: 'main',
  // Mutating but not destructive: capturing makes the device write a dev.jpg (an additive
  // temp file), so readOnly stays false — but nothing is removed or overwritten, which is
  // what `destructiveHint` means in MCP. Same axis as keypress / launch_app, and unlike
  // sideload / delete_sideload. Re-capturing just returns the new frame.
  destructive: false,
  readOnly: false,
  idempotent: true,
  inputSchema: {
    type: 'object',
    properties: {
      ip: { type: 'string' },
      password: {
        type: 'string',
        description: 'Omit if Roku Dev Studio has saved the Dev Password for this device (Remember on the device tab).'
      },
      waitAfterTriggerMs: {
        type: 'number',
        description: 'Delay in milliseconds after triggering the capture before reading the image, to let the screen settle after a navigation (default 0). Increase if the screenshot catches a mid-transition frame.'
      },
      returnImageBase64: {
        type: 'boolean',
        description:
          'Default true. Keep true (or omit) for any user-facing capture so the screenshot is rendered inline in the chat. Set false ONLY for batch / metadata-only flows where no one will view the image; when false, the user will see only the JSON metadata and nothing visible.'
      }
    },
    required: ['ip'],
    additionalProperties: false
  },
  outputSchema: {
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      filename: { type: 'string' },
      bytes: { type: 'number' },
      imageMimeType: { type: 'string' },
      imageBase64: { type: 'string' },
      error: { type: 'string' }
    },
    required: ['success'],
    additionalProperties: false
  },
  execute: async (p) => {
    const ip = requireIp(p.ip);
    const password = requireDevPasswordParam(p.password);
    const result = await captureRokuScreenshot({
      ip,
      password,
      waitAfterTriggerMs: p.waitAfterTriggerMs
    });
    if (!result.success) {
      throw new RokuOpError('device_error', result.error || 'Screenshot failed.');
    }
    const buf = (result as { imageBuffer?: Buffer }).imageBuffer;
    if (!buf || !Buffer.isBuffer(buf)) {
      throw new RokuOpError('device_error', 'Screenshot succeeded but no image buffer was returned.');
    }
    const bytes = buf.length;
    const includeImage = p.returnImageBase64 !== false;
    const out: Record<string, unknown> = {
      success: true,
      filename: 'dev.jpg',
      bytes,
      imageMimeType: 'image/jpeg'
    };
    if (includeImage) {
      out.imageBase64 = buf.toString('base64');
    }
    return out;
  }
};

const SCAN_DEVICES: RokuOp<
  { includeSubnetScan?: boolean; timeoutMs?: number },
  { ssdp: unknown[]; subnet: unknown[] }
> = {
  id: 'scan_devices',
  title: 'Scan Network for Roku Devices',
  description: [
    'Discover Roku devices on the local network via SSDP (multicast) and, optionally, a subnet HTTP sweep.',
    'Read-only; does not connect devices — follow up with connect_device to open a tab.',
    'Use this to FIND unknown devices; to list devices Dev Studio already knows (connected / remembered) without a network scan, use list_devices instead.',
    'An empty result with `lanHealth.blocked: true` means this computer is refusing the app local network access (see probe_bridge) — tell the user, do not rescan.'
  ],
  runIn: 'main',
  destructive: false,
  readOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      includeSubnetScan: {
        type: 'boolean',
        description: 'Also sweep the local /24 subnet over HTTP to catch devices that did not answer SSDP multicast (slower, more thorough). Default false.'
      },
      timeoutMs: {
        type: 'number',
        description: 'Overall SSDP discovery window in milliseconds (default 4000). Does not affect the per-host subnet sweep timeout.'
      }
    },
    additionalProperties: false
  },
  outputSchema: {
    type: 'object',
    properties: {
      ssdp: { type: 'array' },
      subnet: { type: 'array' },
      /** Added by the Dev Studio bridge (main/lan-health.ts); absent when the op runs headless (CLI / relay). */
      lanHealth: { type: 'object', additionalProperties: true }
    },
    required: ['ssdp', 'subnet'],
    additionalProperties: false
  },
  execute: async (p) => {
    const timeoutMs = typeof p.timeoutMs === 'number' ? p.timeoutMs : 4000;
    // ssdpDiscover reads `timeout` (overall discovery window); passing `timeoutMs`
    // was a dead option (the knob had no effect). subnetScan reads a *per-host*
    // `requestTimeout` (default 500ms) — deliberately NOT wired to the overall
    // timeoutMs, since applying a multi-second value per host would make a /24 sweep
    // take minutes.
    const ssdp = await ssdpDiscover({ timeout: timeoutMs });
    const subnet = p.includeSubnetScan ? await subnetScan({}) : [];
    return { ssdp, subnet };
  }
};

// =============================================================================
// Ops (renderer-only — declared here so the MCP tool catalog sees them,
// but `execute` throws; transports are expected to route to the renderer)
// =============================================================================

const RALE_COMMAND: RokuOp<
  { device?: string; command: string; args?: Record<string, unknown> },
  unknown
> = {
  id: 'rale_command',
  title: 'RALE Command (full; read + write)',
  description: [
    'Run any built-in RALE command against the active App Connector session — including destructive ones (addRegistryField, removeRegistrySection, clearRegistry, …).',
    'The command catalog (names, argument templates, which ones are destructive) is `raleBuiltins` in the capability bundle (`get_capability_bundle`).',
    'Every call surfaces as a toast in Dev Studio.',
    'Some commands read (getNodeById, getRegistry) and some write; the tool as a whole is not read-only — for a plain read prefer rale_get_node_by_id.'
  ],
  runIn: 'renderer',
  destructive: true,
  readOnly: false,
  inputSchema: {
    type: 'object',
    properties: {
      device: { type: 'string', description: 'Optional target device (IP or serial). Omit to use the focused tab.' },
      command: { type: 'string', description: 'RALE built-in command name exactly as listed in the capability bundle\'s `raleBuiltins` (e.g. "getNodeById", "getRegistry", "clearRegistry").' },
      args: {
        type: 'object',
        additionalProperties: true,
        description: 'Command-specific argument object; the shape depends on `command` (see the `args` template for that entry in the capability bundle\'s `raleBuiltins`). Omit for commands that take none.'
      }
    },
    required: ['command'],
    additionalProperties: false
  },
  outputSchema: PERMISSIVE_OBJECT_OUTPUT_SCHEMA,
  execute: rendererOnlyExecute('rale_command')
};

const APP_CONNECTOR_CONNECT: RokuOp<{ device?: string }, unknown> = {
  id: 'app_connector_connect',
  title: 'App Connector: Connect',
  description: [
    'Open a RALE / App Connector session against the device\'s running Dev App.',
    'Mutates session state (establishes a connection), so it is not read-only; idempotent — reconnecting an open session is a no-op.',
    'You rarely need to call this explicitly: rale_command, app_function, and rale_get_node_by_id auto-connect on demand.',
    'Use it only to pre-warm the session or surface connection errors early.'
  ],
  runIn: 'renderer',
  destructive: false,
  readOnly: false,
  idempotent: true,
  inputSchema: {
    type: 'object',
    properties: {
      device: { type: 'string', description: 'Optional target device (IP or serial). Omit to use the focused Dev Studio tab.' }
    },
    additionalProperties: false
  },
  outputSchema: PERMISSIVE_OBJECT_OUTPUT_SCHEMA,
  execute: rendererOnlyExecute('app_connector_connect')
};

const APP_CONNECTOR_DISCONNECT: RokuOp<{ device?: string }, unknown> = {
  id: 'app_connector_disconnect',
  title: 'App Connector: Disconnect',
  description: [
    'Close the RALE / App Connector session on the targeted device.',
    'Mutates session state (tears down the connection), so it is not read-only; idempotent — closing an already-closed session is a no-op.',
    'Use it to free the session or force a clean reconnect; normal RALE tools do not require you to disconnect between calls.'
  ],
  runIn: 'renderer',
  destructive: false,
  readOnly: false,
  idempotent: true,
  inputSchema: {
    type: 'object',
    properties: {
      device: { type: 'string', description: 'Optional target device (IP or serial). Omit to use the focused Dev Studio tab.' }
    },
    additionalProperties: false
  },
  outputSchema: PERMISSIVE_OBJECT_OUTPUT_SCHEMA,
  execute: rendererOnlyExecute('app_connector_disconnect')
};

const APP_FUNCTION: RokuOp<
  { device?: string; functionName: string; functionParams?: unknown },
  unknown
> = {
  id: 'app_function',
  title: 'App Connector: Call Channel Function',
  description: [
    'Invoke a single function on the sideloaded channel through the App Connector.',
    'Use this for any one-off function call exposed by the channel; only wrap it in an `appFunction` Action Script step when the call is part of a multi-step flow.',
    'The set of available functions is **channel-specific** — every sideloaded app exports its own. **Always call `list_app_connector_functions` first** to discover the exact name and the declared parameter list (`params: [{ name, type }, …]`) for the running channel before calling this tool.',
    '`functionParams` is a **positional array** with one entry per declared parameter, in declaration order. Each entry\'s value matches the declared `type`: `String`/`Integer`/`Boolean`/number types are primitives; `roAssociativeArray` is a JSON object (still wrapped in the outer array slot); `roArray` / `roList` is a JSON array (also wrapped). For a zero-arg function pass `[]`.',
    'A named object (`{ <paramName>: value }`, keyed by names from `list_app_connector_functions`) is accepted for backward compatibility and rewritten to a positional array before the call is sent. Authors should still emit positional form: a typo in a key silently passes `undefined` for that slot.',
    'Auto-connects the App Connector session if needed; surfaces the call as a toast in Dev Studio. Invokes channel code, so it is not read-only and not assumed idempotent — a function may mutate app state.'
  ],
  runIn: 'renderer',
  destructive: true,
  readOnly: false,
  inputSchema: {
    type: 'object',
    properties: {
      device: { type: 'string', description: 'Optional target device (IP or serial). Omit to use the focused tab.' },
      functionName: {
        type: 'string',
        description: 'The channel function name from list_app_connector_functions.'
      },
      functionParams: {
        description:
          'Positional array of values, one per RALE-declared parameter. Use `[]` for zero-arg functions. ' +
          'A named object keyed by RALE param names is also accepted and will be normalized to positional before the call.'
      }
    },
    required: ['functionName'],
    additionalProperties: false
  },
  outputSchema: PERMISSIVE_OBJECT_OUTPUT_SCHEMA,
  execute: rendererOnlyExecute('app_function')
};

const GET_TELNET_LOG: RokuOp<
  { device?: string; afterCursor?: number; maxLines?: number },
  unknown
> = {
  id: 'get_telnet_log',
  title: 'Get Telnet / BrightScript Console Log',
  description: [
    'Read lines from the BrightScript debug console (port 8085) buffer that Dev Studio holds in memory.',
    'Returns `{ lines, cursor, totalLines, connected }`; each line is `{ text, timestamp, at, type }` where `at` is the receive time in ms since epoch (`timestamp` is the Console\'s HH:MM:SS display).',
    'Pass `afterCursor` (the `cursor` from a previous call) to get only new lines — use this for polling. Cursors are absolute line indices since the console connected, so they stay valid when the in-memory scrollback trims or the user clears it.',
    '`tail: N` returns only the newest N lines (ignores `afterCursor`) — the usual first call. `since` / `until` (ms since epoch or ISO 8601) select a time range. `pattern` (case-insensitive regex) returns only matching lines, with `matchCount` and `scannedLines`; the returned `cursor` is where scanning stopped, so keep passing it back to continue.',
    '`maxLines` caps the response (default 200, max 2000) — prefer `tail`, `pattern` or a time range over a big page. Lines reloaded from the on-disk spill have no `at` and are skipped by time-range selection.',
    'Lines only accumulate while the console is **connected**: if `connected` is false call `telnet_connect` first, then re-run this tool.',
    'The Roku 8085 telnet socket only allows one client at a time — `telnet_connect` will close any existing telnet session held by another tool/IDE before attaching.',
    'Read-only — it drains the buffer Dev Studio already holds and never touches the device.'
  ],
  runIn: 'renderer',
  destructive: false,
  readOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      device: { type: 'string', description: 'Optional target device (IP or serial).' },
      afterCursor: {
        type: 'number',
        description: 'Cursor returned by a previous call. Omit (or pass 0) for the oldest lines still in memory.'
      },
      maxLines: {
        type: 'number',
        description: 'Max lines to return (default 200, max 2000).'
      },
      tail: {
        type: 'number',
        minimum: 1,
        description: 'Only the newest N lines (ignores afterCursor). Capped by maxLines.'
      },
      since: {
        type: ['number', 'string'],
        description: 'Only lines received at or after this time: ms since epoch, or an ISO 8601 string (e.g. "2026-11-17T14:03:00Z").'
      },
      until: {
        type: ['number', 'string'],
        description: 'Only lines received at or before this time (same formats as since).'
      },
      pattern: {
        type: 'string',
        description: 'Case-insensitive regular expression; only matching lines are returned (e.g. "ERROR|WARNING", "roUrlEvent").'
      }
    },
    additionalProperties: false
  },
  outputSchema: {
    type: 'object',
    properties: {
      lines: { type: 'array' },
      cursor: { type: 'number' },
      totalLines: { type: 'number' },
      connected: { type: 'boolean' },
      scannedLines: { type: 'number' },
      matchCount: { type: 'number' }
    },
    additionalProperties: true
  },
  execute: rendererOnlyExecute('get_telnet_log')
};

const TELNET_CONNECT: RokuOp<{ device?: string; tailLines?: number }, unknown> = {
  id: 'telnet_connect',
  title: 'Telnet Console: Connect',
  description: [
    'Open the BrightScript debug console (TCP 8085) for the targeted device, exactly as if the user had clicked the Connect button on the Telnet Console tab.',
    'Idempotent: returns `{ connected: true, already: true }` when already attached.',
    'The result also carries the newest buffered lines (`lines`, default the last 50 — set `tailLines`, 0 to skip) with timestamps, plus `cursor` / `totalLines`, so when the console was already connected you see what the app has printed so far without a second call; pass that `cursor` to `get_telnet_log({ afterCursor })` for what follows.',
    'Lines do not accumulate until this is called. After it returns successfully, poll the buffer with `get_telnet_log({ afterCursor })`.',
    'Roku\'s 8085 socket is single-client: connecting here will displace another tool (e.g. an IDE telnet session) that may currently hold it.',
    'Opening the socket is a side effect (displaces other clients), so this is not read-only.'
  ],
  runIn: 'renderer',
  destructive: false,
  readOnly: false,
  idempotent: true,
  inputSchema: {
    type: 'object',
    properties: {
      device: { type: 'string', description: 'Optional target device (IP or serial). Omit to use the focused tab.' },
      tailLines: {
        type: 'number',
        minimum: 0,
        description: 'How many of the newest buffered lines to include in the result (default 50, max 2000; 0 = none).'
      }
    },
    additionalProperties: false
  },
  outputSchema: {
    type: 'object',
    properties: {
      connected: { type: 'boolean' },
      already: { type: 'boolean' },
      lines: { type: 'array' },
      cursor: { type: 'number' },
      totalLines: { type: 'number' },
      error: { type: 'string' }
    },
    additionalProperties: true
  },
  execute: rendererOnlyExecute('telnet_connect')
};

const TELNET_DISCONNECT: RokuOp<{ device?: string }, unknown> = {
  id: 'telnet_disconnect',
  title: 'Telnet Console: Disconnect',
  description: [
    'Close the BrightScript debug console (TCP 8085) for the targeted device, mirroring the Disconnect button.',
    'Idempotent: returns `{ connected: false, already: true }` when no session is open.',
    'Use this to release the 8085 socket so another tool can attach, or to stop log accumulation.',
    'Closing the socket is a side effect, so this is not read-only.'
  ],
  runIn: 'renderer',
  destructive: false,
  readOnly: false,
  idempotent: true,
  inputSchema: {
    type: 'object',
    properties: { device: { type: 'string', description: 'Optional target device (IP or serial). Omit to use the focused tab.' } },
    additionalProperties: false
  },
  outputSchema: {
    type: 'object',
    properties: {
      connected: { type: 'boolean' },
      already: { type: 'boolean' },
      error: { type: 'string' }
    },
    additionalProperties: true
  },
  execute: rendererOnlyExecute('telnet_disconnect')
};

const CONSOLE_MONITOR_FINDINGS: RokuOp<
  {
    device?: string;
    category?: string;
    severity?: string;
    maxLinesPerFinding?: number;
    offset?: number;
    limit?: number;
    sinceCursor?: number;
    includeCrashRaw?: boolean;
  },
  unknown
> = {
  id: 'console_monitor_findings',
  title: 'Console Monitor: Findings',
  description: [
    'Analyze the in-memory debug console (port 8085) buffer and return the recognized ISSUES and CRASHES — the same data the Console Monitor UI shows. Covers BrightScript diagnostics AND the RSG 2.0 / TypeScript ones (Hermes `[TS]:` errors, `tse.*` cues such as a refused `.hbc` launch or a debugger wait timeout, component render errors) and Hermes crashes (with `sourceMapSha`).',
    'Returns `{ connected, scannedLines, totalCaptured, totalIssues, issueTypeCount, byCategory, findings, findingsTotal, offset, limit, crashes }`, where each finding is `{ id, title, category, severity, meaning, cause, fix, docsUrl?, count, lines, linesTruncated? }` and `lines` is that issue\'s unique console lines (most frequent first) with per-line `count` and (when present) `file`/`line`.',
    '`crashes` are Micro Debugger dumps (uncaught runtime errors): each is `{ message, code?, file?, line?, backtrace[], count, exited?, app?, sourceMapSha? }` where `backtrace` is the stack (`{ depth, func, file?, line? }`, innermost first) and `exited` marks a fatal `EXIT_BRIGHTSCRIPT_CRASH`. The raw dump text is omitted unless `includeCrashRaw: true`.',
    'Paging and filtering: `category` / `severity` keep matching findings only; `offset` + `limit` (default 50) page through `findings` (`findingsTotal` is the filtered count); `maxLinesPerFinding` (default 20, max 200) caps `lines` per finding; `sinceCursor` (a `get_telnet_log` cursor) analyses only the lines received after it.',
    'Only Roku-emitted diagnostics (`BRIGHTSCRIPT: ERROR:`/`WARNING:`, rendezvous, FormatJSON, roUrlEvent, `[TS]:`, `tse.*`, …) are recognized — NOT arbitrary app log output.',
    'Data only accumulates while the console is **connected**: if `connected` is false call `telnet_connect` first.',
    'Read-only — it analyzes the buffer Dev Studio already holds and never touches the device.'
  ],
  runIn: 'renderer',
  destructive: false,
  readOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      device: { type: 'string', description: 'Optional target device (IP or serial). Omit to use the focused tab.' },
      category: { type: 'string', description: 'Optional. Only findings in this category (a `byCategory[].category` value).' },
      severity: { type: 'string', description: 'Optional. Only findings with this severity (e.g. "error", "warning").' },
      maxLinesPerFinding: { type: 'number', minimum: 1, maximum: 200, description: 'Max unique console lines per finding (default 20).' },
      offset: { type: 'number', minimum: 0, description: 'Findings page start (default 0).' },
      limit: { type: 'number', minimum: 1, maximum: 200, description: 'Findings page size (default 50).' },
      sinceCursor: { type: 'number', description: 'Optional get_telnet_log cursor: analyse only lines received after it.' },
      includeCrashRaw: { type: 'boolean', description: 'Include each crash\'s raw Micro Debugger dump text (default false).' }
    },
    additionalProperties: false
  },
  outputSchema: {
    type: 'object',
    properties: {
      connected: { type: 'boolean' },
      scannedLines: { type: 'number' },
      totalCaptured: { type: 'number' },
      totalIssues: { type: 'number' },
      issueTypeCount: { type: 'number' },
      byCategory: { type: 'array' },
      findings: { type: 'array' },
      findingsTotal: { type: 'number' },
      offset: { type: 'number' },
      limit: { type: 'number' },
      crashes: { type: 'array' }
    },
    additionalProperties: true
  },
  execute: rendererOnlyExecute('console_monitor_findings')
};

const DEVICE_PERFORMANCE_METRICS: RokuOp<
  { device?: string; charts?: string[]; windowSec?: number; maxSamples?: number; thread?: string },
  unknown
> = {
  id: 'device_performance_metrics',
  title: 'Device Performance Metrics (CPU / Memory / Objects)',
  description: [
    'Time-series Device Performance metrics — the same chanperf/r2d2-bitmaps/app-object-counts data the Remote tab\'s CPU/Memory/BrightScript Objects chart cards poll and plot, returned as compact per-timestamp entries with a decoding `legend`.',
    'Requires "Show Device Performance" to have been turned on for this device tab at some point this session, with the sideloaded Dev channel as the foreground app — if it never was, `devicePerformanceEnabled` is false and `samples` is empty (never an error).',
    '`charts` selects which charts to include (default: cpu, memory, objects) — each requested chart appears as its own key per sample (`c`=cpu, `m`=memory, `o`=objects, `f`=fps, `g`=sgnodes, `r`=registry, `v`=rendezvous, `h`=jsheap, `j`=jscpu, `a`=jsalloc; see `legend`). `sgnodes` also returns the latest Top-10 node types as top-level `sgTop`; `beacons` returns the latest firmware beacons as top-level `beacons` (no per-sample series); `rendezvous`/`beacons` add top-level `tracking`; `jscpu`/`jsalloc` add top-level `jsFunctions` / `jsAllocFunctions` (top functions over the window) and `jsSession` (inspector state).',
    '`windowSec` (default 60) sets how far back from now to report; if the device\'s retained history is shorter, `actualWindowSec`/`sampleCount` reflect what was actually available.',
    'A window whose natural sample count exceeds `maxSamples` (default 120, max 500) is evenly downsampled across the window (not truncated from one end) and `downsampled` is set true.',
    '`cpuProcessSnapshot` (only present when `cpu` is requested) is a single latest-value object (process state, channel uptime, CPU time, cumulative fault counts) — Roku\'s `<proc-stat>` block has no historical series of its own, only the fault-rate numbers inside each cpu sample do.',
    '`threads` (when `objects` is requested) lists the latest per-thread object totals `[{i:id, n:name, c:count, b:bytes}]` — the render thread is `ui:Main`, each Task appears under its node name (Roku OS 14.6+; empty on older firmware). Pass one of those names or ids as `thread` to scope every sample\'s `o` to that thread; `threadFilter.matched` says whether it resolved.',
    'Read-only.'
  ],
  runIn: 'renderer',
  destructive: false,
  readOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      device: { type: 'string', description: 'Optional target device (IP or serial). Omit to use the focused tab.' },
      charts: {
        type: 'array',
        items: { type: 'string', enum: ['cpu', 'memory', 'objects', 'fps', 'sgnodes', 'registry', 'rendezvous', 'beacons', 'jsheap', 'jscpu', 'jsalloc'] },
        description:
          'Which charts to include. Omit (or pass an empty array) for the default three (cpu, memory, objects). The Resource Monitor extras — fps (frame rate), sgnodes (SceneGraph node counts), registry (registry usage), rendezvous (SceneGraph rendezvous; tracked while the card is shown), beacons (firmware app/media beacons) — and the RSG 2.0 Hermes charts — jsheap (JS heap used/total/retained + GC marks), jscpu (JS thread busy/native/host % + top functions by self time), jsalloc (live objects, bytes allocated per poll + top allocating functions) — are opt-in by id. The Hermes charts carry data only while an RSG 2.0 app is in front and the inspector on port 9999 answers.'
      },
      windowSec: {
        type: 'number',
        description:
          'How far back from now to report, in seconds (e.g. 60 for the last minute, 3600 for the last hour). Default 60.'
      },
      maxSamples: {
        type: 'number',
        description:
          'Cap on returned samples; the window is evenly downsampled if it would exceed this. Default 120, hard cap 500.'
      },
      thread: {
        type: 'string',
        description:
          'Scope the `o` (objects) entries to one thread: a thread name from `threads` (e.g. "ui:Main" or a Task node name) or its hex id (unambiguous when two Tasks share a name). Omit for all threads.'
      }
    },
    additionalProperties: false
  },
  outputSchema: {
    type: 'object',
    properties: {
      charts: { type: 'array' },
      devicePerformanceEnabled: { type: 'boolean' },
      requestedWindowSec: { type: 'number' },
      actualWindowSec: { type: 'number' },
      sampleCount: { type: 'number' },
      downsampled: { type: 'boolean' },
      units: { type: 'object' },
      legend: { type: 'object' },
      samples: { type: 'object' },
      cpuProcessSnapshot: { type: 'object' },
      threads: { type: 'array' },
      threadFilter: { type: 'object' }
    },
    additionalProperties: true
  },
  execute: rendererOnlyExecute('device_performance_metrics')
};

// =============================================================================
// Registries
// =============================================================================

const ALL_OPS: ReadonlyArray<RokuOp<Record<string, unknown>, unknown>> = Object.freeze([
  KEYPRESS,
  LAUNCH,
  INPUT_TEXT,
  DEEP_LINK,
  ECP_QUERY,
  ECP_POST,
  TEST_CONNECTION,
  GET_APP_ICON,
  SIDELOAD,
  DELETE_SIDELOAD,
  CREATE_PACKAGE,
  SCREENSHOT,
  SCAN_DEVICES,
  // Renderer-only ops (advertised in the tool catalog; executed via the renderer transport)
  RALE_COMMAND,
  APP_CONNECTOR_CONNECT,
  APP_CONNECTOR_DISCONNECT,
  APP_FUNCTION,
  GET_TELNET_LOG,
  TELNET_CONNECT,
  TELNET_DISCONNECT,
  CONSOLE_MONITOR_FINDINGS,
  DEVICE_PERFORMANCE_METRICS
] as unknown as ReadonlyArray<RokuOp<Record<string, unknown>, unknown>>);

/** Convenience filters. */
const MAIN_OPS: typeof ALL_OPS = Object.freeze(ALL_OPS.filter((op) => op.runIn === 'main'));
const RENDERER_OPS: typeof ALL_OPS = Object.freeze(ALL_OPS.filter((op) => op.runIn === 'renderer'));

/** Lookup by id for transports that dispatch on a route / channel name. */
function findOp(id: string): RokuOp | undefined {
  return ALL_OPS.find((op) => op.id === id);
}

// =============================================================================
// Transport adapters
// =============================================================================

/**
 * Run an op. Handles validation, executor invocation, and error normalization.
 * Transports wrap this with their own (request, response) shape.
 */
async function runOp<P extends Record<string, unknown>, R>(
  op: RokuOp<P, R>,
  params: Partial<P>
): Promise<R> {
  if (op.validate) {
    const issues = op.validate(params);
    if (issues.length > 0) {
      throw new RokuOpError(
        'invalid_arg',
        issues.map((i) => `${i.path}: ${i.message}`).join('; '),
        { details: { issues } }
      );
    }
  }
  try {
    return await op.execute(params as P);
  } catch (e) {
    throw toRokuOpError(e);
  }
}

/**
 * HTTP adapter — Node `http` style. Transports (`mcp-bridge`, remote-server)
 * call this with the body already parsed to JSON.
 */
async function runOpForHttp<P extends Record<string, unknown>, R>(
  op: RokuOp<P, R>,
  body: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  try {
    const params = (body && typeof body === 'object' && !Array.isArray(body)
      ? (body as P)
      : ({} as P));
    const data = await runOp(op, params);
    return {
      status: 200,
      body: data != null && typeof data === 'object' ? (data as Record<string, unknown>) : { result: data }
    };
  } catch (e) {
    const err = toRokuOpError(e);
    return { status: err.toHttpStatus(), body: err.toWire() };
  }
}

// =============================================================================
// Exports
// =============================================================================

module.exports = {
  // Individual ops (for bespoke transports that want direct refs)
  KEYPRESS,
  LAUNCH,
  INPUT_TEXT,
  DEEP_LINK,
  ECP_QUERY,
  ECP_POST,
  TEST_CONNECTION,
  GET_APP_ICON,
  SIDELOAD,
  DELETE_SIDELOAD,
  CREATE_PACKAGE,
  SCREENSHOT,
  SCAN_DEVICES,
  RALE_COMMAND,
  APP_CONNECTOR_CONNECT,
  APP_CONNECTOR_DISCONNECT,
  // Collections
  ALL_OPS,
  MAIN_OPS,
  RENDERER_OPS,
  findOp,
  // Adapters
  runOp,
  runOpForHttp,
  // Argument checks shared with the desktop MCP bridge (it installs through its own per-surface paths)
  resolveSideloadSource,
  requireDevPasswordParam
};

export type { RokuOp, OpRunLocation, JsonSchemaObject, JsonSchemaProperty };
