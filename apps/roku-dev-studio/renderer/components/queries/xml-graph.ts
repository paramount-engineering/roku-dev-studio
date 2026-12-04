/**
 * Results → Tree modal → Graph: an XML document as a box-and-connector diagram whose layout follows the
 * document's SHAPE — one rule could not serve an 80-field device-info, a 29-node perf report and a 563-node
 * SceneGraph dump at once (the single top-down tree opened at 31% or 14,000px wide):
 *  - compact (≤ 40 boxes): top-down tree, leaves stacked in short columns; fits the pane whole.
 *  - grid (root + leaves only, e.g. device-info): root on top, leaves wrapped to the pane width on an
 *    orthogonal rail; opens at 100% and scrolls vertically only.
 *  - outline (anything deep or nested): left-to-right, parent top-aligned, children on one spine in document
 *    order, runs of leaves as pane-shaped grids. Subtrees open smallest-first until the tree would exceed one
 *    pane at the 75% fit floor; the rest stay closed showing their first text children and a node count, and
 *    open on click.
 * A "record" (≤ 6 attribute-less text children: item/key/value, object/type/count) folds into its parent's box
 * in every mode. Pure layout + DOM; the modal owns zoom/scroll and the open/expanded sets across re-layouts.
 * Colors come from the XML highlight palette (`telnet-hl-xml-*`) so tags, attributes and text match the source.
 */
import { S } from '@shared/strings/index.js';

export type XmlGraphMode = 'compact' | 'grid' | 'outline';

interface Line {
  cls?: string;
  text: string;
  /** Record field (`key: value`) — drawn as two colored spans. */
  k?: string;
  v?: string;
  /** Container tag line: ▾ open / ▸ closed, drawn as the subtree toggle button. */
  twisty?: '▾' | '▸';
  /** "+n more" / "Show Less" attribute toggle. */
  attrsToggle?: boolean;
  /** "+n" children past the draw cap. */
  capToggle?: boolean;
}

type Block = { kind: 'node'; node: GNode } | { kind: 'run'; cols: GNode[][] };

interface GNode {
  /** Stable id = path of child indices from the root ("0/3/1"); keys the open / expanded sets across re-layouts. */
  key: string;
  depth: number;
  tag: string;
  attrs: Attr[];
  text: string;
  children: GNode[];
  /** Record fields when this element folded its text-only children into its own box. */
  folded: Array<[string, string]> | null;
  /** Elements under this node (folded children included). */
  desc: number;
  title: string;
  // Per layout pass:
  state: 'leaf' | 'open' | 'closed';
  lines: Line[];
  /** Children laid out this pass (none while closed or past the draw cap). */
  kids: GNode[];
  w: number;
  h: number;
  x: number;
  y: number;
  subW: number;
  subH: number;
  /** Top-down: leaf columns and the children-row width. */
  cols: GNode[][];
  childW: number;
  /** Outline: child blocks in document order. */
  blocks: Block[];
}

export interface XmlGraphOptions {
  /** Pane size the layout wraps and opens against, in CSS px at 100%. */
  viewport: { width: number; height: number };
  maxNodes?: number;
  /** Boxes showing every attribute (unclipped) instead of the first few + "+n more". */
  expanded?: ReadonlySet<string>;
  /**
   * Open subtrees, keyed like `expanded`. Omit on the first render: the layout opens what fits the pane and
   * hands the set back in `XmlGraph.open` for the caller to keep and flip on clicks.
   */
  open?: Set<string>;
  /** A "+n more" / "show less" line was clicked; the caller flips the key in `expanded` and re-renders. */
  onToggle?: (key: string) => void;
  /** A container box was clicked; the caller flips the key in `open` and re-renders. */
  onToggleOpen?: (key: string) => void;
  /** A "+n" draw-cap line was clicked; the caller raises `maxNodes` and re-renders. */
  onMoreNodes?: () => void;
}

export interface XmlGraph {
  canvas: HTMLElement;
  width: number;
  height: number;
  mode: XmlGraphMode;
  /** Horizontal center of the root box — the modal scrolls it into view when a top-down fit clamps. */
  rootCx: number;
  /** The open set in effect (the one passed in, or the auto-opened one on first render). */
  open: Set<string>;
  /** Boxes drawn vs elements in the document (closed subtrees, folded records and the draw cap all reduce it). */
  nodes: number;
  total: number;
}

const CHAR_W = 7.2; // 12px mono
const LINE_H = 18;
const PAD_X = 12;
const PAD_Y = 8;
const MARGIN = 24;
const MAX_ATTRS = 3;
const STACK_GAP = 8;
const BUS_INSET = 12;
/** At or under this many boxes (after folding) the whole tree fits a pane top-down. */
const COMPACT_MAX_BOXES = 40;
/** An element with at most this many attribute-less text children folds them into its own box. */
const FOLD_MAX = 6;
/** Compact: leaf children stack in columns of this many boxes. */
const STACK_ROWS = 8;
const TD_H_GAP = 18;
const TD_V_GAP = 44;
const LR_H_GAP = BUS_INSET * 2;
const LR_V_GAP = 10;
const LR_RAIL = 12;
/** Outline opens subtrees while the tree stays within this many pane heights at 100% (= one pane at the 75% fit floor). */
const OPEN_HEIGHT_PANES = 1 / 0.75;

interface Ctx {
  mode: XmlGraphMode;
  vp: { width: number; height: number };
  open: Set<string>;
  expanded: ReadonlySet<string>;
  maxNodes: number;
}

const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const isTextLeaf = (el: Element): boolean => !el.children.length && !el.attributes.length;

export function renderXmlGraph(container: HTMLElement, xml: string, opts: XmlGraphOptions): XmlGraph | null {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const rootEl = doc.documentElement;
  if (!rootEl || doc.querySelector('parsererror')) return null;
  const total = doc.getElementsByTagName('*').length;
  const root = makeNode(rootEl, '0', 0);
  const ctx: Ctx = {
    mode: classify(root),
    vp: { width: opts.viewport.width > 0 ? opts.viewport.width : 1200, height: opts.viewport.height > 0 ? opts.viewport.height : 700 },
    open: opts.open ?? new Set<string>(),
    expanded: opts.expanded ?? new Set<string>(),
    maxNodes: opts.maxNodes ?? 1500
  };
  if (!opts.open) autoOpen(root, ctx);

  const drawn = build(root, ctx);
  const lr = ctx.mode === 'outline';
  if (lr) placeLR(root, MARGIN, MARGIN, ctx);
  else {
    layoutTD(root, ctx);
    placeTD(root, MARGIN, MARGIN);
  }
  const width = Math.ceil(root.subW + MARGIN * 2);
  const height = Math.ceil(root.subH + MARGIN * 2);

  const canvas = document.createElement('div');
  canvas.className = 'xg-canvas';
  canvas.dataset.mode = ctx.mode;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'xg-edges');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  canvas.appendChild(svg);
  const edge = (d: string): void => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  };
  walkKids(root, (n) => {
    (lr ? edgesLR : edgesTD)(n, edge);
    canvas.appendChild(boxFor(n, opts));
  });
  container.replaceChildren(canvas);
  return { canvas, width, height, mode: ctx.mode, rootCx: root.x + root.w / 2, open: ctx.open, nodes: drawn, total };
}

// ── Tree ──────────────────────────────────────────────────────────────────────────────────────────────

function makeNode(el: Element, key: string, depth: number): GNode {
  const kids = Array.from(el.children);
  const attrs = Array.from(el.attributes);
  const n: GNode = {
    key, depth, tag: el.tagName, attrs, text: '', children: [], folded: null, desc: 0,
    title: [el.tagName, ...attrs.map((a) => `${a.name}="${a.value}"`)].join(' '),
    state: 'leaf', lines: [], kids: [], w: 0, h: 0, x: 0, y: 0, subW: 0, subH: 0, cols: [], childW: 0, blocks: []
  };
  if (!kids.length) {
    n.text = (el.textContent ?? '').trim();
    return n;
  }
  if (kids.length <= FOLD_MAX && kids.every(isTextLeaf)) {
    n.folded = kids.map((k) => [k.tagName, (k.textContent ?? '').trim()]);
    n.desc = kids.length;
    n.title += ` ${n.folded.map(([k, v]) => `${k}=${v}`).join(' ')}`;
    return n;
  }
  kids.forEach((k, i) => {
    const c = makeNode(k, `${key}/${i}`, depth + 1);
    n.children.push(c);
    n.desc += 1 + c.desc;
  });
  return n;
}

function walkAll(n: GNode, fn: (n: GNode) => void): void {
  fn(n);
  for (const c of n.children) walkAll(c, fn);
}
function walkKids(n: GNode, fn: (n: GNode) => void): void {
  fn(n);
  for (const c of n.kids) walkKids(c, fn);
}

/** Shape → layout. Boxes are counted after record folding, depth is the deepest box. */
function classify(root: GNode): XmlGraphMode {
  let boxes = 0;
  let depth = 0;
  walkAll(root, (n) => {
    boxes++;
    depth = Math.max(depth, n.depth);
  });
  return boxes <= COMPACT_MAX_BOXES ? 'compact' : depth <= 1 ? 'grid' : 'outline';
}

/** Compact and grid open everything. Outline opens level by level, smallest subtree first, while the laid-out tree fits. */
function autoOpen(root: GNode, ctx: Ctx): void {
  if (ctx.mode !== 'outline') {
    walkAll(root, (n) => {
      if (n.children.length) ctx.open.add(n.key);
    });
    return;
  }
  const limitH = ctx.vp.height * OPEN_HEIGHT_PANES - MARGIN * 2;
  const fits = (): boolean => {
    build(root, ctx);
    placeLR(root, MARGIN, MARGIN, ctx);
    return root.subH <= limitH;
  };
  ctx.open.add(root.key); // the root's children always show, whatever the pane
  fits();
  let level = root.children;
  while (level.length) {
    const cands = level.filter((n) => n.children.length).sort((a, b) => a.desc - b.desc);
    for (const n of cands) {
      ctx.open.add(n.key);
      if (!fits()) {
        ctx.open.delete(n.key);
        break;
      }
    }
    level = level.flatMap((n) => (ctx.open.has(n.key) ? n.children : []));
  }
}

/** Lines, box sizes and the children to lay out, breadth-first so the top of the tree is complete when the cap cuts. */
function build(root: GNode, ctx: Ctx): number {
  let count = 0;
  const queue: GNode[] = [root];
  while (queue.length) {
    const n = queue.shift()!;
    count++;
    const isCont = n.children.length > 0;
    const isOpen = isCont && ctx.open.has(n.key);
    const room = Math.max(0, ctx.maxNodes - count - queue.length);
    n.kids = isOpen ? n.children.slice(0, room) : [];
    const cut = isOpen ? n.children.length - n.kids.length : 0;
    n.state = isCont ? (isOpen ? 'open' : 'closed') : 'leaf';
    n.lines = linesFor(n, ctx, cut);
    const chars = Math.max(4, ...n.lines.map((l) => l.text.length + (l.twisty ? 2 : 0)));
    n.w = Math.ceil(chars * CHAR_W + PAD_X * 2);
    n.h = n.lines.length * LINE_H + PAD_Y * 2;
    queue.push(...n.kids);
  }
  return count;
}

function linesFor(n: GNode, ctx: Ctx, cut: number): Line[] {
  const expanded = ctx.expanded.has(n.key);
  const L: Line[] = [{ cls: 'telnet-hl-xml-tagname', text: n.tag, twisty: n.state === 'leaf' ? undefined : n.state === 'open' ? '▾' : '▸' }];
  const shown = expanded ? n.attrs : n.attrs.slice(0, MAX_ATTRS);
  for (const a of shown) L.push({ cls: 'telnet-hl-xml-attr-name', text: `${a.name}=${expanded ? a.value : clip(a.value, 24)}` });
  if (n.attrs.length > MAX_ATTRS) {
    L.push({ cls: 'xg-more', text: expanded ? S.queries.graphShowLess : S.queries.graphMoreAttrs(n.attrs.length - MAX_ATTRS), attrsToggle: true });
  }
  if (n.folded) for (const [k, v] of n.folded) L.push(field(k, expanded ? v : clip(v, 28)));
  else if (n.state === 'leaf' && n.text) L.push({ cls: 'telnet-hl-xml-text', text: expanded ? n.text : clip(n.text, 32) });
  if (n.state === 'closed') {
    // A closed box previews its first text children (name, id, …) so a column of identical tags stays tellable apart.
    n.children.filter((c) => !c.children.length && !c.attrs.length && c.text).slice(0, 2).forEach((c) => L.push(field(c.tag, clip(c.text, 24))));
    L.push({ cls: 'xg-count', text: S.queries.graphNodeCount(n.desc) });
  }
  if (cut) L.push({ cls: 'xg-more', text: `+${cut}`, capToggle: true });
  return L;
}
const field = (k: string, v: string): Line => ({ k, v, text: `${k}: ${v}` });

// ── Leaf grids (shared) ───────────────────────────────────────────────────────────────────────────────

const chunk = (a: GNode[], rows: number): GNode[][] => {
  const out: GNode[][] = [];
  for (let i = 0; i < a.length; i += rows) out.push(a.slice(i, i + rows));
  return out;
};
const colW = (col: GNode[]): number => Math.max(...col.map((l) => l.w)) + BUS_INSET;
const colH = (col: GNode[]): number => col.reduce((a, l) => a + l.h, 0) + STACK_GAP * (col.length - 1);
const gridW = (cols: GNode[][], gap: number): number => cols.reduce((a, c) => a + colW(c), 0) + gap * (cols.length - 1);

/**
 * Leaves chunked into columns (document order, top to bottom then left to right). Compact keeps short stacks;
 * grid wraps to the pane width; outline picks the row count whose block fits the pane at the largest zoom,
 * preferring fewer columns on a near-tie. No mode lets a block run wider than the pane at 100%.
 */
function columns(leaves: GNode[], xStart: number, gap: number, ctx: Ctx): GNode[][] {
  const n = leaves.length;
  if (!n) return [];
  const limit = Math.max(1, ctx.vp.width - xStart - MARGIN);
  let rows: number;
  if (ctx.mode === 'compact') rows = Math.min(STACK_ROWS, n);
  else if (n <= 2) rows = n;
  else {
    const avgW = leaves.reduce((a, l) => a + l.w, 0) / n + BUS_INSET + gap;
    const rowH = leaves.reduce((a, l) => a + l.h, 0) / n + STACK_GAP;
    if (ctx.mode === 'grid') rows = Math.ceil(n / Math.max(1, Math.min(n, Math.floor(limit / avgW))));
    else {
      const fits: Array<{ r: number; c: number; z: number }> = [];
      for (let r = 1; r <= n; r++) {
        const c = Math.ceil(n / r);
        fits.push({ r, c, z: Math.min(limit / (c * avgW), ctx.vp.height / (r * rowH)) });
      }
      const best = Math.max(...fits.map((f) => f.z));
      rows = fits.filter((f) => f.z >= best * 0.9).reduce((a, b) => (b.c < a.c ? b : a)).r;
    }
  }
  let cols = chunk(leaves, rows);
  while (cols.length > 1 && gridW(cols, gap) > limit) cols = chunk(leaves, ++rows);
  return cols;
}

// ── Top-down (compact + grid) ─────────────────────────────────────────────────────────────────────────

/** Container children each get a column; leaf children share the stacked columns (placed last). */
function split(n: GNode): { containers: GNode[]; leaves: GNode[] } {
  const containers: GNode[] = [];
  const leaves: GNode[] = [];
  for (const c of n.kids) (c.kids.length ? containers : leaves).push(c);
  return { containers, leaves };
}

/** Bottom-up: every node's bounding box (own box + children row below it). */
function layoutTD(n: GNode, ctx: Ctx): void {
  for (const c of n.kids) layoutTD(c, ctx);
  if (!n.kids.length) {
    n.subW = n.w;
    n.subH = n.h;
    return;
  }
  const { containers, leaves } = split(n);
  n.cols = columns(leaves, MARGIN, TD_H_GAP, ctx);
  const slots = [...containers.map((c) => c.subW), ...n.cols.map(colW)];
  n.childW = slots.reduce((a, b) => a + b, 0) + TD_H_GAP * Math.max(0, slots.length - 1);
  n.subW = Math.max(n.w, n.childW);
  n.subH = n.h + TD_V_GAP + Math.max(0, ...n.cols.map(colH), ...containers.map((c) => c.subH));
}

/** Top-down: absolute positions inside the canvas. */
function placeTD(n: GNode, x0: number, y0: number): void {
  n.x = x0 + (n.subW - n.w) / 2;
  n.y = y0;
  if (!n.kids.length) return;
  const { containers } = split(n);
  const rowY = y0 + n.h + TD_V_GAP;
  let cx = x0 + (n.subW - n.childW) / 2;
  for (const c of containers) {
    placeTD(c, cx, rowY);
    cx += c.subW + TD_H_GAP;
  }
  for (const col of n.cols) {
    let ly = rowY;
    for (const l of col) {
      l.x = cx + BUS_INSET;
      l.y = ly;
      ly += l.h + STACK_GAP;
    }
    cx += colW(col) + TD_H_GAP;
  }
}

function edgesTD(n: GNode, edge: (d: string) => void): void {
  if (!n.kids.length) return;
  const px = n.x + n.w / 2;
  const py = n.y + n.h;
  for (const c of split(n).containers) {
    const cx = c.x + c.w / 2;
    const my = (c.y - py) / 2;
    edge(`M${px} ${py} C${px} ${py + my} ${cx} ${c.y - my} ${cx} ${c.y}`);
  }
  const cols = n.cols;
  if (cols.length === 1) {
    // One stack: a curve down to the left of it, then a tick into each leaf.
    const col = cols[0]!;
    const first = col[0]!;
    const last = col[col.length - 1]!;
    const bx = first.x - BUS_INSET;
    const top = first.y - TD_V_GAP / 2;
    edge(`M${px} ${py} C${px} ${top} ${bx} ${top} ${bx} ${first.y + first.h / 2}`);
    edge(`M${bx} ${first.y + first.h / 2} V${last.y + last.h / 2}`);
    for (const l of col) edge(`M${bx} ${l.y + l.h / 2} H${l.x}`);
  } else if (cols.length > 1) {
    // Several: parent ↓ rail ─ one bus per column ↓ ticks → (a fan of curves to ten columns was a wedge).
    const railY = cols[0]![0]!.y - TD_V_GAP / 2;
    const bxs = cols.map((col) => col[0]!.x - BUS_INSET);
    edge(`M${px} ${py} V${railY}`);
    edge(`M${Math.min(px, bxs[0]!)} ${railY} H${Math.max(px, bxs[bxs.length - 1]!)}`);
    cols.forEach((col, i) => {
      const last = col[col.length - 1]!;
      edge(`M${bxs[i]} ${railY} V${last.y + last.h / 2}`);
      for (const l of col) edge(`M${bxs[i]} ${l.y + l.h / 2} H${l.x}`);
    });
  }
}

// ── Outline (left-to-right) ───────────────────────────────────────────────────────────────────────────

/**
 * Places n at (x, y) and everything under it to the right, in document order: open containers as blocks,
 * runs of consecutive leaves as one grid. Top alignment needs no centering, so one top-down pass suffices.
 */
function placeLR(n: GNode, x: number, y: number, ctx: Ctx): void {
  n.x = x;
  n.y = y;
  n.blocks = [];
  if (!n.kids.length) {
    n.subW = n.w;
    n.subH = n.h;
    return;
  }
  const cx = x + n.w + LR_H_GAP;
  let cy = y;
  let right = x + n.w;
  let i = 0;
  while (i < n.kids.length) {
    const k = n.kids[i]!;
    if (k.kids.length) {
      placeLR(k, cx, cy, ctx);
      cy += k.subH + LR_V_GAP;
      right = Math.max(right, cx + k.subW);
      n.blocks.push({ kind: 'node', node: k });
      i++;
      continue;
    }
    let j = i;
    while (j < n.kids.length && !n.kids[j]!.kids.length) j++;
    const cols = columns(n.kids.slice(i, j), cx + BUS_INSET, STACK_GAP, ctx);
    if (cols.length > 1) cy += LR_RAIL;
    let gx = cx;
    for (const col of cols) {
      let ly = cy;
      for (const l of col) {
        l.x = gx + BUS_INSET;
        l.y = ly;
        ly += l.h + STACK_GAP;
      }
      gx += colW(col) + STACK_GAP;
    }
    right = Math.max(right, gx - STACK_GAP);
    cy += Math.max(...cols.map(colH)) + LR_V_GAP;
    n.blocks.push({ kind: 'run', cols });
    i = j;
  }
  n.subH = Math.max(n.h, cy - LR_V_GAP - y);
  n.subW = right - x;
}

/** Parent → spine (vertical, just right of it) → a tick into every block; a multi-column run adds a rail along its top. */
function edgesLR(n: GNode, edge: (d: string) => void): void {
  if (!n.kids.length) return;
  const px = n.x + n.w;
  const py = n.y + n.h / 2;
  const sx = px + BUS_INSET;
  const mid = (b: GNode): number => b.y + b.h / 2;
  let top = py;
  let bottom = py;
  for (const b of n.blocks) {
    if (b.kind === 'node') {
      const m = mid(b.node);
      top = Math.min(top, m);
      bottom = Math.max(bottom, m);
      edge(`M${sx} ${m} H${b.node.x}`);
      continue;
    }
    const cols = b.cols;
    const railY = cols[0]![0]!.y - LR_RAIL / 2;
    if (cols.length > 1) {
      top = Math.min(top, railY);
      bottom = Math.max(bottom, railY);
      edge(`M${sx} ${railY} H${cols[cols.length - 1]![0]!.x - BUS_INSET}`);
    }
    cols.forEach((col, ci) => {
      // The first column hangs off the spine itself; later columns get their own bus down from the rail.
      const bx = ci === 0 ? sx : col[0]!.x - BUS_INSET;
      const last = mid(col[col.length - 1]!);
      if (ci === 0) {
        top = Math.min(top, mid(col[0]!));
        bottom = Math.max(bottom, last);
      } else edge(`M${bx} ${railY} V${last}`);
      for (const l of col) edge(`M${bx} ${mid(l)} H${l.x}`);
    });
  }
  edge(`M${px} ${py} H${sx}`);
  edge(`M${sx} ${top} V${bottom}`);
}

// ── Boxes ─────────────────────────────────────────────────────────────────────────────────────────────

function boxFor(n: GNode, opts: XmlGraphOptions): HTMLElement {
  const box = document.createElement('div');
  box.className =
    'xg-node' + (n.state === 'leaf' ? ' xg-node--leaf' : ' xg-node--container') + (n.state === 'closed' ? ' xg-node--closed' : '');
  box.style.left = `${n.x}px`;
  box.style.top = `${n.y}px`;
  box.style.width = `${n.w}px`;
  box.style.height = `${n.h}px`;
  box.title = n.title;
  box.dataset.tipPlacement = 'side'; // the full tag line beside the box, never over the lines being read
  const span = (cls: string, text: string): HTMLSpanElement => {
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    return s;
  };
  for (const line of n.lines) {
    if (line.twisty) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'xg-line xg-subtree';
      b.title = line.twisty === '▾' ? S.common.collapse : S.common.expand;
      b.append(span('xg-twisty', line.twisty), span(line.cls ?? '', line.text));
      box.appendChild(b);
    } else if (line.k !== undefined) {
      const s = span('xg-line xg-field', '');
      s.append(span('telnet-hl-xml-attr-name', line.k), span('telnet-hl-xml-text', `: ${line.v ?? ''}`));
      box.appendChild(s);
    } else if (line.attrsToggle || line.capToggle) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `xg-line ${line.cls ?? ''} xg-toggle`;
      b.textContent = line.text;
      if (line.capToggle) b.title = S.queries.graphShowMoreNodes;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (line.capToggle) opts.onMoreNodes?.();
        else opts.onToggle?.(n.key);
      });
      b.addEventListener('dblclick', (e) => e.stopPropagation());
      box.appendChild(b);
    } else box.appendChild(span(`xg-line ${line.cls ?? ''}`, line.text));
  }
  if (n.state !== 'leaf') {
    // The whole box toggles the subtree (the tag line is a real button for the keyboard). The second click of a
    // double-click is ignored so a dblclick does not open-then-close; the modal keeps dblclick-zoom off boxes.
    box.addEventListener('click', (e) => {
      if (e.detail > 1) return;
      opts.onToggleOpen?.(n.key);
    });
  }
  return box;
}
