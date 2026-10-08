/**
 * On-disk queue for Tool Requests: `<userData>/tool-requests.json` (design section 4), kept apart
 * from app-settings.json so an older RDS after a downgrade ignores it safely.
 *
 * Load is tolerant (missing/malformed → empty store + warning, never a throw at startup) and runs
 * `migrateToolRequestsFile`, which fills defaults for every field an older `schema_version` record
 * may lack. Save is atomic (tmp + rename, mode 0o600) and refuses to write past
 * TOOL_REQUESTS_FILE_MAX_BYTES. Mutations do NOT auto-save — the service batches them and calls
 * `save()`, which fires `onChange` listeners (→ IPC fan-out to every window) on success.
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import {
  TOOL_REQUEST_ISSUE_STATE_REASONS,
  TOOL_REQUEST_CATEGORIES,
  TOOL_REQUEST_EFFICIENCY_IMPACTS,
  TOOL_REQUEST_IMPACTS,
  TOOL_REQUEST_INPUT_TYPES,
  TOOL_REQUEST_ORIGINS,
  TOOL_REQUEST_STATES,
  TOOL_REQUESTS_FILE_MAX_BYTES,
  type ToolRequestAgentClient,
  type ToolRequestExtraContext,
  type ToolRequestHistoryEntry,
  type ToolRequestIssue,
  type ToolRequestProposedInput,
  type ToolRequestRecord,
  type ToolRequestsFile
} from '../../shared/tool-requests-types';
import { mainWarn } from '../log';
import { isPlainObject as isObj, oneOf } from './sanitize';

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
const isoOr = <T extends string | null>(v: unknown, fallback: T): string | T => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : fallback);

export function migrateAgentClient(v: unknown): ToolRequestAgentClient | null {
  if (!isObj(v) || typeof v.name !== 'string' || !v.name) return null;
  return { name: v.name, version: strOrNull(v.version) };
}

export function migrateIssue(v: unknown): ToolRequestIssue | null {
  if (!isObj(v) || typeof v.url !== 'string' || typeof v.number !== 'number' || !Number.isInteger(v.number) || v.number <= 0) return null;
  return {
    url: v.url,
    number: v.number,
    state: v.state === 'closed' ? 'closed' : 'open',
    state_reason: oneOf(v.state_reason, TOOL_REQUEST_ISSUE_STATE_REASONS, null),
    labels: strList(v.labels),
    assignee: strOrNull(v.assignee),
    updated_at: isoOr(v.updated_at, null),
    etag: strOrNull(v.etag),
    last_checked: strOrNull(v.last_checked),
    last_error: strOrNull(v.last_error)
  };
}

function migrateInputs(v: unknown): ToolRequestProposedInput[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isObj).map((i) => ({
    name: str(i.name),
    type: oneOf(i.type, TOOL_REQUEST_INPUT_TYPES, 'string'),
    required: bool(i.required, false),
    description: str(i.description)
  }));
}

function migrateExtraContext(v: unknown, fallbackAt: string): ToolRequestExtraContext[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((e): e is Record<string, unknown> => isObj(e) && typeof e.note === 'string')
    .map((e) => ({ at: isoOr(e.at, fallbackAt), agent_client: migrateAgentClient(e.agent_client), reported_model: strOrNull(e.reported_model), note: e.note as string }));
}

function migrateHistory(v: unknown): ToolRequestHistoryEntry[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((h): h is Record<string, unknown> => isObj(h) && typeof h.at === 'string' && typeof h.event === 'string')
    .map((h) => ({ at: h.at as string, event: h.event as ToolRequestHistoryEntry['event'] }));
}

/**
 * Coerce one stored (or imported) record to the current shape: every field a schema_version-1
 * record might lack gets its default (efficiency_impact 'none', marked_available false, …).
 * Returns null when there is no usable string id. Reads known keys only — never spreads the raw
 * object, so a hostile `__proto__` key in an import file is simply ignored.
 */
export function migrateRecord(raw: unknown, now: string): ToolRequestRecord | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || !raw.id) return null;
  const created_at = isoOr(raw.created_at, now);
  return {
    id: raw.id,
    created_at,
    updated_at: isoOr(raw.updated_at, created_at),
    state: oneOf(raw.state, TOOL_REQUEST_STATES, 'new'),
    archived: bool(raw.archived, false),
    reports_count: typeof raw.reports_count === 'number' && raw.reports_count >= 1 ? Math.floor(raw.reports_count) : 1,
    origin: oneOf(raw.origin, TOOL_REQUEST_ORIGINS, 'agent'),
    agent_client: migrateAgentClient(raw.agent_client),
    reported_model: strOrNull(raw.reported_model),
    rds_version: str(raw.rds_version, 'unknown'),
    proposed_name: str(raw.proposed_name),
    summary: str(raw.summary),
    problem: str(raw.problem),
    existing_tools_considered: strList(raw.existing_tools_considered),
    why_insufficient: str(raw.why_insufficient),
    workaround_used: strOrNull(raw.workaround_used),
    proposed_inputs: migrateInputs(raw.proposed_inputs),
    expected_output: str(raw.expected_output),
    example_call: str(raw.example_call),
    category: oneOf(raw.category, TOOL_REQUEST_CATEGORIES, 'other'),
    impact: oneOf(raw.impact, TOOL_REQUEST_IMPACTS, 'nice_to_have'),
    efficiency_impact: oneOf(raw.efficiency_impact, TOOL_REQUEST_EFFICIENCY_IMPACTS, 'none'),
    efficiency_note: strOrNull(raw.efficiency_note),
    extra_context: migrateExtraContext(raw.extra_context, created_at),
    issue: migrateIssue(raw.issue),
    history: migrateHistory(raw.history),
    marked_available: bool(raw.marked_available, false),
    status_changed_at: strOrNull(raw.status_changed_at),
    sanitizer_flags: Array.isArray(raw.sanitizer_flags)
      ? raw.sanitizer_flags
          .filter((f): f is Record<string, unknown> => isObj(f) && typeof f.field === 'string' && typeof f.reason === 'string')
          .map((f) => ({ field: f.field as string, reason: f.reason as string }))
      : []
  };
}

export function emptyToolRequestsFile(): ToolRequestsFile {
  return { schema_version: 1, requests: [], declined_hashes: [], daily: { day: '', count: 0 } };
}

/** Whole-file migration: anything unusable collapses to the empty file; records are migrated one by one. */
export function migrateToolRequestsFile(raw: unknown, now: Date = new Date()): ToolRequestsFile {
  const file = emptyToolRequestsFile();
  if (!isObj(raw)) return file;
  const nowIso = now.toISOString();
  if (Array.isArray(raw.requests)) {
    for (const r of raw.requests) {
      const rec = migrateRecord(r, nowIso);
      if (rec && !file.requests.some((x) => x.id === rec.id)) file.requests.push(rec);
    }
  }
  file.declined_hashes = [...new Set(strList(raw.declined_hashes))];
  if (isObj(raw.daily) && typeof raw.daily.day === 'string' && typeof raw.daily.count === 'number') {
    file.daily = { day: raw.daily.day, count: Math.max(0, Math.floor(raw.daily.count)) };
  }
  return file;
}

/** mkdir -p + write to `<file>.tmp` + rename, so a failed write never leaves a half-written file.
 *  The tmp file is removed on failure and the error rethrown. Used by save() and the export dialog. */
export function writeFileAtomic(filePath: string, text: string, opts?: { mode?: number }): void {
  const tmp = `${filePath}.tmp`;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(tmp, text, { encoding: 'utf8', mode: opts?.mode });
    fs.renameSync(tmp, filePath);
  } catch (e) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      /* best effort */
    }
    throw e;
  }
}

/** `tr_` + base36 ms timestamp (time-sortable) + random suffix. */
export function newRequestId(now: Date): string {
  return `tr_${now.getTime().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
}

export class ToolRequestsStore {
  private data: ToolRequestsFile = emptyToolRequestsFile();
  private readonly listeners = new Set<() => void>();
  private readonly now: () => Date;

  constructor(
    private readonly filePath: string,
    deps?: { now?: () => Date }
  ) {
    this.now = deps?.now ?? (() => new Date());
  }

  /** Tolerant: a missing or malformed file yields an empty store (with a warning), never a throw. */
  load(): void {
    let raw: unknown = null;
    try {
      if (fs.existsSync(this.filePath)) raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
    } catch (e) {
      mainWarn('[tool-requests] queue file unreadable, starting empty:', e instanceof Error ? e.message : e);
    }
    this.data = migrateToolRequestsFile(raw, this.now());
  }

  /** The live file object — mutate via the methods below and call save(). */
  file(): ToolRequestsFile {
    return this.data;
  }

  all(): ToolRequestRecord[] {
    return this.data.requests;
  }

  get(id: string): ToolRequestRecord | null {
    return this.data.requests.find((r) => r.id === id) ?? null;
  }

  insert(record: ToolRequestRecord): void {
    this.data.requests.push(record);
  }

  /** Apply `mutate` and bump `updated_at`. Null when the id is unknown. */
  update(id: string, mutate: (r: ToolRequestRecord) => void): ToolRequestRecord | null {
    const r = this.get(id);
    if (!r) return null;
    mutate(r);
    r.updated_at = this.now().toISOString();
    return r;
  }

  remove(ids: string[]): void {
    const gone = new Set(ids);
    this.data.requests = this.data.requests.filter((r) => !gone.has(r.id));
  }

  /** Atomic tmp + rename, 0o600; refuses (and returns false) past TOOL_REQUESTS_FILE_MAX_BYTES. */
  save(): boolean {
    const json = JSON.stringify(this.data, null, 2);
    if (Buffer.byteLength(json, 'utf8') > TOOL_REQUESTS_FILE_MAX_BYTES) {
      mainWarn(`[tool-requests] queue file would exceed ${TOOL_REQUESTS_FILE_MAX_BYTES} bytes; not saved`);
      return false;
    }
    try {
      writeFileAtomic(this.filePath, json, { mode: 0o600 });
    } catch (e) {
      mainWarn('[tool-requests] failed to save queue file:', e instanceof Error ? e.message : e);
      return false;
    }
    for (const l of this.listeners) {
      try {
        l();
      } catch (e) {
        mainWarn('[tool-requests] onChange listener threw:', e instanceof Error ? e.message : e);
      }
    }
    return true;
  }

  /** Fired after every successful save(). Returns the unsubscribe function. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
