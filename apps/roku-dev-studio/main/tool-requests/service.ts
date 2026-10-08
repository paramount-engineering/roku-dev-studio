/**
 * The Tool Requests service — the one object both the MCP bridge (agent-facing: list / request /
 * addContext) and the Settings-window IPC (user-facing lifecycle, GitHub submit/link/refresh,
 * export/import) call into. Owns the request() pipeline order from design section 7:
 *
 *   disabled → sanitize → already_available → previously_declined → similar (duplicate_of, counts
 *   toward the session cap, nothing stored) → rate limits → queue cap → store as `new` → created
 *
 * Every side effect (open URL, clipboard, settings, fetch, clock) arrives through
 * `ToolRequestsServiceDeps`, so the whole module runs under plain Node for the verify script.
 *
 * Known tool names: the agent routes carry the MCP server's live list in the call. The user routes
 * (edit, import, the list re-check, Mark as Available) use `deps.getKnownToolNames()` when it has a
 * list; when it is empty (no agent has connected yet) `existing_tools_considered` is validated by
 * shape only (snake_case) and the record's own names stand in for the re-check.
 */
import {
  TOOL_REQUEST_ISSUE_TITLE_MAX_LENGTH,
  TOOL_REQUEST_LIMITS,
  TOOL_REQUEST_RATE_LIMITS,
  TOOL_REQUEST_STATUS_THROTTLE_MS,
  TOOL_REQUESTS_SETTING_KEYS,
  type AddContextResult,
  type AgentCallContext,
  type ListToolRequestsFilter,
  type RequestToolResult,
  type ToolRequestExportRecord,
  type ToolRequestFields,
  type ToolRequestHistoryEvent,
  type ToolRequestImportCandidate,
  type ToolRequestImportDecision,
  type ToolRequestImportPreview,
  type ToolRequestImportSummary,
  type ToolRequestIssueDraft,
  type ToolRequestIssueEdits,
  type ToolRequestLinkResult,
  type ToolRequestListEntry,
  type ToolRequestRecord,
  type ToolRequestRefreshResult,
  type ToolRequestsExportFile,
  type ToolRequestSubmitResult,
  type ToolRequestUpdatePatch,
  type ToolRequestUpdateResult
} from '../../shared/tool-requests-types';
import { requestIssueStatus } from '../../shared/tool-requests-status';
import { S } from '../../shared/strings/index';
import { NEXT_STEP, REASON } from './constants';
import { declinedHash, findAlreadyAvailable, findSimilarRequests } from './dedup';
import { buildIssueDraft, buildIssueUrl, parseIssueUrl } from './issue';
import {
  fieldsOfRecord,
  isPlainObject,
  normalizeText,
  recheckStoredRequest,
  sanitizeContextNote,
  sanitizeReportedModel,
  sanitizeToolRequestInput,
  type SanitizeContext
} from './sanitize';
import { isToolRequestsEnabled } from './settings';
import { fetchIssueStatus } from './status';
import { migrateRecord, newRequestId, type ToolRequestsStore } from './store';

export type ToolRequestsServiceDeps = {
  store: ToolRequestsStore;
  knownContext: { snapshot(): string[]; refresh(): Promise<void> };
  loadSettings(): Record<string, unknown>;
  saveSettings(settings: Record<string, unknown>): boolean;
  rdsVersion: string;
  openExternal(url: string): Promise<void>;
  copyToClipboard(text: string): void;
  /** Live MCP tool names for the user-facing routes (see main.ts); empty/absent = no list yet. */
  getKnownToolNames?: () => string[];
  fetchImpl?: typeof fetch;
  now?: () => Date;
};

/** What importApply reads from a renderer decision: the preview index + the choice. The record
 *  itself is looked up from the last importPreview, never taken from the renderer. */
export type ToolRequestImportChoice = Pick<ToolRequestImportDecision, 'action' | 'mergeIntoId'> & { candidate: Pick<ToolRequestImportCandidate, 'index'> };

export interface ToolRequestsService {
  isEnabled(): boolean;
  // agent-facing (bridge)
  list(filter: ListToolRequestsFilter, knownToolNames: string[]): ToolRequestListEntry[];
  request(input: Record<string, unknown>, knownTools: Array<{ name: string; description: string }>, ctx: AgentCallContext): Promise<RequestToolResult>;
  addContext(id: unknown, note: unknown, reportedModel: unknown, ctx: AgentCallContext): Promise<AddContextResult>;
  // user-facing (Settings window IPC)
  /** Re-checks every record against the current sanitizer (section 13.3) → `sanitizer_flags`. */
  getAll(): ToolRequestRecord[];
  /** Re-sanitizes the merged fields; `new` → `reviewed` (other states kept). */
  update(id: string, patch: ToolRequestUpdatePatch): ToolRequestUpdateResult;
  setArchived(ids: string[], archived: boolean): void;
  setDismissed(ids: string[], dismissed: boolean): void; // dismiss ⇄ restore ('submitted' when an issue is linked, else 'reviewed')
  delete(ids: string[], dontSuggestAgain: boolean): void;
  merge(primaryId: string, otherIds: string[]): ToolRequestRecord | null; // sums reports_count, concatenates extra_context, keeps primary's issue
  issueDraft(id: string, includeAgentInfo: boolean): ToolRequestIssueDraft | null;
  submit(id: string, includeAgentInfo: boolean, edits?: ToolRequestIssueEdits): Promise<ToolRequestSubmitResult>; // opens URL; copies body when !body_in_url
  linkIssue(id: string, url: string): ToolRequestLinkResult; // sets state 'submitted'
  markSubmitted(id: string, submitted: boolean): void; // unmarking keeps 'submitted' while an issue is linked
  markAvailable(id: string, available: boolean): void;
  refreshIssueStatuses(opts: { ids?: string[]; force?: boolean; knownToolNames: string[] }): Promise<ToolRequestRefreshResult>;
  exportRequests(ids?: string[]): ToolRequestsExportFile;
  importPreview(raw: unknown): ToolRequestImportPreview;
  importApply(decisions: ReadonlyArray<ToolRequestImportChoice>): ToolRequestImportSummary;
  getBadgeCount(): number; // state 'new' && !archived
  /** First-launch notice dismissed or followed (section 13.2): seen forever, independent of the toggle. */
  markNoticeSeen(): boolean;
  onChange(listener: () => void): () => void;
}

const EXPORT_FORMAT = 'rds-tool-requests';
const EXPORT_VERSION = 1;

const pad2 = (n: number): string => String(n).padStart(2, '0');
/** Local calendar day — the "per day" cap follows the user's clock, not UTC. */
const localDay = (d: Date): string => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export function createToolRequestsService(deps: ToolRequestsServiceDeps): ToolRequestsService {
  const { store, knownContext } = deps;
  const now = deps.now ?? (() => new Date());
  const nowIso = (): string => now().toISOString();
  /** request_tool calls per agent session (duplicates count too) — process memory, like the session itself. */
  const sessionRequests = new Map<string, number>();
  /** add_tool_request_context notes per (session, request). */
  const sessionNotes = new Map<string, number>();
  /** The last importPreview: validated candidates by file index + rejected count, for importApply. */
  let lastPreview: { candidates: Map<number, ToolRequestImportCandidate>; rejected: number } = { candidates: new Map(), rejected: 0 };

  const bump = (map: Map<string, number>, key: string): void => void map.set(key, (map.get(key) ?? 0) + 1);
  const pushHistory = (r: ToolRequestRecord, event: ToolRequestHistoryEvent): void => void r.history.push({ at: nowIso(), event });
  const sanitizeCtx = (knownToolNames: ReadonlyArray<string>): SanitizeContext => ({ knownContext: knownContext.snapshot(), knownToolNames });
  const liveToolNames = (): string[] => {
    try {
      return deps.getKnownToolNames?.() ?? [];
    } catch {
      return [];
    }
  };
  const refreshKnownContext = async (): Promise<void> => {
    try {
      await knownContext.refresh();
    } catch {
      /* a dead device never blocks a request */
    }
  };

  function newRecord(fields: ToolRequestFields, reportedModel: string | null, ctx: AgentCallContext, origin: ToolRequestRecord['origin'] = 'agent'): ToolRequestRecord {
    const at = nowIso();
    return {
      ...fields,
      id: newRequestId(now()),
      created_at: at,
      updated_at: at,
      state: 'new',
      archived: false,
      reports_count: 1,
      origin,
      agent_client: ctx.agent_client,
      reported_model: reportedModel,
      rds_version: deps.rdsVersion,
      extra_context: [],
      issue: null,
      history: [{ at, event: 'created' }],
      marked_available: false,
      status_changed_at: null,
      sanitizer_flags: []
    };
  }

  /** Daily counter, rolled over when the local day changed since the last request. */
  function dailyCount(): number {
    const daily = store.file().daily;
    const today = localDay(now());
    if (daily.day !== today) {
      daily.day = today;
      daily.count = 0;
    }
    return daily.count;
  }

  const service: ToolRequestsService = {
    isEnabled: () => isToolRequestsEnabled(deps.loadSettings()),

    list(filter, knownToolNames) {
      const query = typeof filter.query === 'string' ? normalizeText(filter.query).slice(0, TOOL_REQUEST_LIMITS.listQuery).toLowerCase() : '';
      const words = query ? query.split(' ') : [];
      return store
        .all()
        .filter((r) => (filter.include_archived ? true : !r.archived))
        .filter((r) => (filter.category ? r.category === filter.category : true))
        .filter((r) => {
          if (!words.length) return true;
          const hay = `${r.proposed_name} ${r.summary}`.toLowerCase();
          return words.every((w) => hay.includes(w));
        })
        .map((r) => ({
          id: r.id,
          proposed_name: r.proposed_name,
          summary: r.summary,
          state: r.state,
          issue_status: requestIssueStatus(r, knownToolNames),
          reports_count: r.reports_count
        }));
    },

    async request(input, knownTools, ctx) {
      if (!service.isEnabled()) return { result: 'disabled', reason: REASON.disabled };
      await refreshKnownContext();
      const knownToolNames = knownTools.map((t) => t.name);
      const s = sanitizeToolRequestInput(input, sanitizeCtx(knownToolNames));
      if (!s.ok) return { result: s.error.code, field: s.error.field, reason: s.error.reason };

      const available = findAlreadyAvailable(s.fields, knownTools);
      if (available) return { result: 'already_available', tool: available, next_step: NEXT_STEP.alreadyAvailable(available) };
      if (store.file().declined_hashes.includes(declinedHash(s.fields.proposed_name, s.fields.summary))) {
        return { result: 'previously_declined', next_step: NEXT_STEP.previouslyDeclined };
      }

      const matches = findSimilarRequests(s.fields, store.all(), knownToolNames);
      if (matches.length) {
        bump(sessionRequests, ctx.session_id);
        const draft = buildIssueDraft(newRecord(s.fields, s.reported_model, ctx), {
          includeAgentInfo: true,
          possibleDuplicateOf: matches
        });
        return { result: 'duplicate_of', matches, issue_draft: draft, next_step: NEXT_STEP.duplicateOf };
      }

      if ((sessionRequests.get(ctx.session_id) ?? 0) >= TOOL_REQUEST_RATE_LIMITS.perSession) {
        return { result: 'rate_limited', reason: REASON.sessionLimit(TOOL_REQUEST_RATE_LIMITS.perSession) };
      }
      if (dailyCount() >= TOOL_REQUEST_RATE_LIMITS.perDay) return { result: 'rate_limited', reason: REASON.dailyLimit(TOOL_REQUEST_RATE_LIMITS.perDay) };
      if (store.all().filter((r) => !r.archived).length >= TOOL_REQUEST_RATE_LIMITS.maxNonArchived) {
        return { result: 'queue_full', reason: REASON.queueFull(TOOL_REQUEST_RATE_LIMITS.maxNonArchived) };
      }

      const record = newRecord(s.fields, s.reported_model, ctx);
      bump(sessionRequests, ctx.session_id);
      store.file().daily.count = dailyCount() + 1;
      store.insert(record);
      store.save();
      return { result: 'created', id: record.id, next_step: NEXT_STEP.created };
    },

    async addContext(id, note, reportedModel, ctx) {
      if (!service.isEnabled()) return { result: 'disabled', reason: REASON.disabled };
      const record = typeof id === 'string' ? store.get(id) : null;
      if (!record) return { result: 'not_found', reason: REASON.notFound };
      await refreshKnownContext();
      const sctx = sanitizeCtx(record.existing_tools_considered);
      const n = sanitizeContextNote(note, sctx);
      if (!n.ok) return { result: n.error.code, field: n.error.field, reason: n.error.reason };
      const model = sanitizeReportedModel(reportedModel, sctx);
      if (!model.ok) return { result: model.error.code, field: model.error.field, reason: model.error.reason };

      const sessionKey = `${ctx.session_id}\n${record.id}`;
      if ((sessionNotes.get(sessionKey) ?? 0) >= TOOL_REQUEST_RATE_LIMITS.contextNotesPerRequestPerSession) {
        return { result: 'rate_limited', reason: REASON.contextSessionLimit };
      }
      if (record.extra_context.length >= TOOL_REQUEST_RATE_LIMITS.contextNotesPerRequestTotal) {
        return { result: 'rate_limited', reason: REASON.contextTotalLimit };
      }
      store.update(record.id, (r) => {
        r.extra_context.push({ at: nowIso(), agent_client: ctx.agent_client, reported_model: model.value, note: n.note });
        r.reports_count += 1;
        pushHistory(r, 'context_added');
      });
      bump(sessionNotes, sessionKey);
      store.save();
      return { result: 'updated', id: record.id, reports_count: record.reports_count };
    },

    getAll() {
      // Section 13.3: a stricter sanitizer flags stored text when the user opens the list. In-memory
      // assignment (no updated_at bump); persisted only when some record's flags actually changed.
      // ponytail: full re-sanitize on every list (~0.5 ms/record); memoize on updated_at if the queue grows.
      const live = liveToolNames();
      const snapshot = knownContext.snapshot();
      let changed = false;
      for (const r of store.all()) {
        const flags = recheckStoredRequest(r, { knownContext: snapshot, knownToolNames: live.length ? live : r.existing_tools_considered });
        if (JSON.stringify(flags) !== JSON.stringify(r.sanitizer_flags)) {
          r.sanitizer_flags = flags;
          changed = true;
        }
      }
      if (changed) store.save();
      return store.all();
    },

    update(id, patch) {
      const record = store.get(id);
      if (!record) return { ok: false, error: { code: 'not_found', reason: REASON.notFound } };
      const merged: Record<string, unknown> = { ...fieldsOfRecord(record) };
      for (const [key, value] of Object.entries(patch ?? {})) if (key in merged) merged[key] = value;
      const s = sanitizeToolRequestInput(merged, sanitizeCtx(liveToolNames()));
      if (!s.ok) return { ok: false, error: s.error };
      const updated = store.update(id, (r) => {
        Object.assign(r, s.fields);
        r.reported_model = s.reported_model;
        if (r.state === 'new') r.state = 'reviewed';
        r.sanitizer_flags = [];
        pushHistory(r, 'edited');
      });
      store.save();
      return { ok: true, request: updated as ToolRequestRecord };
    },

    setArchived(ids, archived) {
      let touched = false;
      for (const id of ids) {
        const r = store.get(id);
        if (!r || r.archived === archived) continue;
        store.update(id, (rr) => {
          rr.archived = archived;
          pushHistory(rr, archived ? 'archived' : 'unarchived');
        });
        touched = true;
      }
      if (touched) store.save();
    },

    setDismissed(ids, dismissed) {
      let touched = false;
      for (const id of ids) {
        const r = store.get(id);
        if (!r || (r.state === 'dismissed') === dismissed) continue;
        store.update(id, (rr) => {
          rr.state = dismissed ? 'dismissed' : rr.issue ? 'submitted' : 'reviewed';
          pushHistory(rr, dismissed ? 'dismissed' : 'undismissed');
        });
        touched = true;
      }
      if (touched) store.save();
    },

    delete(ids, dontSuggestAgain) {
      const records = ids.map((id) => store.get(id)).filter((r): r is ToolRequestRecord => r !== null);
      if (!records.length) return;
      if (dontSuggestAgain) {
        const hashes = store.file().declined_hashes;
        for (const r of records) {
          const h = declinedHash(r.proposed_name, r.summary);
          if (!hashes.includes(h)) hashes.push(h);
        }
      }
      store.remove(records.map((r) => r.id));
      store.save();
    },

    merge(primaryId, otherIds) {
      const primary = store.get(primaryId);
      if (!primary) return null;
      const others = [...new Set(otherIds)].filter((id) => id !== primaryId).map((id) => store.get(id)).filter((r): r is ToolRequestRecord => r !== null);
      if (!others.length) return primary;
      store.update(primaryId, (p) => {
        for (const o of others) {
          p.reports_count += o.reports_count;
          for (const note of o.extra_context) if (!p.extra_context.some((n) => n.note === note.note)) p.extra_context.push(note);
          if (!p.issue && o.issue) {
            p.issue = o.issue;
            if (p.state !== 'dismissed') p.state = 'submitted';
          }
          p.marked_available = p.marked_available || o.marked_available;
          p.history.push(...o.history);
        }
        p.history.sort((a, b) => a.at.localeCompare(b.at));
        pushHistory(p, 'merged');
      });
      store.remove(others.map((o) => o.id));
      store.save();
      return primary;
    },

    issueDraft(id, includeAgentInfo) {
      const record = store.get(id);
      return record ? buildIssueDraft(record, { includeAgentInfo }) : null;
    },

    async submit(id, includeAgentInfo, edits) {
      const draft = service.issueDraft(id, includeAgentInfo);
      if (!draft) return { opened: false, copiedBody: false, url: '', error: REASON.notFound };
      // Sheet edits travel verbatim; a blanked field falls back to the generated text.
      const final = edits
        ? buildIssueUrl(edits.title.trim().slice(0, TOOL_REQUEST_ISSUE_TITLE_MAX_LENGTH) || draft.title, edits.body.trim() ? edits.body : draft.body)
        : draft;
      const copiedBody = !final.body_in_url;
      if (copiedBody) deps.copyToClipboard(final.body);
      try {
        await deps.openExternal(final.url);
        return { opened: true, copiedBody, url: final.url };
      } catch (e) {
        return { opened: false, copiedBody, url: final.url, error: e instanceof Error ? e.message : String(e) };
      }
    },

    linkIssue(id, url) {
      const parsed = parseIssueUrl(url);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      const updated = store.update(id, (r) => {
        r.issue = { url: parsed.url, number: parsed.number, state: 'open', state_reason: null, labels: [], assignee: null, updated_at: null, etag: null, last_checked: null, last_error: null };
        r.state = 'submitted';
        pushHistory(r, 'linked');
      });
      if (!updated) return { ok: false, error: REASON.notFound };
      store.save();
      return { ok: true, request: updated };
    },

    markSubmitted(id, submitted) {
      const record = store.get(id);
      if (!record) return;
      if (submitted ? record.state === 'submitted' : record.state !== 'submitted' || record.issue) return;
      store.update(id, (r) => {
        r.state = submitted ? 'submitted' : 'reviewed';
        pushHistory(r, submitted ? 'submitted' : 'unsubmitted');
      });
      store.save();
    },

    markAvailable(id, available) {
      const r = store.get(id);
      if (!r || r.marked_available === available) return;
      const live = liveToolNames();
      const before = requestIssueStatus(r, live);
      store.update(id, (rr) => {
        rr.marked_available = available;
        // The user's action is always recorded; "Status changed" only when the derived status really
        // moved (a shipped name is already Available).
        pushHistory(rr, available ? 'marked_available' : 'unmarked_available');
        if (requestIssueStatus(rr, live) !== before) rr.status_changed_at = nowIso();
      });
      store.save();
    },

    async refreshIssueStatuses({ ids, force, knownToolNames }) {
      const result: ToolRequestRefreshResult = { changed: [], errors: [], throttled: [] };
      const targets = (ids ? ids.map((id) => store.get(id)) : store.all()).filter((r): r is ToolRequestRecord => r !== null && r.issue !== null);
      let touched = false;
      for (const r of targets) {
        const issue = r.issue as NonNullable<ToolRequestRecord['issue']>;
        if (!force && issue.last_checked && now().getTime() - Date.parse(issue.last_checked) < TOOL_REQUEST_STATUS_THROTTLE_MS) {
          result.throttled.push(r.id);
          continue;
        }
        const before = requestIssueStatus(r, knownToolNames);
        const res = await fetchIssueStatus(issue, deps.fetchImpl, now);
        // A plain re-check (nothing changed) must not bump updated_at — "Recently updated" is for real changes.
        r.issue = res.issue;
        touched = true;
        if (res.kind === 'error') result.errors.push({ id: r.id, error: res.issue.last_error ?? 'unknown error' });
        if (requestIssueStatus(r, knownToolNames) !== before) {
          store.update(r.id, (rr) => {
            rr.status_changed_at = nowIso();
            pushHistory(rr, 'status_changed');
          });
          result.changed.push(r.id);
        }
      }
      if (touched) store.save();
      return result;
    },

    exportRequests(ids) {
      const wanted = ids ? new Set(ids) : null;
      const requests: ToolRequestExportRecord[] = store
        .all()
        .filter((r) => !wanted || wanted.has(r.id))
        .map((r) => {
          const { history: _h, sanitizer_flags: _f, status_changed_at: _s, issue, ...rest } = r;
          if (!issue) return { ...rest, issue: null };
          const { etag: _e, last_checked: _c, last_error: _l, ...issueRest } = issue;
          return { ...rest, issue: issueRest };
        });
      return { format: EXPORT_FORMAT, version: EXPORT_VERSION, exported_at: nowIso(), rds_version: deps.rdsVersion, requests };
    },

    importPreview(raw) {
      const preview: ToolRequestImportPreview = { candidates: [], rejected: [], fileVersion: 0 };
      const done = (): ToolRequestImportPreview => {
        lastPreview = { candidates: new Map(preview.candidates.map((c) => [c.index, c])), rejected: preview.rejected.length };
        return preview;
      };
      if (!isPlainObject(raw) || raw.format !== EXPORT_FORMAT || !Array.isArray(raw.requests)) {
        preview.rejected.push({ index: -1, reason: S.toolRequests.importNotExportFile(EXPORT_FORMAT) });
        return done();
      }
      const version = typeof raw.version === 'number' ? raw.version : 0;
      if (version > EXPORT_VERSION) {
        preview.rejected.push({ index: -1, reason: S.toolRequests.importNewerVersion(version, EXPORT_VERSION) });
        return done();
      }
      preview.fileVersion = EXPORT_VERSION;
      const stamp = nowIso();
      // The file is untrusted: every record is re-sanitized against the live tool list (shape-only
      // for existing_tools_considered when no agent has reported one yet).
      const sctx = sanitizeCtx(liveToolNames());
      raw.requests.forEach((item: unknown, index: number) => {
        const migrated = migrateRecord(item, stamp);
        if (!migrated) {
          preview.rejected.push({ index, reason: S.toolRequests.importNotARequest });
          return;
        }
        const s = sanitizeToolRequestInput(fieldsOfRecord(migrated), sctx);
        if (!s.ok) {
          preview.rejected.push({ index, reason: s.error.reason });
          return;
        }
        for (const [i, note] of migrated.extra_context.entries()) {
          const n = sanitizeContextNote(note.note, sctx);
          if (!n.ok) {
            preview.rejected.push({ index, reason: `extra_context[${i}]: ${n.error.reason}` });
            return;
          }
          note.note = n.note;
        }
        Object.assign(migrated, s.fields);
        migrated.reported_model = s.reported_model;
        if (migrated.issue) {
          // Normalize to this repo's canonical issue URL + its number (the file's number is not trusted);
          // another repo's issue link is dropped.
          const p = parseIssueUrl(migrated.issue.url);
          migrated.issue = p.ok ? { ...migrated.issue, url: p.url, number: p.number } : null;
        }
        migrated.history = [];
        migrated.sanitizer_flags = [];
        migrated.status_changed_at = null;

        const existing = store.get(migrated.id);
        let classification: ToolRequestImportCandidate['classification'];
        if (existing) {
          classification = { kind: 'same_id', existingId: existing.id, incomingIsNewer: Date.parse(migrated.updated_at) > Date.parse(existing.updated_at) };
        } else {
          migrated.origin = 'imported';
          const matches = findSimilarRequests(s.fields, store.all(), []);
          classification = matches.length ? { kind: 'similar', matches } : { kind: 'new' };
        }
        preview.candidates.push({ index, request: migrated, classification });
      });
      return done();
    },

    importApply(decisions) {
      const summary: ToolRequestImportSummary = { added: 0, merged: 0, skipped: 0, rejected: lastPreview.rejected, saved: true };
      let touched = false;
      let nonArchived = store.all().filter((r) => !r.archived).length;
      const insertNew = (incoming: ToolRequestRecord): ToolRequestRecord => {
        const record: ToolRequestRecord = { ...incoming, id: store.get(incoming.id) ? newRequestId(now()) : incoming.id, history: [{ at: nowIso(), event: 'imported' }] };
        store.insert(record);
        touched = true;
        return record;
      };
      for (const d of decisions) {
        // Only the index is trusted: the record and its classification come from our own preview.
        const candidate = lastPreview.candidates.get(d.candidate.index);
        if (!candidate || d.action === 'skip') {
          summary.skipped++;
          continue;
        }
        const { request: incoming, classification } = candidate;
        if (classification.kind === 'same_id') {
          const existing = store.get(classification.existingId);
          if (!existing || Date.parse(incoming.updated_at) <= Date.parse(existing.updated_at)) {
            summary.skipped++;
            continue;
          }
          // Newer wins for the authored fields, but local-only accumulations are never lost: the
          // export was a snapshot, so reports/notes gathered here since then (or by a merge earlier in
          // this same import) must survive the overwrite.
          const { id: _id, history: _h, reports_count, extra_context, issue, ...fields } = incoming;
          Object.assign(existing, fields);
          existing.reports_count = Math.max(existing.reports_count, reports_count);
          for (const note of extra_context) if (!existing.extra_context.some((n) => n.note === note.note)) existing.extra_context.push(note);
          existing.issue = issue ?? existing.issue;
          pushHistory(existing, 'imported');
          summary.merged++;
          touched = true;
          continue;
        }
        if (classification.kind === 'similar' && d.action === 'merge') {
          const target = d.mergeIntoId ?? classification.matches[0]?.id;
          if (target && store.get(target)) {
            const temp = insertNew(incoming);
            service.merge(target, [temp.id]);
            summary.merged++;
            continue;
          }
        }
        // The queue cap applies to imports too; past it the rest is skipped so disk and memory stay in step.
        if (!incoming.archived && nonArchived >= TOOL_REQUEST_RATE_LIMITS.maxNonArchived) {
          summary.skipped++;
          continue;
        }
        insertNew(incoming);
        if (!incoming.archived) nonArchived++;
        summary.added++;
      }
      if (touched) summary.saved = store.save();
      return summary;
    },

    getBadgeCount: () => store.all().filter((r) => r.state === 'new' && !r.archived).length,

    markNoticeSeen() {
      const settings = deps.loadSettings();
      settings[TOOL_REQUESTS_SETTING_KEYS.noticeSeen] = true;
      return deps.saveSettings(settings);
    },

    onChange: (listener) => store.onChange(listener)
  };

  return service;
}
