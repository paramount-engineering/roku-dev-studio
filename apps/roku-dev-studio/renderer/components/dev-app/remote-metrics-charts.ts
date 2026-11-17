/**
 * Parsers + SVG time-series drawing for Remote Section resource cards.
 * Styled for dark UI; structure inspired by Roku Resource Monitor (legend + gridded plot).
 */

import { S, getLocale } from '@shared/strings/index.js';

const NS = 'http://www.w3.org/2000/svg';

/** Monotonic counter for unique per-SVG `<clipPath>` ids (multiple sparklines coexist on the page). */
let __sparkClipSeq = 0;

export type ChanperfParsed = {
  cpuUser: number;
  cpuSys: number;
  memUsed: number;
  memRes: number;
  memAnon: number;
  memSwap: number;
  memFile: number;
  memShared: number;
  /** Plugin / channel memory ceiling when the firmware sends `total` / `limit` in chanperf XML. */
  memLimitBytes: number | null;
  /** Raw `/proc/<pid>/stat` block (Roku OS 15.2+). `null` when chanperf did not carry one. */
  procStat: ProcStatParsed | null;
};

/**
 * Roku OS 15.2+ `chanperf` `<proc-stat>` block — raw `/proc/<pid>/stat` for the channel process.
 * See `proc_pid_stat(5)` for field semantics. `utime` includes guest time per field (14) of the man page.
 */
export type ProcStatParsed = {
  /** User-mode CPU ticks since process start (divide by `clkTck` for seconds). */
  utime: number;
  /** Kernel-mode CPU ticks since process start. */
  stime: number;
  cutime: number;
  cstime: number;
  /** Minor page faults (no disk I/O). */
  minflt: number;
  /** Major page faults (paged in from storage). */
  majflt: number;
  cminflt: number;
  cmajflt: number;
  /** Clock ticks since system boot when the process started; changes on respawn. */
  starttime: number;
  /** One-letter process state (`R`/`S`/`D`/`T`/`t`/`Z`/`X`/`I`/etc.). */
  state: string;
  /** `sysconf(_SC_CLK_TCK)` from the device (typically 100 on Roku). */
  clkTck: number;
};

function firstMatchInt(xml: string, tag: string): number | null {
  const m = xml.match(new RegExp(`<${tag}>(\\d+)</${tag}>`, 'i'));
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) ? n : null;
}

function firstMatchFloat(xml: string, tag: string): number | null {
  const m = xml.match(new RegExp(`<${tag}>([\\d.]+)</${tag}>`, 'i'));
  if (!m) return null;
  const n = parseFloat(m[1]);
  return Number.isFinite(n) ? n : null;
}

/** Single-letter state extractor — `<state>S</state>` (or `R`/`D`/`T`/`t`/`Z`/`X`/`I`). */
function firstMatchStateLetter(xml: string, tag: string): string | null {
  const m = xml.match(new RegExp(`<${tag}>\\s*([A-Za-z])\\s*</${tag}>`));
  return m ? m[1] : null;
}

/** Parse a Roku 15.2+ `<proc-stat>` block. Returns `null` when the block is absent or unreadable. */
export function parseProcStat(xml: string): ProcStatParsed | null {
  const m = xml.match(/<proc-stat[\s\S]*?<\/proc-stat>/i);
  if (!m) return null;
  const block = m[0];
  /* clk-tck is required to make ticks meaningful; without it, treat the block as unusable. */
  const clkTck = firstMatchInt(block, 'clk-tck');
  if (clkTck == null || clkTck <= 0) return null;
  const utime = firstMatchInt(block, 'utime');
  const stime = firstMatchInt(block, 'stime');
  const starttime = firstMatchInt(block, 'starttime');
  if (utime == null || stime == null || starttime == null) return null;
  const state = firstMatchStateLetter(block, 'state') ?? '?';
  return {
    utime,
    stime,
    cutime: firstMatchInt(block, 'cutime') ?? 0,
    cstime: firstMatchInt(block, 'cstime') ?? 0,
    minflt: firstMatchInt(block, 'minflt') ?? 0,
    majflt: firstMatchInt(block, 'majflt') ?? 0,
    cminflt: firstMatchInt(block, 'cminflt') ?? 0,
    cmajflt: firstMatchInt(block, 'cmajflt') ?? 0,
    starttime,
    state,
    clkTck
  };
}

/** Full chanperf parse: CPU user/sys + memory byte fields from `<plugin>` and/or `<memory>`. */
export function parseChanperfFull(xml: string): ChanperfParsed | null {
  if (!xml || !xml.includes('chanperf')) return null;
  const pluginMatch = xml.match(/<plugin[\s\S]*?<\/plugin>/i);
  const memoryMatch = xml.match(/<memory[\s\S]*?<\/memory>/i);
  const pluginBlock = pluginMatch ? pluginMatch[0] : xml;
  /** Prefer dedicated `<memory>` subtree when present (some firmware layouts). */
  const memBlock = memoryMatch ? memoryMatch[0] : pluginBlock;

  const user = firstMatchFloat(pluginBlock, 'user') ?? firstMatchFloat(xml, 'user') ?? 0;
  const sys = firstMatchFloat(pluginBlock, 'sys') ?? firstMatchFloat(xml, 'sys') ?? 0;
  const used =
    firstMatchInt(memBlock, 'used') ??
    firstMatchInt(pluginBlock, 'used');
  if (used == null) return null;

  const memLimitRaw =
    firstMatchInt(memBlock, 'total') ??
    firstMatchInt(memBlock, 'limit') ??
    firstMatchInt(pluginBlock, 'total') ??
    firstMatchInt(pluginBlock, 'limit');
  const memLimitBytes =
    memLimitRaw != null && memLimitRaw > 0 && Number.isFinite(memLimitRaw) ? memLimitRaw : null;

  return {
    cpuUser: Math.min(100, Math.max(0, user)),
    cpuSys: Math.min(100, Math.max(0, sys)),
    memUsed: used,
    memRes: firstMatchInt(memBlock, 'res') ?? firstMatchInt(pluginBlock, 'res') ?? used,
    memAnon: firstMatchInt(memBlock, 'anon') ?? firstMatchInt(pluginBlock, 'anon') ?? 0,
    memSwap: firstMatchInt(memBlock, 'swap') ?? firstMatchInt(pluginBlock, 'swap') ?? 0,
    memFile: firstMatchInt(memBlock, 'file') ?? firstMatchInt(pluginBlock, 'file') ?? 0,
    memShared: firstMatchInt(memBlock, 'shared') ?? firstMatchInt(pluginBlock, 'shared') ?? 0,
    memLimitBytes,
    procStat: parseProcStat(pluginBlock) ?? parseProcStat(xml)
  };
}

export type R2d2Bitmap = {
  name: string;
  width: number;
  height: number;
  bpp: number;
  /** Bytes, per Roku's `<size>` field. */
  size: number;
};

export type R2d2BitmapsParsed = {
  textureUsedBytes: number;
  systemUsedBytes: number;
  /** Texture-memory cap (`<texture-memory><max>`), the largest across instances; null when absent. */
  textureMaxBytes: number | null;
  /** Every `<bitmap>` entry across all `<rographics>` instances, in wire order. */
  bitmaps: R2d2Bitmap[];
};

/** Parse every `<bitmap>` block in the payload (Roku's per-texture inventory used by its own
 *  Resource Monitor's "Bitmaps details" dialog). Skips a block only if a required field is
 *  missing/unparseable — never throws. */
function parseBitmapEntries(xml: string): R2d2Bitmap[] {
  const blocks = xml.match(/<bitmap>[\s\S]*?<\/bitmap>/gi);
  if (!blocks) return [];
  const out: R2d2Bitmap[] = [];
  for (const block of blocks) {
    const nameMatch = block.match(/<name>([^<]*)<\/name>/i);
    const width = firstMatchInt(block, 'width');
    const height = firstMatchInt(block, 'height');
    const bpp = firstMatchInt(block, 'bpp');
    const size = firstMatchInt(block, 'size');
    if (!nameMatch || width == null || height == null || bpp == null || size == null) continue;
    out.push({ name: nameMatch[1].trim(), width, height, bpp, size });
  }
  return out;
}

/**
 * Full `r2d2-bitmaps` parse: sums texture (GPU-domain) and system-domain bitmap memory
 * across every `<rographics>` instance in the payload — a device can report more than one
 * graphics plane, and some are all-zero placeholders. Returns `null` (never throws) when the
 * query wasn't r2d2-bitmaps or carried no `<rographics>` block, matching `parseChanperfFull`'s
 * contract so callers can push a null ring sample without special-casing failure.
 *
 * Deliberately does not track `available`/`max` — Roku's own Resource Monitor's Graphics Memory
 * Usage chart only ever plots Texture and System, with no ceiling line, and per-instance `max`
 * pools aren't meaningfully summable across planes (an idle placeholder plane's pool would dilute
 * the real one's).
 */
export function parseR2d2BitmapsFull(xml: string): R2d2BitmapsParsed | null {
  if (!xml || !xml.includes('r2d2-bitmaps')) return null;
  const blocks = xml.match(/<rographics>[\s\S]*?<\/rographics>/gi);
  if (!blocks || blocks.length === 0) return null;

  let textureUsedBytes = 0;
  let systemUsedBytes = 0;
  let textureMaxBytes: number | null = null;

  for (const block of blocks) {
    /* Note: `<sytem-memory>` is Roku's own wire-format spelling, not a typo of ours to fix. */
    const sysMatch = block.match(/<sytem-memory>[\s\S]*?<\/sytem-memory>/i);
    const texMatch = block.match(/<texture-memory>[\s\S]*?<\/texture-memory>/i);
    if (sysMatch) systemUsedBytes += firstMatchInt(sysMatch[0], 'used') ?? 0;
    if (texMatch) {
      textureUsedBytes += firstMatchInt(texMatch[0], 'used') ?? 0;
      const max = firstMatchInt(texMatch[0], 'max');
      if (max != null && max > 0) textureMaxBytes = Math.max(textureMaxBytes ?? 0, max);
    }
  }

  return { textureUsedBytes, systemUsedBytes, textureMaxBytes, bitmaps: parseBitmapEntries(xml) };
}

/**
 * When chanperf returns no `<plugin>` / `<used>` (e.g. status FAILED), surface `<error>` text
 * so the UI can explain why CPU/system-memory lines are missing.
 */
export function extractChanperfFailureMessage(xml: string): string | null {
  if (!xml || !xml.includes('chanperf')) return null;
  const errM = xml.match(/<error>([^<]*)<\/error>/i);
  const err = errM?.[1]?.trim() ?? '';
  if (err.length > 0) {
    return S.devApp.channelPerfUnavailable(err);
  }
  const stM = xml.match(/<status>([^<]*)<\/status>/i);
  const st = stM?.[1]?.trim() ?? '';
  if (/^failed$/i.test(st)) {
    return S.devApp.channelPerfUnavailableFailed;
  }
  return null;
}

/**
 * True when chanperf's own `<error>` text is Roku's "not attached to the active UI yet" wording
 * — seen as both `Channel not running: active UI` (right after launch) and `Channel not ready:
 * <id>` (right after launch, or briefly right after exit while the process is still tearing
 * down) — an expected, self-resolving condition. The "Paused" nav already communicates this; it
 * should never also surface as an error toast, regardless of which caller's poll happened to be
 * in flight when this specific response came back.
 */
export function isChanperfChannelNotRunning(xml: string): boolean {
  const errM = xml.match(/<error>([^<]*)<\/error>/i);
  return /^channel not (running|ready)\b/i.test(errM?.[1]?.trim() ?? '');
}

export type ObjectCountRow = { label: string; count: number; bytes?: number | null };

/** ECP `/query/active-app` → foreground channel id for object-count queries. */
export function parseActiveAppId(xml: string): string | null {
  if (!xml) return null;
  const m = xml.match(/<app[^>]*\bid="([^"]+)"/i);
  const id = m?.[1]?.trim();
  return id || null;
}

const OBJECT_COUNT_TAG_EXCLUDE = new Set(
  [
    'app-object-counts',
    'object-counts',
    'object_counts',
    'objectcounts',
    'counts',
    'count',
    'objects',
    'object',
    'status',
    'error',
    'app',
    'xml',
    'result',
    'response',
    'plugin',
    'total',
    'root',
    'roku',
    'timestamp',
    'channel-id',
    'channel-title',
    'channel-version',
    'objects-count',
    'objects-num-bytes-physical',
    'objects-num-bytes-logical',
    'num-bytes-physical',
    'num-bytes-logical',
    'subtype',
    'type'
  ].map((s) => s.toLowerCase())
);

/** One per-thread group from `?format=app-and-group-totals` (Roku OS 14.6+): the render thread
 *  reports as `ui:Main`, each Task under its node name. `id` is the firmware's hex thread id, which
 *  changes every time a Task is re-run. */
export type ObjectCountGroup = {
  id: string;
  name: string;
  /** Identity of the group for selection: `id|name`. The firmware can report one thread id for
   *  several groups (a component whose objects live on the render thread shares `ui:Main`'s id),
   *  so the id alone does not single a group out. */
  key: string;
  count: number;
  bytes: number | null;
  /** Top-10 object types within this thread. */
  rows: ObjectCountRow[];
  /** Every object type within this thread, count descending (the table view). */
  allRows: ObjectCountRow[];
};

export type ObjectCountsBreakdown = {
  /** Top 10 by count. */
  rows: ObjectCountRow[];
  /** Every type, count descending (the table view). */
  allRows: ObjectCountRow[];
  total: number;
  /** Sum or device-reported total bytes when XML includes them; otherwise null. */
  totalBytes: number | null;
  /** Per-thread groups when the firmware returned them; absent on older OS / plain responses. */
  groups?: ObjectCountGroup[];
};

/** Every `<object>` block in `fragment`, merged by label and sorted by count (desc). */
function parseObjectRowsMerged(fragment: string): ObjectCountRow[] {
  const rows: ObjectCountRow[] = [];
  for (const blockMatch of fragment.matchAll(/<object>([\s\S]*?)<\/object>/gi)) {
    const block = blockMatch[1];
    const typeM = block.match(/<type>([^<]*)<\/type>/i);
    const subM = block.match(/<subtype>([^<]*)<\/subtype>/i);
    const countM = block.match(/<count>(\d+)<\/count>/i);
    const physM = block.match(/<num-bytes-physical>(\d+)<\/num-bytes-physical>/i);
    const logM = block.match(/<num-bytes-logical>(\d+)<\/num-bytes-logical>/i);
    if (!typeM || !countM) continue;
    const t = typeM[1].trim();
    if (!t) continue;
    const st = subM?.[1]?.trim() ?? '';
    const count = parseInt(countM[1], 10);
    if (!Number.isFinite(count) || count < 0) continue;
    const label =
      st.length > 0 ? `${t} · ${st}`.slice(0, 80) : t.slice(0, 80);
    const bytesRaw = physM?.[1] ?? logM?.[1];
    const bytesParsed = bytesRaw != null ? parseInt(bytesRaw, 10) : NaN;
    const bytes =
      Number.isFinite(bytesParsed) && bytesParsed >= 0 ? bytesParsed : null;
    rows.push({ label, count, bytes });
  }

  const byLabel = new Map<string, ObjectCountRow>();
  for (const r of rows) {
    const prev = byLabel.get(r.label);
    if (!prev) {
      byLabel.set(r.label, { ...r });
    } else {
      const pb = prev.bytes;
      const rb = r.bytes;
      byLabel.set(r.label, {
        label: r.label,
        count: prev.count + r.count,
        bytes:
          pb != null && rb != null ? pb + rb : (pb ?? rb ?? null)
      });
    }
  }
  return [...byLabel.values()].sort((a, b) => b.count - a.count);
}

/** `<objects-count>` / `<objects-num-bytes-*>` totals in `fragment`, sanity-checked against the
 *  merged rows (a missing or implausibly small total falls back to the row sum). */
function parseFragmentTotals(
  fragment: string,
  merged: ObjectCountRow[]
): { total: number; totalBytes: number | null } {
  let total = 0;
  const objectsCountM = fragment.match(/<objects-count>(\d+)<\/objects-count>/i);
  if (objectsCountM) {
    total = parseInt(objectsCountM[1], 10);
  }
  const sumMerged = merged.reduce((s, r) => s + r.count, 0);
  if (!objectsCountM || total <= 0 || (sumMerged > 0 && total < sumMerged * 0.5)) {
    total = Math.max(total, sumMerged);
  }

  let totalBytes: number | null = null;
  const physTot = fragment.match(
    /<objects-num-bytes-physical>(\d+)<\/objects-num-bytes-physical>/i
  );
  if (physTot) {
    totalBytes = parseInt(physTot[1], 10);
    if (!Number.isFinite(totalBytes) || totalBytes < 0) totalBytes = null;
  }
  if (totalBytes == null) {
    const logTot = fragment.match(
      /<objects-num-bytes-logical>(\d+)<\/objects-num-bytes-logical>/i
    );
    if (logTot) {
      totalBytes = parseInt(logTot[1], 10);
      if (!Number.isFinite(totalBytes) || totalBytes < 0) totalBytes = null;
    }
  }
  return { total, totalBytes };
}

/** Roku OS 14.5 reports per-thread groups without unique ids (one entry per Task *type*), so
 *  same-named groups are folded into one keyed by name — mirrors Roku Resource Monitor's fallback. */
export function mergeObjectGroupsByName(groups: ObjectCountGroup[]): ObjectCountGroup[] {
  const addBytes = (a: number | null, b: number | null): number | null =>
    a != null && b != null ? a + b : (a ?? b);
  const byName = new Map<string, ObjectCountGroup>();
  for (const g of groups) {
    const prev = byName.get(g.name);
    if (!prev) {
      byName.set(g.name, { ...g, id: g.name, key: g.name, rows: g.rows.map((r) => ({ ...r })), allRows: g.allRows.map((r) => ({ ...r })) });
      continue;
    }
    prev.count += g.count;
    prev.bytes = addBytes(prev.bytes, g.bytes);
    const rows = new Map(prev.allRows.map((r) => [r.label, { ...r }]));
    for (const r of g.allRows) {
      const p = rows.get(r.label);
      if (p) {
        p.count += r.count;
        p.bytes = addBytes(p.bytes ?? null, r.bytes ?? null);
      } else {
        rows.set(r.label, { ...r });
      }
    }
    prev.allRows = [...rows.values()].sort((a, b) => b.count - a.count);
    prev.rows = prev.allRows.slice(0, 10);
  }
  return [...byName.values()];
}

/** True when a `software-version` string ("16.0.4", "14.5.4 build 4164") is known to be below
 *  `major.minor`. Unknown/unparseable → false (not known to be below). */
export function softwareVersionBelow(version: string | null | undefined, major: number, minor: number): boolean {
  const m = typeof version === 'string' ? version.match(/(\d+)\.(\d+)/) : null;
  if (!m) return false;
  const maj = Number(m[1]);
  const min = Number(m[2]);
  return maj < major || (maj === major && min < minor);
}

/** `<groups><group>` blocks (one per thread). Name/id/totals live before the group's own
 *  `<objects>` list, so they are read from that head only. */
function parseObjectGroups(fragment: string): ObjectCountGroup[] {
  const out: ObjectCountGroup[] = [];
  for (const m of fragment.matchAll(/<group>([\s\S]*?)<\/group>/gi)) {
    const g = m[1];
    const objectsAt = g.search(/<objects>/i);
    const head = objectsAt >= 0 ? g.slice(0, objectsAt) : g;
    const name = head.match(/<name>([^<]*)<\/name>/i)?.[1]?.trim() ?? '';
    const id = head.match(/<thread-id>([^<]*)<\/thread-id>/i)?.[1]?.trim() ?? '';
    if (!name && !id) continue;
    const rows = parseObjectRowsMerged(g);
    const { total, totalBytes } = parseFragmentTotals(head, rows);
    out.push({ id: id || name, name: name || id, key: `${id || name}|${name || id}`, count: total, bytes: totalBytes, rows: rows.slice(0, 10), allRows: rows });
  }
  return out;
}

/**
 * Roku OS app-object-counts document: `<object><type>…</type><count>…</count>` plus optional
 * `<subtype>` and `<num-bytes-physical>`. With `?format=app-and-group-totals` the app-wide list
 * sits under `<totals>` and every type is repeated per thread under `<groups>` — type rows are
 * scoped to `<totals>` so the per-type merge does not double-count.
 */
function parseAppObjectCountsStructured(xml: string): ObjectCountsBreakdown | null {
  if (!xml.includes('<object>')) return null;
  const groupsM = xml.match(/<groups>([\s\S]*?)<\/groups>/i);
  const totalsM = groupsM ? xml.match(/<totals>([\s\S]*?)<\/totals>/i) : null;
  const scope = totalsM ? totalsM[1] : groupsM ? xml.replace(groupsM[0], '') : xml;

  const merged = parseObjectRowsMerged(scope);
  if (merged.length === 0) return null;
  const { total, totalBytes } = parseFragmentTotals(scope, merged);
  const groups = groupsM ? parseObjectGroups(groupsM[1]) : [];

  return { rows: merged.slice(0, 10), allRows: merged, total, totalBytes, ...(groups.length > 0 ? { groups } : {}) };
}

/** Parse per-type counts (and optional bytes) from app-object-counts XML. */
export function parseObjectCountsBreakdown(xml: string): ObjectCountsBreakdown {
  if (!xml) return { rows: [], allRows: [], total: 0, totalBytes: null };

  const structured = parseAppObjectCountsStructured(xml);
  if (structured) return structured;

  const pairs: ObjectCountRow[] = [];

  const tryPair = (name: string, countStr: string) => {
    const c = parseInt(countStr, 10);
    if (!Number.isFinite(c) || c < 0) return;
    const label = name.trim().slice(0, 48) || S.devApp.unknown;
    pairs.push({ label, count: c });
  };

  const bytesByLabel = new Map<string, number>();
  const addBytes = (name: string, bytesStr: string) => {
    const b = parseInt(bytesStr, 10);
    if (!Number.isFinite(b) || b < 0) return;
    const label = name.trim().slice(0, 48) || S.devApp.unknown;
    bytesByLabel.set(label, (bytesByLabel.get(label) ?? 0) + b);
  };

  const re1 = /\b(?:type|name|object-class|class)="([^"]+)"[^>]{0,200}?\bcount="(\d+)"/gi;
  let m: RegExpExecArray | null;
  while ((m = re1.exec(xml)) !== null) {
    tryPair(m[1], m[2]);
  }
  if (pairs.length === 0) {
    const re2 = /\bcount="(\d+)"[^>]{0,200}?\b(?:type|name|object-class|class)="([^"]+)"/gi;
    while ((m = re2.exec(xml)) !== null) {
      tryPair(m[2], m[1]);
    }
  }

  const re3 =
    /\b(?:object_class|object-class|objectClass|objectType|objecttype)="([^"]+)"[^>]{0,240}?\b(?:count|value|num)="(\d+)"/gi;
  while ((m = re3.exec(xml)) !== null) {
    tryPair(m[1], m[2]);
  }
  const re4 =
    /\b(?:count|value|num)="(\d+)"[^>]{0,240}?\b(?:object_class|object-class|objectClass|objectType|objecttype)="([^"]+)"/gi;
  while ((m = re4.exec(xml)) !== null) {
    tryPair(m[2], m[1]);
  }

  const reTag = /<([A-Za-z][\w:.-]*)\b[^>]*\bcount="(\d+)"[^>]*\/?>/gi;
  while ((m = reTag.exec(xml)) !== null) {
    const tag = m[1];
    if (OBJECT_COUNT_TAG_EXCLUDE.has(tag.toLowerCase())) continue;
    tryPair(tag, m[2]);
  }

  const reB1 =
    /\b(?:type|name|object-class|class)="([^"]+)"[^>]{0,240}?\b(?:bytes|memory|heap|size)="(\d+)"/gi;
  while ((m = reB1.exec(xml)) !== null) {
    addBytes(m[1], m[2]);
  }
  const reB2 =
    /\b(?:bytes|memory|heap|size)="(\d+)"[^>]{0,240}?\b(?:type|name|object-class|class)="([^"]+)"/gi;
  while ((m = reB2.exec(xml)) !== null) {
    addBytes(m[2], m[1]);
  }
  const reTagBytes = /<([A-Za-z][\w:.-]*)\b[^>]*\b(?:bytes|memory|heap|size)="(\d+)"[^>]*\/?>/gi;
  while ((m = reTagBytes.exec(xml)) !== null) {
    const tag = m[1];
    if (OBJECT_COUNT_TAG_EXCLUDE.has(tag.toLowerCase())) continue;
    addBytes(tag, m[2]);
  }

  const byLabel = new Map<string, number>();
  for (const p of pairs) {
    byLabel.set(p.label, (byLabel.get(p.label) ?? 0) + p.count);
  }
  const rowsSorted = [...byLabel.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);

  let total = 0;
  const totalM = xml.match(/<total[^>]*>(\d+)<\/total>/i);
  if (totalM) {
    total = parseInt(totalM[1], 10);
  }
  const sumRows = rowsSorted.reduce((s, r) => s + r.count, 0);
  if (rowsSorted.length > 0) {
    if (total <= 0 || (sumRows > 0 && total < sumRows * 0.5)) {
      total = sumRows;
    }
  } else if (total <= 0) {
    total = sumRows;
  }

  let totalBytes: number | null = null;
  const totalBytesAttr = xml.match(/<total[^>]*\b(?:bytes|memory|heap|size)="(\d+)"/i);
  if (totalBytesAttr) {
    totalBytes = parseInt(totalBytesAttr[1], 10);
    if (!Number.isFinite(totalBytes) || totalBytes < 0) totalBytes = null;
  }
  const physAgg = xml.match(
    /<objects-num-bytes-physical>(\d+)<\/objects-num-bytes-physical>/i
  );
  if (totalBytes == null && physAgg) {
    totalBytes = parseInt(physAgg[1], 10);
    if (!Number.isFinite(totalBytes) || totalBytes < 0) totalBytes = null;
  }

  const allRows = rowsSorted.map((r) => ({
    label: r.label,
    count: r.count,
    bytes: bytesByLabel.has(r.label) ? (bytesByLabel.get(r.label) ?? null) : null
  }));
  const top = allRows.slice(0, 10);

  const sumTopBytes = top.reduce((s, r) => s + (typeof r.bytes === 'number' ? r.bytes : 0), 0);
  if (totalBytes == null && sumTopBytes > 0) {
    totalBytes = sumTopBytes;
  }

  return { rows: top, allRows, total, totalBytes };
}

export type TsSeries = {
  id: string;
  color: string;
  values: Array<number | null>;
  /** Horizontal reference across the plot (e.g. memory limit). Not sampled from `values`. */
  yConstant?: number;
};

/** A moment to mark on the time axis (e.g. an app beacon): a dashed line across the plot with a
 *  dot at the top; `label` and `detail` join the hover tooltip when the pointer is on the line. */
export type TsEvent = { atMs: number; color: string; label: string; detail?: string };

/** Optional hover scrubber (CPU / memory charts): labels keyed by {@link TsSeries.id}. */
export type TimeseriesHoverOpts = {
  seriesLabels: Record<string, string>;
  /** Extra tooltip lines for the sample under the pointer (e.g. the call sites behind a poll). */
  sampleLines?: (sampleIndex: number) => Array<{ text: string; color?: string }>;
};

function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) {
    e.setAttribute(k, String(v));
  }
  return e;
}

/** Default chart window if timing settings are missing or invalid (5 min). */
const DEFAULT_CHART_HISTORY_MS = 300_000;

/** Format “mm:ss” for a duration in seconds (time ago / span). */
function formatMmSs(totalSec: number): string {
  if (!Number.isFinite(totalSec)) return '00:00';
  const sec = Math.max(0, Math.round(totalSec));
  const mm = Math.floor(sec / 60);
  const ss = sec % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function finitePositiveMs(v: unknown, fallback: number): number {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  return fallback;
}

type AgePoint = { idx: number; age: number };

function seriesHasFiniteSampleAt(s: TsSeries, i: number): boolean {
  if (typeof s.yConstant === 'number' && Number.isFinite(s.yConstant)) return false;
  const v = s.values[i];
  return typeof v === 'number' && Number.isFinite(v);
}

/** True if at least one non-constant series would draw a point at this ring index (see draw loop). */
function indexHasPlottedSample(series: TsSeries[], i: number): boolean {
  for (const s of series) {
    if (seriesHasFiniteSampleAt(s, i)) return true;
  }
  return false;
}

function pickAgeBracket(
  targetAgeMs: number,
  pts: AgePoint[]
): { i0: number; i1: number; alpha: number } {
  if (pts.length === 0) return { i0: 0, i1: 0, alpha: 0 };
  if (pts.length === 1) return { i0: pts[0].idx, i1: pts[0].idx, alpha: 0 };
  const oldest = pts[0];
  const newest = pts[pts.length - 1];
  if (targetAgeMs > oldest.age) return { i0: oldest.idx, i1: oldest.idx, alpha: 0 };
  if (targetAgeMs < newest.age) return { i0: newest.idx, i1: newest.idx, alpha: 0 };
  for (let i = 0; i < pts.length - 1; i++) {
    const hi = pts[i].age;
    const lo = pts[i + 1].age;
    if (hi >= targetAgeMs && targetAgeMs >= lo) {
      const span = hi - lo;
      const alpha = span > 1e-6 ? (hi - targetAgeMs) / span : 0;
      return { i0: pts[i].idx, i1: pts[i + 1].idx, alpha: Math.max(0, Math.min(1, alpha)) };
    }
  }
  return { i0: newest.idx, i1: newest.idx, alpha: 0 };
}

function lerpSeriesValue(
  values: Array<number | null>,
  i0: number,
  i1: number,
  alpha: number
): number | null {
  const va = values[i0];
  const vb = values[i1];
  if (typeof va === 'number' && Number.isFinite(va) && typeof vb === 'number' && Number.isFinite(vb)) {
    return va * (1 - alpha) + vb * alpha;
  }
  if (typeof va === 'number' && Number.isFinite(va)) return va;
  if (typeof vb === 'number' && Number.isFinite(vb)) return vb;
  return null;
}

function formatHoverAge(ageMs: number): string {
  if (!Number.isFinite(ageMs) || ageMs < 0) return '—';
  if (ageMs < 750) return S.devApp.chartAxisNow;
  return `${formatMmSs(ageMs / 1000)} ago`;
}

/**
 * Per-SVG last mouse pointer state, used to restore the hover tooltip after the chart is redrawn
 * (each refresh recreates the hit rect, so without a replay the tooltip vanishes until the cursor
 * moves again).
 */
type LastPointerState = { x: number; y: number; isOver: boolean };
const lastPointerBySvg: WeakMap<SVGSVGElement, LastPointerState> = new WeakMap();

/**
 * True when the SVG is actually on screen. Charts poll every 0.5–5s per device forever, and the
 * old code full-rebuilt the SVG each tick even for charts in a hidden tab / collapsed panel —
 * the dominant CPU/GC churn. `checkVisibility()` (Chromium, present in this Electron) returns
 * false for `display:none`/`visibility:hidden` ancestors; disconnected nodes are skipped too.
 */
function isSvgRenderable(svg: SVGSVGElement): boolean {
  const anyEl = svg as unknown as { checkVisibility?: () => boolean };
  if (typeof anyEl.checkVisibility === 'function') return anyEl.checkVisibility();
  return svg.isConnected;
}

function clearNode(node: Element): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/** Remove the per-frame hover layer (hit rect + tooltip) so it can be re-created with live data. */
function removeChartHover(svg: SVGSVGElement): void {
  svg.querySelectorAll('.remote-ts-hit-area, .remote-ts-hover-layer').forEach((n) => n.remove());
}

/** Persistent structural groups for the full timeseries chart (grid/labels reused across frames). */
const tsChartState = new WeakMap<
  SVGSVGElement,
  { gridG: SVGGElement; eventG: SVGGElement; lineG: SVGGElement; labelG: SVGGElement; axisSig: string; vbH: number }
>();

/** Persistent structural nodes for the sparkline (plot bg + clip built once; only lines redraw). */
const sparkState = new WeakMap<
  SVGSVGElement,
  { lineG: SVGGElement; clipId: string }
>();

type HoverLayout = {
  pl: number;
  pt: number;
  gw: number;
  gh: number;
  vbW: number;
  vbH: number;
  historyMs: number;
  nowMs: number;
  sampleAt: Array<number | null>;
  series: TsSeries[];
  seriesLabels: Record<string, string>;
  yFormat: (n: number) => string;
  /** Do not interpolate tooltip values across larger wall-clock gaps between bracket samples. */
  maxSampleGapMs: number;
  /** Event markers already placed on the plot (x in viewBox units). */
  events: Array<{ x: number; label: string; color: string; detail?: string }>;
  sampleLines?: TimeseriesHoverOpts['sampleLines'];
};

function attachTimeseriesHover(svg: SVGSVGElement, h: HoverLayout): void {
  const {
    pl,
    pt,
    gw,
    gh,
    vbW,
    vbH,
    historyMs,
    nowMs,
    sampleAt,
    series,
    seriesLabels,
    yFormat,
    maxSampleGapMs,
    events,
    sampleLines
  } = h;

  const n = Math.min(
    sampleAt.length,
    ...series.map((s) =>
      typeof s.yConstant === 'number' && Number.isFinite(s.yConstant)
        ? sampleAt.length
        : s.values.length
    )
  );
  const hasSampledSeries = series.some(
    (s) => !(typeof s.yConstant === 'number' && Number.isFinite(s.yConstant))
  );
  const pts: AgePoint[] = [];
  for (let i = 0; i < n; i++) {
    const ts = sampleAt[i];
    if (ts == null || !Number.isFinite(ts)) continue;
    const ageMs = nowMs - ts;
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > historyMs) continue;
    if (hasSampledSeries && !indexHasPlottedSample(series, i)) continue;
    pts.push({ idx: i, age: ageMs });
  }
  if (pts.length === 0) return;

  pts.sort((a, b) => b.age - a.age);
  const oldestAge = pts[0].age;
  const newestAge = pts[pts.length - 1].age;

  const hit = el('rect', {
    x: String(pl),
    y: String(pt),
    width: String(gw),
    height: String(gh),
    fill: 'transparent',
    stroke: 'none',
    'pointer-events': 'all',
    class: 'remote-ts-hit-area'
  });

  const hoverG = el('g', { class: 'remote-ts-hover-layer', 'pointer-events': 'none' });
  const vline = el('line', {
    x1: String(pl),
    y1: String(pt),
    x2: String(pl),
    y2: String(pt + gh),
    stroke: 'rgba(255,255,255,0.4)',
    'stroke-width': '1',
    'stroke-dasharray': '4 3',
    visibility: 'hidden',
    class: 'remote-ts-hover-vline'
  });
  const tooltipBg = el('rect', {
    rx: '5',
    ry: '5',
    fill: 'rgba(14, 14, 20, 0.96)',
    stroke: 'rgba(139, 92, 246, 0.35)',
    'stroke-width': '1',
    visibility: 'hidden',
    class: 'remote-ts-hover-tooltip-bg'
  });
  const tooltipTextG = el('g', { class: 'remote-ts-hover-tooltip-text', visibility: 'hidden' });

  hoverG.appendChild(vline);
  hoverG.appendChild(tooltipBg);
  hoverG.appendChild(tooltipTextG);

  function hide(): void {
    vline.setAttribute('visibility', 'hidden');
    tooltipBg.setAttribute('visibility', 'hidden');
    tooltipTextG.setAttribute('visibility', 'hidden');
  }

  function markOver(clientX: number, clientY: number): void {
    lastPointerBySvg.set(svg, { x: clientX, y: clientY, isOver: true });
  }
  function markOut(): void {
    const prev = lastPointerBySvg.get(svg);
    if (prev) lastPointerBySvg.set(svg, { ...prev, isOver: false });
  }

  function showAt(clientX: number, clientY: number): void {
    const p = svg.createSVGPoint();
    p.x = clientX;
    p.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) {
      hide();
      return;
    }
    const m = p.matrixTransform(ctm.inverse());
    const mx = m.x;
    const my = m.y;
    if (mx < pl || mx > pl + gw || my < pt || my > pt + gh) {
      hide();
      return;
    }

    const u = (mx - pl) / gw;
    const targetAge = Math.max(0, Math.min(historyMs, (1 - u) * historyMs));
    const spanEps = 0.5;
    if (pts.length === 1) {
      const a = pts[0].age;
      const xSample = pl + gw * (1 - Math.max(0, Math.min(historyMs, a)) / historyMs);
      if (Math.abs(mx - xSample) > 14) {
        hide();
        return;
      }
    } else if (targetAge > oldestAge + spanEps || targetAge < newestAge - spanEps) {
      hide();
      return;
    }

    const { i0, i1, alpha } = pickAgeBracket(targetAge, pts);

    const ts0 = sampleAt[i0];
    const ts1 = sampleAt[i1];
    const age0 =
      ts0 != null && Number.isFinite(ts0) ? nowMs - ts0 : Number.NaN;
    const age1 =
      ts1 != null && Number.isFinite(ts1) ? nowMs - ts1 : Number.NaN;
    const hugeGap =
      maxSampleGapMs > 0 &&
      ts0 != null &&
      ts1 != null &&
      Number.isFinite(ts0) &&
      Number.isFinite(ts1) &&
      Math.abs(ts1 - ts0) > maxSampleGapMs;
    /**
     * Drawing breaks polylines across these gaps, so the X band between the two samples has no line.
     * Snapping hover to the nearer endpoint (below) would still show values under the scrub line in
     * that empty band — suppress series values unless the scrub is essentially at a real sample age.
     */
    const gapHoverDead =
      hugeGap &&
      Number.isFinite(age0) &&
      Number.isFinite(age1) &&
      (() => {
        const olderAge = Math.max(age0, age1);
        const newerAge = Math.min(age0, age1);
        const eps = 0.5;
        return targetAge > newerAge + eps && targetAge < olderAge - eps;
      })();

    let alphaUse = alpha;
    if (hugeGap && !gapHoverDead) {
      alphaUse = Math.abs(targetAge - age0) <= Math.abs(targetAge - age1) ? 0 : 1;
    }

    vline.setAttribute('x1', String(mx));
    vline.setAttribute('x2', String(mx));
    vline.setAttribute('visibility', 'visible');

    const lines: Array<{ text: string; color?: string; swatch?: string }> = [{ text: formatHoverAge(targetAge) }];
    // Event markers under (or within a few px of) the scrub line lead the list, each with its colour dot.
    for (const e of events) {
      if (Math.abs(e.x - mx) <= 5) lines.push({ text: e.detail ? `${e.label} · ${e.detail}` : e.label, swatch: e.color });
    }
    for (const s of series) {
      const constY =
        typeof s.yConstant === 'number' && Number.isFinite(s.yConstant)
          ? s.yConstant
          : null;
      const v =
        constY != null
          ? constY
          : gapHoverDead
            ? null
            : lerpSeriesValue(s.values, i0, i1, alphaUse);
      const label = seriesLabels[s.id] ?? s.id;
      lines.push({ text: `${label}: ${v != null && Number.isFinite(v) ? yFormat(v) : '—'}`, swatch: s.color });
    }
    if (sampleLines && !gapHoverDead) lines.push(...sampleLines(alphaUse < 0.5 ? i0 : i1));

    const padX = 8;
    const padY = 6;
    const lineH = 12;
    const fontSize = 9;
    const maxChars = Math.max(...lines.map((l) => l.text.length + (l.swatch ? 2 : 0)), 8);
    const tw = Math.min(vbW - pl - 4, Math.max(108, maxChars * 5.8 + padX * 2));
    const th = padY * 2 + lines.length * lineH;

    let tx = mx + 10;
    if (tx + tw > vbW - 4) tx = mx - tw - 10;
    tx = Math.max(4, Math.min(tx, vbW - tw - 4));
    let ty = my - th / 2;
    ty = Math.max(pt + 4, Math.min(ty, pt + gh - th - 4));

    tooltipBg.setAttribute('x', String(tx));
    tooltipBg.setAttribute('y', String(ty));
    tooltipBg.setAttribute('width', String(tw));
    tooltipBg.setAttribute('height', String(th));
    tooltipBg.setAttribute('visibility', 'visible');

    while (tooltipTextG.firstChild) tooltipTextG.removeChild(tooltipTextG.firstChild);
    lines.forEach((line, i) => {
      const t = el('text', {
        x: String(tx + padX),
        y: String(ty + padY + fontSize + i * lineH),
        fill: line.color ?? (i === 0 ? 'rgba(148, 163, 184, 0.95)' : 'rgba(241, 245, 249, 0.98)'),
        'font-size': String(fontSize),
        'font-family': 'JetBrains Mono, ui-monospace, monospace',
        'font-weight': i === 0 ? '500' : '600'
      });
      if (line.swatch) {
        const dot = el('tspan', { fill: line.swatch });
        dot.textContent = '● ';
        t.appendChild(dot);
        t.appendChild(document.createTextNode(line.text));
      } else {
        t.textContent = line.text;
      }
      tooltipTextG.appendChild(t);
    });
    tooltipTextG.setAttribute('visibility', 'visible');
  }

  hit.addEventListener('mousemove', (ev) => {
    markOver(ev.clientX, ev.clientY);
    showAt(ev.clientX, ev.clientY);
  });
  hit.addEventListener('mouseleave', () => {
    markOut();
    hide();
  });
  hit.addEventListener('touchstart', (ev) => {
    const touch = ev.touches[0];
    if (touch) showAt(touch.clientX, touch.clientY);
  }, { passive: true });
  hit.addEventListener(
    'touchmove',
    (ev) => {
      const touch = ev.touches[0];
      if (touch) showAt(touch.clientX, touch.clientY);
    },
    { passive: true }
  );
  hit.addEventListener('touchend', hide, { passive: true });
  hit.addEventListener('touchcancel', hide, { passive: true });

  svg.appendChild(hit);
  svg.appendChild(hoverG);

  /**
   * The redraw above wiped the previous hit rect mid-hover. Replay the last known pointer position
   * so the tooltip reappears with updated values instead of waiting for the next mousemove.
   */
  const last = lastPointerBySvg.get(svg);
  if (last && last.isOver) {
    showAt(last.x, last.y);
  }
}

/**
 * Draw a multi-series time-series chart (replaces SVG children).
 * `values` arrays must align index-wise with each other and with `sampleAt`.
 * X-axis spans `historyMs` (may be shorter than the ring’s configured retention while a session ramps up):
 * each point is placed by wall-clock age (`nowMs - sampleAt[i]`), so sparse data still uses the full
 * axis width instead of being squeezed to the right edge.
 * {@link maxSampleGapMs} breaks polylines (and hover interpolation) across longer wall-clock gaps
 * between consecutive plotted samples (e.g. performance polling paused).
 */
export function drawTimeseriesChart(
  svg: SVGSVGElement,
  opts: {
    series: TsSeries[];
    yMin: number;
    yMax: number;
    yTickCount?: number;
    yFormat: (n: number) => string;
    /** Wall ms when each ring slot was sampled; null skips that index. */
    sampleAt: Array<number | null>;
    /** Plot width represents this much history (newest at right). */
    historyMs: number;
    /** Reference time for ages (typically Date.now()). */
    nowMs: number;
    /**
     * Break line segments when consecutive included samples differ in wall time by more than this (ms).
     * Defaults to 30s if unset/invalid.
     */
    maxSampleGapMs?: number;
    /** Vertical scrub line + tooltip at pointer X (CPU / memory). */
    hover?: TimeseriesHoverOpts;
    /** Moments to mark across the plot (app beacons); named in the hover tooltip, not on the plot. */
    events?: TsEvent[];
    /** Shaded area between two series (by id) wherever both have a sample — e.g. JS Heap's reclaimable band
     *  between Used and Retained. Drawn under the lines. */
    bands?: Array<{ upperId: string; lowerId: string; color: string }>;
    /** Per-sample columns on their own scale (e.g. bytes allocated per poll behind a live-object line). Drawn
     *  under the lines; values are read into the hover via `hover.sampleLines`. */
    columns?: { values: Array<number | null>; color: string; yMax: number };
  }
): void {
  // Skip all work when the chart isn't on screen (hidden tab / collapsed panel).
  if (!isSvgRenderable(svg)) return;

  // Fixed width in viewBox units (text sizes are set against it); the height follows the box the
  // SVG is rendered in, so the plot fills it instead of letterboxing a fixed 2.1:1 drawing. The
  // scale stays uniform (same aspect as the box), so text does not stretch.
  const vbW = 420;
  const box = svg.getBoundingClientRect();
  const vbH = box.width > 0 && box.height > 0 ? Math.max(150, Math.min(320, Math.round((vbW * box.height) / box.width))) : 200;

  const { yMin, yMax, series } = opts;
  const ySpan = yMax - yMin || 1;
  const tickCount = Math.max(2, Math.min(8, opts.yTickCount ?? 5));
  // The left gutter fits the longest y tick label (9px text, ~5.2 units a character) instead of
  // a fixed width that long numbers spill out of; 36 stays the floor so short axes line up.
  const tickLabels: string[] = [];
  for (let i = 0; i <= tickCount; i++) tickLabels.push(opts.yFormat(yMin + (ySpan * i) / tickCount));
  const pl = Math.max(36, Math.ceil(Math.max(...tickLabels.map((t) => t.length)) * 5.2 + 8));
  const pr = 4;
  const pt = 10;
  const pb = 28;
  const gw = vbW - pl - pr;
  const gh = vbH - pt - pb;
  const historyMs = finitePositiveMs(opts.historyMs, DEFAULT_CHART_HISTORY_MS);
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const maxGapMs = finitePositiveMs(opts.maxSampleGapMs, 30_000);

  // Persist the three structural groups across frames. Grid + axis labels only change when the
  // axis / time-window changes; only the data lines (and hover) are rebuilt each frame.
  let st = tsChartState.get(svg);
  if (st && st.vbH !== vbH) {
    st.vbH = vbH;
    svg.setAttribute('viewBox', `0 0 ${vbW} ${vbH}`);
  }
  if (!st) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.setAttribute('viewBox', `0 0 ${vbW} ${vbH}`);
    const g = el('g', { class: 'remote-ts-grid' });
    const ev = el('g', { class: 'remote-ts-events' });
    const l = el('g', { class: 'remote-ts-lines' });
    const b = el('g', { class: 'remote-ts-labels' });
    // Z-order: grid, event markers (under the data), lines, labels (hover appends on top later).
    svg.appendChild(g);
    svg.appendChild(ev);
    svg.appendChild(l);
    svg.appendChild(b);
    st = { gridG: g, eventG: ev, lineG: l, labelG: b, axisSig: '', vbH };
    tsChartState.set(svg, st);
  }
  const gridG = st.gridG;
  const eventG = st.eventG;
  const lineG = st.lineG;
  const labelG = st.labelG;

  const xFromAgeMs = (ageMs: number) => {
    const a = Math.max(0, Math.min(historyMs, ageMs));
    return pl + gw * (1 - a / historyMs);
  };

  // Rebuild grid + axis labels only when the axis / window changed (they're otherwise identical
  // frame to frame — the bulk of the old per-tick allocation). The active locale is part of the
  // signature so a live language switch rebuilds the axis text (the "now" tick) — otherwise a chart
  // whose numeric bounds never move (e.g. the fixed 0–100% CPU chart) would keep the old language.
  const axisSig = `${getLocale()}|${yMin}|${yMax}|${tickCount}|${historyMs}|${vbH}|${tickLabels.join('\u0001')}`;
  if (st.axisSig !== axisSig) {
    st.axisSig = axisSig;
    clearNode(gridG);
    clearNode(labelG);

    for (let i = 0; i <= tickCount; i++) {
      const t = yMin + (ySpan * i) / tickCount;
      const y = pt + gh - (gh * i) / tickCount;
      const line = el('line', {
        x1: String(pl),
        y1: String(y),
        x2: String(pl + gw),
        y2: String(y),
        stroke: 'rgba(255,255,255,0.07)',
        'stroke-width': '1'
      });
      gridG.appendChild(line);
      const txt = el('text', {
        x: String(pl - 3),
        y: String(y + 3),
        fill: 'var(--text-muted, #888)',
        'font-size': '9',
        'text-anchor': 'end'
      });
      txt.textContent = tickLabels[i];
      labelG.appendChild(txt);
    }

    const xTickDivs = 6;
    for (let k = 0; k <= xTickDivs; k++) {
      const agoMs = (historyMs * k) / xTickDivs;
      const x = xFromAgeMs(agoMs);
      /* k === 0 is newest (right edge); middle-anchored “now” was clipped at the SVG/card edge. */
      const isRightmost = k === 0;
      const t = el('text', {
        x: String(isRightmost ? Math.min(pl + gw - 2, vbW - 4) : x),
        y: String(vbH - 6),
        fill: 'var(--text-muted, #888)',
        'font-size': '8',
        'text-anchor': isRightmost ? 'end' : 'middle'
      });
      t.textContent = agoMs < 750 ? S.devApp.chartAxisNow : formatMmSs(agoMs / 1000);
      labelG.appendChild(t);
    }
  }

  // Event markers and data lines are rebuilt every frame.
  clearNode(eventG);
  const placedEvents: HoverLayout['events'] = [];
  for (const e of opts.events ?? []) {
    const ageMs = nowMs - e.atMs;
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > historyMs) continue;
    const x = xFromAgeMs(ageMs);
    eventG.appendChild(el('line', {
      x1: x.toFixed(2), y1: String(pt), x2: x.toFixed(2), y2: String(pt + gh),
      stroke: e.color, 'stroke-width': '1', 'stroke-dasharray': '3 3', 'stroke-opacity': '0.7'
    }));
    eventG.appendChild(el('circle', { cx: x.toFixed(2), cy: String(pt), r: '2.6', fill: e.color }));
    placedEvents.push({ x, label: e.label, color: e.color, detail: e.detail });
  }
  clearNode(lineG);

  const hasYConstant = series.some(
    (s) => typeof s.yConstant === 'number' && Number.isFinite(s.yConstant)
  );
  const n = Math.min(
    opts.sampleAt.length,
    ...series.map((s) =>
      typeof s.yConstant === 'number' && Number.isFinite(s.yConstant)
        ? Number.POSITIVE_INFINITY
        : s.values.length
    )
  );

  if (n < 1 && !hasYConstant) {
    removeChartHover(svg);
    return;
  }

  /** Plot coordinates of one series' included samples, keyed by ring index (shared by bands and columns). */
  const plotPoints = (values: Array<number | null>, yMaxOverride?: number): Map<number, { x: number; y: number }> => {
    const out = new Map<number, { x: number; y: number }>();
    const span = yMaxOverride != null ? yMaxOverride - yMin || 1 : ySpan;
    for (let i = 0; i < Math.min(n, values.length); i++) {
      const ts = opts.sampleAt[i];
      const v = values[i];
      if (ts == null || v == null || !Number.isFinite(v)) continue;
      const ageMs = nowMs - ts;
      if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > historyMs) continue;
      const x = xFromAgeMs(ageMs);
      const y = pt + gh - ((v - yMin) / span) * gh;
      if (Number.isFinite(x) && Number.isFinite(y)) out.set(i, { x, y });
    }
    return out;
  };
  if (opts.columns && opts.columns.values.length) {
    const pts = plotPoints(opts.columns.values, Math.max(opts.columns.yMax, 1));
    const w = Math.max(1.5, Math.min(8, (gw / n) * 0.7));
    for (const { x, y } of pts.values()) {
      const h = pt + gh - y;
      if (h <= 0) continue;
      lineG.appendChild(el('rect', { x: (x - w / 2).toFixed(2), y: y.toFixed(2), width: w.toFixed(2), height: h.toFixed(2), fill: opts.columns.color, rx: '1' }));
    }
  }
  for (const band of opts.bands ?? []) {
    const upper = series.find((s) => s.id === band.upperId);
    const lower = series.find((s) => s.id === band.lowerId);
    if (!upper || !lower) continue;
    const up = plotPoints(upper.values);
    const lo = plotPoints(lower.values);
    // Contiguous runs where both series have a point become one polygon each, broken across the same
    // wall-clock gaps the lines break on so a paused window is not bridged by a filled band.
    let run: number[] = [];
    let prevTs: number | null = null;
    const flush = (): void => {
      if (run.length >= 2) {
        const top = run.map((i) => `${up.get(i)!.x.toFixed(2)},${up.get(i)!.y.toFixed(2)}`);
        const bottom = [...run].reverse().map((i) => `${lo.get(i)!.x.toFixed(2)},${lo.get(i)!.y.toFixed(2)}`);
        lineG.appendChild(el('polygon', { points: [...top, ...bottom].join(' '), fill: band.color, stroke: 'none' }));
      }
      run = [];
    };
    for (let i = 0; i < n; i++) {
      const ts = opts.sampleAt[i];
      if (ts == null || !up.has(i) || !lo.has(i)) {
        flush();
        prevTs = null;
        continue;
      }
      if (prevTs != null && (ts < prevTs || ts - prevTs > maxGapMs)) flush();
      run.push(i);
      prevTs = ts;
    }
    flush();
  }

  for (const s of series) {
    if (typeof s.yConstant === 'number' && Number.isFinite(s.yConstant)) continue;
    /** Each segment is a contiguous run of ring indices (no null gaps between samples). */
    const segments: string[][] = [];
    let cur: string[] = [];
    let prevIdx = -999;
    let lastIncludedTs: number | null = null;
    let lastCx = 0;
    let lastCy = 0;
    let lastIdx = -1;
    for (let i = 0; i < n; i++) {
      const ts = opts.sampleAt[i];
      const v = s.values[i];
      if (ts == null || v == null || !Number.isFinite(v)) continue;
      const ageMs = nowMs - ts;
      if (!Number.isFinite(ageMs) || ageMs < 0) continue;
      // Older than the chart window: dropped from the ring logically — do not clamp to the left edge
      if (ageMs > historyMs) continue;
      if (cur.length > 0) {
        if (i - prevIdx > 1) {
          segments.push(cur);
          cur = [];
          lastIncludedTs = null;
        } else if (
          lastIncludedTs != null &&
          (ts < lastIncludedTs || ts - lastIncludedTs > maxGapMs)
        ) {
          segments.push(cur);
          cur = [];
          lastIncludedTs = null;
        }
      }
      const x = xFromAgeMs(ageMs);
      const y = pt + gh - ((v - yMin) / ySpan) * gh;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      cur.push(`${x.toFixed(2)},${y.toFixed(2)}`);
      prevIdx = i;
      lastIncludedTs = ts;
      lastCx = x;
      lastCy = y;
      lastIdx = i;
    }
    if (cur.length > 0) segments.push(cur);
    for (const pts of segments) {
      if (pts.length >= 2) {
        const poly = el('polyline', {
          fill: 'none',
          stroke: s.color,
          /* Thin strokes so overlapping series (e.g. CPU total vs user) stay readable */
          'stroke-width': '1.35',
          points: pts.join(' '),
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
          'shape-rendering': 'geometricPrecision'
        });
        lineG.appendChild(poly);
      }
    }
    if (lastIdx >= 0) {
      const dot = el('circle', {
        cx: String(lastCx.toFixed(2)),
        cy: String(lastCy.toFixed(2)),
        r: '2.25',
        fill: s.color,
        stroke: 'rgba(0,0,0,0.45)',
        'stroke-width': '0.65'
      });
      lineG.appendChild(dot);
    }
  }

  for (const s of series) {
    if (!(typeof s.yConstant === 'number' && Number.isFinite(s.yConstant))) continue;
    const y = pt + gh - ((s.yConstant - yMin) / ySpan) * gh;
    if (!Number.isFinite(y)) continue;
    if (y < pt - 2 || y > pt + gh + 2) continue;
    const hLine = el('line', {
      x1: String(pl),
      y1: String(y.toFixed(2)),
      x2: String(pl + gw),
      y2: String(y.toFixed(2)),
      stroke: s.color,
      'stroke-width': '1.15',
      'stroke-dasharray': '2 4',
      'stroke-opacity': '0.95'
    });
    lineG.appendChild(hLine);
  }

  // Recreate the hover layer each frame with live data (its closures capture the current
  // series/sampleAt/nowMs). Removing the prior one first prevents listener accumulation now
  // that we no longer wipe the whole SVG.
  removeChartHover(svg);
  if (opts.hover && n >= 1) {
    attachTimeseriesHover(svg, {
      pl,
      pt,
      gw,
      gh,
      vbW,
      vbH,
      historyMs,
      nowMs,
      sampleAt: opts.sampleAt,
      series,
      seriesLabels: opts.hover.seriesLabels,
      yFormat: opts.yFormat,
      maxSampleGapMs: maxGapMs,
      events: placedEvents,
      sampleLines: opts.hover.sampleLines
    });
  }
}

/**
 * Tiny time-series (no axes, grid, or hover): same wall-clock x mapping as {@link drawTimeseriesChart}.
 * For header perf strips and similar.
 */
export function drawSparklineTimeseries(
  svg: SVGSVGElement,
  opts: {
    series: TsSeries[];
    yMin: number;
    yMax: number;
    sampleAt: Array<number | null>;
    historyMs: number;
    nowMs: number;
    maxSampleGapMs?: number;
  }
): void {
  // Skip all work when the sparkline isn't on screen (header strips in a hidden tab, etc.).
  if (!isSvgRenderable(svg)) return;

  const vbW = 88;
  const vbH = 28;

  const pl = 2;
  const pr = 2;
  const pt = 2;
  const pb = 2;
  const gw = vbW - pl - pr;
  const gh = vbH - pt - pb;
  const plotRx = 3;

  // Build the static chrome (plot background + clip + line group) once per SVG and reuse it.
  // Only the data lines inside `lineG` are rebuilt each frame. This also stops the old code's
  // per-call `__sparkClipSeq` id churn (a fresh <clipPath> id allocated on every tick).
  let st = sparkState.get(svg);
  if (!st) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.setAttribute('viewBox', `0 0 ${vbW} ${vbH}`);
    svg.setAttribute('preserveAspectRatio', 'none');

    /* `vector-effect: non-scaling-stroke` keeps strokes at their declared screen-pixel width
     * regardless of how the tiny 88×28 viewBox is stretched into the host SVG. */
    const plotBg = el('rect', {
      x: String(pl),
      y: String(pt),
      width: String(gw),
      height: String(gh),
      rx: String(plotRx),
      fill: 'rgba(255,255,255,0.05)',
      stroke: 'rgba(255,255,255,0.08)',
      'stroke-width': '1',
      'vector-effect': 'non-scaling-stroke'
    });
    svg.appendChild(plotBg);

    /* Clip the data layer to the same rounded rect as the plot background. Unique id keeps
     * multiple sparklines on the page from clashing. */
    __sparkClipSeq += 1;
    const clipId = `remote-ts-spark-clip-${__sparkClipSeq}`;
    const defs = el('defs', {});
    const clipPath = el('clipPath', { id: clipId });
    clipPath.appendChild(
      el('rect', {
        x: String(pl),
        y: String(pt),
        width: String(gw),
        height: String(gh),
        rx: String(plotRx)
      })
    );
    defs.appendChild(clipPath);
    svg.appendChild(defs);

    const lineG = el('g', {
      class: 'remote-ts-spark-lines',
      'clip-path': `url(#${clipId})`
    });
    svg.appendChild(lineG);
    st = { lineG, clipId };
    sparkState.set(svg, st);
  }
  const lineG = st.lineG;
  clearNode(lineG);

  const { yMin, yMax, series } = opts;
  const ySpan = yMax - yMin || 1;
  const historyMs = finitePositiveMs(opts.historyMs, DEFAULT_CHART_HISTORY_MS);
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const maxGapMs = finitePositiveMs(opts.maxSampleGapMs, 30_000);

  const xFromAgeMs = (ageMs: number) => {
    const a = Math.max(0, Math.min(historyMs, ageMs));
    return pl + gw * (1 - a / historyMs);
  };

  const n = Math.min(
    opts.sampleAt.length,
    ...series.map((s) =>
      typeof s.yConstant === 'number' && Number.isFinite(s.yConstant)
        ? Number.POSITIVE_INFINITY
        : s.values.length
    )
  );

  for (const s of series) {
    if (!(typeof s.yConstant === 'number' && Number.isFinite(s.yConstant))) continue;
    const y = pt + gh - ((s.yConstant - yMin) / ySpan) * gh;
    if (!Number.isFinite(y) || y < pt - 1 || y > pt + gh + 1) continue;
    const hLine = el('line', {
      x1: String(pl),
      y1: String(y.toFixed(2)),
      x2: String(pl + gw),
      y2: String(y.toFixed(2)),
      stroke: s.color,
      'stroke-width': '1',
      'stroke-dasharray': '2 3',
      'stroke-opacity': '0.9',
      'vector-effect': 'non-scaling-stroke'
    });
    lineG.appendChild(hLine);
  }

  for (const s of series) {
    if (typeof s.yConstant === 'number' && Number.isFinite(s.yConstant)) continue;
    const segments: string[][] = [];
    let cur: string[] = [];
    let prevIdx = -999;
    let lastIncludedTs: number | null = null;
    for (let i = 0; i < n; i++) {
      const ts = opts.sampleAt[i];
      const v = s.values[i];
      if (ts == null || v == null || !Number.isFinite(v)) continue;
      const ageMs = nowMs - ts;
      if (!Number.isFinite(ageMs) || ageMs < 0) continue;
      if (ageMs > historyMs) continue;
      if (cur.length > 0) {
        if (i - prevIdx > 1) {
          segments.push(cur);
          cur = [];
          lastIncludedTs = null;
        } else if (
          lastIncludedTs != null &&
          (ts < lastIncludedTs || ts - lastIncludedTs > maxGapMs)
        ) {
          segments.push(cur);
          cur = [];
          lastIncludedTs = null;
        }
      }
      const x = xFromAgeMs(ageMs);
      const y = pt + gh - ((v - yMin) / ySpan) * gh;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      cur.push(`${x.toFixed(2)},${y.toFixed(2)}`);
      prevIdx = i;
      lastIncludedTs = ts;
    }
    if (cur.length > 0) segments.push(cur);
    for (const pts of segments) {
      if (pts.length >= 2) {
        const poly = el('polyline', {
          fill: 'none',
          stroke: s.color,
          'stroke-width': '1.35',
          points: pts.join(' '),
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
          'shape-rendering': 'geometricPrecision',
          'vector-effect': 'non-scaling-stroke'
        });
        lineG.appendChild(poly);
      }
    }
  }
  // lineG is a persistent child of the SVG (appended once on first draw); nothing to append here.
}

const DEFAULT_MEM_AXIS_BYTES = 256 * 1024 * 1024;

/**
 * Y-axis top for system memory chart: use chanperf-reported limit (total/limit) when present so the
 * scale is 0 … limit; otherwise a tight MB step ceiling from peak samples (no extra headroom).
 */
export function memChartYAxisMaxBytes(opts: {
  peakSampleBytes: number;
  chanperfLimitBytes: number | null;
}): number {
  const peak =
    typeof opts.peakSampleBytes === 'number' && Number.isFinite(opts.peakSampleBytes) && opts.peakSampleBytes > 0
      ? opts.peakSampleBytes
      : 0;
  const lim = opts.chanperfLimitBytes;
  if (lim != null && Number.isFinite(lim) && lim > 0) {
    return Math.max(lim, peak);
  }
  if (peak <= 0) return DEFAULT_MEM_AXIS_BYTES;
  const mb = peak / (1024 * 1024);
  const step = mb <= 64 ? 8 : mb <= 256 ? 16 : 32;
  return Math.ceil(mb / step) * step * 1024 * 1024;
}

/** @deprecated Prefer {@link memChartYAxisMaxBytes} for charts; kept for callers/tests. */
export function niceMemYMaxBytes(samples: Array<number | null>): number {
  const vals = samples.filter((v): v is number => v != null && Number.isFinite(v));
  if (vals.length === 0) return DEFAULT_MEM_AXIS_BYTES;
  const hi = Math.max(...vals);
  const pad = hi * 0.12 + 8 * 1024 * 1024;
  const target = hi + pad;
  const mb = target / (1024 * 1024);
  const step = mb <= 64 ? 8 : mb <= 256 ? 16 : 32;
  const roundedMb = Math.ceil(mb / step) * step;
  return roundedMb * 1024 * 1024;
}
