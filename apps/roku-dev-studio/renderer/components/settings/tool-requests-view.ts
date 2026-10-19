/**
 * Pure show / search / sort model for the Tool Requests modal.
 *
 * No DOM, no IPC: the modal renders whatever {@link applyView} returns, and
 * scripts/verify-tool-requests-view.ts drives the same functions with fixtures. The Show + Sort
 * choices persist through a Storage-like object under `tool-requests.view` — localStorage in the
 * modal, a Map-backed fake in the script — never in the queue file or an export. Search is not
 * persisted. `Available` is derived with the shared `requestIssueStatus` mapping so the list,
 * the badges and the agent-facing status can never disagree.
 */
import type { ToolRequestRecord } from '@shared/tool-requests-types.js';
import { TOOL_REQUEST_IMPACTS } from '@shared/tool-requests-types.js';

/** `all` = every non-archived request; a state = that state, non-archived; `archived` = archived only. */
export const SHOW_OPTIONS = ['all', 'new', 'reviewed', 'submitted', 'dismissed', 'archived'] as const;
export type ShowOption = (typeof SHOW_OPTIONS)[number];

/** Each sort reads one way: newest/oldest by creation, most reported, blocking impact first, name A→Z. */
export const SORT_OPTIONS = ['newest', 'oldest', 'reports', 'impact', 'name'] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

export type ToolRequestsView = { search: string; show: ShowOption; sort: SortOption };

export function defaultView(): ToolRequestsView {
  return { search: '', show: 'all', sort: 'newest' };
}

/** True when Show or the search can hide rows — the modal shows its "N of M" count only then. */
export function isNarrowed(view: ToolRequestsView): boolean {
  return view.show !== 'all' || view.search.trim() !== '';
}


// ─── Search ─────────────────────────────────────────────────────────────────────────────────────

const WORD_SPLIT = /[^\p{L}\p{N}]+/u;

function searchHaystack(r: ToolRequestRecord): string {
  return [r.proposed_name, r.summary, r.problem, r.expected_output, ...r.extra_context.map((c) => c.note)].join('\n').toLowerCase();
}

/** Case-insensitive: the whole phrase as a substring, or every query word as a whole word. */
export function matchesSearch(r: ToolRequestRecord, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = searchHaystack(r);
  if (hay.includes(q)) return true;
  const words = q.split(WORD_SPLIT).filter(Boolean);
  if (words.length === 0) return false;
  const tokens = new Set(hay.split(WORD_SPLIT).filter(Boolean));
  return words.every((w) => tokens.has(w));
}

// ─── Show ───────────────────────────────────────────────────────────────────────────────────────

function matchesShow(r: ToolRequestRecord, show: ShowOption): boolean {
  if (show === 'archived') return r.archived;
  if (r.archived) return false;
  return show === 'all' || r.state === show;
}

// ─── Sort ───────────────────────────────────────────────────────────────────────────────────────

type Cmp = (a: ToolRequestRecord, b: ToolRequestRecord) => number;

/** Missing/invalid times compare equal (0, not NaN) so the tie chain keeps going. */
const ms = (iso: string): number => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
};
const newest: Cmp = (a, b) => ms(b.created_at) - ms(a.created_at);
const reports: Cmp = (a, b) => b.reports_count - a.reports_count;
/** The impact enum lists blocking first. */
const impact: Cmp = (a, b) => TOOL_REQUEST_IMPACTS.indexOf(a.impact) - TOOL_REQUEST_IMPACTS.indexOf(b.impact);
const name: Cmp = (a, b) => a.proposed_name.localeCompare(b.proposed_name);

/** The tie chain ends on `id` so every order is total and stable across re-renders. */
const chain =
  (...fns: Cmp[]): Cmp =>
  (a, b) => {
    for (const fn of fns) {
      const c = fn(a, b);
      if (c !== 0) return c;
    }
    return a.id.localeCompare(b.id);
  };

const COMPARATORS: Record<SortOption, Cmp> = {
  newest: chain(newest),
  oldest: chain((a, b) => -newest(a, b)),
  reports: chain(reports, newest),
  impact: chain(impact, reports, newest),
  name: chain(name),
};

/** Show, then search, then sort. */
export function applyView(requests: readonly ToolRequestRecord[], view: ToolRequestsView): ToolRequestRecord[] {
  return requests.filter((r) => matchesShow(r, view.show) && matchesSearch(r, view.search)).sort(COMPARATORS[view.sort]);
}

// ─── Selection scoped to the shown list ─────────────────────────────────────────────────────────

/** Select-all means "every SHOWN row"; a selection never outlives a Show / search change. */
export function pruneSelection(selected: ReadonlySet<string>, visible: readonly ToolRequestRecord[]): Set<string> {
  const ids = new Set(visible.map((r) => r.id));
  return new Set([...selected].filter((id) => ids.has(id)));
}

export function selectAll(visible: readonly ToolRequestRecord[]): Set<string> {
  return new Set(visible.map((r) => r.id));
}

// ─── Persistence (Storage-like) ─────────────────────────────────────────────────────────────────

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export const VIEW_PREF_KEY = 'tool-requests.view';

const pickOne = <T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T =>
  typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;

/** Tolerant: a stale or foreign blob (e.g. the earlier `{ sort, dir, filters }` shape) degrades to
 *  the defaults field by field. Search always starts blank. */
export function loadView(storage: StorageLike): ToolRequestsView {
  const v = defaultView();
  let raw: unknown = null;
  try {
    const s = storage.getItem(VIEW_PREF_KEY);
    raw = s ? JSON.parse(s) : null;
  } catch {
    /* corrupt JSON → defaults */
  }
  if (!raw || typeof raw !== 'object') return v;
  const o = raw as Record<string, unknown>;
  return { ...v, show: pickOne(o.show, SHOW_OPTIONS, v.show), sort: pickOne(o.sort, SORT_OPTIONS, v.sort) };
}

export function saveView(storage: StorageLike, view: ToolRequestsView): void {
  try {
    storage.setItem(VIEW_PREF_KEY, JSON.stringify({ show: view.show, sort: view.sort }));
  } catch {
    /* quota / private mode — preferences are best-effort */
  }
}
