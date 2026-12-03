/**
 * Application Packager window (renderer). Bootstrap mirrors fiddle.ts: the `window.packager`
 * preload bridge, `ready()` → `onInit` with the device snapshot, and the Fiddle device pushes
 * keep the picker current. Everything shown for a device comes from one `inspectDevice` call
 * (key id, dev slot, the Packager page's installed / packaged lines). Every snapshot device is
 * listed — LAN, RDS Relay (`serverUrl`, shown with the Fiddle's remote prefix) and cloud (its `ip`
 * is the serial); main picks the transport from `{ ip, serverUrl }`.
 */

import { S, applyI18n } from '@shared/strings/index.js';
import { defaultPackageFileName } from '@shared/package-file-name.js';
import { rendererWarn } from '../../modules/utils/logger.js';
import { attachInstantTooltips } from '../../modules/utils/instant-tooltip.js';
import { mountWindowTitleStrip } from '../../modules/utils/window-title-strip.js';
import { confirmModal } from '../../modules/utils/confirm-modal.js';
import { attachBackdropClickToClose, attachEscToClose } from '../../modules/utils/modal-backdrop-click.js';
import { closeModalWithOriginMotion, playModalOpenMotion, prepareModalOpenOrigin } from '../../modules/utils/modal-origin-motion.js';
import { initLocaleForWindow } from '../../modules/utils/locale-live.js';
import { installCrashCapture } from '../../modules/errors/install.js';
import { maskSensitiveTextNodes } from '../../modules/utils/privacy-mask.js';

export {};

interface DeviceEntry { id: string; ip: string; serial?: string; name: string; modelName?: string; isRemote: boolean; serverUrl?: string | null; password?: string }
interface DeviceState {
  devId: string | null;
  devApp: { name: string; version: string } | null;
  installedApp: string | null;
  packagedApp: string | null;
  needsPassword: boolean;
}
type Fail = { success: false; error: string; authFailed?: boolean };
type Op<T> = ({ success: true } & T) | Fail;
/** What main needs to reach a device (packager-handlers.ts `resolveTarget`). */
type DeviceTarget = { ip: string; serverUrl?: string | null };

interface PackagerBridge {
  setPrivacyMode?: (enabled: boolean) => Promise<unknown>;
  ready: () => void;
  refreshDevices: () => void;
  inspectDevice: (p: DeviceTarget & { password: string }) => Promise<Op<DeviceState>>;
  createPackage: (p: DeviceTarget & { password: string; signingPassword: string; appName: string; appVersion: string; folder: string; fileName: string }) => Promise<Op<{ outFile: string; size: number }>>;
  rekey: (p: DeviceTarget & { password: string; signingPassword: string; pkgPath: string }) => Promise<Op<{ devId: string | null }>>;
  genkey: (p: DeviceTarget) => Promise<Op<{ devId: string; password: string }>>;
  chooseFolder: (current: string | null) => Promise<string | null>;
  choosePkg: () => Promise<string | null>;
  reveal: (file: string) => Promise<void>;
  signingSecret: (p: { devId: string; action: 'get' | 'set' | 'delete'; password?: string }) => Promise<string | null>;
  onInit: (cb: (d: { devices?: DeviceEntry[]; initialDeviceId?: string | null; folder?: string }) => void) => () => void;
  onDevicesUpdate: (cb: (d: { devices?: DeviceEntry[] }) => void) => () => void;
  onScanStatus: (cb: (d: { scanning: boolean }) => void) => () => void;
  getPrivacyMode?: () => Promise<{ enabled: boolean }>;
  onPrivacyModeChanged?: (cb: (enabled: boolean) => void) => () => void;
  getSetting: (key: string) => Promise<unknown>;
  getAppInfo: () => Promise<unknown>;
  openExternal: (url: string) => Promise<unknown>;
}

declare global {
  interface Window { packager?: PackagerBridge }
}

const PRIVACY_IP_MASK = '•••.•••.•••.•••';

function bridge(): PackagerBridge {
  const b = window.packager;
  if (!b) throw new Error('window.packager bridge is not available (preload failed).');
  return b;
}
function qs<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not found`);
  return el as T;
}
const baseName = (p: string): string => p.split(/[\\/]/).pop() || p;
/** What main/ipc/packager-handlers.ts will actually save the typed name as (no path parts, `.pkg` once). */
const finalFileName = (typed: string): string => `${baseName(typed).replace(/\.pkg$/i, '').trim() || 'app'}.pkg`;

const els = {
  deviceSelect: qs<HTMLSelectElement>('pkDeviceSelect'),
  refreshBtn: qs<HTMLButtonElement>('pkRefreshBtn'),
  badge: qs<HTMLElement>('pkKeyBadge'),
  badgeText: qs<HTMLElement>('pkKeyBadgeText'),
  copyBtn: qs<HTMLButtonElement>('pkCopyDevId'),
  rekeyBtn: qs<HTMLButtonElement>('pkRekeyBtn'),
  genkeyBtn: qs<HTMLButtonElement>('pkGenkeyBtn'),
  appSub: qs<HTMLElement>('pkAppSub'),
  body: qs<HTMLElement>('pkPackageBody'),
  note: qs<HTMLElement>('pkNote'),
  noteText: qs<HTMLElement>('pkNoteText'),
  password: qs<HTMLInputElement>('pkSigningPassword'),
  rememberBtn: qs<HTMLButtonElement>('pkRememberBtn'),
  folderPath: qs<HTMLElement>('pkFolderPath'),
  chooseFolder: qs<HTMLButtonElement>('pkChooseFolder'),
  fileName: qs<HTMLInputElement>('pkFileName'),
  savedAs: qs<HTMLElement>('pkSavedAs'),
  createBtn: qs<HTMLButtonElement>('pkCreateBtn'),
  clearBtn: qs<HTMLButtonElement>('pkClearBtn'),
  activity: qs<HTMLElement>('pkActivity'),
  prompt: qs<HTMLElement>('pkPromptModal'),
  promptTitle: qs<HTMLElement>('pkPromptTitle'),
  promptDevice: qs<HTMLElement>('pkPromptDevice'),
  promptHint: qs<HTMLElement>('pkPromptHint'),
  promptInput: qs<HTMLInputElement>('pkPromptInput'),
  promptError: qs<HTMLElement>('pkPromptError'),
  promptSubmit: qs<HTMLButtonElement>('pkPromptSubmit'),
  promptCancel: qs<HTMLButtonElement>('pkPromptCancel'),
  promptClose: qs<HTMLButtonElement>('pkPromptClose')
};

const ctx = {
  devices: [] as DeviceEntry[],
  selectedId: null as string | null,
  state: null as DeviceState | null,
  /** Developer id whose keychain entry currently fills the password field (so reloads don't clobber typing). */
  secretForDevId: null as string | null,
  folder: null as string | null,
  remember: false,
  /** Default file name the field was last filled with — only an app change re-fills it over the user's edits. */
  fileNameFor: '',
  busy: false,
  privacy: false,
  loadSeq: 0,
  /** Developer passwords entered in the prompt — this window's life only, never persisted. */
  sessionPasswords: new Map<string, string>()
};

const selectedDevice = (): DeviceEntry | null => ctx.devices.find((d) => d.id === ctx.selectedId) ?? null;
const devPassword = (d: DeviceEntry): string => d.password || ctx.sessionPasswords.get(d.id) || '';
const target = (d: DeviceEntry): DeviceTarget => ({ ip: d.ip, serverUrl: d.serverUrl ?? null });

// ---------------------------------------------------------------- Activity log

type LineKind = 'system' | 'user' | 'ok' | 'error';
type Action = { label: string; onClick: (btn: HTMLButtonElement) => void; data?: Record<string, string> };
function line(kind: LineKind, text: string, extra?: { secret?: string; actions?: Action[] }): void {
  const div = document.createElement('div');
  div.className = `term-line ${kind}`;
  div.appendChild(document.createTextNode(text));
  maskSensitiveTextNodes(div); // file paths in "Saved …" lines follow Privacy Mode
  if (extra?.secret) {
    div.appendChild(document.createTextNode(' '));
    const s = document.createElement('span');
    s.className = 'pk-mono privacy-sensitive';
    s.textContent = extra.secret;
    div.appendChild(s);
  }
  for (const a of extra?.actions ?? []) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'term-link';
    b.textContent = a.label;
    Object.assign(b.dataset, a.data);
    b.addEventListener('click', () => a.onClick(b));
    div.appendChild(b);
  }
  els.activity.appendChild(div);
  els.activity.scrollTop = els.activity.scrollHeight;
}
/** Clipboard write + a visible "Copied" beat on the control that was clicked. */
function copyWithFeedback(value: string, show: () => void, restore: () => void): void {
  void navigator.clipboard.writeText(value);
  show();
  window.setTimeout(restore, 1200);
}
const copyAction = (value: string): Action => ({
  label: S.common.copy,
  onClick: (btn) => copyWithFeedback(value, () => { btn.textContent = S.packager.copied; }, () => { btn.textContent = S.common.copy; })
});
/** "Remember" on a generated key's password line: saves it for that id and turns the Package card's save toggle on. */
const rememberAction = (devId: string, password: string): Action => ({
  label: S.packager.rememberAction,
  data: { action: 'remember', devId },
  onClick: async (btn) => {
    await saveSecret(devId, password, true);
    btn.dataset.saved = '1';
    if (ctx.state?.devId === devId) ctx.remember = true;
    renderState();
  }
});

// ---------------------------------------------------------------- Rendering

function renderDevices(devices: DeviceEntry[], preserveSelection = true, forcedId: string | null = null): void {
  const prev = preserveSelection ? ctx.selectedId : null;
  ctx.devices = devices;
  const sel = els.deviceSelect;
  sel.innerHTML = '';
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = devices.length ? S.fiddle.selectDevice : S.fiddle.noDevices;
  placeholder.disabled = true;
  sel.appendChild(placeholder);
  for (const d of devices) {
    const opt = document.createElement('option');
    opt.value = d.id;
    opt.textContent = `${d.isRemote ? S.fiddle.remotePrefix : ''}${d.name || d.modelName || S.fiddle.deviceFallbackName} (${ctx.privacy ? PRIVACY_IP_MASK : d.ip})`;
    sel.appendChild(opt);
  }
  const next = forcedId && devices.some((d) => d.id === forcedId) ? forcedId : prev && devices.some((d) => d.id === prev) ? prev : null;
  sel.value = next ?? '';
  if (next !== ctx.selectedId) {
    ctx.selectedId = next;
    void loadDevice();
  } else {
    renderState();
  }
}

function renderState(): void {
  const d = selectedDevice();
  const st = ctx.state;
  const devId = st?.devId ?? null;
  const app = st?.devApp ?? null;

  els.badge.hidden = !d || !st;
  els.badge.classList.toggle('none', !devId);
  els.badgeText.textContent = devId ?? S.packager.keyBadgeNone;
  els.badge.title = devId ? S.packager.keyBadgeTitle : '';

  els.appSub.textContent = app ? S.packager.appSubtitle(app.name, app.version) : d && st ? S.packager.noAppSubtitle : '';
  els.appSub.classList.toggle('empty', !app);
  const noteText = d && st && !app ? S.packager.installNote : d && st && !devId ? S.packager.needsKeyNote : '';
  els.note.hidden = !noteText;
  els.noteText.textContent = noteText;
  els.note.querySelector('use')?.setAttribute('href', app ? '#icon-warning' : '#icon-info');

  const ready = !!d && !!app && !!devId;
  els.body.classList.toggle('pk-dim', !!d && !!st && !ready);
  els.createBtn.disabled = !ready || ctx.busy;
  els.rekeyBtn.disabled = !d || ctx.busy;
  els.genkeyBtn.disabled = !d || ctx.busy;
  els.rememberBtn.setAttribute('aria-pressed', String(ctx.remember));
  for (const b of els.activity.querySelectorAll<HTMLButtonElement>('[data-action="remember"]')) {
    const on = b.dataset.devId === devId ? ctx.remember : b.dataset.saved === '1';
    b.textContent = on ? S.packager.rememberedAction : S.packager.rememberAction;
    b.disabled = on;
  }

  els.folderPath.textContent = ctx.folder ?? S.packager.noFolder;
  els.folderPath.classList.toggle('empty', !ctx.folder);
  const defaultName = app ? defaultPackageFileName(app.name, app.version) : '';
  if (defaultName !== ctx.fileNameFor) {
    ctx.fileNameFor = defaultName;
    els.fileName.value = defaultName;
  }
  els.fileName.disabled = !app;
  els.savedAs.hidden = !app;
  // "Will be saved as <file> in this folder." with the file name in mono: split the template around the name.
  const [before, after] = S.packager.savedAsHint('\u0000').split('\u0000');
  els.savedAs.textContent = before ?? '';
  const mono = document.createElement('span');
  mono.className = 'pk-mono';
  mono.textContent = finalFileName(els.fileName.value || defaultName);
  els.savedAs.appendChild(mono);
  els.savedAs.appendChild(document.createTextNode(after ?? ''));
}

// ---------------------------------------------------------------- Device state

async function loadDevice(): Promise<void> {
  const d = selectedDevice();
  ctx.state = null;
  renderState();
  if (!d) return;
  const seq = ++ctx.loadSeq;
  line('system', S.packager.checkingLine(d.name));
  const r = await bridge().inspectDevice({ ...target(d), password: devPassword(d) });
  if (seq !== ctx.loadSeq) return;
  if (!r.success) {
    line('error', S.packager.errorLine(r.error));
    return;
  }
  ctx.state = r;
  if (r.devId) line('system', S.packager.keyLine, { secret: r.devId });
  else line('system', S.packager.keyNoneLine);
  line('system', r.devApp ? S.packager.appLine(r.devApp.name, r.devApp.version) : S.packager.appNoneLine);
  if (r.packagedApp) line('system', S.packager.lastPackageLine(r.packagedApp));
  if (r.devId !== ctx.secretForDevId) {
    ctx.secretForDevId = r.devId;
    const saved = r.devId ? await bridge().signingSecret({ devId: r.devId, action: 'get' }) : null;
    if (seq !== ctx.loadSeq) return;
    els.password.value = saved ?? '';
    ctx.remember = !!saved;
  }
  renderState();
}

async function saveSecret(devId: string | null, password: string, announce: boolean): Promise<void> {
  if (!devId || !password) return;
  await bridge().signingSecret({ devId, action: 'set', password });
  if (announce) line('system', S.packager.passwordSavedLine, { secret: devId });
}

// ---------------------------------------------------------------- Prompt modal (developer password / rekey password)

function promptPassword(opts: { title: string; hint: string; device: DeviceEntry; submitLabel: string; danger?: boolean; opener: HTMLElement | null }): Promise<string | null> {
  return new Promise((resolve) => {
    const { prompt: overlay, promptInput: input, promptSubmit: submit } = els;
    els.promptTitle.textContent = opts.title;
    els.promptDevice.textContent = opts.device.name;
    els.promptHint.textContent = opts.hint;
    submit.textContent = opts.submitLabel;
    submit.className = `btn ${opts.danger ? 'btn-danger' : 'btn-primary'}`;
    input.value = '';
    els.promptError.hidden = true;

    let settled = false;
    const settle = (value: string | null): void => {
      if (settled) return;
      settled = true;
      detachEsc();
      detachBackdrop();
      submit.removeEventListener('click', onSubmit);
      els.promptCancel.removeEventListener('click', onCancel);
      els.promptClose.removeEventListener('click', onCancel);
      input.removeEventListener('keydown', onKey);
      closeModalWithOriginMotion(overlay, () => {
        overlay.hidden = true;
        overlay.setAttribute('aria-hidden', 'true');
        resolve(value);
      });
    };
    const onSubmit = (): void => {
      if (!input.value) {
        input.focus();
        return;
      }
      settle(input.value);
    };
    const onCancel = (): void => settle(null);
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Enter') onSubmit();
    };
    const detachEsc = attachEscToClose(onCancel);
    const detachBackdrop = attachBackdropClickToClose(overlay, onCancel);
    submit.addEventListener('click', onSubmit);
    els.promptCancel.addEventListener('click', onCancel);
    els.promptClose.addEventListener('click', onCancel);
    input.addEventListener('keydown', onKey);

    prepareModalOpenOrigin(overlay, opts.opener);
    overlay.hidden = false;
    overlay.setAttribute('aria-hidden', 'false');
    playModalOpenMotion(overlay);
    window.setTimeout(() => input.focus(), 20);
  });
}

async function ensureDevPassword(d: DeviceEntry, opener: HTMLElement | null): Promise<string | null> {
  const known = devPassword(d);
  if (known) return known;
  const entered = await promptPassword({ title: S.packager.devPasswordTitle, hint: S.packager.devPasswordHint, device: d, submitLabel: S.packager.continueBtn, opener });
  if (entered) ctx.sessionPasswords.set(d.id, entered);
  return entered;
}

/** Run a device operation with the busy state held; an auth failure drops the session password so the next try re-prompts. */
async function withBusy<T extends { success: boolean }>(d: DeviceEntry, run: () => Promise<T>): Promise<T> {
  ctx.busy = true;
  renderState();
  try {
    const r = await run();
    if (!r.success && (r as Fail).authFailed) ctx.sessionPasswords.delete(d.id);
    return r;
  } finally {
    ctx.busy = false;
    renderState();
  }
}

// ---------------------------------------------------------------- Actions

async function createPackage(opener: HTMLElement): Promise<void> {
  const d = selectedDevice();
  const app = ctx.state?.devApp;
  if (!d || !app || !ctx.state?.devId) return;
  const signingPassword = els.password.value;
  if (!signingPassword) {
    line('error', S.packager.enterSigningPassword);
    els.password.focus();
    return;
  }
  if (!ctx.folder) {
    ctx.folder = await bridge().chooseFolder(null);
    renderState();
    if (!ctx.folder) {
      line('error', S.packager.chooseFolderFirst);
      return;
    }
  }
  const password = await ensureDevPassword(d, opener);
  if (!password) return line('system', S.packager.canceledLine);
  line('user', S.packager.packagingLine(app.name, app.version));
  const fileName = els.fileName.value.trim() || ctx.fileNameFor;
  const r = await withBusy(d, () => bridge().createPackage({ ...target(d), password, signingPassword, appName: app.name, appVersion: app.version, folder: ctx.folder!, fileName }));
  if (!r.success) return line('error', S.packager.errorLine(r.error));
  const outFile = r.outFile;
  line('ok', S.packager.savedLine(outFile), { actions: [{ label: S.packager.revealInFolder, onClick: () => void bridge().reveal(outFile) }] });
  if (ctx.remember) await saveSecret(ctx.state.devId, signingPassword, false);
}

async function rekey(opener: HTMLElement): Promise<void> {
  const d = selectedDevice();
  if (!d) return;
  const pkgPath = await bridge().choosePkg();
  if (!pkgPath) return;
  const signingPassword = await promptPassword({
    title: S.packager.rekeyTitle, hint: S.packager.rekeyHint(baseName(pkgPath)), device: d, submitLabel: S.packager.rekeyBtn, danger: true, opener
  });
  if (!signingPassword) return line('system', S.packager.canceledLine);
  const password = await ensureDevPassword(d, opener);
  if (!password) return line('system', S.packager.canceledLine);
  line('user', S.packager.rekeyingLine(baseName(pkgPath)));
  const r = await withBusy(d, () => bridge().rekey({ ...target(d), password, signingPassword, pkgPath }));
  if (!r.success) return line('error', S.packager.errorLine(r.error));
  line('ok', S.packager.rekeyedLine, { secret: r.devId ?? '…' });
  // The password that unlocked that package is now this device's signing password.
  els.password.value = signingPassword;
  ctx.secretForDevId = r.devId;
  if (ctx.remember) await saveSecret(r.devId, signingPassword, true);
  await loadDevice();
}

async function genkey(opener: HTMLElement): Promise<void> {
  const d = selectedDevice();
  if (!d) return;
  const ok = await confirmModal({ title: S.packager.genkeyConfirmTitle, body: S.packager.genkeyConfirmBody(d.name), confirmLabel: S.packager.genkeyConfirmBtn, danger: true, opener });
  if (!ok) return;
  line('user', S.packager.generatingLine);
  const r = await withBusy(d, () => bridge().genkey(target(d)));
  if (!r.success) return line('error', S.packager.errorLine(r.error));
  line('ok', S.packager.genkeyIdLabel, { secret: r.devId, actions: [copyAction(r.devId)] });
  line('ok', S.packager.genkeyPasswordLabel, { secret: r.password, actions: [copyAction(r.password), rememberAction(r.devId, r.password)] });
  // Roku shows this password exactly once: it goes straight into the field; Remember (here or the field's toggle) saves it.
  els.password.value = r.password;
  ctx.secretForDevId = r.devId;
  ctx.remember = false;
  await loadDevice();
}

async function toggleRemember(): Promise<void> {
  const devId = ctx.state?.devId ?? null;
  ctx.remember = !ctx.remember;
  renderState();
  if (!devId) return;
  if (ctx.remember) await saveSecret(devId, els.password.value, !!els.password.value);
  else {
    await bridge().signingSecret({ devId, action: 'delete' });
    line('system', S.packager.passwordForgotLine);
  }
}

// ---------------------------------------------------------------- Bootstrap

function bindEvents(): void {
  els.deviceSelect.addEventListener('change', () => {
    ctx.selectedId = els.deviceSelect.value || null;
    void loadDevice();
  });
  els.refreshBtn.addEventListener('click', () => bridge().refreshDevices());
  els.copyBtn.addEventListener('click', () => {
    const devId = ctx.state?.devId;
    if (!devId) return;
    const use = els.copyBtn.querySelector('use');
    copyWithFeedback(devId,
      () => { use?.setAttribute('href', '#icon-check'); els.copyBtn.title = S.packager.copied; },
      () => { use?.setAttribute('href', '#icon-copy'); els.copyBtn.title = S.packager.copyDevId; });
  });
  els.rekeyBtn.addEventListener('click', () => void rekey(els.rekeyBtn));
  els.genkeyBtn.addEventListener('click', () => void genkey(els.genkeyBtn));
  els.createBtn.addEventListener('click', () => void createPackage(els.createBtn));
  els.rememberBtn.addEventListener('click', () => void toggleRemember());
  els.fileName.addEventListener('input', renderState);
  els.password.addEventListener('change', () => {
    if (ctx.remember) void saveSecret(ctx.state?.devId ?? null, els.password.value, false);
  });
  els.chooseFolder.addEventListener('click', async () => {
    const picked = await bridge().chooseFolder(ctx.folder);
    if (picked) ctx.folder = picked;
    renderState();
  });
  els.clearBtn.addEventListener('click', () => {
    els.activity.textContent = '';
  });
  els.password.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !els.createBtn.disabled) void createPackage(els.createBtn);
  });
}

function applyPrivacyMode(enabled: boolean): void {
  if (ctx.privacy === enabled) return;
  ctx.privacy = enabled;
  document.body.classList.toggle('privacy-mode', enabled);
  renderDevices(ctx.devices, true);
}

function main(): void {
  const b = bridge();
  installCrashCapture({ windowName: 'packager', getSetting: b.getSetting, getAppInfo: b.getAppInfo, openExternal: b.openExternal });
  bindEvents();
  if (typeof b.getPrivacyMode === 'function') {
    b.getPrivacyMode().then((r) => applyPrivacyMode(!!r?.enabled)).catch((err: unknown) => rendererWarn('[Packager] getPrivacyMode failed:', err));
  }
  b.onPrivacyModeChanged?.((enabled) => applyPrivacyMode(enabled));
  b.onScanStatus(({ scanning }) => els.refreshBtn.classList.toggle('scanning', !!scanning));
  applyI18n(document);
  void initLocaleForWindow(b as Parameters<typeof initLocaleForWindow>[0], () => {
    renderDevices(ctx.devices, true);
    renderState();
  });
  b.onInit((payload) => {
    ctx.folder = typeof payload?.folder === 'string' && payload.folder ? payload.folder : null;
    renderDevices(Array.isArray(payload?.devices) ? payload.devices : [], false, payload?.initialDeviceId || null);
  });
  b.onDevicesUpdate((payload) => renderDevices(Array.isArray(payload?.devices) ? payload.devices : [], true));
  b.ready();
}

attachInstantTooltips(document.body);
mountWindowTitleStrip(() => window.packager?.setPrivacyMode?.(false));
main();
