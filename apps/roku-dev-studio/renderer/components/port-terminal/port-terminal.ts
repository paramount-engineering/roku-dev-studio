/**
 * Ports window renderer — one device, one tab per port.
 *
 *  - 8080 / 8087: interactive text consoles. Bytes arrive as chunks on `onTelnetSystemData`; the
 *    pane keeps a mutable "tail" entry for the partial last line (the `>` prompt never ends in a
 *    newline) so the prompt and the echoed command render on one row like a real terminal.
 *  - 8081: read-only decoded trace of the live debugger session (`onDebuggerWire`). Nothing here
 *    opens a second 8081 socket — the port is single-client and binary.
 *
 * The console surface (virtualized rows, find bar, shortcuts) is the shared
 * `mountConsoleLogSurface`, the same one the Console tab and Log Viewer use.
 */
import { mountConsoleLogSurface, type ConsoleLogSurfaceHandle } from '../../modules/console-log/mount-console-log-surface.js';
import { buildConsoleFindBarElement } from '../../modules/console-log/console-find-bar-markup.js';
import type { ConsoleLogFileEntry } from '../../modules/console-log/console-log-file-parse.js';
import { parseConsoleLine } from '../../modules/console-log/console-line-parser.js';
import { detectStructuredConsoleLine } from '../../modules/console-log/structured-log-detect.js';
import { inMemorySessionStore } from '../../modules/ui/in-memory-storage.js';
import { S, applyI18n } from '@shared/strings/index.js';
import { isRsgTsDebuggerEnabled } from '../../modules/utils/rsg-switches.js';
import { initLocaleForWindow } from '../../modules/utils/locale-live.js';
import { mountWindowTitleStrip } from '../../modules/utils/window-title-strip.js';
import { installCrashCapture } from '../../modules/errors/install.js';
import type { AppInfo } from '../../modules/errors/crash-report.js';
import { attachInstantTooltips } from '../../modules/utils/instant-tooltip.js';
import { icon } from '../../modules/utils/dom.js';
import { setupTelnetDebugSidebar, type DebugSidebarHandle } from '../../modules/telnet/telnet-debug-sidebar.js';
import { bindPanelDevice } from '../../modules/utils/device-debugger-flag.js';
import { mountTsDebuggerSidebar, type TsDebuggerSidebarApi, type TsDebuggerSidebarHandle, type TsDebuggerStatusPayload } from './ts-debugger-sidebar.js';

type Unsubscribe = () => void;
type Ack = { success: boolean; error?: string; reused?: boolean };

interface PortsDevice {
  ip: string;
  kind?: 'local' | 'remote' | 'rce';
  serverUrl?: string | null;
  accountName?: string;
  name?: string;
  locationName?: string;
  /** Keys the sidebar's persisted breakpoints/watches the same way the Console tab does. */
  serialNumber?: string;
}

interface PortsInfo {
  success: boolean;
  error?: string;
  device?: PortsDevice;
  ports?: number[];
  debuggerState?: string;
  debugProtocolPort?: number;
  /** 9999 — present in `ports` while a TypeScript (RSG 2.0) app answers or a session is held (local and RCE devices). */
  tsDebuggerPort?: number;
  tsDebuggerState?: string;
  /** Custom-port rule (RCE only — see `customPortRule` in main); null = no custom card. */
  custom?: { reserved: number[]; rceFixed: number[]; rceRange: [number, number] } | null;
}

interface PortsRokuApi {
  setPrivacyMode: (enabled: boolean) => Promise<unknown>;
  getInfo: () => Promise<PortsInfo>;
  connect: (port: number) => Promise<Ack>;
  disconnect: (port: number) => Promise<Ack>;
  send: (port: number, command: string) => Promise<Ack>;
  holdDebuggerStream: () => Promise<Ack>;
  releaseDebuggerStream: () => Promise<Ack>;
  holdTsDebuggerStream: () => Promise<Ack>;
  releaseTsDebuggerStream: () => Promise<Ack>;
  onTelnetSystemData: (cb: (p: { ip: string; port?: number; data: string; serverUrl?: string }) => void) => Unsubscribe;
  onTelnetSystemDisconnected: (cb: (p: { ip: string; port?: number; hadError?: boolean; serverUrl?: string }) => void) => Unsubscribe;
  onDebuggerWire: (cb: (p: WireFrame) => void) => Unsubscribe;
  onDebuggerState: (cb: (p: { ip?: string; state?: string; serverUrl?: string }) => void) => Unsubscribe;
  onDebuggerOutput: (cb: (p: { ip?: string; text?: string; serverUrl?: string }) => void) => Unsubscribe;
  // TypeScript (RSG 2.0) debugger — Hermes CDP session main holds for this device (shared/ipc/ts-debugger-bridge.ts).
  tsDebuggerAttach: (ip: string, serial?: string) => Promise<Ack>;
  tsDebuggerDetach: (ip: string) => Promise<Ack>;
  tsDebuggerStatus: (ip: string) => Promise<Ack & { data?: TsDebuggerStatusPayload }>;
  tsDebuggerEvaluate: (ip: string, expression: string, frameIndex?: number) => Promise<Ack & { data?: { text: string; error?: string } }>;
  tsDebuggerConsole: (ip: string, afterCursor?: number) => Promise<Ack & { ok?: boolean; data?: { lines: TsConsoleLine[]; cursor: number } }>;
  tsDebuggerPause: (ip: string) => Promise<Ack>;
  tsDebuggerResume: (ip: string) => Promise<Ack>;
  tsDebuggerStepOver: (ip: string) => Promise<Ack>;
  tsDebuggerStepIn: (ip: string) => Promise<Ack>;
  tsDebuggerStepOut: (ip: string) => Promise<Ack>;
  tsDebuggerSetBreakpoint: (ip: string, file: string, line: number, condition?: string) => Promise<Ack>;
  tsDebuggerRemoveBreakpoint: (ip: string, id: string) => Promise<Ack>;
  onTsDebuggerState: (cb: (p: TsDebuggerStatusPayload) => void) => Unsubscribe;
  onTsDebuggerConsole: (cb: (p: { ip?: string; type?: string; text?: string; timestamp?: number; seq?: number }) => void) => Unsubscribe;
  onTsDebuggerException: (cb: (p: { ip?: string; text?: string; description?: string; frames?: Array<{ functionName: string; url: string; line: number; column: number }> }) => void) => Unsubscribe;
  onTsDebuggerHeap: (cb: (p: { ip?: string; usedSize?: number; totalSize?: number }) => void) => Unsubscribe;
  copyToClipboard: (text: string) => Promise<unknown>;
  saveTextFile: (opts: { content: string; defaultName?: string; dialogTitle?: string }) => Promise<unknown>;
  openExternal: (url: string) => Promise<unknown>;
  getSetting: (key: string) => Promise<{ success: boolean; value?: unknown }>;
  getAppInfo: () => Promise<AppInfo>;
  getLocale: () => Promise<string>;
  onLocaleChanged: (cb: (pref: string) => void) => Unsubscribe;
  openSettings?: (section?: string, highlightId?: string) => void;
  tsDebuggerHeapSnapshot?: TsDebuggerSidebarApi['tsDebuggerHeapSnapshot'];
  tsDebuggerCollectGarbage?: TsDebuggerSidebarApi['tsDebuggerCollectGarbage'];
  tsDebuggerVariables?: TsDebuggerSidebarApi['tsDebuggerVariables'];
  tsDebuggerSetExceptionBreakpoints?: TsDebuggerSidebarApi['tsDebuggerSetExceptionBreakpoints'];
  tsDebuggerSetWatches?: TsDebuggerSidebarApi['tsDebuggerSetWatches'];
  // Remote (RDS Relay) variants — the 9999 session runs on the relay; main proxies these.
  remoteTsDebuggerAttach: (serverUrl: string, ip: string, serial?: string) => Promise<Ack & { data?: TsDebuggerStatusPayload }>;
  remoteTsDebuggerDetach: (serverUrl: string, ip: string) => Promise<Ack>;
  remoteTsDebuggerConsole: (serverUrl: string, ip: string, afterCursor?: number) => Promise<Ack & { ok?: boolean; data?: { lines: TsConsoleLine[]; cursor: number } }>;
  remoteTsDebuggerEvaluate: (serverUrl: string, ip: string, expression: string, frameIndex?: number) => Promise<Ack & { data?: { text: string; error?: string } }>;
  remoteTsDebuggerPause: (serverUrl: string, ip: string) => Promise<Ack>;
  remoteTsDebuggerResume: (serverUrl: string, ip: string) => Promise<Ack>;
  remoteTsDebuggerStepOver: (serverUrl: string, ip: string) => Promise<Ack>;
  remoteTsDebuggerStepIn: (serverUrl: string, ip: string) => Promise<Ack>;
  remoteTsDebuggerStepOut: (serverUrl: string, ip: string) => Promise<Ack>;
  remoteTsDebuggerSetBreakpoint: (serverUrl: string, ip: string, file: string, line: number, condition?: string) => Promise<Ack>;
  remoteTsDebuggerRemoveBreakpoint: (serverUrl: string, ip: string, id: string) => Promise<Ack>;
  remoteTsDebuggerVariables?: (serverUrl: string, ip: string, objectId: string) => ReturnType<NonNullable<TsDebuggerSidebarApi['tsDebuggerVariables']>>;
  remoteTsDebuggerSetExceptionBreakpoints?: (serverUrl: string, ip: string, caught: boolean, uncaught: boolean) => Promise<Ack>;
  remoteTsDebuggerSetWatches?: (serverUrl: string, ip: string, watches: string[]) => Promise<Ack>;
  remoteTsDebuggerCollectGarbage?: (serverUrl: string, ip: string) => ReturnType<NonNullable<TsDebuggerSidebarApi['tsDebuggerCollectGarbage']>>;
  remoteTsDebuggerHeapSnapshot?: (serverUrl: string, ip: string, dialogTitle?: string) => ReturnType<NonNullable<TsDebuggerSidebarApi['tsDebuggerHeapSnapshot']>>;
  onTsDebuggerWire: (cb: (p: TsWireFrame) => void) => Unsubscribe;
}

interface WireFrame {
  ip?: string;
  serverUrl?: string;
  dir?: 'in' | 'out';
  name?: string;
  requestId?: number;
  bytes?: number;
  at?: number;
  errorCode?: number;
  detail?: string;
}

/** One Hermes CDP frame from main (`ts-debugger:wire`) — the 9999 tab's opt-in protocol trace. */
interface TsWireFrame {
  ip?: string;
  dir?: 'out' | 'in';
  requestId?: number;
  name?: string;
  bytes?: number;
  at?: number;
  error?: string;
  detail?: string;
}

type TabKind = 'console' | 'wire' | 'cdp';
/** One `console.*` line from the attached TypeScript app; `seq` is main's session-wide counter. */
type TsConsoleLine = { type?: string; text: string; seq?: number };

interface Tab {
  port: number;
  kind: TabKind;
  tabEl: HTMLButtonElement;
  paneEl: HTMLElement;
  statusEl: HTMLElement;
  statusTextEl: HTMLElement;
  inputEl: HTMLInputElement | null;
  reconnectBtn: HTMLButtonElement;
  entries: ConsoleLogFileEntry[];
  surface: ConsoleLogSurfaceHandle;
  /** Index of the mutable partial-line entry, or -1 when the last line ended cleanly. */
  tailIndex: number;
  connected: boolean;
  /** When this tab last reopened its port by itself after a device-side close (see the
   *  `onTelnetSystemDisconnected` handler); 0 = never. */
  lastAutoReconnectAt: number;
  /** 8081 tab only: the mounted debugger sidebar (same module as the Console tab) + REPL wiring. */
  debug?: { handle: DebugSidebarHandle; dispose: () => void };
  /** 8081 tab only: a REPL Execute is in flight — channel output is shown until its response frame. */
  replPending?: boolean;
  /** 9999 tab only: the TypeScript debugger sidebar. */
  tsd?: TsDebuggerSidebarHandle;
  /** 9999 tab only: highest console `seq` shown, so the open-time backfill and live pushes never double up. */
  tsSeq?: number;
  /** 9999 tab only: the open-time backfill in flight — live pushes queue behind it to keep order. */
  tsBackfill?: Promise<void>;
  /** 9999 tab only: protocol frames are interleaved into the output (toolbar toggle, off by default). */
  trace?: boolean;
  /** Console tabs: a multi-line XML document in progress (see `trackXmlBlock`). */
  xmlBlock?: { start: number; depth: number; lines: string[] };
}

const rokuApi = window.roku as unknown as PortsRokuApi;

// The 9999 (CDP) tab runs the session locally for a local/RCE device and ON the relay for a remote one.
// `device.serverUrl` (set when the window receives its device, so read lazily) selects which; one routing
// layer so the sidebar, REPL and backfill don't each branch. For a relay device the main process proxies
// these to /device/:ip/ts-debugger/*.
const tsSv = (): string | null => device.serverUrl || null;
const tsAttachRoute = (ip: string, serial?: string) => { const sv = tsSv(); return sv ? rokuApi.remoteTsDebuggerAttach(sv, ip, serial) : rokuApi.tsDebuggerAttach(ip, serial); };
const tsConsoleRoute = (ip: string, after: number) => { const sv = tsSv(); return sv ? rokuApi.remoteTsDebuggerConsole(sv, ip, after) : rokuApi.tsDebuggerConsole(ip, after); };
const tsEvaluateRoute = (ip: string, expr: string, frame?: number) => { const sv = tsSv(); return sv ? rokuApi.remoteTsDebuggerEvaluate(sv, ip, expr, frame) : rokuApi.tsDebuggerEvaluate(ip, expr, frame); };
const tsSidebarApi: TsDebuggerSidebarApi = {
  get hostResolvesSourceMap() { return !!tsSv(); }, // relay session reports no map; main pre-resolves positions
  tsDebuggerAttach: (ip) => tsAttachRoute(ip, device.serialNumber),
  tsDebuggerDetach: (ip) => { const sv = tsSv(); return sv ? rokuApi.remoteTsDebuggerDetach(sv, ip) : rokuApi.tsDebuggerDetach(ip); },
  tsDebuggerPause: (ip) => { const sv = tsSv(); return sv ? rokuApi.remoteTsDebuggerPause(sv, ip) : rokuApi.tsDebuggerPause(ip); },
  tsDebuggerResume: (ip) => { const sv = tsSv(); return sv ? rokuApi.remoteTsDebuggerResume(sv, ip) : rokuApi.tsDebuggerResume(ip); },
  tsDebuggerStepOver: (ip) => { const sv = tsSv(); return sv ? rokuApi.remoteTsDebuggerStepOver(sv, ip) : rokuApi.tsDebuggerStepOver(ip); },
  tsDebuggerStepIn: (ip) => { const sv = tsSv(); return sv ? rokuApi.remoteTsDebuggerStepIn(sv, ip) : rokuApi.tsDebuggerStepIn(ip); },
  tsDebuggerStepOut: (ip) => { const sv = tsSv(); return sv ? rokuApi.remoteTsDebuggerStepOut(sv, ip) : rokuApi.tsDebuggerStepOut(ip); },
  tsDebuggerSetBreakpoint: (ip, f, l, c) => { const sv = tsSv(); return sv ? rokuApi.remoteTsDebuggerSetBreakpoint(sv, ip, f, l, c) : rokuApi.tsDebuggerSetBreakpoint(ip, f, l, c); },
  tsDebuggerRemoveBreakpoint: (ip, id) => { const sv = tsSv(); return sv ? rokuApi.remoteTsDebuggerRemoveBreakpoint(sv, ip, id) : rokuApi.tsDebuggerRemoveBreakpoint(ip, id); },
  tsDebuggerEvaluate: (ip, e, fr) => tsEvaluateRoute(ip, e, fr),
  tsDebuggerVariables: (ip, o) => { const sv = tsSv(); return (sv ? rokuApi.remoteTsDebuggerVariables?.(sv, ip, o) : rokuApi.tsDebuggerVariables?.(ip, o)) ?? Promise.resolve({ ok: true, data: [] }); },
  tsDebuggerSetExceptionBreakpoints: (ip, c, u) => { const sv = tsSv(); return (sv ? rokuApi.remoteTsDebuggerSetExceptionBreakpoints?.(sv, ip, c, u) : rokuApi.tsDebuggerSetExceptionBreakpoints?.(ip, c, u)) ?? Promise.resolve({}); },
  tsDebuggerSetWatches: (ip, w) => { const sv = tsSv(); return (sv ? rokuApi.remoteTsDebuggerSetWatches?.(sv, ip, w) : rokuApi.tsDebuggerSetWatches?.(ip, w)) ?? Promise.resolve({}); },
  attachDisabledReason: () => (isRsgTsDebuggerEnabled() ? undefined : S.debugger.runtimeTsMasterOffHint),
  openSettings: rokuApi.openSettings,
  tsDebuggerHeapSnapshot: (ip, title) => { const sv = tsSv(); return (sv ? rokuApi.remoteTsDebuggerHeapSnapshot?.(sv, ip, title) : rokuApi.tsDebuggerHeapSnapshot?.(ip, title)) ?? Promise.resolve({ ok: true, data: { canceled: true } }); },
  tsDebuggerCollectGarbage: (ip) => { const sv = tsSv(); return (sv ? rokuApi.remoteTsDebuggerCollectGarbage?.(sv, ip) : rokuApi.tsDebuggerCollectGarbage?.(ip)) ?? Promise.resolve({ ok: false, error: S.portTerminal.tsEvalUnavailable }); }
};

installCrashCapture({
  windowName: 'port-terminal',
  getSetting: rokuApi.getSetting,
  getAppInfo: rokuApi.getAppInfo,
  openExternal: rokuApi.openExternal
});

const DEFAULT_CONSOLE_PORT = 8080;
/** A second device-side close within this window after an automatic reopen means the device is
 *  flapping (rebooting, app reset loop) — stop auto-reopening and leave it to the Reconnect button. */
const AUTO_RECONNECT_MIN_GAP_MS = 5000;
const AUTO_RECONNECT_DELAY_MS = 700;
const ATTACHED_STATES = new Set(['attached', 'running', 'stopped', 'connecting']);

let device: PortsDevice = { ip: '' };
let availablePortList: number[] = [];
let debugProtocolPort = 8081;
let debuggerStateNow = 'disconnected';
let tsDebuggerPort = 9999;
let tsDebuggerStateNow: TsDebuggerStatusPayload = { state: 'disconnected' };
let customRule: PortsInfo['custom'] = null;
const tabs = new Map<number, Tab>();
let activePort: number | typeof PICKER_KEY | null = null;

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const tabsEl = el<HTMLElement>('ptTabs');
const panesEl = el<HTMLElement>('ptPanes');
/** Lives INSIDE the tab strip as its last child; tabs are inserted before it. */
const newTabBtn = el<HTMLButtonElement>('ptNewTab');

/** The "Open a Port" tab: the default tab while nothing is open, and what "+" opens. One at most —
 *  it isn't connected to anything, it's waiting for a port to be picked. Closable only while real
 *  port tabs exist (with none, it's the only thing to show). */
let pickerTab: { tabEl: HTMLButtonElement; paneEl: HTMLElement; gridEl: HTMLElement; closeEl: HTMLElement } | null = null;
const PICKER_KEY = 'picker' as const;

// ── Strings that depend on the port ───────────────────────────────────────────────────────────

function portName(port: number): string {
  if (port === DEFAULT_CONSOLE_PORT) return S.portTerminal.port8080Name;
  if (port === debugProtocolPort) return S.portTerminal.port8081Name;
  if (port === tsDebuggerPort) return S.portTerminal.port9999Name;
  if (port === 8087) return S.portTerminal.port8087Name;
  return S.portTerminal.customPortName;
}

/** Why `port` can't be opened as a custom console here, or null when it can. */
function customPortProblem(port: number): string | null {
  if (!Number.isInteger(port) || port < 1 || port > 65535) return S.portTerminal.customPortInvalid;
  if (!customRule) return S.portTerminal.customPortInvalid;
  if (customRule.reserved.includes(port)) return S.portTerminal.customPortReserved(port);
  const inRange = port >= customRule.rceRange[0] && port <= customRule.rceRange[1];
  if (!customRule.rceFixed.includes(port) && !inRange) return S.portTerminal.customPortNotTunneled(port);
  return null;
}

function portDesc(port: number): string {
  if (port === DEFAULT_CONSOLE_PORT) return S.portTerminal.port8080Desc;
  if (port === debugProtocolPort) return S.portTerminal.port8081Desc;
  if (port === tsDebuggerPort) return S.portTerminal.port9999Desc;
  if (port === 8087) return S.portTerminal.port8087Desc;
  return '';
}

function deviceLabel(): string {
  return device.name?.trim() || device.ip || S.portTerminal.unknownDevice;
}

function isForThisDevice(p: { ip?: string; serverUrl?: string }): boolean {
  if (p.ip !== device.ip) return false;
  if (device.serverUrl && p.serverUrl && p.serverUrl !== device.serverUrl) return false;
  return true;
}

// ── Header + picker ───────────────────────────────────────────────────────────────────────────

function renderHeader(): void {
  // Mirrors the device tab's header (`devicePanelNameHtml` + `S.app.atLocation` in app.ts): a kind
  // icon before the name — cloud for RCE, server for a relay location, none for local — and
  // "<serial or ip> @ <location>" for anything not on this LAN.
  const kindEl = el<HTMLElement>('ptDeviceKind');
  const isRce = device.kind === 'rce';
  const isRelay = !isRce && !!device.serverUrl;
  const location = isRce ? device.locationName || device.accountName : isRelay ? device.locationName || device.serverUrl : '';
  kindEl.innerHTML = isRce ? icon('cloud', 'icon-md', 'icon-cyan') : isRelay ? icon('server', 'icon-sm', 'icon-cyan') : '';
  kindEl.hidden = !isRce && !isRelay;
  el<HTMLElement>('ptDeviceName').textContent = deviceLabel();
  el<HTMLElement>('ptDeviceIp').textContent = location ? S.app.atLocation(device.ip, location) : device.ip;
  document.title = S.portTerminal.windowTitle(deviceLabel());
}

function renderPickerCards(pickerGridEl: HTMLElement): void {
  pickerGridEl.replaceChildren();
  if (availablePortList.length === 0) {
    const p = document.createElement('p');
    p.className = 'pt-picker-hint';
    p.textContent = S.portTerminal.noPortsAvailable;
    pickerGridEl.appendChild(p);
  }
  for (const port of availablePortList) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'pt-picker-card';
    card.dataset.port = String(port);
    const title = document.createElement('span');
    title.className = 'pt-picker-card-title';
    title.textContent = portName(port);
    if (tabs.has(port)) {
      const badge = document.createElement('span');
      badge.className = 'pt-picker-badge';
      badge.textContent = S.portTerminal.alreadyOpen;
      title.appendChild(badge);
    }
    const portLbl = document.createElement('span');
    portLbl.className = 'pt-picker-card-port';
    portLbl.textContent = String(port);
    title.appendChild(portLbl);
    const desc = document.createElement('span');
    desc.className = 'pt-picker-card-desc';
    desc.textContent = portDesc(port);
    card.append(title, desc);
    card.addEventListener('click', () => void openTab(port));
    pickerGridEl.appendChild(card);
  }
  // The (taller) Custom Port card is pinned to the second row's middle column by CSS, under the
  // centre card of the three fixed ports.
  if (customRule) pickerGridEl.appendChild(buildCustomPortCard());
}

function openPickerTab(): void {
  if (pickerTab) {
    activate(PICKER_KEY);
    return;
  }
  const tabEl = document.createElement('button');
  tabEl.type = 'button';
  tabEl.className = 'pt-tab pt-tab--picker';
  tabEl.setAttribute('role', 'tab');
  const dot = document.createElement('span');
  dot.className = 'pt-tab-dot';
  const label = document.createElement('span');
  label.textContent = S.portTerminal.pickerTitle;
  const closeEl = document.createElement('span');
  closeEl.className = 'pt-tab-close';
  closeEl.title = S.portTerminal.closeTab;
  closeEl.setAttribute('role', 'button');
  closeEl.innerHTML = icon('x', 'icon-xs');
  tabEl.append(dot, label, closeEl);
  tabEl.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('.pt-tab-close') && tabs.size > 0) {
      closePickerTab();
      return;
    }
    activate(PICKER_KEY);
  });
  tabsEl.insertBefore(tabEl, newTabBtn);

  const paneEl = document.createElement('section');
  paneEl.className = 'pt-pane pt-pane--picker';
  paneEl.setAttribute('role', 'tabpanel');
  const tpl = document.getElementById('ptPickerTemplate') as HTMLTemplateElement | null;
  if (tpl) {
    const frag = tpl.content.cloneNode(true) as DocumentFragment;
    applyI18n(frag);
    paneEl.appendChild(frag);
  }
  const gridEl = paneEl.querySelector<HTMLElement>('.pt-picker-grid') ?? paneEl;
  panesEl.appendChild(paneEl);

  pickerTab = { tabEl, paneEl, gridEl, closeEl };
  renderPickerCards(gridEl);
  refreshPickerClosable();
  activate(PICKER_KEY);
}

function closePickerTab(): void {
  if (!pickerTab) return;
  const wasActive = activePort === PICKER_KEY;
  pickerTab.tabEl.remove();
  pickerTab.paneEl.remove();
  pickerTab = null;
  if (wasActive) {
    const first = [...tabs.keys()][0];
    if (first !== undefined) activate(first);
    else openPickerTab(); // nothing else to show — the default tab comes straight back
  }
}

/** The picker tab can only be closed while there are port tabs to fall back to. */
function refreshPickerClosable(): void {
  if (pickerTab) pickerTab.closeEl.hidden = tabs.size === 0;
}

/** "Custom Port" card: a port field + Open. Validates against this device's rule before dialing. */
function buildCustomPortCard(): HTMLElement {
  const card = document.createElement('form');
  card.className = 'pt-picker-card pt-picker-card--custom';
  // Our own validation message, always — the browser's min/max bubble would otherwise swallow the
  // submit and leave a previous message standing.
  card.noValidate = true;
  const title = document.createElement('span');
  title.className = 'pt-picker-card-title';
  title.textContent = S.portTerminal.customPortName;
  const desc = document.createElement('span');
  desc.className = 'pt-picker-card-desc';
  desc.textContent = S.portTerminal.customPortDesc;
  const row = document.createElement('div');
  row.className = 'pt-custom-row';
  const input = document.createElement('input');
  input.className = 'pt-custom-input';
  input.type = 'number';
  input.min = '1';
  input.max = '65535';
  input.placeholder = S.portTerminal.customPortPlaceholder;
  input.setAttribute('aria-label', S.portTerminal.customPortPlaceholder);
  const open = document.createElement('button');
  open.type = 'submit';
  open.className = 'btn btn-primary btn-sm';
  open.textContent = S.common.open;
  const problem = document.createElement('span');
  problem.className = 'pt-custom-problem';
  problem.hidden = true;
  row.append(input, open);
  card.append(title, desc, row, problem);
  card.addEventListener('submit', (e) => {
    e.preventDefault();
    const port = Number(input.value);
    const why = customPortProblem(port);
    if (why) {
      problem.textContent = why;
      problem.hidden = false;
      input.focus();
      return;
    }
    problem.hidden = true;
    void openTab(port);
  });
  input.addEventListener('input', () => { problem.hidden = true; });
  return card;
}

// ── Tabs ──────────────────────────────────────────────────────────────────────────────────────

function setTabState(tab: Tab, state: 'connecting' | 'connected' | 'disconnected', text?: string): void {
  for (const cls of ['is-connecting', 'is-connected', 'is-disconnected']) {
    tab.tabEl.classList.remove(cls);
    tab.statusEl.classList.remove(cls);
  }
  tab.tabEl.classList.add(`is-${state}`);
  tab.statusEl.classList.add(`is-${state}`);
  tab.statusTextEl.textContent =
    text ??
    (state === 'connecting' ? S.portTerminal.connecting : state === 'connected' ? S.portTerminal.connected : S.portTerminal.disconnected);
  tab.connected = state === 'connected';
  if (tab.kind === 'console') {
    tab.reconnectBtn.hidden = state !== 'disconnected';
    if (tab.inputEl) tab.inputEl.disabled = state !== 'connected';
  }
}

function pushEntry(tab: Tab, text: string, type = 'log'): void {
  tab.entries.push({ text, timestamp: null, type });
  tab.surface.notifyAppended();
}

/** A line from this window itself (connect failures, state changes), not from the device. */
function pushSystemLine(tab: Tab, text: string, type = 'info'): void {
  finalizeTail(tab);
  pushEntry(tab, `— ${text}`, type);
}

function finalizeTail(tab: Tab): void {
  tab.tailIndex = -1;
}

/** Roku's text consoles don't echo input, so show the command on the prompt row the way a
 *  terminal would: `> free`. Without a pending prompt, it gets its own row. */
function echoCommand(tab: Tab, command: string): void {
  const tail = tab.tailIndex >= 0 ? tab.entries[tab.tailIndex] : undefined;
  if (tail && /^\s*>\s*$/.test(tail.text)) {
    tab.entries[tab.tailIndex] = { text: `> ${command}`, timestamp: null, type: 'info' };
    tab.tailIndex = -1;
    tab.surface.remountVisible();
    return;
  }
  finalizeTail(tab);
  pushEntry(tab, `> ${command}`, 'info');
}

/** Console bytes → rows. Complete lines are parsed (error/warning colouring); the trailing partial
 *  line lives in one mutable tail entry that grows until its newline arrives. */
function appendChunk(tab: Tab, chunk: string): void {
  // Roku's consoles never echo input, so anything arriving on a bare `>` prompt row is OUTPUT (a
  // command another consumer sent, e.g. the Query tab's Plugins over the shared socket) — start it
  // on its own row instead of gluing it to the prompt. Our own echo already replaced the prompt.
  if (tab.tailIndex >= 0 && /^\s*>\s*$/.test(tab.entries[tab.tailIndex]!.text) && !/^[\r\n]/.test(chunk)) {
    tab.tailIndex = -1;
  }
  const hadTail = tab.tailIndex >= 0;
  const tailText = hadTail ? tab.entries[tab.tailIndex]!.text : '';
  const combined = (tailText + chunk).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const parts = combined.split('\n');
  const partial = parts.pop() ?? '';

  let countChanged = false;
  let tailChanged = false;
  parts.forEach((line, i) => {
    const parsed = parseConsoleLine(line);
    const entry: ConsoleLogFileEntry = {
      text: parsed.text,
      timestamp: null,
      type: parsed.type,
      ...(parsed.structuredTargets ? { structuredTargets: parsed.structuredTargets } : {})
    };
    if (i === 0 && hadTail) {
      tab.entries[tab.tailIndex] = entry;
      tailChanged = true;
      trackXmlBlock(tab, tab.tailIndex, entry.text);
    } else {
      tab.entries.push(entry);
      countChanged = true;
      trackXmlBlock(tab, tab.entries.length - 1, entry.text);
    }
  });
  const tailConsumed = hadTail && parts.length > 0;
  if (partial) {
    if (hadTail && !tailConsumed) {
      tab.entries[tab.tailIndex] = { text: partial, timestamp: null, type: 'log' };
      tailChanged = true;
    } else {
      tab.entries.push({ text: partial, timestamp: null, type: 'log' });
      tab.tailIndex = tab.entries.length - 1;
      countChanged = true;
    }
  } else if (tailConsumed || !hadTail) {
    tab.tailIndex = -1;
  }
  // notifyAppended only mounts NEW indices; a tail row that just grew (a line completed across two
  // chunks) is already mounted and needs an explicit remount or it keeps showing the partial text.
  if (countChanged) tab.surface.notifyAppended();
  if (tailChanged) tab.surface.remountVisible();
}

/** One line's net element-depth change: `<a>` +1, `</a>` −1, `<a/>`, `<?…?>`, `<!…>` 0. */
const XML_TAG_RE = /<(\/)?([A-Za-z_][\w.:-]*)(?:\s[^<>]*?)?(\/)?>/g;
const XML_BLOCK_MAX_LINES = 20000;

function xmlDepthDelta(line: string): number {
  let d = 0;
  for (const m of line.matchAll(XML_TAG_RE)) {
    if (m[1]) d--;
    else if (!m[3]) d++;
  }
  return d;
}

/**
 * The per-line detector flags every self-closing `<Node …/>` of an `sgnodes` dump as its own XML
 * document. Track a markup-led line that opens more elements than it closes as the start of a
 * multi-line document, and when the depth returns to zero hand the whole block to the same
 * detector: one XML badge on the first line, the inner lines' badges removed, and the viewer's
 * fold twisties then collapse/expand nodes inside. A prompt arriving mid-block means the device
 * moved on (truncated output) — abandon and leave the per-line badges as they were.
 */
function trackXmlBlock(tab: Tab, index: number, text: string): void {
  const t = text.trim();
  const block = tab.xmlBlock;
  if (!block) {
    if (!t.startsWith('<') || t.startsWith('</') || t.startsWith('<?') || t.startsWith('<!')) return;
    const d = xmlDepthDelta(t);
    if (d > 0) tab.xmlBlock = { start: index, depth: d, lines: [text] };
    return;
  }
  if (/^\s*>\s*$/.test(text) || block.lines.length >= XML_BLOCK_MAX_LINES) {
    tab.xmlBlock = undefined;
    return;
  }
  block.lines.push(text);
  block.depth += xmlDepthDelta(t);
  if (block.depth > 0) return;
  tab.xmlBlock = undefined;
  const targets = detectStructuredConsoleLine(block.lines.join('\n')).filter((p) => p.kind === 'xml');
  const first = tab.entries[block.start];
  if (!targets.length || !first) return;
  first.structuredTargets = targets;
  for (let i = block.start + 1; i <= index; i++) {
    const e = tab.entries[i];
    if (e) delete e.structuredTargets;
  }
  tab.surface.remountVisible();
}

function makeToolbarButton(iconName: string, title: string, extraClass = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `btn btn-secondary btn-icon ${extraClass}`.trim();
  b.title = title;
  b.setAttribute('aria-label', title);
  b.innerHTML = icon(iconName, 'icon-xs');
  return b;
}

function activate(key: number | typeof PICKER_KEY): void {
  activePort = key;
  for (const t of tabs.values()) {
    const on = t.port === key;
    t.tabEl.classList.toggle('is-active', on);
    t.tabEl.setAttribute('aria-selected', on ? 'true' : 'false');
    t.paneEl.classList.toggle('is-active', on);
  }
  if (pickerTab) {
    const on = key === PICKER_KEY;
    pickerTab.tabEl.classList.toggle('is-active', on);
    pickerTab.tabEl.setAttribute('aria-selected', on ? 'true' : 'false');
    pickerTab.paneEl.classList.toggle('is-active', on);
    if (on) renderPickerCards(pickerTab.gridEl); // "Open" badges reflect the current tabs
  }
  if (key === PICKER_KEY) return;
  const tab = tabs.get(key);
  if (tab?.inputEl && !tab.inputEl.disabled) tab.inputEl.focus();
  tab?.surface.remountVisible();
}

async function openTab(port: number): Promise<void> {
  const existing = tabs.get(port);
  if (existing) {
    // Already connected: back to that tab; the picker tab has done its job.
    activate(port);
    closePickerTab();
    return;
  }
  const kind: TabKind = port === debugProtocolPort ? 'wire' : port === tsDebuggerPort ? 'cdp' : 'console';

  // Tab strip button
  const tabEl = document.createElement('button');
  tabEl.type = 'button';
  tabEl.className = 'pt-tab';
  tabEl.setAttribute('role', 'tab');
  const dot = document.createElement('span');
  dot.className = 'pt-tab-dot';
  const label = document.createElement('span');
  label.textContent = S.portTerminal.portTab(port);
  label.title = portName(port);
  const close = document.createElement('span');
  close.className = 'pt-tab-close';
  close.title = S.portTerminal.closeTab;
  close.setAttribute('role', 'button');
  close.innerHTML = icon('x', 'icon-xs');
  tabEl.append(dot, label, close);
  tabEl.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('.pt-tab-close')) {
      void closeTab(port);
      return;
    }
    activate(port);
  });
  tabEl.addEventListener('auxclick', (e) => {
    if (e.button === 1) void closeTab(port);
  });
  tabsEl.insertBefore(tabEl, newTabBtn); // keep "+" trailing the last tab

  // Pane
  const paneEl = document.createElement('section');
  paneEl.className = 'pt-pane';
  paneEl.dataset.port = String(port);
  paneEl.setAttribute('role', 'tabpanel');

  const toolbar = document.createElement('div');
  toolbar.className = 'pt-toolbar';
  const statusEl = document.createElement('span');
  statusEl.className = 'pt-status';
  const statusDot = document.createElement('span');
  statusDot.className = 'pt-status-dot';
  const statusTextEl = document.createElement('span');
  statusEl.append(statusDot, statusTextEl);
  const findHost = document.createElement('div');
  findHost.className = 'pt-find-host';
  const findBar = buildConsoleFindBarElement({ levelFilter: kind === 'cdp' }); // levels only mean something for the TS app's console.*
  findHost.appendChild(findBar);
  const actions = document.createElement('div');
  actions.className = 'pt-toolbar-actions';
  if (kind === 'wire') {
    // The sidebar module requires its collapse toggle inside the same panel root.
    const toggle = makeToolbarButton('debug-run', S.debugger.panelToggle, 'telnet-debug-toggle');
    toggle.setAttribute('data-telnet-debug-toggle', '');
    toggle.setAttribute('aria-pressed', 'false');
    actions.appendChild(toggle);
  }
  let traceBtn: HTMLButtonElement | null = null;
  if (kind === 'cdp') {
    // Opt-in CDP trace — the 8081 tab shows its protocol by default, but here the app's console is the main content.
    traceBtn = makeToolbarButton('debug-run', S.portTerminal.tsTraceToggle, 'telnet-debug-toggle');
    traceBtn.setAttribute('aria-pressed', 'false');
    actions.appendChild(traceBtn);
  }
  const copyBtn = makeToolbarButton('copy', S.app.copyAllLogs);
  const saveBtn = makeToolbarButton('download', S.app.saveLogsToFile);
  const clearBtn = makeToolbarButton('clear-results', S.app.clearConsole);
  const reconnectBtn = makeToolbarButton('refresh', S.portTerminal.reconnect);
  reconnectBtn.hidden = true;
  actions.append(reconnectBtn, copyBtn, saveBtn, clearBtn);
  toolbar.append(statusEl, findHost, actions);

  const outputWrap = document.createElement('div');
  outputWrap.className = 'telnet-output-container';
  const outputEl = document.createElement('div');
  outputEl.className = 'telnet-output';
  outputWrap.appendChild(outputEl);
  // 8081: the Console tab's debugger sidebar (cloned from the page template) on the left of the
  // protocol trace — the `.telnet-body-split` row and all of its CSS come from the shared stylesheet
  // unchanged. Its REPL is this window's full-width input row (below), like the 9999 tab's eval.
  let bodyEl: HTMLElement = outputWrap;
  // For the split tabs the console output + its input row live in this column, to the RIGHT of the
  // (resizable) debug sidebar — so the eval/REPL row aligns under the logs, not under the sidebar.
  let mainColumn: HTMLElement | null = null;
  if (kind === 'wire') {
    const split = document.createElement('div');
    split.className = 'telnet-body-split';
    const asideTpl = document.getElementById('ptDebugSidebarTemplate') as HTMLTemplateElement | null;
    if (asideTpl) {
      const frag = asideTpl.content.cloneNode(true) as DocumentFragment;
      applyI18n(frag);
      split.appendChild(frag);
    }
    mainColumn = document.createElement('div');
    mainColumn.className = 'telnet-body-main';
    mainColumn.appendChild(outputWrap);
    split.appendChild(mainColumn);
    bodyEl = split;
  }
  // 9999: the TypeScript debugger sidebar (status, pause/step, call stack, heap) on the left of the
  // console / exception / eval output.
  if (kind === 'cdp') {
    const split = document.createElement('div');
    split.className = 'telnet-body-split';
    const asideTpl = document.getElementById('ptTsDebugSidebarTemplate') as HTMLTemplateElement | null;
    if (asideTpl) {
      const frag = asideTpl.content.cloneNode(true) as DocumentFragment;
      applyI18n(frag);
      split.appendChild(frag);
    }
    mainColumn = document.createElement('div');
    mainColumn.className = 'telnet-body-main';
    mainColumn.appendChild(outputWrap);
    split.appendChild(mainColumn);
    bodyEl = split;
  }

  let inputEl: HTMLInputElement | null = null;
  const inputRow = document.createElement('form');
  inputRow.className = 'pt-input-row';
  if (kind === 'console' || kind === 'cdp' || kind === 'wire') {
    const prompt = document.createElement('span');
    prompt.className = 'pt-prompt';
    prompt.textContent = '>';
    inputEl = document.createElement('input');
    inputEl.className = 'pt-input';
    inputEl.type = 'text';
    inputEl.autocomplete = 'off';
    inputEl.spellcheck = false;
    inputEl.placeholder = kind === 'cdp' ? S.portTerminal.tsEvalPlaceholder : kind === 'wire' ? S.debugger.replPlaceholder : S.portTerminal.inputPlaceholder;
    inputEl.disabled = true;
    const sendBtn = document.createElement('button');
    sendBtn.type = 'submit';
    sendBtn.className = 'btn btn-primary btn-sm';
    sendBtn.textContent = S.portTerminal.send;
    inputRow.append(prompt, inputEl, sendBtn);
  } else {
    inputRow.hidden = true;
  }

  // Split tabs: the input row goes inside the console column so it ends under the logs, not the sidebar.
  if (mainColumn) {
    paneEl.append(toolbar, bodyEl);
    mainColumn.appendChild(inputRow);
  } else {
    paneEl.append(toolbar, bodyEl, inputRow);
  }
  panesEl.appendChild(paneEl);

  const entries: ConsoleLogFileEntry[] = [];
  const surface = mountConsoleLogSurface({
    outputEl,
    entries,
    findBarHost: toolbar,
    shortcutScopeEl: paneEl,
    historyStorage: inMemorySessionStore,
    historyScope: `port-terminal:${port}`,
    preservePlaceholder: true,
    tailFollow: true,
    onSelectAll: () => void copyAll(tab)
  });

  const tab: Tab = {
    port,
    kind,
    tabEl,
    paneEl,
    statusEl,
    statusTextEl,
    inputEl,
    reconnectBtn,
    entries,
    surface,
    tailIndex: -1,
    connected: false,
    lastAutoReconnectAt: 0
  };
  tabs.set(port, tab);
  traceBtn?.addEventListener('click', () => {
    tab.trace = !tab.trace;
    traceBtn!.setAttribute('aria-pressed', String(!!tab.trace));
    traceBtn!.classList.toggle('telnet-debug-toggle--active', !!tab.trace);
  });
  if (kind === 'wire') tab.debug = mountDebugSidebar(tab);
  if (kind === 'cdp') tab.tsd = mountTsDebuggerSidebar(tab.paneEl, device.ip, tsSidebarApi);

  copyBtn.addEventListener('click', () => void copyAll(tab));
  saveBtn.addEventListener('click', () => {
    const content = tab.entries.map((e) => e.text).join('\n');
    void rokuApi.saveTextFile({
      content,
      defaultName: S.portTerminal.defaultSaveName(device.ip || 'device', port),
      dialogTitle: S.app.saveLogsToFile
    });
  });
  clearBtn.addEventListener('click', () => {
    tab.entries.length = 0;
    tab.tailIndex = -1;
    tab.xmlBlock = undefined;
    tab.surface.setCount(0);
  });
  reconnectBtn.addEventListener('click', () => void connectConsole(tab));
  inputRow.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!inputEl) return;
    const command = inputEl.value;
    if (!command.trim()) return;
    inputEl.value = '';
    if (tab.kind === 'wire') {
      const handle = tab.debug?.handle;
      if (!handle) return;
      finalizeTail(tab);
      echoCommand(tab, command);
      // Main forwards the device's print output (io-output) before it resolves the Execute invoke, and IPC
      // to one renderer is ordered — so the gate is open exactly for this evaluation's output and closes
      // when the call settles, success or failure.
      tab.replPending = true;
      void handle.repl
        .execute(command)
        .then((r) => { for (const err of r.errors) pushEntry(tab, err, 'error'); })
        .catch((err: unknown) => pushEntry(tab, err instanceof Error ? err.message : String(err), 'error'))
        .finally(() => { tab.replPending = false; });
      return;
    }
    echoCommand(tab, command);
    if (tab.kind === 'cdp') {
      void tsEvaluateRoute(device.ip, command, tab.tsd?.selectedFrame()).then((r) => {
        if (!r.success && !(r as { ok?: boolean }).ok) {
          pushEntry(tab, S.portTerminal.tsEvalError(r.error || ''), 'error');
          return;
        }
        const d = (r as { data?: { text: string; error?: string } }).data;
        if (d?.error) pushEntry(tab, S.portTerminal.tsEvalError(d.error), 'error');
        else pushEntry(tab, d?.text ?? '', 'log');
      });
      return;
    }
    void rokuApi.send(port, command).then((r) => {
      if (!r.success) pushSystemLine(tab, S.portTerminal.sendFailed(r.error || ''), 'error');
    });
  });

  activate(port);
  closePickerTab(); // the pick is made — the new port tab takes the picker's place
  refreshPickerClosable();

  if (kind === 'console') await connectConsole(tab);
  else if (kind === 'cdp') await openTsDebugger(tab);
  else await openWire(tab);
}
/** 9999: show the console lines main already holds (the main window attaches at startup, so most output
 *  predates this tab) and the session's current state, then attach if nobody has. The session is shared
 *  with the Console pane — closing this tab leaves it attached, like the 8081 tab. */
async function openTsDebugger(tab: Tab): Promise<void> {
  if (device.serverUrl) await rokuApi.holdTsDebuggerStream();
  applyTsDebuggerState(tab, tsDebuggerStateNow);
  const live = tsDebuggerStateNow.state === 'attached' || tsDebuggerStateNow.state === 'paused';
  tab.tsBackfill = tsConsoleRoute(device.ip, 0).then((r) => {
    if (!tabs.has(tab.port)) return;
    for (const line of r.data?.lines ?? []) pushTsConsole(tab, line);
    if (live) announceTsState(tab, tsDebuggerStateNow);
  }, () => undefined).finally(() => { tab.tsBackfill = undefined; });
  await tab.tsBackfill;
  if (!live) {
    const r = await tsAttachRoute(device.ip, device.serialNumber);
    if (!tabs.has(tab.port)) return;
    if (!r.success && !(r as { ok?: boolean }).ok) pushSystemLine(tab, S.portTerminal.connectFailed(r.error || ''), 'error');
  }
}
function pushTsConsole(tab: Tab, line: TsConsoleLine): void {
  if (typeof line.seq === 'number') {
    if (line.seq <= (tab.tsSeq ?? 0)) return;
    tab.tsSeq = line.seq;
  }
  // Same parse as the 8085 rows — error/warning colouring from the text, JSON/XML badges — with the CDP
  // level taking precedence whenever the app said more than `log`.
  const parsed = parseConsoleLine(line.text);
  const t = line.type;
  const level = t === 'error' || t === 'assert' ? 'error' : t === 'warning' ? 'warning' : t === 'debug' ? 'debug' : '';
  tab.entries.push({
    text: parsed.text,
    timestamp: null,
    type: level || parsed.type || 'log',
    ...(parsed.structuredTargets ? { structuredTargets: parsed.structuredTargets } : {})
  });
  tab.surface.notifyAppended();
}
function announceTsState(tab: Tab, st: TsDebuggerStatusPayload): void {
  const live = st.state === 'attached' || st.state === 'paused';
  const label = (tab.tsd && tab.statusTextEl.textContent) || st.state || '';
  pushSystemLine(tab, S.portTerminal.debuggerState(label), live ? 'info' : 'warning');
}
function applyTsDebuggerState(tab: Tab, st: TsDebuggerStatusPayload): void {
  const live = st.state === 'attached' || st.state === 'paused';
  const visual = st.state === 'connecting' ? 'connecting' : live ? 'connected' : 'disconnected';
  tab.tsd?.applyStatus(st);
  setTabState(tab, visual, st.state === 'paused' ? S.portTerminal.tsStatusPaused : undefined);
  if (tab.inputEl) {
    tab.inputEl.disabled = !live;
    tab.inputEl.placeholder = st.state === 'paused' ? S.portTerminal.tsEvalPlaceholderFrame : S.portTerminal.tsEvalPlaceholder;
  }
}

async function connectConsole(tab: Tab): Promise<void> {
  setTabState(tab, 'connecting');
  const r = await rokuApi.connect(tab.port);
  if (!tabs.has(tab.port)) return; // closed while dialing
  if (!r.success) {
    setTabState(tab, 'disconnected');
    pushSystemLine(tab, S.portTerminal.connectFailed(r.error || ''), 'error');
    return;
  }
  setTabState(tab, 'connected');
}

function applyDebuggerState(tab: Tab, state: string, announce: boolean): void {
  const attached = ATTACHED_STATES.has(state);
  const visual = state === 'connecting' ? 'connecting' : attached ? 'connected' : 'disconnected';
  setTabState(tab, visual, S.portTerminal.debuggerState(state));
  if (announce) pushSystemLine(tab, S.portTerminal.debuggerState(state), attached ? 'info' : 'warning');
}

async function openWire(tab: Tab): Promise<void> {
  if (device.serverUrl) await rokuApi.holdDebuggerStream();
  applyDebuggerState(tab, debuggerStateNow, false);
  if (!ATTACHED_STATES.has(debuggerStateNow)) pushSystemLine(tab, S.portTerminal.debuggerNotAttached, 'warning');
}

/** Mount the Console tab's debugger sidebar on this pane and wire its REPL bar under the trace —
 *  identical behavior to the main window: attach/detach, step, breakpoints, watches, variables,
 *  Restart, all against the one shared session in main. */
function mountDebugSidebar(tab: Tab): { handle: DebugSidebarHandle; dispose: () => void } {
  bindPanelDevice(tab.paneEl, { ip: device.ip, serialNumber: device.serialNumber, debuggerEnabled: false });
  const handle = setupTelnetDebugSidebar(tab.paneEl, device.ip, {
    isRemote: !!device.serverUrl,
    serverUrl: device.serverUrl ?? null,
    debuggerSupported: true,
    alwaysVisible: true,
    // This tab is a second view of the session the main window's Console sidebar owns — closing
    // it must not detach the debugger.
    detachOnCleanup: false
  });
  const disposers: Array<() => void> = [() => handle.cleanup()];
  // The input row evaluates in the selected frame — only while halted (Roku's EXECUTE needs a stopped thread).
  disposers.push(handle.repl.onAvailabilityChange((stopped) => {
    if (tab.inputEl) tab.inputEl.disabled = !stopped;
  }));
  return {
    handle,
    dispose: () => {
      for (const d of disposers) {
        try { d(); } catch { /* best-effort teardown */ }
      }
    }
  };
}

async function closeTab(port: number): Promise<void> {
  const tab = tabs.get(port);
  if (!tab) return;
  tabs.delete(port);
  tab.debug?.dispose();
  tab.tsd?.dispose();
  tab.surface.dispose();
  tab.tabEl.remove();
  tab.paneEl.remove();
  if (tab.kind === 'console') void rokuApi.disconnect(port);
  else if (tab.kind === 'cdp') { if (device.serverUrl) void rokuApi.releaseTsDebuggerStream(); } // a view of the shared session, like 8081
  else if (device.serverUrl) void rokuApi.releaseDebuggerStream();

  refreshPickerClosable();
  if (tabs.size === 0) {
    activePort = null;
    openPickerTab(); // the default tab returns (and can't be closed while it's alone)
    return;
  }
  if (activePort === port) activate([...tabs.keys()][0]!);
}

async function copyAll(tab: Tab): Promise<void> {
  const text = tab.entries.map((e) => e.text).join('\n');
  if (!text) return;
  await rokuApi.copyToClipboard(text);
}

// ── Wire (8081) formatting ────────────────────────────────────────────────────────────────────

function pad(n: number, w = 2): string {
  return String(n).padStart(w, '0');
}

function formatWire(f: WireFrame): { text: string; type: string } {
  const d = new Date(typeof f.at === 'number' ? f.at : Date.now());
  const ts = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  const arrow = f.dir === 'out' ? '→' : '←';
  const id = f.requestId ? ` #${f.requestId}` : '';
  const bytes = typeof f.bytes === 'number' ? `  ${S.portTerminal.wireBytes(f.bytes)}` : '';
  const err = typeof f.errorCode === 'number' && f.errorCode !== 0 ? `  ${S.portTerminal.wireError(f.errorCode)}` : '';
  const detail = f.detail ? `  ${f.detail}` : '';
  const type = err ? 'error' : f.dir === 'out' ? 'info' : 'log';
  return { text: `${ts}  ${arrow} ${f.name || '?'}${id}${bytes}${err}${detail}`, type };
}

// ── Push subscriptions (one set for the window; routed to tabs by port) ───────────────────────

rokuApi.onTelnetSystemData((p) => {
  if (!isForThisDevice(p)) return;
  const tab = tabs.get(p.port ?? DEFAULT_CONSOLE_PORT);
  if (!tab || tab.kind !== 'console' || typeof p.data !== 'string') return;
  appendChunk(tab, p.data);
});

rokuApi.onTelnetSystemDisconnected((p) => {
  if (!isForThisDevice(p)) return;
  const port = p.port ?? DEFAULT_CONSOLE_PORT;
  const tab = tabs.get(port);
  if (!tab || tab.kind !== 'console') return;
  const wasConnected = tab.connected;
  setTabState(tab, 'disconnected');
  // Roku's text console closes the socket itself on `quit` — and on anything it reads as quit, e.g.
  // an unknown command starting with "q" ("Quit command received, exiting."). Reopen once so a typo
  // doesn't strand the tab; a second drop right after a reopen leaves it to the Reconnect button.
  // A tab the user closed is already out of `tabs`, so it never gets here.
  const now = Date.now();
  if (wasConnected && now - tab.lastAutoReconnectAt > AUTO_RECONNECT_MIN_GAP_MS) {
    tab.lastAutoReconnectAt = now;
    pushSystemLine(tab, S.portTerminal.disconnectedReconnecting, 'warning');
    setTimeout(() => {
      if (tabs.get(port) === tab && !tab.connected) void connectConsole(tab);
    }, AUTO_RECONNECT_DELAY_MS);
    return;
  }
  pushSystemLine(tab, S.portTerminal.disconnected, 'warning');
});

rokuApi.onDebuggerWire((f) => {
  if (!isForThisDevice(f)) return;
  const tab = tabs.get(debugProtocolPort);
  if (!tab) return;
  const { text, type } = formatWire(f);
  pushEntry(tab, text, type);
});

// While attached, Roku routes the channel's print output over the debugger's IO port instead of
// 8085 — that stream belongs in the Console tab, not here. The trace only shows the slice a REPL
// evaluation produces: from the Execute request until its response frame lands (the device prints
// before it answers), so `print 6*7` shows its `42` without the rest of the channel log.
rokuApi.onDebuggerOutput((p) => {
  if (!isForThisDevice(p) || typeof p.text !== 'string') return;
  const tab = tabs.get(debugProtocolPort);
  if (!tab || !tab.replPending) return;
  for (const line of p.text.replace(/\r\n?/g, '\n').split('\n')) {
    if (line) pushEntry(tab, line, 'log');
  }
});

rokuApi.onDebuggerState((p) => {
  if (!isForThisDevice(p) || typeof p.state !== 'string') return;
  const changed = p.state !== debuggerStateNow;
  debuggerStateNow = p.state;
  const tab = tabs.get(debugProtocolPort);
  if (tab && changed) applyDebuggerState(tab, p.state, true);
});

rokuApi.onTsDebuggerState((p) => {
  if (!isForThisDevice(p) || typeof p.state !== 'string') return;
  const prev = tsDebuggerStateNow.state;
  tsDebuggerStateNow = p;
  const tab = tabs.get(tsDebuggerPort);
  if (!tab) return;
  applyTsDebuggerState(tab, p);
  if (p.state !== prev) announceTsState(tab, p);
});
rokuApi.onTsDebuggerConsole((p) => {
  if (!isForThisDevice(p) || typeof p.text !== 'string') return;
  const tab = tabs.get(tsDebuggerPort);
  if (!tab) return;
  const line = p as TsConsoleLine;
  if (tab.tsBackfill) void tab.tsBackfill.then(() => pushTsConsole(tab, line));
  else pushTsConsole(tab, line);
});
rokuApi.onTsDebuggerException((p) => {
  if (!isForThisDevice(p)) return;
  const tab = tabs.get(tsDebuggerPort);
  if (!tab) return;
  const head = p.description || p.text || S.portTerminal.tsExceptionLabel;
  for (const line of head.split('\n')) if (line.trim()) pushEntry(tab, line, 'error');
  // The description usually already carries the `at …` frames; add structured ones only when it did not.
  if (!/\bat\s/.test(head)) {
    for (const f of p.frames ?? []) pushEntry(tab, `    at ${f.functionName || S.portTerminal.tsAnonymousFn} (${f.url}:${f.line}:${f.column})`, 'error');
  }
});
rokuApi.onTsDebuggerHeap((p) => {
  if (!isForThisDevice(p) || typeof p.usedSize !== 'number' || typeof p.totalSize !== 'number') return;
  tabs.get(tsDebuggerPort)?.tsd?.applyHeap({ usedSize: p.usedSize, totalSize: p.totalSize });
});
rokuApi.onTsDebuggerWire((f) => {
  if (!isForThisDevice(f)) return;
  const tab = tabs.get(tsDebuggerPort);
  if (!tab?.trace) return;
  const d = new Date(typeof f.at === 'number' ? f.at : Date.now());
  const ts = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  const id = f.requestId ? ` #${f.requestId}` : '';
  const bytes = typeof f.bytes === 'number' ? `  ${S.portTerminal.wireBytes(f.bytes)}` : '';
  const err = f.error ? `  ${S.portTerminal.tsWireError(f.error)}` : '';
  const detail = f.detail ? `  ${f.detail}` : '';
  // `debug` so the level floor (Warnings & Errors / Errors Only) hides the trace along with the app's debug output.
  pushEntry(tab, `${ts}  ${f.dir === 'out' ? '→' : '←'} ${f.name || '?'}${id}${bytes}${err}${detail}`, f.error ? 'error' : 'debug');
});
// ── Boot ──────────────────────────────────────────────────────────────────────────────────────

newTabBtn.addEventListener('click', () => openPickerTab());

async function main(): Promise<void> {
  applyI18n(document);
  void initLocaleForWindow(rokuApi, () => {
    renderHeader();
    if (pickerTab) {
      const label = pickerTab.tabEl.querySelector('span:nth-child(2)');
      if (label) label.textContent = S.portTerminal.pickerTitle;
      renderPickerCards(pickerTab.gridEl);
    }
  });

  const info = await rokuApi.getInfo();
  if (!info.success || !info.device) {
    openPickerTab();
    if (pickerTab) pickerTab.gridEl.textContent = info.error || S.portTerminal.noPortsAvailable;
    return;
  }
  device = info.device;
  availablePortList = info.ports ?? [];
  customRule = info.custom ?? null;
  if (typeof info.debugProtocolPort === 'number') debugProtocolPort = info.debugProtocolPort;
  if (typeof info.debuggerState === 'string') debuggerStateNow = info.debuggerState;
  if (typeof info.tsDebuggerPort === 'number') tsDebuggerPort = info.tsDebuggerPort;
  if (typeof info.tsDebuggerState === 'string') tsDebuggerStateNow = { state: info.tsDebuggerState as TsDebuggerStatusPayload['state'] };
  renderHeader();
  openPickerTab();
}

attachInstantTooltips(document.body);
mountWindowTitleStrip(() => rokuApi.setPrivacyMode(false));
void main();
