/**
 * Settings-window IPC for Agent Tool Requests: one `ipcMain.handle` per `IPC.ToolRequests*`
 * channel (shared/ipc/channels.ts), each a thin shim over `ToolRequestsService` taking the payload
 * shapes preload-settings.ts sends. The renderer is not trusted — every field is type-checked
 * before it reaches the service (ids → string[], flags → boolean, objects → plain objects), and an
 * import decision carries only the preview index + choice (the record is looked up in main).
 *
 * Also owns the two file dialogs (export / import preview, parented on the invoking window) and
 * fans `service.onChange` out to every open window as `IPC.ToolRequestsChanged`. Electron reaches
 * this module only through `deps`, so the verify script can drive it with fakes.
 */
import type { BrowserWindow, Dialog, IpcMain, IpcMainInvokeEvent } from 'electron';
import * as fs from 'fs';
import { IPC } from '../../shared/ipc/channels';
import { S } from '../../shared/strings/index';
import {
  TOOL_REQUESTS_FILE_MAX_BYTES,
  type ToolRequestExportResult,
  type ToolRequestImportPreview,
  type ToolRequestUpdatePatch
} from '../../shared/tool-requests-types';
import { isPlainObject as isObj } from './sanitize';
import type { ToolRequestImportChoice, ToolRequestsService } from './service';
import { parseIssueUrl } from './issue';
import { writeFileAtomic } from './store';

export type ToolRequestsIpcDeps = {
  service: ToolRequestsService;
  dialog: Dialog;
  /** Live MCP tool names for the derived `available` status on refresh (see main.ts for the source). */
  getKnownToolNames(): string[];
  /** `BrowserWindow.getAllWindows()` — the `tool-requests:changed` fan-out targets. */
  getAllWindows(): BrowserWindow[];
  /** The (live) window that sent the invoke, to parent the file dialogs on; null when gone. */
  ownerWindow(event: IpcMainInvokeEvent): BrowserWindow | null;
  /** `clipboard.readText` — read ONLY when the Settings window asks (on focus after a Submit), never polled. */
  readClipboardText(): string;
};

const IMPORT_ACTIONS: ReadonlySet<string> = new Set(['add', 'merge', 'keep_both', 'skip']);

const obj = (v: unknown): Record<string, unknown> => (isObj(v) ? v : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
/** `undefined` when absent/not an array — the service treats that as "all requests". */
const optStrArr = (v: unknown): string[] | undefined => (Array.isArray(v) ? strArr(v) : undefined);
const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The renderer sends the whole candidate back; only its index, the action and mergeIntoId are read. */
function importChoice(v: unknown): ToolRequestImportChoice | null {
  if (!isObj(v) || !isObj(v.candidate) || typeof v.candidate.index !== 'number') return null;
  if (typeof v.action !== 'string' || !IMPORT_ACTIONS.has(v.action)) return null;
  if (v.mergeIntoId !== undefined && typeof v.mergeIntoId !== 'string') return null;
  return { candidate: { index: v.candidate.index }, action: v.action as ToolRequestImportChoice['action'], mergeIntoId: v.mergeIntoId };
}

export function setupToolRequestsIpc(ipcMain: IpcMain, deps: ToolRequestsIpcDeps): void {
  const { service, dialog } = deps;
  const jsonFilter = () => [{ name: S.toolRequests.jsonFileFilter, extensions: ['json'] }];

  ipcMain.handle(IPC.ToolRequestsList, () => service.getAll());

  ipcMain.handle(IPC.ToolRequestsUpdate, (_e, payload: unknown) => {
    const p = obj(payload);
    return service.update(str(p.id), obj(p.patch) as ToolRequestUpdatePatch);
  });

  ipcMain.handle(IPC.ToolRequestsSetArchived, (_e, payload: unknown) => {
    const p = obj(payload);
    service.setArchived(strArr(p.ids), p.archived === true);
  });

  ipcMain.handle(IPC.ToolRequestsSetDismissed, (_e, payload: unknown) => {
    const p = obj(payload);
    service.setDismissed(strArr(p.ids), p.dismissed === true);
  });

  ipcMain.handle(IPC.ToolRequestsDelete, (_e, payload: unknown) => {
    const p = obj(payload);
    service.delete(strArr(p.ids), p.dontSuggestAgain === true);
  });

  ipcMain.handle(IPC.ToolRequestsMerge, (_e, payload: unknown) => {
    const p = obj(payload);
    return service.merge(str(p.primaryId), strArr(p.otherIds));
  });

  ipcMain.handle(IPC.ToolRequestsIssueDraft, (_e, payload: unknown) => {
    const p = obj(payload);
    return service.issueDraft(str(p.id), p.includeAgentInfo !== false);
  });

  ipcMain.handle(IPC.ToolRequestsSubmit, (_e, payload: unknown) => {
    const p = obj(payload);
    const ed = p.edits === undefined ? undefined : obj(p.edits);
    return service.submit(str(p.id), p.includeAgentInfo !== false, ed && { title: str(ed.title), body: str(ed.body) });
  });

  ipcMain.handle(IPC.ToolRequestsLinkIssue, (_e, payload: unknown) => {
    const p = obj(payload);
    return service.linkIssue(str(p.id), str(p.url));
  });

  ipcMain.handle(IPC.ToolRequestsMarkSubmitted, (_e, payload: unknown) => {
    const p = obj(payload);
    service.markSubmitted(str(p.id), p.submitted !== false);
  });

  ipcMain.handle(IPC.ToolRequestsMarkAvailable, (_e, payload: unknown) => {
    const p = obj(payload);
    service.markAvailable(str(p.id), p.available === true);
  });

  ipcMain.handle(IPC.ToolRequestsRefreshStatus, (_e, payload: unknown) => {
    const p = obj(payload);
    return service.refreshIssueStatuses({ ids: optStrArr(p.ids), force: p.force === true, knownToolNames: deps.getKnownToolNames() });
  });

  ipcMain.handle(IPC.ToolRequestsExport, async (event, payload: unknown): Promise<ToolRequestExportResult> => {
    const ids = optStrArr(obj(payload).ids);
    const opts = { defaultPath: `tool-requests-${new Date().toISOString().slice(0, 10)}.json`, filters: jsonFilter() };
    const win = deps.ownerWindow(event);
    const picked = await (win ? dialog.showSaveDialog(win, opts) : dialog.showSaveDialog(opts));
    if (picked.canceled || !picked.filePath) return { saved: false };
    try {
      const file = service.exportRequests(ids);
      writeFileAtomic(picked.filePath, JSON.stringify(file, null, 2));
      return { saved: true, path: picked.filePath, count: file.requests.length };
    } catch (e) {
      return { saved: false, error: errMsg(e) };
    }
  });

  ipcMain.handle(IPC.ToolRequestsImportPreview, async (event): Promise<ToolRequestImportPreview | null> => {
    const opts = { properties: ['openFile' as const], filters: jsonFilter() };
    const win = deps.ownerWindow(event);
    const picked = await (win ? dialog.showOpenDialog(win, opts) : dialog.showOpenDialog(opts));
    const filePath = picked.canceled ? '' : picked.filePaths[0] ?? '';
    if (!filePath) return null;
    const rejected = (reason: string): ToolRequestImportPreview => ({ candidates: [], rejected: [{ index: -1, reason }], fileVersion: 0 });
    try {
      // Same ceiling as the queue file: anything bigger cannot have come from Export.
      if (fs.statSync(filePath).size > TOOL_REQUESTS_FILE_MAX_BYTES) {
        return rejected(S.toolRequests.importFileTooLarge(TOOL_REQUESTS_FILE_MAX_BYTES / (1024 * 1024)));
      }
      return service.importPreview(JSON.parse(fs.readFileSync(filePath, 'utf8')));
    } catch {
      return rejected(S.toolRequests.importFileUnreadable);
    }
  });

  ipcMain.handle(IPC.ToolRequestsImportApply, (_e, payload: unknown) => {
    const raw = obj(payload).decisions;
    const choices = Array.isArray(raw) ? raw.map(importChoice).filter((c): c is ToolRequestImportChoice => c !== null) : [];
    return service.importApply(choices);
  });

  ipcMain.handle(IPC.ToolRequestsBadgeCount, () => service.getBadgeCount());

  // First-launch notice dismissed or followed (design §13.2): seen forever, independent of the toggle.
  // The clipboard text itself never leaves main: only a parsed issue of THIS repo comes back.
  ipcMain.handle(IPC.ToolRequestsClipboardIssue, () => {
    try {
      const parsed = parseIssueUrl(deps.readClipboardText().trim());
      return parsed.ok ? { number: parsed.number, url: parsed.url } : null;
    } catch {
      return null;
    }
  });

  ipcMain.handle(IPC.ToolRequestsNoticeSeen, () => service.markNoticeSeen());

  // Every successful store save → every window (Settings badge/modal, main window) re-reads.
  service.onChange(() => {
    for (const win of deps.getAllWindows()) {
      if (win.isDestroyed() || win.webContents.isDestroyed()) continue;
      try {
        win.webContents.send(IPC.ToolRequestsChanged);
      } catch {
        /* window mid-close */
      }
    }
  });
}
