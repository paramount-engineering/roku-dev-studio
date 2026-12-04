/**
 * The XML Viewer: an XML document in a modal with three views, switched by a segmented control in the header.
 * Opened by the Queries Results card ("XML Viewer") and by every XML the Console / Network Inspector / Log File
 * Viewer detect (console-structured-view-modal.ts routes `kind: 'xml'` here, titled "<origin>: XML"). XML = the pretty-printed source with fold twisties (the Results card's renderer). Tree = foldable rows (`tag {n}` · attributes · `: text`) with a breadcrumb of
 * the selected row and Expand/Collapse All. Graph = boxes and connectors laid out by document shape
 * (xml-graph.ts: compact / grid / outline) with zoom, click-to-open subtrees and a raisable draw cap.
 * Both use the XML highlight palette. Shared modal chrome + motion, Escape stack, backdrop close; the header's
 * Open in New Window pops the same view out into a Viewer window (modules/ui/viewer-popout.ts).
 */
import { S } from '@shared/strings/index.js';
import { escapeHtml, icon, setSafeHTML } from '../../modules/utils/index.js';
import { openModalOverlayActiveFromOpener, closeModalWithOriginMotion } from '../../modules/utils/modal-origin-motion.js';
import { attachBackdropClickToClose, attachEscToClose } from '../../modules/utils/modal-backdrop-click.js';
import { attachFoldToggle, renderStructuredInto } from '../../modules/ui/structured-body.js';
import { createViewerPopoutButton } from '../../modules/ui/viewer-popout.js';
import { setupCopyButton } from '../../modules/ui/copy-button.js';
import { toggleFoldGroup } from '../../modules/console-log/console-structured-syntax.js';
import { renderXmlTree } from './app-ui-tree.js';
import { renderXmlGraph, type XmlGraph } from './xml-graph.js';

export type QueryTreeView = 'xml' | 'tree' | 'graph';
type View = QueryTreeView;
const ZOOM_STEPS = [0.1, 0.15, 0.2, 0.3, 0.4, 0.55, 0.7, 0.85, 1, 1.25, 1.5, 2, 3];
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 3;
/** Fit never goes below this: 12px mono at 75% is still readable, and a diagram you cannot read is not an overview. */
const MIN_FIT_ZOOM = 0.75;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function toolBtn(cls: string, label: string, html: string): HTMLButtonElement {
  const b = el('button', `ni-pane-tool-btn ${cls}`);
  b.type = 'button';
  b.title = label;
  b.setAttribute('aria-label', label);
  setSafeHTML(b, html);
  return b;
}

/** `title` overrides the "XML Viewer" header (the Console passes "<origin>: XML"); `initialView` = the tab to open on (a
 *  pop-out reopens on the view it left); `onClosed` fires once the modal is gone (any close path) — the Viewer window
 *  closes itself on it, the Console resumes its deferred work. */
export function openQueryTreeModal(
  xml: string,
  opener: HTMLElement | null,
  opts: { title?: string; initialView?: View; onClosed?: () => void } = {}
): void {
  const titleText = opts.title ?? S.queries.treeView;
  document.querySelectorAll<HTMLElement>('.query-tree-modal-overlay').forEach((o) => o.remove());

  const overlay = el('div', 'modal-overlay query-tree-modal-overlay');
  const modal = el('div', 'modal query-tree-modal');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', titleText);

  // ── Header: title · [XML | Tree | Graph] · Copy · pop-out · × ──
  const header = el('div', 'modal-header query-tree-modal-header');
  const title = el('span', 'modal-title');
  setSafeHTML(title, `${icon('ui-tree', 'icon-sm')} <span>${escapeHtml(titleText)}</span>`);
  const tabs = el('div', 'ni-pane-tabs query-tree-tabs');
  tabs.setAttribute('role', 'tablist');
  const tabBtn = (view: View, label: string): HTMLButtonElement => {
    const b = el('button', 'ni-pane-tab', label);
    b.type = 'button';
    b.dataset.view = view;
    b.setAttribute('role', 'tab');
    b.addEventListener('click', () => show(view));
    tabs.appendChild(b);
    return b;
  };
  tabBtn('xml', S.queries.treeTabXml);
  tabBtn('tree', S.queries.treeTabTree);
  tabBtn('graph', S.queries.treeTabGraph);
  const closeBtn = el('button', 'modal-close');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', S.common.close);
  setSafeHTML(closeBtn, icon('x', 'icon-sm'));
  const copyBtn = el('button', 'btn btn-secondary query-tree-copy', S.common.copy);
  copyBtn.type = 'button';
  copyBtn.title = S.consoleLog.copyFormattedTitle;
  setupCopyButton(copyBtn, () => xml);
  const actions = el('div', 'query-tree-modal-actions');
  actions.append(copyBtn, closeBtn);
  header.append(title, tabs, actions);

  // ── XML view: the pretty-printed source with fold twisties — the same renderer as the Results card ──
  const xmlPane = el('div', 'query-tree-pane');
  xmlPane.dataset.view = 'xml';
  xmlPane.hidden = true;
  renderStructuredInto(xmlPane, xml, { kind: 'xml' });
  attachFoldToggle(xmlPane);

  // ── Tree view: breadcrumb + expand/collapse all, foldable rows (the toolbar is shared with XML, crumbs hidden there) ──
  const treeBar = el('div', 'query-tree-toolbar');
  const crumbs = el('div', 'query-tree-crumbs');
  const expandBtn = toolBtn('', S.queries.expandAll, icon('expand', 'icon-xs'));
  const collapseBtn = toolBtn('', S.queries.collapseAll, icon('minimize', 'icon-xs'));
  treeBar.append(crumbs, expandBtn, collapseBtn);
  const treePane = el('div', 'query-tree-pane');
  treePane.dataset.view = 'tree';
  if (!renderXmlTree(treePane, xml)) treePane.textContent = xml;
  attachFoldToggle(treePane);

  let selected: HTMLElement | null = null;
  const tagOf = (node: HTMLElement): string => node.querySelector(':scope > .telnet-hl-xml-tagname')?.textContent ?? '';
  const select = (node: HTMLElement | null, scroll: boolean): void => {
    selected?.classList.remove('is-selected');
    selected = node;
    node?.classList.add('is-selected');
    if (node && scroll) node.scrollIntoView({ block: 'nearest' });
    // Breadcrumb = the selected row's ancestors (root first); each crumb re-selects that ancestor.
    const chain: HTMLElement[] = [];
    for (let n = node; n && treePane.contains(n); n = n.parentElement?.closest<HTMLElement>('.aui-node') ?? null) chain.unshift(n);
    crumbs.replaceChildren();
    chain.forEach((n, i) => {
      if (i) crumbs.appendChild(el('span', 'query-tree-crumb-sep', '▸'));
      const b = el('button', 'query-tree-crumb', tagOf(n));
      b.type = 'button';
      b.addEventListener('click', () => select(n, true));
      crumbs.appendChild(b);
    });
  };
  treePane.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.telnet-fold-twisty')) return; // folding is attachFoldToggle's
    const node = t.closest<HTMLElement>('.aui-node');
    if (node && treePane.contains(node)) select(node, false);
  });
  let view: View = 'tree';
  const foldAll = (collapsed: boolean): void => {
    (view === 'xml' ? xmlPane : treePane).querySelectorAll<HTMLElement>('.telnet-fold-group').forEach((g) => {
      if (g.classList.contains('telnet-fold-collapsed') !== collapsed) toggleFoldGroup(g);
    });
  };
  expandBtn.addEventListener('click', () => foldAll(false));
  collapseBtn.addEventListener('click', () => foldAll(true));
  select(treePane.querySelector<HTMLElement>('.aui-node'), false);

  // ── Graph view: zoom toolbar, lazily laid out on first show ──
  const graphBar = el('div', 'query-tree-toolbar');
  graphBar.hidden = true;
  const zoomOut = toolBtn('query-tree-zoom', S.app.zoomOut, '−');
  const zoomLabel = el('button', 'query-tree-zoom-label', '100%');
  zoomLabel.type = 'button';
  zoomLabel.title = S.app.resetZoom;
  const zoomIn = toolBtn('query-tree-zoom', S.app.zoomIn, '+');
  const resetBtn = el('button', 'btn btn-secondary query-tree-reset', S.common.reset);
  resetBtn.type = 'button';
  const graphNote = el('span', 'query-tree-note');
  graphBar.append(zoomOut, zoomLabel, zoomIn, resetBtn, graphNote);
  const graphPane = el('div', 'query-tree-pane');
  graphPane.dataset.view = 'graph';
  graphPane.hidden = true;
  const scaler = el('div', 'xg-scaler');
  graphPane.appendChild(scaler);
  graphPane.tabIndex = 0;
  let graph: XmlGraph | null = null;
  let zoom = 1;
  /** True once the user zoomed by hand — a pane resize then keeps their zoom instead of refitting. */
  let userZoomed = false;
  /** Margins that center the scaled diagram in the pane while it is smaller than the pane (0 once it overflows). */
  let inset = { x: 0, y: 0 };
  /** Set the zoom, keeping the content point under `anchor` (pane coords; default = pane center) fixed. */
  const zoomTo = (z: number, anchor?: { px: number; py: number }): void => {
    if (!graph) return;
    z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
    const a = anchor ?? { px: graphPane.clientWidth / 2, py: graphPane.clientHeight / 2 };
    const cx = (graphPane.scrollLeft + a.px - inset.x) / zoom;
    const cy = (graphPane.scrollTop + a.py - inset.y) / zoom;
    zoom = z;
    const w = Math.ceil(graph.width * z);
    const h = Math.ceil(graph.height * z);
    // Center a diagram that fits; one that overflows either way starts at the top (a tree reads downward from its root).
    const fits = w <= graphPane.clientWidth && h <= graphPane.clientHeight;
    inset = { x: Math.max(0, Math.floor((graphPane.clientWidth - w) / 2)), y: fits ? Math.floor((graphPane.clientHeight - h) / 2) : 0 };
    graph.canvas.style.transform = `scale(${z})`;
    scaler.style.width = `${w}px`;
    scaler.style.height = `${h}px`;
    scaler.style.margin = `${inset.y}px ${inset.x}px 0`;
    zoomLabel.textContent = `${Math.round(z * 100)}%`;
    graphPane.scrollLeft = cx * z - a.px + inset.x;
    graphPane.scrollTop = cy * z - a.py + inset.y;
  };
  const nextStep = (dir: 1 | -1): number =>
    (dir > 0 ? ZOOM_STEPS.find((s) => s > zoom * 1.01) : [...ZOOM_STEPS].reverse().find((s) => s < zoom * 0.99)) ??
    (dir > 0 ? MAX_ZOOM : MIN_ZOOM);
  const stepZoom = (dir: 1 | -1, anchor?: { px: number; py: number }): void => {
    userZoomed = true;
    zoomTo(nextStep(dir), anchor);
  };
  const fitZoom = (): void => {
    if (!graph) return;
    userZoomed = false;
    // Show the whole diagram when it fits (centered, never upscaled); otherwise stay readable: never below
    // MIN_FIT_ZOOM, anchored where the tree starts (top-left for an outline, root centered at the top otherwise).
    // A grid wraps to the pane width by construction and is meant to scroll down, so it fits width only.
    const fitW = (graphPane.clientWidth - 24) / graph.width;
    const fitH = (graphPane.clientHeight - 24) / graph.height;
    const z = Math.min(1, Math.max(MIN_FIT_ZOOM, graph.mode === 'grid' ? fitW : Math.min(fitW, fitH)));
    zoom = z;
    zoomTo(z, { px: 0, py: 0 });
    graphPane.scrollLeft = graph.mode === 'outline' ? 0 : Math.max(0, graph.rootCx * z + inset.x - graphPane.clientWidth / 2);
    graphPane.scrollTop = 0;
  };
  zoomIn.addEventListener('click', () => stepZoom(1));
  zoomOut.addEventListener('click', () => stepZoom(-1));
  zoomLabel.addEventListener('click', () => {
    userZoomed = true;
    zoomTo(1);
  });
  resetBtn.addEventListener('click', fitZoom);
  const paneAnchor = (e: MouseEvent): { px: number; py: number } => {
    const r = graphPane.getBoundingClientRect();
    return { px: e.clientX - r.left, py: e.clientY - r.top };
  };
  // Gestures: double-click zooms in on the point, Ctrl/⌘ + wheel (trackpad pinch) zooms around the pointer,
  // plain wheel scrolls, drag pans, +/−/0 on the focused pane step and refit.
  graphPane.addEventListener('dblclick', (e) => {
    if ((e.target as HTMLElement).closest('.xg-node')) return;
    stepZoom(1, paneAnchor(e));
  });
  graphPane.addEventListener(
    'wheel',
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || !graph) return;
      e.preventDefault();
      userZoomed = true;
      zoomTo(zoom * Math.exp(-e.deltaY * 0.0025), paneAnchor(e));
    },
    { passive: false }
  );
  graphPane.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !graph || (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, sl: graphPane.scrollLeft, st: graphPane.scrollTop };
    let panned = false;
    graphPane.classList.add('is-panning');
    const move = (ev: MouseEvent): void => {
      graphPane.scrollLeft = start.sl - (ev.clientX - start.x);
      graphPane.scrollTop = start.st - (ev.clientY - start.y);
      if (Math.abs(ev.clientX - start.x) + Math.abs(ev.clientY - start.y) > 4) panned = true;
    };
    const up = (): void => {
      graphPane.classList.remove('is-panning');
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      if (!panned) return;
      // The click that follows this mouseup would toggle the box the drag ended over — swallow just that one.
      const swallow = (ce: Event): void => ce.stopPropagation();
      graphPane.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => graphPane.removeEventListener('click', swallow, true), 0);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  });
  graphPane.addEventListener('keydown', (e) => {
    if (e.key === '+' || e.key === '=') stepZoom(1);
    else if (e.key === '-' || e.key === '_') stepZoom(-1);
    else if (e.key === '0') fitZoom();
    else return;
    e.preventDefault();
  });
  /** Pane size the current layout was built for; a scrollbar appearing (≤ 20px) is not a reason to re-lay out and refit. */
  let laidOutFor = { w: 0, h: 0 };
  let resizeRaf = 0;
  new ResizeObserver(() => {
    if (!graph || graphPane.hidden) return;
    if (Math.abs(graphPane.clientWidth - laidOutFor.w) <= 20 && Math.abs(graphPane.clientHeight - laidOutFor.h) <= 20) return;
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      renderGraph();
      if (!userZoomed) fitZoom();
    });
  }).observe(graphPane);
  const expanded = new Set<string>();
  /** Open subtrees; undefined until the first layout picks what fits, then owned here across clicks. */
  let open: Set<string> | undefined;
  let maxNodes = 1500;
  /** (Re)lay out the diagram — on first show, on a toggle, on a pane resize — keeping zoom and scroll. */
  const renderGraph = (): boolean => {
    const sl = graphPane.scrollLeft;
    const st = graphPane.scrollTop;
    const flip = (set: Set<string>, key: string): void => {
      if (set.has(key)) set.delete(key);
      else set.add(key);
      renderGraph();
    };
    laidOutFor = { w: graphPane.clientWidth, h: graphPane.clientHeight };
    graph = renderXmlGraph(scaler, xml, {
      viewport: { width: laidOutFor.w, height: laidOutFor.h },
      maxNodes,
      expanded,
      open,
      onToggle: (key) => flip(expanded, key),
      onToggleOpen: (key) => open && flip(open, key),
      onMoreNodes: () => {
        maxNodes += 1500;
        renderGraph();
      }
    });
    if (!graph) {
      scaler.textContent = xml;
      return false;
    }
    open = graph.open;
    const g: XmlGraph = graph;
    graphNote.textContent = g.nodes < g.total ? `${S.queries.graphNodesCapped(g.nodes, g.total)} · ${S.queries.graphHint}` : S.queries.graphHint;
    zoomTo(zoom, { px: 0, py: 0 });
    graphPane.scrollLeft = sl;
    graphPane.scrollTop = st;
    return true;
  };
  const ensureGraph = (): void => {
    if (graph || !renderGraph()) return;
    fitZoom();
  };

  // ── Assemble + view switch ──
  const body = el('div', 'modal-body query-tree-modal-body');
  body.append(treeBar, xmlPane, treePane, graphBar, graphPane);
  modal.append(header, body);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);

  function show(next: View): void {
    view = next;
    tabs.querySelectorAll<HTMLButtonElement>('.ni-pane-tab').forEach((b) => {
      const on = b.dataset.view === next;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    treeBar.hidden = next === 'graph';
    crumbs.hidden = next !== 'tree';
    xmlPane.hidden = next !== 'xml';
    treePane.hidden = next !== 'tree';
    graphBar.hidden = graphPane.hidden = next !== 'graph';
    if (next === 'graph') ensureGraph();
  }
  show(opts.initialView ?? 'tree');

  let closed = false;
  let detachEsc = (): void => {};
  const teardown = (): void => {
    if (closed) return;
    closed = true;
    detachEsc();
    overlay.remove();
    opts.onClosed?.();
  };
  const requestClose = (): void => closeModalWithOriginMotion(overlay, teardown);
  const popout = createViewerPopoutButton(() => ({ kind: 'xml', title: titleText, xml, view }), requestClose);
  if (popout) closeBtn.before(popout);
  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    requestClose();
  });
  attachBackdropClickToClose(overlay, requestClose);
  detachEsc = attachEscToClose(requestClose);

  openModalOverlayActiveFromOpener(overlay, opener);
  closeBtn.focus();
}
