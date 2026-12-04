/**
 * Snapshot a viewer modal hands to main when the user pops it out into its own window
 * (main/viewer-window.ts → renderer/components/viewer/viewer.ts). Strings only, so it crosses IPC
 * as-is; it lives in memory for that window and dies with it — nothing is persisted.
 *
 *  - `json`: the Console / Network Inspector formatted viewer (console-structured-view-modal.ts).
 *    `titlePrefix` is the base the modal titled itself with ("Console", a log file name, "Network Inspector").
 *  - `url`: the URL breakdown viewer (console-url-modal.ts).
 *  - `xml`: the XML Viewer (query-tree-modal.ts) — XML / Tree / Graph tabs, opened by the Queries card and by every
 *    console-detected XML; `view` is the tab it was on, so the window opens on the same one.
 *
 * `title` is the window title — the modal's own title text at the moment it was popped out.
 */
export type ViewerPayload =
  | { kind: 'json'; title: string; titlePrefix: string; raw: string; formatted: string }
  | { kind: 'url'; title: string; titlePrefix: string; url: string }
  | { kind: 'xml'; title: string; xml: string; view: 'xml' | 'tree' | 'graph' };

export function isViewerPayload(p: unknown): p is ViewerPayload {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  if (typeof o.title !== 'string') return false;
  switch (o.kind) {
    case 'json':
      return typeof o.titlePrefix === 'string' && typeof o.raw === 'string' && typeof o.formatted === 'string';
    case 'url':
      return typeof o.titlePrefix === 'string' && typeof o.url === 'string';
    case 'xml':
      return typeof o.xml === 'string' && (o.view === 'xml' || o.view === 'tree' || o.view === 'graph');
    default:
      return false;
  }
}
