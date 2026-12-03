/**
 * Canonical catalogs shared between the Action Scripts layer (renderer),
 * the script validator, the MCP server, and the remote-server agent surface.
 *
 * Everything here is pure data — no runtime behaviour — so each consumer can
 * either deep-import in TS/ESM or require this module in CJS without paying
 * for the rest of roku-dev-studio-api.
 *
 * Adding a field to one of these catalogs propagates to every consumer on
 * the next build. This is the explicit anti-drift module.
 */

'use strict';

const {
  RALE_NODE_FIELD_OPERATORS: RALE_NODE_FIELD_OPERATOR_NAMES,
  OPS_NEED_VALUE
} = require('./action-script-node-field-constants');

// =============================================================================
// Action Scripts — step grammar
// =============================================================================

/**
 * Every supported Action Script step type with its required / optional
 * fields, a label, and a human-readable description. Mirrors what the
 * Builder shows and what the executor accepts.
 *
 * To add a new step type:
 *   1. Add the entry below.
 *   2. Teach the validator (`validate-action-script.ts`) what its shape is.
 *   3. Teach the executor to run it.
 *   4. All downstream consumers (MCP tool catalog, Builder dropdown, docs)
 *      pick it up automatically.
 */
const STEP_SCHEMA = Object.freeze({
  query: {
    required: ['endpoint'],
    optional: [],
    label: 'Device Query',
    description:
      'ECP GET (e.g. /query/media-player) or a port-8080 console command as telnet:<command> (telnet:plugins, telnet:free, telnet:logrendezvous on, …)'
  },
  post: {
    required: ['endpoint'],
    optional: [],
    label: 'POST',
    description: 'Run a POST (e.g. sgrendezvous/track)'
  },
  keypress: {
    required: ['key'],
    optional: [],
    label: 'Keypress',
    description: 'Send a remote key (e.g. Home, Select, Back)'
  },
  inputText: {
    required: ['text'],
    optional: [],
    label: 'Send Text',
    description: 'Send text input to the device'
  },
  launch: {
    required: ['appId'],
    optional: ['params'],
    label: 'Launch App',
    description: 'Launch app by ID'
  },
  sideload: {
    required: ['filePath'],
    optional: ['password'],
    label: 'Sideload',
    description: 'Upload and install a channel package'
  },
  deleteSideload: {
    required: [],
    optional: ['password'],
    label: 'Delete Sideload',
    description: 'Remove sideloaded channel'
  },
  appFunction: {
    required: ['functionName', 'functionParams'],
    optional: ['assignToVar'],
    label: 'App Function',
    description:
      'Execute a function via App Connector (RALE). For a one-off call prefer the direct `app_function` tool; only use this step inside a multi-step script. `functionParams` is a positional array with one entry per declared parameter — see `list_app_connector_functions` for the running channel\'s `params[]` shapes.'
  },
  raleCommand: {
    required: ['command', 'args'],
    optional: ['assignToVar'],
    label: 'RALE Command',
    description: 'Run a built-in RALE command (getNodeById, registry, …)'
  },
  screenshot: {
    required: [],
    optional: ['label', 'password', 'waitBeforeMs', 'waitAfterTriggerMs'],
    label: 'Screenshot',
    description: 'Capture screenshot and save to run folder'
  },
  devicePerformance: {
    required: ['chart'],
    optional: ['label'],
    label: 'Device Performance',
    description:
      'Capture charts for the device this script runs on: BrightScript Objects, CPU usage, system memory, or all three.'
  },
  wait: {
    required: [],
    optional: ['condition', 'delayMs', 'timeoutMs', 'pollIntervalMs'],
    label: 'Wait',
    description: 'Fixed delay (ms) or wait until condition (e.g. media-player state)'
  },
  if: {
    required: ['then', 'else'],
    optional: ['condition', 'conditions', 'match'],
    label: 'If',
    description:
      'Conditional branch (requires script version 2): run then or else steps. One `condition`, or `conditions` (non-empty array, same vocabulary) combined by `match`: "all" (default) or "any". Never both.'
  }
} as const);

/** Action Script version strings accepted by the validator. */
const SCRIPT_VERSIONS = Object.freeze(['1', '2'] as const);

/** Step types that write a screenshot / log and therefore need a save folder. */
const SAVE_ACTION_TYPES = Object.freeze(['screenshot'] as const);

/** Step types that require a device developer password. */
const PASSWORD_STEP_TYPES = Object.freeze(['screenshot', 'sideload', 'deleteSideload'] as const);

// =============================================================================
// ECP vocabularies
// =============================================================================

const KEYPRESS_GROUPS = Object.freeze([
  {
    label: 'Navigation & Selection',
    keys: [
      { value: 'Up', label: 'Up ▲' },
      { value: 'Down', label: 'Down ▼' },
      { value: 'Left', label: 'Left ◀' },
      { value: 'Right', label: 'Right ▶' },
      { value: 'Select', label: 'OK' },
      { value: 'Home', label: 'Home ⌂' },
      { value: 'Back', label: 'Back ←' }
    ]
  },
  {
    label: 'Media Playback',
    keys: [
      { value: 'Play', label: 'Play/Pause ⏯' },
      { value: 'InstantReplay', label: 'Instant Replay ↺' },
      { value: 'Fwd', label: 'Fwd ⏭' },
      { value: 'Rev', label: 'Rev ⏮' }
    ]
  }
] as const);

/** Flat list of allowed ECP key values (validator uses this). */
const KEYPRESS_OPTIONS = Object.freeze(
  KEYPRESS_GROUPS.flatMap((g) => g.keys.map((k) => k.value))
);

/**
 * Port-8080 console commands a Device Query step or `ecp_query` may run as `telnet:<command>` — the
 * read-only / toggle subset of the device's own `help` listing (OS 16.1.4). Interactive or
 * state-changing commands (genkey, remove_plugin, press, type, target) stay out on purpose. `shortReply` marks the
 * ones that answer with a prompt or one line, so the Query tab / Remote finish on the prompt instead of waiting out
 * the verbose-command thresholds.
 */
const TELNET_COMMANDS = Object.freeze([
  { command: 'plugins', label: 'Plugins' },
  { command: 'free', label: 'Memory' },
  { command: 'loaded_textures', label: 'Loaded Textures' },
  { command: 'r2d2_bitmaps', label: 'Texture Memory' },
  { command: 'clear_launch_caches', label: 'Clear Launch Caches', shortReply: true },
  { command: 'fps_display 1', label: 'FPS Display: On', shortReply: true },
  { command: 'fps_display 0', label: 'FPS Display: Off', shortReply: true },
  { command: 'logrendezvous on', label: 'Log Rendezvous: On', shortReply: true },
  { command: 'logrendezvous off', label: 'Log Rendezvous: Off', shortReply: true },
  { command: 'sgperf start', label: 'SG Perf: Start' },
  { command: 'sgperf report', label: 'SG Perf: Report' },
  { command: 'sgperf clear', label: 'SG Perf: Clear' },
  { command: 'sgperf stop', label: 'SG Perf: Stop' },
  { command: 'bsprof-resume', label: 'BS Profiler: Resume', shortReply: true },
  { command: 'bsprof-status', label: 'BS Profiler: Status', shortReply: true },
  { command: 'bsprof-pause', label: 'BS Profiler: Pause', shortReply: true }
] as const);

/**
 * `telnet:<command>` (or the legacy `/query/plugins`) → the console command when it is in
 * TELNET_COMMANDS, else null (an ECP path, or a console command scripts may not run).
 */
function telnetCommandForQueryEndpoint(endpoint: unknown): string | null {
  if (typeof endpoint !== 'string') return null;
  const e = endpoint.trim();
  if (e === '/query/plugins') return 'plugins';
  if (!e.startsWith('telnet:')) return null;
  const cmd = e.slice('telnet:'.length).trim().replace(/\s+/g, ' ');
  return TELNET_COMMANDS.some((c) => c.command === cmd) ? cmd : null;
}

/** Pre-populated ECP / console endpoints for the Builder Query picker, grouped by `group`. */
const QUERY_PRESETS = Object.freeze([
  { endpoint: '/query/device-info', label: 'Device Info', group: 'ecp' },
  { endpoint: '/query/apps', label: 'All Apps', group: 'ecp' },
  { endpoint: '/query/active-app', label: 'Active App', group: 'ecp' },
  { endpoint: '/query/media-player', label: 'Media Player', group: 'ecp' },
  { endpoint: '/query/sgnodes/all', label: 'SG Nodes (All)', group: 'ecp' },
  { endpoint: '/query/sgnodes/roots', label: 'SG Nodes (Roots)', group: 'ecp' },
  { endpoint: '/query/app-ui', label: 'App UI Tree', group: 'ecp' },
  { endpoint: '/query/graphics-frame-rate', label: 'Frame Rate', group: 'ecp' },
  { endpoint: '/query/chanperf', label: 'Channel Perf', group: 'ecp' },
  { endpoint: '/query/app-state/dev', label: 'App State', group: 'ecp' },
  { endpoint: '/query/registry/dev', label: 'Registry', group: 'ecp' },
  ...TELNET_COMMANDS.map((c) => ({ endpoint: `telnet:${c.command}`, label: c.label, group: 'console' }))
]);

/** Pre-populated POST endpoints. */
const POST_PRESETS = Object.freeze([
  { endpoint: '/sgrendezvous/track', label: 'SGRendezvous: Track' },
  { endpoint: '/sgrendezvous/untrack', label: 'SGRendezvous: Untrack' },
  { endpoint: '/fwbeacons/track/dev', label: 'FW Beacons: Track (dev)' },
  { endpoint: '/fwbeacons/untrack', label: 'FW Beacons: Untrack' }
] as const);

/** Dev telnet (port 8080) presets of the legacy `systemTelnet` step — same allowlist. */
const SYSTEM_TELNET_PRESETS = Object.freeze(
  TELNET_COMMANDS.map((c) => ({ telnetCommand: c.command, label: c.label }))
);

// =============================================================================
// Condition sources (wait + if)
// =============================================================================

const WAIT_SOURCES = Object.freeze(['media-player', 'rale-node-field', 'app-ui-node'] as const);
const IF_SOURCES = Object.freeze([
  'media-player',
  'active-app',
  'rale-node-field',
  'variables',
  'app-ui-node'
] as const);

/**
 * `app-ui-node` conditions (wait + if) read one attribute of a node in ECP `/query/app-ui` — the rendered
 * SceneGraph tree, available for BrightScript and TypeScript (RSG 2.0) apps alike, no App Connector needed.
 * `exists` / `visible` / `focused` resolve to "true" / "false"; the rest are the attribute text as printed.
 */
const APP_UI_NODE_ATTRIBUTES = Object.freeze([
  { value: 'exists', label: 'Exists' },
  { value: 'visible', label: 'Visible' },
  { value: 'focused', label: 'Focused' },
  { value: 'text', label: 'Text' },
  { value: 'type', label: 'Node Type' },
  { value: 'bounds', label: 'Bounds' },
  { value: 'translation', label: 'Translation' },
  { value: 'uri', label: 'URI' },
  { value: 'color', label: 'Color' },
  { value: 'opacity', label: 'Opacity' },
  { value: 'loadStatus', label: 'Load Status' },
  { value: 'children', label: 'Child Count' }
] as const);

const MEDIA_PLAYER_STATES = Object.freeze([
  { value: 'play', label: 'Play' },
  { value: 'pause', label: 'Pause' },
  { value: 'buffer', label: 'Buffer' },
  { value: 'close', label: 'Close' },
  { value: 'startup', label: 'Startup' },
  { value: 'stop', label: 'Stop' }
] as const);

const ACTIVE_APP_IF_ATTRIBUTES = Object.freeze([
  { value: 'id', label: 'App ID' },
  { value: 'type', label: 'Type (e.g. home, appl)' },
  { value: 'version', label: 'App Version' },
  { value: 'name', label: 'App Name' }
] as const);

/**
 * RALE node-field operators with metadata. The simple string list lives in
 * `action-script-node-field-constants.ts`; this enriches it for agent
 * consumption (description + `requiresValue` per operator).
 */
const NODE_FIELD_OPERATOR_DEFS = Object.freeze(
  (RALE_NODE_FIELD_OPERATOR_NAMES as readonly string[]).map((operator) => ({
    operator,
    requiresValue: (OPS_NEED_VALUE as Set<string>).has(operator),
    description: nodeFieldOperatorDescription(operator)
  }))
);

function nodeFieldOperatorDescription(op: string): string {
  switch (op) {
    case 'is':
      return 'actual === expected (after optional case folding)';
    case 'isNot':
      return 'actual !== expected';
    case 'hasAnyValue':
      return 'Field exists and is not empty';
    case 'hasNoValue':
      return 'Missing node, missing field, or empty';
    case 'contains':
      return 'actual includes value as substring';
    case 'doesNotContain':
      return 'opposite of contains';
    case 'beginsWith':
      return 'actual starts with value';
    case 'endsWith':
      return 'actual ends with value';
    default:
      return op;
  }
}

// =============================================================================
// Device performance
// =============================================================================

const DEVICE_PERFORMANCE_CHART_IDS = Object.freeze([
  'objects',
  'cpu',
  'memory',
  'fps',
  'sgnodes',
  'registry',
  'rendezvous',
  'beacons',
  'jsheap',
  'jscpu',
  'jsalloc',
  'aboveAll'
] as const);

// =============================================================================
// RALE built-ins — agent-friendly normalized catalog
// =============================================================================

/**
 * Normalized catalog of RALE built-in commands, stripped of inspector UI
 * concerns (registryUi hints, display labels mixed into params). This is
 * what the MCP server / remote-server agents see. The inspector's own
 * richer shape stays in `components/inspector/rale-builtins.ts`.
 */
const RALE_BUILTINS = Object.freeze([
  {
    command: 'getNodeById',
    label: 'Get Node by ID',
    destructive: false,
    args: [
      { name: 'path', type: 'array<string|number>', required: true, description: 'Scene path; [] for root' },
      { name: 'id', type: 'string', required: true, description: 'Node id to look up' }
    ]
  },
  {
    command: 'getNodeByName',
    label: 'Get Node by Name (subtype / component class)',
    destructive: false,
    args: [
      { name: 'path', type: 'array<string|number>', required: true },
      { name: 'name', type: 'string', required: true }
    ]
  },
  {
    command: 'getRegistrySections',
    label: 'List Registry Sections',
    destructive: false,
    args: []
  },
  {
    command: 'addRegistrySection',
    label: 'Add Registry Section',
    destructive: true,
    args: [
      { name: 'name', type: 'string', required: true },
      { name: 'section', type: 'object<string,string>', required: true }
    ]
  },
  {
    command: 'removeRegistrySection',
    label: 'Remove Registry Section',
    destructive: true,
    args: [{ name: 'name', type: 'string', required: true }]
  },
  {
    command: 'addRegistryField',
    label: 'Add Registry Field',
    destructive: true,
    args: [
      { name: 'sectionName', type: 'string', required: true },
      { name: 'key', type: 'string', required: true },
      { name: 'value', type: 'string', required: false }
    ]
  },
  {
    command: 'removeRegistryField',
    label: 'Remove Registry Field',
    destructive: true,
    args: [
      { name: 'sectionName', type: 'string', required: true },
      { name: 'key', type: 'string', required: true }
    ]
  },
  {
    command: 'editRegistryField',
    label: 'Edit Registry Field',
    destructive: true,
    args: [
      { name: 'sectionName', type: 'string', required: true },
      { name: 'key', type: 'string', required: true },
      { name: 'newKey', type: 'string', required: true },
      { name: 'newValue', type: 'string', required: false }
    ]
  },
  {
    command: 'clearRegistry',
    label: 'Clear Registry',
    destructive: true,
    args: []
  }
] as const);

/** Set of RALE command names considered read-only — safe for agents to run without extra consent. */
const RALE_READ_ONLY_COMMANDS = Object.freeze(
  new Set(RALE_BUILTINS.filter((b) => !b.destructive).map((b) => b.command))
);

// =============================================================================
// Authoring rules for AI agents
// =============================================================================

const AUTHORING_RULES = Object.freeze([
  {
    id: 'version-2-for-if',
    rule: 'Use script version "2" whenever the script contains an `if` step. Use "1" otherwise.',
    rationale: 'Version 1 has no `if`; the executor rejects it.'
  },
  {
    id: 'no-passwords-in-json',
    rule:
      'Never emit literal devPassword / password values in generated scripts. Leave the field absent — the user will fill it in Builder before running.',
    rationale: 'Generated scripts are reviewed by humans; secrets must not flow through prompts/transports.'
  },
  {
    id: 'prefer-wait-over-delay',
    rule: 'Prefer `wait` with a `condition` over a fixed `delayMs`.',
    rationale: 'Conditions make scripts deterministic across devices; fixed delays are flaky.'
  },
  {
    id: 'screenshot-after-repro',
    rule: 'Add a `screenshot` step right after the claimed repro point in a bug ticket.',
    rationale: 'Provides evidence next to the action; cheap and high-value.'
  },
  {
    id: 'rale-step-needs-app-connector',
    rule:
      '`raleCommand` and `wait` / `if` with source `rale-node-field` require App Connector (RALE) to be connected on the device at run time.',
    rationale: 'These steps fail without a live RALE session.'
  },
  {
    id: 'app-function-needs-app-connector',
    rule:
      '`appFunction` requires the channel to advertise that name through `getExternalControlFunctions`.',
    rationale:
      'If the function is not in `list_app_connector_functions`, the executor will fail. Use the live tool to confirm names.'
  },
  {
    id: 'app-function-params-are-positional',
    rule:
      '`functionParams` is a positional array — one entry per declared parameter, in declaration order. For a single-`roAssociativeArray` param, wrap the payload (`functionParams: [ { …fields… } ]`); for zero args use `[]`. Prefer the `app_function` direct tool over an `appFunction` script step for one-off calls.',
    rationale:
      'A non-array `functionParams` is a different shape than the channel reads, so the call silently no-ops at runtime. Validation and the runtime tolerate a named object keyed by the declared param names and rewrite it to a positional array, but the rewrite relies on each key exactly matching a declared param name — a typo silently passes `undefined` for that slot. Author positional from the start.'
  }
] as const);

// =============================================================================
// Exports (CJS to match the rest of roku-dev-studio-api's lib/ convention)
// =============================================================================

module.exports = {
  STEP_SCHEMA,
  SCRIPT_VERSIONS,
  SAVE_ACTION_TYPES,
  PASSWORD_STEP_TYPES,
  KEYPRESS_GROUPS,
  KEYPRESS_OPTIONS,
  QUERY_PRESETS,
  POST_PRESETS,
  SYSTEM_TELNET_PRESETS,
  TELNET_COMMANDS,
  telnetCommandForQueryEndpoint,
  WAIT_SOURCES,
  IF_SOURCES,
  APP_UI_NODE_ATTRIBUTES,
  MEDIA_PLAYER_STATES,
  ACTIVE_APP_IF_ATTRIBUTES,
  NODE_FIELD_OPERATOR_DEFS,
  DEVICE_PERFORMANCE_CHART_IDS,
  RALE_BUILTINS,
  RALE_READ_ONLY_COMMANDS,
  AUTHORING_RULES
};
