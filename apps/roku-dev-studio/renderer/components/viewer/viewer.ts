/**
 * Viewer window renderer — an empty shell that opens ONE of the shared viewer modals docked: the same
 * modules the Console, Network Inspector and Queries open in place, so a pop-out is pixel-identical to
 * the modal it came from and there is no second renderer to keep in sync. viewer.html's inline style
 * turns the overlay into a static panel filling the window; closing the modal (×, Escape) closes the
 * window. The preload exposes no `openViewer`, so the modals render no pop-out button here.
 */
import { applyI18n } from '@shared/strings/index.js';
import type { ViewerPayload } from '@shared/ipc/viewer-payload.js';
import { openConsoleStructuredViewer } from '../../modules/console-log/console-structured-view-modal.js';
import { openConsoleUrlViewer } from '../../modules/console-log/console-url-modal.js';
import { CONSOLE_VIEWER_CLOSED_EVENT } from '../../modules/console-log/console-viewer-bridge.js';
import { openQueryTreeModal } from '../queries/query-tree-modal.js';
import { initLocaleForWindow } from '../../modules/utils/locale-live.js';
import { mountWindowTitleStrip } from '../../modules/utils/window-title-strip.js';
import { installCrashCapture } from '../../modules/errors/install.js';
import { attachInstantTooltips } from '../../modules/utils/instant-tooltip.js';

const rokuApi = window.roku;

installCrashCapture({
  windowName: 'viewer',
  getSetting: rokuApi.getSetting,
  getAppInfo: rokuApi.getAppInfo,
  openExternal: rokuApi.openExternal
});

async function main(): Promise<void> {
  applyI18n(document);
  void initLocaleForWindow(rokuApi);
  attachInstantTooltips(document.body);
  mountWindowTitleStrip(() => rokuApi.setPrivacyMode(false));

  const payload = (await rokuApi.getViewerPayload()) as ViewerPayload | null;
  if (!payload) {
    window.close();
    return;
  }
  document.title = payload.title;
  const closeWindow = (): void => window.close();

  switch (payload.kind) {
    case 'json':
      document.addEventListener(CONSOLE_VIEWER_CLOSED_EVENT, closeWindow);
      openConsoleStructuredViewer(null, { kind: 'json', raw: payload.raw, formatted: payload.formatted }, { titlePrefix: payload.titlePrefix });
      break;
    case 'url':
      document.addEventListener(CONSOLE_VIEWER_CLOSED_EVENT, closeWindow);
      openConsoleUrlViewer(null, payload.url, { titlePrefix: payload.titlePrefix });
      break;
    case 'xml':
      openQueryTreeModal(payload.xml, null, { title: payload.title, initialView: payload.view, onClosed: closeWindow });
      break;
  }
}

void main();
