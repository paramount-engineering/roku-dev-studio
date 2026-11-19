/**
 * The relay-hosted debugger sessions as drivers: one BrightScript (8081) and one TypeScript (Hermes 9999) client per
 * RDS Relay server, speaking to its `/device/:ip/debugger/*` and `/device/:ip/ts-debugger/*` routes. Both the
 * Console's `Remote*` IPC handlers (ipc/remote-handlers.ts) and the MCP bridge (mcp-bridge.ts) drive these same
 * objects, so the route table, the heap-poll cadence, the source-map decode of relay frames and the breakpoint
 * position resolution exist once. The drivers mirror the controllers' method shapes (`TsDebugSessionController` /
 * `DebugSessionController`) so a caller can hold either the local controller or a relay driver.
 */
import type { TsDebugSessionController, TsDebuggerStatus, TsExceptionLine, DecodedCallFrame } from 'roku-dev-studio-api/lib/ts-debugger/ts-debug-session-controller';
import type { DebugSessionController } from 'roku-dev-studio-api/lib/debugger/debug-session-controller';
import type { SourceMapDecoder } from 'roku-dev-studio-api/lib/ts-debugger/source-map-decode';
import { remoteHttpRequest } from './remote-http';
import { resolveRemoteDeviceSerial } from './remote-device-registry';
import { getTsDebugSessionController, resolveLocalDecoder, tsDebuggerOffRefusal, tsHeapPollMs } from './ipc/ts-debugger-handlers';

/** The slice of `TsDebugSessionController` the TS verbs drive. Local + RCE devices pass main's own controller;
 *  a relay device passes `relayTsDebugDriver` (its session is relay-hosted — 9999 is single-client and the relay
 *  server runs the same controller, so the desktop never dials a relay device's port itself). */
export type TsDebugDriver = {
  [K in 'attach' | 'detach' | 'status' | 'evaluate' | 'console' | 'errors' | 'pause' | 'resume' | 'stepIn' | 'stepOut' | 'stepOver' | 'heapSnapshot' | 'collectGarbage'
    | 'variables' | 'setBreakpoint' | 'removeBreakpoint' | 'setExceptionBreakpoints' | 'setWatches' | 'perfStart' | 'perfStop']: (
    ...args: Parameters<TsDebugSessionController[K]>
  ) => ReturnType<TsDebugSessionController[K]> | Promise<Awaited<ReturnType<TsDebugSessionController[K]>>>;
};

/** Forward each verb to the relay's `/device/<ip>/ts-debugger/*` routes (`{ success, data?, error? }` envelope;
 *  the heap snapshot streams raw JSON and is saved into Downloads exactly like the local verb). */
export function relayTsDebugDriver(serverUrl: string): TsDebugDriver {
  const route = (ip: string, sub: string): string => `/device/${encodeURIComponent(ip)}/ts-debugger/${sub}`;
  // `any`: wire data serialized by the relay's own controller — the same shapes the local driver returns.
  const call = async (ip: string, sub: string, method: 'GET' | 'POST', body: Record<string, unknown> | null = null, timeout?: number): Promise<any> => {
    const r = (await remoteHttpRequest(serverUrl, route(ip, sub), method, body, timeout)) as { success?: boolean; data?: unknown; error?: string } | null;
    if (!r?.success) throw new Error(r?.error || 'Request failed.');
    return r.data;
  };
  // The relay has no developer project, so its controller reports `sourceMap: null` and leaves frames undecoded.
  // Decode with the desktop's own per-device map — what the window does through `IPC.TsDecodeFrames`.
  const decodeFrames = <T extends DecodedCallFrame>(d: SourceMapDecoder, frames: T[]): T[] =>
    frames.map((f) => (f.original ? f : { ...f, original: d.decode(f) }));
  const decodeStatus = (ip: string, st: TsDebuggerStatus): TsDebuggerStatus => {
    const d = resolveLocalDecoder(ip, resolveRemoteDeviceSerial(ip));
    if (!d) return st;
    return { ...st, sourceMap: st.sourceMap ?? d.mapPath, ...(st.callFrames ? { callFrames: decodeFrames(d, st.callFrames) } : {}) };
  };
  const decodeErrors = (ip: string, errors: TsExceptionLine[]): TsExceptionLine[] => {
    const d = resolveLocalDecoder(ip, resolveRemoteDeviceSerial(ip));
    return d ? errors.map((e) => ({ ...e, frames: decodeFrames(d, e.frames) })) : errors;
  };
  return {
    // Same body as the Console's relay attach (`remote-handlers.ts` tsPost): the user's TS Heap Poll cadence.
    attach: async (ip) => {
      // The same gate as the local controller's: Settings → RSG 2.0 → "Enable TypeScript Debugger".
      const off = tsDebuggerOffRefusal();
      if (off) throw new Error(off);
      return decodeStatus(ip, await call(ip, 'attach', 'POST', { heapPollMs: tsHeapPollMs() }, 30_000));
    },
    detach: (ip) => call(ip, 'detach', 'POST', {}),
    status: async (ip) => decodeStatus(ip, await call(ip, 'status', 'GET')),
    evaluate: (ip, expression, frameIndex) => call(ip, 'evaluate', 'POST', { expression, frameIndex }),
    console: (ip, afterCursor) => call(ip, 'console', 'POST', { afterCursor }),
    errors: async (ip) => decodeErrors(ip, await call(ip, 'errors', 'GET')),
    pause: (ip) => call(ip, 'pause', 'POST', {}),
    resume: (ip) => call(ip, 'continue', 'POST', {}),
    stepOver: (ip) => call(ip, 'step', 'POST', { kind: 'over' }),
    stepIn: (ip) => call(ip, 'step', 'POST', { kind: 'in' }),
    stepOut: (ip) => call(ip, 'step', 'POST', { kind: 'out' }),
    collectGarbage: (ip) => call(ip, 'collect-garbage', 'POST', {}),
    variables: (ip, objectId) => call(ip, 'variables', 'POST', { objectId }),
    // The relay has no project source map: resolve the compiled position here from the desktop's own RSG record
    // (recorded at relay sideload) and send it along, exactly like the Console's `RemoteTsDebuggerSetBreakpoint`.
    setBreakpoint: (ip, file, line, condition, generated) => {
      const g = generated ?? resolveLocalDecoder(ip, resolveRemoteDeviceSerial(ip))?.generated(file, line) ?? null;
      return call(ip, 'set-breakpoint', 'POST', { file, line, condition, ...(g ? { generated: { line: g.line, column: g.column } } : {}) });
    },
    removeBreakpoint: (ip, id) => call(ip, 'remove-breakpoint', 'POST', { id }),
    setExceptionBreakpoints: (ip, next) => call(ip, 'set-exception-breakpoints', 'POST', { caught: next.caught, uncaught: next.uncaught }),
    setWatches: (ip, watches) => call(ip, 'set-watches', 'POST', { watches }),
    // Device Performance lease on the relay-hosted session; the desktop's heap-poll cadence rides along like on attach.
    perfStart: (ip, serial) => call(ip, 'perf-start', 'POST', { serial, heapPollMs: tsHeapPollMs() }),
    perfStop: (ip) => call(ip, 'perf-stop', 'POST', {}),
    heapSnapshot: async (ip) => {
      const target = getTsDebugSessionController().defaultHeapSnapshotPath(ip);
      const { streamRemoteTsHeapSnapshot } = require('./ipc/remote-handlers') as typeof import('./ipc/remote-handlers');
      return { path: target, bytes: await streamRemoteTsHeapSnapshot(serverUrl, ip, target) };
    }
  };
}


/** The slice of `DebugSessionController` the BrightScript verbs drive — same shape as `TsDebugDriver`. Local + RCE
 *  devices pass `localBrsDebugDriver` (main's controller); a relay device passes `relayBrsDebugDriver` (its session is
 *  relay-hosted — 8081 is single-client and the Console attached through the relay, so a second session from here
 *  would either fight it or report "not attached"). The controller's sync reads (`status`/`getStop`/`getBreakpoints`)
 *  become async over HTTP, so the verbs `await` all of them. */
export type BrsDebugDriver = {
  [K in 'attach' | 'detach' | 'status' | 'getStop' | 'getBreakpoints' | 'continue' | 'pause' | 'stepOver' | 'stepIn' | 'stepOut'
    | 'stackTrace' | 'variables' | 'execute' | 'addBreakpoints' | 'removeBreakpointsByLocation' | 'setExceptionBreakpoints']: (
    ...args: Parameters<DebugSessionController[K]>
  ) => ReturnType<DebugSessionController[K]> | Promise<Awaited<ReturnType<DebugSessionController[K]>>>;
};


export function relayBrsDebugDriver(serverUrl: string): BrsDebugDriver {
  const route = (ip: string, sub: string): string => `/device/${encodeURIComponent(ip)}/debugger/${sub}`;
  // `any`: wire data serialized by the relay's own controller — the same shapes the local driver returns.
  const call = async (ip: string, sub: string, method: 'GET' | 'POST', body: Record<string, unknown> | null = null, timeout?: number): Promise<any> => {
    const r = (await remoteHttpRequest(serverUrl, route(ip, sub), method, body, timeout)) as { success?: boolean; data?: unknown; error?: string } | null;
    if (!r?.success) throw new Error(r?.error || 'Request failed.');
    return r.data;
  };
  // An unknown route on the relay is `sendError(res, 'Not Found', 404)` → `call` throws exactly that message.
  const isMissingRoute = (e: unknown): boolean => e instanceof Error && /not found/i.test(e.message);
  return {
    // Same `{ ok, error? }` contract as the controller's attach; 25 s matches the Console's own relay attach timeout.
    attach: (ip) => call(ip, 'attach', 'POST', {}, 25_000).then(() => ({ ok: true }), (e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : String(e) })),
    detach: (ip) => call(ip, 'detach', 'POST', {}),
    status: (ip) => call(ip, 'status', 'GET'),
    // `data: null` until the relay controller retains a snapshot (same as the local `getStop`), so
    // wait-for-stop keeps polling. Older relay (no route) → the on-demand partial stop.
    getStop: (ip) => call(ip, 'stop', 'GET').catch(async (e: unknown) => {
      if (!isMissingRoute(e)) throw e;
      return {
        ip,
        stackFrames: await call(ip, 'stack-trace', 'POST', {}).catch(() => undefined),
        variables: await call(ip, 'variables', 'POST', {}).catch(() => undefined),
        partial: true
      };
    }),
    getBreakpoints: (ip) => call(ip, 'breakpoints', 'GET').catch((e: unknown) => {
      if (!isMissingRoute(e)) throw e;
      throw new Error('Breakpoint listing is not available on this RDS Relay server — it predates GET /device/:ip/debugger/breakpoints; update the relay. debugger_set_breakpoints / debugger_remove_breakpoints return the affected entries.');
    }),
    continue: (ip) => call(ip, 'continue', 'POST', {}),
    pause: (ip) => call(ip, 'pause', 'POST', {}),
    stepOver: (ip, threadIndex) => call(ip, 'step-over', 'POST', { threadIndex }),
    stepIn: (ip, threadIndex) => call(ip, 'step-in', 'POST', { threadIndex }),
    stepOut: (ip, threadIndex) => call(ip, 'step-out', 'POST', { threadIndex }),
    stackTrace: (ip, threadIndex) => call(ip, 'stack-trace', 'POST', { threadIndex }),
    variables: (ip, opts) => call(ip, 'variables', 'POST', { ...opts }),
    execute: (ip, sourceCode, opts) => call(ip, 'execute', 'POST', { sourceCode, ...opts }),
    addBreakpoints: (ip, breakpoints) => call(ip, 'add-breakpoints', 'POST', { breakpoints }),
    removeBreakpointsByLocation: (ip, locations) => call(ip, 'remove-breakpoints-by-location', 'POST', { locations }),
    setExceptionBreakpoints: (ip, filters) => call(ip, 'set-exception-breakpoints', 'POST', { filters })
  };
}
