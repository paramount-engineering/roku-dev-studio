/**
 * MCP Resources — lazily-loaded docs that keep the initial `tools/list` small.
 *
 * Hosts advertise the (name, URI, description, mimeType) list cheaply at
 * connect time; bodies are only fetched when the user or agent explicitly
 * reads a resource. This is where the agent-facing "skill" content lives.
 */

import { ACTION_SCRIPT_AGENT_CONTRACT } from './agent-contract.js';
import QUICK_START_MD from './prose/quick-start.md';
import TOOL_REQUESTS_GUIDE_MD from './prose/tool-requests-guide.md';
import { renderTemplate } from './prompts.js';
import { SKILLS, skillForResourceUri, skillResourceUri } from './skills.js';
import { ADD_CONTEXT_RESULT_CODES, REQUEST_TOOL_RESULT_CODES, TOOL_REQUEST_TOOL_NAMES } from './tool-requests.js';
import {
  TOOL_REQUEST_CATEGORIES,
  TOOL_REQUEST_EFFICIENCY_IMPACTS,
  TOOL_REQUEST_IMPACTS,
  TOOL_REQUEST_INPUT_TYPES,
  TOOL_REQUEST_LIMITS,
  TOOL_REQUEST_RATE_LIMITS
} from '../../../apps/roku-dev-studio/shared/tool-requests-types.js';

const catalogs = require('roku-dev-studio-api/lib/catalogs') as {
  STEP_SCHEMA: Record<
    string,
    { required: readonly string[]; optional: readonly string[]; label: string; description: string }
  >;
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

const operations = require('roku-dev-studio-api/lib/operations') as {
  ALL_OPS: ReadonlyArray<{ id: string; title: string; runIn: 'main' | 'renderer'; destructive: boolean }>;
};

export type ResourceDescriptor = {
  uri: string;
  name: string;
  title?: string;
  description: string;
  mimeType: 'text/markdown' | 'application/json';
};

export type ResourceContent =
  | { uri: string; mimeType: 'text/markdown'; text: string }
  | { uri: string; mimeType: 'application/json'; text: string };

const TOOL_REQUESTS_GUIDE_URI = 'roku-dev-studio://tool-requests-guide.md';

const RESOURCES: ResourceDescriptor[] = [
  {
    uri: 'roku-dev-studio://quick-start.md',
    name: 'quick-start',
    title: 'Roku Dev Studio MCP — Quick Start',
    description:
      'One-page primer: bridge probe, capability loading, device selection, and the validate → send workflow. Read first.',
    mimeType: 'text/markdown'
  },
  {
    uri: 'roku-dev-studio://action-script-contract.md',
    name: 'action-script-contract',
    title: 'Action Script JSON contract',
    description:
      'Canonical shape for validate_script / send_script_to_builder inputs (root, appFunction params, wait / if conditions).',
    mimeType: 'text/markdown'
  },
  {
    uri: 'roku-dev-studio://capability-bundle.json',
    name: 'capability-bundle',
    title: 'Static capability bundle',
    description:
      'Every static catalog the agent needs in one JSON: actions, presets, vocabularies, RALE built-ins, authoring rules, op directory, and the agent contract.',
    mimeType: 'application/json'
  },
  {
    uri: 'roku-dev-studio://authoring-rules.json',
    name: 'authoring-rules',
    title: 'Hard authoring rules',
    description:
      'Constraints the agent must obey when generating Action Scripts (version, password handling, wait vs delay, …).',
    mimeType: 'application/json'
  },
  {
    uri: TOOL_REQUESTS_GUIDE_URI,
    name: 'tool-requests-guide',
    title: 'Tool Requests — agent guide',
    description:
      'How to propose a missing tool with request_tool: full field schema and limits, good vs bad wording, token-efficiency guidance, every status and result code, privacy rules.',
    mimeType: 'text/markdown'
  },
  // The Agent Skills from <repo>/skills/, same text as the `get_skill` tool (see skills.ts).
  ...SKILLS.map((s): ResourceDescriptor => ({
    uri: skillResourceUri(s.name),
    name: s.name,
    title: `Agent Skill — ${s.name} (r${s.revision})`,
    description: s.description,
    mimeType: 'text/markdown'
  }))
];

/** The guide's numeric limits are rendered from the shared contract so the prose cannot drift. */
function buildToolRequestsGuide(): string {
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...TOOL_REQUEST_LIMITS, ...TOOL_REQUEST_RATE_LIMITS })) vars[k] = String(v);
  // Enum lists too, so the prose cannot drift from the schema.
  const code = (list: ReadonlyArray<string>): string => list.map((v) => `\`${v}\``).join(', ');
  vars.categories = code(TOOL_REQUEST_CATEGORIES);
  vars.impacts = code(TOOL_REQUEST_IMPACTS);
  vars.efficiencyImpacts = code(TOOL_REQUEST_EFFICIENCY_IMPACTS);
  vars.inputTypes = code(TOOL_REQUEST_INPUT_TYPES);
  return renderTemplate(TOOL_REQUESTS_GUIDE_MD, vars);
}

/**
 * Single source of truth for the capability bundle object. Both the
 * `get_capability_bundle` tool and the `capability-bundle.json` resource call
 * this so they can never drift apart.
 */
export function buildCapabilityBundle(): object {
  return {
    schemaVersion: 3,
    actionScriptAgentContract: ACTION_SCRIPT_AGENT_CONTRACT,
    scriptVersions: catalogs.SCRIPT_VERSIONS,
    actions: Object.keys(catalogs.STEP_SCHEMA).map((type) => ({
      type,
      ...catalogs.STEP_SCHEMA[type]
    })),
    keypress: { groups: catalogs.KEYPRESS_GROUPS, all: catalogs.KEYPRESS_OPTIONS },
    presets: { query: catalogs.QUERY_PRESETS, post: catalogs.POST_PRESETS },
    conditions: {
      waitSources: catalogs.WAIT_SOURCES,
      ifSources: catalogs.IF_SOURCES,
      mediaPlayerStates: catalogs.MEDIA_PLAYER_STATES,
      activeAppAttributes: catalogs.ACTIVE_APP_IF_ATTRIBUTES,
      appUiNodeAttributes: catalogs.APP_UI_NODE_ATTRIBUTES,
      raleNodeFieldOperators: catalogs.NODE_FIELD_OPERATOR_DEFS
    },
    devicePerformanceCharts: catalogs.DEVICE_PERFORMANCE_CHART_IDS,
    raleBuiltins: catalogs.RALE_BUILTINS,
    authoringRules: catalogs.AUTHORING_RULES,
    // Agent Tool Requests (design 8.4 layer 4) — the full guide is the resource below.
    toolRequests: {
      tools: [...TOOL_REQUEST_TOOL_NAMES],
      whenToUse:
        'Optional and rare. Only at the end of your task (or when stuck), and only when a tool Roku Dev Studio lacks blocked you or forced a long workaround, or one new tool would have significantly reduced your token use. Call list_tool_requests first; use add_tool_request_context for a gap already filed; call request_tool once per gap and at most twice per session. Requests are published publicly after the user reviews them: describe the tool, not the project, with placeholders such as <component> for every project-specific name.',
      resultCodes: { request_tool: REQUEST_TOOL_RESULT_CODES, add_tool_request_context: ADD_CONTEXT_RESULT_CODES },
      limits: { ...TOOL_REQUEST_RATE_LIMITS },
      resource: TOOL_REQUESTS_GUIDE_URI
    },
    ops: operations.ALL_OPS.map((op) => ({
      id: op.id,
      title: op.title,
      runIn: op.runIn,
      destructive: op.destructive
    }))
  };
}

function buildCapabilityBundleJson(): string {
  return JSON.stringify(buildCapabilityBundle(), null, 2);
}

export function listResources(): ResourceDescriptor[] {
  return RESOURCES;
}

export function readResource(uri: string): ResourceContent | null {
  const skill = skillForResourceUri(uri);
  if (skill) return { uri, mimeType: 'text/markdown', text: skill.markdown };
  switch (uri) {
    case 'roku-dev-studio://quick-start.md':
      return { uri, mimeType: 'text/markdown', text: QUICK_START_MD };
    case 'roku-dev-studio://action-script-contract.md':
      return { uri, mimeType: 'text/markdown', text: ACTION_SCRIPT_AGENT_CONTRACT };
    case 'roku-dev-studio://capability-bundle.json':
      return { uri, mimeType: 'application/json', text: buildCapabilityBundleJson() };
    case 'roku-dev-studio://authoring-rules.json':
      return {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify({ rules: catalogs.AUTHORING_RULES }, null, 2)
      };
    case TOOL_REQUESTS_GUIDE_URI:
      return { uri, mimeType: 'text/markdown', text: buildToolRequestsGuide() };
    default:
      return null;
  }
}
