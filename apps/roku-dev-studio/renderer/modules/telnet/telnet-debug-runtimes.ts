/**
 * Runtime tabs at the top of the Console's debug sidebar: BrightScript (8081, telnet-debug-sidebar.ts) and,
 * while the dev app is RSG 2.0, TypeScript (9999, the Ports window's ts-debugger-sidebar.ts mounted on the
 * same sidebar). This module owns what the two modules don't: which pane shows, the two enable switches
 * (the SAME per-device flags as the Dev App card's BRS / TS knobs — device-debugger-flag.ts), the TS pane's
 * feed from main's session pushes, and the "other runtime stopped" attention (tab pulse; the toast is the
 * window-level stop alert in app.ts, which reads `panel.dataset.debugActiveRuntime` to decide).
 *
 * Markup lives in index.html (`[data-debug-runtimes]`, `[data-debug-rt-pane]`); the BRS tab holds the
 * `[data-debug-status*]` hooks the BRS module writes, the TS tab the `[data-tsd-status*]` ones.
 */
import { S } from '@shared/strings/index.js';
import { debugEventTargetsDevice } from '@shared/ipc/debug-telnet-connection-id.js';
import { titleWhenTruncated } from '../utils/dom.js';
import {
  DEBUGGER_ENABLED_CHANGED_EVENT,
  TS_DEBUGGER_ENABLED_CHANGED_EVENT,
  isPanelDebuggerEnabled,
  isPanelTsDebuggerEnabled,
  setPanelDebuggerEnabled,
  setPanelTsDebuggerEnabled
} from '../utils/device-debugger-flag.js';
import { RSG_APP_CHANGED_EVENT, getPanelRsgApp, isPanelTsAppRunning } from '../utils/device-rsg-app.js';
import { baseName, distName, linkRsgProject } from '../utils/rsg-project-link.js';
import { isRsgProjectLinkingEnabled, isRsgTsDebuggerEnabled, onRsgTsDebuggerChanged } from '../utils/rsg-switches.js';
import {
  mountTsDebuggerSidebar,
  type TsCallFrame,
  type TsDebuggerSidebarApi,
  type TsDebuggerStatusPayload,
  type TsProperty
} from '../../components/port-terminal/ts-debugger-sidebar.js';
import type { DebugSidebarHandle } from './telnet-debug-sidebar.js';

export type DebugRuntime = 'brs' | 'ts';

/** Dispatched on a device tab panel (detail `{ runtime }`) to open the sidebar on that runtime's tab —
 *  the cross-tab stop alert in app.ts uses it after it lands on the Console. */
export const DEBUG_RUNTIME_FOCUS_EVENT = 'debug-runtime-focus';

export interface DebugRuntimesHandle {
  activeRuntime: () => DebugRuntime;
  /** TS eval for the Console's REPL bar: the TS tab shows and its session is attached or paused. */
  tsCanEvaluate: () => boolean;
  tsEvaluate: (expression: string) => Promise<{ text: string; error?: string }>;
  /** Attach the TS session through this device's route (local controller, or the relay for a relay device). */
  tsAttach: () => Promise<unknown>;
  /** Fires when the active tab or the TS session state changes (the REPL bar re-syncs on it). */
  onChange: (cb: () => void) => () => void;
  dispose: () => void;
}

interface RuntimesOpts {
  /** False when there is no route to the device's 9999 inspector, so the TypeScript tab never shows.
   *  Local devices dial it directly; RCE tunnels it through the ports bridge; a relay device only when
   *  its server advertises the `tsDebugger` capability (then the session runs on the relay — see below). */
  tsSupported?: boolean;
  /** Serial for the attach (session records are keyed by it when known). */
  serial?: () => string | undefined;
  /** Relay device: route every TS action to the relay's /ts-debugger/* instead of the local 9999 path. */
  isRemote?: boolean;
  serverUrl?: string | null;
}

type Unsub = () => void;
type Envelope<T> = { ok?: boolean; success?: boolean; data?: T; error?: string };
interface TsBridge extends Omit<TsDebuggerSidebarApi, 'tsDebuggerAttach'> {
  tsDebuggerAttach: (ip: string, serial?: string) => Promise<unknown>;
  tsDebuggerStatus: (ip: string) => Promise<Envelope<TsDebuggerStatusPayload>>;
  remoteTsDebuggerStatus?: (serverUrl: string, ip: string) => Promise<Envelope<TsDebuggerStatusPayload>>;
  tsDebuggerEvaluate: (ip: string, expression: string, frameIndex?: number) => Promise<Envelope<{ text: string; error?: string }>>;
  onTsDebuggerState: (cb: (p: TsDebuggerStatusPayload) => void) => Unsub;
  onTsDebuggerException: (cb: (p: { ip?: string; text?: string; description?: string; frames?: TsCallFrame[] }) => void) => Unsub;
  onTsDebuggerHeap: (cb: (p: { ip?: string; usedSize?: number; totalSize?: number }) => void) => Unsub;
  openSettings?: (section?: string, highlightId?: string) => void;
  // Remote (RDS Relay) variants — the session runs on the relay, main proxies these.
  remoteTsDebuggerAttach?: (serverUrl: string, ip: string, serial?: string) => Promise<unknown>;
  remoteTsDebuggerDetach?: (serverUrl: string, ip: string) => Promise<unknown>;
  remoteTsDebuggerPause?: (serverUrl: string, ip: string) => Promise<unknown>;
  remoteTsDebuggerResume?: (serverUrl: string, ip: string) => Promise<unknown>;
  remoteTsDebuggerStepOver?: (serverUrl: string, ip: string) => Promise<unknown>;
  remoteTsDebuggerStepIn?: (serverUrl: string, ip: string) => Promise<unknown>;
  remoteTsDebuggerStepOut?: (serverUrl: string, ip: string) => Promise<unknown>;
  remoteTsDebuggerSetBreakpoint?: (serverUrl: string, ip: string, file: string, line: number, condition?: string) => Promise<unknown>;
  remoteTsDebuggerRemoveBreakpoint?: (serverUrl: string, ip: string, id: string) => Promise<unknown>;
  remoteTsDebuggerEvaluate?: (serverUrl: string, ip: string, expression: string, frameIndex?: number) => Promise<Envelope<{ text: string; error?: string }>>;
  remoteTsDebuggerVariables?: (serverUrl: string, ip: string, objectId: string) => Promise<Envelope<TsProperty[]>>;
  remoteTsDebuggerSetExceptionBreakpoints?: (serverUrl: string, ip: string, caught: boolean, uncaught: boolean) => Promise<unknown>;
  remoteTsDebuggerSetWatches?: (serverUrl: string, ip: string, watches: string[]) => Promise<unknown>;
  remoteTsDebuggerCollectGarbage?: (serverUrl: string, ip: string) => Promise<Envelope<{ used: number; total: number }>>;
  remoteTsDebuggerHeapSnapshot?: (serverUrl: string, ip: string, dialogTitle?: string) => Promise<{ ok?: boolean; success?: boolean; data?: { path?: string; bytes?: number; canceled?: boolean }; error?: string }>;
}

const NOOP: DebugRuntimesHandle = {
  activeRuntime: () => 'brs',
  tsCanEvaluate: () => false,
  tsEvaluate: async () => ({ text: '', error: S.portTerminal.tsEvalUnavailable }),
  tsAttach: async () => undefined,
  onChange: () => () => undefined,
  dispose: () => undefined
};

export function setupTelnetDebugRuntimes(
  panel: HTMLElement,
  ip: string,
  brs: DebugSidebarHandle,
  opts: RuntimesOpts = {}
): DebugRuntimesHandle {
  const sidebar = panel.querySelector<HTMLElement>('[data-telnet-debug-sidebar]');
  const strip = panel.querySelector<HTMLElement>('[data-debug-runtimes]');
  const roku = (window as unknown as { roku?: Partial<TsBridge> }).roku;
  if (!sidebar || !strip || !roku) return NOOP;

  const tabEl = (r: DebugRuntime): HTMLElement | null => strip.querySelector<HTMLElement>(`[data-debug-rt-tab="${r}"]`);
  const paneEl = (r: DebugRuntime): HTMLElement | null => sidebar.querySelector<HTMLElement>(`[data-debug-rt-pane="${r}"]`);
  const switchEl = (r: DebugRuntime): HTMLInputElement | null => strip.querySelector<HTMLInputElement>(`[data-debug-rt-switch="${r}"]`);
  const offEl = (r: DebugRuntime): HTMLElement | null => sidebar.querySelector<HTMLElement>(`[data-debug-rt-off="${r}"]`);
  const exceptionEl = sidebar.querySelector<HTMLElement>('[data-debug-ts-exception]');

  // Badge + port hover: fixed catalog templates, the one case data-tip-html is meant for.
  strip.querySelector('[data-debug-rt-id="brs"]')?.setAttribute('data-tip-html', S.debugger.runtimeBrsTipHtml);
  strip.querySelector('[data-debug-rt-id="ts"]')?.setAttribute('data-tip-html', S.debugger.runtimeTsTipHtml);

  const disposers: Unsub[] = [];
  const on = (el: EventTarget | null, type: string, fn: EventListener): void => {
    if (!el) return;
    el.addEventListener(type, fn);
    disposers.push(() => el.removeEventListener(type, fn));
  };
  const changeListeners = new Set<() => void>();
  const notify = (): void => { for (const cb of changeListeners) cb(); };

  // --- TS session view --------------------------------------------------------------------------
  let tsState: TsDebuggerStatusPayload = { state: 'disconnected' };
  const tsLive = (): boolean => tsState.state === 'attached' || tsState.state === 'paused';
  // A relay device's TS session runs on the relay: route every action to its proxied remote method
  // (serverUrl-prefixed); a local/RCE device uses the in-process local method.
  const sv = opts.isRemote && opts.serverUrl ? opts.serverUrl : null;
  const tsApi: TsDebuggerSidebarApi = {
    hostResolvesSourceMap: !!sv, // the relay has no project map; main pre-resolves from the desktop's record
    tsDebuggerAttach: (i) => sv ? (roku.remoteTsDebuggerAttach?.(sv, i, opts.serial?.()) ?? Promise.resolve()) : (roku.tsDebuggerAttach ? roku.tsDebuggerAttach(i, opts.serial?.()) : Promise.resolve()),
    tsDebuggerDetach: (i) => (sv ? roku.remoteTsDebuggerDetach?.(sv, i) : roku.tsDebuggerDetach?.(i)) ?? Promise.resolve(),
    tsDebuggerPause: (i) => (sv ? roku.remoteTsDebuggerPause?.(sv, i) : roku.tsDebuggerPause?.(i)) ?? Promise.resolve(),
    tsDebuggerResume: (i) => (sv ? roku.remoteTsDebuggerResume?.(sv, i) : roku.tsDebuggerResume?.(i)) ?? Promise.resolve(),
    tsDebuggerStepOver: (i) => (sv ? roku.remoteTsDebuggerStepOver?.(sv, i) : roku.tsDebuggerStepOver?.(i)) ?? Promise.resolve(),
    tsDebuggerStepIn: (i) => (sv ? roku.remoteTsDebuggerStepIn?.(sv, i) : roku.tsDebuggerStepIn?.(i)) ?? Promise.resolve(),
    tsDebuggerStepOut: (i) => (sv ? roku.remoteTsDebuggerStepOut?.(sv, i) : roku.tsDebuggerStepOut?.(i)) ?? Promise.resolve(),
    tsDebuggerSetBreakpoint: (i, f, l, c) => (sv ? roku.remoteTsDebuggerSetBreakpoint?.(sv, i, f, l, c) : roku.tsDebuggerSetBreakpoint?.(i, f, l, c)) ?? Promise.resolve(),
    tsDebuggerRemoveBreakpoint: (i, id) => (sv ? roku.remoteTsDebuggerRemoveBreakpoint?.(sv, i, id) : roku.tsDebuggerRemoveBreakpoint?.(i, id)) ?? Promise.resolve(),
    tsDebuggerEvaluate: sv
      ? (roku.remoteTsDebuggerEvaluate ? (i, e, fr) => roku.remoteTsDebuggerEvaluate!(sv, i, e, fr) : undefined)
      : (roku.tsDebuggerEvaluate ? (i, e, fr) => roku.tsDebuggerEvaluate!(i, e, fr) : undefined),
    tsDebuggerVariables: sv
      ? (roku.remoteTsDebuggerVariables ? (i, o) => roku.remoteTsDebuggerVariables!(sv, i, o) : undefined)
      : (roku.tsDebuggerVariables ? (i, o) => roku.tsDebuggerVariables!(i, o) : undefined),
    tsDebuggerSetExceptionBreakpoints: sv
      ? (roku.remoteTsDebuggerSetExceptionBreakpoints ? (i, c, u) => roku.remoteTsDebuggerSetExceptionBreakpoints!(sv, i, c, u) : undefined)
      : (roku.tsDebuggerSetExceptionBreakpoints ? (i, c, u) => roku.tsDebuggerSetExceptionBreakpoints!(i, c, u) : undefined),
    tsDebuggerSetWatches: sv
      ? (roku.remoteTsDebuggerSetWatches ? (i, w) => roku.remoteTsDebuggerSetWatches!(sv, i, w) : undefined)
      : (roku.tsDebuggerSetWatches ? (i, w) => roku.tsDebuggerSetWatches!(i, w) : undefined),
    attachDisabledReason: () => (isRsgTsDebuggerEnabled() ? undefined : S.debugger.runtimeTsMasterOffHint),
    openSettings: (section, highlightId) => roku.openSettings?.(section, highlightId),
    tsDebuggerHeapSnapshot: sv
      ? (roku.remoteTsDebuggerHeapSnapshot ? (i, title) => roku.remoteTsDebuggerHeapSnapshot!(sv, i, title) : undefined)
      : (roku.tsDebuggerHeapSnapshot ? (i, title) => roku.tsDebuggerHeapSnapshot!(i, title) : undefined),
    tsDebuggerCollectGarbage: sv
      ? (roku.remoteTsDebuggerCollectGarbage ? (i) => roku.remoteTsDebuggerCollectGarbage!(sv, i) : undefined)
      : (roku.tsDebuggerCollectGarbage ? (i) => roku.tsDebuggerCollectGarbage!(i) : undefined)
  };
  const tsd = mountTsDebuggerSidebar(sidebar, ip, tsApi);
  disposers.push(() => tsd.dispose());
  // Source-map row under the TypeScript toolbar: what the device's project record holds, and the same link flow as
  // the Dev App card's project line, both under Settings → RSG 2.0 → "Link Project Folders" (the panel re-announces
  // on a flip). The Breakpoints hint about a missing map hides while this row shows (CSS, index.html), so the pane
  // says it once.
  const srcRow = sidebar.querySelector<HTMLElement>('[data-tsd-src-row]');
  const srcText = sidebar.querySelector<HTMLElement>('[data-tsd-src-text]');
  const srcBtn = sidebar.querySelector<HTMLButtonElement>('[data-tsd-src-btn]');
  const syncSrcRow = (): void => {
    if (!srcRow || !srcText || !srcBtn) return;
    srcRow.hidden = !isRsgProjectLinkingEnabled();
    if (srcRow.hidden) return;
    const info = getPanelRsgApp(panel);
    const root = info?.projectRoot;
    // A build dir on record without a project (Try Demo App's bundled map, an install picked from inside a dist folder)
    // decodes frames and binds breakpoints just the same — only Rebuild & Install needs the link.
    const mapOnly = !root && !!info?.bundleDir;
    srcRow.classList.toggle('is-unlinked', !root && !mapOnly);
    srcText.textContent = root
      ? info?.bundleDir
        ? S.portTerminal.tsSrcLinked(baseName(root), distName(info.bundleDir))
        : S.portTerminal.tsSrcLinkedNoBuild(baseName(root))
      : mapOnly
        ? S.portTerminal.tsSrcMapOnly(distName(info.bundleDir as string))
        : S.portTerminal.tsSrcNoMap;
    srcText.title = root ?? info?.bundleDir ?? '';
    srcBtn.textContent = root ? S.portTerminal.tsSrcChangeBtn : S.portTerminal.tsSrcLinkBtn;
  };
  on(srcBtn, 'click', () => {
    void linkRsgProject(panel, ip, opts.serial?.());
  });
  on(panel, RSG_APP_CHANGED_EVENT, syncSrcRow);
  syncSrcRow();
  const forMe = (p: { ip?: string; isRemote?: boolean; serverUrl?: string | null }): boolean =>
    debugEventTargetsDevice(p, { ip, isRemote: opts.isRemote, serverUrl: opts.serverUrl });
  const showException = (message: string): void => {
    if (!exceptionEl) return;
    exceptionEl.textContent = S.debugger.tsExceptionPaused(message);
    exceptionEl.hidden = false;
  };
  const hideException = (): void => {
    if (exceptionEl) exceptionEl.hidden = true;
  };

  // --- tabs ---------------------------------------------------------------------------------------
  let active: DebugRuntime = 'brs';
  const clearAttn = (r: DebugRuntime): void => tabEl(r)?.classList.remove('is-attn');
  const setActive = (r: DebugRuntime, why = 'click'): void => {
    if (r === 'ts' && tabEl('ts')?.hidden) r = 'brs';
    active = r;
    strip.dataset.debugRtWhy = why; // last reason the tab changed — read by the live harness, not the UI
    panel.dataset.debugActiveRuntime = r; // app.ts's stop alert: no toast when the halted runtime is the tab on screen
    for (const k of ['brs', 'ts'] as const) {
      const isIt = k === r;
      tabEl(k)?.classList.toggle('is-active', isIt);
      tabEl(k)?.setAttribute('aria-selected', String(isIt));
      const pane = paneEl(k);
      if (pane) pane.hidden = !isIt;
    }
    clearAttn(r);
    notify();
  };
  on(strip, 'click', ((e: MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('.telnet-debug-rt-switch')) return; // the switch is its own control
    const tab = t.closest<HTMLElement>('[data-debug-rt-tab]');
    if (tab?.dataset.debugRtTab) setActive(tab.dataset.debugRtTab as DebugRuntime);
  }) as EventListener);
  on(strip, 'keydown', ((e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-debug-rt-tab]');
    if (!tab || (e.target as HTMLElement).closest('.telnet-debug-rt-switch')) return;
    e.preventDefault();
    if (tab.dataset.debugRtTab) setActive(tab.dataset.debugRtTab as DebugRuntime);
  }) as EventListener);

  // --- enable switches (shared flags; the Dev App card's knobs follow the same events) -----------
  const syncSwitch = (r: DebugRuntime): void => {
    // Settings → RSG 2.0 → "Enable TypeScript Debugger" sits above the per-device TS switch: off, the switch is
    // disabled and the pane's off-notice names the setting instead of the knob.
    const master = r === 'brs' || isRsgTsDebuggerEnabled();
    const enabled = master && (r === 'brs' ? isPanelDebuggerEnabled(panel) : isPanelTsDebuggerEnabled(panel));
    const live = r === 'brs' ? brs.isAttached() : tsLive();
    const sw = switchEl(r);
    if (sw) {
      sw.checked = enabled;
      sw.disabled = !master;
    }
    tabEl(r)?.classList.toggle('is-off', !enabled && !live);
    const off = offEl(r);
    if (off) {
      off.hidden = enabled || live;
      if (r === 'ts') off.textContent = master ? S.debugger.runtimeTsOffHint : S.debugger.runtimeTsMasterOffHint;
    }
  };
  for (const r of ['brs', 'ts'] as const) {
    on(switchEl(r), 'change', (() => {
      const sw = switchEl(r);
      if (!sw) return;
      const want = sw.checked;
      const write = r === 'brs' ? setPanelDebuggerEnabled(panel, want) : setPanelTsDebuggerEnabled(panel, want);
      void write.catch(() => { sw.checked = !want; });
      syncSwitch(r);
    }) as EventListener);
  }
  on(panel, DEBUGGER_ENABLED_CHANGED_EVENT, () => syncSwitch('brs'));
  on(panel, TS_DEBUGGER_ENABLED_CHANGED_EVENT, () => {
    syncSwitch('ts');
    // Turning TS on is a request to see it: open the sidebar and show the tab unless BRS is mid-session.
    if (isPanelTsDebuggerEnabled(panel) && !tabEl('ts')?.hidden) {
      brs.expand();
      if (!brs.isAttached()) setActive('ts', 'ts-enabled');
    }
  });

  disposers.push(onRsgTsDebuggerChanged(() => {
    syncSwitch('ts');
    tsd.refresh();
  }));

  // --- TS tab only for an RSG 2.0 dev app (installed record or a Hermes inspector answering) ------
  const tsAvailable = (): boolean => opts.tsSupported !== false && (!!getPanelRsgApp(panel) || isPanelTsAppRunning(panel));
  const syncTsTab = (): void => {
    const tab = tabEl('ts');
    if (!tab) return;
    const show = tsAvailable();
    tab.hidden = !show;
    if (!show && active === 'ts') setActive('brs', 'ts-hidden');
    if (show) syncSwitch('ts');
  };
  // Auto Connect → TS for an app RDS did not launch (ECP, the remote, an IDE): the dev-app poll notices the
  // inspector answering; attach once per app start — never on every poll, so an IDE that took the single-client
  // port is not fought for it.
  let tsWasRunning = isPanelTsAppRunning(panel);
  on(panel, RSG_APP_CHANGED_EVENT, () => {
    syncTsTab();
    const running = isPanelTsAppRunning(panel);
    if (running && !tsWasRunning && opts.tsSupported !== false && isRsgTsDebuggerEnabled() && isPanelTsDebuggerEnabled(panel) && !tsLive()) {
      void tsApi.tsDebuggerAttach(ip).catch(() => { /* the status push reports the outcome */ });
    }
    tsWasRunning = running;
  });
  // The eval bar follows the sidebar: JavaScript eval only while the TS pane is actually showing.
  const sidebarObserver = new MutationObserver(() => notify());
  sidebarObserver.observe(sidebar, { attributes: true, attributeFilter: ['hidden'] });
  disposers.push(() => sidebarObserver.disconnect());

  // --- attention: the OTHER runtime halted ----------------------------------------------------------
  // The tab pulses until opened. The toast is app.ts's stop alert (one rule for every "not looking at it"
  // case: other device tab, other section, unfocused window, or the other runtime's tab — it reads
  // panel.dataset.debugActiveRuntime); its click lands here through DEBUG_RUNTIME_FOCUS_EVENT.
  const focusRuntime = (r: DebugRuntime): void => {
    brs.expand();
    setActive(r, 'focus');
  };
  const onBrsStopped = (): void => {
    brs.expand();
    if (active === 'brs') return;
    if (!tsLive()) { setActive('brs', 'brs-stopped'); return; } // nothing to leave behind on the TS tab
    tabEl('brs')?.classList.add('is-attn');
  };
  const onTsPaused = (): void => {
    brs.expand();
    if (active === 'ts') return;
    if (!brs.isAttached()) { setActive('ts', 'ts-paused'); return; }
    tabEl('ts')?.classList.add('is-attn');
  };
  // The BRS module announces "stopped" to its REPL subscribers on every control refresh — that is
  // its state feed. Seed from the current state so a late-joining view doesn't fire on mount.
  const HALT_SETTLE_MS = 250; // an attach-time "all threads stopped" / inspector wait resumes within this
  let brsStopped = brs.repl.isStopped();
  let brsHaltTimer: ReturnType<typeof setTimeout> | undefined;
  disposers.push(brs.repl.onAvailabilityChange((stopped) => {
    if (stopped && !brsStopped) {
      clearTimeout(brsHaltTimer);
      brsHaltTimer = setTimeout(() => { if (brs.repl.isStopped()) onBrsStopped(); }, HALT_SETTLE_MS);
    }
    if (!stopped) clearAttn('brs');
    brsStopped = stopped;
    syncSwitch('brs');
  }));
  disposers.push(() => clearTimeout(brsHaltTimer));
  on(panel, DEBUG_RUNTIME_FOCUS_EVENT, ((e: CustomEvent<{ runtime?: DebugRuntime }>) => {
    focusRuntime(e.detail?.runtime === 'ts' ? 'ts' : 'brs');
  }) as EventListener);

  // --- main's TS session pushes ------------------------------------------------------------------------
  let tsHaltTimer: ReturnType<typeof setTimeout> | undefined;
  disposers.push(() => clearTimeout(tsHaltTimer));
  const applyTs = (p: TsDebuggerStatusPayload): void => {
    const prev = tsState.state;
    tsState = p;
    tsd.applyStatus(p);
    if (p.state !== 'paused') hideException();
    if (p.state === 'paused' && prev !== 'paused') {
      clearTimeout(tsHaltTimer);
      tsHaltTimer = setTimeout(() => { if (tsState.state === 'paused') onTsPaused(); }, HALT_SETTLE_MS);
    }
    if (prev === 'paused' && p.state !== 'paused') clearAttn('ts');
    syncSwitch('ts');
    notify();
  };
  if (roku.onTsDebuggerState) {
    disposers.push(roku.onTsDebuggerState((p) => {
      if (!forMe(p) || typeof p.state !== 'string') return;
      applyTs(p);
    }));
  }
  if (roku.onTsDebuggerException) {
    disposers.push(roku.onTsDebuggerException((p) => {
      if (!forMe(p)) return;
      const head = (p.description || p.text || '').split('\n').find((l) => l.trim()) || S.portTerminal.tsExceptionLabel;
      showException(head.trim());
    }));
  }
  if (roku.onTsDebuggerHeap) {
    disposers.push(roku.onTsDebuggerHeap((p) => {
      if (!forMe(p) || typeof p.usedSize !== 'number' || typeof p.totalSize !== 'number') return;
      tsd.applyHeap({ usedSize: p.usedSize, totalSize: p.totalSize });
    }));
  }
  // A session may already exist (the Ports window or MCP attached) — adopt its snapshot.
  void (sv ? roku.remoteTsDebuggerStatus?.(sv, ip) : roku.tsDebuggerStatus?.(ip))?.then((r) => {
    const st = r && (r.ok || r.success) ? r.data : undefined;
    if (st?.state) {
      tsState = st;
      tsd.applyStatus(st);
      syncSwitch('ts');
      notify();
    }
  }).catch(() => { /* idle */ });

  // The BRS / TS modules write the state labels; when one is clipped by the tab width its full text rides on hover.
  const labelObserver = new MutationObserver((muts) => {
    for (const m of muts) {
      const el = (m.target.nodeType === Node.TEXT_NODE ? m.target.parentElement : m.target) as HTMLElement | null;
      const label = el?.closest<HTMLElement>('.telnet-debug-statustext');
      if (label) titleWhenTruncated(label, label.textContent || '');
    }
  });
  for (const label of strip.querySelectorAll<HTMLElement>('.telnet-debug-statustext')) {
    labelObserver.observe(label, { childList: true, characterData: true, subtree: true });
  }
  disposers.push(() => labelObserver.disconnect());

  panel.dataset.debugActiveRuntime = active;
  syncSwitch('brs');
  syncTsTab();
  // An RSG 2.0 app with TS debugging on and BRS off: the TS tab is what the user came for.
  if (!tabEl('ts')?.hidden && isPanelTsDebuggerEnabled(panel) && !isPanelDebuggerEnabled(panel)) {
    brs.expand();
    setActive('ts', 'initial');
  }

  return {
    activeRuntime: () => active,
    tsCanEvaluate: () => !sidebar.hidden && active === 'ts' && !tabEl('ts')?.hidden && tsd.canEvaluate(),
    tsEvaluate: async (expression) => {
      if (!tsApi.tsDebuggerEvaluate) return { text: '', error: S.portTerminal.tsEvalUnavailable };
      const r = await tsApi.tsDebuggerEvaluate(ip, expression, tsd.selectedFrame());
      if (!(r.ok || r.success)) return { text: '', error: r.error || '' };
      return { text: r.data?.text ?? '', ...(r.data?.error ? { error: r.data.error } : {}) };
    },
    tsAttach: () => tsApi.tsDebuggerAttach(ip),
    onChange: (cb) => {
      changeListeners.add(cb);
      return () => changeListeners.delete(cb);
    },
    dispose: () => {
      for (const d of disposers) d();
      changeListeners.clear();
    }
  };
}
