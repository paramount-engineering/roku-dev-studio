/**
 * Click-to-expand `"{object}"` values in a looked-up RALE node (App Connector Response card).
 *
 * TrackerTask summarises every roArray / roAssociativeArray / roSGNode field value as the string
 * `"{object}"` (`getItemObj` in roku-components/TrackerTask.xml); `getNodeById` / `getNodeByName`
 * never serialise nested values. The device can still serve them: RALE `getNodeData` with the node's
 * path plus a trailing `{ field }` (or `{ child }`) segment returns that value's own `fieldlist`, one
 * level per hop. This module maps each `"{object}"` leaf of the displayed payload to the path that
 * fetches it, and splices the fetched level back into the payload so the next render shows it (nested
 * `{object}` entries stay expandable with a longer path).
 *
 * Ordinal mapping, not DOM path recovery: `JSON.stringify` and the fold renderer emit string tokens in
 * the same depth-first key order, so the Nth `"{object}"` token on screen is the Nth `"{object}"`
 * leaf of a walk over the same object. `collectObjectLeaves` therefore records *every* occurrence
 * (`null` where the leaf is the node itself and cannot expand) and `decorateExpandables` zips that
 * list with the rendered tokens.
 */
import { RALE_OBJECT_PLACEHOLDER, flattenRaleFieldList } from './node-lookup.js';

export type RaleSeg = { child: number } | { field: string | number };

export interface ExpandableLeaf {
  /** RALE path for `getNodeData` that returns this value. */
  path: RaleSeg[];
  /** Replace the `"{object}"` leaf in the held payload with the fetched value. */
  set: (value: unknown) => void;
  /** A field (`availableAudioTracks`, `availableAudioTracks[0].Track`) or a child node (index). */
  kind: 'field' | 'child';
  /** Field label relative to its node, or the child index. Device text — escape before HTML. */
  label: string;
  /** Child node's subtype, when known. */
  subtype?: string;
}

export const EXPANDABLE_CLASS = 'rale-expandable';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);

/** Node levels produced by `buildExpansionValue` — walked as nodes (fieldlist / childlist), not values. */
const nodeExpansions = new WeakSet<object>();

/** The depth-first walkers behind {@link collectObjectLeaves} / {@link collectValueLeaves}, writing into `out`. */
function makeWalker(out: Array<ExpandableLeaf | null>) {

  // Every `{object}` under here is a token on screen but not expandable (the node itself, layout…).
  const countOnly = (v: unknown): void => {
    if (v === RALE_OBJECT_PLACEHOLDER) {
      out.push(null);
    } else if (Array.isArray(v)) {
      for (const x of v) countOnly(x);
    } else if (isRec(v)) {
      for (const k of Object.keys(v)) countOnly(v[k]);
    }
  };

  const setter = (parent: Rec | unknown[], key: string | number) => (value: unknown) => {
    (parent as Rec)[key as string] = value;
  };

  const walkEntry = (parent: Rec | unknown[], key: string | number, v: unknown, path: RaleSeg[], label: string): void => {
    if (v === RALE_OBJECT_PLACEHOLDER) {
      out.push({ path, set: setter(parent, key), kind: 'field', label });
    } else if (isRec(v) && nodeExpansions.has(v)) {
      walkNode(v, path);
    } else {
      walkValue(v, path, label);
    }
  };

  // An expanded array / AA at `base`: each index or key is one more {field} hop.
  const walkValue = (v: unknown, base: RaleSeg[], label: string): void => {
    if (Array.isArray(v)) {
      v.forEach((x, i) => walkEntry(v, i, x, [...base, { field: i }], `${label}[${i}]`));
    } else if (isRec(v)) {
      for (const k of Object.keys(v)) walkEntry(v, k, v[k], [...base, { field: k }], `${label}.${k}`);
    }
  };

  // A node body whose own path is `nodePath`: fields expand via {field}, children via {child}.
  const walkNode = (node: Rec, nodePath: RaleSeg[]): void => {
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (k === 'fieldlist' && isRec(v)) {
        for (const f of Object.keys(v)) walkEntry(v, f, v[f], [...nodePath, { field: f }], f);
      } else if (k === 'childlist' && Array.isArray(v)) {
        v.forEach((entry, i) => {
          if (!isRec(entry) || !isRec(entry.item)) {
            countOnly(entry);
            return;
          }
          for (const ek of Object.keys(entry)) {
            if (ek !== 'item') {
              countOnly(entry[ek]);
              continue;
            }
            const item = entry.item as Rec;
            const childPath: RaleSeg[] = [...nodePath, { child: i }];
            for (const ik of Object.keys(item)) {
              if (ik !== 'value') countOnly(item[ik]);
              else if (item.value === RALE_OBJECT_PLACEHOLDER) {
                out.push({ path: childPath, set: setter(item, 'value'), kind: 'child', label: String(i), subtype: String(item.subtype ?? '') });
              } else if (isRec(item.value) && nodeExpansions.has(item.value)) walkNode(item.value, childPath);
              else countOnly(item.value);
            }
          }
        });
      } else {
        countOnly(v);
      }
    }
  };

  return { countOnly, walkValue, walkNode };
}

/**
 * One entry per `"{object}"` string in `payload`, in `JSON.stringify` order. `payload` is the displayed
 * `{ command, response: { path, item, fieldlist, childlist, … } }`.
 */
export function collectObjectLeaves(payload: unknown): Array<ExpandableLeaf | null> {
  const out: Array<ExpandableLeaf | null> = [];
  const w = makeWalker(out);
  if (!isRec(payload)) return out;
  for (const k of Object.keys(payload)) {
    const v = payload[k];
    if (k === 'response' && isRec(v) && Array.isArray(v.path)) w.walkNode(v, v.path as RaleSeg[]);
    else w.countOnly(v);
  }
  return out;
}

/** Expandable leaves inside one fetched level (a value from {@link buildExpansionValue}) whose own path is `basePath`. */
export function collectValueLeaves(value: unknown, basePath: RaleSeg[]): ExpandableLeaf[] {
  const out: Array<ExpandableLeaf | null> = [];
  const w = makeWalker(out);
  if (isRec(value) && nodeExpansions.has(value)) w.walkNode(value, basePath);
  else w.walkValue(value, basePath, '');
  return out.filter((l): l is ExpandableLeaf => l != null);
}

/**
 * Field label → segments relative to the node: `availableAudioTracks`, `availableAudioTracks[0]`,
 * `streamInfo.cdn`, `a[0].Track` (the labels the Inspector tooltips show). `null` for anything else.
 */
export function parseExpandLabel(label: string): RaleSeg[] | null {
  const s = String(label ?? '').trim();
  if (!/^[^.[\]]+(?:\.[^.[\]]+|\[\d+\])*$/.test(s)) return null;
  const segs: RaleSeg[] = [];
  for (const m of s.matchAll(/([^.[\]]+)|\[(\d+)\]/g)) segs.push(m[1] !== undefined ? { field: m[1] } : { field: Number(m[2]) });
  return segs;
}

/** One `getNodeData` level as the device returns it. */
export type RaleLevel = { item?: unknown; fieldlist?: Record<string, unknown>; childlist?: unknown };
export type FetchRaleLevel = (path: RaleSeg[]) => Promise<{ level?: RaleLevel; error?: string }>;

export interface ExpandNodeResult {
  /** Fetched values keyed by the label that asked for them. */
  expanded: Record<string, unknown>;
  calls: number;
  truncated: boolean;
  errors: Record<string, string>;
}

/** Hard cap on device round trips for one expand request — a careless `depth` on a content tree stops here. */
export const EXPAND_MAX_CALLS = 24;

/**
 * Agent-side fan-out: fetch every `labels` entry of the node at `nodePath` (one device call each, any
 * depth), and with `depth > 0` also open the `{object}` entries nested inside each fetched value,
 * breadth-first, up to {@link EXPAND_MAX_CALLS} calls. Nested levels are inlined into their parent
 * value; the requested labels land in `expanded`.
 */
export async function expandRaleNode(
  fetchLevel: FetchRaleLevel,
  nodePath: RaleSeg[],
  labels: string[],
  opts: { depth?: number; maxCalls?: number } = {}
): Promise<ExpandNodeResult> {
  const depthMax = Math.max(0, Math.min(3, Math.floor(opts.depth ?? 0)));
  const maxCalls = opts.maxCalls ?? EXPAND_MAX_CALLS;
  const result: ExpandNodeResult = { expanded: {}, calls: 0, truncated: false, errors: {} };
  type Job = { path: RaleSeg[]; depth: number; place: (v: unknown) => void; label?: string };
  const queue: Job[] = [];
  for (const raw of labels) {
    const label = String(raw).trim();
    const segs = parseExpandLabel(label);
    if (!segs) {
      result.errors[label] = 'Not a field label (expected name, name[0] or name.key)';
      continue;
    }
    queue.push({ path: [...nodePath, ...segs], depth: depthMax, label, place: (v) => { result.expanded[label] = v; } });
  }
  while (queue.length) {
    const job = queue.shift() as Job;
    if (result.calls >= maxCalls) {
      result.truncated = true;
      break;
    }
    result.calls++;
    const r = await fetchLevel(job.path);
    if (!r.level) {
      if (job.label) result.errors[job.label] = r.error || 'No data';
      continue;
    }
    const value = buildExpansionValue(r.level.item, flattenRaleFieldList(r.level.fieldlist), r.level.childlist);
    job.place(value);
    if (job.depth > 0) {
      for (const leaf of collectValueLeaves(value, job.path)) queue.push({ path: leaf.path, depth: job.depth - 1, place: leaf.set });
    }
  }
  return result;
}

/**
 * Shape one fetched `getNodeData` level for display: an roArray as a real array, an AA as an object,
 * a node as `{ item, fieldlist, childlist? }` (tracked so a later walk treats it as a node). `flat` is
 * the level's `fieldlist` already run through `flattenRaleFieldList`.
 */
export function buildExpansionValue(item: unknown, flat: Rec | null | undefined, childlist: unknown): unknown {
  const fields: Rec = isRec(flat) ? flat : {};
  const type = isRec(item) ? String(item.type ?? '') : '';
  if (type === 'roSGNode') {
    const { value: _self, ...rest } = item as Rec;
    const node: Rec = { item: rest, fieldlist: fields };
    if (Array.isArray(childlist) && childlist.length) node.childlist = childlist;
    nodeExpansions.add(node);
    return node;
  }
  if (type === 'roArray') {
    const keys = Object.keys(fields);
    const arr: unknown[] = [];
    for (let i = 0; i < keys.length; i++) {
      if (!(String(i) in fields)) return fields; // not 0..n-1 — keep the object form
      arr.push(fields[String(i)]);
    }
    return arr;
  }
  return fields;
}

/**
 * Mark the rendered `"{object}"` string tokens that have an expandable leaf; `tipHtmlFor` supplies each
 * token's tooltip markup (trusted template with the leaf's label already escaped). Returns false (and
 * marks nothing) when the token count does not match the leaf count — the two come from the same JSON
 * text, so a mismatch means the renderer changed and the ordinal mapping cannot be trusted.
 */
export function decorateExpandables(
  body: HTMLElement,
  leaves: Array<ExpandableLeaf | null>,
  tipHtmlFor: (leaf: ExpandableLeaf) => string
): boolean {
  const tokens = Array.from(body.querySelectorAll<HTMLElement>('.telnet-hl-json-string')).filter(
    (el) => (el.textContent ?? '').replace(/^"|"$/g, '') === RALE_OBJECT_PLACEHOLDER
  );
  if (tokens.length !== leaves.length) return false;
  tokens.forEach((el, i) => {
    const leaf = leaves[i];
    if (!leaf) return;
    const html = tipHtmlFor(leaf);
    el.classList.add(EXPANDABLE_CLASS);
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.setAttribute('data-tip-html', html);
    el.setAttribute('aria-label', html.replace(/<[^>]+>/g, ''));
    el.dataset.tipPlacement = 'right'; // beside the token, not over the line above it
    el.dataset.expandIndex = String(i);
  });
  return true;
}
