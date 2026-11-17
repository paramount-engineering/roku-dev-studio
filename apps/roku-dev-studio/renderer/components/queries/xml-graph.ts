/**
 * Results → Tree modal → Graph: an XML document as a top-down box-and-connector diagram. One box per
 * element (tag · up to four attributes · inline text). Children that are themselves containers get a
 * column each, centered under the parent with cubic connectors; leaf children are STACKED in one column
 * on a bus connector (a SceneGraph dump has dozens of leaves per node — side by side they ran to
 * 25,000px). Pure layout + DOM; the modal owns zoom/scroll. Colors come from the XML highlight palette
 * (`telnet-hl-xml-*`) so tags, attribute names, values and text match the source view.
 */
import { S } from '@shared/strings/index.js';

interface GNode {
  /** Stable id = path of child indices from the root ("0/3/1"); keys the expanded set across re-layouts. */
  key: string;
  lines: Array<{ cls: string; text: string; toggle?: boolean }>;
  title: string;
  children: GNode[];
  w: number;
  h: number;
  x: number;
  y: number;
  /** Bounding box of this node plus everything under it (set by `layout`). */
  subW: number;
  subH: number;
}

export interface XmlGraphOptions {
  maxNodes?: number;
  /** Boxes showing every attribute (unclipped) instead of the first few + "+n more". */
  expanded?: ReadonlySet<string>;
  /** A "+n more" / "show less" line was clicked; the caller flips the key and re-renders. */
  onToggle?: (key: string) => void;
}

export interface XmlGraph {
  canvas: HTMLElement;
  width: number;
  height: number;
  /** Horizontal center of the root box — the modal scrolls it into view when the fit zoom clamps. */
  rootCx: number;
  /** Boxes drawn vs elements in the document (the draw is capped for very large trees). */
  nodes: number;
  total: number;
}

const CHAR_W = 7.2; // 12px mono
const LINE_H = 18;
const PAD_X = 12;
const PAD_Y = 8;
const H_GAP = 18;
const V_GAP = 44;
const MARGIN = 24;
const MAX_ATTRS = 3;
const STACK_GAP = 8;
const BUS_INSET = 12;
/** Leaf children stack in columns of this many boxes, so a node with 30 leaves is ~4 columns, not 30 wide or 30 tall. */
const STACK_ROWS = 8;

const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function renderXmlGraph(container: HTMLElement, xml: string, opts: XmlGraphOptions = {}): XmlGraph | null {
  const maxNodes = opts.maxNodes ?? 1500;
  const expanded = opts.expanded ?? new Set<string>();
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const rootEl = doc.documentElement;
  if (!rootEl || doc.querySelector('parsererror')) return null;

  // Breadth-first so the top of the tree is always complete when the cap cuts deep levels.
  const total = doc.getElementsByTagName('*').length;
  const root = makeNode(rootEl, '0', expanded.has('0'));
  const queue: Array<{ el: Element; node: GNode }> = [{ el: rootEl, node: root }];
  let count = 1;
  while (queue.length) {
    const { el, node } = queue.shift()!;
    const kids = Array.from(el.children);
    let cut = 0;
    kids.forEach((k, i) => {
      if (count >= maxNodes) {
        cut++;
        return;
      }
      const key = `${node.key}/${i}`;
      const child = makeNode(k, key, expanded.has(key));
      node.children.push(child);
      queue.push({ el: k, node: child });
      count++;
    });
    if (cut) node.lines.push({ cls: 'xg-more', text: `+${cut}` });
    measure(node);
  }

  layout(root);
  const width = root.subW + MARGIN * 2;
  const height = root.subH + MARGIN * 2;
  place(root, MARGIN, MARGIN);

  const canvas = document.createElement('div');
  canvas.className = 'xg-canvas';
  canvas.style.width = `${Math.ceil(width)}px`;
  canvas.style.height = `${Math.ceil(height)}px`;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'xg-edges');
  svg.setAttribute('width', String(Math.ceil(width)));
  svg.setAttribute('height', String(Math.ceil(height)));
  canvas.appendChild(svg);
  const edge = (d: string): void => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  };
  walk(root, (n) => {
    const px = n.x + n.w / 2;
    const py = n.y + n.h;
    const { containers, leaves } = split(n);
    for (const c of containers) {
      const cx = c.x + c.w / 2;
      const my = (c.y - py) / 2;
      edge(`M${px} ${py} C${px} ${py + my} ${cx} ${c.y - my} ${cx} ${c.y}`);
    }
    for (const col of leafColumns(leaves)) {
      // Bus per column: down from the parent to the left of the stack, then a tick into each leaf.
      const first = col[0]!;
      const last = col[col.length - 1]!;
      const bx = first.x - BUS_INSET;
      const top = first.y - V_GAP / 2;
      edge(`M${px} ${py} C${px} ${top} ${bx} ${top} ${bx} ${first.y + first.h / 2}`);
      edge(`M${bx} ${first.y + first.h / 2} V${last.y + last.h / 2}`);
      for (const l of col) edge(`M${bx} ${l.y + l.h / 2} H${l.x}`);
    }
    const box = document.createElement('div');
    box.className = 'xg-node' + (n.children.length ? '' : ' xg-node--leaf');
    box.style.left = `${n.x}px`;
    box.style.top = `${n.y}px`;
    box.style.width = `${n.w}px`;
    box.style.height = `${n.h}px`;
    box.title = n.title;
    for (const line of n.lines) {
      const sp = document.createElement(line.toggle ? 'button' : 'span');
      sp.className = `xg-line ${line.cls}${line.toggle ? ' xg-toggle' : ''}`;
      sp.textContent = line.text;
      if (sp instanceof HTMLButtonElement) {
        sp.type = 'button';
        sp.addEventListener('click', (e) => {
          e.stopPropagation();
          opts.onToggle?.(n.key);
        });
        sp.addEventListener('dblclick', (e) => e.stopPropagation());
      }
      box.appendChild(sp);
    }
    canvas.appendChild(box);
  });
  container.replaceChildren(canvas);
  return { canvas, width: Math.ceil(width), height: Math.ceil(height), rootCx: root.x + root.w / 2, nodes: count, total };
}

/** Container children each get a column; leaf children share one stacked column (placed last). */
function split(n: GNode): { containers: GNode[]; leaves: GNode[] } {
  const containers: GNode[] = [];
  const leaves: GNode[] = [];
  for (const c of n.children) (c.children.length ? containers : leaves).push(c);
  return { containers, leaves };
}

/** Leaves chunked into columns of STACK_ROWS (document order, top to bottom then left to right). */
function leafColumns(leaves: GNode[]): GNode[][] {
  const cols: GNode[][] = [];
  for (let i = 0; i < leaves.length; i += STACK_ROWS) cols.push(leaves.slice(i, i + STACK_ROWS));
  return cols;
}
const colWidth = (col: GNode[]): number => Math.max(...col.map((l) => l.w)) + BUS_INSET;
const colHeight = (col: GNode[]): number => col.reduce((a, l) => a + l.h, 0) + STACK_GAP * (col.length - 1);

function childrenWidth(n: GNode): number {
  const { containers, leaves } = split(n);
  const slots = [...containers.map((c) => c.subW), ...leafColumns(leaves).map(colWidth)];
  return slots.reduce((a, b) => a + b, 0) + H_GAP * Math.max(0, slots.length - 1);
}

/** Bottom-up: every node's bounding box (own box + children row below it). */
function layout(n: GNode): void {
  for (const c of n.children) layout(c);
  if (!n.children.length) {
    n.subW = n.w;
    n.subH = n.h;
    return;
  }
  const { containers, leaves } = split(n);
  const stackH = Math.max(0, ...leafColumns(leaves).map(colHeight));
  n.subW = Math.max(n.w, childrenWidth(n));
  n.subH = n.h + V_GAP + Math.max(stackH, ...containers.map((c) => c.subH));
}

/** Top-down: absolute positions inside the canvas. */
function place(n: GNode, x0: number, y0: number): void {
  n.x = x0 + (n.subW - n.w) / 2;
  n.y = y0;
  if (!n.children.length) return;
  const { containers, leaves } = split(n);
  const rowY = y0 + n.h + V_GAP;
  let cx = x0 + (n.subW - childrenWidth(n)) / 2;
  for (const c of containers) {
    place(c, cx, rowY);
    cx += c.subW + H_GAP;
  }
  for (const col of leafColumns(leaves)) {
    let ly = rowY;
    for (const l of col) {
      l.x = cx + BUS_INSET;
      l.y = ly;
      ly += l.h + STACK_GAP;
    }
    cx += colWidth(col) + H_GAP;
  }
}

function makeNode(el: Element, key: string, isExpanded: boolean): GNode {
  const lines: GNode['lines'] = [{ cls: 'telnet-hl-xml-tagname', text: el.tagName }];
  const attrs = Array.from(el.attributes);
  const shown = isExpanded ? attrs : attrs.slice(0, MAX_ATTRS);
  for (const a of shown) lines.push({ cls: 'telnet-hl-xml-attr-name', text: `${a.name}=${isExpanded ? a.value : clip(a.value, 24)}` });
  if (attrs.length > MAX_ATTRS) {
    lines.push({ cls: 'xg-more', text: isExpanded ? S.queries.graphShowLess : S.queries.graphMoreAttrs(attrs.length - MAX_ATTRS), toggle: true });
  }
  if (!el.children.length) {
    const text = (el.textContent ?? '').trim();
    if (text) lines.push({ cls: 'telnet-hl-xml-text', text: isExpanded ? text : clip(text, 32) });
  }
  const title = [el.tagName, ...attrs.map((a) => `${a.name}="${a.value}"`)].join(' ');
  return { key, lines, title, children: [], w: 0, h: 0, x: 0, y: 0, subW: 0, subH: 0 };
}

function measure(n: GNode): void {
  const chars = Math.max(...n.lines.map((l) => l.text.length), 4);
  n.w = Math.ceil(chars * CHAR_W + PAD_X * 2);
  n.h = n.lines.length * LINE_H + PAD_Y * 2;
}

function walk(n: GNode, fn: (n: GNode) => void): void {
  fn(n);
  for (const c of n.children) walk(c, fn);
}
