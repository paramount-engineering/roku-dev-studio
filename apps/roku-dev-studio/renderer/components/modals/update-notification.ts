/**
 * Update notification banner — mounts into the DOM when a new version is detected.
 *
 * Flow:
 *   idle → checking → available → [user clicks Download] → downloading → ready → [user clicks Restart]
 *
 * The banner appears in the bottom-right corner and can be dismissed (except when
 * a download is in progress or an update is ready to install).
 */

import { showToast } from '../../modules/utils/ui.js';
import { attachBackdropClickToClose } from '../../modules/utils/modal-backdrop-click.js';
import { animateHeight, scrollBehavior } from '../../modules/utils/dom.js';
import { prepareModalOpenOrigin, playModalOpenMotion, closeModalWithOriginMotion, MODAL_ORIGIN_MOTION_FALLBACK_MS } from '../../modules/utils/modal-origin-motion.js';
import { registerRetranslate } from '../../modules/ui/retranslate-registry.js';
import { S, getLocale } from '@shared/strings/index.js';
import { GITHUB_REPO_URL } from '@shared/github-repo.js';

interface UpdaterStatus {
  type: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'ready' | 'error';
  version?: string;
  percent?: number;
  bytesPerSecond?: number;
  message?: string;
  needsManualDownload?: boolean;
  notifyNoUpdate?: boolean;
  currentVersion?: string;
  ahead?: boolean;
  reason?: 'asset-missing' | 'http' | 'checksum' | 'offline' | 'no-release' | 'github-unavailable';
  httpStatus?: number;
  stage?: 'check' | 'download';
  detail?: string;
}

const BANNER_ID = 'rds-update-banner';
const BANNER_CLASS = 'rds-update-banner';
const LATEST_RELEASE_URL = `${GITHUB_REPO_URL}/releases/latest`;
const RELEASE_NOTES_MODAL_ID = 'rds-release-notes-modal';

type ReleaseEntry = {
  version: string;
  title: string;
  body: string;
  htmlUrl: string;
  publishedAt: string | null;
};

type LatestReleaseInfo = {
  /** The newest published release (also `releases[0]` whenever that list is non-empty). */
  latest: ReleaseEntry;
  /** The running build's version as the updater sees it (dev is pinned to 1.0.0). */
  currentVersion: string | null;
  /** Every published release newer than `currentVersion`, newest first. */
  releases: ReleaseEntry[];
};

let cachedLatestReleaseInfo: LatestReleaseInfo | null = null;
// In-flight fetch so a prefetch (when the banner appears) and a click-open share
// one request, and so the modal can await the same promise instead of re-fetching.
let latestReleaseInfoPromise: Promise<LatestReleaseInfo> | null = null;

function formatBytes(bps: number): string {
  if (bps > 1024 * 1024) return `${(bps / 1024 / 1024).toFixed(1)} MB/s`;
  if (bps > 1024) return `${(bps / 1024).toFixed(0)} KB/s`;
  return `${bps.toFixed(0)} B/s`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineMarkdown(line: string): string {
  let html = escapeHtml(line);

  // Inline code first so later formatting does not affect code spans.
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Links: [label](https://...)
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  // Bold
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  // Italic
  html = html.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  html = html.replace(/_([^_\n]+)_/g, '<em>$1</em>');

  return html;
}

function renderReleaseNotesBody(body: string): string {
  // Strip everything from the first horizontal rule (---) onwards — the release
  // body convention uses this to separate the human-readable notes from the
  // auto-generated downloads/installation table.
  const withoutSuffix = (body || '').replace(/\r\n?/g, '\n').replace(/\n---[\s\S]*$/, '');
  const trimmed = withoutSuffix.trim();
  if (!trimmed) return `<p>${S.modals.noReleaseNotes}</p>`;

  const lines = trimmed.split('\n');
  const out: string[] = [];
  let inCode = false;
  let codeLines: string[] = [];
  let inUl = false;
  let inOl = false;
  let inQuote = false;
  let quoteLines: string[] = [];

  function closeLists() {
    if (inUl) {
      out.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      out.push('</ol>');
      inOl = false;
    }
  }

  function closeQuote() {
    if (!inQuote) return;
    out.push(`<blockquote>${quoteLines.map((l) => `<p>${formatInlineMarkdown(l)}</p>`).join('')}</blockquote>`);
    inQuote = false;
    quoteLines = [];
  }

  for (const rawLine of lines) {
    const line = rawLine ?? '';
    const fence = line.match(/^```/);
    if (fence) {
      closeLists();
      closeQuote();
      if (inCode) {
        out.push(`<pre class="rds-release-notes-code"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        inCode = false;
        codeLines = [];
      } else {
        inCode = true;
      }
      continue;
    }

    if (inCode) {
      codeLines.push(line);
      continue;
    }

    if (!line.trim()) {
      closeLists();
      closeQuote();
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      closeLists();
      closeQuote();
      const level = heading[1].length;
      out.push(`<h${level}>${formatInlineMarkdown(heading[2].trim())}</h${level}>`);
      continue;
    }

    const quote = line.match(/^>\s?(.*)$/);
    if (quote) {
      closeLists();
      if (!inQuote) {
        inQuote = true;
        quoteLines = [];
      }
      quoteLines.push(quote[1]);
      continue;
    }

    const ul = line.match(/^[-*+]\s+(.+)$/);
    if (ul) {
      closeQuote();
      if (inOl) {
        out.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        out.push('<ul>');
        inUl = true;
      }
      out.push(`<li>${formatInlineMarkdown(ul[1].trim())}</li>`);
      continue;
    }

    const ol = line.match(/^\d+\.\s+(.+)$/);
    if (ol) {
      closeQuote();
      if (inUl) {
        out.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        out.push('<ol>');
        inOl = true;
      }
      out.push(`<li>${formatInlineMarkdown(ol[1].trim())}</li>`);
      continue;
    }

    closeLists();
    closeQuote();
    out.push(`<p>${formatInlineMarkdown(line.trim())}</p>`);
  }

  if (inCode) {
    out.push(`<pre class="rds-release-notes-code"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  }
  closeLists();
  closeQuote();

  return `<div class="rds-release-notes-markdown">${out.join('')}</div>`;
}

function fetchLatestReleaseInfo(): Promise<LatestReleaseInfo> {
  if (cachedLatestReleaseInfo) return Promise.resolve(cachedLatestReleaseInfo);
  if (latestReleaseInfoPromise) return latestReleaseInfoPromise;

  latestReleaseInfoPromise = (async () => {
    const updater = (window as any).rdsUpdater;
    if (!updater?.getLatestReleaseInfo) throw new Error('Updater release API unavailable');
    const result = await updater.getLatestReleaseInfo();
    if (!result?.success || !result?.info) {
      throw new Error(String(result?.error || 'Failed to load release notes'));
    }
    const json = result.info;
    const toEntry = (r: any): ReleaseEntry => ({
      version: String(r?.version || ''),
      title: String(r?.title || ''),
      body: String(r?.body || ''),
      htmlUrl: String(r?.htmlUrl || LATEST_RELEASE_URL),
      publishedAt: r?.publishedAt ? String(r.publishedAt) : null
    });
    const latest = toEntry(json);
    if (!latest.title) latest.title = S.modals.latestRelease;
    const info: LatestReleaseInfo = {
      latest,
      currentVersion: result.currentVersion ? String(result.currentVersion) : null,
      releases: Array.isArray(result.releases) ? result.releases.map(toEntry) : []
    };
    cachedLatestReleaseInfo = info;
    return info;
  })();
  // Drop the memo on failure so a later open can retry the request.
  latestReleaseInfoPromise.catch(() => {
    latestReleaseInfoPromise = null;
  });
  return latestReleaseInfoPromise;
}

/** Warm the cache in the background (e.g. when the update banner appears) so the
 *  Release Notes modal opens fully populated instead of empty-then-fill. */
function prefetchLatestReleaseInfo(): void {
  void fetchLatestReleaseInfo().catch(() => undefined);
}

const EXTERNAL_LINK_ICON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';

function formatReleaseDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium' }).format(d);
  } catch {
    return d.toLocaleDateString();
  }
}

/** One section per release, newest first: version pill, optional release name, date, then the notes. */
function renderReleasesBody(releases: ReleaseEntry[]): string {
  return releases
    .map((r, i) => {
      const date = formatReleaseDate(r.publishedAt);
      // GitHub names like "Roku Dev Studio v1.3.0" just restate the pill; only show a name that adds something.
      const showName = !!r.title && !r.title.includes(r.version);
      const open = S.modals.openReleasePageFor(r.version);
      return `<section class="rds-release-notes-release">
        <div class="rds-release-notes-release-head">
          ${r.version ? `<span class="rds-release-notes-version">v${escapeHtml(r.version)}</span>` : ''}
          ${i === 0 ? `<span class="rds-release-notes-latest">${escapeHtml(S.modals.latestBadge)}</span>` : ''}
          ${showName ? `<h2>${escapeHtml(r.title)}</h2>` : ''}
          <span class="rds-release-notes-rule" aria-hidden="true"></span>
          ${date ? `<time class="rds-release-notes-date" datetime="${escapeHtml(r.publishedAt || '')}">${escapeHtml(date)}</time>` : ''}
          <button type="button" class="rds-release-notes-icon-btn rds-release-notes-open" data-href="${escapeHtml(r.htmlUrl)}" title="${escapeHtml(open)}" aria-label="${escapeHtml(open)}">${EXTERNAL_LINK_ICON}</button>
        </div>
        ${renderReleaseNotesBody(r.body)}
      </section>`;
    })
    .join('');
}

function removeReleaseNotesModal(): void {
  const existing = document.getElementById(RELEASE_NOTES_MODAL_ID);
  if (existing) existing.remove();
}

function showReleaseNotesModal(opts: { bannerOpener?: HTMLElement | null } = {}): void {
  removeReleaseNotesModal();
  const modal = document.createElement('div');
  modal.id = RELEASE_NOTES_MODAL_ID;
  modal.className = 'rds-release-notes-overlay';
  modal.innerHTML = `
    <div class="rds-release-notes-dialog" role="dialog" aria-modal="true" aria-labelledby="rdsReleaseNotesTitle">
      <div class="rds-release-notes-header">
        <div class="rds-release-notes-title-wrap">
          <h3 id="rdsReleaseNotesTitle">${S.modals.releaseNotes}</h3>
          <p class="rds-release-notes-sub" id="rdsReleaseNotesSub" hidden></p>
        </div>
        <div class="rds-release-notes-header-actions">
          <button type="button" class="rds-release-notes-icon-btn" id="rdsReleaseNotesOpenPage" hidden title="${S.modals.openReleasePage}" aria-label="${S.modals.openReleasePage}">${EXTERNAL_LINK_ICON}</button>
          <button type="button" class="rds-release-notes-close" aria-label="${S.common.close}"><span class="icon icon-sm"><svg><use href="#icon-x"/></svg></span></button>
        </div>
      </div>
      <div class="rds-release-notes-content" id="rdsReleaseNotesContent"></div>
    </div>`;

  // Capture the banner's rect (via the shared origin-motion dataset) BEFORE removing it, then
  // remove it instantly — the modal grows from where the banner was rather than sitting behind it.
  prepareModalOpenOrigin(modal, opts.bannerOpener ?? null);
  opts.bannerOpener?.remove();
  document.body.appendChild(modal);

  const close = () => closeModalWithOriginMotion(modal, removeReleaseNotesModal);
  attachBackdropClickToClose(modal, close);
  modal.querySelector('.rds-release-notes-close')?.addEventListener('click', close);

  const content = document.getElementById('rdsReleaseNotesContent');
  // One listener for every per-release link button (the list is re-rendered on fill / locale switch).
  content?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement | null)?.closest?.('.rds-release-notes-open[data-href]') as HTMLElement | null;
    if (btn) (window as any).roku?.openExternal?.(btn.dataset.href).catch(() => undefined);
  });

  const applyInfo = (info: LatestReleaseInfo) => {
    // One newer release keeps the classic single-release modal (versioned heading, plain notes,
    // header link to that release). Two or more become the list: plain heading, "N releases since
    // vX", one separator row per release with its own link.
    const list = info.releases.length ? info.releases : [info.latest];
    const multi = list.length > 1;
    const titleEl = document.getElementById('rdsReleaseNotesTitle');
    if (titleEl) titleEl.textContent = multi ? S.modals.releaseNotes : S.modals.versionedReleaseNotes(list[0].title);
    const subEl = document.getElementById('rdsReleaseNotesSub');
    if (subEl) {
      const show = multi && !!info.currentVersion;
      subEl.hidden = !show;
      if (show) subEl.textContent = S.modals.releasesSince(list.length, info.currentVersion as string);
    }
    if (content) content.innerHTML = multi ? renderReleasesBody(list) : renderReleaseNotesBody(list[0].body);
    // Single release: the header links to that release. The list hides it — every row has its own.
    const openBtn = document.getElementById('rdsReleaseNotesOpenPage') as HTMLButtonElement | null;
    if (openBtn) {
      openBtn.hidden = multi;
      openBtn.onclick = () => {
        (window as any).roku?.openExternal?.(list[0].htmlUrl || LATEST_RELEASE_URL).catch(() => undefined);
      };
    }
  };

  // Put the initial content in place BEFORE measuring for the expand animation, so the
  // dialog is at its real size. Cached (usually prefetched) → full notes; cold → spinner.
  // Several releases: open on the earliest (bottom), then glide up to the newest once the grow
  // motion has settled. Only on a real open — a locale re-render keeps the modal where it was.
  const revealFromOldest = (info: LatestReleaseInfo) => {
    if (!content || !opts.bannerOpener || info.releases.length < 2) return;
    content.scrollTop = content.scrollHeight;
    window.setTimeout(() => content.scrollTo({ top: 0, behavior: scrollBehavior() }), MODAL_ORIGIN_MOTION_FALLBACK_MS);
  };

  if (cachedLatestReleaseInfo) {
    applyInfo(cachedLatestReleaseInfo);
  } else if (content) {
    content.innerHTML = `<div class="rds-release-notes-loading"><span class="rds-release-notes-spinner" aria-hidden="true"></span>${S.modals.loadingReleaseNotes}</div>`;
  }

  // Runs after content is set so the motion measures the dialog's real (populated) dimensions —
  // grows from the banner when one triggered this; a subtle center-zoom otherwise (e.g. a live
  // locale switch re-rendering an already-open modal).
  playModalOpenMotion(modal);
  if (cachedLatestReleaseInfo) revealFromOldest(cachedLatestReleaseInfo);

  // Cold open: fetch and fill in once the request resolves (modal is already open/expanded).
  if (!cachedLatestReleaseInfo) {
    const dialog = modal.querySelector('.rds-release-notes-dialog');
    fetchLatestReleaseInfo()
      .then((info) => {
        animateHeight(dialog, () => applyInfo(info));
        revealFromOldest(info);
      })
      .catch((err) => {
        if (!content) return;
        animateHeight(dialog, () => {
          content.innerHTML = `
            <p>${S.modals.couldNotLoadReleaseNotes}</p>
            <p class="rds-release-notes-fallback">${escapeHtml(String(err?.message || err || S.modals.unknownError))}</p>
          `;
        });
      });
  }
}

/** Bottom-right banner styles — shared with the Agent Tool Requests first-launch notice (same tier, same surface). */
export function ensureBannerStyles(): void {
  if (document.getElementById('rds-update-banner-style')) return;
  const style = document.createElement('style');
  style.id = 'rds-update-banner-style';
  // All colour/radius/shadow tokens are aligned with the app-wide CSS variables
  // defined in renderer/index.html :root so every modal surface looks identical.
  //
  // Shared modal constants (mirror the canonical values from index.html):
  //   Overlay:  rgba(0,0,0,0.7)  backdrop-filter: blur(4px)  z-index: 5000
  //   Dialog:   bg var(--bg-tertiary)  border var(--border)  radius 16px
  //             shadow 0 20px 60px rgba(0,0,0,0.5)
  //   Header:   padding 16px 20px  title 16px/600
  //   Btn close: 28×28  bg var(--bg-elevated)  hover var(--bg-elevated) +10%
  //
  // Stacking tiers (app-wide): normal UI < toast/notification (2000) < modal (5000).
  // The banner itself is a toast, not a modal — it must stay BELOW any open modal so a
  // modal always wins visually — but the Release Notes dialog it opens IS a real modal
  // and lives in the modal tier (see .rds-release-notes-overlay below).
  style.textContent = `
    /* ── Bottom-right banner stack ──────────────────────────────────────
       One fixed column owns the corner; every toast-tier banner (update states, Agent Tool
       Requests notices) mounts into it via getBannerStack(), so banners never overlap whatever
       order they arrive in and all share one width. Newest lands nearest the corner. */
    .rds-banner-stack {
      position: fixed;
      bottom: 20px;
      right: 20px;
      z-index: 2000;
      display: flex;
      flex-direction: column;
      gap: 10px;
      /* Shared by every banner (updater states, Agent Tool Requests): wide enough for the three-button
         "update available" row, no wider, so short notices do not float in empty space. */
      width: 330px;
      max-width: calc(100vw - 40px);
      pointer-events: none;
    }
    .rds-banner-stack > * { pointer-events: auto; }
    .rds-banner {
      position: relative;
      width: 100%;
      box-sizing: border-box;
      background: var(--bg-tertiary);
      border: 1px solid var(--border-hover, rgba(139, 92, 246, 0.25));
      border-radius: 12px;
      box-shadow: 0 8px 32px rgba(0,0,0,0.5);
      padding: 14px 16px;
      font-family: inherit;
      font-size: 13px;
      color: var(--text-primary);
      display: flex;
      flex-direction: column;
      gap: 10px;
      animation: rds-banner-in 0.22s cubic-bezier(0.16,1,0.3,1);
    }
    @keyframes rds-banner-in {
      from { opacity: 0; transform: translateY(12px) scale(0.97); }
      to   { opacity: 1; transform: translateY(0) scale(1); }
    }
    .rds-banner.rds-banner-out {
      pointer-events: none;
      animation: rds-banner-out 0.18s ease forwards;
    }
    @keyframes rds-banner-out {
      to { opacity: 0; transform: translateY(8px) scale(0.97); }
    }
    .rds-banner-header {
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }
    .rds-banner-icon {
      width: 28px;
      height: 28px;
      border-radius: 6px;
      background: var(--accent-purple-dim);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      color: var(--accent-purple);
    }
    .rds-banner-text { flex: 1; min-width: 0; }
    .rds-banner-title {
      font-weight: 600;
      color: var(--text-primary);
      margin-bottom: 2px;
      font-size: 13px;
    }
    .rds-banner-subtitle {
      color: var(--text-secondary);
      font-size: 11.5px;
    }
    .rds-banner-icon-error { background: rgba(239, 68, 68, 0.14); color: var(--accent-red, #ef4444); }
    /* Raw updater messages can be one unbroken URL/hash — never let them escape the banner. */
    .rds-banner-error { overflow-wrap: anywhere; }
    .rds-banner-dismiss {
      margin-left: auto;
      width: 24px;
      height: 24px;
      background: none;
      border: none;
      border-radius: 5px;
      color: var(--text-muted);
      cursor: pointer;
      font-size: 16px;
      line-height: 1;
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .rds-banner-dismiss:hover {
      background: var(--bg-elevated);
      color: var(--text-primary);
    }
    .rds-banner-actions {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
      flex-wrap: wrap;
    }
    .rds-banner-btn {
      padding: 5px 10px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 500;
      font-family: inherit;
      cursor: pointer;
      border: none;
      transition: background 0.15s, opacity 0.15s;
    }
    .rds-banner-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    /* Icon-only utility action (Copy Details): same height as the text buttons, square-ish. */
    .rds-banner-btn-icon { display: inline-flex; align-items: center; justify-content: center; padding: 5px 8px; }
    .rds-banner-btn-icon svg { width: 14px; height: 14px; display: block; }
    .rds-banner-btn-primary {
      background: var(--accent-purple);
      color: #fff;
    }
    .rds-banner-btn-primary:hover:not(:disabled) {
      background: #7c3aed;
    }
    .rds-banner-btn-ghost {
      background: var(--bg-elevated);
      color: var(--text-secondary);
      border: 1px solid var(--border);
    }
    .rds-banner-btn-ghost:hover:not(:disabled) {
      background: var(--bg-elevated);
      color: var(--text-primary);
      border-color: var(--border-hover, rgba(139,92,246,0.25));
    }
    .rds-banner-progress-wrap {
      background: var(--bg-elevated);
      border-radius: 4px;
      height: 5px;
      overflow: hidden;
    }
    .rds-banner-progress-bar {
      height: 100%;
      background: var(--accent-purple);
      border-radius: 4px;
      transition: width 0.3s ease;
    }
    .rds-banner-progress-label {
      font-size: 11px;
      color: var(--text-muted);
      text-align: right;
    }
    .rds-banner-error { color: var(--accent-red); font-size: 11.5px; }

    /* ── Release notes modal ─────────────────────────────────────────── */
    .rds-release-notes-overlay {
      position: fixed;
      inset: 0;
      z-index: 5000;
      background: rgba(0, 0, 0, 0.7);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .rds-release-notes-dialog {
      width: min(760px, 96vw);
      max-height: min(78vh, 760px);
      background: var(--bg-secondary);
      border: 1px solid var(--border);
      border-radius: 16px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .rds-release-notes-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 20px;
      border-bottom: 1px solid var(--border);
      flex-shrink: 0;
    }
    .rds-release-notes-title-wrap {
      flex: 1;
      min-width: 0;
    }
    .rds-release-notes-header h3 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      color: var(--text-primary);
    }
    .rds-release-notes-sub {
      margin: 2px 0 0;
      font-size: 12px;
      color: var(--text-muted);
    }
    .rds-release-notes-header-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
      margin-left: 8px;
    }
    .rds-release-notes-icon-btn {
      width: 28px;
      height: 28px;
      border: none;
      background: var(--bg-elevated);
      color: var(--text-muted);
      border-radius: 6px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
      font-size: 18px;
      padding: 0;
      transition: background 0.15s, color 0.15s;
    }
    /* The class's display:flex would otherwise beat the UA [hidden] rule (list mode hides the header link). */
    .rds-release-notes-icon-btn[hidden] { display: none; }
    .rds-release-notes-icon-btn:hover {
      background: var(--bg-elevated);
      color: var(--text-primary);
      border: 1px solid var(--border-hover, rgba(139,92,246,0.25));
    }
    /* Matches the shared .modal-close look (index.html) so every modal's close button is identical. */
    .rds-release-notes-close {
      width: 28px;
      height: 28px;
      border: none;
      background: var(--bg-tertiary);
      color: var(--text-muted);
      border-radius: 6px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      transition: background 0.15s, color 0.15s;
    }
    .rds-release-notes-close:hover {
      background: var(--accent-red-dim, rgba(239, 68, 68, 0.15));
      color: var(--accent-red, #ef4444);
    }
    .rds-release-notes-content {
      padding: 16px 20px;
      overflow: auto;
      color: var(--text-secondary);
      font-size: 12px;
      line-height: 1.6;
      background: var(--bg-primary);
      flex: 1;
    }
    /* Multi-release list: each release opens with a separator row — version pill, hairline, date and a
       link to that release on GitHub — so the rule itself labels what follows. */
    .rds-release-notes-release + .rds-release-notes-release { margin-top: 26px; }
    .rds-release-notes-release-head {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 6px;
    }
    .rds-release-notes-release-head h2 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--text-primary);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .rds-release-notes-rule {
      flex: 1;
      height: 1px;
      background: var(--border);
    }
    .rds-release-notes-version {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 700;
      padding: 2px 9px;
      border-radius: var(--radius-pill);
      background: color-mix(in srgb, var(--accent) 16%, transparent);
      color: var(--accent);
      white-space: nowrap;
    }
    .rds-release-notes-date {
      font-size: 12px;
      color: var(--text-muted);
      white-space: nowrap;
    }
    .rds-release-notes-latest {
      font-size: 12px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: var(--radius-pill);
      background: var(--accent-green-dim);
      color: var(--accent-green);
      white-space: nowrap;
    }
    /* Inside a release section the pill is the top-level heading, so body headings step down. */
    .rds-release-notes-release .rds-release-notes-markdown h1,
    .rds-release-notes-release .rds-release-notes-markdown h2 { font-size: 14px; }
    .rds-release-notes-release .rds-release-notes-markdown h3,
    .rds-release-notes-release .rds-release-notes-markdown h4 { font-size: 13px; }
    .rds-release-notes-markdown h1,
    .rds-release-notes-markdown h2,
    .rds-release-notes-markdown h3,
    .rds-release-notes-markdown h4,
    .rds-release-notes-markdown h5,
    .rds-release-notes-markdown h6 {
      color: var(--text-primary);
      margin: 14px 0 8px;
      line-height: 1.3;
      font-weight: 700;
    }
    .rds-release-notes-markdown h1 { font-size: 21px; }
    .rds-release-notes-markdown h2 { font-size: 18px; }
    .rds-release-notes-markdown h3 { font-size: 16px; }
    .rds-release-notes-markdown h4 { font-size: 14px; }
    .rds-release-notes-markdown h5,
    .rds-release-notes-markdown h6 { font-size: 13px; }
    .rds-release-notes-markdown p {
      margin: 8px 0;
      color: var(--text-secondary);
    }
    .rds-release-notes-markdown ul,
    .rds-release-notes-markdown ol {
      margin: 8px 0 10px 20px;
      padding: 0;
    }
    .rds-release-notes-markdown li {
      margin: 4px 0;
      color: var(--text-secondary);
    }
    .rds-release-notes-markdown blockquote {
      margin: 10px 0;
      padding: 6px 12px;
      border-left: 3px solid var(--accent-purple);
      background: var(--accent-purple-dim);
      border-radius: 0 6px 6px 0;
    }
    .rds-release-notes-markdown a {
      color: var(--accent-purple);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    .rds-release-notes-markdown a:hover { opacity: 0.8; }
    .rds-release-notes-markdown code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace;
      background: var(--bg-elevated);
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 11px;
      color: var(--text-primary);
    }
    .rds-release-notes-code {
      margin: 10px 0;
      padding: 10px 12px;
      white-space: pre-wrap;
      word-break: break-word;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg-deep);
      color: var(--text-secondary);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace;
      font-size: 11.5px;
      line-height: 1.45;
    }
    .rds-release-notes-code code {
      background: transparent;
      padding: 0;
      border-radius: 0;
      font-size: inherit;
      color: inherit;
    }
    .rds-release-notes-fallback {
      color: var(--text-muted);
      font-size: 11.5px;
    }
    .rds-release-notes-loading {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding: 48px 0;
      color: var(--text-muted);
      font-size: 12px;
    }
    .rds-release-notes-spinner {
      width: 16px;
      height: 16px;
      border: 2px solid var(--border);
      border-top-color: var(--accent-purple);
      border-radius: 50%;
      animation: rds-release-notes-spin 0.7s linear infinite;
    }
    @keyframes rds-release-notes-spin {
      to { transform: rotate(360deg); }
    }
  `;
  document.head.appendChild(style);
}

/** The one bottom-right column every toast-tier banner mounts into (see `.rds-banner-stack`). */
export function getBannerStack(): HTMLElement {
  ensureBannerStyles();
  let stack = document.getElementById('rds-banner-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'rds-banner-stack';
    stack.className = 'rds-banner-stack';
    document.body.appendChild(stack);
  }
  return stack;
}

function removeBanner(): void {
  // Select by class, not id: a rapid status change (e.g. checking → available)
  // can briefly leave a previous banner mid-fade, and we must tear down every
  // one so none is orphaned. The `rds-banner` class is kept intact so the fading banner
  // keeps its surface styling and its slot in the stack until it is removed.
  const banners = document.querySelectorAll(`.${BANNER_CLASS}`);
  banners.forEach((el) => {
    el.classList.add('rds-banner-out');
    setTimeout(() => el.remove(), 200);
  });
}

/**
 * "An update exists but we can't auto-download it" banner — shared by the `available` status
 * (main process HEAD-checked the release asset up front and it 404s) and the `error` status
 * (the download was actually attempted and failed, or the release has no update metadata at
 * all). Points the user at the GitHub releases page instead of a doomed auto-download.
 */
function renderManualDownloadBanner(banner: HTMLElement, iconSvg: string, version?: string): void {
  const bannerTitle = version ? S.modals.updateAvailableTitle(version) : S.modals.newUpdateAvailable;
  banner.innerHTML = `
    <div class="rds-banner-header">
      <div class="rds-banner-icon">${iconSvg}</div>
      <div class="rds-banner-text">
        <div class="rds-banner-title">${bannerTitle}</div>
        <div class="rds-banner-subtitle">${S.modals.pleaseDownloadLatest}</div>
      </div>
      <button class="rds-banner-dismiss" aria-label="${S.modals.dismiss}">×</button>
    </div>
    <div class="rds-banner-actions">
      <button class="rds-banner-btn rds-banner-btn-ghost" id="rdsUpdateReleaseNotes">${S.modals.releaseNotes}</button>
      <button class="rds-banner-btn rds-banner-btn-primary" id="rdsUpdateOpenLatest">${S.modals.openReleasePage}</button>
    </div>`;

  getBannerStack().appendChild(banner);
  // Warm the release-notes cache now so the modal opens populated when clicked.
  prefetchLatestReleaseInfo();
  banner.querySelector('.rds-banner-dismiss')?.addEventListener('click', removeBanner);
  banner.querySelector('#rdsUpdateReleaseNotes')?.addEventListener('click', () => {
    // Release Notes "expands" the notification into the modal — the modal captures the banner's
    // rect and removes it instantly (so the dialog morphs out of it rather than sitting behind).
    // Closing the modal doesn't restore the banner.
    showReleaseNotesModal({ bannerOpener: banner });
  });
  banner.querySelector('#rdsUpdateOpenLatest')?.addEventListener('click', () => {
    // Open the downloads (release) page and dismiss the notification.
    removeBanner();
    (window as any).roku?.openExternal?.(LATEST_RELEASE_URL)?.catch?.(() => undefined);
  });
}

/**
 * A failure the main process could name (see shared/updater-errors.ts): plain-language title +
 * explanation from the catalog and the actions that actually help — Retry re-runs whichever step
 * failed; Open Release Page is the manual way out. A missing asset gets no Retry (it is a
 * publishing problem, the same URL will 404 again) and an offline error gets no release link.
 */
/** Everything a bug report needs: the reason we showed, the step, and electron-updater's raw error. */
function errorDetailsText(status: UpdaterStatus): string {
  const head = [
    status.reason && `reason: ${status.reason}`,
    status.stage && `stage: ${status.stage}`,
    status.version && `version: ${status.version}`,
    status.httpStatus && `http: ${status.httpStatus}`
  ].filter(Boolean).join('\n');
  return `${head}\n\n${status.detail ?? status.message ?? ''}`.trim();
}

function copyDetailsButtonHtml(): string {
  // Icon-only so three actions always fit one row; the label lives in the tooltip + aria-label.
  const label = S.modals.copyDetails;
  return `<button class="rds-banner-btn rds-banner-btn-ghost rds-banner-btn-icon" id="rdsUpdateCopyDetails" title="${label}" aria-label="${label}">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
  </button>`;
}

function wireCopyDetails(banner: HTMLElement, status: UpdaterStatus): void {
  banner.querySelector('#rdsUpdateCopyDetails')?.addEventListener('click', () => {
    navigator.clipboard.writeText(errorDetailsText(status))
      .then(() => showToast(S.common.copied, 'success'))
      .catch(() => undefined);
  });
}

function renderClassifiedErrorBanner(banner: HTMLElement, iconSvg: string, status: UpdaterStatus): void {
  const reason = status.reason!;
  const downloadFailed = reason === 'asset-missing' || reason === 'checksum' || reason === 'http' || status.stage === 'download';
  const title = downloadFailed ? S.modals.updateDownloadFailedTitle : S.modals.updateCheckFailedTitle;
  const detail =
    reason === 'asset-missing' ? S.modals.updateErrorAssetMissing(status.version) :
    reason === 'http' ? S.modals.updateErrorHttp(status.httpStatus ?? 0) :
    reason === 'checksum' ? S.modals.updateErrorChecksum :
    reason === 'offline' ? S.modals.updateErrorOffline :
    reason === 'github-unavailable' ? S.modals.updateErrorGithubUnavailable :
    S.modals.updateErrorNoRelease;
  const canRetry = reason !== 'asset-missing';
  // No release link when the problem is reaching GitHub at all — the browser would hit the same wall.
  const showReleases = reason !== 'offline' && reason !== 'github-unavailable';
  banner.innerHTML = `
    <div class="rds-banner-header">
      <div class="rds-banner-icon rds-banner-icon-error">${iconSvg}</div>
      <div class="rds-banner-text">
        <div class="rds-banner-title">${title}</div>
        <div class="rds-banner-subtitle">${detail}</div>
      </div>
      <button class="rds-banner-dismiss" aria-label="${S.modals.dismiss}">×</button>
    </div>
    <div class="rds-banner-actions">
      ${copyDetailsButtonHtml()}
      ${canRetry ? `<button class="rds-banner-btn ${showReleases ? 'rds-banner-btn-ghost' : 'rds-banner-btn-primary'}" id="rdsUpdateRetry">${S.common.retry}</button>` : ''}
      ${showReleases ? `<button class="rds-banner-btn rds-banner-btn-primary" id="rdsUpdateOpenLatest">${S.modals.openReleasePage}</button>` : ''}
    </div>`;

  getBannerStack().appendChild(banner);
  banner.querySelector('.rds-banner-dismiss')?.addEventListener('click', removeBanner);
  wireCopyDetails(banner, status);
  banner.querySelector('#rdsUpdateRetry')?.addEventListener('click', () => {
    const btn = banner.querySelector('#rdsUpdateRetry') as HTMLButtonElement | null;
    if (btn) btn.disabled = true;
    const updater = (window as any).rdsUpdater;
    const run = status.stage === 'download' ? updater?.download() : updater?.check();
    run?.catch?.(() => undefined);
  });
  banner.querySelector('#rdsUpdateOpenLatest')?.addEventListener('click', () => {
    removeBanner();
    (window as any).roku?.openExternal?.(LATEST_RELEASE_URL)?.catch?.(() => undefined);
  });
}

function renderBanner(status: UpdaterStatus): void {
  removeBanner();

  if (status.type === 'idle' || status.type === 'checking' || status.type === 'not-available') return;

  ensureBannerStyles();

  const banner = document.createElement('div');
  banner.id = BANNER_ID;
  banner.classList.add('rds-banner', BANNER_CLASS);
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');

  const iconSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
    <polyline points="17 8 12 3 7 8"/>
    <line x1="12" y1="3" x2="12" y2="15"/>
  </svg>`;

  if (status.type === 'available' && status.needsManualDownload) {
    // The main process HEAD-checked the release asset before surfacing this status and it
    // wasn't actually downloadable (e.g. a release published with mismatched manifest/asset
    // filenames — see .discussion-docs/auto-updater-release-pipeline-gap.md) — skip straight to
    // the manual-download fallback instead of offering a Download button doomed to 404.
    renderManualDownloadBanner(banner, iconSvg, status.version);

  } else if (status.type === 'available') {
    banner.innerHTML = `
      <div class="rds-banner-header">
        <div class="rds-banner-icon">${iconSvg}</div>
        <div class="rds-banner-text">
          <div class="rds-banner-title">${S.modals.updateAvailableTitle(status.version)}</div>
          <div class="rds-banner-subtitle">${S.modals.newVersionReady}</div>
        </div>
        <button class="rds-banner-dismiss" aria-label="${S.modals.dismissUpdateNotification}">×</button>
      </div>
      <div class="rds-banner-actions">
        <button class="rds-banner-btn rds-banner-btn-ghost" id="rdsUpdateReleaseNotes">${S.modals.releaseNotes}</button>
        <button class="rds-banner-btn rds-banner-btn-ghost" id="rdsUpdateDismiss">${S.modals.later}</button>
        <button class="rds-banner-btn rds-banner-btn-primary" id="rdsUpdateDownload">${S.modals.download}</button>
      </div>`;

    getBannerStack().appendChild(banner);
    // Warm the release-notes cache now so the modal opens populated when clicked.
    prefetchLatestReleaseInfo();

    banner.querySelector('.rds-banner-dismiss')?.addEventListener('click', removeBanner);
    banner.querySelector('#rdsUpdateReleaseNotes')?.addEventListener('click', () => {
      // Release Notes "expands" the notification into the modal — the modal captures the banner's
      // rect and removes it instantly (so the dialog morphs out of it rather than sitting behind).
      // Closing the modal doesn't restore the banner.
      showReleaseNotesModal({ bannerOpener: banner });
    });
    banner.querySelector('#rdsUpdateDismiss')?.addEventListener('click', removeBanner);
    banner.querySelector('#rdsUpdateDownload')?.addEventListener('click', () => {
      const btn = banner.querySelector('#rdsUpdateDownload') as HTMLButtonElement | null;
      if (btn) btn.disabled = true;
      (window as any).rdsUpdater?.download().catch(() => undefined);
    });

  } else if (status.type === 'downloading') {
    const pct = Math.round(status.percent ?? 0);
    const speed = status.bytesPerSecond != null ? ` · ${formatBytes(status.bytesPerSecond)}` : '';
    banner.innerHTML = `
      <div class="rds-banner-header">
        <div class="rds-banner-icon">${iconSvg}</div>
        <div class="rds-banner-text">
          <div class="rds-banner-title">${S.modals.downloadingUpdate}</div>
          <div class="rds-banner-subtitle">${S.modals.pleaseWaitDownloading}</div>
        </div>
      </div>
      <div class="rds-banner-progress-wrap">
        <div class="rds-banner-progress-bar" style="width:${pct}%"></div>
      </div>
      <div class="rds-banner-progress-label">${pct}%${speed}</div>`;

    getBannerStack().appendChild(banner);

  } else if (status.type === 'ready') {
    banner.innerHTML = `
      <div class="rds-banner-header">
        <div class="rds-banner-icon">${iconSvg}</div>
        <div class="rds-banner-text">
          <div class="rds-banner-title">${S.modals.updateReadyTitle(status.version)}</div>
          <div class="rds-banner-subtitle">${S.modals.installedOnRestart}</div>
        </div>
      </div>
      <div class="rds-banner-actions">
        <button class="rds-banner-btn rds-banner-btn-ghost" id="rdsUpdateLater">${S.modals.later}</button>
        <button class="rds-banner-btn rds-banner-btn-primary" id="rdsUpdateInstall">${S.modals.restartAndInstall}</button>
      </div>`;

    getBannerStack().appendChild(banner);

    banner.querySelector('#rdsUpdateLater')?.addEventListener('click', removeBanner);
    banner.querySelector('#rdsUpdateInstall')?.addEventListener('click', () => {
      (window as any).rdsUpdater?.install().catch(() => undefined);
    });

  } else if (status.type === 'error') {
    // The main process decides what kind of failure this is (needsManualDownload / reason); the
    // renderer only renders. It used to re-derive "metadata missing" from the message text, which
    // turned a plain 503 on the manifest URL into a "download manually" banner.
    const msg = status.message ?? S.modals.updateCheckFailed;
    if (status.needsManualDownload) {
      renderManualDownloadBanner(banner, iconSvg, status.version);
      return;
    }
    if (status.reason) {
      renderClassifiedErrorBanner(banner, iconSvg, status);
      return;
    }

    banner.innerHTML = `
      <div class="rds-banner-header">
        <div class="rds-banner-icon">${iconSvg}</div>
        <div class="rds-banner-text">
          <div class="rds-banner-title">${S.modals.updateError}</div>
          <div class="rds-banner-error">${msg.length > 120 ? msg.slice(0, 120) + '…' : msg}</div>
        </div>
        <button class="rds-banner-dismiss" aria-label="${S.modals.dismiss}">×</button>
      </div>
      <div class="rds-banner-actions">${copyDetailsButtonHtml()}</div>`;

    getBannerStack().appendChild(banner);
    banner.querySelector('.rds-banner-dismiss')?.addEventListener('click', removeBanner);
    wireCopyDetails(banner, status);
  }
}

/** Last updater status the banner rendered from, so a live locale switch can re-render it. */
let lastStatus: UpdaterStatus | null = null;

export function mountUpdateNotification(): void {
  const updater = (window as any).rdsUpdater;
  if (!updater) return;

  // Wire live updates
  updater.onStatus((status: UpdaterStatus) => {
    lastStatus = status;
    // A user-initiated "Check for Updates" that found nothing surfaces a brief,
    // auto-dismissing confirmation toast (the automatic startup check stays silent).
    if (status?.type === 'not-available' && status.notifyNoUpdate) {
      // Say which build the user is on; a dev / pre-release build ahead of the latest release is told so.
      const running = status.currentVersion ?? status.version;
      showToast(
        status.ahead && status.currentVersion && status.version
          ? S.modals.aheadOfLatest(status.currentVersion, status.version)
          : S.modals.upToDate(running),
        'success'
      );
    }
    renderBanner(status);
  });

  // Recover status if the window reloaded and missed earlier broadcasts
  updater.getStatus().then((status: UpdaterStatus) => {
    lastStatus = status;
    if (status && status.type !== 'idle' && status.type !== 'checking' && status.type !== 'not-available') {
      renderBanner(status);
    }
  }).catch(() => undefined);

  // The banner + release-notes modal are IMPERATIVE surfaces built from S.modals.* (no
  // data-i18n attributes), so applyI18n(document) can't retranslate them on a live language
  // switch — they only re-render when a NEW updater status arrives. Register with the central
  // retranslate registry (fired by initLocaleLiveSwitch → runRetranslate) so they flip with the
  // app. Guard on being on-screen so we never resurrect a dismissed banner.
  registerRetranslate(() => {
    if (lastStatus && document.getElementById(BANNER_ID)) renderBanner(lastStatus);
    if (document.getElementById(RELEASE_NOTES_MODAL_ID)) showReleaseNotesModal();
  });
}
