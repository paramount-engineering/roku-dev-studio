/**
 * Results → Tree button: the current XML result in a modal with two views, switched by a segmented
 * control in the header. Tree = foldable rows (`tag {n}` · attributes · `: text`) with a breadcrumb of
 * the selected row and Expand/Collapse All. Graph = top-down boxes and connectors (xml-graph.ts) with
 * zoom. Both use the XML highlight palette. Shared modal chrome + motion, Escape stack, backdrop close.
 */
import { S } from '@shared/strings/index.js';
import { icon, setSafeHTML } from '../../modules/utils/index.js';
import { openModalOverlayActiveFromOpener, closeModalWithOriginMotion } from '../../modules/utils/modal-origin-motion.js';
import { attachBackdropClickToClose, attachEscToClose } from '../../modules/utils/modal-backdrop-click.js';
import { attachFoldToggle } from '../../modules/ui/structured-body.js';
import { toggleFoldGroup } from '../../modules/console-log/console-structured-syntax.js';
import { renderXmlTree } from './app-ui-tree.js';
import { renderXmlGraph, type XmlGraph } from './xml-graph.js';

type View = 'tree' | 'graph';
const ZOOM_STEPS = [0.1, 0.15, 0.2, 0.3, 0.4, 0.55, 0.7, 0.85, 1, 1.25, 1.5, 2, 3];
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 3;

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

export function openQueryTreeModal(xml: string, opener: HTMLElement | null): void {
  document.querySelectorAll<HTMLElement>('.query-tree-modal-overlay').forEach((o) => o.remove());

  const overlay = el('div', 'modal-overlay query-tree-modal-overlay');
  const modal = el('div', 'modal query-tree-modal');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', S.queries.treeView);

  // ── Header: title · [Tree | Graph] · × ──
  const header = el('div', 'modal-header query-tree-modal-header');
  const title = el('span', 'modal-title');
  setSafeHTML(title, `${icon('ui-tree', 'icon-sm')} <span>${S.queries.treeView}</span>`);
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
  tabBtn('tree', S.queries.treeTabTree);
  tabBtn('graph', S.queries.treeTabGraph);
  const closeBtn = el('button', 'modal-close');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', S.common.close);
  setSafeHTML(closeBtn, icon('x', 'icon-sm'));
  header.append(title, tabs, closeBtn);

  // ── Tree view: breadcrumb + expand/collapse all, foldable rows ──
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
  const foldAll = (collapsed: boolean): void => {
    treePane.querySelectorAll<HTMLElement>('.telnet-fold-group').forEach((g) => {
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
  /** Set the zoom, keeping the content point under `anchor` (pane coords; default = pane center) fixed. */
  const zoomTo = (z: number, anchor?: { px: number; py: number }): void => {
    if (!graph) return;
    z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
    const a = anchor ?? { px: graphPane.clientWidth / 2, py: graphPane.clientHeight / 2 };
    const cx = (graphPane.scrollLeft + a.px) / zoom;
    const cy = (graphPane.scrollTop + a.py) / zoom;
    zoom = z;
    graph.canvas.style.transform = `scale(${z})`;
    scaler.style.width = `${Math.ceil(graph.width * z)}px`;
    scaler.style.height = `${Math.ceil(graph.height * z)}px`;
    zoomLabel.textContent = `${Math.round(z * 100)}%`;
    graphPane.scrollLeft = cx * z - a.px;
    graphPane.scrollTop = cy * z - a.py;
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
    // Fill the pane: scale so the diagram covers it in its tighter dimension (height for a wide tree, width for a
    // tall one) and let the other overflow into pan, root centered. Fitting BOTH axes shrank a wide SceneGraph to an
    // unreadable 13% strip over an empty pane; the overview is one zoom-out away, the detail is not. Never upscaled.
    const fitW = (graphPane.clientWidth - 24) / graph.width;
    const fitH = (graphPane.clientHeight - 24) / graph.height;
    const z = Math.min(1, Math.max(MIN_ZOOM, Math.max(fitW, fitH)));
    zoom = z;
    zoomTo(z, { px: 0, py: 0 });
    graphPane.scrollLeft = Math.max(0, graph.rootCx * z + 12 - graphPane.clientWidth / 2);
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
  graphPane.addEventListener('dblclick', (e) => stepZoom(1, paneAnchor(e)));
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
    graphPane.classList.add('is-panning');
    const move = (ev: MouseEvent): void => {
      graphPane.scrollLeft = start.sl - (ev.clientX - start.x);
      graphPane.scrollTop = start.st - (ev.clientY - start.y);
    };
    const up = (): void => {
      graphPane.classList.remove('is-panning');
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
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
  new ResizeObserver(() => {
    if (graph && !userZoomed && !graphPane.hidden) fitZoom();
  }).observe(graphPane);
  const expanded = new Set<string>();
  /** (Re)lay out the diagram — on first show and whenever a box is expanded/collapsed — keeping zoom and scroll. */
  const renderGraph = (): boolean => {
    const sl = graphPane.scrollLeft;
    const st = graphPane.scrollTop;
    graph = renderXmlGraph(scaler, xml, {
      expanded,
      onToggle: (key) => {
        if (expanded.has(key)) expanded.delete(key);
        else expanded.add(key);
        renderGraph();
      }
    });
    if (!graph) {
      scaler.textContent = xml;
      return false;
    }
    zoomTo(zoom, { px: 0, py: 0 });
    graphPane.scrollLeft = sl;
    graphPane.scrollTop = st;
    return true;
  };
  const ensureGraph = (): void => {
    if (graph || !renderGraph() || !graph) return;
    const g: XmlGraph = graph;
    graphNote.textContent = g.nodes < g.total ? S.queries.graphNodesCapped(g.nodes, g.total) : S.queries.graphHint;
    fitZoom();
  };

  // ── Assemble + view switch ──
  const body = el('div', 'modal-body query-tree-modal-body');
  body.append(treeBar, treePane, graphBar, graphPane);
  modal.append(header, body);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);

  function show(view: View): void {
    tabs.querySelectorAll<HTMLButtonElement>('.ni-pane-tab').forEach((b) => {
      const on = b.dataset.view === view;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    treeBar.hidden = treePane.hidden = view !== 'tree';
    graphBar.hidden = graphPane.hidden = view !== 'graph';
    if (view === 'graph') ensureGraph();
  }
  show('tree');

  let closed = false;
  let detachEsc = (): void => {};
  const teardown = (): void => {
    if (closed) return;
    closed = true;
    detachEsc();
    overlay.remove();
  };
  const requestClose = (): void => closeModalWithOriginMotion(overlay, teardown);
  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    requestClose();
  });
  attachBackdropClickToClose(overlay, requestClose);
  detachEsc = attachEscToClose(requestClose);

  openModalOverlayActiveFromOpener(overlay, opener);
  closeBtn.focus();
}
