/**
 * Contract test for the Agent Tool Requests MCP surface (design section 16, "MCP contract tests").
 * Boots the REAL built server (dist/index.cjs) against a fake bridge on 127.0.0.1 and asserts the
 * wire behaviour main/mcp-bridge.ts's /tool-requests/* routes depend on:
 *
 *   - initialize: clientInfo captured; instructions carry the tool-requests block when
 *     /tool-requests/status says enabled or is unknown, and omit it when it says disabled
 *   - tools/list: the three tools, complete annotations, schemas matching the shared contract
 *   - tools/call: bodies forward agent_client / session_id (stable per process) / known_tools /
 *     raw input; result codes map onto isError; the "unsupported operation" hint appears only for
 *     unsupported-operation errors and never once the feature is known to be off
 *
 *   npm run build && npm run verify:tool-requests-contract
 */
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  TOOL_REQUEST_CATEGORIES,
  TOOL_REQUEST_EFFICIENCY_IMPACTS,
  TOOL_REQUEST_IMPACTS,
  TOOL_REQUEST_INPUT_TYPES,
  TOOL_REQUEST_LIMITS,
  TOOL_REQUEST_TOOL_NAMES
} from '../../../apps/roku-dev-studio/shared/tool-requests-types.js';
import { TOOL_EXAMPLES } from '../src/tool-examples.js';

const DIST = path.resolve(__dirname, '../dist/index.cjs');
const TOKEN = 'contract-test-token';
const HINT = 'If this missing capability is blocking you, you can propose it with `request_tool`.';
const INSTRUCTIONS_MARKER = 'Roku Dev Studio can receive requests for new tools.';
const BASE_MARKER = 'Call `probe_bridge` before any live tool';
const TOOL_NAMES: string[] = [...TOOL_REQUEST_TOOL_NAMES];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

if (!fs.existsSync(DIST)) throw new Error(`[verify] ${DIST} missing — run npm run build first`);

// ─── Fake bridge ─────────────────────────────────────────────────────────────
type Recorded = { method: string; path: string; body: any; auth: string | undefined };
const recorded: Recorded[] = [];
const fake = { enabled: true, statusRoute: true, nextRequestResult: {} as unknown };
const LIST_ENTRY = {
  id: 'tr_01', proposed_name: 'assert_request_status', summary: 'Assert a captured request status',
  state: 'new', issue_status: null, reports_count: 1
};
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const body = raw ? JSON.parse(raw) : undefined;
    const url = req.url ?? '';
    const method = req.method ?? '';
    recorded.push({ method, path: url, body, auth: req.headers.authorization });
    const send = (status: number, payload: unknown): void => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(payload));
    };
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { error: 'Unauthorized' });
    if (method === 'GET' && url === '/tool-requests/status') {
      return fake.statusRoute ? send(200, { enabled: fake.enabled }) : send(404, { error: 'not found' });
    }
    if (method === 'POST' && url === '/tool-requests/list') return send(200, { requests: [LIST_ENTRY] });
    if (method === 'POST' && url === '/tool-requests/request') return send(200, fake.nextRequestResult);
    if (method === 'POST' && url === '/tool-requests/context') return send(200, { result: 'updated', id: body.id, reports_count: 2 });
    // Real wording from main/mcp-bridge.ts runOpForRce (HTTP 501) — an unsupported operation.
    if (method === 'POST' && url === '/op/sideload') {
      return send(501, {
        error: '"sideload" is not yet supported for RCE devices via MCP. Use Roku Dev Studio\'s Sideload Relay or the Dev App tab instead.',
        code: 'unsupported'
      });
    }
    // An ordinary failure (device unreachable) — must NOT get the hint.
    if (method === 'POST' && url === '/op/keypress') {
      return send(502, { error: 'ECP request failed: connect ECONNREFUSED 192.168.1.137:8060', code: 'device_unreachable' });
    }
    send(404, { error: `no fake route for ${method} ${url}` });
  });
});
const lastRecorded = (p: string): Recorded => {
  const hit = [...recorded].reverse().find((r) => r.path === p);
  if (!hit) throw new Error(`fake bridge never received ${p}`);
  return hit;
};

// ─── Minimal line-delimited JSON-RPC client over the child's stdio ──────────
class McpClient {
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private buf = '';
  readonly stderr: string[] = [];
  constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8');
    child.stdout!.on('data', (chunk: string) => {
      this.buf += chunk;
      let nl = this.buf.indexOf('\n');
      while (nl !== -1) {
        const line = this.buf.slice(0, nl).trim();
        this.buf = this.buf.slice(nl + 1);
        nl = this.buf.indexOf('\n');
        if (!line) continue;
        const msg = JSON.parse(line);
        const p = typeof msg.id === 'number' ? this.pending.get(msg.id) : undefined;
        if (!p) continue;
        this.pending.delete(msg.id);
        msg.error ? p.reject(new Error(`JSON-RPC error ${msg.error.code}: ${msg.error.message}`)) : p.resolve(msg.result);
      }
    });
    child.stderr!.setEncoding('utf8');
    child.stderr!.on('data', (c: string) => this.stderr.push(c));
  }
  request(method: string, params: Record<string, unknown> = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), 10_000);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(t); resolve(v); },
        reject: (e) => { clearTimeout(t); reject(e); }
      });
      this.child.stdin!.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }
  notify(method: string): void {
    this.child.stdin!.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n');
  }
  call(name: string, args: Record<string, unknown>): Promise<any> {
    return this.request('tools/call', { name, arguments: args });
  }
  async close(): Promise<void> {
    const exited = new Promise<void>((resolve) => this.child.once('exit', () => resolve()));
    this.child.stdin!.end();
    await Promise.race([exited, new Promise<void>((r) => setTimeout(r, 3000))]);
    if (this.child.exitCode === null) this.child.kill();
  }
}

function startServer(descriptorPath: string): McpClient {
  const child = spawn(process.execPath, [DIST], {
    env: { ...process.env, RDS_MCP_BRIDGE_FILE: descriptorPath },
    stdio: ['pipe', 'pipe', 'pipe']
  });
  return new McpClient(child);
}

let checks = 0;
function check(label: string, fn: () => void): void {
  fn();
  checks++;
  console.log(`  ok  ${label}`);
}

/** The shipped canonical example doubles as the fixture — the fake bridge echoes whatever is sent. */
const REQUEST_ARGS = TOOL_EXAMPLES.request_tool;

async function main(): Promise<void> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rds-mcp-contract-'));
  const descriptorPath = path.join(tmpDir, 'mcp-bridge.json');
  fs.writeFileSync(descriptorPath, JSON.stringify({ port, token: TOKEN, pid: process.pid, startedAt: new Date().toISOString() }));

  let sessionIdRunA = '';

  // ── Run A: feature enabled ──────────────────────────────────────────────
  console.log('run A — status enabled');
  {
    fake.enabled = true;
    const c = startServer(descriptorPath);
    try {
      const init = await c.request('initialize', {
        protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test-client', version: '1.2.3' }
      });
      c.notify('notifications/initialized');
      check('initialize probed GET /tool-requests/status with the bearer token', () => {
        const probe = lastRecorded('/tool-requests/status');
        assert.equal(probe.method, 'GET');
        assert.equal(probe.auth, `Bearer ${TOKEN}`);
      });
      check('instructions = base block + tool-requests block when enabled', () => {
        assert.ok(init.instructions.includes(BASE_MARKER));
        assert.ok(init.instructions.includes(INSTRUCTIONS_MARKER));
        assert.ok(init.instructions.indexOf(BASE_MARKER) < init.instructions.indexOf(INSTRUCTIONS_MARKER));
        assert.ok(init.instructions.includes('once per gap and at most twice per session'));
      });
      check('capabilities keep tools.listChanged false (tools stay static; they answer disabled themselves)', () => {
        assert.equal(init.capabilities.tools.listChanged, false);
      });

      const { tools } = await c.request('tools/list');
      const byName = new Map<string, any>(tools.map((t: any) => [t.name, t]));
      check('tools/list contains the three tools, last in the catalog', () => {
        for (const n of TOOL_NAMES) assert.ok(byName.has(n), `missing ${n}`);
        assert.deepEqual(tools.slice(-3).map((t: any) => t.name), TOOL_NAMES);
      });
      check('annotations: all four hints explicit with the design values', () => {
        assert.deepEqual(byName.get('list_tool_requests').annotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true });
        for (const n of ['request_tool', 'add_tool_request_context']) {
          assert.deepEqual(byName.get(n).annotations, { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true });
        }
      });
      check('list_tool_requests schema matches design 8.1', () => {
        const s = byName.get('list_tool_requests').inputSchema;
        assert.deepEqual(Object.keys(s.properties).sort(), ['category', 'include_archived', 'query']);
        assert.deepEqual(s.properties.category.enum, [...TOOL_REQUEST_CATEGORIES]);
        assert.equal(s.properties.include_archived.default, false);
        assert.equal(s.properties.query.maxLength, TOOL_REQUEST_LIMITS.listQuery);
        assert.equal(s.required, undefined);
      });
      check('request_tool schema: required set, limits from TOOL_REQUEST_LIMITS, enums, default, no extras', () => {
        const s = byName.get('request_tool').inputSchema;
        assert.deepEqual(s.required, ['proposed_name', 'summary', 'problem', 'why_insufficient', 'expected_output', 'example_call', 'category', 'impact']);
        assert.equal(s.additionalProperties, false);
        const p = s.properties;
        const limits: Array<[string, number]> = [
          ['proposed_name', TOOL_REQUEST_LIMITS.proposedName], ['summary', TOOL_REQUEST_LIMITS.summary],
          ['problem', TOOL_REQUEST_LIMITS.problem], ['why_insufficient', TOOL_REQUEST_LIMITS.whyInsufficient],
          ['workaround_used', TOOL_REQUEST_LIMITS.workaroundUsed], ['expected_output', TOOL_REQUEST_LIMITS.expectedOutput],
          ['example_call', TOOL_REQUEST_LIMITS.exampleCall], ['efficiency_note', TOOL_REQUEST_LIMITS.efficiencyNote],
          ['reported_model', TOOL_REQUEST_LIMITS.reportedModel]
        ];
        for (const [k, n] of limits) assert.equal(p[k].maxLength, n, `${k}.maxLength`);
        assert.equal(p.existing_tools_considered.maxItems, TOOL_REQUEST_LIMITS.existingToolsConsidered);
        assert.equal(p.proposed_inputs.maxItems, TOOL_REQUEST_LIMITS.proposedInputs);
        assert.deepEqual(p.proposed_inputs.items.properties.type.enum, [...TOOL_REQUEST_INPUT_TYPES]);
        assert.equal(p.proposed_inputs.items.properties.name.maxLength, TOOL_REQUEST_LIMITS.inputName);
        assert.equal(p.proposed_inputs.items.properties.description.maxLength, TOOL_REQUEST_LIMITS.inputDescription);
        assert.deepEqual(p.impact.enum, [...TOOL_REQUEST_IMPACTS]);
        assert.deepEqual(p.efficiency_impact.enum, [...TOOL_REQUEST_EFFICIENCY_IMPACTS]);
        assert.equal(p.efficiency_impact.default, 'none');
        // Design 5: "300 chars or null" / "200 chars or null" — an explicit null must validate.
        assert.deepEqual(p.workaround_used.type, ['string', 'null']);
        assert.deepEqual(p.efficiency_note.type, ['string', 'null']);
        assert.equal(p.problem.type, 'string');
      });
      check('add_tool_request_context schema matches design 8.3', () => {
        const s = byName.get('add_tool_request_context').inputSchema;
        assert.deepEqual(s.required, ['id', 'note']);
        assert.deepEqual(Object.keys(s.properties).sort(), ['id', 'note', 'reported_model']);
        assert.equal(s.properties.note.maxLength, TOOL_REQUEST_LIMITS.contextNote);
        assert.equal(s.properties.reported_model.maxLength, TOOL_REQUEST_LIMITS.reportedModel);
      });

      const { resources } = await c.request('resources/list');
      const guideUri = 'roku-dev-studio://tool-requests-guide.md';
      check('resources/list advertises the tool-requests guide', () => {
        assert.ok(resources.some((r: any) => r.uri === guideUri && r.mimeType === 'text/markdown'));
      });
      const guide = (await c.request('resources/read', { uri: guideUri })).contents[0].text;
      check('guide renders every {{limit}} placeholder from the shared contract', () => {
        assert.ok(!guide.includes('{{'), 'unrendered placeholder left in the guide');
        assert.ok(guide.includes(`${TOOL_REQUEST_LIMITS.summary} chars`));
        assert.ok(guide.includes(`up to ${TOOL_REQUEST_LIMITS.proposedInputs} entries`));
      });
      const bundle = (await c.call('get_capability_bundle', {})).structuredContent;
      check('capability bundle has the toolRequests section (schemaVersion bumped)', () => {
        assert.equal(bundle.schemaVersion, 3);
        assert.deepEqual(bundle.toolRequests.tools, TOOL_NAMES);
        assert.equal(bundle.toolRequests.resource, guideUri);
        assert.ok(bundle.toolRequests.resultCodes.request_tool.includes('duplicate_of'));
        assert.ok(bundle.toolRequests.resultCodes.add_tool_request_context.includes('not_found'));
        assert.ok(bundle.toolRequests.resultCodes.add_tool_request_context.includes('invalid_field'));
      });

      fake.nextRequestResult = { result: 'created', id: 'tr_01', next_step: 'Tell the user.' };
      const created = await c.call('request_tool', REQUEST_ARGS);
      check('request_tool forwards agent_client, session_id, known_tools, raw input', () => {
        const body = lastRecorded('/tool-requests/request').body;
        assert.deepEqual(body.agent_client, { name: 'test-client', version: '1.2.3' });
        assert.match(body.session_id, UUID_RE);
        sessionIdRunA = body.session_id;
        assert.ok(Array.isArray(body.known_tools) && body.known_tools.length > 40, 'known_tools non-empty');
        for (const t of body.known_tools) {
          assert.equal(typeof t.name, 'string');
          assert.equal(typeof t.description, 'string');
          assert.ok(t.description.length > 0, `${t.name} description joined`);
        }
        const names = body.known_tools.map((t: any) => t.name);
        assert.ok(names.includes('keypress') && names.includes('request_tool'));
        assert.deepEqual(body.input, REQUEST_ARGS);
      });
      check('created → not an error, body as structuredContent', () => {
        assert.equal(created.isError, undefined);
        assert.equal(created.structuredContent.result, 'created');
      });

      fake.nextRequestResult = { result: 'duplicate_of', matches: [], issue_draft: { title: 't', body: 'b', url: 'u', body_in_url: true }, next_step: 'Ask the user.' };
      const dup = await c.call('request_tool', REQUEST_ARGS);
      check('duplicate_of → not an error', () => {
        assert.equal(dup.isError, undefined);
        assert.equal(dup.structuredContent.result, 'duplicate_of');
      });

      fake.nextRequestResult = { result: 'rejected_sensitive', field: 'problem', reason: 'problem contains a URL. Describe it generically (use <endpoint>).' };
      const rejected = await c.call('request_tool', REQUEST_ARGS);
      check('rejected_sensitive → isError with field + reason in text and body as structuredContent', () => {
        assert.equal(rejected.isError, true);
        assert.ok(rejected.content[0].text.includes('rejected_sensitive'));
        assert.ok(rejected.content[0].text.includes('problem contains a URL'));
        assert.equal(rejected.structuredContent.field, 'problem');
      });

      const listArgs = { category: 'network', include_archived: true, query: 'status' };
      const listed = await c.call('list_tool_requests', listArgs);
      check('list_tool_requests forwards filter + known_tool_names + same session_id', () => {
        const body = lastRecorded('/tool-requests/list').body;
        assert.deepEqual(body.filter, listArgs);
        assert.ok(body.known_tool_names.includes('keypress') && body.known_tool_names.includes('list_tool_requests'));
        assert.equal(body.session_id, sessionIdRunA);
        assert.deepEqual(body.agent_client, { name: 'test-client', version: '1.2.3' });
        assert.equal(listed.isError, undefined);
        assert.equal(listed.structuredContent.requests[0].id, LIST_ENTRY.id);
      });

      const ctxArgs = { id: 'tr_01', note: 'Hit the same gap again with <endpoint>.', reported_model: 'test-model' };
      const ctx = await c.call('add_tool_request_context', ctxArgs);
      check('add_tool_request_context forwards id/note/reported_model + context; updated → not an error', () => {
        const body = lastRecorded('/tool-requests/context').body;
        assert.equal(body.id, 'tr_01');
        assert.equal(body.note, ctxArgs.note);
        assert.equal(body.reported_model, 'test-model');
        assert.equal(body.session_id, sessionIdRunA);
        assert.deepEqual(body.agent_client, { name: 'test-client', version: '1.2.3' });
        assert.equal(ctx.isError, undefined);
        assert.equal(ctx.structuredContent.result, 'updated');
      });

      const unsupported = await c.call('sideload', { filePath: '/tmp/channel.zip', device: 'RCE1234' });
      check('unsupported-operation error carries the request_tool hint', () => {
        assert.equal(unsupported.isError, true);
        assert.ok(unsupported.content[0].text.includes(HINT), unsupported.content[0].text);
        assert.equal(unsupported.structuredContent.httpStatus, 501);
      });
      const ordinary = await c.call('keypress', { key: 'Home', device: '192.168.1.137' });
      check('ordinary failure does NOT carry the hint', () => {
        assert.equal(ordinary.isError, true);
        assert.ok(!ordinary.content[0].text.includes(HINT));
      });

      fake.nextRequestResult = { result: 'disabled', reason: 'Agent Tool requests is turned off in Settings → MCP Server.' };
      const disabled = await c.call('request_tool', REQUEST_ARGS);
      check('disabled → isError true, body as structuredContent', () => {
        assert.equal(disabled.isError, true);
        assert.equal(disabled.structuredContent.result, 'disabled');
        assert.ok(disabled.content[0].text.includes('disabled'));
      });
      const afterDisabled = await c.call('sideload', { filePath: '/tmp/channel.zip', device: 'RCE1234' });
      check('after a disabled result the hint is suppressed', () => {
        assert.equal(afterDisabled.isError, true);
        assert.ok(!afterDisabled.content[0].text.includes(HINT));
      });
    } catch (e) {
      console.error(c.stderr.join(''));
      throw e;
    } finally {
      await c.close();
    }
  }

  // ── Run B: feature disabled ─────────────────────────────────────────────
  console.log('run B — status disabled');
  {
    fake.enabled = false;
    const c = startServer(descriptorPath);
    try {
      const init = await c.request('initialize', {
        protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'no-version-client' }
      });
      c.notify('notifications/initialized');
      check('instructions omit the tool-requests block when disabled', () => {
        assert.ok(init.instructions.includes(BASE_MARKER));
        assert.ok(!init.instructions.includes(INSTRUCTIONS_MARKER));
      });
      const { tools } = await c.request('tools/list');
      check('tools stay listed when disabled (static list)', () => {
        const names = tools.map((t: any) => t.name);
        for (const n of TOOL_NAMES) assert.ok(names.includes(n));
      });
      const unsupported = await c.call('sideload', { filePath: '/tmp/channel.zip', device: 'RCE1234' });
      check('hint suppressed when the probe said disabled', () => {
        assert.equal(unsupported.isError, true);
        assert.ok(!unsupported.content[0].text.includes(HINT));
      });
      await c.call('add_tool_request_context', { id: 'tr_01', note: 'again' });
      check('agent_client.version is null when the client sends none; session_id differs per process', () => {
        const body = lastRecorded('/tool-requests/context').body;
        assert.deepEqual(body.agent_client, { name: 'no-version-client', version: null });
        assert.match(body.session_id, UUID_RE);
        assert.notEqual(body.session_id, sessionIdRunA);
      });
    } catch (e) {
      console.error(c.stderr.join(''));
      throw e;
    } finally {
      await c.close();
    }
  }

  // ── Run C: status route unknown (404) → include ─────────────────────────
  console.log('run C — status route missing');
  {
    fake.enabled = true;
    fake.statusRoute = false;
    const c = startServer(descriptorPath);
    try {
      const init = await c.request('initialize', { protocolVersion: '2024-11-05', capabilities: {} });
      c.notify('notifications/initialized');
      check('unknown enabled state → instructions include the block', () => {
        assert.ok(init.instructions.includes(INSTRUCTIONS_MARKER));
      });
      fake.nextRequestResult = { result: 'created', id: 'tr_02', next_step: 'Tell the user.' };
      await c.call('request_tool', REQUEST_ARGS);
      check('no clientInfo → agent_client null', () => {
        assert.equal(lastRecorded('/tool-requests/request').body.agent_client, null);
      });
    } catch (e) {
      console.error(c.stderr.join(''));
      throw e;
    } finally {
      await c.close();
      fake.statusRoute = true;
    }
  }

  // ── Run D: bridge down ──────────────────────────────────────────────────
  console.log('run D — bridge down');
  {
    const c = startServer(path.join(tmpDir, 'does-not-exist.json'));
    try {
      const init = await c.request('initialize', { protocolVersion: '2024-11-05', capabilities: {} });
      c.notify('notifications/initialized');
      check('bridge down → instructions include the block', () => {
        assert.ok(init.instructions.includes(INSTRUCTIONS_MARKER));
      });
      const r = await c.call('request_tool', REQUEST_ARGS);
      check('bridge down → bridgeToolFailure-style error (probe_bridge remediation, httpStatus 0)', () => {
        assert.equal(r.isError, true);
        assert.ok(r.content[0].text.includes('probe_bridge'));
        assert.equal(r.structuredContent.httpStatus, 0);
      });
    } catch (e) {
      console.error(c.stderr.join(''));
      throw e;
    } finally {
      await c.close();
    }
  }

  server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log(`\nverify:tool-requests-contract — ${checks} checks passed.`);
}

main().catch((e) => {
  console.error('\n❌ verify:tool-requests-contract failed:', e instanceof Error ? e.stack : e);
  server.close();
  process.exit(1);
});
