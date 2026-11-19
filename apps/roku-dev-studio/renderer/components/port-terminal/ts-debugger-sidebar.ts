/**
 * The Ports window's 9999 tab sidebar: status + Attach/Detach, Pause/Resume/Step, the call stack while
 * paused, and the JS heap meter — for the TypeScript (RSG 2.0) debugger session main holds
 * (ipc/ts-debugger-handlers.ts). The output area beside it (console lines, exceptions, eval results) is
 * the tab's normal console surface; port-terminal.ts feeds it.
 */
import { S } from '@shared/strings/index.js';
import { renderEmpty } from '../../modules/telnet/debug-section-accordion.js';
import { setupSectionAccordion } from '../../modules/telnet/debug-section-accordion.js';
import { showToast } from '../../modules/utils/ui.js';

export type TsDebuggerState = 'disconnected' | 'connecting' | 'attached' | 'paused' | 'error';

export interface TsCallFrame {
  functionName: string;
  url: string;
  line: number;
  column: number;
  /** Developer position from the project's source map, when RDS knows the package's project. */
  original?: { file: string; line: number; column: number; name?: string } | null;
  /** Paused frames only: the evaluate handle, the scope chain and `this` (dead once the app resumes). */
  callFrameId?: string;
  scopeChain?: TsScope[];
  thisObjectId?: string;
}

export interface TsScope {
  /** `local` | `closure` | `global` | `block` | `catch` | `with` | … */
  type: string;
  name?: string;
  objectId?: string;
}

/** One member of a scope or object (`Runtime.getProperties`), flattened by main. */
export interface TsProperty {
  name: string;
  text: string;
  /** RemoteObject type; `accessor` for getter/setter-only members. */
  type: string;
  subtype?: string;
  /** Present on objects/functions: expand with `tsDebuggerVariables`. */
  objectId?: string;
}

export interface TsBreakpoint {
  id: string;
  file: string;
  line: number;
  generated: { line: number; column: number } | null;
  deviceId?: string;
  error?: string;
  condition?: string;
}

export interface TsDebuggerStatusPayload {
  ip?: string;
  state?: TsDebuggerState;
  reason?: 'detached' | 'displaced' | 'app-exited' | 'no-target' | 'error';
  error?: string;
  title?: string;
  pausedReason?: string;
  callFrames?: TsCallFrame[];
  heap?: { usedSize: number; totalSize: number };
  /** Poll cadence main uses for `heap` (Settings → Timing & Network). */
  heapPollMs?: number;
  sourceMap?: string | null;
  breakpoints?: TsBreakpoint[];
  exceptions?: { caught: boolean; uncaught: boolean };
  watches?: string[];
}

export interface TsDebuggerSidebarApi {
  /** The host (desktop) resolves breakpoint positions from its own source map — e.g. a relay device whose
   *  relay-side session reports no map. Hides the "no source map" hint; a failed add still shows its error. */
  hostResolvesSourceMap?: boolean;
  /** Why Attach is unavailable right now (Settings → RSG 2.0 → "Enable TypeScript Debugger" off); undefined = available. */
  attachDisabledReason?: () => string | undefined;
  tsDebuggerAttach: (ip: string) => Promise<unknown>;
  tsDebuggerDetach: (ip: string) => Promise<unknown>;
  tsDebuggerPause: (ip: string) => Promise<unknown>;
  tsDebuggerResume: (ip: string) => Promise<unknown>;
  tsDebuggerStepOver: (ip: string) => Promise<unknown>;
  tsDebuggerStepIn: (ip: string) => Promise<unknown>;
  tsDebuggerStepOut: (ip: string) => Promise<unknown>;
  tsDebuggerSetBreakpoint: (ip: string, file: string, line: number, condition?: string) => Promise<unknown>;
  tsDebuggerRemoveBreakpoint: (ip: string, id: string) => Promise<unknown>;
  /** Frame-scoped while paused (`frameIndex`), else global — drives the Watch section. */
  tsDebuggerEvaluate?: (ip: string, expression: string, frameIndex?: number) => Promise<{ ok?: boolean; success?: boolean; data?: { text: string; error?: string }; error?: string }>;
  /** Members of a paused frame's scope / object handle (Variables panel). */
  tsDebuggerVariables?: (ip: string, objectId: string) => Promise<{ ok?: boolean; success?: boolean; data?: TsProperty[]; error?: string }>;
  tsDebuggerSetExceptionBreakpoints?: (ip: string, caught: boolean, uncaught: boolean) => Promise<unknown>;
  tsDebuggerSetWatches?: (ip: string, watches: string[]) => Promise<unknown>;
  /** Opens the Settings window on a section (the heap footer links to Timing & Network). */
  openSettings?: (section?: string, highlightId?: string) => void;
  /** Hermes heap snapshot → `.heapsnapshot` at a path the user picks (the footer's download button);
   *  `canceled` when they dismiss the dialog. */
  tsDebuggerHeapSnapshot?: (ip: string, dialogTitle?: string) => Promise<{ ok?: boolean; success?: boolean; data?: { path?: string; bytes?: number; canceled?: boolean }; error?: string }>;
  /** Force a garbage collection; resolves to the heap right after (the footer's recycle button). */
  tsDebuggerCollectGarbage?: (ip: string) => Promise<{ ok?: boolean; success?: boolean; data?: { used: number; total: number }; error?: string }>;
}

export interface TsDebuggerSidebarHandle {
  refresh(): void;
  applyStatus(st: TsDebuggerStatusPayload): void;
  applyHeap(h: { usedSize: number; totalSize: number }): void;
  /** True while evaluate can run (attached or paused). */
  canEvaluate(): boolean;
  /** Index of the call-stack frame the user selected, while paused (the host's REPL evaluates there). */
  selectedFrame(): number | undefined;
  dispose(): void;
}

/** The developer's `.tsx` position when decoded (compiled position in the tooltip), else
 *  `/source/compiled/index.js` shortened to `index.js:L:C`. */
function frameLocation(f: TsCallFrame): { short: string; full: string } {
  const file = f.url ? f.url.split('/').pop() || f.url : '';
  const pos = f.line ? `:${f.line}${f.column ? `:${f.column}` : ''}` : '';
  const compiled = `${f.url}${pos}`;
  if (f.original) {
    return { short: `${f.original.file.split('/').pop() || f.original.file}:${f.original.line}`, full: `${f.original.file}:${f.original.line}:${f.original.column} ← ${compiled}` };
  }
  return { short: `${file}${pos}`, full: compiled };
}

export function mountTsDebuggerSidebar(root: HTMLElement, ip: string, api: TsDebuggerSidebarApi): TsDebuggerSidebarHandle {
  const q = <T extends HTMLElement>(sel: string): T | null => root.querySelector<T>(sel);
  const statusText = q<HTMLElement>('[data-tsd-statustext]');
  const statusDot = q<HTMLElement>('[data-tsd-status]');
  const execGroup = q<HTMLElement>('[data-tsd-exec]');
  const attachBtn = q<HTMLButtonElement>('[data-tsd-cmd="attach"]');
  const detachBtn = q<HTMLButtonElement>('[data-tsd-cmd="detach"]');
  const hint = q<HTMLElement>('[data-tsd-hint]');
  const frames = q<HTMLElement>('[data-tsd-frames]');
  const heapValue = q<HTMLElement>('[data-tsd-heap-value]');
  const heapBar = q<HTMLElement>('[data-tsd-heap-bar]');
  const heapHint = q<HTMLElement>('[data-tsd-heap-hint]');
  const snapBtn = q<HTMLButtonElement>('[data-tsd-heap-snapshot]');
  const gcBtn = q<HTMLButtonElement>('[data-tsd-heap-gc]');
  const varsBody = q<HTMLElement>('[data-tsd-variables]');
  const watchBody = q<HTMLElement>('[data-tsd-watches]');
  const watchInput = q<HTMLInputElement>('[data-tsd-watch-input]');
  const watchAdd = q<HTMLButtonElement>('[data-tsd-watch-add]');
  const bpCond = q<HTMLInputElement>('[data-tsd-bp-cond]');
  const excBtn = (k: 'caught' | 'uncaught'): HTMLButtonElement | null => q<HTMLButtonElement>(`[data-tsd-exc="${k}"]`);
  // Call Stack / Breakpoints collapse + resize like the BrightScript pane; Breakpoints is the filler.
  const accordion = setupSectionAccordion({
    root,
    keys: ['callstack', 'breakpoints', 'watch', 'variables'],
    defaults: { callstack: 160, breakpoints: 150, watch: 110, variables: 200 },
    attrs: { section: 'data-tsd-section', header: 'data-tsd-section-header', collapse: 'data-tsd-collapse' },
    notOnControl: (t) => t instanceof HTMLElement && !!t.closest('button, input, select, .tsd-bp-add')
  });
  // The call stack only carries data while paused — folded until then, like the BRS pane.
  let sectionsShowPaused: boolean | null = null;
  const syncSectionsForState = (paused: boolean): void => {
    if (sectionsShowPaused === paused) return;
    sectionsShowPaused = paused;
    accordion.setCollapsed('callstack', !paused);
  };
  const bpList = q<HTMLElement>('[data-tsd-breakpoints]');
  const bpInput = q<HTMLInputElement>('[data-tsd-bp-input]');
  const bpAdd = q<HTMLButtonElement>('[data-tsd-bp-add]');
  const bpHint = q<HTMLElement>('[data-tsd-bp-hint]');
  const cmd = (name: string): HTMLButtonElement | null => q<HTMLButtonElement>(`[data-tsd-cmd="${name}"]`);

  let state: TsDebuggerState = 'disconnected';

  let lastStatus: TsDebuggerStatusPayload = { state: 'disconnected' };
  const run = (fn: () => Promise<unknown>): void => {
    void fn().catch(() => {
      /* the status push reports the outcome */
    });
  };
  const listeners: Array<[HTMLElement, string, EventListener]> = [];
  const on = (el: HTMLElement | null, type: string, fn: EventListener): void => {
    if (!el) return;
    el.addEventListener(type, fn);
    listeners.push([el, type, fn]);
  };
  on(attachBtn, 'click', () => run(() => api.tsDebuggerAttach(ip)));
  on(detachBtn, 'click', () => run(() => api.tsDebuggerDetach(ip)));
  on(cmd('pause'), 'click', () => run(() => api.tsDebuggerPause(ip)));
  on(cmd('resume'), 'click', () => run(() => api.tsDebuggerResume(ip)));
  on(cmd('stepOver'), 'click', () => run(() => api.tsDebuggerStepOver(ip)));
  on(cmd('stepIn'), 'click', () => run(() => api.tsDebuggerStepIn(ip)));
  on(cmd('stepOut'), 'click', () => run(() => api.tsDebuggerStepOut(ip)));
  const addBreakpoint = (): void => {
    const raw = (bpInput?.value ?? '').trim();
    const m = /^(.+?):(\d+)$/.exec(raw);
    if (!m) return;
    const condition = (bpCond?.value ?? '').trim() || undefined;
    if (bpInput) bpInput.value = '';
    if (bpCond) bpCond.value = '';
    run(() => api.tsDebuggerSetBreakpoint(ip, m[1]!, Number(m[2]), condition));
  };
  on(bpAdd, 'click', addBreakpoint);
  on(bpCond, 'keydown', ((e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addBreakpoint();
    }
  }) as EventListener);
  on(excBtn('caught'), 'click', () => {
    if (api.tsDebuggerSetExceptionBreakpoints) run(() => api.tsDebuggerSetExceptionBreakpoints!(ip, !exceptions.caught, exceptions.uncaught));
  });
  on(excBtn('uncaught'), 'click', () => {
    if (api.tsDebuggerSetExceptionBreakpoints) run(() => api.tsDebuggerSetExceptionBreakpoints!(ip, exceptions.caught, !exceptions.uncaught));
  });
  on(watchAdd, 'click', () => addWatch());
  on(watchInput, 'keydown', ((e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addWatch();
    }
  }) as EventListener);
  on(snapBtn, 'click', () => {
    if (!snapBtn || !api.tsDebuggerHeapSnapshot) return;
    snapBtn.disabled = true;
    void api.tsDebuggerHeapSnapshot(ip, S.portTerminal.tsHeapSnapshot).then((r) => {
      if (!(r.ok || r.success) || !r.data) {
        showToast(S.portTerminal.tsHeapSnapshotFailed(r.error || ''), 'error');
        return;
      }
      if (r.data.canceled || !r.data.path) return;
      const name = r.data.path.split('/').pop() || r.data.path;
      showToast(S.portTerminal.tsHeapSnapshotSaved(name, Math.round((r.data.bytes ?? 0) / 1024)), 'success', undefined, null, r.data.path);
    }).catch((e: unknown) => {
      showToast(S.portTerminal.tsHeapSnapshotFailed(e instanceof Error ? e.message : String(e)), 'error');
    }).finally(() => { snapBtn.disabled = !canSnapshot(); });
  });
  on(gcBtn, 'click', () => {
    if (!gcBtn || !api.tsDebuggerCollectGarbage) return;
    gcBtn.disabled = true;
    void api.tsDebuggerCollectGarbage(ip).then((r) => {
      if (!(r.ok || r.success) || !r.data) {
        if (r.error) showToast(r.error, 'error');
        return;
      }
      applyHeap({ usedSize: r.data.used, totalSize: r.data.total });
      showToast(S.devApp.jsGcToast(`${Math.round(r.data.used / 1024)} KB`), 'success');
    }).catch((e: unknown) => {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    }).finally(() => { gcBtn.disabled = !canGc(); });
  });
  const isLive = (): boolean => state === 'attached' || state === 'paused';
  const canSnapshot = (): boolean => !!api.tsDebuggerHeapSnapshot && isLive();
  const canGc = (): boolean => !!api.tsDebuggerCollectGarbage && isLive();
  on(bpInput, 'keydown', ((e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addBreakpoint();
    }
  }) as EventListener);
  on(bpList, 'click', ((e: MouseEvent) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-tsd-bp-remove]');
    if (btn?.dataset.tsdBpRemove) run(() => api.tsDebuggerRemoveBreakpoint(ip, btn.dataset.tsdBpRemove!));
  }) as EventListener);

  function statusLabel(st: TsDebuggerStatusPayload): string {
    switch (st.state) {
      case 'connecting': return S.portTerminal.tsStatusConnecting;
      case 'attached': return S.portTerminal.tsStatusAttached;
      case 'paused': return S.portTerminal.tsStatusPaused;
      case 'error': return st.reason === 'no-target' ? S.portTerminal.tsStatusNoTarget : S.portTerminal.tsStatusError;
      default:
        if (st.reason === 'displaced') return S.portTerminal.tsStatusDisplaced;
        if (st.reason === 'app-exited') return S.portTerminal.tsStatusAppExited;
        return S.portTerminal.tsStatusIdle;
    }
  }

  function hintFor(st: TsDebuggerStatusPayload): string {
    if (st.state === 'attached' || st.state === 'paused' || st.state === 'connecting') return '';
    if (st.reason === 'displaced') return S.portTerminal.tsDisplacedHint;
    if (st.reason === 'app-exited') return S.portTerminal.tsAppExitedHint;
    if (st.state === 'error' && st.reason !== 'no-target' && st.error) return st.error;
    return S.portTerminal.tsAttachHint;
  }

  function renderFrames(list: TsCallFrame[] | undefined, paused: boolean): void {
    if (!frames) return;
    frames.replaceChildren();
    if (!paused || !list || list.length === 0) {
      renderEmpty(frames, S.portTerminal.tsNotPaused);
      return;
    }
    list.forEach((f, i) => {
      const row = document.createElement('div');
      row.className = 'tsd-frame' + (i === 0 ? ' is-top' : '') + (i === selectedFrame ? ' is-selected' : '');
      row.addEventListener('click', () => selectFrame(i));
      const idx = document.createElement('span');
      idx.className = 'tsd-frame-idx';
      idx.textContent = `#${i}`;
      const fn = document.createElement('span');
      fn.className = 'tsd-frame-fn';
      fn.textContent = f.functionName || S.portTerminal.tsAnonymousFn;
      const loc = document.createElement('span');
      loc.className = 'tsd-frame-loc';
      const l = frameLocation(f);
      loc.textContent = l.short;
      loc.title = l.full;
      row.append(idx, fn, loc);
      frames.appendChild(row);
    });
  }

  function renderBreakpoints(list: TsBreakpoint[] | undefined, hasMap: boolean): void {
    if (!bpList) return;
    bpList.replaceChildren();
    const showHint = !hasMap && !api.hostResolvesSourceMap;
    if (bpHint) {
      bpHint.textContent = showHint ? S.portTerminal.tsNoSourceMap : '';
      bpHint.hidden = !showHint;
    }
    for (const bp of list ?? []) {
      const row = document.createElement('div');
      row.className = 'tsd-bp' + (bp.error ? ' is-error' : bp.deviceId ? ' is-armed' : '');
      const mark = document.createElement('span');
      mark.className = 'tsd-bp-mark';
      mark.textContent = bp.error ? '!' : bp.deviceId ? '●' : '○';
      mark.title = bp.error ?? (bp.deviceId ? S.portTerminal.tsBreakpointArmed : S.portTerminal.tsBreakpointPending);
      const label = document.createElement('span');
      label.className = 'tsd-bp-label';
      label.textContent = `${bp.file}:${bp.line}`;
      label.title = bp.generated ? `index.js:${bp.generated.line}:${bp.generated.column}` : bp.error ?? '';
      if (bp.condition) {
        const cond = document.createElement('span');
        cond.className = 'telnet-debug-var-type tsd-bp-cond';
        cond.textContent = ` ${S.portTerminal.tsBreakpointCondition(bp.condition)}`;
        label.appendChild(cond);
      }
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'tsd-bp-remove';
      rm.dataset.tsdBpRemove = bp.id;
      rm.title = S.common.remove;
      rm.setAttribute('aria-label', S.common.remove);
      rm.textContent = '×';
      row.append(mark, label, rm);
      bpList.appendChild(row);
    }
  }

  // ── Variables + Watch ───────────────────────────────────────────────────────────────────────
  let selectedFrame = 0;
  let lastFrames: TsCallFrame[] = [];
  let wasPaused = false;
  /** Bumped at every stop / resume: in-flight fetches from an older stop are dropped (their handles are dead). */
  let stopGen = 0;
  /** Expanded nodes — `scope:<i>` for a scope of the selected frame, `obj:<objectId>` for an object. */
  const expanded = new Set<string>();
  /** objectId → members for the current stop. */
  const propCache = new Map<string, TsProperty[]>();
  const loading = new Set<string>();
  let watches: string[] = [];
  const watchValues = new Map<string, { text: string; error?: string }>();
  let exceptions = { caught: false, uncaught: true };
  const isPaused = (): boolean => state === 'paused';

  /** Open the frame's Local scope (or its first one) the way a fresh stop presents it. */
  function expandLocal(frame: TsCallFrame | undefined): void {
    for (const k of [...expanded]) if (k.startsWith('scope:')) expanded.delete(k);
    const i = frame?.scopeChain?.findIndex((sc) => sc.type === 'local') ?? -1;
    expanded.add(`scope:${i >= 0 ? i : 0}`);
  }

  function resetStop(): void {
    stopGen++;
    expanded.clear();
    propCache.clear();
    loading.clear();
    selectedFrame = 0;
    expandLocal(lastFrames[0]);
  }

  function selectFrame(i: number): void {
    if (i === selectedFrame || !lastFrames[i]) return;
    selectedFrame = i;
    expandLocal(lastFrames[i]);
    renderFrames(lastFrames, isPaused());
    renderVariables();
    void evalWatches();
  }

  function loadProps(objectId: string): void {
    if (propCache.has(objectId) || loading.has(objectId) || !api.tsDebuggerVariables) return;
    loading.add(objectId);
    const gen = stopGen;
    void api.tsDebuggerVariables(ip, objectId)
      .then((r) => { if (gen === stopGen) propCache.set(objectId, (r.ok || r.success) && Array.isArray(r.data) ? r.data : []); })
      .catch(() => { if (gen === stopGen) propCache.set(objectId, []); })
      .finally(() => {
        loading.delete(objectId);
        if (gen === stopGen) renderVariables();
      });
  }

  function note(parent: HTMLElement, text: string, depth: number): void {
    const p = document.createElement('div');
    p.className = 'telnet-debug-row telnet-debug-var-type';
    p.style.paddingLeft = `${depth * 12 + 16}px`;
    p.textContent = text;
    parent.appendChild(p);
  }

  function toggle(key: string): void {
    if (expanded.has(key)) expanded.delete(key);
    else expanded.add(key);
    renderVariables();
  }

  function renderVariables(): void {
    if (!varsBody) return;
    varsBody.replaceChildren();
    if (!isPaused()) { renderEmpty(varsBody, S.portTerminal.tsVarsNotPaused); return; }
    const scopes = lastFrames[selectedFrame]?.scopeChain ?? [];
    if (!scopes.length) { renderEmpty(varsBody, S.debugger.variablesEmpty); return; }
    scopes.forEach((sc, i) => {
      const key = `scope:${i}`;
      const open = expanded.has(key);
      const row = document.createElement('div');
      row.className = 'telnet-debug-row telnet-debug-var-group';
      row.style.cursor = 'pointer';
      const tw = document.createElement('span');
      tw.className = 'telnet-debug-twisty';
      tw.textContent = open ? '▾' : '▸';
      const fn = document.createElement('span');
      fn.className = 'telnet-debug-var-group-fn';
      fn.textContent = S.portTerminal.tsScopeName(sc.type);
      row.append(tw, fn);
      if (sc.name) {
        const loc = document.createElement('span');
        loc.className = 'telnet-debug-var-group-loc';
        loc.textContent = ` ${sc.name}`;
        row.appendChild(loc);
      }
      row.addEventListener('click', () => toggle(key));
      varsBody.appendChild(row);
      if (!open) return;
      if (!sc.objectId) { note(varsBody, S.debugger.variablesEmpty, 0); return; }
      const props = propCache.get(sc.objectId);
      if (!props) { loadProps(sc.objectId); note(varsBody, S.common.loading, 0); return; }
      if (!props.length) { note(varsBody, S.debugger.variablesEmpty, 0); return; }
      for (const p of props) renderProp(varsBody, p, 1);
    });
  }

  function renderProp(parent: HTMLElement, p: TsProperty, depth: number): void {
    const key = `obj:${p.objectId ?? ''}`;
    const container = !!p.objectId;
    const open = container && expanded.has(key);
    const row = document.createElement('div');
    row.className = 'telnet-debug-row';
    row.style.paddingLeft = `${depth * 12 + 4}px`;
    const tw = document.createElement('span');
    tw.className = container ? 'telnet-debug-twisty' : 'telnet-debug-twisty-empty';
    if (container) tw.textContent = open ? '▾' : '▸';
    const name = document.createElement('span');
    name.className = 'telnet-debug-var-name';
    name.textContent = p.name;
    row.append(tw, name);
    const value = p.type === 'accessor' ? S.portTerminal.tsAccessor : p.type === 'string' ? JSON.stringify(p.text) : p.text;
    row.appendChild(document.createTextNode(`: ${value}`));
    if (p.type && p.type !== 'accessor' && p.type !== 'undefined') {
      const t = document.createElement('span');
      t.className = 'telnet-debug-var-type';
      t.textContent = `  (${p.subtype || p.type})`;
      row.appendChild(t);
    }
    if (container) {
      row.style.cursor = 'pointer';
      row.addEventListener('click', () => toggle(key));
    }
    parent.appendChild(row);
    if (!open || !p.objectId) return;
    const kids = propCache.get(p.objectId);
    if (!kids) { loadProps(p.objectId); note(parent, S.common.loading, depth); return; }
    if (!kids.length) { note(parent, S.debugger.variablesEmpty, depth); return; }
    for (const k of kids) renderProp(parent, k, depth + 1);
  }

  function renderWatches(): void {
    if (!watchBody) return;
    watchBody.replaceChildren();
    if (!watches.length) { renderEmpty(watchBody, S.debugger.watchEmpty); return; }
    for (const expr of watches) {
      const row = document.createElement('div');
      row.className = 'telnet-debug-row';
      row.style.paddingLeft = '16px';
      const name = document.createElement('span');
      name.className = 'telnet-debug-watch-expr';
      name.textContent = expr;
      row.appendChild(name);
      const v = watchValues.get(expr);
      const val = document.createElement('span');
      if (!v || v.error) {
        val.className = 'telnet-debug-var-type';
        val.textContent = `: ${v?.error || S.debugger.watchUnavailable}`;
      } else {
        val.textContent = `: ${v.text}`;
      }
      row.appendChild(val);
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'telnet-debug-watch-remove';
      rm.title = S.debugger.removeWatch;
      rm.setAttribute('aria-label', S.debugger.removeWatch);
      rm.textContent = '×';
      rm.addEventListener('click', (e) => {
        e.stopPropagation();
        setWatches(watches.filter((w) => w !== expr));
      });
      row.appendChild(rm);
      watchBody.appendChild(row);
    }
  }

  /** The list lives in main (shared by every window); the status push re-renders. */
  function setWatches(next: string[]): void {
    if (api.tsDebuggerSetWatches) run(() => api.tsDebuggerSetWatches!(ip, next));
  }

  function addWatch(): void {
    const expr = (watchInput?.value ?? '').trim();
    if (!expr) return;
    if (watchInput) watchInput.value = '';
    if (!watches.includes(expr)) setWatches([...watches, expr]);
  }

  let evalSeq = 0;
  async function evalWatches(): Promise<void> {
    if (!api.tsDebuggerEvaluate || !watches.length || !(state === 'attached' || state === 'paused')) return;
    const seq = ++evalSeq;
    const frame = isPaused() ? selectedFrame : undefined;
    for (const expr of watches) {
      try {
        const r = await api.tsDebuggerEvaluate(ip, expr, frame);
        if (seq !== evalSeq) return;
        watchValues.set(expr, (r.ok || r.success) && r.data ? { text: r.data.text, ...(r.data.error ? { error: r.data.error } : {}) } : { text: '', error: r.error || S.debugger.watchUnavailable });
      } catch (e) {
        if (seq !== evalSeq) return;
        watchValues.set(expr, { text: '', error: e instanceof Error ? e.message : String(e) });
      }
    }
    renderWatches();
  }

  function syncExcChips(): void {
    for (const k of ['caught', 'uncaught'] as const) {
      const b = excBtn(k);
      if (!b) continue;
      b.setAttribute('aria-pressed', String(exceptions[k]));
      b.disabled = !api.tsDebuggerSetExceptionBreakpoints;
    }
  }

  function applyStatus(st: TsDebuggerStatusPayload): void {
    lastStatus = st;
    state = st.state ?? 'disconnected';
    const live = state === 'attached' || state === 'paused';
    const unavailable = live ? undefined : api.attachDisabledReason?.();
    lastFrames = st.callFrames ?? [];
    if (isPaused() !== wasPaused) {
      wasPaused = isPaused();
      resetStop();
    }
    if (st.exceptions) exceptions = { ...st.exceptions };
    syncExcChips();
    if (st.watches) {
      watches = [...st.watches];
      for (const k of [...watchValues.keys()]) if (!watches.includes(k)) watchValues.delete(k);
    }
    if (statusText) statusText.textContent = statusLabel(st);
    if (statusDot) {
      statusDot.className = 'telnet-debug-statusdot motion-keep tsd-dot';
      statusDot.classList.add(
        state === 'paused' ? 'tsd-dot--paused' : live ? 'tsd-dot--attached' : state === 'connecting' ? 'tsd-dot--connecting' : state === 'error' ? 'tsd-dot--error' : 'tsd-dot--idle'
      );
    }
    if (execGroup) execGroup.hidden = !live;
    if (attachBtn) {
      attachBtn.hidden = live;
      attachBtn.disabled = state === 'connecting' || !!unavailable;
    }
    if (detachBtn) detachBtn.hidden = !live;
    const paused = state === 'paused';
    const pauseBtn = cmd('pause');
    const resumeBtn = cmd('resume');
    if (pauseBtn) pauseBtn.disabled = paused;
    if (resumeBtn) resumeBtn.disabled = !paused;
    for (const n of ['stepOver', 'stepIn', 'stepOut']) {
      const b = cmd(n);
      if (b) b.disabled = !paused;
    }
    if (hint) hint.textContent = unavailable || hintFor(st);
    if (snapBtn) { snapBtn.hidden = !api.tsDebuggerHeapSnapshot; snapBtn.disabled = !canSnapshot(); }
    if (gcBtn) { gcBtn.hidden = !api.tsDebuggerCollectGarbage; gcBtn.disabled = !canGc(); }
    renderFrames(st.callFrames, paused);
    renderBreakpoints(st.breakpoints, !!st.sourceMap);
    renderVariables();
    renderWatches();
    void evalWatches();
    if (st.heap) applyHeap(st.heap);
    syncSectionsForState(paused);
    if (heapHint && typeof st.heapPollMs === 'number' && st.heapPollMs > 0) renderHeapHint(Math.round(st.heapPollMs / 100) / 10);
  }

  /** "Polled every 2 s · Timing & Network" — the link opens Settings on that section. */
  function renderHeapHint(seconds: number): void {
    if (!heapHint) return;
    heapHint.replaceChildren(document.createTextNode(`${S.portTerminal.tsHeapPolled(seconds)} · `));
    if (api.openSettings) {
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'tsd-heap-link';
      link.textContent = S.portTerminal.tsHeapSettingsLink;
      link.title = S.portTerminal.tsHeapSettingsTitle;
      link.addEventListener('click', () => api.openSettings?.('rsg', 'timingRow-TS_DEBUGGER_HEAP_POLL_MS'));
      heapHint.appendChild(link);
    } else {
      heapHint.appendChild(document.createTextNode(S.portTerminal.tsHeapSettingsLink));
    }
  }

  function applyHeap(h: { usedSize: number; totalSize: number }): void {
    const usedKb = Math.round(h.usedSize / 1024);
    const totalKb = Math.round(h.totalSize / 1024);
    if (heapValue) heapValue.textContent = S.portTerminal.tsHeapValue(usedKb, totalKb);
    if (heapBar) heapBar.style.width = h.totalSize > 0 ? `${Math.min(100, Math.round((h.usedSize / h.totalSize) * 100))}%` : '0%';
  }

  applyStatus({ state: 'disconnected' });
  return {
    applyStatus,
    /** Re-apply the last status (the host's attach-availability changed, not the session). */
    refresh: () => applyStatus(lastStatus),
    applyHeap,
    canEvaluate: () => state === 'attached' || state === 'paused',
    selectedFrame: () => (isPaused() ? selectedFrame : undefined),
    dispose: () => {
      for (const [el, type, fn] of listeners) el.removeEventListener(type, fn);
      accordion.dispose();
    }
  };
}
