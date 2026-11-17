/**
 * The TypeScript (RSG 2.0) debugger's renderer bridge — one definition spread into every preload that
 * hosts it (`preload.ts` for the main window, `port-terminal-preload.ts` for the Ports window's 9999 tab).
 * `tsDebugger*` drives main's own session (local + RCE devices); the `remoteTsDebugger*` variants are
 * proxied to the relay that owns a relay device's session. The renderer picks by `serverUrl`.
 */
import type { IpcRenderer, IpcRendererEvent } from 'electron';
import { IPC } from './channels.js';

export function tsDebuggerBridge(ipcRenderer: IpcRenderer) {
  const subscribe = (channel: string) => (callback: (data: unknown) => void): (() => void) => {
    const handler = (_event: IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  };
  return {
    tsDebuggerAttach: (ip: string, serial?: string) => ipcRenderer.invoke(IPC.TsDebuggerAttach, { ip, serial }),
    tsDebuggerDetach: (ip: string) => ipcRenderer.invoke(IPC.TsDebuggerDetach, { ip }),
    tsDebuggerStatus: (ip: string) => ipcRenderer.invoke(IPC.TsDebuggerStatus, { ip }),
    tsDebuggerEvaluate: (ip: string, expression: string, frameIndex?: number) => ipcRenderer.invoke(IPC.TsDebuggerEvaluate, { ip, expression, frameIndex }),
    tsDebuggerVariables: (ip: string, objectId: string) => ipcRenderer.invoke(IPC.TsDebuggerVariables, { ip, objectId }),
    tsDebuggerSetExceptionBreakpoints: (ip: string, caught: boolean, uncaught: boolean) => ipcRenderer.invoke(IPC.TsDebuggerSetExceptionBreakpoints, { ip, caught, uncaught }),
    tsDebuggerSetWatches: (ip: string, watches: string[]) => ipcRenderer.invoke(IPC.TsDebuggerSetWatches, { ip, watches }),
    tsDebuggerPause: (ip: string) => ipcRenderer.invoke(IPC.TsDebuggerPause, { ip }),
    tsDebuggerResume: (ip: string) => ipcRenderer.invoke(IPC.TsDebuggerResume, { ip }),
    tsDebuggerStepOver: (ip: string) => ipcRenderer.invoke(IPC.TsDebuggerStepOver, { ip }),
    tsDebuggerStepIn: (ip: string) => ipcRenderer.invoke(IPC.TsDebuggerStepIn, { ip }),
    tsDebuggerStepOut: (ip: string) => ipcRenderer.invoke(IPC.TsDebuggerStepOut, { ip }),
    tsDebuggerConsole: (ip: string, afterCursor?: number) => ipcRenderer.invoke(IPC.TsDebuggerConsole, { ip, afterCursor }),
    tsDebuggerHeapSnapshot: (ip: string, dialogTitle?: string) => ipcRenderer.invoke(IPC.TsDebuggerHeapSnapshot, { ip, dialogTitle }),
    // Device Performance feed — shares the debugger's session (see TsSessionOwner in shared/ts-perf-types.ts).
    tsDebuggerPerfStart: (ip: string, serial?: string) => ipcRenderer.invoke(IPC.TsDebuggerPerfStart, { ip, serial }),
    tsDebuggerPerfStop: (ip: string) => ipcRenderer.invoke(IPC.TsDebuggerPerfStop, { ip }),
    tsDebuggerCollectGarbage: (ip: string) => ipcRenderer.invoke(IPC.TsDebuggerCollectGarbage, { ip }),
    tsDebuggerSetBreakpoint: (ip: string, file: string, line: number, condition?: string) => ipcRenderer.invoke(IPC.TsDebuggerSetBreakpoint, { ip, file, line, condition }),
    tsDebuggerRemoveBreakpoint: (ip: string, id: string) => ipcRenderer.invoke(IPC.TsDebuggerRemoveBreakpoint, { ip, id }),
    tsDecodeFrames: (ip: string, serial: string | undefined, frames: Array<{ url?: string; line: number; column: number }>) =>
      ipcRenderer.invoke(IPC.TsDecodeFrames, { ip, serial, frames }),
    // Remote (RDS Relay) variants — the session runs on the relay; main proxies these to its
    // /device/:ip/ts-debugger/* routes. The renderer's sidebar/charts pick local vs remote by device.
    remoteTsDebuggerAttach: (serverUrl: string, ip: string, serial?: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerAttach, { serverUrl, ip, serial }),
    remoteTsDebuggerDetach: (serverUrl: string, ip: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerDetach, { serverUrl, ip }),
    remoteTsDebuggerStatus: (serverUrl: string, ip: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerStatus, { serverUrl, ip }),
    remoteTsDebuggerProbe: (serverUrl: string, ip: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerProbe, { serverUrl, ip }),
    remoteTsDebuggerEvaluate: (serverUrl: string, ip: string, expression: string, frameIndex?: number) => ipcRenderer.invoke(IPC.RemoteTsDebuggerEvaluate, { serverUrl, ip, expression, frameIndex }),
    remoteTsDebuggerVariables: (serverUrl: string, ip: string, objectId: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerVariables, { serverUrl, ip, objectId }),
    remoteTsDebuggerSetExceptionBreakpoints: (serverUrl: string, ip: string, caught: boolean, uncaught: boolean) => ipcRenderer.invoke(IPC.RemoteTsDebuggerSetExceptionBreakpoints, { serverUrl, ip, caught, uncaught }),
    remoteTsDebuggerSetWatches: (serverUrl: string, ip: string, watches: string[]) => ipcRenderer.invoke(IPC.RemoteTsDebuggerSetWatches, { serverUrl, ip, watches }),
    remoteTsDebuggerPause: (serverUrl: string, ip: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerPause, { serverUrl, ip }),
    remoteTsDebuggerResume: (serverUrl: string, ip: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerContinue, { serverUrl, ip }),
    remoteTsDebuggerStepOver: (serverUrl: string, ip: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerStepOver, { serverUrl, ip }),
    remoteTsDebuggerStepIn: (serverUrl: string, ip: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerStepIn, { serverUrl, ip }),
    remoteTsDebuggerStepOut: (serverUrl: string, ip: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerStepOut, { serverUrl, ip }),
    remoteTsDebuggerConsole: (serverUrl: string, ip: string, afterCursor?: number) => ipcRenderer.invoke(IPC.RemoteTsDebuggerConsole, { serverUrl, ip, afterCursor }),
    remoteTsDebuggerPerfStart: (serverUrl: string, ip: string, serial?: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerPerfStart, { serverUrl, ip, serial }),
    remoteTsDebuggerPerfStop: (serverUrl: string, ip: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerPerfStop, { serverUrl, ip }),
    remoteTsDebuggerCollectGarbage: (serverUrl: string, ip: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerCollectGarbage, { serverUrl, ip }),
    remoteTsDebuggerHeapSnapshot: (serverUrl: string, ip: string, dialogTitle?: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerHeapSnapshot, { serverUrl, ip, dialogTitle }),
    remoteTsDebuggerSetBreakpoint: (serverUrl: string, ip: string, file: string, line: number, condition?: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerSetBreakpoint, { serverUrl, ip, file, line, condition }),
    remoteTsDebuggerRemoveBreakpoint: (serverUrl: string, ip: string, id: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerRemoveBreakpoint, { serverUrl, ip, id }),
    remoteTsDebuggerStreamConnect: (serverUrl: string, holder?: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerStreamConnect, { serverUrl, holder }),
    remoteTsDebuggerStreamDisconnect: (serverUrl: string, holder?: string) => ipcRenderer.invoke(IPC.RemoteTsDebuggerStreamDisconnect, { serverUrl, holder }),
    onTsDebuggerState: subscribe(IPC.TsDebuggerState),
    onTsDebuggerConsole: subscribe(IPC.TsDebuggerConsoleEvent),
    onTsDebuggerException: subscribe(IPC.TsDebuggerExceptionEvent),
    onTsDebuggerHeap: subscribe(IPC.TsDebuggerHeap),
    onTsDebuggerPerf: subscribe(IPC.TsDebuggerPerf),
    onTsDebuggerWire: subscribe(IPC.TsDebuggerWire)
  };
}
