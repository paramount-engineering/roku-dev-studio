/**
 * Device Performance chart picker — the gear in the Device Performance card header. Toggles which
 * of the chart cards a device shows (persisted per device by the caller); at least one stays on.
 * Common `.modal-overlay` + `.active` convention, opener-origin motion like every other modal.
 */
import { icon, setSafeHTML } from '../../modules/utils/index.js';
import { animateHeight } from '../../modules/utils/dom.js';
import {
  prepareModalOpenOrigin,
  playModalOpenMotion,
  closeModalWithOriginMotion
} from '../../modules/utils/modal-origin-motion.js';
import { attachBackdropClickToClose, attachEscToClose } from '../../modules/utils/modal-backdrop-click.js';
import { S } from '@shared/strings/index.js';

export type PerfChartId = 'objects' | 'cpu' | 'memory' | 'fps' | 'sgnodes' | 'registry' | 'rendezvous' | 'beacons';
/** Default grid order (two per row) = picker order: CPU · Memory / Objects · SceneGraph Nodes /
 *  Rendezvous · Frame Rate / Registry · App Beacons. A saved per-device layout replaces it. */
export const PERF_CHART_IDS: readonly PerfChartId[] = [
  'cpu', 'memory', 'objects', 'sgnodes', 'rendezvous', 'fps', 'registry', 'beacons'
];

export function isPerfChartId(v: unknown): v is PerfChartId {
  return typeof v === 'string' && (PERF_CHART_IDS as readonly string[]).includes(v);
}

export function perfChartLabel(id: PerfChartId): string {
  switch (id) {
    case 'objects': return S.app.brightScriptObjects;
    case 'cpu': return S.app.cpuUsage;
    case 'memory': return S.app.sectionMemoryUsage;
    case 'fps': return S.app.frameRate;
    case 'sgnodes': return S.app.sceneGraphNodes;
    case 'registry': return S.app.registryUsage;
    case 'rendezvous': return S.app.sgRendezvous;
    default: return S.app.appBeacons;
  }
}

type Layout = PerfChartId[];

/**
 * Device Performance layout editor. Left: the charts not on the card ("tickets"). Right: a mock
 * of the Device Performance card with the shown charts in grid order, laid out by the same two
 * rules as the real grid (a lone card centers; the last of an odd set centers in its row). Drag a
 * ticket into the mock to add it, drag within the mock to reorder, drag it back out (or press ×)
 * to remove. Press a ticket's + to add it without dragging. Below the editor: per-device options
 * (beacon markers on the charts), reported through `opts` as they change.
 */
export function openPerfChartsModal(
  opener: HTMLElement | null,
  shown: readonly PerfChartId[],
  onChange: (next: PerfChartId[]) => void,
  opts?: {
    beaconMarkers: boolean;
    onBeaconMarkers: (on: boolean) => void;
    /** App id the charts follow (`dev` = the sideloaded app). */
    appId: string;
    onAppId: (id: string) => void;
    /** Installed apps for the picker; `refresh` bypasses the cached list. `null` = could not load. */
    loadApps: (refresh: boolean) => Promise<Array<{ id: string; name: string }> | null>;
    /** Named in the title when known. */
    deviceName?: string;
  }
): void {
  document.querySelectorAll<HTMLElement>('.perf-charts-modal-overlay').forEach((el) => el.remove());
  let layout: Layout = shown.filter(isPerfChartId); // empty is a valid layout (every chart removed)

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay perf-charts-modal-overlay';
  const modal = document.createElement('div');
  modal.className = 'modal perf-charts-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  const titleText = opts?.deviceName ? S.modals.perfCharts.titleFor(opts.deviceName) : S.modals.perfCharts.title;
  modal.setAttribute('aria-label', titleText);

  const header = document.createElement('div');
  header.className = 'modal-header';
  const title = document.createElement('span');
  title.className = 'modal-title';
  title.textContent = titleText;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'modal-close';
  closeBtn.setAttribute('aria-label', S.common.close);
  setSafeHTML(closeBtn, icon('x', 'icon-sm'));
  header.append(title, closeBtn);

  const body = document.createElement('div');
  body.className = 'modal-body perf-charts-modal-body';
  const editor = document.createElement('div');
  editor.className = 'perf-layout-editor';

  const leftPane = document.createElement('div');
  leftPane.className = 'perf-layout-pane perf-layout-pane--available';
  const leftTitle = document.createElement('h4');
  leftTitle.className = 'perf-layout-pane-title';
  leftTitle.textContent = S.modals.perfCharts.available;
  const available = document.createElement('div');
  available.className = 'perf-tickets perf-tickets--available';
  available.dataset.drop = 'available';
  const leftHint = document.createElement('p');
  leftHint.className = 'perf-charts-modal-hint';
  setSafeHTML(leftHint, S.modals.perfCharts.hintAvailable); // catalog text with <strong> glyphs
  leftPane.append(leftTitle, available, leftHint);

  const rightPane = document.createElement('div');
  rightPane.className = 'perf-layout-pane perf-layout-pane--card';
  const mock = document.createElement('div');
  mock.className = 'perf-mock-card';
  const mockHead = document.createElement('div');
  mockHead.className = 'perf-mock-card-header';
  setSafeHTML(mockHead, `${icon('cpu', 'icon-xs')}<span>${S.app.devicePerformance}</span>`);
  const grid = document.createElement('div');
  grid.className = 'perf-mock-grid';
  grid.dataset.drop = 'grid';
  mock.append(mockHead, grid);
  const rightHint = document.createElement('p');
  rightHint.className = 'perf-charts-modal-hint';
  setSafeHTML(rightHint, S.modals.perfCharts.hintGrid);
  rightPane.append(mock, rightHint);

  editor.append(leftPane, rightPane);
  // Every setting sits in one Settings-style group: the per-device options as text-left /
  // control-right rows, then the chart picker as a full-width row, a rule between each.
  const options = document.createElement('div');
  options.className = 'perf-charts-modal-row perf-charts-modal-options';
  if (opts) {
    // Monitored App: which app the charts follow. The Dev App is always first; the rest is the
    // device's installed list (store / beta apps answer only when the device is keyed with the
    // developer key that signed them — the device decides, the hint says so).
    const appRow = document.createElement('div');
    appRow.className = 'perf-charts-modal-option perf-app-row';
    const appText = document.createElement('span');
    appText.className = 'perf-charts-modal-option-text';
    const appName = document.createElement('strong');
    appName.textContent = S.modals.perfCharts.monitoredApp;
    const appHint = document.createElement('span');
    appHint.textContent = S.modals.perfCharts.monitoredAppHint;
    const appNote = document.createElement('span');
    appNote.className = 'perf-app-note';
    appText.append(appName, appHint, appNote);
    const controls = document.createElement('span');
    controls.className = 'perf-app-controls';
    const select = document.createElement('select');
    select.className = 'perf-app-select';
    select.setAttribute('aria-label', S.modals.perfCharts.monitoredApp);
    const refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.className = 'perf-app-refresh motion-keep';
    refresh.title = S.modals.perfCharts.refreshApps;
    refresh.setAttribute('aria-label', S.modals.perfCharts.refreshApps);
    setSafeHTML(refresh, icon('refresh', 'icon-xs'));
    controls.append(select, refresh);
    appRow.append(appText, controls);
    let currentApp = opts.appId || 'dev';
    const fill = (apps: Array<{ id: string; name: string }> | null): void => {
      select.innerHTML = '';
      select.add(new Option(S.modals.perfCharts.devAppOption, 'dev'));
      const list = (apps ?? []).filter((a) => a.id !== 'dev').sort((a, b) => a.name.localeCompare(b.name));
      for (const a of list) select.add(new Option(`${a.name} (${a.id})`, a.id));
      // A saved app that is no longer installed stays selectable so the choice is visible.
      if (currentApp !== 'dev' && !list.some((a) => a.id === currentApp)) select.add(new Option(currentApp, currentApp));
      select.value = currentApp;
    };
    const load = async (force: boolean): Promise<void> => {
      refresh.disabled = true;
      refresh.classList.add('is-loading');
      const apps = await opts.loadApps(force);
      refresh.disabled = false;
      refresh.classList.remove('is-loading');
      appNote.textContent = apps ? '' : S.modals.perfCharts.appsLoadFailed;
      fill(apps);
    };
    fill(null);
    void load(false);
    select.addEventListener('change', () => {
      currentApp = select.value || 'dev';
      opts.onAppId(currentApp);
    });
    refresh.addEventListener('click', () => void load(true));
    options.appendChild(appRow);

    // Same row anatomy as a Settings toggle row: text left, switch right; the whole row is the label.
    const row = document.createElement('label');
    row.className = 'perf-charts-modal-option';
    const text = document.createElement('span');
    text.className = 'perf-charts-modal-option-text';
    const name = document.createElement('strong');
    name.textContent = S.modals.perfCharts.beaconMarkers;
    const hint = document.createElement('span');
    hint.textContent = S.modals.perfCharts.beaconMarkersHint;
    text.append(name, hint);
    const sw = document.createElement('span');
    sw.className = 'perf-toggle-wrap';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'perf-toggle-input';
    cb.checked = opts.beaconMarkers;
    cb.setAttribute('role', 'switch');
    cb.setAttribute('aria-checked', String(opts.beaconMarkers));
    cb.setAttribute('aria-label', S.modals.perfCharts.beaconMarkers);
    const ui = document.createElement('span');
    ui.className = 'perf-toggle-ui';
    ui.setAttribute('aria-hidden', 'true');
    sw.append(cb, ui);
    row.append(text, sw);
    cb.addEventListener('change', () => {
      cb.setAttribute('aria-checked', String(cb.checked));
      opts.onBeaconMarkers(cb.checked);
    });
    options.appendChild(row);
  }
  const chartsRow = document.createElement('div');
  chartsRow.className = 'perf-charts-modal-option perf-charts-row';
  const chartsText = document.createElement('span');
  chartsText.className = 'perf-charts-modal-option-text';
  const chartsName = document.createElement('strong');
  chartsName.textContent = S.modals.perfCharts.chartsRow;
  const chartsHint = document.createElement('span');
  chartsHint.textContent = S.modals.perfCharts.chartsRowHint;
  chartsText.append(chartsName, chartsHint);
  // Heading + hint head the left column, so the Device Performance mock on the right starts level
  // with the heading, the way the dropdown and toggle sit beside theirs.
  leftPane.prepend(chartsText);
  chartsRow.appendChild(editor);
  options.appendChild(chartsRow);
  body.appendChild(options);
  modal.append(header, body);
  overlay.appendChild(modal);

  let dragId: PerfChartId | null = null;
  const placeholder = document.createElement('div');
  placeholder.className = 'perf-ticket perf-ticket--placeholder';
  placeholder.setAttribute('aria-hidden', 'true');

  function commit(next: Layout): void {
    layout = next;
    // The dialog is content-sized: tween its height through the re-render instead of snapping.
    animateHeight(modal, () => render());
    onChange([...layout]);
  }
  function add(id: PerfChartId, at?: number): void {
    const next = layout.filter((x) => x !== id);
    next.splice(at == null || at < 0 || at > next.length ? next.length : at, 0, id);
    commit(next);
  }
  function remove(id: PerfChartId): void {
    commit(layout.filter((x) => x !== id));
  }

  function ticket(id: PerfChartId, placed: boolean): HTMLElement {
    const t = document.createElement('div');
    t.className = `perf-ticket${placed ? ' perf-ticket--placed' : ''}`;
    t.draggable = true;
    t.dataset.chart = id;
    const label = perfChartLabel(id);
    t.setAttribute('aria-label', label);
    const name = document.createElement('span');
    name.className = 'perf-ticket-name';
    name.textContent = label;
    if (placed) {
      // Placed tickets reorder by drag (grip) and leave with ×.
      t.setAttribute('role', 'button');
      t.tabIndex = 0;
      const grip = document.createElement('span');
      grip.className = 'perf-ticket-grip';
      grip.setAttribute('aria-hidden', 'true');
      grip.textContent = '⋮⋮';
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'perf-ticket-remove';
      x.setAttribute('aria-label', S.modals.perfCharts.removeChart(label));
      x.textContent = '×';
      x.addEventListener('click', (e) => {
        e.stopPropagation();
        remove(id);
      });
      t.append(grip, name, x);
    } else {
      // Available tickets: drag in, or press + (the card's × in reverse).
      const plus = document.createElement('button');
      plus.type = 'button';
      plus.className = 'perf-ticket-remove perf-ticket-add';
      plus.setAttribute('aria-label', S.modals.perfCharts.addChart(label));
      plus.textContent = '+';
      plus.addEventListener('click', (e) => {
        e.stopPropagation();
        add(id);
      });
      t.append(name, plus);
    }
    t.addEventListener('dragstart', (e) => {
      dragId = id;
      t.classList.add('is-dragging');
      e.dataTransfer?.setData('text/plain', id);
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    });
    t.addEventListener('dragend', () => {
      dragId = null;
      t.classList.remove('is-dragging');
      animateHeight(modal, () => {
        placeholder.remove();
        syncSpans();
      });
      grid.classList.remove('is-drop-target');
      available.classList.remove('is-drop-target');
    });
    return t;
  }

  function render(): void {
    available.innerHTML = '';
    for (const id of PERF_CHART_IDS) if (!layout.includes(id)) available.appendChild(ticket(id, false));
    if (available.childElementCount === 0) {
      const none = document.createElement('p');
      none.className = 'perf-tickets-empty';
      none.textContent = S.modals.perfCharts.allPlaced;
      available.appendChild(none);
    }
    grid.innerHTML = '';
    for (const id of layout) grid.appendChild(ticket(id, true));
    const none = document.createElement('p');
    none.className = 'perf-tickets-empty perf-mock-grid-empty';
    setSafeHTML(none, S.modals.perfCharts.noneOnCard);
    grid.appendChild(none);
    syncSpans();
  }

  /** Centre / span rules over what the grid currently shows — placed tickets plus the drop
   *  placeholder, minus a ticket being dragged out of its slot — so the preview matches where the
   *  drop will land (a lone ticket stops spanning its row as soon as the placeholder joins it). */
  function syncSpans(): void {
    const children = [...grid.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.classList.contains('perf-ticket'));
    const shown = children.filter((c) => !c.classList.contains('is-dragging'));
    grid.dataset.visibleCount = String(shown.length);
    const none = grid.querySelector('.perf-mock-grid-empty');
    if (none instanceof HTMLElement) none.hidden = shown.length > 0;
    for (const c of children) {
      const idx = shown.indexOf(c);
      c.toggleAttribute('data-perf-last-odd', idx >= 0 && shown.length > 1 && shown.length % 2 === 1 && idx === shown.length - 1);
    }
  }

  /** Index in `layout` where a drop at (x, y) lands: before the first placed ticket whose centre
   *  comes after the pointer in reading order (row first, then column). */
  function dropIndex(x: number, y: number): number {
    const tickets = [...grid.querySelectorAll<HTMLElement>('.perf-ticket--placed')].filter((t) => !t.classList.contains('is-dragging'));
    for (let i = 0; i < tickets.length; i++) {
      const b = tickets[i].getBoundingClientRect();
      const cy = b.top + b.height / 2;
      const cx = b.left + b.width / 2;
      if (y < b.top || (y <= b.bottom && (y < cy || (Math.abs(y - cy) < b.height / 2 && x < cx)))) {
        const id = tickets[i].dataset.chart as PerfChartId;
        return layout.indexOf(id);
      }
    }
    return layout.length;
  }

  grid.addEventListener('dragover', (e) => {
    if (!dragId) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    grid.classList.add('is-drop-target');
    const idx = dropIndex(e.clientX, e.clientY);
    const tickets = [...grid.querySelectorAll<HTMLElement>('.perf-ticket--placed')];
    const before = tickets.find((t) => t.dataset.chart === layout[idx]);
    // Only the first placement (or a slot change) moves the placeholder; the tween no-ops otherwise.
    if (before ? placeholder.nextSibling !== before : placeholder.parentNode !== grid || placeholder !== grid.lastElementChild) {
      animateHeight(modal, () => {
        if (before) grid.insertBefore(placeholder, before);
        else grid.appendChild(placeholder);
        syncSpans();
      });
    }
  });
  grid.addEventListener('dragleave', (e) => {
    if (e.relatedTarget instanceof Node && grid.contains(e.relatedTarget)) return;
    grid.classList.remove('is-drop-target');
    animateHeight(modal, () => {
      placeholder.remove();
      syncSpans();
    });
  });
  grid.addEventListener('drop', (e) => {
    if (!dragId) return;
    e.preventDefault();
    const id = dragId;
    // Index measured against the layout without the dragged item (it is leaving its old slot).
    const without = layout.filter((x) => x !== id);
    const idx = dropIndex(e.clientX, e.clientY);
    const anchor = layout[idx];
    const at = anchor == null ? without.length : Math.max(0, without.indexOf(anchor));
    placeholder.remove();
    grid.classList.remove('is-drop-target');
    const next = [...without];
    next.splice(at, 0, id);
    commit(next);
  });
  available.addEventListener('dragover', (e) => {
    if (!dragId || !layout.includes(dragId)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    available.classList.add('is-drop-target');
  });
  available.addEventListener('dragleave', () => available.classList.remove('is-drop-target'));
  available.addEventListener('drop', (e) => {
    if (!dragId) return;
    e.preventDefault();
    available.classList.remove('is-drop-target');
    remove(dragId);
  });

  render();
  prepareModalOpenOrigin(overlay, opener);
  document.body.appendChild(overlay);
  overlay.classList.add('active');
  overlay.classList.add('modal-motion-enabled');
  playModalOpenMotion(overlay);

  let closed = false;
  let detachEsc = (): void => {};
  const teardown = (): void => {
    if (closed) return;
    closed = true;
    overlay.remove();
    detachEsc();
    opener?.focus();
  };
  const requestClose = (): void => closeModalWithOriginMotion(overlay, teardown);
  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    requestClose();
  });
  attachBackdropClickToClose(overlay, requestClose);
  detachEsc = attachEscToClose(requestClose);
  closeBtn.focus();
}
