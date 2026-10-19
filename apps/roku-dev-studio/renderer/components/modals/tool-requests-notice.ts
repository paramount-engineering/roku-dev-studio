/**
 * Agent Tool Requests banners in the main window (design §13.2):
 *  - first-launch notice — sent on every load until the user dismisses it or follows its link;
 *    both record it as seen (`noticeSeen()`), so it shows once per install and never again;
 *  - pending reminder — sent once per load, a few seconds in, while New requests are waiting. Not
 *    persisted, so it comes back next launch if something still waits. Its link lands on the newest.
 *
 * Both reuse the update banner's bottom-right toast-tier styles (ensureBannerStyles). Only catalog
 * text is rendered.
 */
import { S } from '@shared/strings/index.js';
import type { ToolRequestsPendingNotice } from '@shared/tool-requests-types.js';
import { registerRetranslate } from '../../modules/ui/retranslate-registry.js';
import { ensureBannerStyles } from './update-notification.js';

const NOTICE_ID = 'rds-tool-requests-notice';
const PENDING_ID = 'rds-tool-requests-pending';
const STYLE_ID = 'rds-tool-requests-notice-style';

const ICON_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M12 2a4 4 0 0 1 4 4v1h1a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3h1V6a4 4 0 0 1 4-4z"/>
  <circle cx="9" cy="13" r="1"/><circle cx="15" cy="13" r="1"/>
</svg>`;

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  // Everything else comes from the update banner's shared `.rds-banner*` rules (ensureBannerStyles).
  style.textContent = `
    .rds-trn-body { line-height: 1.45; }
    .rds-trn-link {
      background: none; border: none; padding: 0; margin: 0; font: inherit; cursor: pointer;
      color: var(--accent-purple); text-decoration: underline; text-underline-offset: 2px;
    }
    .rds-trn-link:hover { opacity: 0.8; }
  `;
  document.head.appendChild(style);
}

type Banner = {
  id: string;
  linkId: string;
  linkLabel(): string;
  /** `linkHtml` is the trusted link-button markup this module builds from `linkLabel()`. */
  body(linkHtml: string): string;
  onLink(): void;
  onDismiss(): void;
};
/** Banners currently on screen, by id — re-rendered on a locale switch. */
const live = new Map<string, Banner>();

function removeBanner(id: string): void {
  live.delete(id);
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('rds-banner-out');
  setTimeout(() => el.remove(), 200);
}

function render(el: HTMLElement, b: Banner): void {
  const link = `<button type="button" class="rds-trn-link" id="${b.linkId}">${b.linkLabel()}</button>`;
  el.innerHTML = `
    <div class="rds-banner-header">
      <div class="rds-banner-icon">${ICON_SVG}</div>
      <div class="rds-banner-text">
        <div class="rds-banner-title">${S.settings.toolRequestsRowTitle}</div>
        <div class="rds-banner-subtitle rds-trn-body">${b.body(link)}</div>
      </div>
      <button type="button" class="rds-banner-dismiss" aria-label="${S.modals.dismiss}">×</button>
    </div>`;
  el.querySelector(`#${b.linkId}`)?.addEventListener('click', b.onLink);
  el.querySelector('.rds-banner-dismiss')?.addEventListener('click', b.onDismiss);
}

function showBanner(b: Banner): void {
  ensureBannerStyles();
  ensureStyles();
  let el = document.getElementById(b.id);
  if (!el) {
    el = document.createElement('div');
    el.id = b.id;
    el.classList.add('rds-banner');
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    // Both banners dock bottom-right; sit above an update banner that is already showing.
    const updateBanner = document.getElementById('rds-update-banner');
    if (updateBanner) el.style.bottom = `${updateBanner.offsetHeight + 32}px`;
    document.body.appendChild(el);
  }
  live.set(b.id, b);
  render(el, b);
}

const markSeen = (): void => void window.rdsToolRequests?.noticeSeen();

const firstLaunch: Banner = {
  id: NOTICE_ID,
  linkId: 'rdsToolRequestsNoticeLink',
  linkLabel: () => S.toolRequests.noticeLink,
  body: (link) => S.toolRequests.noticeBodyHtml(link),
  onLink: () => {
    markSeen();
    removeBanner(NOTICE_ID);
    window.roku?.openSettings?.('mcp-server', 'toolRequestsRow');
  },
  onDismiss: () => {
    markSeen();
    removeBanner(NOTICE_ID);
  }
};

const pending = (p: ToolRequestsPendingNotice): Banner => ({
  id: PENDING_ID,
  linkId: 'rdsToolRequestsPendingLink',
  linkLabel: () => S.toolRequests.pendingNoticeLink,
  body: (link) => S.toolRequests.pendingNoticeBodyHtml(p.count, link),
  onLink: () => {
    removeBanner(PENDING_ID);
    window.roku?.openSettings?.('mcp-server', 'toolRequestsRow', p.latestId);
  },
  onDismiss: () => removeBanner(PENDING_ID)
});

/** Call once at boot (renderer/app.ts). No-op when the preload surface is absent. */
export function initToolRequestsNotice(): void {
  window.rdsToolRequests?.onFirstLaunchNotice(() => showBanner(firstLaunch));
  window.rdsToolRequests?.onPendingNotice?.((p) => {
    if (document.getElementById(NOTICE_ID)) return; // the introduction goes first; remind next launch
    showBanner(pending(p));
  });
  registerRetranslate(() => {
    for (const b of live.values()) {
      const el = document.getElementById(b.id);
      if (el) render(el, b);
    }
  });
}
