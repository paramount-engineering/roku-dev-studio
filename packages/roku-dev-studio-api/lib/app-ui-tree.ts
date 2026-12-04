/**
 * ECP `/query/app-ui` — the rendered SceneGraph tree as XML — parsed without a DOM. Shared by the
 * Action Script `app-ui-node` wait / if source (renderer Executor via preload, headless `rds` runner),
 * the MCP `query_app_ui` tool, and anything else that needs "is node X visible / focused / showing
 * text Y" without an App Connector. Works for BrightScript and TypeScript (RSG 2.0) apps alike.
 *
 * Observed shape (OS 16):
 *   <app-ui><status>OK</status><topscreen>
 *     <plugin id="dev" name="Two Cowboys Demo (development)" />
 *     <screen type="SGScreen" focused="true">
 *       <TwoCowboysScene extends="Scene" focused="true" bounds="{0, 0, 1920, 1080}">
 *         <Label name="titleLabel" text="Howdy!" translation="{560, 100}" color="#654321ff" />
 * A node's SceneGraph `id` is printed as `name`; `visible="false"` / `focused="true"` appear only when set.
 *
 * The renderer's Queries tab Tree view parses the same XML with DOMParser (components/queries/app-ui-tree.ts).
 */

'use strict';

const { APP_UI_NODE_ATTRIBUTES } = require('./catalogs');
const { RALE_NODE_FIELD_OPERATORS, OPS_NEED_VALUE } = require('./action-script-node-field-constants');
const { evaluateNodeFieldWaitPredicate, valueToWaitString } = require('./rale-node-field-compare');

export interface AppUiNode {
  /** Element name — the SceneGraph node type (`Label`, `Poster`, a custom component name, or `screen`/`plugin`). */
  type: string;
  attrs: Record<string, string>;
  children: AppUiNode[];
  /** Depth below `<app-ui>` (root 0, `<topscreen>` 1, `<screen>` 2, the scene 3, …). */
  depth: number;
}

export interface AppUiNodeFilter {
  /** Exact `name` attribute (the node's SceneGraph id). */
  name?: string;
  /** Node type, case-insensitive (`Label`, `Poster`, `RowList`, a custom component). */
  type?: string;
  /** Case-insensitive substring of the `text` attribute. */
  text?: string;
  focusedOnly?: boolean;
  /** Only nodes at this depth or shallower (root `<app-ui>` is 0, `<topscreen>` is 1). */
  maxDepth?: number;
}

const APP_UI_ATTRIBUTE_VALUES: ReadonlySet<string> = new Set(
  (APP_UI_NODE_ATTRIBUTES as ReadonlyArray<{ value: string }>).map((a) => a.value)
);

// Tag with attribute values allowed to contain `>`; comments / declarations never appear in app-ui output.
const TAG_RE = /<(\/)?([A-Za-z_][\w.:-]*)((?:"[^"]*"|[^<>"])*?)(\/)?>/g;
const ATTR_RE = /([\w.:-]+)\s*=\s*"([^"]*)"/g;

function decodeXml(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseAttrs(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  ATTR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR_RE.exec(raw))) out[m[1]!] = decodeXml(m[2]!);
  return out;
}

/** Parse an `/query/app-ui` response. Returns the `<app-ui>` root, or null when there is none. */
function parseAppUiXml(xmlText: unknown): AppUiNode | null {
  const str = xmlText == null ? '' : typeof xmlText === 'string' ? xmlText : String(xmlText);
  const start = str.search(/<app-ui\b/i);
  if (start < 0) return null;
  const root: AppUiNode = { type: 'app-ui', attrs: {}, children: [], depth: 0 };
  const stack: AppUiNode[] = [root];
  const re = new RegExp(TAG_RE.source, 'g');
  re.lastIndex = start;
  let first = true;
  let m: RegExpExecArray | null;
  while ((m = re.exec(str))) {
    const close = m[1];
    const name = m[2]!;
    const selfClose = m[4];
    if (first) {
      first = false;
      root.attrs = parseAttrs(m[3] ?? '');
      if (selfClose) break;
      continue;
    }
    if (close) {
      if (stack.length > 1) stack.pop();
      else break; // </app-ui>
      continue;
    }
    const parent = stack[stack.length - 1]!;
    const node: AppUiNode = { type: name, attrs: parseAttrs(m[3] ?? ''), children: [], depth: stack.length };
    // `<status>OK</status>` is the response envelope, not part of the rendered tree.
    if (!(parent === root && name.toLowerCase() === 'status')) parent.children.push(node);
    if (!selfClose) stack.push(node);
  }
  return root;
}

/** Pre-order list of every node below the root (the root itself is excluded). */
function flattenAppUiNodes(root: AppUiNode): AppUiNode[] {
  const out: AppUiNode[] = [];
  const walk = (n: AppUiNode): void => {
    for (const c of n.children) {
      out.push(c);
      walk(c);
    }
  };
  walk(root);
  return out;
}

function nodeMatches(n: AppUiNode, f: AppUiNodeFilter): boolean {
  if (f.name && n.attrs.name !== f.name) return false;
  if (f.type && n.type.toLowerCase() !== f.type.toLowerCase()) return false;
  if (f.text && !(n.attrs.text ?? '').toLowerCase().includes(f.text.toLowerCase())) return false;
  if (f.focusedOnly && n.attrs.focused !== 'true') return false;
  if (f.maxDepth != null && n.depth > f.maxDepth) return false;
  return true;
}

function findAppUiNodes(root: AppUiNode, filter: AppUiNodeFilter): AppUiNode[] {
  return flattenAppUiNodes(root).filter((n) => nodeMatches(n, filter));
}

function findAppUiNode(root: AppUiNode, filter: AppUiNodeFilter): AppUiNode | null {
  return findAppUiNodes(root, filter)[0] ?? null;
}

export interface AppUiReadiness {
  /** The foreground app's id from `<plugin id>`; absent when the device printed none. */
  appId?: string;
  /** Nodes below `<app-ui>`. */
  nodeCount: number;
  /** Nodes matching `filter`, when one was given. */
  matched?: number;
  /** The scene has children (a node deeper than the scene) — or, with a filter, a node matches. */
  rendered: boolean;
  /** `rendered`, and the foreground app is `expectAppId` when one was given. */
  ready: boolean;
}

/**
 * "Has the launched app drawn its first scene?" — the readiness signal behind the MCP `wait_for_app_ui` tool.
 * Depths: `<topscreen>` 1, `<plugin>` / `<screen>` 2, the scene 3, so anything at depth 4+ means the scene has
 * children. `expectAppId` keeps the previous app's tree (or the home screen's) from counting while a launch is
 * still in flight.
 */
function appUiReadiness(root: AppUiNode, expectAppId?: string, filter?: AppUiNodeFilter): AppUiReadiness {
  const nodes = flattenAppUiNodes(root);
  const appId = nodes.find((n) => n.type.toLowerCase() === 'plugin')?.attrs.id;
  const hasFilter = !!filter && Object.keys(filter).length > 0;
  const matched = hasFilter ? nodes.filter((n) => nodeMatches(n, filter)).length : undefined;
  const rendered = matched !== undefined ? matched > 0 : nodes.some((n) => n.depth >= 4);
  const ready = rendered && (!expectAppId || appId === expectAppId);
  return { ...(appId ? { appId } : {}), nodeCount: nodes.length, ...(matched !== undefined ? { matched } : {}), rendered, ready };
}

/** The comparable string for one of {@link APP_UI_NODE_ATTRIBUTES} on a node that exists. */
function appUiNodeAttributeValue(node: AppUiNode, attribute: string): string {
  switch (attribute) {
    case 'exists':
      return 'true';
    case 'visible':
      return node.attrs.visible ?? 'true';
    case 'focused':
      return node.attrs.focused ?? 'false';
    case 'type':
      return node.type;
    default:
      return node.attrs[attribute] ?? '';
  }
}

/**
 * Shape check for an `app-ui-node` condition — the single rule set the validator, the Builder and the
 * runtimes share: `node` (name) and/or `type`, a known `attribute`, a RALE-style `operator`, and a
 * `value` when the operator takes one.
 */
function checkAppUiNodeCondition(cond: Record<string, unknown>): string | null {
  const name = cond.node != null ? String(cond.node).trim() : '';
  const type = cond.type != null ? String(cond.type).trim() : '';
  if (!name && !type) return 'app-ui-node condition needs `node` (the name attribute) and/or `type`';
  const attribute = cond.attribute != null ? String(cond.attribute).trim() : '';
  if (!APP_UI_ATTRIBUTE_VALUES.has(attribute)) {
    return `condition.attribute must be one of: ${[...APP_UI_ATTRIBUTE_VALUES].join(', ')}`;
  }
  const operator = String(cond.operator || '');
  if (!RALE_NODE_FIELD_OPERATORS.includes(operator)) {
    return `condition.operator must be one of: ${RALE_NODE_FIELD_OPERATORS.join(', ')}`;
  }
  if (OPS_NEED_VALUE.has(operator) && (cond.value === undefined || cond.value === null)) {
    return `condition.value is required for operator "${operator}"`;
  }
  return null;
}

/**
 * Evaluate an `app-ui-node` condition against one `/query/app-ui` response. Pure and synchronous so
 * every poll loop (renderer Executor, `rds` runner, `if` evaluator) shares it. A missing node only
 * satisfies `exists` comparisons — every other attribute keeps the wait polling until the node appears.
 */
function evaluateAppUiNodeCondition(
  cond: Record<string, unknown>,
  xmlText: unknown
): { ok: false; error: string } | { ok: true; found: boolean; actual: string; pass: boolean } {
  const shapeError = checkAppUiNodeCondition(cond);
  if (shapeError) return { ok: false, error: shapeError };
  const root = parseAppUiXml(xmlText);
  if (!root) return { ok: false, error: 'No <app-ui> tree in the response (is an app in the foreground?)' };
  const name = cond.node != null ? String(cond.node).trim() : '';
  const type = cond.type != null ? String(cond.type).trim() : '';
  const attribute = String(cond.attribute).trim();
  const operator = String(cond.operator);
  const expected = cond.value != null ? valueToWaitString(cond.value) : '';
  const node = findAppUiNode(root, { ...(name ? { name } : {}), ...(type ? { type } : {}) });
  if (!node) {
    const actual = attribute === 'exists' ? 'false' : '';
    const pass = attribute === 'exists' && evaluateNodeFieldWaitPredicate(actual, expected, operator, !!cond.caseInsensitive);
    return { ok: true, found: false, actual, pass };
  }
  const actual = appUiNodeAttributeValue(node, attribute);
  return {
    ok: true,
    found: true,
    actual,
    pass: evaluateNodeFieldWaitPredicate(actual, expected, operator, !!cond.caseInsensitive)
  };
}

/** `titleLabel · text is "Howdy!"` — one-line summary for logs and step lists. */
function describeAppUiNodeCondition(cond: Record<string, unknown>): string {
  const name = cond.node != null ? String(cond.node).trim() : '';
  const type = cond.type != null ? String(cond.type).trim() : '';
  const target = name && type ? `${type} ${name}` : name || type || '?';
  const attribute = cond.attribute != null ? String(cond.attribute).trim() : '?';
  const operator = typeof cond.operator === 'string' && cond.operator ? cond.operator : '?';
  if (!OPS_NEED_VALUE.has(operator) || cond.value == null) return `${target} · ${attribute} ${operator}`;
  const v = valueToWaitString(cond.value);
  return `${target} · ${attribute} ${operator} "${v.length > 48 ? `${v.slice(0, 47)}…` : v}"`;
}

/** Flat, filtered, attribute-picked view for agents (MCP `query_app_ui`). */
function condenseAppUiNodes(
  root: AppUiNode,
  filter: AppUiNodeFilter,
  attributes?: readonly string[]
): Array<{ type: string; depth: number } & Record<string, string | number>> {
  return findAppUiNodes(root, filter).map((n) => {
    const out: { type: string; depth: number } & Record<string, string | number> = { type: n.type, depth: n.depth };
    const keys = attributes && attributes.length ? attributes : Object.keys(n.attrs);
    for (const k of keys) {
      if (k === 'type' || k === 'depth') continue;
      const v = k in n.attrs ? n.attrs[k] : undefined;
      if (v !== undefined) out[k] = v;
    }
    return out;
  });
}

/** Indented one-line-per-node text tree — what a human (or an agent) skims. */
function formatAppUiTreeText(root: AppUiNode, maxDepth?: number): string {
  const lines: string[] = [];
  const walk = (n: AppUiNode): void => {
    for (const c of n.children) {
      if (maxDepth != null && c.depth > maxDepth) continue;
      const attrs = Object.entries(c.attrs)
        .filter(([k]) => k !== 'children')
        .map(([k, v]) => `${k}=${/[\s"]/.test(v) ? JSON.stringify(v) : v}`)
        .join(' ');
      lines.push(`${'  '.repeat(c.depth - 1)}${c.type}${attrs ? ' ' + attrs : ''}`);
      walk(c);
    }
  };
  walk(root);
  return lines.join('\n');
}

module.exports = {
  parseAppUiXml,
  flattenAppUiNodes,
  findAppUiNodes,
  findAppUiNode,
  appUiReadiness,
  appUiNodeAttributeValue,
  checkAppUiNodeCondition,
  evaluateAppUiNodeCondition,
  describeAppUiNodeCondition,
  condenseAppUiNodes,
  formatAppUiTreeText
};
