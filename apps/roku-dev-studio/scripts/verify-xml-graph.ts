/**
 * Check for renderer/components/queries/xml-graph.ts — the shape-aware Graph layout behind Results → Tree.
 * Pins: the classifier (compact ≤ 40 boxes · grid = root + leaves · outline otherwise), record folding,
 * that no mode lays a leaf block wider than the pane at 100%, that the outline opens the root's children
 * plus the smallest subtrees within one pane at the 75% floor and leaves the rest closed with a node count,
 * document order inside an outline, the caller-owned open set, and the draw cap's "+n" line.
 * `npm run verify:xml-graph`.
 */
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  DOMParser: dom.window.DOMParser,
  HTMLElement: dom.window.HTMLElement,
  HTMLButtonElement: dom.window.HTMLButtonElement,
  Element: dom.window.Element,
  Node: dom.window.Node
});

async function main(): Promise<void> {
  const { renderXmlGraph } = await import('../renderer/components/queries/xml-graph.js');

  const VP = { width: 1278, height: 724 };
  const MARGIN = 24;
  const host = (): HTMLElement => document.createElement('div');
  const render = (xml: string, extra: Partial<Parameters<typeof renderXmlGraph>[2]> = {}) => {
    const g = renderXmlGraph(host(), xml, { viewport: VP, ...extra });
    assert.ok(g, 'parses');
    assertConnected(g);
    return g;
  };
  // No dangling connector: every horizontal segment starts on a box's right edge or on a vertical segment
  // (the spine, a column bus); every vertical starts on a horizontal (a rail) or on a box's bottom/right edge.
  function assertConnected(g: NonNullable<ReturnType<typeof renderXmlGraph>>): void {
    const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
    const within = (v: number, a: number, b: number) => v >= Math.min(a, b) - 0.01 && v <= Math.max(a, b) + 0.01;
    const bs = Array.from(g.canvas.querySelectorAll<HTMLElement>('.xg-node')).map((b) => ({
      x: parseFloat(b.style.left),
      y: parseFloat(b.style.top),
      w: parseFloat(b.style.width),
      h: parseFloat(b.style.height)
    }));
    const ds = Array.from(g.canvas.querySelectorAll('path')).map((p) => p.getAttribute('d') ?? '');
    const hs = ds.map((d) => /^M(-?[\d.]+) (-?[\d.]+) H(-?[\d.]+)$/.exec(d)).filter(Boolean) as RegExpExecArray[];
    const vs = ds.map((d) => /^M(-?[\d.]+) (-?[\d.]+) V(-?[\d.]+)$/.exec(d)).filter(Boolean) as RegExpExecArray[];
    const onBoxEdge = (x: number, y: number) =>
      bs.some((b) => (near(x, b.x + b.w) && within(y, b.y, b.y + b.h)) || (near(y, b.y + b.h) && within(x, b.x, b.x + b.w)));
    for (const h of hs) {
      const [x, y] = [+h[1]!, +h[2]!];
      const ok = onBoxEdge(x, y) || vs.some((v) => near(+v[1]!, x) && within(y, +v[2]!, +v[3]!));
      assert.ok(ok, `dangling horizontal connector at ${x},${y} (${g.mode})`);
    }
    for (const v of vs) {
      const [x, y] = [+v[1]!, +v[2]!];
      const ok =
        onBoxEdge(x, y) ||
        hs.some((h) => near(+h[2]!, y) && within(x, +h[1]!, +h[3]!)) ||
        ds.some((d) => d.startsWith('M') && d.includes('C') && d.endsWith(` ${x} ${y}`));
      assert.ok(ok, `dangling vertical connector at ${x},${y} (${g.mode})`);
    }
  }
  const boxes = (g: NonNullable<ReturnType<typeof renderXmlGraph>>): HTMLElement[] =>
    Array.from(g.canvas.querySelectorAll<HTMLElement>('.xg-node'));
  const rect = (b: HTMLElement) => ({
    x: parseFloat(b.style.left),
    y: parseFloat(b.style.top),
    w: parseFloat(b.style.width),
    h: parseFloat(b.style.height),
    tag: b.querySelector('.telnet-hl-xml-tagname')?.textContent ?? ''
  });
  const leaves = (n: number, tag = 'f'): string =>
    Array.from({ length: n }, (_, i) => `<${tag}-${i}>value number ${i}</${tag}-${i}>`).join('');

  // ── compact: everything shown, fits the pane whole at ≥ 75% ──
  {
    const g = render(
      `<chanperf><status>OK</status><plugin><id>dev</id>${leaves(12)}<cpu><user>1</user><sys>2</sys></cpu></plugin></chanperf>`
    );
    assert.equal(g.mode, 'compact');
    assert.equal(g.nodes, 17, 'root + status + plugin + id + 12 leaves + cpu (folded) — every box drawn');
    assert.ok(g.width <= VP.width / 0.75 && g.height <= VP.height / 0.75, `compact fits at the floor: ${g.width}×${g.height}`);
    const cpu = boxes(g).find((b) => rect(b).tag === 'cpu')!;
    assert.deepEqual(
      Array.from(cpu.querySelectorAll('.xg-field')).map((f) => f.textContent),
      ['user: 1', 'sys: 2'],
      'a record (≤ 6 attribute-less text children) folds into its parent box'
    );
    assert.ok(!boxes(g).some((b) => b.classList.contains('xg-node--closed')), 'compact opens everything');
  }

  // ── grid: root + many leaves wraps to the pane width, never wider ──
  {
    const g = render(`<device-info>${leaves(80, 'field')}</device-info>`);
    assert.equal(g.mode, 'grid');
    assert.equal(g.nodes, 81);
    assert.ok(g.width <= VP.width, `grid never wider than the pane: ${g.width}`);
    assert.ok(g.height > VP.height, 'grid scrolls vertically instead');
    const rs = boxes(g).map(rect);
    assert.ok(
      rs.every((r) => r.x + r.w <= g.width - MARGIN + 1),
      'every box inside the right margin'
    );
    const cols = new Set(rs.slice(1).map((r) => r.x)).size;
    assert.ok(cols >= 3, `pane-width wrap gives several columns: ${cols}`);
  }

  // ── folding only for text-only children, and not past FOLD_MAX ──
  {
    const g = render(`<r><a><k>1</k><v x="1">2</v></a><b>${leaves(7)}</b></r>`);
    const tags = boxes(g).map((b) => rect(b).tag);
    assert.ok(tags.includes('v') && tags.includes('k'), 'a child with attributes keeps the record from folding');
    assert.ok(tags.includes('f-6'), 'seven text children are too many to fold');
  }

  // ── outline: deep tree opens the root's children plus what fits, closes the rest with a count ──
  const deep = (() => {
    const branch = (name: string, kids: number, depth: number): string =>
      depth === 0
        ? `<${name} id="${name}">${leaves(kids, 'leaf')}</${name}>`
        : `<${name} id="${name}">${Array.from({ length: kids }, (_, i) => branch(`${name}${i}`, kids, depth - 1)).join('')}</${name}>`;
    return `<app-ui><status>OK</status><topscreen><plugin id="dev"/><screen>${branch('Scene', 4, 4)}</screen></topscreen></app-ui>`;
  })();
  {
    const g = render(deep);
    assert.equal(g.mode, 'outline');
    assert.ok(g.total > 1000 && g.nodes < 80, `opens a readable subset: ${g.nodes} of ${g.total}`);
    assert.ok(g.height <= VP.height / 0.75, `opened tree fits one pane at the 75% floor: ${g.height}`);
    const tags = boxes(g).map((b) => rect(b).tag);
    assert.deepEqual(tags.slice(0, 5), ['app-ui', 'status', 'topscreen', 'plugin', 'screen'], 'root children always shown, document order');
    const closed = boxes(g).filter((b) => b.classList.contains('xg-node--closed'));
    assert.ok(closed.length > 0, 'big subtrees stay closed');
    assert.match(closed[0]!.querySelector('.xg-count')!.textContent!, /^\d+ nodes$/, 'closed box ends with its node count');
    assert.ok(g.open.has('0') && g.open.size > 1, 'the auto-opened set comes back to the caller');
    // Top-aligned outline: a parent's first child block starts at the parent's top, later blocks go down in order.
    const rs = boxes(g).map(rect);
    const root = rs[0]!;
    const cx = root.x + root.w + 24; // containers sit at the child column, run leaves 12px further in (bus inset)
    const kids = rs.filter((r) => r.x === cx || r.x === cx + 12).sort((a, b) => a.y - b.y);
    assert.ok(kids.length >= 2 && kids[0]!.y === root.y && kids[0]!.tag === 'status', 'first child level with the parent');
    assert.ok(
      kids.every((r, i) => i === 0 || r.y > kids[i - 1]!.y),
      'children descend in document order'
    );

    // The caller owns the open set: a click reports the key, adding it opens that subtree on the next render.
    let toggled: string | undefined;
    const g2 = render(deep, {
      open: g.open,
      onToggleOpen: (k) => (toggled = k)
    });
    const closed2 = boxes(g2).filter((b) => b.classList.contains('xg-node--closed'));
    closed2[0]!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 }));
    assert.ok(toggled, 'clicking a closed box reports its key');
    g.open.add(toggled!);
    const g3 = render(deep, { open: g.open });
    assert.ok(g3.nodes > g2.nodes, 'that subtree is drawn on the next render');
    toggled = undefined;
    closed2[0]!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 2 }));
    assert.equal(toggled, undefined, 'the second click of a double-click does not toggle back');
    // The tag line is a real button, so the keyboard reaches the same toggle.
    let collapsed: string | undefined;
    const g4 = render(deep, {
      open: g.open,
      onToggleOpen: (k) => (collapsed = k)
    });
    boxes(g4)[0]!
      .querySelector<HTMLButtonElement>('.xg-subtree')!
      .dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 }));
    assert.equal(collapsed, '0', 'the tag-line button toggles too (keyboard path)');
  }

  // ── closed preview: text children name an otherwise identical column of boxes ──
  {
    const xml = `<reg><sections>${Array.from({ length: 30 }, (_, i) => `<section><name>S${i}</name><items>${leaves(8)}</items></section>`).join('')}</sections></reg>`;
    const g = render(xml);
    assert.equal(g.mode, 'outline');
    const sec = boxes(g).find((b) => rect(b).tag === 'section' && b.classList.contains('xg-node--closed'));
    assert.ok(sec, 'sections beyond the budget are closed');
    assert.match(sec!.querySelector('.xg-field')!.textContent!, /^name: S\d+$/, 'closed box previews its first text child');
  }

  // ── draw cap: "+n" is a button that asks for more ──
  {
    let asked = 0;
    const g = render(`<r>${leaves(50)}</r>`, {
      maxNodes: 20,
      onMoreNodes: () => asked++
    });
    assert.equal(g.nodes, 20);
    const more = g.canvas.querySelector<HTMLButtonElement>('button.xg-more')!;
    assert.equal(more.textContent, '+31');
    more.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    assert.equal(asked, 1, 'the cap line reports a click');
  }

  console.log('verify-xml-graph: OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
