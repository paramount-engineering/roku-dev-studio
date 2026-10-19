/**
 * Check for renderer/components/settings/tool-requests-view.ts — the pure show / search / sort
 * model behind the Tool Requests modal. Pins every Sort order, every Show value (Archived is
 * archived-only, everything else hides archived), search matching, the "N of M" condition, the
 * Show + Sort preference round-trip through a Storage-like fake, and select-all scoped to the
 * shown rows.
 *
 *   cd apps/roku-dev-studio && npm run verify:tool-requests-view
 */
import assert from 'node:assert/strict';
import type { ToolRequestRecord } from '../shared/tool-requests-types';
import {
  SHOW_OPTIONS,
  SORT_OPTIONS,
  VIEW_PREF_KEY,
  applyView,
  defaultView,
  isNarrowed,
  loadView,
  matchesSearch,
  pruneSelection,
  saveView,
  selectAll,
  type StorageLike,
  type ToolRequestsView,
} from '../renderer/components/settings/tool-requests-view';
import { requestIssueStatus } from '../shared/tool-requests-status';

const NOW = new Date('2026-10-07T12:00:00Z');
const daysAgo = (n: number): string => new Date(NOW.getTime() - n * 86_400_000).toISOString();

function mk(id: string, over: Partial<ToolRequestRecord> = {}): ToolRequestRecord {
  return {
    id,
    created_at: daysAgo(10),
    updated_at: daysAgo(10),
    state: 'new',
    archived: false,
    reports_count: 1,
    origin: 'agent',
    agent_client: { name: 'cursor', version: '1.2.3' },
    reported_model: 'model-a',
    rds_version: '1.3.0',
    proposed_name: `tool_${id}`,
    summary: `Summary ${id}`,
    problem: 'Generic problem text.',
    existing_tools_considered: [],
    why_insufficient: 'Not enough.',
    workaround_used: null,
    proposed_inputs: [],
    expected_output: 'Pass or fail.',
    example_call: `tool_${id}()`,
    category: 'other',
    impact: 'nice_to_have',
    efficiency_impact: 'none',
    efficiency_note: null,
    extra_context: [],
    issue: null,
    history: [{ at: daysAgo(10), event: 'created' }],
    marked_available: false,
    status_changed_at: null,
    sanitizer_flags: [],
    ...over,
  };
}

const issue = (over: Partial<NonNullable<ToolRequestRecord['issue']>>): NonNullable<ToolRequestRecord['issue']> => ({
  url: 'https://github.com/o/r/issues/1',
  number: 1,
  state: 'open',
  state_reason: null,
  labels: [],
  assignee: null,
  updated_at: daysAgo(5),
  etag: null,
  last_checked: daysAgo(1),
  last_error: null,
  ...over,
});

// ── Fixtures ────────────────────────────────────────────────────────────────────────────────────
const A = mk('a', {
  proposed_name: 'assert_request_status',
  summary: 'Assert that a captured request returned a given status',
  problem: 'Captured requests could be listed but not asserted on.',
  reports_count: 3,
  impact: 'blocking',
  created_at: daysAgo(2),
  extra_context: [{ at: daysAgo(1), agent_client: { name: 'claude-code', version: null }, reported_model: null, note: 'Hit again while debugging a <task>.' }],
});
const B = mk('b', { proposed_name: 'console_grep', summary: 'Search the console buffer with a regex', reports_count: 3, impact: 'slowed_down', created_at: daysAgo(40), state: 'reviewed' });
const C = mk('c', {
  proposed_name: 'debugger_watch',
  summary: 'Watch a variable across steps',
  impact: 'blocking',
  created_at: daysAgo(20),
  state: 'submitted',
  issue: issue({ state: 'open', assignee: 'dev' }),
});
const D = mk('d', {
  proposed_name: 'device_reboot',
  summary: 'Reboot the device',
  reports_count: 5,
  created_at: daysAgo(60),
  state: 'submitted',
  issue: issue({ number: 2, state: 'closed', state_reason: 'completed' }),
});
const E = mk('e', { proposed_name: 'screenshot_diff', summary: 'Compare two screenshots', created_at: daysAgo(3), state: 'dismissed', archived: true });
const F = mk('f', {
  proposed_name: 'scripts_lint',
  summary: 'Lint an action script',
  reports_count: 2,
  created_at: daysAgo(0.2),
  state: 'reviewed',
  issue: issue({ number: 3, state: 'closed', state_reason: 'not_planned' }),
});
const G = mk('g', { proposed_name: 'zz_dismissed', summary: 'Dismissed but not archived', created_at: daysAgo(5), state: 'dismissed' });
const H = mk('h', { proposed_name: 'zz_archived_new', summary: 'Archived while still new', created_at: daysAgo(1), archived: true });
const ALL = [A, B, C, D, E, F, G, H];
const LIVE = [A, B, C, D, F, G]; // non-archived

const ids = (rs: ToolRequestRecord[]): string[] => rs.map((r) => r.id);
const view = (over: Partial<ToolRequestsView> = {}): ToolRequestsView => ({ ...defaultView(), ...over });
const run = (over: Partial<ToolRequestsView>, rs: ToolRequestRecord[] = ALL): string[] => ids(applyView(rs, view(over)));

// ── Defaults: All / Newest, blank search ────────────────────────────────────────────────────────
assert.deepEqual(defaultView(), { search: '', show: 'all', sort: 'newest' });
assert.deepEqual(run({}), ['f', 'a', 'g', 'c', 'b', 'd']); // archived E/H hidden; newest first

// ── Every Sort order (over the non-archived rows) ───────────────────────────────────────────────
assert.deepEqual(run({ sort: 'newest' }, LIVE), ['f', 'a', 'g', 'c', 'b', 'd']);
assert.deepEqual(run({ sort: 'oldest' }, LIVE), ['d', 'b', 'c', 'g', 'a', 'f']);
assert.deepEqual(run({ sort: 'reports' }, LIVE), ['d', 'a', 'b', 'f', 'g', 'c']); // ties → newest (A 2d before B 40d; G 5d before C 20d)
assert.deepEqual(run({ sort: 'impact' }, LIVE), ['a', 'c', 'b', 'd', 'f', 'g']); // blocking (A3 > C1), slowed, nice (D5 > F2 > G1)
assert.deepEqual(run({ sort: 'name' }, LIVE), ['a', 'b', 'c', 'd', 'f', 'g']);
assert.equal(SORT_OPTIONS.length, 5);
for (const sort of SORT_OPTIONS) {
  // total + deterministic: same input twice → same order, every row present exactly once
  assert.deepEqual(run({ sort }, LIVE), run({ sort }, LIVE));
  assert.equal(new Set(run({ sort }, LIVE)).size, LIVE.length);
}
// invalid created_at compares as 0 instead of poisoning the chain with NaN
assert.deepEqual(run({ sort: 'newest' }, [mk('x', { created_at: 'garbage' }), A]), ['a', 'x']);
assert.deepEqual(run({ sort: 'oldest' }, [mk('x', { created_at: 'garbage' }), A]), ['x', 'a']);

// ── Every Show value; Archived = archived only, everything else hides archived ──────────────────
assert.deepEqual(run({ show: 'all', sort: 'name' }), ['a', 'b', 'c', 'd', 'f', 'g']);
assert.deepEqual(run({ show: 'new', sort: 'name' }), ['a']); // H is new but archived
assert.deepEqual(run({ show: 'reviewed', sort: 'name' }), ['b', 'f']);
assert.deepEqual(run({ show: 'submitted', sort: 'name' }), ['c', 'd']);
assert.deepEqual(run({ show: 'dismissed', sort: 'name' }), ['g']); // E is dismissed but archived
assert.deepEqual(run({ show: 'archived', sort: 'name' }), ['e', 'h']); // regardless of state
assert.equal(SHOW_OPTIONS.length, 6);
{
  const seen = new Set<string>();
  for (const show of SHOW_OPTIONS) if (show !== 'all') for (const id of run({ show })) seen.add(id);
  assert.equal(seen.size, ALL.length); // the five narrow values partition the queue
}

// ── Search: phrase substring OR every word as a whole word, over the searched fields ───────────
assert.ok(matchesSearch(A, 'captured request'));
assert.ok(matchesSearch(A, 'CAPTURED')); // case-insensitive
assert.ok(matchesSearch(A, 'assert status')); // words out of order; name has underscores
assert.ok(matchesSearch(A, 'asserted')); // problem
assert.ok(matchesSearch(A, 'debugging a <task>')); // extra-context note
assert.ok(matchesSearch(A, 'pass fail')); // expected_output
assert.ok(!matchesSearch(A, 'regex'));
assert.ok(!matchesSearch(A, 'assert nothing')); // every word must match
assert.ok(matchesSearch(A, '   ')); // blank → match
assert.ok(!matchesSearch(mk('z', { why_insufficient: 'needle', example_call: 'needle()' }), 'needle')); // not searched fields
assert.deepEqual(run({ search: 'regex' }), ['b']);
assert.deepEqual(run({ search: 'regex', show: 'new' }), []); // search ANDs with Show
assert.deepEqual(run({ search: 'screenshots' }), []); // E matches but is archived
assert.deepEqual(run({ search: 'screenshots', show: 'archived' }), ['e']);

// ── "N of M" shows only when Show or the search narrows ─────────────────────────────────────────
assert.ok(!isNarrowed(defaultView()));
assert.ok(!isNarrowed(view({ search: '   ' })));
assert.ok(isNarrowed(view({ search: 'x' })));
assert.ok(isNarrowed(view({ show: 'new' })));
assert.ok(isNarrowed(view({ show: 'archived' })));

// ── Derived issue status (shared mapping) ───────────────────────────────────────────────────────
const known = ['device_reboot'];
assert.equal(requestIssueStatus(A, known), null);
assert.equal(requestIssueStatus(C, known), 'in_progress'); // open + assignee
assert.equal(requestIssueStatus(D, known), 'available'); // closed completed + name in the live tool list
assert.equal(requestIssueStatus(F, known), 'declined');

// ── Select-all is scoped to the shown rows ──────────────────────────────────────────────────────
{
  const shown = applyView(ALL, view({ show: 'submitted' }));
  const sel = selectAll(shown);
  assert.deepEqual([...sel].sort(), ['c', 'd']);
  const narrowed = applyView(ALL, view({ show: 'submitted', search: 'reboot' }));
  assert.deepEqual([...pruneSelection(sel, narrowed)], ['d']);
  assert.deepEqual([...pruneSelection(new Set(['e', 'zzz']), shown)], []);
}

// ── Show + Sort round-trip through a Storage-like fake; search is never persisted; garbage → defaults
{
  const map = new Map<string, string>();
  const storage: StorageLike = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
  assert.deepEqual(loadView(storage), defaultView());
  saveView(storage, view({ search: 'typed', show: 'archived', sort: 'name' }));
  assert.deepEqual([...map.keys()], [VIEW_PREF_KEY]);
  assert.equal(VIEW_PREF_KEY, 'tool-requests.view');
  assert.deepEqual(loadView(storage), { search: '', show: 'archived', sort: 'name' });
  assert.ok(!map.get(VIEW_PREF_KEY)!.includes('typed'));

  map.set(VIEW_PREF_KEY, '{"show":"nope","sort":"name"}');
  assert.deepEqual(loadView(storage), { search: '', show: 'all', sort: 'name' }); // field-by-field fallback
  map.set(VIEW_PREF_KEY, '{"sort":"priority","dir":"desc","filters":{"state":["new"]},"search":"x"}'); // the earlier shape
  assert.deepEqual(loadView(storage), defaultView());
  for (const garbage of ['not json', '[]', 'null', '42', '"str"']) {
    map.set(VIEW_PREF_KEY, garbage);
    assert.deepEqual(loadView(storage), defaultView(), garbage);
  }
  const throwing: StorageLike = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('quota');
    },
  };
  assert.deepEqual(loadView(throwing), defaultView());
  assert.doesNotThrow(() => saveView(throwing, defaultView()));
}

console.log('verify-tool-requests-view: OK');
