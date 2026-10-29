/**
 * "Manual Setup" modal for Settings › MCP Server: the exact values (command, arguments, env) and
 * paste-ready JSON / TOML entries for adding Roku Dev Studio to an MCP client that is not in the
 * toggle list, or whose toggle could not update its config file. Every value comes from main
 * (`getMcpManualSetupInfo`), so it is byte-for-byte what the toggles write.
 */
import { escapeHtml } from '../../modules/utils/dom.js';
import { attachBackdropClickToClose, attachEscToClose } from '../../modules/utils/modal-backdrop-click.js';
import { openModalOverlayActiveFromOpener, closeModalWithOriginMotion } from '../../modules/utils/modal-origin-motion.js';
import { S } from '@shared/strings/index.js';
import { copyButton } from './mcp-tools-modal.js';
import { maskSensitiveTextNodes } from '../../modules/utils/privacy-mask.js';

export interface McpManualSetupInfo {
  name: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  json: string;
  toml: string;
}

/** One client whose toggle failed on Save — shown as a callout so the user knows which file to edit. */
export interface McpManualFailure {
  label: string;
  configPath: string;
  error: string;
}

function fieldRow(label: string, value: string): string {
  return `<div class="mcp-manual-field"><dt>${escapeHtml(label)}</dt><dd><code>${escapeHtml(value)}</code>${copyButton(S.settings.mcpManualCopyValue(label), value)}</dd></div>`;
}

function bodyHtml(info: McpManualSetupInfo | null, failures: McpManualFailure[]): string {
  const t = S.settings;
  if (!info) return `<p class="mcp-manual-intro">${escapeHtml(t.mcpManualUnavailable)}</p>`;
  const env = Object.entries(info.env).map(([k, v]) => `${k}=${v}`).join(' ');
  const callouts = failures
    .map(
      (f) =>
        `<div class="mcp-manual-callout" role="alert"><strong>${escapeHtml(f.label)}</strong>: ${escapeHtml(f.error)}<br>${escapeHtml(t.mcpManualFailedHint(f.configPath))}</div>`
    )
    .join('');
  return `
    ${callouts}
    <p class="mcp-manual-intro">${escapeHtml(t.mcpManualIntro)}</p>
    <h4>${escapeHtml(t.mcpManualFormHeading)}</h4>
    <p class="mcp-manual-desc">${escapeHtml(t.mcpManualFormDesc)}</p>
    <dl class="mcp-manual-fields">
      ${fieldRow(t.mcpManualFieldName, info.name)}
      ${fieldRow(t.mcpManualFieldTransport, 'stdio')}
      ${fieldRow(t.mcpManualFieldCommand, info.command)}
      ${fieldRow(t.mcpManualFieldArgs, info.args.join(' '))}
      ${fieldRow(t.mcpManualFieldEnv, env)}
    </dl>
    <h4>${escapeHtml(t.mcpManualJsonHeading)}</h4>
    <p class="mcp-manual-desc">${escapeHtml(t.mcpManualJsonDesc)}</p>
    <div class="mcp-manual-code"><pre><code>${escapeHtml(info.json)}</code></pre>${copyButton(t.mcpManualCopyJson, info.json)}</div>
    <h4>${escapeHtml(t.mcpManualTomlHeading)}</h4>
    <p class="mcp-manual-desc">${escapeHtml(t.mcpManualTomlDesc)}</p>
    <div class="mcp-manual-code"><pre><code>${escapeHtml(info.toml)}</code></pre>${copyButton(t.mcpManualCopyToml, info.toml)}</div>
    <p class="mcp-manual-note">${escapeHtml(t.mcpManualRestartNote)}</p>`;
}

/** Open the modal. `opener` is the button that triggered it (null from a toast → centre zoom). */
export function openMcpManualSetupModal(
  opener: HTMLElement | null,
  info: McpManualSetupInfo | null,
  failures: McpManualFailure[] = []
): void {
  const t = S.settings;
  const overlay = document.createElement('div');
  overlay.className = 'mcp-tools-overlay mcp-manual-overlay';
  overlay.innerHTML = `
    <div class="mcp-manual-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(t.mcpManualAria)}">
      <div class="mcp-tools-header">
        <div class="mcp-tools-header-text"><h3>${escapeHtml(t.mcpManualTitle)}</h3></div>
        <button type="button" class="modal-close mcp-manual-close" title="${escapeHtml(S.common.close)}" aria-label="${escapeHtml(S.common.close)}"><span aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></button>
      </div>
      <div class="mcp-manual-body">${bodyHtml(info, failures)}</div>
    </div>`;
  document.body.appendChild(overlay);
  // command / args / JSON / TOML carry the install path (a user path in dev builds) — Privacy Mode masks it
  maskSensitiveTextNodes(overlay.querySelector('.mcp-manual-body'));

  overlay.querySelector<HTMLElement>('.mcp-manual-body')!.addEventListener('click', (e) => {
    const copyBtn = (e.target as HTMLElement).closest<HTMLElement>('.mcp-tools-copy');
    if (!copyBtn) return;
    void navigator.clipboard?.writeText(copyBtn.dataset.copy ?? '').then(() => {
      copyBtn.classList.add('is-copied');
      setTimeout(() => copyBtn.classList.remove('is-copied'), 1200);
    });
  });

  openModalOverlayActiveFromOpener(overlay, opener);
  const close = (): void => {
    closeModalWithOriginMotion(overlay, () => {
      overlay.remove();
      detachEsc();
    });
  };
  // Shared Escape stack: Escape closes this layer only, never the Settings window behind it.
  const detachEsc = attachEscToClose(close);
  attachBackdropClickToClose(overlay, close);
  overlay.querySelector('.mcp-manual-close')?.addEventListener('click', close);
}
