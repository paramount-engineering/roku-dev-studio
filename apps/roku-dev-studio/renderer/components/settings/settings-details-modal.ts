/**
 * Generic "Details" modal for the Settings window: the full story behind a footer status that was
 * too long to show inline (settings.ts `setSectionStatus`). A plain lead sentence, the raw error
 * text in its own copyable block, and a footer with Submit Issue (a prefilled GitHub issue carrying
 * the section, app version, OS and the error) plus an optional follow-up action (e.g. Manual Setup
 * for an MCP client whose config could not be updated). The header close is the only Close.
 */
import { escapeHtml } from '../../modules/utils/dom.js';
import { attachBackdropClickToClose, attachEscToClose } from '../../modules/utils/modal-backdrop-click.js';
import { openModalOverlayActiveFromOpener, closeModalWithOriginMotion } from '../../modules/utils/modal-origin-motion.js';
import { buildGithubIssueUrl, type AppInfo } from '../../modules/errors/crash-report.js';
import { redactSensitive } from '../../modules/errors/redact.js';
import { S } from '@shared/strings/index.js';
import { copyButton } from './mcp-tools-modal.js';

export interface SettingsDetailsAction {
  label: string;
  /** Runs after this modal has closed, so a follow-up modal opens on a clean screen. */
  onClick: () => void;
}

export interface SettingsDetailsContent {
  title: string;
  /** What happened, in words — sits above the block. */
  lead: string;
  /** The raw error / full text — its own copyable block. */
  detail: string;
  action?: SettingsDetailsAction;
  /** Present = a Submit Issue button; `context` lines ("label: value") go under the issue's Environment. */
  issue?: { title: string; context: string[] };
}

type SettingsWindowApi = {
  getAppInfo?: () => Promise<AppInfo>;
  openExternal?: (url: string) => Promise<unknown>;
};

/** Same sections as the crash report's issue body, so maintainers read both the same way. */
function issueBody(c: SettingsDetailsContent, info: AppInfo | null): string {
  const cr = S.crashReport;
  const env = [
    ...(c.issue?.context ?? []),
    `${cr.appVersionLabel}: ${info?.version ?? 'unknown'}`,
    `${cr.platformLabel}: ${`${info?.platform ?? 'unknown'} ${info?.osRelease ?? ''}`.trim()}`
  ];
  return redactSensitive([
    `### ${cr.description}`,
    c.lead,
    '',
    `### ${S.settings.issueErrorHeading}`,
    '```',
    c.detail,
    '```',
    '',
    `### ${cr.environmentSection}`,
    env.map((line) => `- ${line}`).join('\n'),
    '',
    `### ${cr.stepsToReproduce}`,
    `_${cr.stepsToReproducePlaceholder}_`
  ].join('\n'));
}

function submitIssue(c: SettingsDetailsContent): void {
  const api = (window as unknown as { settingsApi?: SettingsWindowApi }).settingsApi;
  Promise.resolve()
    .then(() => api?.getAppInfo?.() ?? null)
    .catch((): AppInfo | null => null)
    .then((info) => {
      void api?.openExternal?.(buildGithubIssueUrl(redactSensitive(c.issue!.title), issueBody(c, info)));
    });
}

export function openSettingsDetailsModal(opener: HTMLElement | null, c: SettingsDetailsContent): void {
  const closeLabel = escapeHtml(S.common.close);
  const footer = c.issue || c.action
    ? `<div class="settings-details-footer">
        ${c.issue ? `<button type="button" class="btn btn-secondary btn-sm settings-details-issue">${escapeHtml(S.settings.statusSubmitIssue)}</button>` : ''}
        ${c.action ? `<button type="button" class="btn btn-primary btn-sm settings-details-action">${escapeHtml(c.action.label)}</button>` : ''}
      </div>`
    : '';
  const overlay = document.createElement('div');
  overlay.className = 'mcp-tools-overlay settings-details-overlay';
  overlay.innerHTML = `
    <div class="settings-details-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(c.title)}">
      <div class="mcp-tools-header">
        <div class="mcp-tools-header-text"><h3>${escapeHtml(c.title)}</h3></div>
        <button type="button" class="modal-close settings-details-close" title="${closeLabel}" aria-label="${closeLabel}"><span aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></button>
      </div>
      <div class="settings-details-body">
        <p class="settings-details-lead">${escapeHtml(c.lead)}</p>
        <div class="settings-details-code"><pre><code>${escapeHtml(c.detail)}</code></pre>${copyButton(S.common.copy, c.detail)}</div>
      </div>
      ${footer}
    </div>`;
  document.body.appendChild(overlay);

  overlay.addEventListener('click', (e) => {
    const copyBtn = (e.target as HTMLElement).closest<HTMLElement>('.mcp-tools-copy');
    if (!copyBtn) return;
    void navigator.clipboard?.writeText(copyBtn.dataset.copy ?? '').then(() => {
      copyBtn.classList.add('is-copied');
      setTimeout(() => copyBtn.classList.remove('is-copied'), 1200);
    });
  });

  openModalOverlayActiveFromOpener(overlay, opener);
  const close = (after?: () => void): void => {
    closeModalWithOriginMotion(overlay, () => {
      overlay.remove();
      detachEsc();
      if (after) after();
    });
  };
  // Shared Escape stack: Escape closes this layer only, never the Settings window behind it.
  const detachEsc = attachEscToClose(() => close());
  attachBackdropClickToClose(overlay, () => close());
  overlay.querySelector('.settings-details-close')?.addEventListener('click', () => close());
  overlay.querySelector('.settings-details-issue')?.addEventListener('click', () => submitIssue(c));
  if (c.action) overlay.querySelector('.settings-details-action')?.addEventListener('click', () => close(c.action!.onClick));
}
