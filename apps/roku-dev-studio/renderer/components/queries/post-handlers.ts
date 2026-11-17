// POST button handlers

import { escapeHtml } from '../../modules/utils/index.js';
import type { OutputArea } from '../../modules/ui/output-area.js';
import { S } from '@shared/strings/index.js';

export function setupPostButtons(
  panel: HTMLElement,
  api: QueriesDeviceApi,
  outputArea: OutputArea,
  removePluginSection: HTMLElement | null
): { runPost: (endpoint: string, btn?: HTMLButtonElement | null) => Promise<void> } {
  /** One ECP POST → the results area (the Track/Untrack buttons and the combobox's POST paths land here). */
  async function runPost(endpoint: string, btn: HTMLButtonElement | null = null): Promise<void> {
      if (removePluginSection) {
        removePluginSection.style.display = 'none';
      }

      if (btn) btn.disabled = true;
      const iconElement = btn?.querySelector('.icon') ?? null;
      if (iconElement) {
        iconElement.classList.add('icon-loading');
      }

      try {
        const result = await api.post(endpoint);

        if (result.success && result.data) {
          outputArea.displayStructured(result.data);
        } else {
          const err = result.error || S.queries.unknownError;
          const errorContent = S.queries.errorText(err);
          outputArea.display(`<span style="color: var(--accent-red);">${S.queries.errorText(escapeHtml(err))}</span>`, true);
          outputArea.originalContent = errorContent;
        }
      } catch (e) {
        const err = e instanceof Error ? e.message : String(e);
        outputArea.display(`<span style="color: var(--accent-red);">${S.queries.errorText(escapeHtml(err))}</span>`, true);
        outputArea.originalContent = S.queries.errorText(err);
      } finally {
        if (btn) btn.disabled = false;
        if (iconElement) {
          iconElement.classList.remove('icon-loading');
        }
      }
  }

  panel.querySelectorAll<HTMLButtonElement>('.post-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const endpoint = btn.dataset.post;
      if (endpoint) void runPost(endpoint, btn);
    });
  });

  return { runPost };
}
