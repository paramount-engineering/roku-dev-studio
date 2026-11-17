/**
 * The Dev App card's RSG 2.0 project line — a second fixed 30px slot under "Select Package", shown only while
 * Settings → MCP Server → "Link RSG 2.0 Project Folders" is on and the dev slot holds a TypeScript app (the gate the
 * TS Auto Connect half uses). Unlinked: "Link Project Folder…" opens the folder dialog. Linked: a Rebuild & Install
 * split carrying the project name, whose caret opens Change / Open / Recent Projects / Unlink.
 *
 * Local devices only: the project and its `rk` live on this machine and the rebuild installs over the LAN
 * (main/ipc/rsg-rebuild-handlers.ts). Clicks never reach the dashed zone's package picker.
 */
import { S } from '@shared/strings/index.js';
import { icon, setSafeHTML } from '../../modules/utils/index.js';
import { showToast } from '../../modules/utils/ui.js';
import { attachEscToClose } from '../../modules/utils/modal-backdrop-click.js';
import {
  RSG_APP_CHANGED_EVENT,
  getPanelRsgApp,
  isPanelTsAppRunning,
  refreshRsgAppInfo
} from '../../modules/utils/device-rsg-app.js';
import {
  baseName,
  distName,
  isRsgProjectLinkingEnabled,
  linkRsgProject,
  onRsgProjectLinkingChanged,
  unlinkRsgProject
} from '../../modules/utils/rsg-project-link.js';
import { autoConnectConsoleBeforeLaunch } from './console-auto-connect.js';
import { errMessage } from './dev-app-types.js';

/** How long the button shows "Installed" / "Rebuild Failed" before it reverts (matches the Install split). */
const RESULT_HOLD_MS = 1800;
const RECENT_MAX = 5;

interface Opts {
  ip: string;
  /** False for relay / Cloud Emulator devices — the line never shows for them. */
  local: boolean;
  getSerialNumber: () => string | undefined;
  getPassword: () => string;
  /** Re-read the dev slot after a rebuild landed (sideloaded-app.ts). */
  checkSideloadedApp: () => unknown;
}

export function setupRsgProjectLine(panel: HTMLElement, opts: Opts): void {
  const line = panel.querySelector<HTMLElement>('[data-rsg-project-line]');
  const idle = panel.querySelector<HTMLElement>('[data-rsg-project-idle]');
  const split = panel.querySelector<HTMLElement>('[data-rsg-project-split]');
  const rebuildBtn = panel.querySelector<HTMLButtonElement>('[data-rsg-project-rebuild]');
  const label = panel.querySelector<HTMLElement>('[data-rsg-project-rebuild-label]');
  const nameEl = panel.querySelector<HTMLElement>('[data-rsg-project-name]');
  const caret = panel.querySelector<HTMLButtonElement>('[data-rsg-project-caret]');
  if (!line || !idle || !split || !rebuildBtn || !label || !nameEl || !caret) return;

  let running = false;

  function sync(): void {
    const info = getPanelRsgApp(panel);
    const show = opts.local && isRsgProjectLinkingEnabled() && (!!info || isPanelTsAppRunning(panel));
    line!.hidden = !show;
    if (!show) return;
    const root = info?.projectRoot;
    idle!.hidden = !!root;
    split!.hidden = !root;
    if (root && !running) {
      nameEl!.textContent = baseName(root);
      nameEl!.title = root;
    }
  }
  panel.addEventListener(RSG_APP_CHANGED_EVENT, sync);
  onRsgProjectLinkingChanged(sync);
  sync();

  // The dashed zone opens the package picker for a click on any .install-line — not for this one.
  line.addEventListener('click', (e) => e.stopPropagation());
  const link = (): void => {
    void linkRsgProject(panel, opts.ip, opts.getSerialNumber());
  };
  idle.addEventListener('click', link);
  idle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      link();
    }
  });
  rebuildBtn.addEventListener('click', () => {
    void rebuild();
  });
  caret.addEventListener('click', () => {
    void openMenu();
  });

  function setLabel(html: string): void {
    setSafeHTML(label!, html);
  }

  async function rebuild(): Promise<void> {
    if (running) return;
    const password = opts.getPassword();
    if (!password) {
      showToast(S.devApp.passwordRequired, 'warning', undefined, panel);
      return;
    }
    running = true;
    rebuildBtn!.disabled = true;
    caret!.disabled = true;
    rebuildBtn!.classList.add('is-installing', 'motion-keep');
    setLabel(S.devApp.rsgRebuilding);
    // The name slot carries the latest build line while rk runs.
    const unsub = window.roku.onRsgRebuildOutput((p: { ip: string; line: string }) => {
      if (p.ip !== opts.ip) return;
      nameEl!.textContent = p.line;
      nameEl!.title = p.line;
    }) as () => void;
    let ok = false;
    let text = '';
    try {
      await autoConnectConsoleBeforeLaunch(panel);
      const res = (await window.roku.rsgRebuildInstall(opts.ip, opts.getSerialNumber(), password)) as
        | { ok: true; data?: { result?: { success?: boolean; message?: string; error?: string } } }
        | { ok: false; error: string };
      if (!res.ok) text = res.error;
      else if (res.data?.result?.success === false) text = res.data.result.error || S.devApp.installFailed;
      else {
        ok = true;
        text = res.data?.result?.message || S.devApp.installed;
      }
    } catch (e) {
      text = errMessage(e) || S.devApp.unknownError;
    }
    unsub();
    rebuildBtn!.classList.remove('is-installing', 'motion-keep');
    rebuildBtn!.classList.add('is-result', ok ? 'is-result-success' : 'is-result-error');
    setLabel((ok ? '✓ ' : '✗ ') + (ok ? S.devApp.installed : S.devApp.rsgRebuildFailed));
    showToast(text, ok ? 'success' : 'error', undefined, panel);
    if (ok) {
      void refreshRsgAppInfo(panel);
      void opts.checkSideloadedApp();
    }
    window.setTimeout(() => {
      rebuildBtn!.classList.remove('is-result', 'is-result-success', 'is-result-error');
      setLabel(icon('refresh', 'icon-xs') + ' ' + S.devApp.rsgRebuildInstall);
      rebuildBtn!.disabled = false;
      caret!.disabled = false;
      running = false;
      sync();
    }, RESULT_HOLD_MS);
  }

  // ── Caret menu: fixed under the caret (the card column scrolls), one Escape layer, outside click closes. ──
  let menu: HTMLElement | null = null;
  let disposeMenu: (() => void) | null = null;
  function closeMenu(): void {
    disposeMenu?.();
    disposeMenu = null;
    menu?.remove();
    menu = null;
    caret!.setAttribute('aria-expanded', 'false');
  }
  function item(text: string, run: () => void, cls = ''): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `rsg-project-menu-item${cls ? ` ${cls}` : ''}`;
    b.setAttribute('role', 'menuitem');
    b.textContent = text;
    b.addEventListener('click', () => {
      closeMenu();
      run();
    });
    return b;
  }
  function div(cls: string, text?: string): HTMLElement {
    const d = document.createElement('div');
    d.className = cls;
    if (text !== undefined) d.textContent = text;
    return d;
  }
  async function openMenu(): Promise<void> {
    if (menu) {
      closeMenu();
      return;
    }
    const info = getPanelRsgApp(panel);
    const root = info?.projectRoot;
    if (!root) return;
    const serial = opts.getSerialNumber();
    let recent: string[] = [];
    try {
      const r = (await window.roku.rsgProjectRecent()) as { ok: boolean; data?: string[] };
      recent = (r.ok && Array.isArray(r.data) ? r.data : []).filter((p) => p !== root).slice(0, RECENT_MAX);
    } catch {
      /* no recent list — the menu still opens */
    }
    const m = div('rsg-project-menu');
    m.setAttribute('role', 'menu');
    const head = div('rsg-project-menu-head', root);
    head.title = root;
    m.append(
      head,
      div(`rsg-project-menu-sub${info?.bundleDir ? '' : ' is-warn'}`, info?.bundleDir ? distName(info.bundleDir) : S.devApp.rsgProjectNoBuild),
      item(S.devApp.rsgProjectChange, link),
      item(S.devApp.rsgProjectOpen, () => {
        void window.roku.rsgProjectOpen(root);
      })
    );
    if (recent.length) {
      m.append(div('rsg-project-menu-sep'), div('rsg-project-menu-label', S.devApp.rsgProjectRecent));
      for (const p of recent) {
        const it = item(baseName(p), () => {
          void linkRsgProject(panel, opts.ip, serial, p);
        }, 'is-mono');
        it.title = p;
        m.append(it);
      }
    }
    m.append(
      div('rsg-project-menu-sep'),
      item(S.devApp.rsgProjectUnlink, () => {
        void unlinkRsgProject(panel, opts.ip, serial);
      }, 'is-danger')
    );
    document.body.append(m);
    menu = m;
    const r = caret!.getBoundingClientRect();
    const h = m.offsetHeight;
    const below = r.bottom + 4 + h <= window.innerHeight;
    m.style.top = `${below ? r.bottom + 4 : Math.max(4, r.top - 4 - h)}px`;
    m.style.right = `${Math.max(4, window.innerWidth - r.right)}px`;
    caret!.setAttribute('aria-expanded', 'true');
    const onOutside = (e: MouseEvent): void => {
      const t = e.target as Node;
      if (menu && !menu.contains(t) && !caret!.contains(t)) closeMenu();
    };
    document.addEventListener('mousedown', onOutside, true);
    const offEsc = attachEscToClose(closeMenu);
    disposeMenu = () => {
      document.removeEventListener('mousedown', onOutside, true);
      offEsc();
    };
    (m.querySelector('.rsg-project-menu-item') as HTMLElement | null)?.focus();
  }
}
