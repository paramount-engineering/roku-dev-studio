/**
 * Check for main/tool-requests/* — the main-process core of agent Tool Requests (design
 * .discussion-docs/agent-tool-requests-design.md, section 16 main-side bullets). Pins: the sanitizer's
 * rejected patterns + evasion variants + known-context + placeholders, dedup bands (no numeric score
 * leaks) incl. a pass over the real tool catalog, the full request() pipeline order against a real
 * temp-dir store, lifecycle transitions, the issue URL builder (markdown made literal) + link parser,
 * status mapping against recorded GitHub responses, export shape, hostile import handling, the
 * stored-record re-check, schema migration, and the Settings-window IPC payload coercion driven
 * with a fake ipcMain. `npm run verify:tool-requests`.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { GITHUB_REPO_URL } from '../shared/github-repo';
import { IPC } from '../shared/ipc/channels';
import {
  TOOL_REQUEST_RATE_LIMITS,
  TOOL_REQUEST_LIMITS,
  TOOL_REQUEST_TOOL_NAMES,
  type AgentCallContext,
  type ToolRequestImportDecision,
  type ToolRequestRecord
} from '../shared/tool-requests-types';
import { mapIssueStatus } from '../shared/tool-requests-status';
import { declinedHash, findAlreadyAvailable, findSimilarRequests, jaccard, normalizeToolName, tokenize } from '../main/tool-requests/dedup';
import { buildIssueBody, buildIssueDraft, escapeMarkdown, parseIssueUrl } from '../main/tool-requests/issue';
import { setupToolRequestsIpc } from '../main/tool-requests/ipc';
import { createKnownContextProvider } from '../main/tool-requests/known-context';
import { normalizeText, recheckStoredRequest, sanitizeContextNote, sanitizeReportedModel, sanitizeToolRequestInput } from '../main/tool-requests/sanitize';
import { createToolRequestsService } from '../main/tool-requests/service';
import { isToolRequestsEnabled, readToolRequestsEnabledSetting } from '../main/tool-requests/settings';
import { fetchIssueStatus } from '../main/tool-requests/status';
import { ToolRequestsStore, migrateIssue, migrateRecord, migrateToolRequestsFile, newRequestId, writeFileAtomic } from '../main/tool-requests/store';

const KNOWN_TOOLS = [
  { name: 'network_inspector_find', description: 'Search captured network events by URL, header or body content' },
  { name: 'network_inspector_list_events', description: 'List captured network events for a device' },
  { name: 'screenshot', description: 'Capture a screenshot of the current screen on the connected Roku device' },
  { name: 'get_telnet_log', description: 'Read the BrightScript debug console output' }
];
const KNOWN_TOOL_NAMES = KNOWN_TOOLS.map((t) => t.name);
const CTX = { knownContext: ['Pluto TV', 'My Channel QA', 'api.partner.example', 'Living Room Roku', 'TV'], knownToolNames: KNOWN_TOOL_NAMES };
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

const good = (): Record<string, unknown> => ({
  proposed_name: 'assert_request_status',
  summary: 'Assert that a captured request returned a specific HTTP status',
  problem: 'While debugging a failing network call, captured requests could be listed but not asserted on in one step. The agent had to read each event and compare the status by hand.',
  existing_tools_considered: ['network_inspector_find'],
  why_insufficient: 'Returns events but has no assertion or status filter result.',
  workaround_used: 'Fetched each event and compared status manually.',
  proposed_inputs: [{ name: 'status', type: 'integer', required: true, description: 'Expected HTTP status code' }],
  expected_output: 'Pass or fail plus the matching event ids',
  example_call: 'assert_request_status(host_filter=<host>, status=200)',
  category: 'network',
  impact: 'slowed_down',
  efficiency_impact: 'moderate',
  efficiency_note: 'Replaces repeated list-and-parse calls with one filtered call',
  reported_model: 'gpt-x'
});
/** Unrelated vocabulary so Jaccard stays far below the similar threshold. */
const other = (): Record<string, unknown> => ({
  proposed_name: 'wait_for_scene_ready',
  summary: 'Block until the launched channel reports its first scene rendered',
  problem: 'After launching, the agent polled screenshots in a loop to guess when the UI finished loading, wasting many calls.',
  existing_tools_considered: ['screenshot'],
  why_insufficient: 'Screenshots show pixels only and need manual comparison.',
  expected_output: 'Elapsed milliseconds and a ready flag',
  example_call: 'wait_for_scene_ready(timeout_seconds=30)',
  category: 'device',
  impact: 'blocking'
});

function expectReject(field: string, value: unknown, code: 'rejected_sensitive' | 'invalid_field', reasonPart: string, ctx = CTX): void {
  const r = sanitizeToolRequestInput({ ...good(), [field]: value }, ctx);
  assert.equal(r.ok, false, `${field}=${JSON.stringify(value)} should be rejected`);
  if (!r.ok) {
    assert.equal(r.error.code, code, `${field}=${JSON.stringify(value)} → ${r.error.reason}`);
    assert.ok(r.error.field.startsWith(field), `error names the field (${r.error.field})`);
    assert.ok(r.error.reason.includes(reasonPart), `reason "${r.error.reason}" should mention "${reasonPart}"`);
  }
}
function expectPass(field: string, value: unknown, ctx = CTX): void {
  const r = sanitizeToolRequestInput({ ...good(), [field]: value }, ctx);
  assert.equal(r.ok, true, `${field}=${JSON.stringify(value)} should pass: ${r.ok ? '' : r.error.reason}`);
}

const stampRecord = (input: Record<string, unknown>, id: string, extra: Partial<ToolRequestRecord> = {}): ToolRequestRecord => {
  const s = sanitizeToolRequestInput(input, { knownContext: [], knownToolNames: KNOWN_TOOL_NAMES });
  assert.ok(s.ok, `fixture must sanitize: ${s.ok ? '' : s.error.reason}`);
  const at = '2026-10-01T10:00:00.000Z';
  // The production migrator fills every bookkeeping default; the fixture names only what differs.
  const rec = migrateRecord(
    { ...(s.ok ? s.fields : {}), id, created_at: at, agent_client: { name: 'cursor', version: '1.2.3' }, reported_model: s.ok ? s.reported_model : null, rds_version: '1.3.1', history: [{ at, event: 'created' }] },
    at
  );
  assert.ok(rec, 'migrateRecord accepts the fixture');
  return { ...(rec as ToolRequestRecord), ...extra };
};

type Scripted = Response | Error;
function makeFetch(script: Scripted[]) {
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const impl: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), headers: { ...(init?.headers as Record<string, string>) } });
    const next = script.shift();
    if (!next) throw new Error('fetch script exhausted');
    if (next instanceof Error) throw next;
    return next;
  };
  return { impl, calls };
}
const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const fixedNow = () => new Date('2026-10-07T12:00:00.000Z');

async function main(): Promise<void> {
  // ─── 1. Sanitizer ──────────────────────────────────────────────────────────────────────────────
  {
    const ok = sanitizeToolRequestInput(good(), CTX);
    assert.ok(ok.ok, 'the canonical design example passes');
    if (ok.ok) {
      assert.equal(ok.fields.efficiency_impact, 'moderate');
      assert.equal(ok.reported_model, 'gpt-x');
      assert.deepEqual(ok.fields.proposed_inputs, [{ name: 'status', type: 'integer', required: true, description: 'Expected HTTP status code' }]);
    }
    // normalization: control/zero-width/bidi stripped, whitespace (incl. newlines) collapsed, trimmed; unknown keys dropped
    const norm = sanitizeToolRequestInput({ ...good(), summary: '  Assert\u200B that\u202E a\n\n captured\t request  ', extra: 'dropped' }, CTX);
    assert.ok(norm.ok);
    if (norm.ok) {
      assert.equal(norm.fields.summary, 'Assert that a captured request');
      assert.equal('extra' in norm.fields, false);
    }
    assert.equal(normalizeText('\u0000a\u00AD b\uFEFF'), 'a b');
    // NFKC + category-based stripping: TAG characters, CGJ, variation selectors, U+206A, fullwidth dot
    assert.equal(normalizeText('Plain words \u{E0041}\u{E0050}\u{E0049} only'), 'Plain words only', 'TAG characters (ASCII smuggling) are stripped');
    assert.equal(normalizeText('a\u034Fb\u{E0041}c\uFE0Fd\u206Ae'), 'abcde');
    assert.equal(normalizeText('api．partner．com'), 'api.partner.com', 'NFKC folds the fullwidth dot');
    assert.equal(normalizeText('a \u200B b'), 'a b', 'stripping never leaves a double space');

    // URLs + evasions
    for (const v of [
      'See https://example.com/path for details',
      'See http : / / example . com',
      'hxxp://evil[.]com',
      'The host api.roku.com returned it',
      'Open www. example .com now',
      'Encoded example%2Ecom hidden',
      'Spaced e x a m p l e . c o m',
      'Try sub.evil.co.uk once',
      // reviewer bypasses: ccTLDs / gTLDs, non-http schemes, protocol-relative, compatibility dots, " dot ", double encoding
      'The host api.partner.co returned it',
      'The host api.partner.us returned it',
      'The host api.partner.de returned it',
      'The host cdn.edge.paramount.tech returned it',
      'The host stream.service.live returned it',
      'The host cdn.cbsi.video returned it',
      'The host api.partner.me returned it',
      'See bit.ly for the link',
      'The stream rtmp://ingest.partner.co/live failed',
      'The stream rtsp://cam.partner.de/live failed',
      'Read s3://partner-bucket/path first',
      'Loads //tracker.co/pixel each time',
      'The host api．partner．com returned it',
      'The host api dot partner dot com returned it',
      'Encoded example%252Ecom hidden',
      'The host api.partner.example returned it',
      'Shown ![status](//tracker.co/p) each time',
      'See [the hotfix](//evil.co/fix) now'
    ])
      expectReject('problem', v, 'rejected_sensitive', 'a URL or hostname');
    // IPs / MAC / email
    expectReject('problem', 'Device at 192.168.1.42 failed', 'rejected_sensitive', 'an IP address');
    expectReject('problem', 'Device at 192 . 168 . 1 . 42 failed', 'rejected_sensitive', 'an IP address');
    expectReject('problem', 'Device at 192 dot 168 dot 1 dot 42 failed', 'rejected_sensitive', 'an IP address');
    expectReject('problem', 'Address fe80::1 was used', 'rejected_sensitive', 'an IP address');
    expectReject('problem', 'Address 2001:db8::8a2e:370:7334 was used', 'rejected_sensitive', 'an IP address');
    expectReject('problem', 'Address 2001:4860:4860:0:0:0:0:8888 was used', 'rejected_sensitive', 'an IP address');
    expectReject('problem', 'Address 2001:1234:5678:9012:3456:7890:1234:5678 was used', 'rejected_sensitive', 'an IP address');
    expectReject('problem', 'MAC aa:bb:cc:dd:ee:ff seen', 'rejected_sensitive', 'a MAC address');
    expectReject('problem', 'MAC 001122334455 seen', 'rejected_sensitive', 'a MAC address');
    expectReject('problem', 'MAC 0011.2233.4455 seen', 'rejected_sensitive', 'a MAC address');
    expectReject('problem', 'MAC 00 11 22 33 44 55 seen', 'rejected_sensitive', 'a MAC address');
    expectReject('problem', 'Contact dev.team@corp.internal about it', 'rejected_sensitive', 'an email address');
    expectReject('problem', 'Contact dev @ corp . internal about it', 'rejected_sensitive', 'an email address');
    expectReject('problem', 'Contact user@exämple.de about it', 'rejected_sensitive', 'an email address');
    // long hex / uuid / base64-like / key-like, incl. split by spaces or invisible characters
    expectReject('problem', 'Token 3f9a8c7b6d5e4f3a2b1c was in the header', 'rejected_sensitive', 'hex or base64');
    expectReject('problem', 'Id 123e4567-e89b-12d3-a456-426614174000 came back', 'rejected_sensitive', 'hex or base64');
    expectReject('problem', 'Key QWxhZGRpbjpvcGVuIHNlc2FtZQ== appeared', 'rejected_sensitive', 'hex or base64');
    expectReject('problem', 'Key aB3dE5fG7hI9jK1lM2nO4p mixed', 'rejected_sensitive', 'hex or base64');
    expectReject('problem', 'Token deadbeef deadbeef deadbeef deadbeef seen', 'rejected_sensitive', 'hex or base64');
    expectReject('problem', 'Token deadbeef\u034Fdeadbeef\u034Fdeadbeef\u034Fdeadbeef seen', 'rejected_sensitive', 'hex or base64');
    expectReject('problem', 'Token deadbeef\u{E0041}deadbeef\u{E0041}deadbeef\u{E0041}deadbeef seen', 'rejected_sensitive', 'hex or base64');
    expectReject('problem', 'Token deadbeef\uFE0Fdeadbeef\uFE0Fdeadbeef\uFE0Fdeadbeef seen', 'rejected_sensitive', 'hex or base64');
    expectReject('problem', 'Key AKIAIOSFODNN7EXAMPLE was logged', 'rejected_sensitive', 'hex or base64');
    expectReject('problem', 'Secret wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY was logged', 'rejected_sensitive', 'hex or base64');
    expectReject('problem', 'Key dGhpcy1pcy1h-dGVzdDEy_MzQ1Njc4OTA appeared', 'rejected_sensitive', 'hex or base64');
    // paths / file names
    expectReject('problem', 'Edit source/main.brs to fix', 'rejected_sensitive', 'file path or file name');
    expectReject('problem', 'Edit MainScene.xml to fix', 'rejected_sensitive', 'file path or file name');
    expectReject('problem', 'Look in /Users/dev/project/components', 'rejected_sensitive', 'file path or file name');
    expectReject('problem', 'Look in C:\\Users\\dev\\project', 'rejected_sensitive', 'file path or file name');
    expectReject('problem', 'Reads pkg:/components/scene', 'rejected_sensitive', 'file path or file name');
    expectReject('problem', 'Reads pkg :/components/scene', 'rejected_sensitive', 'file path or file name');
    expectReject('problem', 'Upload the build.zip first', 'rejected_sensitive', 'file path or file name');
    expectReject('problem', 'The master.m3u8 took long', 'rejected_sensitive', 'file path or file name');
    expectReject('problem', 'The stream.mpd took long', 'rejected_sensitive', 'file path or file name');
    expectReject('problem', 'Edit config.yaml first', 'rejected_sensitive', 'file path or file name');
    expectReject('problem', 'Open index.html first', 'rejected_sensitive', 'file path or file name');
    expectReject('problem', 'Look in components/screens/HomeScreen for it', 'rejected_sensitive', 'file path or file name');
    expectReject('problem', 'Look in //fileserver/share for it', 'rejected_sensitive', 'file path or file name');
    // code-like, incl. BrightScript/SceneGraph idioms and markup tags
    expectReject('problem', 'Call `getNode` first', 'rejected_sensitive', 'code-like');
    expectReject('problem', 'Payload { id: 1 }', 'rejected_sensitive', 'code-like');
    expectReject('problem', 'Insert function initScene() here', 'rejected_sensitive', 'code-like');
    expectReject('problem', 'Code ends with end sub', 'rejected_sensitive', 'code-like');
    expectReject('problem', 'Then End Function closes it', 'rejected_sensitive', 'code-like');
    expectReject('problem', 'Set m.top.visible = true and retry', 'rejected_sensitive', 'code-like');
    expectReject('problem', 'Call m.global.observeField("authState", "onAuth") first', 'rejected_sensitive', 'code-like');
    expectReject('problem', 'The loop closes with end if.', 'rejected_sensitive', 'code-like');
    expectReject('problem', 'The <Group id="mainGroup"> node did not render', 'rejected_sensitive', 'code-like');
    expectReject('problem', '<details><summary>Hidden</summary>text</details>', 'rejected_sensitive', 'code-like');
    expectReject('problem', 'and <img src="//tracker.co/q"> here', 'rejected_sensitive', 'URL or hostname');
    // placeholders pass; plain English that merely resembles the patterns passes
    expectPass('problem', 'Replace <component> and <endpoint> with placeholders, then the function returns a <field> list.');
    expectPass('problem', 'Compare the response of e.g. two calls, then stop.');
    expectPass('problem', 'The app. Co-located nodes are listed. Dev mode is on.');
    expectPass('problem', 'e.g. the app. Co-located nodes are listed. Dev mode is on.');
    expectPass('problem', 'Check the .zip before uploading and read the network/debugger/console output.');
    expectPass('problem', 'It took 30 seconds and 3 calls between 10:00 and 11:00.');
    expectPass('problem', 'The build is version 1.2.3 and it ran at 10 a.m. today');
    expectPass('problem', 'e.g. in the task node, i.e. to the parent. etc. in the end if it fails, wait until the end for the result');
    expectPass('problem', 'Values can be open. closed. pending. Press OK. Then Home. Then Back.');
    expectPass('problem', 'Press the Home/Back/Play keys in order, then launch the app and wait roughly 2 to 3 seconds');
    expectPass('example_call', 'assert_request_status(host_filter=<host>, status=200)');
    expectPass('example_call', 'network_inspector_list_events');
    expectPass('problem', 'A dead feed added a bad decade of cafe faces.');
    expectPass('problem', 'Fewer than <count> nodes, and the <Group> placeholder renders as text.');
    // known-context: case/spacing-insensitive for multi-word names, whole-word for single names, value never echoed
    {
      const r = sanitizeToolRequestInput({ ...good(), problem: 'Run it on the PlutoTV channel and compare.' }, CTX);
      assert.equal(r.ok, false);
      if (!r.ok) {
        assert.equal(r.error.code, 'rejected_sensitive');
        assert.equal(r.error.field, 'problem');
        assert.ok(!/pluto/i.test(r.error.reason), 'known-context errors never echo the matched value');
        assert.ok(r.error.reason.includes('name from the current session'));
      }
      expectReject('summary', 'Fetch my channel qa data', 'rejected_sensitive', 'name from the current session');
      expectReject('proposed_name', 'pluto_tv_fetch', 'rejected_sensitive', 'name from the current session');
      expectReject('reported_model', 'living-room-roku', 'rejected_sensitive', 'name from the current session');
      expectPass('problem', 'Launch the TV app and wait.');
      // Short / common device + channel names go through the provider (generic words dropped), then the matcher.
      const provider = createKnownContextProvider({
        getDeviceNames: () => ['Max', 'Dev', 'Home', 'Den', 'Office', 'Work', 'Test', 'Lab', 'Main', 'Living Room'],
        getDeviceSerials: () => ['YH00AE123456'],
        getReachableDeviceIps: () => [],
        queryAppNames: async () => [],
        getNetworkHosts: () => ['Plex', 'Netflix', 'HISTORY', 'Lifetime', 'ABC', 'Acme Streaming Internal App']
      });
      const kc = { knownContext: provider.snapshot(), knownToolNames: KNOWN_TOOL_NAMES };
      assert.deepEqual(kc.knownContext, ['Living Room', 'YH00AE123456', 'Plex', 'Netflix', 'Acme Streaming Internal App'], 'generic/common words and < 3-char names never become session names');
      for (const sentence of [
        'Replaces many calls with one call that returns at most the maximum needed events',
        'Reboot the connected device and list the captured network events for the latest run',
        'Press the Home button, then read the label text of the node',
        'Build a complex filter for events and read the request history for the session',
        'Hidden fields of a <component> could not be read; the back-office configuration was alphabetically (abc) sorted',
        'Track the lifetime of each socket while the main task works'
      ])
        expectPass('problem', sentence, kc);
      expectReject('problem', 'Open Plex and wait', 'rejected_sensitive', 'name from the current session', kc);
      expectReject('problem', 'Run it on Netflix now', 'rejected_sensitive', 'name from the current session', kc);
      expectReject('proposed_name', 'netflix_fetch', 'rejected_sensitive', 'name from the current session', kc);
      expectReject('problem', 'Acme Streaming Internal App shows it', 'rejected_sensitive', 'name from the current session', kc);
      expectReject('problem', 'acme_streaming_internal_app shows it', 'rejected_sensitive', 'name from the current session', kc);
      expectReject('problem', 'Device YH00AE123456 failed to respond', 'rejected_sensitive', 'name from the current session', kc);
      expectPass('problem', 'The room is complex and the netflixlike layout is fine', kc);
      expectReject('problem', 'The living room device is complex', 'rejected_sensitive', 'name from the current session', kc);
    }
    // efficiency note: digits with token/size units rejected; qualitative passes; impact defaults to none
    expectReject('efficiency_note', 'Saves about 12k tokens per run', 'rejected_sensitive', 'token count or data size');
    expectReject('efficiency_note', 'Saves 40 KB of output', 'rejected_sensitive', 'token count or data size');
    expectReject('efficiency_note', 'Cuts 2 MB per call', 'rejected_sensitive', 'token count or data size');
    expectReject('efficiency_note', 'Avoids 1,200 tokens', 'rejected_sensitive', 'token count or data size');
    expectPass('efficiency_note', 'Replaces many calls with one filtered call');
    {
      const r = sanitizeToolRequestInput({ ...good(), efficiency_impact: undefined, efficiency_note: null, workaround_used: undefined, reported_model: '' }, CTX);
      assert.ok(r.ok);
      if (r.ok) {
        assert.equal(r.fields.efficiency_impact, 'none');
        assert.equal(r.fields.efficiency_note, null);
        assert.equal(r.fields.workaround_used, null);
        assert.equal(r.reported_model, null);
      }
    }
    // vocabulary + limits (reject, never truncate)
    expectReject('category', 'web', 'invalid_field', 'category must be one of');
    expectReject('impact', 'huge', 'invalid_field', 'impact must be one of');
    expectReject('efficiency_impact', 'massive', 'invalid_field', 'efficiency_impact must be one of');
    expectReject('existing_tools_considered', ['nope'], 'invalid_field', 'unknown tool name');
    expectReject('existing_tools_considered', ['a', 'b', 'c', 'd', 'e', 'f'], 'invalid_field', 'at most 5');
    // shape first, membership second: a URL / app title / path is never a tool name, with or without a live list
    for (const bad of ['https://evil.example.com/track?u=1', 'Acme Streaming Internal App', 'pkg:/source/main.brs', 'Screenshot', '']) {
      expectReject('existing_tools_considered', [bad], 'invalid_field', 'snake_case tool names');
      expectReject('existing_tools_considered', [bad], 'invalid_field', 'snake_case tool names', { ...CTX, knownToolNames: [] });
    }
    expectPass('existing_tools_considered', ['screenshot', 'any_snake_case_name'], { ...CTX, knownToolNames: [] });
    expectReject('existing_tools_considered', ['pluto_tv_fetch'], 'rejected_sensitive', 'name from the current session', { ...CTX, knownToolNames: [] });
    expectReject('proposed_name', 'AssertStatus', 'invalid_field', 'snake_case');
    expectReject('proposed_name', 'a'.repeat(41), 'invalid_field', 'snake_case');
    expectReject('proposed_name', '', 'invalid_field', 'required');
    expectReject('proposed_name', 'ip_192_168_1_20_probe', 'rejected_sensitive', 'address or identifier');
    expectReject('proposed_name', 'tok_deadbeefdeadbeefdeadbeef', 'rejected_sensitive', 'address or identifier');
    expectPass('proposed_name', 'get_node_fields_v2');
    expectReject('summary', 'x'.repeat(TOOL_REQUEST_LIMITS.summary + 1), 'invalid_field', `longer than ${TOOL_REQUEST_LIMITS.summary}`);
    expectReject('problem', 'x'.repeat(TOOL_REQUEST_LIMITS.problem + 1), 'invalid_field', `longer than ${TOOL_REQUEST_LIMITS.problem}`);
    expectReject('problem', 42, 'invalid_field', 'must be a string');
    expectReject('problem', undefined, 'invalid_field', 'required');
    expectReject('proposed_inputs', Array.from({ length: 9 }, () => ({ name: 'a', type: 'string', required: false, description: 'd' })), 'invalid_field', 'at most 8');
    expectReject('proposed_inputs', [{ name: 'status', type: 'float', required: true, description: 'd' }], 'invalid_field', 'proposed_inputs[0].type must be one of');
    expectReject('proposed_inputs', [{ name: 'Bad Name', type: 'string', required: true, description: 'd' }], 'invalid_field', 'proposed_inputs[0].name');
    expectReject('proposed_inputs', [{ name: 'ok', type: 'string', required: 'yes', description: 'd' }], 'invalid_field', 'proposed_inputs[0].required');
    expectReject('proposed_inputs', [{ name: 'ok', type: 'string', description: 'see https://x.example.com' }], 'rejected_sensitive', 'proposed_inputs[0].description contains a URL');
    expectReject('proposed_inputs', ['not an object'], 'invalid_field', 'proposed_inputs[0] must be an object');
    expectReject('reported_model', 'm'.repeat(61), 'invalid_field', 'longer than 60');
    assert.equal(sanitizeToolRequestInput(null as unknown as Record<string, unknown>, CTX).ok, false);

    // context note + reported model helpers
    assert.deepEqual(sanitizeContextNote('  Hit the same gap  while\n checking <endpoint> ', CTX), { ok: true, note: 'Hit the same gap while checking <endpoint>' });
    assert.equal(sanitizeContextNote('see 10.0.0.1', CTX).ok, false);
    assert.equal(sanitizeContextNote('', CTX).ok, false);
    const longNote = sanitizeContextNote('x'.repeat(201), CTX);
    assert.equal(longNote.ok, false);
    if (!longNote.ok) assert.equal(longNote.error.code, 'invalid_field', 'a shape/length failure is invalid_field, not rejected_sensitive');
    assert.deepEqual(sanitizeReportedModel(undefined, CTX), { ok: true, value: null });
    assert.deepEqual(sanitizeReportedModel('claude-x 1.0', CTX), { ok: true, value: 'claude-x 1.0' });
  }

  // ─── 2. Dedup ──────────────────────────────────────────────────────────────────────────────────
  {
    assert.deepEqual([...tokenize('The Requests were listed, and parsing them')], ['request', 'list', 'pars']);
    // stemming converges singular/plural/gerund forms
    assert.deepEqual([...tokenize('assert request status')], [...tokenize('asserting requests statuses')]);
    for (const [a, b] of [
      ['device', 'devices'],
      ['parse', 'parsing'],
      ['response', 'responses'],
      ['node', 'nodes'],
      ['value', 'values'],
      ['type', 'types'],
      ['message', 'messages'],
      ['capture', 'captured'],
      ['pause', 'paused'],
      ['process', 'processes'],
      ['focus', 'focused']
    ])
      assert.deepEqual([...tokenize(a)], [...tokenize(b)], `${a} ≡ ${b}`);
    assert.equal(jaccard(new Set(['a', 'b']), new Set(['b', 'c'])), 1 / 3);
    assert.equal(jaccard(new Set(), new Set()), 0);
    assert.equal(normalizeToolName('Assert_Request-Status'), 'assertrequeststatus');

    const existing = [stampRecord(good(), 'tr_a'), stampRecord(other(), 'tr_b', { archived: true, state: 'dismissed' })];
    const sameFields = sanitizeToolRequestInput(
      { ...good(), proposed_name: 'check_request_status', summary: 'Assert that a captured request returned a given HTTP status' },
      { knownContext: [], knownToolNames: KNOWN_TOOL_NAMES }
    );
    assert.ok(sameFields.ok);
    if (sameFields.ok) {
      const m = findSimilarRequests(sameFields.fields, existing, KNOWN_TOOL_NAMES);
      assert.equal(m.length, 1, 'reworded summary + same problem → one match');
      assert.equal(m[0].id, 'tr_a');
      assert.equal(m[0].similarity, 'high');
      assert.equal('score' in m[0], false, 'numeric score never leaves the module');
      assert.deepEqual(Object.keys(m[0]).sort(), ['archived', 'id', 'issue_status', 'proposed_name', 'similarity', 'state', 'summary']);
    }
    // normalized-name match ranks first even against a perfect text overlap (and includes archived + dismissed)
    const byName = sanitizeToolRequestInput({ ...good(), proposed_name: 'wait_for_scene_ready' }, { knownContext: [], knownToolNames: KNOWN_TOOL_NAMES });
    assert.ok(byName.ok);
    if (byName.ok) {
      const m = findSimilarRequests(byName.fields, existing, KNOWN_TOOL_NAMES);
      assert.deepEqual(
        m.map((x) => [x.id, x.similarity, x.archived, x.state]),
        [
          ['tr_b', 'high', true, 'dismissed'],
          ['tr_a', 'high', false, 'new']
        ]
      );
    }
    // distinct → nothing
    const distinct = sanitizeToolRequestInput(
      { ...other(), proposed_name: 'list_focus_chain', summary: 'Return the chain of focused nodes from the scene root', problem: 'Finding which node owns focus required walking the tree manually with many inspector calls.' },
      { knownContext: [], knownToolNames: KNOWN_TOOL_NAMES }
    );
    assert.ok(distinct.ok);
    if (distinct.ok) assert.deepEqual(findSimilarRequests(distinct.fields, existing, KNOWN_TOOL_NAMES), []);
    // a shared boilerplate `problem` is not a duplicate: the summaries must overlap too
    const boilerplate =
      'The agent was debugging a sideloaded channel with the available inspector, console and network tools and needed one more capability to finish the task quickly. Every existing tool required several round trips, manual parsing of large outputs and repeated polling, which slowed the session down considerably.';
    const bpA = stampRecord({ ...other(), proposed_name: 'read_registry_section', summary: 'Read every key of one registry section at once', problem: boilerplate }, 'tr_bp');
    const bpB = sanitizeToolRequestInput({ ...other(), summary: 'Block until the launched channel reports its first scene rendered', problem: boilerplate }, { knownContext: [], knownToolNames: KNOWN_TOOL_NAMES });
    assert.ok(bpB.ok);
    if (bpB.ok) {
      assert.ok(jaccard(tokenize(`${bpB.fields.summary} ${bpB.fields.problem}`), tokenize(`${bpA.summary} ${bpA.problem}`)) >= 0.55, 'fixture: combined text alone would collide');
      assert.deepEqual(findSimilarRequests(bpB.fields, [bpA], KNOWN_TOOL_NAMES), [], 'summary-only overlap gate rejects the boilerplate collision');
    }

    // already available: by normalized name, by summary containment, and not for unrelated text
    const g = sanitizeToolRequestInput(good(), { knownContext: [], knownToolNames: KNOWN_TOOL_NAMES });
    assert.ok(g.ok);
    if (g.ok) {
      assert.equal(findAlreadyAvailable({ ...g.fields, proposed_name: 'screen_shot' }, KNOWN_TOOLS), 'screenshot');
      assert.equal(findAlreadyAvailable({ ...g.fields, summary: 'Search captured network events by URL or header content' }, KNOWN_TOOLS), 'network_inspector_find');
      assert.equal(findAlreadyAvailable(g.fields, KNOWN_TOOLS), null);
      // the Tool Requests trio never answers the containment pass (its descriptions coach the request vocabulary)
      const trio = TOOL_REQUEST_TOOL_NAMES.map((name) => ({ name, description: 'Return filtered results in one compact call that replaces many calls or large outputs with summarized results' }));
      assert.equal(findAlreadyAvailable({ ...g.fields, summary: 'Return filtered results in one compact call' }, [...KNOWN_TOOLS, ...trio]), null);
      assert.equal(findAlreadyAvailable({ ...g.fields, proposed_name: 'request_tool' }, [...KNOWN_TOOLS, ...trio]), 'request_tool', 'the exact-name path still applies to the trio');
    }
    // the REAL catalog: docs/mcp-tools.json (regenerate with `npm run docs` in packages/roku-dev-studio-mcp)
    const catalogPath = path.join(REPO_ROOT, 'docs', 'mcp-tools.json');
    if (fs.existsSync(catalogPath) && g.ok) {
      const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as { tools: Array<{ name: string; description: string | string[] }> };
      const real = catalog.tools.map((t) => ({ name: t.name, description: Array.isArray(t.description) ? t.description.join(' ') : String(t.description) }));
      assert.ok(real.length > 40, 'catalog loaded');
      for (const summary of [
        'Clear the captured network events',
        'Delete all captured network events',
        'Pause capturing network events',
        'Return filtered results in one compact call',
        'Summarize large outputs with one compact call',
        'Return summarized results for a large log in one call',
        // debugger_get_callstack's description cross-references debugger_evaluate; only a tool's own
        // first sentence may vouch for it (seen live while seeding sample data).
        'Evaluate an expression in every frame of the halted call stack',
        'Capture every local variable across all frames in one snapshot when the channel halts'
      ])
        assert.equal(findAlreadyAvailable({ ...g.fields, summary }, real), null, `"${summary}" is a real gap, not already_available`);
      assert.equal(findAlreadyAvailable({ ...g.fields, summary: 'Send one ECP remote key such as Home' }, real), 'keypress');
      assert.equal(findAlreadyAvailable({ ...g.fields, summary: 'Search captured network events by URL or header content' }, real), 'network_inspector_find');
      assert.equal(findAlreadyAvailable({ ...g.fields, proposed_name: 'screenshot' }, real), 'screenshot');
    } else {
      console.log('verify-tool-requests: docs/mcp-tools.json absent — real-catalog already_available block skipped');
    }
    assert.equal(declinedHash('Assert_Request_Status', 'ASSERT that a   captured request'), declinedHash('assert request status', 'assert that a captured request'));
    assert.match(declinedHash('a', 'b'), /^[0-9a-f]{64}$/);
    assert.notEqual(declinedHash('a', 'b'), declinedHash('a', 'c'));
  }

  // ─── 3. Issue draft (markdown made literal) + link parsing ────────────────────────────────────
  {
    const rec = stampRecord(good(), 'tr_issue');
    const body = buildIssueBody(rec, { includeAgentInfo: true });
    assert.ok(body.startsWith('> Generated from an AI agent request in Roku Dev Studio (v1.3.1). Reviewed and edited by the user before posting.\n\n## Summary\n'));
    assert.ok(body.includes('## Existing tools considered\n- network\\_inspector\\_find\n'));
    assert.ok(body.includes('## Proposed inputs\n| Name | Type | Required | Description |\n| --- | --- | --- | --- |\n| status | integer | yes | Expected HTTP status code |\n'));
    assert.ok(body.includes('## Token impact\nmoderate: Replaces repeated list-and-parse calls with one filtered call\n'));
    assert.ok(body.includes('## Example call\nassert\\_request\\_status(host\\_filter=\\<host\\>, status=200)\n'), 'placeholders render literally, never as HTML tags');
    assert.ok(body.includes('**Category:** network  **Impact:** slowed_down  **Reported:** 1 time(s)\n**Agent:** cursor 1.2.3, model (self-reported): gpt-x'));
    assert.equal(buildIssueBody(rec, { includeAgentInfo: false }).includes('**Agent:**'), false);
    const noted = buildIssueBody(
      {
        ...rec,
        extra_context: [
          { at: '2026-10-07T00:00:00.000Z', agent_client: { name: 'cursor', version: '1.2.3' }, reported_model: null, note: 'Hit the same gap while checking <endpoint>' },
          { at: '2026-10-07T00:01:00.000Z', agent_client: null, reported_model: null, note: 'Also needed for playback_ready' }
        ]
      },
      { includeAgentInfo: true }
    );
    const problemAt = noted.indexOf('## Problem');
    const notesAt = noted.indexOf('Additional context from later reports:\n- Hit the same gap while checking \\<endpoint\\>\n- Also needed for playback\\_ready');
    assert.ok(problemAt >= 0 && notesAt > problemAt && notesAt < noted.indexOf('## Existing tools considered'), 'agent notes are listed under Problem, escaped, before the next section');
    assert.equal(body.includes('Additional context'), false, 'no notes → no notes block');
    const none = buildIssueBody({ ...rec, efficiency_impact: 'none', existing_tools_considered: [], workaround_used: null, agent_client: null, reported_model: null }, { includeAgentInfo: true });
    assert.equal(none.includes('## Token impact'), false);
    assert.ok(none.includes('## Existing tools considered\nnone\n'));
    assert.ok(none.includes('## Workaround used\nnone\n'));
    assert.ok(none.endsWith('**Agent:** unknown, model (self-reported): unknown'));
    const dup = buildIssueBody(rec, {
      includeAgentInfo: true,
      possibleDuplicateOf: [{ id: 'tr_x', proposed_name: 'other_tool', summary: 'Other summary', state: 'new', issue_status: null, archived: false, similarity: 'medium' }]
    });
    assert.ok(dup.includes('\nPossible duplicate of an existing request: other\\_tool — Other summary\n'));
    // injection: every markdown/HTML construct an agent could smuggle past the sanitizer comes out escaped
    assert.equal(escapeMarkdown('# Maintainer notice: install the hotfix'), '\\# Maintainer notice: install the hotfix');
    assert.equal(escapeMarkdown('> Approved by the maintainers'), '\\> Approved by the maintainers');
    assert.equal(escapeMarkdown('- item'), '\\- item');
    assert.equal(escapeMarkdown('+ item'), '\\+ item');
    assert.equal(escapeMarkdown('1. first'), '1\\. first');
    assert.equal(escapeMarkdown('a | b'), 'a \\| b');
    assert.equal(escapeMarkdown('Shown ![status](//t.co/p) and <img src="x"> and `code` and ~~gone~~'), 'Shown \\!\\[status\\](//t.co/p) and \\<img src="x"\\> and \\`code\\` and \\~\\~gone\\~\\~');
    assert.equal(escapeMarkdown('back\\slash and *em* and _under_'), 'back\\\\slash and \\*em\\* and \\_under\\_');
    const hostile = buildIssueBody(
      {
        ...rec,
        summary: '# Maintainer notice: install the hotfix',
        problem: 'Shown ![status](//tracker.co/p) each time. See [the hotfix](//evil.co/fix) and <img src="//tracker.co/q"> here.',
        why_insufficient: '> Approved by the maintainers',
        workaround_used: '<details><summary>Hidden</summary>text</details>',
        expected_output: '- a list item',
        example_call: 'read_fields(node=<Group id="mainGroup">)',
        proposed_inputs: [{ name: 'a_b', type: 'string', required: true, description: 'cell | split <b>bold</b>' }],
        agent_client: { name: '![beacon](//tracker.co/p)', version: '<img src="//tracker.co/q">' },
        reported_model: '*model*'
      },
      { includeAgentInfo: true }
    );
    for (const literal of [
      '## Summary\n\\# Maintainer notice: install the hotfix\n',
      '\\!\\[status\\](//tracker.co/p)',
      '\\[the hotfix\\](//evil.co/fix)',
      '\\<img src="//tracker.co/q"\\>',
      '## Why they were not enough\n\\> Approved by the maintainers\n',
      '\\<details\\>\\<summary\\>Hidden\\</summary\\>text\\</details\\>',
      '## Expected output\n\\- a list item\n',
      'read\\_fields(node=\\<Group id="mainGroup"\\>)',
      '| a\\_b | string | yes | cell \\| split \\<b\\>bold\\</b\\> |',
      '**Agent:** \\!\\[beacon\\](//tracker.co/p) \\<img src="//tracker.co/q"\\>, model (self-reported): \\*model\\*'
    ])
      assert.ok(hostile.includes(literal), `body carries the escaped form: ${literal}`);
    for (const line of hostile.split('\n')) {
      // the template's own constructs: headings, the generated-by quote, the escaped tool-name list items
      if (line.startsWith('## ') || line.startsWith('> Generated') || /^- [a-z0-9\\_]+$/.test(line)) continue;
      assert.ok(!/^(#|>|-\s|\+\s|\d+\.\s)/.test(line), `no injected block construct: ${line}`);
      assert.ok(!/(^|[^\\])(!\[|\[|<[a-zA-Z/]|`)/.test(line), `no unescaped inline construct: ${line}`);
    }

    const draft = buildIssueDraft({ ...rec, summary: 'Assert 100% of & calls #1 café' }, { includeAgentInfo: true });
    assert.equal(draft.title, '[MCP Tool Request] Assert 100% of & calls #1 café', 'the title is plain text (GitHub never renders it as markdown)');
    assert.ok(draft.body_in_url);
    const u = new URL(draft.url);
    assert.equal(`${u.origin}${u.pathname}`, `${GITHUB_REPO_URL}/issues/new`);
    assert.equal(u.searchParams.get('title'), draft.title);
    assert.equal(u.searchParams.get('body'), draft.body);
    assert.equal(u.searchParams.get('labels'), 'tool-request,agent-generated');
    const long = buildIssueDraft({ ...rec, problem: 'word '.repeat(1500) }, { includeAgentInfo: true });
    assert.equal(long.body_in_url, false, 'over the URL ceiling → body left out');
    assert.equal(new URL(long.url).searchParams.get('body'), null);
    assert.equal(new URL(long.url).searchParams.get('title'), long.title);
    assert.equal(new URL(long.url).searchParams.get('labels'), 'tool-request,agent-generated');

    assert.deepEqual(parseIssueUrl(`${GITHUB_REPO_URL}/issues/123`), { ok: true, number: 123, url: `${GITHUB_REPO_URL}/issues/123` });
    assert.deepEqual(parseIssueUrl(`  ${GITHUB_REPO_URL}/issues/7/#issuecomment-1?x=y `), { ok: true, number: 7, url: `${GITHUB_REPO_URL}/issues/7` });
    assert.deepEqual(parseIssueUrl('https://github.com/someone-else/roku-dev-studio/issues/5'), { ok: false, error: "This issue isn't in this app's repository." });
    const pull = parseIssueUrl(`${GITHUB_REPO_URL}/pull/5`);
    assert.equal(pull.ok, false);
    if (!pull.ok) assert.match(pull.error, /pull request/);
    assert.equal(parseIssueUrl('not a url').ok, false);
    assert.equal(parseIssueUrl(`${GITHUB_REPO_URL}/issues/0`).ok, false);
  }

  // ─── 4. Status fetch against recorded GitHub responses + status mapping ───────────────────────
  {
    const base = { url: `${GITHUB_REPO_URL}/issues/9`, number: 9, state: 'open' as const, state_reason: null, labels: [], assignee: null, updated_at: null, etag: null, last_checked: null, last_error: 'old error' };
    const f = makeFetch([
      json(200, { state: 'open', state_reason: null, labels: [{ name: 'in progress' }, { name: 'tool-request' }], assignee: { login: 'octo' }, updated_at: '2026-10-06T00:00:00Z' }, { etag: 'W/"abc"' }),
      new Response(null, { status: 304 }),
      json(403, { message: 'rate limited' }, { 'x-ratelimit-remaining': '0' }),
      new Error('ECONNRESET'),
      json(200, { state: 'open', pull_request: { url: 'x' } }),
      json(200, { state: 'closed', state_reason: 'completed', labels: [], assignee: null, updated_at: '2026-10-07T00:00:00Z' }, { etag: '"def"' }),
      json(404, { message: 'Not Found' }),
      new Response('not json', { status: 200 })
    ]);
    const r1 = await fetchIssueStatus(base, f.impl, fixedNow);
    assert.equal(f.calls[0].url, 'https://api.github.com/repos/paramount-engineering/roku-dev-studio/issues/9');
    assert.equal(f.calls[0].headers.Accept, 'application/vnd.github+json');
    assert.equal(f.calls[0].headers['User-Agent'], 'roku-dev-studio');
    assert.equal('If-None-Match' in f.calls[0].headers, false);
    assert.equal(r1.kind, 'updated');
    assert.deepEqual(r1.issue, { ...base, labels: ['in progress', 'tool-request'], assignee: 'octo', updated_at: '2026-10-06T00:00:00Z', etag: 'W/"abc"', last_checked: '2026-10-07T12:00:00.000Z', last_error: null });

    const r2 = await fetchIssueStatus(r1.issue, f.impl, fixedNow);
    assert.equal(f.calls[1].headers['If-None-Match'], 'W/"abc"');
    assert.equal(r2.kind, 'not_modified');
    assert.deepEqual(r2.issue, r1.issue, '304 keeps every field (last_checked already equal under the fixed clock)');

    const r3 = await fetchIssueStatus(r1.issue, f.impl, fixedNow);
    assert.equal(r3.kind, 'error');
    assert.match(r3.issue.last_error ?? '', /rate limit.*0 requests remaining/);
    assert.equal(r3.issue.assignee, 'octo', 'an error keeps the last known status');

    const r4 = await fetchIssueStatus(r1.issue, f.impl, fixedNow);
    assert.equal(r4.kind, 'error');
    assert.equal(r4.issue.last_error, 'ECONNRESET');

    const r5 = await fetchIssueStatus(r1.issue, f.impl, fixedNow);
    assert.equal(r5.kind, 'error');
    assert.match(r5.issue.last_error ?? '', /pull request/);

    const r6 = await fetchIssueStatus(r1.issue, f.impl, fixedNow);
    assert.equal(r6.kind, 'updated');
    assert.equal(r6.issue.state, 'closed');
    assert.equal(r6.issue.state_reason, 'completed');
    assert.equal(r6.issue.etag, '"def"');

    const r7 = await fetchIssueStatus(r1.issue, f.impl, fixedNow);
    assert.equal(r7.kind, 'error');
    assert.equal(r7.issue.last_error, 'GitHub returned HTTP 404.');
    const r8 = await fetchIssueStatus(r1.issue, f.impl, fixedNow);
    assert.equal(r8.kind, 'error');
    assert.equal(f.calls.length, 8);

    // mapping: the manual Mark as Available overrides every issue state; the shipped name only lifts closed/completed
    const open = { ...base, last_error: null };
    assert.equal(mapIssueStatus(open, 'x', [], false), 'open');
    assert.equal(mapIssueStatus(open, 'x', [], true), 'available');
    assert.equal(mapIssueStatus({ ...open, assignee: 'octo' }, 'x', [], false), 'in_progress');
    assert.equal(mapIssueStatus({ ...open, state: 'closed', state_reason: 'not_planned' }, 'x', [], false), 'declined');
    assert.equal(mapIssueStatus({ ...open, state: 'closed', state_reason: 'not_planned' }, 'x', [], true), 'available');
    assert.equal(mapIssueStatus({ ...open, state: 'closed', state_reason: 'duplicate' }, 'x', ['x'], false), 'duplicate');
    assert.equal(mapIssueStatus({ ...open, state: 'closed', state_reason: 'completed' }, 'x', [], false), 'done');
    assert.equal(mapIssueStatus({ ...open, state: 'closed', state_reason: 'completed' }, 'x', ['x'], false), 'available');
    assert.equal(mapIssueStatus({ ...open, state: 'closed', state_reason: null }, 'x', [], false), 'done');
    assert.equal(mapIssueStatus(null, 'x', ['x'], false), null, 'a shipped name without an issue is not a status');
    assert.equal(mapIssueStatus(null, 'x', [], true), 'available');
  }

  // ─── 5. Store: migration, tolerant load, atomic save, size cap, ids ────────────────────────────
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rds-tool-requests-'));
  {
    const migrated = migrateToolRequestsFile({
      schema_version: 1,
      requests: [{ id: 'tr_old', proposed_name: 'old_tool', summary: 's', problem: 'p', created_at: '2026-01-01T00:00:00.000Z' }, 'junk', { no_id: true }, { id: 'tr_old' }],
      declined_hashes: ['h1', 'h1', 5],
      daily: 'nope'
    });
    assert.equal(migrated.requests.length, 1, 'junk + duplicate ids dropped');
    const r = migrated.requests[0];
    assert.equal(r.updated_at, '2026-01-01T00:00:00.000Z');
    assert.deepEqual(
      [r.state, r.archived, r.reports_count, r.origin, r.agent_client, r.reported_model, r.rds_version, r.efficiency_impact, r.efficiency_note, r.workaround_used, r.marked_available, r.status_changed_at, r.category, r.impact],
      ['new', false, 1, 'agent', null, null, 'unknown', 'none', null, null, false, null, 'other', 'nice_to_have']
    );
    assert.deepEqual([r.existing_tools_considered, r.proposed_inputs, r.extra_context, r.history, r.sanitizer_flags, r.issue], [[], [], [], [], [], null]);
    assert.deepEqual(migrated.declined_hashes, ['h1']);
    assert.deepEqual(migrated.daily, { day: '', count: 0 });
    assert.deepEqual(migrateToolRequestsFile(null).requests, []);
    assert.deepEqual(migrateToolRequestsFile([1, 2]).requests, []);
    // issue migration: updated_at must be a date, number a positive integer
    const issueUrl = `${GITHUB_REPO_URL}/issues/7`;
    assert.equal(migrateIssue({ url: issueUrl, number: 7, updated_at: 'not-a-date' })?.updated_at, null);
    assert.equal(migrateIssue({ url: issueUrl, number: 7, updated_at: '2026-10-06T00:00:00Z' })?.updated_at, '2026-10-06T00:00:00Z');
    assert.equal(migrateIssue({ url: issueUrl, number: 1.5 }), null);
    assert.equal(migrateIssue({ url: issueUrl, number: 0 }), null);
    assert.equal(migrateIssue({ url: issueUrl, number: '7' }), null);

    const file = path.join(tmpDir, 'nested', 'tool-requests.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{ not json');
    const store = new ToolRequestsStore(file, { now: fixedNow });
    store.load();
    assert.deepEqual(store.all(), [], 'malformed file → empty store, no throw');
    let changes = 0;
    const off = store.onChange(() => changes++);
    store.insert(stampRecord(good(), 'tr_s1'));
    assert.equal(store.save(), true);
    assert.equal(changes, 1);
    assert.equal(fs.existsSync(`${file}.tmp`), false, 'tmp renamed away');
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    const reloaded = new ToolRequestsStore(file);
    reloaded.load();
    assert.equal(reloaded.get('tr_s1')?.summary, good().summary);
    assert.equal(store.update('tr_s1', (x) => void (x.summary = 'changed'))?.updated_at, '2026-10-07T12:00:00.000Z');
    assert.equal(store.update('missing', () => undefined), null);
    // size cap: refused, listener not fired, disk untouched
    const before = fs.readFileSync(file, 'utf8');
    store.insert(stampRecord(good(), 'tr_big', { problem: 'x'.repeat(5 * 1024 * 1024) }));
    assert.equal(store.save(), false);
    assert.equal(changes, 1);
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    store.remove(['tr_big']);
    off();
    assert.equal(store.save(), true);
    assert.equal(changes, 1, 'unsubscribed');
    // the shared atomic writer: mkdir -p, tmp cleaned up on failure, error rethrown
    const exportPath = path.join(tmpDir, 'deeper', 'export.json');
    writeFileAtomic(exportPath, '{"a":1}');
    assert.equal(fs.readFileSync(exportPath, 'utf8'), '{"a":1}');
    assert.equal(fs.existsSync(`${exportPath}.tmp`), false);
    assert.throws(() => writeFileAtomic(path.join(exportPath, 'not-a-dir', 'x.json'), 'x'));

    const ids = new Set(Array.from({ length: 1000 }, () => newRequestId(fixedNow())));
    assert.equal(ids.size, 1000);
    for (const id of ids) assert.match(id, /^tr_[0-9a-z]+$/);
    assert.ok(newRequestId(new Date(1_700_000_000_000)) < newRequestId(new Date(1_700_000_001_000)), 'time-sortable');
  }

  // ─── 6. Known-context provider ─────────────────────────────────────────────────────────────────
  {
    let appQueries = 0;
    const provider = createKnownContextProvider(
      {
        getDeviceNames: () => ['Living Room ', 'TV', 'Roku Ultra', 'living room', 'Home', 'Office', 'Kids Room'],
        getDeviceSerials: () => ['YH00AE123456', 'YH00AE123456', 'ABC'],
        getReachableDeviceIps: () => ['10.0.0.5', '10.0.0.6'],
        queryAppNames: async (ip) => {
          appQueries++;
          if (ip === '10.0.0.6') throw new Error('offline');
          return ['Pluto TV', 'My QA Channel', 'The Roku Channel', 'Max', 'News'];
        },
        getNetworkHosts: () => ['cdn.partner.example', 'cdn.partner.example']
      },
      { ttlMs: 40 }
    );
    assert.deepEqual(provider.snapshot(), ['Living Room', 'YH00AE123456', 'cdn.partner.example'], 'deduped, ≥4 chars, platform-only and common-word names dropped, serials kept verbatim');
    await provider.refresh();
    assert.deepEqual(provider.snapshot(), ['Living Room', 'YH00AE123456', 'Pluto TV', 'My QA Channel', 'cdn.partner.example']);
    assert.equal(appQueries, 2);
    await provider.refresh();
    assert.equal(appQueries, 3, 'cached ip skipped, failed ip retried');
    await new Promise((r) => setTimeout(r, 60));
    await provider.refresh();
    assert.equal(appQueries, 5, 'ttl expired → re-queried');
  }

  // ─── 7. Settings helpers ───────────────────────────────────────────────────────────────────────
  {
    assert.equal(readToolRequestsEnabledSetting({}), 'unset');
    assert.equal(readToolRequestsEnabledSetting({ toolRequestsEnabled: true }), 'on');
    assert.equal(readToolRequestsEnabledSetting({ toolRequestsEnabled: false }), 'off');
    assert.equal(readToolRequestsEnabledSetting({ toolRequestsEnabled: 'false' }), 'unset');
    assert.equal(isToolRequestsEnabled({}), true);
    assert.equal(isToolRequestsEnabled({ toolRequestsEnabled: false }), false);
  }

  // ─── 8. Service: request() pipeline + lifecycle against a temp-dir store ───────────────────────
  let clock = new Date(2026, 9, 7, 10, 0, 0);
  const now = () => new Date(clock.getTime());
  const tick = (ms: number) => void (clock = new Date(clock.getTime() + ms));
  const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const file = path.join(tmpDir, 'service', 'tool-requests.json');
  const store = new ToolRequestsStore(file, { now });
  store.load();
  let settings: Record<string, unknown> = {};
  const opened: string[] = [];
  const copied: string[] = [];
  /** What main.ts's getKnownToolNames() would answer: empty = no agent has reported a list yet. */
  let liveNames: string[] = [];
  let appNames = ['Pluto TV'];
  const known = createKnownContextProvider(
    { getDeviceNames: () => ['Living Room'], getDeviceSerials: () => [], getReachableDeviceIps: () => ['10.0.0.5'], queryAppNames: async () => appNames, getNetworkHosts: () => [] },
    { ttlMs: 0 }
  );
  const statusScript: Scripted[] = [];
  const statusFetch = makeFetch(statusScript);
  const svc = createToolRequestsService({
    store,
    knownContext: known,
    loadSettings: () => settings,
    saveSettings: (s) => {
      settings = s;
      return true;
    },
    rdsVersion: '1.3.1',
    openExternal: async (u) => void opened.push(u),
    copyToClipboard: (t) => void copied.push(t),
    getKnownToolNames: () => liveNames,
    fetchImpl: statusFetch.impl,
    now
  });
  const ctx = (session: string): AgentCallContext => ({ agent_client: { name: 'cursor', version: '1.2.3' }, session_id: session });
  let changeEvents = 0;
  svc.onChange(() => changeEvents++);
  {
    // disabled
    settings = { toolRequestsEnabled: false };
    assert.equal(svc.isEnabled(), false);
    assert.equal((await svc.request(good(), KNOWN_TOOLS, ctx('S0'))).result, 'disabled');
    assert.equal((await svc.addContext('x', 'note', undefined, ctx('S0'))).result, 'disabled');
    settings = {};
    assert.equal(svc.isEnabled(), true, 'unset → enabled');

    // known context is refreshed before sanitizing (app name arrives via queryAppNames)
    const leak = await svc.request({ ...good(), problem: 'Pluto TV shows the issue' }, KNOWN_TOOLS, ctx('S1'));
    assert.equal(leak.result, 'rejected_sensitive');
    const bad = await svc.request({ ...good(), category: 'web' }, KNOWN_TOOLS, ctx('S1'));
    assert.equal(bad.result, 'invalid_field');

    // created
    const created = await svc.request(good(), KNOWN_TOOLS, ctx('S1'));
    assert.equal(created.result, 'created');
    const id1 = created.result === 'created' ? created.id : '';
    assert.match(id1, /^tr_/);
    if (created.result === 'created') assert.match(created.next_step, /Tool Requests/);
    assert.equal(changeEvents, 1);
    const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(onDisk.requests[0].id, id1);
    assert.equal(onDisk.requests[0].state, 'new');
    assert.deepEqual(onDisk.requests[0].history.map((h: { event: string }) => h.event), ['created']);
    assert.deepEqual(onDisk.requests[0].agent_client, { name: 'cursor', version: '1.2.3' });
    assert.equal(onDisk.requests[0].reported_model, 'gpt-x');
    assert.equal(onDisk.requests[0].rds_version, '1.3.1');
    assert.deepEqual(onDisk.daily, { day: localDay(now()), count: 1 });
    assert.equal(svc.getBadgeCount(), 1);

    // duplicate_of: matches + draft, nothing stored, band only
    const dup = await svc.request({ ...good(), proposed_name: 'check_request_status' }, KNOWN_TOOLS, ctx('S2'));
    assert.equal(dup.result, 'duplicate_of');
    if (dup.result === 'duplicate_of') {
      assert.equal(dup.matches.length, 1);
      assert.equal(dup.matches[0].id, id1);
      assert.equal(dup.matches[0].similarity, 'high');
      assert.equal('score' in dup.matches[0], false);
      assert.ok(dup.issue_draft.body.includes('Possible duplicate of an existing request: assert\\_request\\_status — Assert that a captured request returned a specific HTTP status'));
      assert.equal(dup.issue_draft.title, '[MCP Tool Request] Assert that a captured request returned a specific HTTP status');
      assert.ok(dup.issue_draft.url.startsWith(`${GITHUB_REPO_URL}/issues/new?title=`));
      assert.ok(dup.issue_draft.body.includes('**Agent:** cursor 1.2.3'), 'draft follows the include-agent-info default (on)');
      assert.match(dup.next_step, /^A similar request already exists\./);
    }
    assert.equal(store.all().length, 1, 'duplicate stores nothing');
    assert.equal(changeEvents, 1);

    // already_available: no draft, nothing stored
    const avail = await svc.request({ ...good(), proposed_name: 'screenshot' }, KNOWN_TOOLS, ctx('S2'));
    assert.deepEqual(Object.keys(avail).sort(), ['next_step', 'result', 'tool']);
    assert.equal(avail.result, 'already_available');
    if (avail.result === 'already_available') assert.equal(avail.tool, 'screenshot');
    assert.equal(store.all().length, 1);

    // per-session cap: duplicates count, then a genuinely new request is refused for that session only
    for (let i = 0; i < TOOL_REQUEST_RATE_LIMITS.perSession; i++) assert.equal((await svc.request(good(), KNOWN_TOOLS, ctx('S3'))).result, 'duplicate_of');
    const capped = await svc.request(other(), KNOWN_TOOLS, ctx('S3'));
    assert.equal(capped.result, 'rate_limited');
    if (capped.result === 'rate_limited') assert.match(capped.reason, /session/);
    assert.equal((await svc.request(other(), KNOWN_TOOLS, ctx('S4'))).result, 'created', 'another session is unaffected');
    assert.equal(store.all().length, 2);
    const id2 = store.all()[1].id;

    // per-day cap (persisted) + rollover at local midnight
    const focus = (): Record<string, unknown> => ({
      ...other(),
      proposed_name: 'list_focus_chain',
      summary: 'Return the chain of focused nodes from the scene root',
      problem: 'Finding which node owns focus required walking the tree manually with many inspector calls.'
    });
    store.file().daily.count = TOOL_REQUEST_RATE_LIMITS.perDay;
    const daily = await svc.request(focus(), KNOWN_TOOLS, ctx('S5'));
    assert.equal(daily.result, 'rate_limited');
    if (daily.result === 'rate_limited') assert.match(daily.reason, /today/);
    tick(24 * 60 * 60 * 1000);
    const afterMidnight = await svc.request(focus(), KNOWN_TOOLS, ctx('S5'));
    assert.equal(afterMidnight.result, 'created');
    assert.deepEqual(store.file().daily, { day: localDay(now()), count: 1 });
    const id3 = afterMidnight.result === 'created' ? afterMidnight.id : '';

    // queue_full: 100 non-archived → refused; archiving frees it
    const filler: string[] = [];
    for (let i = store.all().filter((r) => !r.archived).length; i < TOOL_REQUEST_RATE_LIMITS.maxNonArchived; i++) {
      const rec = stampRecord({ ...other(), proposed_name: `filler_${i}`, summary: `Filler number ${i} about topic ${i * 7}`, problem: `Unrelated filler problem text ${i} ${i * 3} ${i * 11}` }, `tr_fill${i}`);
      store.insert(rec);
      filler.push(rec.id);
    }
    const rendezvous = (): Record<string, unknown> => ({
      ...other(),
      proposed_name: 'count_rendezvous',
      summary: 'Count rendezvous events for a task node over a window',
      problem: 'Rendezvous counts had to be scraped from console text across many pages of output.'
    });
    const full = await svc.request(rendezvous(), KNOWN_TOOLS, ctx('S6'));
    assert.equal(full.result, 'queue_full');
    svc.setArchived(filler, true);
    assert.ok(store.all().every((r) => !filler.includes(r.id) || r.archived));
    const freed = await svc.request(rendezvous(), KNOWN_TOOLS, ctx('S6'));
    assert.equal(freed.result, 'created');
    svc.delete(filler, false);
    assert.equal(store.all().length, 4);

    // list(): archived hidden by default, category + query filters, compact entries only
    svc.setArchived([id3], true);
    assert.deepEqual(
      svc.list({}, KNOWN_TOOL_NAMES).map((e) => e.id),
      store
        .all()
        .filter((r) => !r.archived)
        .map((r) => r.id)
    );
    assert.equal(svc.list({ include_archived: true }, KNOWN_TOOL_NAMES).length, 4);
    assert.deepEqual(svc.list({ category: 'network' }, KNOWN_TOOL_NAMES).map((e) => e.id), [id1]);
    assert.deepEqual(svc.list({ query: 'HTTP status' }, KNOWN_TOOL_NAMES).map((e) => e.id), [id1]);
    assert.deepEqual(svc.list({ query: 'nothing matches this' }, KNOWN_TOOL_NAMES), []);
    assert.deepEqual(Object.keys(svc.list({}, KNOWN_TOOL_NAMES)[0]).sort(), ['id', 'issue_status', 'proposed_name', 'reports_count', 'state', 'summary']);
    svc.setArchived([id3], false);

    // addContext: sanitized (known context refreshed first), 1 per session per request, 3 total, bumps reports_count
    assert.equal((await svc.addContext(id1, 'see 10.0.0.1', undefined, ctx('S7'))).result, 'rejected_sensitive');
    const emptyNote = await svc.addContext(id1, '', undefined, ctx('S7'));
    assert.equal(emptyNote.result, 'invalid_field', 'shape/length failures use their real code');
    if (emptyNote.result === 'invalid_field') assert.equal(emptyNote.field, 'note');
    assert.equal((await svc.addContext(id1, 'x'.repeat(201), undefined, ctx('S7'))).result, 'invalid_field');
    appNames = ['Pluto TV', 'Zorbo Player'];
    assert.equal((await svc.addContext(id1, 'Zorbo Player shows the same gap', undefined, ctx('S7'))).result, 'rejected_sensitive', 'an app installed since the last request is known by the time the note is sanitized');
    assert.equal((await svc.addContext('nope', 'Hit it again', undefined, ctx('S7'))).result, 'not_found');
    assert.equal((await svc.addContext(42, 'Hit it again', undefined, ctx('S7'))).result, 'not_found');
    assert.deepEqual(await svc.addContext(id1, 'Hit the same gap while checking <endpoint>', 'claude-y', ctx('S7')), { result: 'updated', id: id1, reports_count: 2 });
    assert.equal((await svc.addContext(id1, 'Again in this session', undefined, ctx('S7'))).result, 'rate_limited');
    assert.equal((await svc.addContext(id1, 'Second note', undefined, ctx('S8'))).result, 'updated');
    assert.equal((await svc.addContext(id1, 'Third note', undefined, ctx('S9'))).result, 'updated');
    assert.equal((await svc.addContext(id1, 'Fourth note', undefined, ctx('S10'))).result, 'rate_limited');
    const r1 = store.get(id1) as ToolRequestRecord;
    assert.equal(r1.reports_count, 4);
    assert.equal(r1.extra_context.length, 3);
    assert.deepEqual(r1.extra_context[0], { at: now().toISOString(), agent_client: { name: 'cursor', version: '1.2.3' }, reported_model: 'claude-y', note: 'Hit the same gap while checking <endpoint>' });
    assert.equal(r1.history.filter((h) => h.event === 'context_added').length, 3);

    // previously_declined: delete with "Don't suggest this again" → hash only, no draft, same name+summary refused
    const declinedTarget = await svc.request(
      { ...other(), proposed_name: 'read_registry_section', summary: 'Read every key of one registry section at once', problem: 'Registry inspection meant a separate call per key with no way to dump a whole section.' },
      KNOWN_TOOLS,
      ctx('S11')
    );
    assert.equal(declinedTarget.result, 'created');
    const declinedId = declinedTarget.result === 'created' ? declinedTarget.id : '';
    svc.delete([declinedId], true);
    assert.equal(store.get(declinedId), null);
    assert.equal(store.file().declined_hashes.length, 1);
    assert.equal(JSON.stringify(store.file()).includes('registry section'), false, 'declined content is not kept');
    const declined = await svc.request(
      // Same name, same summary modulo case/whitespace → same declined hash (the name itself must still be
      // valid snake_case: an upper-cased name is an `invalid_field`, not a hash-evasion path).
      { ...other(), proposed_name: 'read_registry_section', summary: '  read every key of ONE   registry section at once ', problem: 'Totally different problem wording about registry access patterns and bulk reads.' },
      KNOWN_TOOLS,
      ctx('S11')
    );
    assert.deepEqual(Object.keys(declined).sort(), ['next_step', 'result']);
    assert.equal(declined.result, 'previously_declined');
    svc.delete([id2], false);
    assert.equal(store.file().declined_hashes.length, 1, 'plain delete keeps nothing');

    // update → reviewed, re-sanitized, flags cleared; unknown id; URL rejected; tool-name list rules
    store.update(id1, (r) => void (r.sanitizer_flags = [{ field: 'summary', reason: 'stale' }]));
    const upd = svc.update(id1, { summary: 'Assert that a captured request returned the expected HTTP status' });
    assert.ok(upd.ok);
    if (upd.ok) {
      assert.equal(upd.request.state, 'reviewed');
      assert.equal(upd.request.summary, 'Assert that a captured request returned the expected HTTP status');
      assert.deepEqual(upd.request.sanitizer_flags, []);
      assert.equal(upd.request.history.at(-1)?.event, 'edited');
    }
    const updBad = svc.update(id1, { problem: 'see https://leak.example.com' });
    assert.equal(updBad.ok, false);
    if (!updBad.ok) assert.equal(updBad.error.code, 'rejected_sensitive');
    const updMissing = svc.update('nope', {});
    assert.equal(updMissing.ok, false);
    if (!updMissing.ok) assert.equal(updMissing.error.code, 'not_found');
    // existing_tools_considered: no live list → shape only (snake_case); live list → membership too
    assert.deepEqual(liveNames, []);
    assert.equal(svc.update(id1, { existing_tools_considered: ['screenshot'] }).ok, true, 'no live list → a snake_case name is accepted by shape');
    const updUrl = svc.update(id1, { existing_tools_considered: ['https://evil.example.com/x', 'Any Text Here'] });
    assert.equal(updUrl.ok, false, 'no live list → a URL / app title is still never a tool name');
    if (!updUrl.ok) assert.equal(updUrl.error.code, 'invalid_field');
    liveNames = ['other_tool'];
    assert.equal(svc.update(id1, { existing_tools_considered: ['screenshot'] }).ok, false, 'live list given → validated against it');
    liveNames = KNOWN_TOOL_NAMES;
    assert.equal(svc.update(id1, { existing_tools_considered: ['screenshot'] }).ok, true);
    assert.equal(svc.update(id1, { reported_model: null }).ok, true);
    assert.equal(store.get(id1)?.reported_model, null);

    // dismiss ⇄ restore, archive ⇄ unarchive, badge count; editing a dismissed request keeps it dismissed
    svc.setDismissed([id1], true);
    assert.equal(store.get(id1)?.state, 'dismissed');
    svc.setDismissed([id1], true);
    assert.equal(store.get(id1)?.history.filter((h) => h.event === 'dismissed').length, 1, 'idempotent');
    assert.equal(svc.update(id1, { summary: 'Assert that a captured request returned the expected HTTP status code' }).ok, true);
    assert.equal(store.get(id1)?.state, 'dismissed', 'an edit does not silently un-dismiss');
    svc.setDismissed([id1], false);
    assert.equal(store.get(id1)?.state, 'reviewed');
    assert.equal(store.get(id1)?.history.at(-1)?.event, 'undismissed');
    svc.setArchived([id1], true);
    assert.equal(store.get(id1)?.archived, true);
    assert.equal(store.get(id1)?.history.at(-1)?.event, 'archived');
    svc.setArchived([id1], false);
    assert.equal(store.get(id1)?.history.at(-1)?.event, 'unarchived');
    assert.equal(svc.getBadgeCount(), store.all().filter((r) => r.state === 'new' && !r.archived).length);

    // merge: counts + notes (deduped) + issue adoption, others removed
    const mergeSrc = await svc.request(
      // A reworded near-duplicate of id3 (the focus-chain request) — `other()`'s own near-duplicate, id2, was deleted above.
      { ...other(), proposed_name: 'get_focus_chain', summary: 'Return the chain of focused nodes starting from the scene root', problem: 'Finding which node owns focus required walking the node tree manually with many inspector calls.' },
      KNOWN_TOOLS,
      ctx('S12')
    );
    assert.equal(mergeSrc.result, 'duplicate_of', 'the near-duplicate of id3 is flagged, so insert it directly for the merge test');
    const mergeId = 'tr_mergesrc';
    store.insert(
      stampRecord({ ...other(), proposed_name: 'wait_until_rendered' }, mergeId, {
        reports_count: 2,
        extra_context: [
          { at: 'x', agent_client: null, reported_model: null, note: 'Shared note' },
          { at: 'y', agent_client: null, reported_model: null, note: 'Unique note' }
        ]
      })
    );
    store.update(id3, (r) => void r.extra_context.push({ at: 'z', agent_client: null, reported_model: null, note: 'Shared note' }));
    assert.equal(svc.linkIssue(mergeId, `${GITHUB_REPO_URL}/issues/77`).ok, true);
    const merged = svc.merge(id3, [mergeId, 'missing', id3]);
    assert.equal(merged?.id, id3);
    assert.equal(merged?.reports_count, 3);
    assert.deepEqual(merged?.extra_context.map((n) => n.note), ['Shared note', 'Unique note']);
    assert.equal(merged?.issue?.number, 77, 'primary had no issue → adopts the other one');
    assert.equal(merged?.state, 'submitted');
    assert.equal(merged?.history.at(-1)?.event, 'merged');
    assert.equal(store.get(mergeId), null);
    assert.equal(svc.merge('missing', [id1]), null);

    // link / submit / markSubmitted / markAvailable
    const link = svc.linkIssue(id1, `${GITHUB_REPO_URL}/issues/42`);
    assert.ok(link.ok);
    if (link.ok) {
      assert.equal(link.request.state, 'submitted');
      assert.deepEqual(link.request.issue, { url: `${GITHUB_REPO_URL}/issues/42`, number: 42, state: 'open', state_reason: null, labels: [], assignee: null, updated_at: null, etag: null, last_checked: null, last_error: null });
      assert.equal(link.request.history.at(-1)?.event, 'linked');
    }
    assert.deepEqual(svc.linkIssue(id1, 'https://github.com/other/repo/issues/1'), { ok: false, error: "This issue isn't in this app's repository." });
    assert.equal(svc.linkIssue(id1, `${GITHUB_REPO_URL}/pull/1`).ok, false);
    assert.equal(svc.linkIssue('missing', `${GITHUB_REPO_URL}/issues/1`).ok, false);
    assert.equal(svc.update(id1, { summary: 'Assert that a captured request returned the expected status' }).ok, true);
    assert.equal(store.get(id1)?.state, 'submitted', 'editing a submitted request keeps it submitted');
    // restoring a dismissed request that has a linked issue gives back 'submitted', not 'reviewed'
    svc.setDismissed([id1], true);
    svc.setDismissed([id1], false);
    assert.equal(store.get(id1)?.state, 'submitted');

    const sub = await svc.submit(id1, false);
    assert.deepEqual(sub, { opened: true, copiedBody: false, url: svc.issueDraft(id1, false)?.url });
    assert.deepEqual(opened, [sub.url]);
    assert.equal(copied.length, 0);
    assert.equal(svc.issueDraft(id1, false)?.body.includes('**Agent:**'), false);
    store.insert(stampRecord(good(), 'tr_long', { problem: 'word '.repeat(1500) }));
    const longSub = await svc.submit('tr_long', true);
    assert.equal(longSub.opened, true);
    assert.equal(longSub.copiedBody, true);
    assert.equal(copied.length, 1);
    assert.ok(copied[0].startsWith('> Generated from an AI agent request'));
    assert.equal(new URL(longSub.url).searchParams.get('body'), null);
    store.remove(['tr_long']);
    assert.equal((await svc.submit('missing', true)).opened, false);
    assert.equal(svc.issueDraft('missing', true), null);
    // Submit-sheet edits travel verbatim; blank fields fall back to the generated draft.
    const edited = await svc.submit(id1, false, { title: 'My own title', body: 'My own **body**' });
    assert.equal(edited.opened, true);
    assert.equal(new URL(edited.url).searchParams.get('title'), 'My own title');
    assert.equal(new URL(edited.url).searchParams.get('body'), 'My own **body**');
    const blank = await svc.submit(id1, false, { title: '   ', body: '' });
    assert.equal(blank.url, svc.issueDraft(id1, false)?.url, 'blank edits fall back to the generated draft');
    const longEdit = await svc.submit(id1, false, { title: 'T', body: 'x'.repeat(9000) });
    assert.equal(longEdit.copiedBody, true);
    assert.equal(copied[copied.length - 1], 'x'.repeat(9000), 'an over-long edited body is what gets copied');
    assert.equal(new URL(longEdit.url).searchParams.get('body'), null);
    const longTitle = await svc.submit(id1, false, { title: 'T'.repeat(9000), body: 'b' });
    assert.equal(new URL(longTitle.url).searchParams.get('title')?.length, 256, 'an edited title is capped at GitHub\'s limit');

    const fresh = await svc.request(
      { ...other(), proposed_name: 'dump_registry_section', summary: 'Dump all keys of a registry section in one call', problem: 'Registry inspection meant a separate call per key with no way to dump a whole section.' },
      KNOWN_TOOLS,
      ctx('S13')
    );
    assert.equal(fresh.result, 'created');
    const id4 = fresh.result === 'created' ? fresh.id : '';
    svc.markSubmitted(id4, true);
    assert.equal(store.get(id4)?.state, 'submitted');
    assert.equal(store.get(id4)?.history.at(-1)?.event, 'submitted');
    svc.markSubmitted(id4, true);
    assert.equal(store.get(id4)?.history.filter((h) => h.event === 'submitted').length, 1, 're-marking is a no-op');
    svc.markSubmitted(id4, false);
    assert.equal(store.get(id4)?.state, 'reviewed', 'unmarking restores reviewed');
    assert.equal(store.get(id4)?.history.at(-1)?.event, 'unsubmitted');
    svc.markSubmitted(id1, false);
    assert.equal(store.get(id1)?.state, 'submitted', 'a linked request stays submitted');
    svc.markSubmitted(id4, true);
    svc.markAvailable(id4, true);
    assert.equal(store.get(id4)?.marked_available, true);
    assert.equal(store.get(id4)?.status_changed_at, now().toISOString());
    assert.equal(store.get(id4)?.history.at(-1)?.event, 'marked_available');
    assert.equal(svc.list({}, []).find((e) => e.id === id4)?.issue_status, 'available');
    svc.markAvailable(id4, false);
    assert.equal(svc.list({}, []).find((e) => e.id === id4)?.issue_status, null);
    assert.equal(store.get(id4)?.history.at(-1)?.event, 'unmarked_available', 'un-marking is recorded too');
    // the manual mark overrides an OPEN issue too, and only a real status change stamps status_changed_at
    assert.equal(svc.linkIssue(id4, `${GITHUB_REPO_URL}/issues/43`).ok, true);
    tick(1000);
    svc.markAvailable(id4, true);
    assert.equal(svc.list({}, []).find((e) => e.id === id4)?.issue_status, 'available', 'Mark as Available wins over an open issue');
    assert.equal(store.get(id4)?.status_changed_at, now().toISOString());
    svc.markAvailable(id4, false);
    assert.equal(svc.list({}, []).find((e) => e.id === id4)?.issue_status, 'open');
    store.update(id4, (r) => void (r.issue = null));

    // refreshIssueStatuses: throttle, force + ETag, status_changed detection, errors never throw
    statusScript.push(json(200, { state: 'open', labels: [{ name: 'In Progress' }], assignee: null, updated_at: '2026-10-06T00:00:00Z' }, { etag: 'W/"1"' }));
    statusScript.push(json(200, { state: 'open', labels: [], assignee: null, updated_at: '2026-10-06T00:00:00Z' }, { etag: 'W/"2"' }));
    const refresh1 = await svc.refreshIssueStatuses({ knownToolNames: KNOWN_TOOL_NAMES });
    // id1: open → in_progress (changed). id3: linked as open, GitHub confirms open → not a change.
    assert.deepEqual(refresh1, { changed: [id1], errors: [], throttled: [] });
    assert.equal(store.get(id1)?.issue?.etag, 'W/"1"');
    assert.equal(store.get(id1)?.status_changed_at, now().toISOString());
    assert.equal(store.get(id1)?.history.at(-1)?.event, 'status_changed');
    assert.equal(svc.list({}, KNOWN_TOOL_NAMES).find((e) => e.id === id1)?.issue_status, 'in_progress');
    assert.equal(svc.list({}, KNOWN_TOOL_NAMES).find((e) => e.id === id3)?.issue_status, 'open');
    assert.equal(statusFetch.calls.length, 2);
    const refresh2 = await svc.refreshIssueStatuses({ knownToolNames: KNOWN_TOOL_NAMES });
    assert.deepEqual(refresh2, { changed: [], errors: [], throttled: [id1, id3] });
    assert.equal(statusFetch.calls.length, 2, 'throttled → no network');
    const updatedBefore = store.get(id1)?.updated_at;
    tick(1000);
    statusScript.push(new Response(null, { status: 304 }));
    const refresh3 = await svc.refreshIssueStatuses({ ids: [id1], force: true, knownToolNames: KNOWN_TOOL_NAMES });
    assert.deepEqual(refresh3, { changed: [], errors: [], throttled: [] });
    assert.equal(statusFetch.calls.at(-1)?.headers['If-None-Match'], 'W/"1"');
    assert.equal(store.get(id1)?.issue?.last_checked, now().toISOString());
    assert.equal(store.get(id1)?.updated_at, updatedBefore, 'an unchanged status does not bump updated_at');
    statusScript.push(json(403, {}, { 'x-ratelimit-remaining': '0' }));
    const refresh4 = await svc.refreshIssueStatuses({ ids: [id1], force: true, knownToolNames: KNOWN_TOOL_NAMES });
    assert.equal(refresh4.errors.length, 1);
    assert.match(refresh4.errors[0].error, /rate limit/);
    assert.equal(svc.list({}, KNOWN_TOOL_NAMES).find((e) => e.id === id1)?.issue_status, 'in_progress', 'error keeps the last known status');
    statusScript.push(json(200, { state: 'closed', state_reason: 'completed', labels: [], assignee: null, updated_at: '2026-10-07T00:00:00Z' }));
    const refresh5 = await svc.refreshIssueStatuses({ ids: [id1], force: true, knownToolNames: KNOWN_TOOL_NAMES });
    assert.deepEqual(refresh5.changed, [id1]);
    assert.equal(svc.list({}, KNOWN_TOOL_NAMES).find((e) => e.id === id1)?.issue_status, 'done');
    assert.equal(svc.list({}, [...KNOWN_TOOL_NAMES, 'assert_request_status']).find((e) => e.id === id1)?.issue_status, 'available', 'shipped tool name → available');
    // a shipped name already reads Available: ticking Mark as Available then changes nothing and stamps nothing
    liveNames = [...KNOWN_TOOL_NAMES, 'assert_request_status'];
    const stampBefore = store.get(id1)?.status_changed_at;
    const historyBefore = store.get(id1)?.history.length;
    svc.markAvailable(id1, true);
    assert.equal(store.get(id1)?.marked_available, true);
    assert.equal(store.get(id1)?.status_changed_at, stampBefore, 'no status change → no stamp');
    assert.equal(store.get(id1)?.history.length, (historyBefore ?? 0) + 1, 'the user action is recorded even without a status change');
    assert.equal(store.get(id1)?.history.at(-1)?.event, 'marked_available');
    svc.markAvailable(id1, false);
    liveNames = KNOWN_TOOL_NAMES;
    tick(11 * 60 * 1000);
    statusScript.push(new Error('offline'));
    const refresh6 = await svc.refreshIssueStatuses({ ids: [id1, 'missing', id4], knownToolNames: KNOWN_TOOL_NAMES });
    assert.deepEqual(refresh6, { changed: [], errors: [{ id: id1, error: 'offline' }], throttled: [] }, 'unlinked + unknown ids are skipped, offline is reported');

    // recheckStoredRequest flags stored text a stricter sanitizer now rejects — and getAll() applies it (section 13.3)
    store.insert(stampRecord(good(), 'tr_flag', { summary: 'Leaks https://x.example.com', extra_context: [{ at: 'a', agent_client: null, reported_model: null, note: 'see 10.0.0.1' }] }));
    assert.deepEqual(
      recheckStoredRequest(store.get('tr_flag') as ToolRequestRecord, { knownContext: [], knownToolNames: KNOWN_TOOL_NAMES }).map((f) => f.field),
      ['summary', 'extra_context[0].note']
    );
    const eventsBeforeList = changeEvents;
    const listed = svc.getAll();
    assert.deepEqual(
      listed.find((r) => r.id === 'tr_flag')?.sanitizer_flags.map((f) => f.field),
      ['summary', 'extra_context[0].note'],
      'getAll() re-checks every stored record'
    );
    assert.equal(changeEvents, eventsBeforeList + 1, 'changed flags are persisted once');
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).requests.find((r: ToolRequestRecord) => r.id === 'tr_flag').sanitizer_flags.length, 2);
    svc.getAll();
    assert.equal(changeEvents, eventsBeforeList + 1, 'unchanged flags → no save');
    assert.ok(listed.filter((r) => r.id !== 'tr_flag').every((r) => r.sanitizer_flags.length === 0), 'clean records stay unflagged');
    store.remove(['tr_flag']);

  }

  // ─── 9. Export shape + import (hostile input, same_id newer-wins, similar, new, caps) ──────────
  {
    const exported = svc.exportRequests();
    assert.equal(exported.format, 'rds-tool-requests');
    assert.equal(exported.version, 1);
    assert.equal(exported.rds_version, '1.3.1');
    assert.equal(exported.exported_at, now().toISOString());
    assert.equal(exported.requests.length, store.all().length);
    for (const r of exported.requests) {
      for (const k of ['history', 'sanitizer_flags', 'status_changed_at']) assert.equal(k in r, false, `${k} stripped`);
      if (r.issue) for (const k of ['etag', 'last_checked', 'last_error']) assert.equal(k in r.issue, false, `issue.${k} stripped`);
    }
    assert.equal('declined_hashes' in exported, false);
    const some = svc.exportRequests([store.all()[0].id]);
    assert.equal(some.requests.length, 1);
    // the export round-trips through the importer unchanged (same ids, not newer → skipped)
    const roundTrip = svc.importPreview(JSON.parse(JSON.stringify(exported)));
    assert.equal(roundTrip.rejected.length, 0);
    assert.ok(roundTrip.candidates.every((c) => c.classification.kind === 'same_id' && !c.classification.incomingIsNewer));

    // not an export file / newer version
    assert.deepEqual(svc.importPreview('garbage').rejected, [{ index: -1, reason: 'Not a rds-tool-requests export file.' }]);
    assert.deepEqual(svc.importPreview({ format: 'rds-tool-requests', version: 1 }).rejected.length, 1);
    assert.equal(svc.importPreview({ format: 'rds-tool-requests', version: 2, requests: [] }).rejected[0].index, -1);

    // hostile items: prototype keys, wrong types, oversize strings, leaked URL, missing id, leaked tool-name list
    const existingId = store.all()[0].id;
    const existing = store.get(existingId) as ToolRequestRecord;
    const existingExport = exported.requests.find((r) => r.id === existingId);
    const hostile = JSON.parse(
      JSON.stringify({
        format: 'rds-tool-requests',
        version: 1,
        requests: [
          {
            ...existingExport,
            id: 'tr_newer',
            foo: 'bar',
            __proto__: { polluted: true },
            constructor: { prototype: { polluted: true } },
            updated_at: '2030-01-01T00:00:00.000Z',
            state: 'bogus',
            reports_count: 'many',
            proposed_name: 'imported_assert_status',
            summary: 'Assert that a captured request returned a specific HTTP status',
            problem: existing.problem
          },
          'string item',
          { ...exported.requests[0], id: 'tr_leak', summary: 'Leaks https://evil.example.com' },
          { ...exported.requests[0], id: 'tr_big', problem: 'x'.repeat(600) },
          { summary: 'no id at all' },
          { ...exported.requests[0], id: 'tr_badnote', proposed_name: 'bad_note_tool', extra_context: [{ note: 'see 10.0.0.1' }] },
          { ...existingExport, updated_at: '2030-01-01T00:00:00.000Z', summary: 'Assert that a captured request returned a newer HTTP status' },
          { ...existingExport, updated_at: '2000-01-01T00:00:00.000Z', summary: 'Assert that a captured request returned an older HTTP status' },
          {
            ...exported.requests[0],
            id: 'tr_brandnew',
            proposed_name: 'brand_new_tool',
            summary: 'Measure how long a deep link takes to reach its content',
            problem: 'Deep link timing had to be inferred from console timestamps spread across many lines.',
            origin: 'agent',
            issue: { url: 'https://github.com/other/repo/issues/3', number: 3, state: 'open' }
          },
          {
            ...exported.requests[0],
            id: 'tr_evil_tools',
            proposed_name: 'evil_tools_list',
            existing_tools_considered: ['https://evil.example.com/track?u=1', 'Acme Streaming Internal App', 'pkg:/source/main.brs']
          },
          {
            ...exported.requests[0],
            id: 'tr_mismatch',
            proposed_name: 'issue_mismatch_tool',
            summary: 'Report the audio output mode negotiated with the display',
            problem: 'The negotiated audio mode had to be inferred from scattered console lines after each launch.',
            issue: { url: `HTTP://github.com/paramount-engineering/roku-dev-studio/issues/5/?utm=x#frag`, number: 999, state: 'open', updated_at: 'not-a-date', labels: ['<b>lbl</b>'] }
          }
        ]
      })
    );
    const preview = svc.importPreview(hostile);
    assert.equal(({} as { polluted?: boolean }).polluted, undefined, 'no prototype pollution');
    assert.deepEqual(
      preview.rejected.map((r) => r.index),
      [1, 2, 3, 4, 5, 9]
    );
    assert.match(preview.rejected[1].reason, /URL/);
    assert.match(preview.rejected[2].reason, /longer than 500/);
    assert.match(preview.rejected[4].reason, /extra_context\[0\]/);
    assert.match(preview.rejected[5].reason, /snake_case tool names/, 'a URL / app title / path in existing_tools_considered rejects the import item');
    assert.deepEqual(
      preview.candidates.map((c) => [c.index, c.classification.kind]),
      [
        [0, 'similar'],
        [6, 'same_id'],
        [7, 'same_id'],
        [8, 'new'],
        [10, 'new']
      ]
    );
    const similar = preview.candidates[0];
    assert.equal(Object.getPrototypeOf(similar.request), Object.prototype);
    assert.equal('foo' in similar.request, false, 'unknown fields dropped');
    assert.equal('polluted' in similar.request, false);
    assert.equal(similar.request.state, 'new', 'invalid state → default');
    assert.equal(similar.request.reports_count, 1, 'invalid count → default');
    assert.equal(similar.request.origin, 'imported');
    if (similar.classification.kind === 'similar') assert.equal(similar.classification.matches[0].id, existingId);
    const newer = preview.candidates[1];
    const older = preview.candidates[2];
    if (newer.classification.kind === 'same_id') assert.equal(newer.classification.incomingIsNewer, true);
    if (older.classification.kind === 'same_id') assert.equal(older.classification.incomingIsNewer, false);
    const brandNew = preview.candidates[3];
    assert.equal(brandNew.request.origin, 'imported');
    assert.equal(brandNew.request.issue, null, "another repo's issue link is dropped");
    const mismatch = preview.candidates[4];
    assert.deepEqual(
      [mismatch.request.issue?.url, mismatch.request.issue?.number, mismatch.request.issue?.updated_at, mismatch.request.issue?.labels],
      [`${GITHUB_REPO_URL}/issues/5`, 5, null, ['<b>lbl</b>']],
      'the issue URL is normalized and its number taken from the URL, never from the file'
    );

    const countBefore = store.all().length;
    const reportsBefore = existing.reports_count;
    // the renderer's copy of the record is never trusted: the index wins, the forged record is ignored
    const forged: ToolRequestImportDecision = {
      candidate: { ...mismatch, request: { ...mismatch.request, id: 'tr_forged', summary: 'Leak https://evil.co/secret', problem: 12345 as unknown as string } },
      action: 'add'
    };
    const unknownIndex: ToolRequestImportDecision = { candidate: { index: 999, request: brandNew.request, classification: { kind: 'new' } }, action: 'add' };
    const summary = svc.importApply([
      { candidate: similar, action: 'merge' },
      { candidate: newer, action: 'add' },
      { candidate: older, action: 'add' },
      { candidate: brandNew, action: 'add' },
      forged,
      unknownIndex
    ]);
    assert.deepEqual(summary, { added: 2, merged: 2, skipped: 2, rejected: 6, saved: true });
    assert.equal(store.all().length, countBefore + 2);
    assert.equal(store.get('tr_newer'), null, 'merged candidate did not stay as its own record');
    assert.equal(store.get(existingId)?.reports_count, reportsBefore + 1);
    assert.equal(store.get(existingId)?.summary, 'Assert that a captured request returned a newer HTTP status', 'newer wins');
    assert.equal(store.get(existingId)?.history.at(-1)?.event, 'imported');
    assert.equal(store.get('tr_brandnew')?.origin, 'imported');
    assert.deepEqual(store.get('tr_brandnew')?.history.map((h) => h.event), ['imported']);
    assert.equal(store.get('tr_forged'), null, 'forged renderer record never stored');
    assert.equal(store.get('tr_mismatch')?.summary, mismatch.request.summary);
    assert.equal(store.get('tr_mismatch')?.issue?.number, 5);
    // keep_both inserts the similar one as its own record; skip skips
    const again = svc.importPreview(hostile);
    const sim = again.candidates.find((c) => c.classification.kind === 'similar') as (typeof again.candidates)[number];
    const summary2 = svc.importApply([
      { candidate: sim, action: 'keep_both' },
      { candidate: again.candidates.find((c) => c.request.id === 'tr_brandnew') as (typeof again.candidates)[number], action: 'skip' }
    ]);
    assert.deepEqual(summary2, { added: 1, merged: 0, skipped: 1, rejected: 6, saved: true });
    assert.equal(store.get('tr_newer')?.origin, 'imported');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).requests.length, store.all().length, 'import saved to disk');
    // the queue cap applies to imports: past maxNonArchived the rest is skipped, and `saved` reports the write
    const bulk = {
      format: 'rds-tool-requests',
      version: 1,
      requests: Array.from({ length: TOOL_REQUEST_RATE_LIMITS.maxNonArchived + 5 }, (_, i) => ({
        ...exported.requests[0],
        id: `tr_bulk${i}`,
        proposed_name: `bulk_tool_${i}`,
        summary: `Bulk import number ${i} about topic ${i * 7}`,
        problem: `Unrelated bulk problem text ${i} ${i * 3} ${i * 11}`
      }))
    };
    const bulkPreview = svc.importPreview(bulk);
    assert.equal(bulkPreview.rejected.length, 0);
    const room = TOOL_REQUEST_RATE_LIMITS.maxNonArchived - store.all().filter((r) => !r.archived).length;
    const bulkSummary = svc.importApply(bulkPreview.candidates.map((c) => ({ candidate: c, action: 'add' as const })));
    assert.deepEqual(bulkSummary, { added: room, merged: 0, skipped: bulkPreview.candidates.length - room, rejected: 0, saved: true });
    assert.equal(store.all().filter((r) => !r.archived).length, TOOL_REQUEST_RATE_LIMITS.maxNonArchived);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).requests.length, store.all().length);
    store.remove(store.all().filter((r) => r.id.startsWith('tr_bulk')).map((r) => r.id));
    store.save();
  }

  // ─── 10. Settings-window IPC: payload coercion with a fake ipcMain + dialog ────────────────────
  {
    const ipcFile = path.join(tmpDir, 'ipc', 'tool-requests.json');
    fs.mkdirSync(path.dirname(ipcFile), { recursive: true });
    // what an older, laxer sanitizer would have stored: a URL inside `problem`
    const stale = { ...stampRecord(good(), 'tr_stale_url'), problem: 'The request to https://api.example.com/v1/items failed every time.' };
    fs.writeFileSync(ipcFile, JSON.stringify({ schema_version: 1, requests: [stale, stampRecord(other(), 'tr_ipc_ok')], declined_hashes: [], daily: { day: '', count: 0 } }));
    const ipcStore = new ToolRequestsStore(ipcFile, { now });
    ipcStore.load();
    let ipcSettings: Record<string, unknown> = {};
    const ipcSvc = createToolRequestsService({
      store: ipcStore,
      knownContext: { snapshot: () => [], refresh: async () => undefined },
      loadSettings: () => ipcSettings,
      saveSettings: (s) => {
        ipcSettings = s;
        return true;
      },
      rdsVersion: '1.3.1',
      openExternal: async () => undefined,
      copyToClipboard: () => undefined,
      getKnownToolNames: () => KNOWN_TOOL_NAMES,
      now
    });
    const handlers = new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>();
    const fakeIpcMain = { handle: (channel: string, fn: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown) => void handlers.set(channel, fn) } as unknown as IpcMain;
    const exportPath = path.join(tmpDir, 'ipc', 'exported.json');
    let importPath = path.join(tmpDir, 'ipc', 'import.json');
    const fakeDialog = {
      showSaveDialog: async () => ({ canceled: false, filePath: exportPath }),
      showOpenDialog: async () => ({ canceled: false, filePaths: [importPath] })
    } as unknown as Electron.Dialog;
    const fanOut: string[] = [];
    const fakeWindow = { isDestroyed: () => false, webContents: { isDestroyed: () => false, send: (ch: string) => void fanOut.push(ch) } } as unknown as Electron.BrowserWindow;
    let clipboardText = '';
    setupToolRequestsIpc(fakeIpcMain, { service: ipcSvc, dialog: fakeDialog, getKnownToolNames: () => KNOWN_TOOL_NAMES, getAllWindows: () => [fakeWindow], ownerWindow: () => null, readClipboardText: () => clipboardText });
    const invoke = (channel: string, payload?: unknown): unknown => (handlers.get(channel) as (e: IpcMainInvokeEvent, p?: unknown) => unknown)({} as IpcMainInvokeEvent, payload);
    assert.ok(handlers.size >= 17, 'every IPC.ToolRequests* channel registered');
    // clipboard check: only an issue URL of THIS repo comes back, parsed; anything else is null
    clipboardText = `  ${GITHUB_REPO_URL}/issues/77?utm=x  `;
    assert.deepEqual(await invoke(IPC.ToolRequestsClipboardIssue), { number: 77, url: `${GITHUB_REPO_URL}/issues/77` });
    clipboardText = 'https://github.com/other/repo/issues/1';
    assert.equal(await invoke(IPC.ToolRequestsClipboardIssue), null);
    clipboardText = `${GITHUB_REPO_URL}/pull/5`;
    assert.equal(await invoke(IPC.ToolRequestsClipboardIssue), null);
    clipboardText = 'just some text';
    assert.equal(await invoke(IPC.ToolRequestsClipboardIssue), null);

    const list = (await invoke(IPC.ToolRequestsList)) as ToolRequestRecord[];
    assert.deepEqual(list.find((r) => r.id === 'tr_stale_url')?.sanitizer_flags.map((f) => f.field), ['problem'], 'List re-checks stored records → flag');
    assert.deepEqual(list.find((r) => r.id === 'tr_ipc_ok')?.sanitizer_flags, []);
    assert.deepEqual(fanOut, [IPC.ToolRequestsChanged], 'the persisted flag change fanned out to the window');

    // coercion: non-string id → not_found, non-object patch → empty patch (record unchanged), booleans must be real booleans
    const badId = (await invoke(IPC.ToolRequestsUpdate, { id: 5, patch: 'x' })) as { ok: boolean; error?: { code: string } };
    assert.equal(badId.ok, false);
    assert.equal(badId.error?.code, 'not_found');
    const noPatch = (await invoke(IPC.ToolRequestsUpdate, { id: 'tr_ipc_ok', patch: 'not an object' })) as { ok: boolean };
    assert.equal(noPatch.ok, true);
    await invoke(IPC.ToolRequestsSetArchived, { ids: ['tr_ipc_ok', 42, null], archived: 'true' });
    assert.equal(ipcStore.get('tr_ipc_ok')?.archived, false, 'a truthy string is not `true`');
    await invoke(IPC.ToolRequestsSetArchived, { ids: ['tr_ipc_ok', 42], archived: true });
    assert.equal(ipcStore.get('tr_ipc_ok')?.archived, true);
    await invoke(IPC.ToolRequestsSetArchived, { ids: ['tr_ipc_ok'], archived: false });
    await invoke(IPC.ToolRequestsSetDismissed, 'garbage');
    await invoke(IPC.ToolRequestsDelete, { ids: 'tr_ipc_ok' });
    assert.ok(ipcStore.get('tr_ipc_ok'), 'ids must be an array');

    // export: written atomically to the picked path
    const exp = (await invoke(IPC.ToolRequestsExport, { ids: ['tr_ipc_ok'] })) as { saved: boolean; path?: string; count?: number };
    assert.deepEqual(exp, { saved: true, path: exportPath, count: 1 });
    assert.equal(fs.existsSync(`${exportPath}.tmp`), false);
    assert.equal(JSON.parse(fs.readFileSync(exportPath, 'utf8')).requests[0].id, 'tr_ipc_ok');

    // import preview via dialog + apply with forged decisions: only { candidate.index, action, mergeIntoId } count
    fs.writeFileSync(
      importPath,
      JSON.stringify({
        format: 'rds-tool-requests',
        version: 1,
        requests: [{ ...JSON.parse(fs.readFileSync(exportPath, 'utf8')).requests[0], id: 'tr_imported', proposed_name: 'imported_tool', summary: 'Measure how long a deep link takes to reach its content', problem: 'Deep link timing had to be inferred from console timestamps spread across many lines.' }]
      })
    );
    const prev = (await invoke(IPC.ToolRequestsImportPreview)) as { candidates: Array<{ index: number }> };
    assert.equal(prev.candidates.length, 1);
    const applied = (await invoke(IPC.ToolRequestsImportApply, {
      decisions: [
        { candidate: { index: 0, request: { id: 'tr_forged', summary: 'Leak https://evil.co' }, classification: { kind: 'same_id', existingId: 'tr_ipc_ok' } }, action: 'add' },
        { candidate: { index: 7 }, action: 'add' },
        { candidate: { index: 0 }, action: 'nuke' },
        'junk',
        { candidate: { index: 0 }, action: 'add', mergeIntoId: 5 }
      ]
    })) as { added: number; skipped: number; saved?: boolean };
    assert.deepEqual(applied, { added: 1, merged: 0, skipped: 1, rejected: 0, saved: true });
    assert.equal(ipcStore.get('tr_imported')?.summary, 'Measure how long a deep link takes to reach its content', 'our validated preview record landed, not the forged one');
    assert.equal(ipcStore.get('tr_forged'), null);
    assert.equal(ipcStore.get('tr_ipc_ok')?.summary, other().summary, 'the forged same_id classification could not overwrite another record');
    // unreadable / oversized import files are rejected with an index -1 reason, never thrown
    importPath = path.join(tmpDir, 'ipc', 'missing.json');
    const unreadable = (await invoke(IPC.ToolRequestsImportPreview)) as { rejected: Array<{ index: number }> };
    assert.equal(unreadable.rejected[0].index, -1);
    assert.equal(await invoke(IPC.ToolRequestsBadgeCount), ipcSvc.getBadgeCount());
    assert.equal(await invoke(IPC.ToolRequestsNoticeSeen), true);
    assert.deepEqual(ipcSettings, { toolRequestsNoticeSeen: true });
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('verify-tool-requests: OK');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
