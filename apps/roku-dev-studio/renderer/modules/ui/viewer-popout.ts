/**
 * "Open in New Window" for the viewer modals (formatted JSON/XML, URL, Queries Tree View): hands the
 * modal's content to main as a `ViewerPayload` snapshot, which opens it docked in a Viewer window
 * (main/viewer-window.ts). The button exists only where the window's preload can open one — the
 * Viewer window itself exposes no `openViewer`, so a pop-out never offers to pop out again.
 */
import { S } from '@shared/strings/index.js';
import type { ViewerPayload } from '@shared/ipc/viewer-payload.js';

export function createViewerPopoutButton(payload: () => ViewerPayload, onPoppedOut: () => void): HTMLButtonElement | null {
  if (typeof window.roku?.openViewer !== 'function') return null;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'modal-header-icon-btn viewer-popout-btn';
  b.title = S.common.openInNewWindow;
  b.setAttribute('aria-label', S.common.openInNewWindow);
  // Fixed, trusted template (no runtime text inside).
  b.innerHTML = '<span class="icon icon-sm"><svg><use href="#icon-open-window"/></svg></span>';
  b.addEventListener('click', () => {
    void window.roku.openViewer(payload());
    // A pop-out is a move, not a copy: the modal closes as the window opens.
    onPoppedOut();
  });
  return b;
}
