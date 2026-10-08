/**
 * Agent Tool Requests first-launch notice (design §13.2).
 *
 * Main sends `IPC.ToolRequestsFirstLaunchNotice` on every main-window load until the user either
 * dismisses the notice or follows its "Settings → MCP Server" link — both record it as seen
 * (`window.rdsToolRequests.noticeSeen()`), so it is shown once per install and never again.
 *
 * Modeled on the update banner (components/modals/update-notification.ts): bottom-right, toast tier
 * (z-index 2000, below modals at 5000), own injected styles. Only catalog text is rendered.
 */
import { S } from '@shared/strings/index.js';
import { registerRetranslate } from '../../modules/ui/retranslate-registry.js';
import { ensureBannerStyles } from './update-notification.js';

const NOTICE_ID = 'rds-tool-requests-notice';
const STYLE_ID = 'rds-tool-requests-notice-style';
const LINK_ID = 'rdsToolRequestsNoticeLink';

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

/** Dismissed or followed: record as seen (forever) and fade the banner out. */
function markSeenAndRemove(): void {
  void window.rdsToolRequests?.noticeSeen();
  const el = document.getElementById(NOTICE_ID);
  if (!el) return;
  el.classList.add('rds-banner-out');
  setTimeout(() => el.remove(), 200);
}

function render(banner: HTMLElement): void {
  const link = `<button type="button" class="rds-trn-link" id="${LINK_ID}">${S.toolRequests.noticeLink}</button>`;
  banner.innerHTML = `
    <div class="rds-banner-header">
      <div class="rds-banner-icon">${ICON_SVG}</div>
      <div class="rds-banner-text">
        <div class="rds-banner-title">${S.settings.toolRequestsRowTitle}</div>
        <div class="rds-banner-subtitle rds-trn-body">${S.toolRequests.noticeBodyHtml(link)}</div>
      </div>
      <button type="button" class="rds-banner-dismiss" aria-label="${S.modals.dismiss}">×</button>
    </div>`;
  banner.querySelector(`#${LINK_ID}`)?.addEventListener('click', () => {
    markSeenAndRemove();
    window.roku?.openSettings?.('mcp-server', 'toolRequestsRow');
  });
  banner.querySelector('.rds-banner-dismiss')?.addEventListener('click', markSeenAndRemove);
}

function showNotice(): void {
  if (document.getElementById(NOTICE_ID)) return;
  ensureBannerStyles();
  ensureStyles();
  const banner = document.createElement('div');
  banner.id = NOTICE_ID;
  banner.classList.add('rds-banner');
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');
  render(banner);
  // Both banners dock bottom-right; sit above an update banner that is already showing.
  const updateBanner = document.getElementById('rds-update-banner');
  if (updateBanner) banner.style.bottom = `${updateBanner.offsetHeight + 32}px`;
  document.body.appendChild(banner);
}

/** Call once at boot (renderer/app.ts). No-op when the preload surface is absent. */
export function initToolRequestsNotice(): void {
  window.rdsToolRequests?.onFirstLaunchNotice(showNotice);
  registerRetranslate(() => {
    const el = document.getElementById(NOTICE_ID);
    if (el) render(el);
  });
}
