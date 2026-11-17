// Queries component - Main setup function

import { setupQueryButtons } from './query-handlers.js';
import { setupPostButtons } from './post-handlers.js';
import { setupTelnetCommands } from './telnet-command-handler.js';
import { setupRemovePlugin } from './remove-plugin-handler.js';
import { setupQueryCombobox } from './query-combobox.js';
import { setupSecretScreens } from './secret-screens.js';
import { OutputArea } from '../../modules/ui/output-area.js';
import { setupCopyButton } from '../../modules/ui/copy-button.js';
import { createFindBar, buildFindBarElement, bindFindShortcut } from '../../modules/ui/find-bar.js';
import { makeCenteredSearchResizable } from '../../modules/ui/header-search-resize.js';
import { searchWidthKey } from '../../modules/ui/search-storage-keys.js';
import { attachFoldToggle, structuredBodyText, structuredFileExtension } from '../../modules/ui/structured-body.js';
import { openQueryTreeModal } from './query-tree-modal.js';
import { attachSelectAll } from '../../modules/ui/select-all.js';
import { registerPanelRetranslate } from '../../modules/ui/retranslate-registry.js';
import type { DevicePanelRoot } from '../../types/device-panel-dom.js';
import { rendererError } from '../../modules/utils/logger.js';
import { S } from '@shared/strings/index.js';

export function setupQueries(panel: DevicePanelRoot, api: QueriesDeviceApi): void {
  panel.rokuDevStudioApi = api;

  const queryOutput = panel.querySelector<HTMLElement>('.query-output');
  const copyBtn = panel.querySelector<HTMLButtonElement>('.copy-query-btn');
  const saveBtn = panel.querySelector<HTMLButtonElement>('.save-query-btn');
  const clearBtn = panel.querySelector<HTMLButtonElement>('.clear-query-btn');
  const removePluginSection = panel.querySelector<HTMLElement>('.remove-plugin-section');
  const openFiddleBtn = panel.querySelector<HTMLButtonElement>('.open-fiddle-btn');

  if (openFiddleBtn) {
    // The "Open Fiddle" action only makes sense when we can resolve the
    // panel's device back into the Fiddle dropdown. Click hands off to the
    // app-level helper that builds the snapshot + opens the window with the
    // originating device preselected. Button renders as a no-op (and does
    // nothing) if the helper isn't available yet, so this is safe to bind
    // unconditionally.
    openFiddleBtn.addEventListener('click', () => {
      const opener = (window as unknown as {
        __rdsOpenFiddleForDevice?: (locator: { ip: string; isRemote?: boolean; serverUrl?: string | null }) => void;
      }).__rdsOpenFiddleForDevice;
      if (typeof opener !== 'function') return;
      opener({
        ip: api.ip,
        isRemote: !!api.isRemote,
        serverUrl: api.serverUrl || null
      });
    });
  }

  if (!queryOutput || !copyBtn) {
    rendererError('Query elements not found:', { queryOutput, copyBtn });
    return;
  }

  if (removePluginSection) {
    removePluginSection.style.display = 'none';
  }

  // Shared simple find bar, hosted inline in the Results card header to save vertical space. Shown
  // only when results are present (driven by OutputArea display/clear).
  const findBarEl = buildFindBarElement(S.queries.findInResults);
  findBarEl.classList.add('find-bar-header');
  const resultsHeader = panel.querySelector('.query-results-card-header');
  if (resultsHeader instanceof HTMLElement) resultsHeader.appendChild(findBarEl);
  else queryOutput.insertAdjacentElement('beforebegin', findBarEl);
  // Per-device scope so history + saved width don't bleed across device tabs.
  const scopeKey = api.ip || 'unknown';
  const findBar = createFindBar({
    bodyEl: queryOutput,
    barEl: findBarEl,
    highlightId: 'ecp-find',
    historyScope: scopeKey
  });
  if (findBar) bindFindShortcut(queryOutput, findBar);
  // Centered, drag-to-resize behavior for the Results search box. Left group is
  // the icon-actions (Copy/Save/Clear); there's no right group.
  makeCenteredSearchResizable(findBarEl, {
    storageKey: searchWidthKey('query', scopeKey),
    leftGroupSelector: '.card-header-actions',
    rightGroupSelector: '.query-tree-btn',
    minWidthPx: 220
  });

  // Collapsible JSON/XML nodes in the results (delegated twisty handler survives re-renders).
  attachFoldToggle(queryOutput);

  // Cmd/Ctrl+A selects all the results text (when the output is focused) instead of the page.
  attachSelectAll(queryOutput);

  const treeBtn = panel.querySelector<HTMLButtonElement>('.query-tree-btn');
  treeBtn?.addEventListener('click', () => openQueryTreeModal(structuredBodyText(queryOutput), treeBtn));

  // Results empty state: one quirky line from the catalog, the next one each time the area empties.
  const emptyEl = panel.querySelector<HTMLElement>('[data-query-empty]');
  const emptyText = emptyEl?.querySelector<HTMLElement>('.query-empty-text') ?? null;
  let emptyIdx = Math.floor(Math.random() * S.queries.emptyLines.length);
  const renderEmptyLine = (): void => {
    if (!emptyText) return;
    const lines = S.queries.emptyLines;
    const line = lines[emptyIdx % lines.length] ?? '';
    emptyIdx = (emptyIdx + 1) % lines.length;
    emptyText.replaceChildren(
      ...line.split('`').map((seg, i) =>
        i % 2 ? Object.assign(document.createElement('code'), { textContent: seg }) : document.createTextNode(seg)
      )
    );
  };
  const setEmptyVisible = (visible: boolean): void => {
    if (!emptyEl || !emptyText) return;
    emptyEl.hidden = !visible;
    if (!visible) return;
    // OutputArea.clear() empties the box but leaves it displayed (`.visible` is !important, so an inline
    // display:none loses); put it back in its initial hidden state while the empty state owns the body.
    // display() / show() flip the classes again when content arrives.
    queryOutput.classList.remove('visible');
    queryOutput.classList.add('hidden');
    queryOutput.style.display = '';
    renderEmptyLine();
  };
  registerPanelRetranslate(panel, () => {
    if (emptyEl && !emptyEl.hidden) renderEmptyLine();
  });

  // Manage the Copy/Save/Clear icon buttons here (not via OutputArea's copyButton) so all three
  // toggle together and keep the `.btn` inline-flex centering for their icons.
  const outputArea = new OutputArea(queryOutput, null, (hasContent) => {
    setEmptyVisible(!hasContent);
    // Any new content resets the device-identity blur marker; runQuery re-adds it
    // only for a Device Info result (which dumps serial/MAC/IP). This keeps a prior
    // Device Info blur from bleeding onto the next query / POST / telnet output.
    queryOutput.classList.remove('query-output--sensitive');
    // Tree button (header, right end) only while the result is XML.
    if (treeBtn) treeBtn.hidden = !queryOutput.querySelector('.structured-body.telnet-hl-xml');
    findBar?.setVisible(hasContent);
    if (hasContent) findBar?.refresh();
    const display = hasContent ? 'inline-flex' : 'none';
    copyBtn.style.display = display;
    if (saveBtn) saveBtn.style.display = display;
    if (clearBtn) clearBtn.style.display = display;
  });

  // Copy/Save operate on the visible text (or the structured source for JSON/XML) — never the
  // rendered HTML, so plain-text command output (e.g. `free -m`) isn't mistaken for markup.
  setupCopyButton(copyBtn, () => structuredBodyText(queryOutput), {
    successText: S.common.copied,
    duration: 2000
  });

  saveBtn?.addEventListener('click', () => {
    const content = structuredBodyText(queryOutput);
    if (!content) return;
    void window.roku?.saveTextFile?.({
      content,
      defaultName: `ecp-response-${Date.now()}.${structuredFileExtension(content)}`,
      dialogTitle: S.queries.saveResultsDialog
    });
  });

  clearBtn?.addEventListener('click', () => {
    outputArea.clear();
    if (removePluginSection) removePluginSection.style.display = 'none';
  });
  setEmptyVisible(true);

  setupSecretScreens(panel);

  const { runQuery } = setupQueryButtons(panel, api, outputArea, removePluginSection);

  const { runPost } = setupPostButtons(panel, api, outputArea, removePluginSection);

  const { runTelnetCommand } = setupTelnetCommands(panel, api, outputArea, removePluginSection);

  setupRemovePlugin(panel, api, outputArea);

  setupQueryCombobox(panel, {
    query: (endpoint) => runQuery(endpoint),
    post: (endpoint) => runPost(endpoint),
    telnet: (command) => runTelnetCommand(command)
  });
}
