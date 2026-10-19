/**
 * Tool Requests modal — Settings → MCP Server → "Open Tool Requests" (design §9–§14).
 *
 * Review queue for the requests AI agents filed through the MCP `request_tool` tool: list + detail
 * panes, every field editable (re-sanitized by main on save), submit-to-GitHub via a prefilled
 * issue URL, link/track an issue, archive / dismiss / delete (with undo) / merge, export / import,
 * status refresh, and the two secondary options (settings sheet). One toolbar row: search, a Show
 * select (All / state / Archived) and a Sort select.
 *
 * Data flows through `window.settingsApi.toolRequests` (ToolRequestsSettingsApi); every list
 * transform is the pure model in ./tool-requests-view.ts. Agent-supplied text is UNTRUSTED and is
 * only ever placed with text nodes — never innerHTML. Show + Sort live in localStorage
 * (`tool-requests.view`), never in the queue file.
 *
 * Motion: shared modal-origin-motion (grows from the opener, shrinks back), backdrop + focus trap
 * helpers, `animateHeight`/`setErrorLine` for in-modal height changes. Registers a retranslate
 * callback while open so a live locale switch relabels it in place.
 */
import type { ToolRequestIssueDraft,
  SanitizeFailure,
  ToolRequestAgentClient,
  ToolRequestCategory,
  ToolRequestEfficiencyImpact,
  ToolRequestImpact,
  ToolRequestInputType,
  ToolRequestProposedInput,
  ToolRequestRecord,
  ToolRequestUpdatePatch,
  ToolRequestsSettingsApi,
} from '@shared/tool-requests-types.js';
import { TOOL_REQUEST_ISSUE_TITLE_MAX_LENGTH, TOOL_REQUEST_ISSUE_AGENT_MARKER,
  TOOL_REQUEST_CATEGORIES,
  TOOL_REQUEST_EFFICIENCY_IMPACTS,
  TOOL_REQUEST_IMPACTS,
  TOOL_REQUEST_INPUT_TYPES,
  TOOL_REQUEST_LIMITS,
} from '@shared/tool-requests-types.js';
import { S, getLocale } from '@shared/strings/index.js';
import { animateHeight, setErrorLine, h, kids, svg, scrollBehavior, ICON_CLOSE_PATH as ICON_CLOSE, type Child } from '../../modules/utils/dom.js';
import { attachBackdropClickToClose, attachEscToClose } from '../../modules/utils/modal-backdrop-click.js';
import { attachModalFocusTrap } from '../../modules/utils/modal-focus-trap.js';
import { closeModalWithOriginMotion, openModalOverlayActiveFromOpener } from '../../modules/utils/modal-origin-motion.js';
import { registerRetranslate } from '../../modules/ui/retranslate-registry.js';
import { MCP_TOOL_NAMES } from './mcp-tools-modal.js';
import { requestIssueStatus } from '@shared/tool-requests-status.js';
import {
  SHOW_OPTIONS,
  SORT_OPTIONS,
  applyView,
  isNarrowed,
  loadView,
  pruneSelection,
  saveView,
  selectAll,
  type ToolRequestsView,
} from './tool-requests-view.js';

/** How long the "Deleted · Undo" toast stays before the delete is committed to main. */
const DELETE_UNDO_MS = 6000;
const SEARCH_DEBOUNCE_MS = 120;
const TOAST_MS = 4000;

const ICON_REFRESH = '<path d="M4 4v6h6M20 20v-6h-6M20 9A8 8 0 0 0 6.3 6.3L4 10M4 15a8 8 0 0 0 13.7 2.7L20 14" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
const ICON_CHEVRON = '<path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

const L = () => S.toolRequests;

function fmtWhen(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleString(getLocale(), opts);
  } catch {
    return d.toLocaleString();
  }
}

/** `"name"` or `"name version"` — how an agent client is shown in the detail pane. */
function agentClientKey(client: ToolRequestAgentClient | null): string {
  if (!client) return '';
  return client.version ? `${client.name} ${client.version}` : client.name;
}

/** Markdown backslash-escapes (issue.ts escapes agent text) shown as the literal characters GitHub renders. */
function unescapeMd(text: string): string {
  return text.replace(/\\([\\`*_[\]<>#!|~+\-.])/g, '$1');
}

/** `**bold**` runs → text + <strong> nodes. Everything stays a text node — never markup from agent text. */
function inlineMd(text: string): Node[] {
  return text.split('**').map((part, i) => (i % 2 ? h('strong', {}, [unescapeMd(part)]) : document.createTextNode(unescapeMd(part))));
}

/**
 * Preview of the generated issue body the way GitHub renders our template: the quote line, `##`
 * headings, `-` lists, the inputs table, bold labels. Built from text nodes only.
 */
function renderIssueMarkdown(body: string): HTMLElement {
  const root = h('div', { class: 'tr-md' });
  let list: HTMLElement | null = null;
  let table: HTMLElement | null = null;
  let para: string[] = [];
  const flushPara = (): void => {
    if (para.length) root.append(h('p', {}, inlineMd(para.join(' '))));
    para = [];
  };
  const flushBlocks = (): void => {
    flushPara();
    list = null;
    table = null;
  };
  for (const raw of body.split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushBlocks();
      continue;
    }
    if (line.startsWith('## ')) {
      flushBlocks();
      root.append(h('h4', {}, inlineMd(line.slice(3))));
    } else if (line.startsWith('> ')) {
      flushBlocks();
      root.append(h('blockquote', {}, [h('p', {}, inlineMd(line.slice(2)))]));
    } else if (line.startsWith('- ')) {
      flushPara();
      table = null;
      if (!list) root.append((list = h('ul', {})));
      list.append(h('li', {}, inlineMd(line.slice(2))));
    } else if (line.startsWith('|')) {
      flushPara();
      list = null;
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.every((c) => /^-+$/.test(c))) continue; // the header separator row
      const header = !table;
      if (!table) root.append((table = h('table', {})));
      table.append(h('tr', {}, cells.map((c) => h(header ? 'th' : 'td', {}, inlineMd(c)))));
    } else {
      list = null;
      table = null;
      para.push(line);
    }
  }
  flushBlocks();
  return root;
}

/** Compact timestamp for the header badges: "Oct 7, 3:48 PM" (year added only when it is not the current one). */
function fmtWhenCompact(iso: string | null | undefined): string {
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  if (iso && new Date(iso).getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return fmtWhen(iso, opts);
}

function badge(cls: string, text: string): HTMLElement {
  return h('span', { class: `tr-badge ${cls}` }, [text]);
}

/** Reports = the original request + every agent note added to it (merges add their counts too). */
function reportsBadge(n: number): HTMLElement {
  const b = badge('', L().reportsCount(n));
  b.setAttribute('data-tip', L().reportsHint(n));
  return b;
}

function button(label: string, onClick: () => void, opts: { cls?: string; disabled?: boolean; title?: string } = {}): HTMLButtonElement {
  const b = h('button', { type: 'button', class: opts.cls ?? 'tr-toolbar-btn', title: opts.title }, [label]);
  b.disabled = !!opts.disabled;
  b.onclick = onClick;
  return b;
}

function iconButton(paths: string, label: string, onClick: () => void, cls = 'tr-icon-btn'): HTMLButtonElement {
  const b = h('button', { type: 'button', class: cls, title: label, 'aria-label': label }, [svg(paths)]);
  b.onclick = onClick;
  return b;
}

function checkbox(label: string, checked: boolean, onChange: (v: boolean) => void): HTMLLabelElement {
  const input = h('input', { type: 'checkbox' });
  input.checked = checked;
  input.onchange = () => onChange(input.checked);
  return h('label', { class: 'tr-option' }, [input, h('span', {}, [label])]);
}

function radio(name: string, label: string, checked: boolean, onSelect: () => void): HTMLLabelElement {
  const input = h('input', { type: 'radio', name });
  input.checked = checked;
  input.onchange = () => {
    if (input.checked) onSelect();
  };
  return h('label', { class: 'tr-option' }, [input, h('span', {}, [label])]);
}

function selectEl<T extends string>(options: ReadonlyArray<{ value: T; label: string }>, value: T, label?: string): HTMLSelectElement {
  const sel = h('select', { class: 'tr-select', 'aria-label': label, title: label });
  for (const o of options) sel.append(h('option', { value: o.value }, [o.label]));
  sel.value = value;
  return sel;
}

let current: { focus(): void; select(id: string): void } | null = null;

/**
 * Open the Tool Requests modal. `opener` is the button that triggered it (origin of the grow/shrink
 * motion; null for programmatic opens). `ctx.enabled` is the SAVED Agent Tool Requests state and only
 * selects the §13.1 empty-state message — the modal opens and works regardless.
 */
export function openToolRequestsModal(opener: HTMLElement | null | undefined, ctx: { enabled: boolean; focusId?: string }): void {
  if (current) {
    current.focus();
    if (ctx.focusId) current.select(ctx.focusId);
    return;
  }
  const trApi = (window as unknown as { settingsApi?: { toolRequests?: ToolRequestsSettingsApi } }).settingsApi?.toolRequests;
  if (!trApi) {
    console.warn('[tool-requests] settingsApi.toolRequests is missing — preload not wired');
    return;
  }
  const storage = window.localStorage;

  // ── State ───────────────────────────────────────────────────────────────────────────────────
  let requests: ToolRequestRecord[] = [];
  let view: ToolRequestsView = loadView(storage);
  let selected = new Set<string>();
  let activeId: string | null = null;
  /** The inline issue-URL box of the open detail (null when the request is linked or no detail is open). */
  let issueUrlBox: HTMLInputElement | null = null;
  /** The open detail form (read its edits / re-apply a draft) and a draft set aside by an unsaved close. */
  let currentForm: { id: string; read(): ToolRequestUpdatePatch; apply(p: ToolRequestUpdatePatch): void } | null = null;
  let pendingDraft: { id: string; patch: ToolRequestUpdatePatch } | null = null;
  /** Which request the detail pane last rendered — a re-render of the same one keeps its scroll position. */
  let lastRenderedId: string | null = null;
  /** Request id armed by a Submit: the next window focus reads the clipboard once for its issue URL. */
  let clipboardWatch: string | null = null;
  let lastSuggestedUrl: string | null = null;
  /** The detail form has unsaved edits — render() leaves the detail pane alone while true. */
  let dirty = false;
  let deleteSeq = 0;
  const pendingDeletes = new Map<number, { ids: string[]; dontSuggest: boolean; timer: number }>();
  let closed = false;
  let searchTimer = 0;

  const pendingIds = (): Set<string> => new Set([...pendingDeletes.values()].flatMap((e) => e.ids));
  const liveRequests = (): ToolRequestRecord[] => {
    const hidden = pendingIds();
    return hidden.size ? requests.filter((r) => !hidden.has(r.id)) : requests;
  };
  const visibleRequests = (): ToolRequestRecord[] => applyView(liveRequests(), view);
  const byId = (id: string | null): ToolRequestRecord | null => (id ? requests.find((r) => r.id === id) ?? null : null);
  /** Footer actions target the multi-selection, else the item open in the detail pane. */
  const targetIds = (): string[] => (selected.size ? [...selected] : activeId ? [activeId] : []);

  // ── Skeleton ────────────────────────────────────────────────────────────────────────────────
  const overlay = h('div', { class: 'tool-requests-overlay' });
  const surface = h('div', { class: 'tool-requests-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': L().modalAria });
  const detailPane = h('div', { class: 'tr-detail-pane' });
  const toastsEl = h('div', { class: 'tr-toasts' });
  /** Action footer pinned to the bottom of the detail pane; present only while something is selected or open. */
  const detailFooter = h('div', { class: 'tr-detail-footer' });
  overlay.append(surface);
  surface.append(toastsEl);

  // Rebuilt by buildChrome() (initially and on a locale change); detailPane/toastsEl persist.
  let chromeNodes: HTMLElement[] = [];
  let searchInput!: HTMLInputElement;
  let showSelect!: HTMLSelectElement;
  let sortSelect!: HTMLSelectElement;
  let countEl!: HTMLElement;
  let selectAllCb!: HTMLInputElement;
  let listEl!: HTMLElement;

  function buildChrome(): void {
    for (const n of chromeNodes) n.remove();

    const header = h('div', { class: 'tr-header' }, [
      h('div', { class: 'tr-header-left' }, [
        h('h3', {}, [L().modalTitle]),
        iconButton(ICON_REFRESH, S.common.refresh, () => void refreshStatuses(true)),
      ]),
      h('div', { class: 'tr-header-actions' }, [
        iconButton(ICON_CLOSE, S.common.close, () => close(), 'tr-icon-btn tr-close'),
      ]),
    ]);

    searchInput = h('input', { type: 'search', class: 'tr-input tr-search', placeholder: L().searchPlaceholder, 'aria-label': S.common.search });
    searchInput.value = view.search;
    searchInput.oninput = () => {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => setView({ ...view, search: searchInput.value }), SEARCH_DEBOUNCE_MS);
    };
    showSelect = selectEl(
      SHOW_OPTIONS.map((k) => ({ value: k, label: k === 'all' ? L().showAll : k === 'archived' ? L().archivedBadge : L().state[k] })),
      view.show,
      L().showLabel
    );
    showSelect.onchange = () => setView({ ...view, show: showSelect.value as ToolRequestsView['show'] });
    sortSelect = selectEl(
      SORT_OPTIONS.map((k) => ({ value: k, label: L().sort[k] })),
      view.sort,
      L().sortLabel
    );
    sortSelect.onchange = () => setView({ ...view, sort: sortSelect.value as ToolRequestsView['sort'] });
    countEl = h('span', { class: 'tr-result-count' });
    const toolbar = h('div', { class: 'tr-toolbar' }, [searchInput, showSelect, sortSelect, countEl]);

    selectAllCb = h('input', { type: 'checkbox', 'aria-label': L().selectAllVisible });
    selectAllCb.onchange = () => {
      selected = selectAllCb.checked ? selectAll(visibleRequests()) : new Set();
      render();
    };
    const listHead = h('div', { class: 'tr-list-head' }, [selectAllCb, h('span', {}, [L().selectAllVisible])]);
    listEl = h('div', { class: 'tr-list', role: 'listbox', 'aria-label': L().modalTitle });
    const listPane = h('div', { class: 'tr-list-pane' }, [listHead, listEl]);
    const body = h('div', { class: 'tr-body' }, [listPane, detailPane]);

    chromeNodes = [header, toolbar, body];
    surface.prepend(...chromeNodes);
  }

  // ── View / render ───────────────────────────────────────────────────────────────────────────
  function setView(next: ToolRequestsView): void {
    view = next;
    saveView(storage, view);
    render();
  }

  function render(): void {
    if (closed) return;
    const live = liveRequests();
    const visible = applyView(live, view);
    selected = pruneSelection(selected, visible);
    syncToolbar(visible.length, live.length);
    renderList(visible, live.length);
    renderFooter();
    if (!dirty) renderDetail();
    syncDetailFooter();
    surface.classList.toggle('has-detail', !!activeId);
  }

  /** The detail footer exists only with a selection or an open request; renderDetail's replaceChildren drops it. */
  function syncDetailFooter(): void {
    const want = selected.size > 0 || !!activeId;
    if (want && detailFooter.parentElement !== detailPane) detailPane.append(detailFooter);
    if (!want) detailFooter.remove();
  }

  function syncToolbar(shown: number, total: number): void {
    if (document.activeElement !== searchInput && searchInput.value !== view.search) searchInput.value = view.search;
    showSelect.value = view.show;
    sortSelect.value = view.sort;
    countEl.textContent = L().countOf(shown, total);
    countEl.hidden = !isNarrowed(view);
  }

  function renderRow(r: ToolRequestRecord): HTMLElement {
    const cls = ['tr-row', r.id === activeId && 'active', r.archived && 'archived', r.state === 'dismissed' && 'dismissed'].filter(Boolean).join(' ');
    const row = h('div', { class: cls, role: 'option', 'aria-selected': r.id === activeId ? 'true' : 'false' });
    const cb = h('input', { type: 'checkbox', 'aria-label': L().selectRow });
    cb.checked = selected.has(r.id);
    cb.onclick = (e) => e.stopPropagation();
    cb.onchange = () => {
      if (cb.checked) selected.add(r.id);
      else selected.delete(r.id);
      syncDetailFooter();
      syncSelectAll(visibleRequests());
      renderFooter();
    };
    const st = requestIssueStatus(r, MCP_TOOL_NAMES);
    const badges = h('div', { class: 'tr-row-badges' }, [
      badge(`tr-badge-impact-${r.impact}`, L().impact[r.impact]),
      r.efficiency_impact !== 'none' ? badge(`tr-badge-token-${r.efficiency_impact}`, L().tokenBadge(L().token[r.efficiency_impact])) : null,
      badge(`tr-badge-state-${r.state}`, L().state[r.state]),
      st ? badge(`tr-badge-status-${st}`, L().issueStatus[st]) : null,
      r.archived ? badge('tr-badge-archived', L().archivedBadge) : null,
      r.sanitizer_flags.length ? badge('tr-badge-flag', L().extras.flagged) : null,
    ]);
    row.append(
      cb,
      h('div', { class: 'tr-row-main' }, [
        h('div', { class: 'tr-row-top' }, [
          h('span', { class: 'tr-row-name' }, [r.proposed_name]),
          h('span', { class: 'tr-row-reports' }, [L().reportsCount(r.reports_count)]),
        ]),
        h('div', { class: 'tr-row-summary' }, [r.summary]),
        badges,
      ])
    );
    row.onclick = () => void setActive(r.id === activeId ? null : r.id);
    return row;
  }

  function syncSelectAll(visible: ToolRequestRecord[]): void {
    const all = visible.length > 0 && visible.every((r) => selected.has(r.id));
    selectAllCb.checked = all;
    selectAllCb.indeterminate = !all && selected.size > 0;
    selectAllCb.disabled = visible.length === 0;
  }

  function renderList(visible: ToolRequestRecord[], total: number): void {
    if (visible.length === 0) {
      const empty = h('div', { class: 'tr-empty' });
      if (total === 0) {
        empty.append(h('p', {}, [ctx.enabled ? L().emptyEnabled : L().emptyDisabled]));
      } else {
        empty.append(h('p', {}, [L().emptyFiltered]), button(S.common.clear, () => setView({ ...view, search: '', show: 'all' })));
      }
      listEl.replaceChildren(empty);
    } else {
      listEl.replaceChildren(...visible.map(renderRow));
    }
    syncSelectAll(visible);
  }

  function renderFooter(): void {
    closeMenu();
    const targets = targetIds();
    const recs = targets.map(byId).filter((r): r is ToolRequestRecord => !!r);
    const n = recs.length;
    const allArchived = n > 0 && recs.every((r) => r.archived);
    const allDismissed = n > 0 && recs.every((r) => r.state === 'dismissed');
    const active = byId(activeId);
    detailFooter.replaceChildren(
      button(L().merge, () => openMergeSheet(), { disabled: selected.size < 2 }),
      // One split control for the "put it away" actions: Dismiss (or Restore) is the main action,
      // the caret menu holds Archive/Unarchive and Delete.
      splitButton(
        button(allDismissed ? L().restore : L().dismiss, () => void setDismissed(targets, !allDismissed), { disabled: n === 0 }),
        n === 0,
        [
          { label: allArchived ? L().unarchive : L().archiveAction, run: () => void setArchived(targets, !allArchived) },
          { label: `${S.common.delete}…`, run: () => openDeleteSheet(targets), danger: true },
        ]
      ),
      h('span', { class: 'tr-detail-footer-spacer' }),
      button(L().linkIssue, () => focusIssueBox(), { disabled: !active || !!active.issue }),
      button(L().submitRequest, () => active && void openSubmitSheet(active), { cls: 'btn btn-primary btn-sm', disabled: !active || !!active.issue })
    );
  }

  // ── Detail pane ─────────────────────────────────────────────────────────────────────────────
  async function setActive(id: string | null): Promise<void> {
    if (id === activeId) return;
    if (dirty && currentForm) {
      // Non-modal: the edits are set aside and can be brought back from the toast.
      const draft = { id: currentForm.id, patch: currentForm.read() };
      const name = byId(draft.id)?.proposed_name ?? '';
      toast(L().discardedChanges(name), 'info', {
        label: L().undo,
        onAction: () => {
          pendingDraft = draft;
          void setActive(draft.id);
        },
      }, TOAST_MS * 2);
    }
    activeId = id;
    dirty = false;
    render();
  }

  function renderDetail(): void {
    const r = byId(activeId);
    if (!r) {
      activeId = null;
      issueUrlBox = null;
      currentForm = null;
      lastRenderedId = null;
      detailPane.replaceChildren(h('div', { class: 'tr-detail-placeholder' }, [h('p', {}, [L().detailPlaceholder])]));
      return;
    }
    // Actions on the open request (link, mark, save) reload and rebuild the pane; keep the body where it was
    // so a click near the bottom (the GitHub Issue card) does not throw the user back to the top.
    const keepScroll = lastRenderedId === r.id ? detailPane.querySelector<HTMLElement>('.tr-detail-body')?.scrollTop ?? 0 : 0;
    detailPane.replaceChildren(...buildDetail(r));
    const body = detailPane.querySelector<HTMLElement>('.tr-detail-body');
    if (body && keepScroll) body.scrollTop = keepScroll;
    lastRenderedId = r.id;
  }

  type FieldKey = keyof typeof S.toolRequests.fields;

  function buildDetail(r: ToolRequestRecord): HTMLElement[] {
    const errors = new Map<FieldKey, HTMLElement>();
    const flagsFor = (key: FieldKey): HTMLElement[] =>
      r.sanitizer_flags.filter((f) => f.field === key || f.field.startsWith(`${key}[`) || f.field.startsWith(`${key}.`)).map((f) => h('div', { class: 'tr-field-flag' }, [L().sanitizerFlag(f.reason)]));
    const field = (key: FieldKey, control: HTMLElement, opts: { label?: string; hint?: string } = {}): HTMLElement => {
      const err = h('div', { class: 'tr-field-error', hidden: true });
      errors.set(key, err);
      return h('div', { class: 'tr-field' }, [h('label', {}, [opts.label ?? L().fields[key]]), control, opts.hint ? h('span', { class: 'tr-field-hint' }, [opts.hint]) : null, ...flagsFor(key), err]);
    };
    const input = (value: string, max: number, mono = false): HTMLInputElement => {
      const i = h('input', { type: 'text', class: `tr-input${mono ? ' tr-mono' : ''}`, maxlength: String(max) });
      i.value = value;
      return i;
    };
    const textarea = (value: string, max: number): HTMLTextAreaElement => {
      const t = h('textarea', { class: 'tr-textarea', maxlength: String(max), rows: '3' });
      t.value = value;
      return t;
    };

    const name = input(r.proposed_name, TOOL_REQUEST_LIMITS.proposedName, true);
    // Two rows so a full-length summary is readable in place (the sanitizer folds any newline to a space).
    const summary = textarea(r.summary, TOOL_REQUEST_LIMITS.summary);
    summary.rows = 2;
    const problem = textarea(r.problem, TOOL_REQUEST_LIMITS.problem);
    const tools = input(r.existing_tools_considered.join(', '), TOOL_REQUEST_LIMITS.existingToolsConsidered * (TOOL_REQUEST_LIMITS.proposedName + 2), true);
    tools.placeholder = L().existingToolsHint;
    const why = textarea(r.why_insufficient, TOOL_REQUEST_LIMITS.whyInsufficient);
    const workaround = textarea(r.workaround_used ?? '', TOOL_REQUEST_LIMITS.workaroundUsed);
    const expected = textarea(r.expected_output, TOOL_REQUEST_LIMITS.expectedOutput);
    const example = input(r.example_call, TOOL_REQUEST_LIMITS.exampleCall, true);
    const category = selectEl(TOOL_REQUEST_CATEGORIES.map((c) => ({ value: c, label: L().category[c] })), r.category);
    const impact = selectEl(TOOL_REQUEST_IMPACTS.map((c) => ({ value: c, label: L().impact[c] })), r.impact);
    const token = selectEl(TOOL_REQUEST_EFFICIENCY_IMPACTS.map((c) => ({ value: c, label: L().token[c] })), r.efficiency_impact);
    const note = input(r.efficiency_note ?? '', TOOL_REQUEST_LIMITS.efficiencyNote);
    const model = input(r.reported_model ?? '', TOOL_REQUEST_LIMITS.reportedModel);

    // Proposed inputs editor
    const inputRows: Array<{ name: HTMLInputElement; type: HTMLSelectElement; required: HTMLInputElement; desc: HTMLInputElement; row: HTMLElement }> = [];
    const inputsList = h('div', { class: 'tr-inputs-editor' });
    const renderInputsEmpty = (): void => {
      if (inputRows.length === 0) inputsList.replaceChildren(h('span', { class: 'tr-field-hint' }, [L().noInputs]));
    };
    const addInputRow = (pi?: ToolRequestProposedInput): void => {
      if (inputRows.length >= TOOL_REQUEST_LIMITS.proposedInputs) return;
      if (inputRows.length === 0) inputsList.replaceChildren();
      const nameI = input(pi?.name ?? '', TOOL_REQUEST_LIMITS.inputName, true);
      nameI.placeholder = L().inputName;
      const typeS = selectEl(TOOL_REQUEST_INPUT_TYPES.map((t) => ({ value: t, label: t })), pi?.type ?? 'string', L().inputType);
      typeS.removeAttribute('title'); // accessible name only — the chosen value is already visible, no hover tip wanted
      const reqI = h('input', { type: 'checkbox' });
      reqI.checked = pi?.required ?? false;
      const descI = input(pi?.description ?? '', TOOL_REQUEST_LIMITS.inputDescription);
      descI.classList.add('tr-input-desc');
      descI.placeholder = L().inputDescription;
      const entry = { name: nameI, type: typeS, required: reqI, desc: descI, row: h('div', { class: 'tr-input-row' }) };
      const remove = iconButton(ICON_CLOSE, L().removeInput, () => {
        entry.row.remove();
        inputRows.splice(inputRows.indexOf(entry), 1);
        markDirty();
        renderInputsEmpty();
      });
      // Two rows per input: name / type / required / remove, then the description on its own line.
      entry.row.append(nameI, typeS, h('label', { class: 'tr-option' }, [reqI, h('span', {}, [L().inputRequired])]), remove, descI);
      inputRows.push(entry);
      inputsList.append(entry.row);
    };
    r.proposed_inputs.forEach((pi) => addInputRow(pi));
    renderInputsEmpty();
    const addBtn = button(L().addInput, () => {
      addInputRow();
      markDirty();
    });
    const inputsEditor = h('div', { class: 'tr-inputs-editor' }, [inputsList, h('div', {}, [addBtn])]);

    // Save / discard
    const saveBtn = button(L().saveChanges, () => void save(), { cls: 'btn btn-primary btn-sm' });
    const discardBtn = button(L().discardChanges, () => {
      dirty = false;
      renderDetail();
      syncDetailFooter();
    });
    // Sticky bar under the pinned header; revealed by the first edit (no confirmation dialog anywhere).
    const unsavedBar = h('div', { class: 'tr-unsaved-bar', hidden: true }, [h('span', {}, [L().unsavedChanges]), discardBtn, saveBtn]);
    const markDirty = (): void => {
      dirty = true;
      unsavedBar.hidden = false;
    };
    const form = h('div', { class: 'tr-form' });
    form.addEventListener('input', markDirty);
    form.addEventListener('change', markDirty);

    const showFieldError = (err: SanitizeFailure | { code: 'not_found'; field?: undefined; reason: string }): void => {
      const key = (Object.keys(L().fields) as FieldKey[]).find((k) => err.field === k || !!err.field?.startsWith(`${k}[`) || !!err.field?.startsWith(`${k}.`));
      const line = key ? errors.get(key) : undefined;
      if (line) setErrorLine(null, line, L().fieldRejected(err.reason));
      else toast(err.reason, 'error');
    };
    const clearFieldErrors = (): void => {
      for (const line of errors.values()) setErrorLine(null, line, '');
    };
    const text = (el: HTMLInputElement | HTMLTextAreaElement): string => el.value.trim();
    const readPatch = (): ToolRequestUpdatePatch => ({
        proposed_name: text(name),
        summary: text(summary),
        problem: text(problem),
        existing_tools_considered: text(tools).split(',').map((s) => s.trim()).filter(Boolean),
        why_insufficient: text(why),
        workaround_used: text(workaround) || null,
        proposed_inputs: inputRows.map((row) => ({
          name: text(row.name),
          type: row.type.value as ToolRequestInputType,
          required: row.required.checked,
          description: text(row.desc),
        })),
        expected_output: text(expected),
        example_call: text(example),
        category: category.value as ToolRequestCategory,
        impact: impact.value as ToolRequestImpact,
        efficiency_impact: token.value as ToolRequestEfficiencyImpact,
        efficiency_note: text(note) || null,
        reported_model: text(model) || null,
    });
    /** Put a set-aside draft back into the form (the toast's Undo). */
    const applyDraft = (p: ToolRequestUpdatePatch): void => {
      name.value = p.proposed_name ?? name.value;
      summary.value = p.summary ?? summary.value;
      problem.value = p.problem ?? problem.value;
      tools.value = (p.existing_tools_considered ?? []).join(', ');
      why.value = p.why_insufficient ?? why.value;
      workaround.value = p.workaround_used ?? '';
      expected.value = p.expected_output ?? expected.value;
      example.value = p.example_call ?? example.value;
      if (p.category) category.value = p.category;
      if (p.impact) impact.value = p.impact;
      if (p.efficiency_impact) token.value = p.efficiency_impact;
      note.value = p.efficiency_note ?? '';
      model.value = p.reported_model ?? '';
      for (const row of inputRows) row.row.remove();
      inputRows.length = 0;
      (p.proposed_inputs ?? []).forEach((pi) => addInputRow(pi));
      renderInputsEmpty();
      markDirty();
    };
    currentForm = { id: r.id, read: readPatch, apply: applyDraft };
    async function save(): Promise<void> {
      clearFieldErrors();
      const patch = readPatch();
      saveBtn.disabled = true;
      try {
        const res = await trApi!.update(r.id, patch);
        if (res.ok) {
          dirty = false;
          toast(L().saved, 'success');
          await reload();
        } else {
          saveBtn.disabled = false;
          showFieldError(res.error);
        }
      } catch {
        saveBtn.disabled = false;
        toast(L().actionFailed, 'error');
      }
    }
    const card = (title: string, children: HTMLElement[], accent: string): HTMLElement => h('div', { class: `tr-card tr-card-${accent}` }, [h('span', { class: 'tr-section-title' }, [title]), ...children]);
    form.append(
      card(L().groupRequest, [field('proposed_name', name), field('summary', summary), field('problem', problem)], 'request'),
      card(L().groupExisting, [field('existing_tools_considered', tools), field('why_insufficient', why), field('workaround_used', workaround)], 'existing'),
      card(L().groupProposal, [field('proposed_inputs', inputsEditor), field('expected_output', expected), field('example_call', example)], 'proposal'),
      card(L().groupClassification, [
        h('div', { class: 'tr-field-grid tr-field-grid-3' }, [field('category', category), field('impact', impact), field('efficiency_impact', token)]),
        field('efficiency_note', note),
        field('reported_model', model),
      ], 'classification')
    );

    // Header: name, meta, back button for the narrow layout
    const st = requestIssueStatus(r, MCP_TOOL_NAMES);
    const agent = agentClientKey(r.agent_client) || L().agentUnknown;
    // Fixed header: name + badges + close stay pinned while the meta and cards scroll beneath.
    const head = h('div', { class: 'tr-detail-head' }, [
      h('div', { class: 'tr-detail-name-line' }, [
        h('span', { class: 'tr-row-name' }, [r.proposed_name]),
        h('div', { class: 'tr-row-badges' }, [
          badge(`tr-badge-state-${r.state}`, L().state[r.state]),
          st ? badge(`tr-badge-status-${st}`, L().issueStatus[st]) : null,
          r.archived ? badge('tr-badge-archived', L().archivedBadge) : null,
          reportsBadge(r.reports_count),
        ]),
      ]),
      iconButton(ICON_CLOSE, L().closeDetails, () => void setActive(null), 'tr-icon-btn tr-detail-close'),
    ]);
    // Text meta on ONE line (ellipsized; the tooltip carries the full text and explains "self-reported")
    // + a badge line for the timestamps and version.
    const metaItems = [
      `${L().agentLabel}: ${agent}`,
      `${L().fields.reported_model}: ${r.reported_model ?? L().notReported}`,
      `${L().filterGroups.origin}: ${L().origin[r.origin]}`,
    ];
    // Real spaces between the items give the text natural line breaks; the dot trails each item via CSS.
    const metaLine = h('div', { class: 'tr-meta tr-detail-meta' }, metaItems.flatMap((t, i) => (i ? [' ', h('span', {}, [t])] : [h('span', {}, [t])])));
    const meta = h('div', { class: 'tr-detail-meta-wrap' }, [
      metaLine,
      // Version first: on a narrow pane the short version badge shares the first row with Created,
      // and Updated wraps alone onto the second.
      h('div', { class: 'tr-detail-meta-badges' }, [
        badge('tr-badge-meta tr-mono', L().rdsVersion(r.rds_version)),
        badge('tr-badge-meta', L().metaCreated(fmtWhenCompact(r.created_at))),
        badge('tr-badge-meta', L().metaUpdated(fmtWhenCompact(r.updated_at))),
      ]),
    ]);

    // Extra context notes
    const notes = h('div', { class: 'tr-section tr-card-notes' }, [
      h('span', { class: 'tr-section-title' }, [L().sectionExtraContext]),
      ...r.extra_context.map((c) =>
        h('div', { class: 'tr-note' }, [
          h('div', {}, [c.note]),
          h('div', { class: 'tr-note-meta' }, [`${L().noteMeta(agentClientKey(c.agent_client) || L().agentUnknown, c.reported_model ?? L().notReported)} · ${fmtWhen(c.at)}`]),
        ])
      ),
    ]);

    // Issue — linked: the full URL inline (opens in the browser) + status; unlinked: an inline URL box
    // that the footer's Link Issue button focuses, plus "Mark as Submitted without Linking".
    const issueSection = h('div', { class: 'tr-section tr-card-issue' }, [h('span', { class: 'tr-section-title' }, [L().sectionIssue])]);
    issueUrlBox = null;
    if (r.issue) {
      const url = r.issue.url;
      const link = h('a', { href: '#', class: 'tr-mono tr-issue-url' }, [url]);
      link.onclick = (e) => {
        e.preventDefault();
        void (window as unknown as { settingsApi: { openExternal: (u: string) => Promise<unknown> } }).settingsApi.openExternal(url);
      };
      issueSection.append(
        ...kids([
          h('div', { class: 'tr-issue-line' }, [h('span', { class: 'tr-mono' }, [L().issueNumber(r.issue.number)]), st ? badge(`tr-badge-status-${st}`, L().issueStatus[st]) : null, h('span', { class: 'tr-meta' }, [r.issue.last_checked ? L().lastChecked(fmtWhen(r.issue.last_checked)) : L().neverChecked])]),
          link,
          r.issue.last_error ? h('div', { class: 'tr-quiet-error' }, [r.issue.last_error]) : null,
        ])
      );
    } else {
      const box = h('input', { type: 'url', class: 'tr-input tr-mono', placeholder: L().issueUrlPlaceholder, 'aria-label': L().linkIssue });
      const linkErr = h('div', { class: 'tr-field-error', hidden: true });
      const linkBtn = button(L().linkAction, () => void submitLink(), { cls: 'btn btn-primary btn-sm' });
      const submitLink = async (): Promise<void> => {
        const value = box.value.trim();
        if (!value) return;
        setErrorLine(null, linkErr, '');
        linkBtn.disabled = true;
        try {
          const res = await trApi!.linkIssue(r.id, value);
          if (!res.ok) {
            linkBtn.disabled = false;
            setErrorLine(null, linkErr, res.error || L().linkFailed);
            return;
          }
          await reload();
        } catch {
          linkBtn.disabled = false;
          setErrorLine(null, linkErr, L().actionFailed);
        }
      };
      box.onkeydown = (e) => {
        if (e.key === 'Enter') void submitLink();
      };
      issueUrlBox = box;
      issueSection.append(
        h('div', { class: 'tr-meta' }, [L().issueNotLinked]),
        h('div', { class: 'tr-link-row' }, [box, linkBtn]),
        h('div', { class: 'tr-field-hint' }, [L().linkIssueIntro]),
        linkErr
      );
    }
    // Card footer: two equal toggles. Re-clicking undoes (unmarking "submitted" is refused by main
    // while an issue is linked, so that button is disabled once linked).
    const toggle = (on: boolean, offLabel: string, onLabel: string, disabled: boolean, flip: () => Promise<unknown>): HTMLButtonElement => {
      const b = button(on ? onLabel : offLabel, () => {
        b.disabled = true;
        void flip()
          .then(() => reload())
          .catch(() => {
            b.disabled = false;
            toast(L().actionFailed, 'error');
          });
      }, { cls: `tr-toolbar-btn tr-toggle-btn${on ? ' on' : ''}`, disabled });
      b.setAttribute('aria-pressed', String(on));
      return b;
    };
    const submittedOn = r.state === 'submitted';
    issueSection.append(
      h('div', { class: 'tr-field-hint' }, [L().markAvailableDesc]),
      h('div', { class: 'tr-card-footer' }, [
        toggle(submittedOn, L().markSubmitted, L().markedSubmitted, !!r.issue, () => trApi!.markSubmitted(r.id, !submittedOn)),
        toggle(r.marked_available, L().markAvailable, L().markedAvailable, false, () => trApi!.markAvailable(r.id, !r.marked_available)),
      ])
    );

    // History
    const history = h('div', { class: 'tr-section tr-card-history' }, [
      h('span', { class: 'tr-section-title' }, [L().sectionHistory]),
      h('ul', { class: 'tr-history' }, r.history.map((e) => h('li', {}, [`${fmtWhen(e.at)} — ${L().history[e.event] ?? e.event}`]))),
    ]);

    const body = h('div', { class: 'tr-detail-body' }, kids([meta, form, r.extra_context.length ? notes : null, issueSection, history]));
    // A draft set aside by an unsaved close/switch comes back when its request is reopened (toast Undo).
    if (pendingDraft && pendingDraft.id === r.id) {
      applyDraft(pendingDraft.patch);
      pendingDraft = null;
    }
    return [head, unsavedBar, body];
  }

  /**
   * Privacy-friendly auto-link: after a Submit the user usually copies the new issue's URL in the
   * browser. When this window regains focus we read the clipboard ONCE (in main, parsed there) and,
   * if it holds an issue of this repo, pre-fill the URL box and offer a one-click link. Disarmed as
   * soon as the request is linked. Never polled.
   */
  async function onWindowFocus(): Promise<void> {
    const id = clipboardWatch;
    if (!id || closed) return;
    const target = byId(id);
    if (!target || target.issue) {
      clipboardWatch = null;
      return;
    }
    let hit: { number: number; url: string } | null = null;
    try {
      hit = await trApi!.clipboardIssueUrl();
    } catch {
      return;
    }
    if (!hit || clipboardWatch !== id || hit.url === lastSuggestedUrl) return;
    lastSuggestedUrl = hit.url;
    if (activeId === id && issueUrlBox) issueUrlBox.value = hit.url;
    const url = hit.url;
    toast(L().linkSuggest(hit.number, target.proposed_name), 'info', {
      label: L().linkAction,
      onAction: () => {
        void trApi!
          .linkIssue(id, url)
          .then(async (res) => {
            if (!res.ok) return toast(res.error || L().linkFailed, 'error');
            clipboardWatch = null;
            await reload();
          })
          .catch(() => toast(L().actionFailed, 'error'));
      },
    }, TOAST_MS * 3);
  }

  /** Footer "Link Issue" / post-submit: bring the inline URL box into view and focus it. */
  function focusIssueBox(): void {
    if (!issueUrlBox) return;
    issueUrlBox.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
    issueUrlBox.focus({ preventScroll: true });
  }

  // ── Caret menu (footer split button) ────────────────────────────────────────────────────────
  let menu: HTMLElement | null = null;
  function closeMenu(): void {
    menu?.remove();
    menu = null;
    document.removeEventListener('mousedown', onMenuOutside, true);
  }
  function onMenuOutside(e: MouseEvent): void {
    if (menu && !menu.parentElement?.contains(e.target as Node)) closeMenu();
  }
  /** `main` + a caret that opens a small upward menu with the secondary actions. */
  function splitButton(main: HTMLButtonElement, disabled: boolean, items: Array<{ label: string; run: () => void; danger?: boolean }>): HTMLElement {
    const wrap = h('div', { class: 'tr-split' }, [main]);
    const caret = iconButton(ICON_CHEVRON, L().moreActions, () => {
      if (menu) return closeMenu();
      menu = h('div', { class: 'tr-menu', role: 'menu' }, items.map((it) =>
        button(it.label, () => {
          closeMenu();
          it.run();
        }, { cls: `tr-menu-item${it.danger ? ' danger' : ''}` })
      ));
      caret.setAttribute('aria-expanded', 'true');
      wrap.append(menu);
      document.addEventListener('mousedown', onMenuOutside, true);
      (menu.firstElementChild as HTMLElement | null)?.focus();
    }, 'tr-toolbar-btn tr-split-caret');
    caret.setAttribute('aria-haspopup', 'menu');
    caret.setAttribute('aria-expanded', 'false');
    caret.disabled = disabled;
    wrap.append(caret);
    return wrap;
  }

  // ── Sheets (in-modal dialogs) ───────────────────────────────────────────────────────────────
  type Sheet = { el: HTMLElement; close(): void; setError(msg: string): void; setBusy(b: boolean): void };
  let sheet: Sheet | null = null;

  function closeSheet(): void {
    sheet?.close();
  }

  function openSheet(title: string, body: Child[], actions: HTMLButtonElement[], onDismiss?: () => void, footerStart: Child[] = []): Sheet {
    closeSheet();
    const errorEl = h('div', { class: 'tr-sheet-error', hidden: true });
    const card = h('div', { class: 'tr-sheet-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
    const el = h('div', { class: 'tr-sheet' }, [card]);
    let done = false;
    const handle: Sheet = {
      el,
      close: () => {
        if (done) return;
        done = true;
        el.remove();
        for (const c of parked) c.inert = false;
        if (sheet === handle) sheet = null;
        onDismiss?.();
      },
      setError: (msg) => setErrorLine(card, errorEl, msg),
      setBusy: (b) => actions.forEach((a) => (a.disabled = b)),
    };
    const closeBtn = iconButton(ICON_CLOSE, S.common.close, handle.close);
    card.append(
      h('div', { class: 'tr-sheet-header' }, [h('h4', {}, [title]), closeBtn]),
      h('div', { class: 'tr-sheet-body' }, body),
      h('div', { class: 'tr-sheet-footer' }, kids([...footerStart, errorEl, ...actions]))
    );
    attachBackdropClickToClose(el, handle.close);
    // Everything behind the sheet is inert while it is up, so Tab cannot reach the dimmed controls.
    const parked = Array.from(surface.children).filter((c): c is HTMLElement => c instanceof HTMLElement);
    for (const c of parked) c.inert = true;
    surface.append(el);
    sheet = handle;
    queueMicrotask(() => {
      const first = card.querySelector<HTMLElement>('input, textarea, select, button:not(.tr-icon-btn)');
      (first ?? closeBtn).focus({ preventScroll: true });
    });
    return handle;
  }

  /** Cancel / confirm; resolves false on any dismissal. */
  function confirmSheet(title: string, body: Child[], confirmLabel: string): Promise<boolean> {
    return new Promise((resolve) => {
      let answered = false;
      const finish = (v: boolean): void => {
        if (answered) return;
        answered = true;
        resolve(v);
      };
      const cancel = button(S.common.cancel, () => sh.close());
      const ok = button(confirmLabel, () => {
        finish(true);
        sh.close();
      }, { cls: 'btn btn-primary btn-sm' });
      const sh = openSheet(title, body, [cancel, ok], () => finish(false));
    });
  }

  // ── Actions ─────────────────────────────────────────────────────────────────────────────────
  async function reload(): Promise<void> {
    try {
      requests = await trApi!.list();
    } catch {
      toast(L().actionFailed, 'error');
      return;
    }
    if (closed) return;
    if (activeId && !requests.some((r) => r.id === activeId)) {
      activeId = null;
      dirty = false;
    }
    render();
  }

  /** Deep link (new-request toast, pending reminder, Settings query): show `id`, select it, scroll to it. */
  async function focusRequest(id: string): Promise<void> {
    if (!requests.some((r) => r.id === id)) await reload();
    if (closed || !requests.some((r) => r.id === id)) return;
    if (!applyView(requests, view).some((r) => r.id === id)) setView({ ...view, search: '', show: 'all' });
    await setActive(id);
    listEl.querySelector<HTMLElement>('.tr-row.active')?.scrollIntoView({ block: 'nearest' });
  }

  async function refreshStatuses(force: boolean): Promise<void> {
    try {
      const res = await trApi!.refreshStatus(undefined, force);
      if (closed) return;
      if (res.changed.length) toast(L().statusChangedToast(res.changed.length), 'success');
      else if (force) toast(L().refreshNoChanges);
      if (res.errors.length && force) toast(L().refreshErrors(res.errors.length), 'error');
    } catch {
      if (force) toast(L().actionFailed, 'error');
    }
  }

  async function setArchived(ids: string[], archived: boolean): Promise<void> {
    if (ids.length === 0) return;
    if (ids.length > 1 && !(await confirmSheet(archived ? L().confirmArchive(ids.length) : L().confirmUnarchive(ids.length), [], archived ? L().archiveAction : L().unarchive))) return;
    try {
      await trApi!.setArchived(ids, archived);
      selected = new Set();
      await reload();
    } catch {
      toast(L().actionFailed, 'error');
    }
  }

  async function setDismissed(ids: string[], dismissed: boolean): Promise<void> {
    if (ids.length === 0) return;
    if (ids.length > 1 && !(await confirmSheet(dismissed ? L().confirmDismiss(ids.length) : L().confirmRestore(ids.length), [], dismissed ? L().dismiss : L().restore))) return;
    try {
      await trApi!.setDismissed(ids, dismissed);
      selected = new Set();
      await reload();
    } catch {
      toast(L().actionFailed, 'error');
    }
  }

  function openDeleteSheet(ids: string[]): void {
    if (ids.length === 0) return;
    let dontSuggest = false;
    const cancel = button(S.common.cancel, () => sh.close());
    const del = button(S.common.delete, () => {
      sh.close();
      scheduleDelete(ids, dontSuggest);
    }, { cls: 'btn btn-primary btn-sm' });
    const sh = openSheet(
      L().deleteTitle(ids.length),
      [h('p', {}, [L().deleteBody]), checkbox(L().dontSuggestAgain, false, (v) => (dontSuggest = v)), h('p', { class: 'tr-field-hint' }, [L().dontSuggestAgainHint])],
      [cancel, del]
    );
  }

  /** Optimistic delete: hide now, commit to main when the undo window lapses (or the modal closes). */
  function scheduleDelete(ids: string[], dontSuggest: boolean): void {
    const key = ++deleteSeq;
    const entry = { ids, dontSuggest, timer: window.setTimeout(() => commitDelete(key), DELETE_UNDO_MS) };
    pendingDeletes.set(key, entry);
    for (const id of ids) selected.delete(id);
    if (activeId && ids.includes(activeId)) {
      activeId = null;
      dirty = false;
    }
    render();
    toast(L().deletedToast(ids.length), 'info', { label: L().undo, onAction: () => undoDelete(key) }, DELETE_UNDO_MS);
  }

  function commitDelete(key: number): void {
    const entry = pendingDeletes.get(key);
    if (!entry) return;
    pendingDeletes.delete(key);
    window.clearTimeout(entry.timer);
    void trApi!
      .delete(entry.ids, entry.dontSuggest)
      .catch(() => toast(L().actionFailed, 'error'))
      .then(() => (closed ? undefined : reload()));
  }

  function undoDelete(key: number): void {
    const entry = pendingDeletes.get(key);
    if (!entry) return;
    window.clearTimeout(entry.timer);
    pendingDeletes.delete(key);
    render();
  }

  function flushPendingDeletes(): void {
    for (const key of [...pendingDeletes.keys()]) commitDelete(key);
  }

  function openMergeSheet(): void {
    const recs = [...selected].map(byId).filter((r): r is ToolRequestRecord => !!r);
    if (recs.length < 2) {
      toast(L().mergeNeedsTwo);
      return;
    }
    let primary = recs[0]!.id;
    const list = h('div', { class: 'tr-radio-list' }, recs.map((r) =>
      radio('tr-merge-primary', `${r.proposed_name} — ${r.summary}`, r.id === primary, () => (primary = r.id))
    ));
    const cancel = button(S.common.cancel, () => sh.close());
    const ok = button(L().mergeAction, () => {
      sh.setBusy(true);
      void trApi!
        .merge(primary, recs.map((r) => r.id).filter((id) => id !== primary))
        .then(async (merged) => {
          sh.close();
          selected = new Set();
          activeId = merged?.id ?? primary;
          dirty = false;
          toast(L().merged(recs.length), 'success');
          await reload();
        })
        .catch(() => {
          sh.setBusy(false);
          sh.setError(L().actionFailed);
        });
    }, { cls: 'btn btn-primary btn-sm' });
    const sh = openSheet(L().mergeTitle(recs.length), [h('p', {}, [L().mergeIntro]), list], [cancel, ok]);
  }

  /** Agent line helpers — the body's trailing line that starts with the shared marker. */
  function agentLineOf(body: string): string | null {
    const i = body.indexOf(TOOL_REQUEST_ISSUE_AGENT_MARKER);
    if (i < 0) return null;
    const end = body.indexOf('\n', i);
    return body.slice(i, end < 0 ? undefined : end);
  }
  function stripAgentLine(text: string): string {
    const i = text.indexOf(TOOL_REQUEST_ISSUE_AGENT_MARKER);
    if (i < 0) return text;
    const end = text.indexOf('\n', i);
    const start = i > 0 && text[i - 1] === '\n' ? i - 1 : i;
    return text.slice(0, start) + (end < 0 ? '' : text.slice(end));
  }

  type SubmitEdits = { title: string; body: string; include: boolean };

  async function openSubmitSheet(r: ToolRequestRecord, restore?: SubmitEdits): Promise<void> {
    // Agent info is included unless the user unticks it for this request (design §10).
    let include = restore?.include ?? true;
    /** Always the FULL draft (agent line present); the shown body derives from it + `include`. */
    let lastDraft: ToolRequestIssueDraft | null = null;
    let submitted = false;
    const titleEl = h('input', { class: 'tr-input', type: 'text', id: 'trIssueTitle', maxlength: String(TOOL_REQUEST_ISSUE_TITLE_MAX_LENGTH), spellcheck: 'false' });
    const previewEl = h('div', { class: 'tr-md-wrap', 'aria-labelledby': 'trIssueBodyLabel' });
    const rawEl = h('textarea', { class: 'tr-pre', id: 'trIssueBody', hidden: true, spellcheck: 'false' });
    // display:none drops a scroller's offset and the preview's scroll container is rebuilt on every
    // render, so remember each pane's place and put the reader back there after any change.
    const memo = { preview: 0, raw: 0 };
    previewEl.addEventListener('scroll', (e) => void (memo.preview = (e.target as HTMLElement).scrollTop), true);
    rawEl.addEventListener('scroll', () => void (memo.raw = rawEl.scrollTop));
    /** Content-sized like the preview (CSS caps the height); scrollHeight is only meaningful while visible. */
    const fitRaw = (keep = rawEl.scrollTop): void => {
      rawEl.style.height = 'auto';
      rawEl.style.height = `${rawEl.scrollHeight + 2}px`;
      rawEl.scrollTop = keep;
    };
    const renderPreview = (text: string): void => {
      const md = renderIssueMarkdown(text);
      previewEl.replaceChildren(md);
      md.scrollTop = memo.preview;
    };
    /** Submit needs a draft and non-blank text; the service would fall back to the generated text, but silently. */
    const syncOpen = (): void => {
      open.disabled = !lastDraft || !titleEl.value.trim() || !rawEl.value.trim();
    };
    const setBody = (text: string): void => {
      const keep = rawEl.scrollTop;
      rawEl.value = text;
      if (rawEl.hidden) renderPreview(text);
      else fitRaw(keep);
      syncOpen();
    };
    rawEl.addEventListener('input', () => {
      fitRaw();
      syncOpen();
    });
    titleEl.addEventListener('input', syncOpen);
    const tabPreview = button(L().previewTab, () => showBody('preview'), { cls: 'tr-tab on' });
    const tabRaw = button(L().markdownTab, () => showBody('raw'), { cls: 'tr-tab' });
    tabPreview.setAttribute('aria-pressed', 'true');
    tabRaw.setAttribute('aria-pressed', 'false');
    const showBody = (which: 'preview' | 'raw'): void => {
      animateHeight(sh.el.firstElementChild, () => {
        previewEl.hidden = which !== 'preview';
        rawEl.hidden = which !== 'raw';
        if (which === 'preview') renderPreview(rawEl.value);
        else fitRaw(memo.raw);
      });
      tabPreview.classList.toggle('on', which === 'preview');
      tabRaw.classList.toggle('on', which === 'raw');
      tabPreview.setAttribute('aria-pressed', String(which === 'preview'));
      tabRaw.setAttribute('aria-pressed', String(which === 'raw'));
    };
    const bodyTabs = h('div', { class: 'tr-body-tabs' }, [tabPreview, tabRaw]);
    const bodyView = h('div', { class: 'tr-body-view' }, [previewEl, rawEl]);
    const open = button(L().submitRequest, () => {
      sh.setBusy(true);
      void trApi!
        .submit(r.id, include, { title: titleEl.value, body: rawEl.value })
        .then((res) => {
          if (res.error || !res.opened) {
            sh.setBusy(false);
            sh.setError(res.error || L().submitFailed);
            return;
          }
          submitted = true;
          sh.close();
          if (res.copiedBody) toast(L().submitCopiedBody, 'info', undefined, TOAST_MS * 2);
          else toast(L().submitOpened, 'success', undefined, TOAST_MS * 2);
          clipboardWatch = r.id;
          lastSuggestedUrl = null;
          focusIssueBox();
        })
        .catch(() => {
          sh.setBusy(false);
          sh.setError(L().actionFailed);
        });
    }, { cls: 'btn btn-primary' });
    open.disabled = true;
    const loadDraft = async (): Promise<void> => {
      try {
        const d = await trApi!.issueDraft(r.id, true);
        if (!d) {
          sh.setError(L().draftUnavailable);
          return;
        }
        lastDraft = d;
        animateHeight(sh.el.firstElementChild, () => {
          titleEl.value = restore?.title ?? d.title;
          setBody(restore?.body ?? (include ? d.body : stripAgentLine(d.body)));
        });
      } catch {
        sh.setError(L().actionFailed);
      }
    };
    // Splices only the Agent line in or out of whatever the user has typed — synchronous, so a
    // double click cannot race, and it never regenerates over their edits.
    const toggleAgentInfo = (v: boolean): void => {
      include = v;
      const cur = rawEl.value;
      const line = lastDraft ? agentLineOf(lastDraft.body) : null;
      const next = v ? (line && !cur.includes(TOOL_REQUEST_ISSUE_AGENT_MARKER) ? `${cur.trimEnd()}\n${line}` : cur) : stripAgentLine(cur);
      if (next !== cur) animateHeight(sh.el.firstElementChild, () => setBody(next));
    };
    const dirty = (): boolean => {
      if (!lastDraft) return false;
      const expectedBody = include ? lastDraft.body : stripAgentLine(lastDraft.body);
      return titleEl.value !== lastDraft.title || rawEl.value !== expectedBody;
    };
    const sh = openSheet(
      L().submitTitle,
      [
        h('div', { class: 'tr-field' }, [h('label', { for: 'trIssueTitle' }, [L().issueTitleLabel]), titleEl]),
        h('div', { class: 'tr-field tr-field-body' }, [h('div', { class: 'tr-field-head' }, [h('label', { for: 'trIssueBody', id: 'trIssueBodyLabel' }, [L().issueBodyLabel]), bodyTabs]), bodyView]),
      ],
      [open],
      () => {
        // Any dismissal other than a successful Submit: edits are set aside behind an Undo, same as the detail form.
        if (submitted || !dirty()) return;
        const kept: SubmitEdits = { title: titleEl.value, body: rawEl.value, include };
        toast(L().discardedChanges(r.proposed_name), 'info', { label: L().undo, onAction: () => void openSubmitSheet(r, kept) }, TOAST_MS * 2);
      },
      [checkbox(L().includeAgentInfo, include, toggleAgentInfo), h('div', { class: 'tr-sheet-note' }, [L().submitConfirmLine])]
    );
    await loadDraft();
  }

  // ── Toasts ──────────────────────────────────────────────────────────────────────────────────
  function toast(msg: string, tone: 'info' | 'success' | 'error' = 'info', action?: { label: string; onAction: () => void }, ms = TOAST_MS): void {
    const el = h('div', { class: `tr-toast ${tone}`, role: 'status' }, [h('span', {}, [msg])]);
    if (action) {
      const b = button(action.label, () => {
        action.onAction();
        el.remove();
      }, { cls: 'tr-link-btn' });
      el.append(b);
    }
    toastsEl.append(el);
    window.setTimeout(() => el.remove(), ms);
  }

  // ── Lifecycle ───────────────────────────────────────────────────────────────────────────────

  const offChanged = trApi.onChanged(() => void reload());
  const unregister = registerRetranslate(() => {
    surface.setAttribute('aria-label', L().modalAria);
    buildChrome();
    render();
  });

  function close(): void {
    if (closed) return;
    closed = true;
    closeMenu();
    closeSheet();
    window.clearTimeout(searchTimer);
    flushPendingDeletes();
    offChanged();
    unregister();
    detachEsc();
    window.removeEventListener('pagehide', flushPendingDeletes);
    window.removeEventListener('focus', onWindowFocus);
    trap.release();
    closeModalWithOriginMotion(overlay, () => {
      overlay.remove();
      current = null;
    });
  }

  buildChrome();
  render();
  document.body.appendChild(overlay);
  openModalOverlayActiveFromOpener(overlay, opener ?? null);
  const trap = attachModalFocusTrap({ overlay, opener: opener ?? null, initialFocus: searchInput });
  attachBackdropClickToClose(overlay, close);
  // One entry on the shared Escape stack for the whole modal; Escape peels the innermost layer
  // first (caret menu, then an open sheet, then the modal) and never reaches the Settings
  // window-level handler underneath.
  const detachEsc = attachEscToClose(() => {
    if (menu) closeMenu();
    else if (sheet) closeSheet();
    else close();
  });
  // Closing the Settings window inside the undo window must still commit pending deletes.
  window.addEventListener('pagehide', flushPendingDeletes);
  window.addEventListener('focus', onWindowFocus);
  current = { focus: () => searchInput.focus(), select: (id) => void focusRequest(id) };

  void reload().then(async () => {
    if (ctx.focusId) await focusRequest(ctx.focusId);
    return refreshStatuses(false);
  });
}
