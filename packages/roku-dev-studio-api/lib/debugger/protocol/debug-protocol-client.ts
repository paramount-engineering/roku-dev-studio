/**
 * BrightScript Debug Protocol client — in-house implementation.
 *
 * Speaks Roku's binary socket-based debugger protocol (control port 8081)
 * directly over a TCP socket: no `roku-debug` / `smart-buffer` / `eventemitter3`
 * dependency. Drop-in for the small surface `DebugSessionController` used from
 * roku-debug's `DebugProtocolClient` — same method names, event names, and
 * `{ data: { threads|entries|variables|breakpoints } }` response shapes.
 *
 * Improvements over the wrapped library:
 *  - `connect()` rejects promptly on a refused/errored port instead of hanging.
 *  - Responses are plain JSON (no getters), and 64-bit ints are stringified so an
 *    IPC `JSON.stringify` can't silently drop the whole payload.
 *  - `protocol-version` carries the real version string.
 *
 * See https://developer.roku.com/dev/docs/socket-based-debugger.
 */
import { EventEmitter } from 'events';
import { CommandCode, DEBUG_CONTROL_PORT, DEBUGGER_MAGIC, ErrorCode, StepTypeCode } from './constants';
import {
  encodeAddBreakpoints,
  encodeAddConditionalBreakpoints,
  encodeContinue,
  encodeExecute,
  encodeHandshake,
  encodeRemoveBreakpoints,
  encodeSetExceptionBreakpoints,
  encodeStackTrace,
  encodeStep,
  encodeStop,
  encodeThreads,
  encodeVariables,
  type ExceptionBreakpointSpec
} from './encode';
import {
  parseBreakpoints,
  parseExecute,
  parseGeneric,
  parseHandshakeLegacy,
  parseHandshakeV3,
  parseSetExceptionBreakpoints,
  parseStackTrace,
  parseThreads,
  parseUpdate,
  parseVariables,
  versionGte,
  type ParseResult
} from './decode';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const net = require('net') as typeof import('net');

/** The minimal `net.Socket` surface this client actually uses — satisfied structurally by a real
 *  `net.Socket` (the default, local/remote transport) or by an RCE `RceSocket` (a `stream.Duplex`
 *  tunneled over the Device API's ports-bridge WebSocket), so `connectSocket` below can swap the
 *  transport without either side needing to know about the other. */
export interface DebugSocketLike {
  on(event: 'data', listener: (data: Buffer) => void): unknown;
  on(event: 'close', listener: () => void): unknown;
  on(event: 'error', listener: (err: Error) => void): unknown;
  once(event: 'error', listener: (err: Error) => void): unknown;
  write(data: Buffer): boolean;
  destroy(): void;
  removeAllListeners(): unknown;
}

export interface DebugProtocolClientOptions {
  host: string;
  controlPort?: number;
  /**
   * Overrides how the control/IO sockets are opened — an RCE session passes a factory that tunnels
   * through the Device API's ports-bridge (`wss://<instanceApiUrl>/api/v0/ports/<port>`, the same
   * mechanism already used for the telnet consoles) instead of a raw TCP connect. Defaults to
   * `net.Socket` against `host`, unchanged for local/LAN-relay devices.
   */
  connectSocket?: (port: number) => Promise<DebugSocketLike>;
  /**
   * Whether anyone is currently looking at the `'wire'` trace (the app passes "a Ports window is
   * open"). While it returns false no frame summary is built or emitted — the trace is per-frame
   * work with no consumer otherwise. Defaults to "yes whenever a 'wire' listener exists".
   */
  wireEnabled?: () => boolean;
}

interface AddBreakpointInput {
  filePath: string;
  lineNumber: number;
  hitCount?: number;
  ignoreCount?: number;
  conditionalExpression?: string;
}

type AnyResult = ParseResult<Record<string, unknown>>;

/** Emitted as `'wire'` for every control-port frame — see {@link DebugProtocolClient.emitWire}. */
export interface DebugWireFrame {
  dir: 'in' | 'out';
  /** `CommandCode` name for requests/responses, `UpdateTypeCode` name for device-initiated updates. */
  name: string;
  requestId: number;
  bytes: number;
  /** ms epoch */
  at: number;
  errorCode?: number;
  detail?: string;
}

const WIRE_DETAIL_MAX = 400;
const WIRE_HEADER_KEYS = new Set(['requestId', 'errorCode', 'packetLength', 'updateType']);

/** Compact JSON of a decoded frame minus its header fields, truncated — enough to read what the
 *  debugger asked/got without dumping a 200-variable snapshot into the trace. */
function summarizeWireData(data: Record<string, unknown>): string | undefined {
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (WIRE_HEADER_KEYS.has(k) || v === undefined) continue;
    body[k] = Array.isArray(v) && v.length > 5 ? `[${v.length} items]` : v;
  }
  if (Object.keys(body).length === 0) return undefined;
  let text: string;
  try {
    text = JSON.stringify(body);
  } catch {
    return undefined;
  }
  return text.length > WIRE_DETAIL_MAX ? `${text.slice(0, WIRE_DETAIL_MAX)}…` : text;
}

export class DebugProtocolClient extends EventEmitter {
  private readonly host: string;
  private readonly controlPort: number;
  private readonly wireEnabled?: () => boolean;
  private readonly connectSocket?: (port: number) => Promise<DebugSocketLike>;

  private controlSocket?: DebugSocketLike;
  private ioSocket?: DebugSocketLike;

  /** Unconsumed bytes received on the control socket. */
  private buffer: Buffer = Buffer.alloc(0);

  private handshakeComplete = false;
  private watchPacketLength = false;
  private ended = false;

  /** Negotiated protocol version (e.g. "3.2.0"); empty until the handshake lands. */
  protocolVersion = '';

  private isStopped = false;
  private primaryThread = 0;
  /** Index of the thread the last ALL_THREADS_STOPPED / THREAD_ATTACHED update named (the one that halted). */
  get stoppedThreadIndex(): number {
    return this.primaryThread;
  }
  private stackFrameIndex = 0;
  /**
   * Frames per thread from the last STACKTRACE, keyed by thread index. The protocol's `stack_frame_index`
   * counts from the OUTERMOST frame (0 = where the thread started) while STACKTRACE lists frames innermost
   * first — the order every caller (sidebar, MCP) uses. Verified on Roku OS 16 / protocol 3.5: with three
   * frames, index 0 returned the outermost frame's locals. `protocolFrameIndex` translates on the way in.
   */
  private frameCounts = new Map<number, number>();

  /** True while a thread is halted (stopped at entry / breakpoint / STOP / step / error).
   *  The device only reliably REGISTERS breakpoints added from a halted state, so the
   *  controller uses this to decide when a breakpoint add will actually take effect. */
  get halted(): boolean {
    return this.isStopped;
  }

  private requestIdSequence = 1;
  /** requestId -> the command we sent (so the reader picks the right parser). */
  private activeRequests = new Map<number, CommandCode>();
  /** requestId -> resolver for the awaiting caller. */
  private pending = new Map<number, (result: AnyResult) => void>();

  private handshakeResolve?: () => void;
  private handshakeReject?: (err: Error) => void;
  private ioPartialLine = '';

  constructor(options: DebugProtocolClientOptions) {
    super();
    this.wireEnabled = options.wireEnabled;
    this.host = options.host;
    this.controlPort = options.controlPort ?? DEBUG_CONTROL_PORT;
    this.connectSocket = options.connectSocket;
  }

  // --- Connection ------------------------------------------------------------

  async connect(sendHandshake = true): Promise<boolean> {
    await this.establishControlConnection();
    if (sendHandshake) {
      await this.sendHandshake();
    }
    return true;
  }

  private async establishControlConnection(): Promise<void> {
    const socket = await this.openSocket(this.controlPort);
    this.controlSocket = socket;

    socket.once('error', () => {
      this.teardownControlSocket();
      this.endSession('close');
    });
    socket.on('close', () => {
      this.teardownControlSocket();
      this.endSession('app-exit');
    });
    socket.on('data', (data: Buffer) => this.onData(data));
  }

  /** Opens a socket to `port` on this session's transport: the injected `connectSocket` factory
   *  (RCE) if one was given, otherwise a raw `net.Socket` against `host` (local/LAN-relay,
   *  unchanged behavior). Resolves only once actually connected; rejects on a refused/errored
   *  connect attempt so the caller's retry loop sees it immediately. */
  private openSocket(port: number): Promise<DebugSocketLike> {
    if (this.connectSocket) return this.connectSocket(port);
    return new Promise((resolve, reject) => {
      const socket = new net.Socket({ allowHalfOpen: false });
      let connected = false;
      socket.once('error', (err: Error) => {
        if (!connected) reject(err);
      });
      socket.connect({ port, host: this.host }, () => {
        connected = true;
        resolve(socket);
      });
    });
  }

  private sendHandshake(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.handshakeResolve = resolve;
      this.handshakeReject = reject;
      if (!this.controlSocket) {
        reject(new Error('Control socket was closed before the handshake.'));
        return;
      }
      const hs = encodeHandshake();
      this.emitWire('out', 'Handshake', 0, hs.length);
      this.controlSocket.write(hs);
    });
  }

  /** One control-port frame, either direction, for read-only observers (the Ports window's 8081
   *  tab). Names are the protocol's own command / update-type identifiers; `detail` is a compact,
   *  truncated JSON of the decoded payload — the debugger's real traffic, not a second connection. */
  private wireWanted(): boolean {
    return this.listenerCount('wire') > 0 && this.wireEnabled?.() !== false;
  }

  private emitWire(dir: 'in' | 'out', name: string, requestId: number, bytes: number, extra?: { errorCode?: number; detail?: string }): void {
    if (!this.wireWanted()) return;
    const frame: DebugWireFrame = { dir, name, requestId, bytes, at: Date.now(), ...extra };
    this.emit('wire', frame);
  }

  // --- Receive loop ----------------------------------------------------------

  private onData(data: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, data]);
    try {
      while (this.buffer.length > 0 && this.consumeOne()) {
        // consumeOne slices the buffer and dispatches one message per turn
      }
    } catch {
      // A malformed message shouldn't take the session down; wait for more bytes.
    }
  }

  private consumeOne(): boolean {
    if (!this.handshakeComplete) {
      return this.consumeHandshake();
    }

    const watch = this.watchPacketLength;
    const peek = parseGeneric(this.buffer, watch);
    if (!peek.success) return false;
    const packetLength = (peek.data.packetLength as number) ?? 0;
    if (watch && packetLength > this.buffer.length) return false; // wait for the rest

    const requestId = peek.data.requestId as number;
    const errorCode = peek.data.errorCode as number;

    let chosen: AnyResult;
    if (errorCode !== ErrorCode.OK) {
      // Error responses don't carry the command-specific payload — use the header.
      chosen = peek as AnyResult;
    } else if (requestId !== 0) {
      chosen = this.parseResponseFor(this.activeRequests.get(requestId), this.buffer, watch);
    } else {
      chosen = parseUpdate(this.buffer, watch);
    }

    if (!chosen.success) return false;
    if (watch && ((chosen.data.packetLength as number) ?? 0) > this.buffer.length) return false;

    const consume = chosen.readOffset || (watch ? packetLength : 0);
    if (consume <= 0) {
      // Can't determine framing — drop by the peeked packet length if we can, else wait.
      if (watch && packetLength > 0 && packetLength <= this.buffer.length) {
        this.buffer = this.buffer.subarray(packetLength);
        return true;
      }
      return false;
    }

    this.buffer = this.buffer.subarray(consume);
    this.dispatch(chosen, requestId);
    return true;
  }

  private consumeHandshake(): boolean {
    let hs = parseHandshakeV3(this.buffer);
    if (!hs.success) hs = parseHandshakeLegacy(this.buffer);
    if (!hs.success) return false; // wait for more bytes

    if (hs.data.magic !== DEBUGGER_MAGIC) {
      const err = new Error('Invalid debugger handshake magic from device.');
      this.handshakeReject?.(err);
      this.handshakeReject = undefined;
      this.handshakeResolve = undefined;
      this.endSession('close');
      return false;
    }

    this.buffer = this.buffer.subarray(hs.readOffset);
    this.handshakeComplete = true;
    this.protocolVersion = hs.data.protocolVersion;
    this.watchPacketLength = versionGte(this.protocolVersion, 3, 0, 0);

    const [major, minor, patch] = this.protocolVersion.split('.').map((n) => parseInt(n, 10) || 0);
    this.emitWire('in', 'Handshake', 0, hs.readOffset, { detail: `protocol ${this.protocolVersion}` });
    this.emit('protocol-version', { major, minor, patch, version: this.protocolVersion });

    this.handshakeResolve?.();
    this.handshakeResolve = undefined;
    this.handshakeReject = undefined;
    return true;
  }

  private parseResponseFor(command: CommandCode | undefined, buffer: Buffer, watch: boolean): AnyResult {
    switch (command) {
      case CommandCode.Threads:
        return parseThreads(buffer, watch) as AnyResult;
      case CommandCode.StackTrace:
        return parseStackTrace(buffer, watch) as AnyResult;
      case CommandCode.Variables:
        return parseVariables(buffer, watch) as AnyResult;
      case CommandCode.Execute:
        return parseExecute(buffer, watch) as AnyResult;
      case CommandCode.AddBreakpoints:
      case CommandCode.AddConditionalBreakpoints:
      case CommandCode.ListBreakpoints:
      case CommandCode.RemoveBreakpoints:
        return parseBreakpoints(buffer, watch) as AnyResult;
      case CommandCode.SetExceptionBreakpoints:
        return parseSetExceptionBreakpoints(buffer, watch) as AnyResult;
      default:
        // Stop / Continue / Step / ExitChannel / unknown: generic header only.
        return parseGeneric(buffer, watch) as AnyResult;
    }
  }

  private dispatch(result: AnyResult, requestId: number): void {
    if (this.wireWanted()) {
      const command = this.activeRequests.get(requestId);
      const name = requestId !== 0
        ? (command !== undefined ? CommandCode[command] : 'Response')
        : String(result.data.updateType ?? 'Update');
      this.emitWire('in', name, requestId, result.readOffset || 0, {
        errorCode: result.data.errorCode as number,
        detail: summarizeWireData(result.data)
      });
    }
    if (requestId !== 0) {
      const resolve = this.pending.get(requestId);
      if (resolve) {
        this.pending.delete(requestId);
        this.activeRequests.delete(requestId);
        resolve(result);
      }
      this.emit('response', result);
    } else {
      this.handleUpdate(result.data);
    }
  }

  private handleUpdate(data: Record<string, unknown>): void {
    const type = data.updateType as string;
    if (type === 'AllThreadsStopped' || type === 'ThreadAttached') {
      this.isStopped = true;
      const reason = data.stopReason as string;
      const isValidStop = ['RuntimeError', 'Break', 'StopStatement', 'CaughtRuntimeError'].includes(reason);
      if (!isValidStop) return;
      const eventName = reason === 'RuntimeError' || reason === 'CaughtRuntimeError' ? 'runtime-error' : 'suspend';
      this.primaryThread = (data.threadIndex as number) ?? this.primaryThread;
      this.frameCounts.clear(); // a new halt, new stacks
      if (type === 'AllThreadsStopped') this.stackFrameIndex = 0;
      this.emit(eventName, data);
    } else if (type === 'IOPortOpened') {
      this.connectToIoPort(data.port as number);
    } else if (type === 'CompileError') {
      if (data.errorMessage) this.emit('compile-error', data);
    } else if (type === 'BreakpointError') {
      this.emit('breakpoint-error', data);
    } else if (type === 'BreakpointVerified') {
      if (Array.isArray(data.breakpoints) && data.breakpoints.length > 0) {
        this.emit('breakpoints-verified', data);
      }
    } else if (type === 'ExceptionBreakpointError') {
      this.emit('exception-breakpoint-error', data);
    }
  }

  // --- Requests --------------------------------------------------------------

  private nextId(): number {
    return this.requestIdSequence++;
  }

  private send(command: CommandCode, requestId: number, buffer: Buffer): Promise<AnyResult> {
    return new Promise((resolve, reject) => {
      if (!this.controlSocket) {
        reject(new Error(`Control socket was closed — command ${CommandCode[command]}.`));
        return;
      }
      this.activeRequests.set(requestId, command);
      this.pending.set(requestId, resolve);
      this.emitWire('out', CommandCode[command], requestId, buffer.length);
      this.controlSocket.write(buffer);
    });
  }

  async continue(): Promise<AnyResult | undefined> {
    if (!this.isStopped) return undefined;
    this.isStopped = false;
    const id = this.nextId();
    return this.send(CommandCode.Continue, id, encodeContinue(id));
  }

  async pause(force = false): Promise<AnyResult | undefined> {
    if (this.isStopped && !force) return undefined;
    const id = this.nextId();
    return this.send(CommandCode.Stop, id, encodeStop(id));
  }

  private async step(stepType: StepTypeCode, threadIndex = this.primaryThread): Promise<AnyResult | undefined> {
    if (!this.isStopped) return undefined;
    this.isStopped = false;
    const id = this.nextId();
    const result = await this.send(CommandCode.Step, id, encodeStep(id, threadIndex, stepType));
    if (result && (result.data.errorCode as number) !== ErrorCode.OK) {
      this.emit('cannot-continue');
    }
    return result;
  }

  stepIn(threadIndex?: number): Promise<AnyResult | undefined> {
    return this.step(StepTypeCode.Line, threadIndex ?? this.primaryThread);
  }
  stepOver(threadIndex?: number): Promise<AnyResult | undefined> {
    return this.step(StepTypeCode.Over, threadIndex ?? this.primaryThread);
  }
  stepOut(threadIndex?: number): Promise<AnyResult | undefined> {
    return this.step(StepTypeCode.Out, threadIndex ?? this.primaryThread);
  }

  async threads(): Promise<AnyResult | undefined> {
    if (!this.isStopped) return undefined;
    const id = this.nextId();
    const result = await this.send(CommandCode.Threads, id, encodeThreads(id));
    // Protocol <3.1.0 has a bug where the device's `isPrimary` flag is unreliable — trust
    // the primaryThread already tracked from the AllThreadsStopped/ThreadAttached update
    // (handleUpdate) instead of clobbering it here (mirrors roku-debug's thread-hopping
    // workaround, `enableThreadHoppingWorkaround`).
    if (versionGte(this.protocolVersion, 3, 1, 0)) {
      const list = (result?.data.threads as Array<{ isPrimary?: boolean }>) ?? [];
      for (let i = 0; i < list.length; i++) {
        if (list[i].isPrimary) {
          this.primaryThread = i;
          break;
        }
      }
    }
    return result;
  }

  async getStackTrace(threadIndex = this.primaryThread): Promise<AnyResult | undefined> {
    if (!this.isStopped || !(threadIndex > -1)) return undefined;
    const id = this.nextId();
    const result = await this.send(CommandCode.StackTrace, id, encodeStackTrace(id, threadIndex));
    const data = (result?.data ?? {}) as { entries?: unknown; stackFrames?: unknown };
    const entries = Array.isArray(data.entries) ? data.entries : Array.isArray(data.stackFrames) ? data.stackFrames : null;
    if (entries) this.frameCounts.set(threadIndex, entries.length);
    return result;
  }

  /** True once a STACKTRACE for `threadIndex` (default: the halted thread) has been seen since the last halt —
   *  the controller fetches one first when this is false, so frame indices can be translated. */
  hasFrameCount(threadIndex?: number): boolean {
    return this.frameCounts.has(threadIndex ?? this.primaryThread);
  }

  /** Innermost-first frame index (what callers pass) → the protocol's outermost-first `stack_frame_index`.
   *  Without a known frame count the index passes through unchanged. A stale index (the stack shrank since the
   *  caller read it) throws rather than silently answering for frame 0. */
  private protocolFrameIndex(threadIndex: number, uiIndex: number): number {
    const count = this.frameCounts.get(threadIndex) ?? 0;
    if (count === 0) return uiIndex;
    if (uiIndex >= count) throw new Error(`Stack frame ${uiIndex} does not exist (the thread has ${count} frames) — refresh the call stack.`);
    return count - 1 - uiIndex;
  }

  private requestVariables(
    variablePathEntries: string[],
    stackFrameIndex: number,
    threadIndex: number
  ): Promise<AnyResult> {
    const id = this.nextId();
    return this.send(
      CommandCode.Variables,
      id,
      encodeVariables(id, {
        threadIndex,
        stackFrameIndex,
        variablePath: variablePathEntries,
        enableForceCaseInsensitivity: versionGte(this.protocolVersion, 3, 1, 0),
        getVirtualKeys: versionGte(this.protocolVersion, 3, 3, 0)
      })
    );
  }

  async getVariables(
    variablePathEntries: string[] = [],
    stackFrameIndex = this.stackFrameIndex,
    threadIndex = this.primaryThread
  ): Promise<AnyResult | undefined> {
    if (!this.isStopped || !(threadIndex > -1)) return undefined;
    const frameIndex = this.protocolFrameIndex(threadIndex, stackFrameIndex ?? 0);

    // Protocol <3.1.0 predates per-entry case-insensitivity and has known device-side
    // casing bugs — mirror roku-debug's workaround: lowercase the root path segment
    // before asking, then retry the WHOLE path lowercased if the device still errors.
    const legacyCasing = !versionGte(this.protocolVersion, 3, 1, 0);
    const firstPath =
      legacyCasing && variablePathEntries.length > 0
        ? [variablePathEntries[0].toLowerCase(), ...variablePathEntries.slice(1)]
        : variablePathEntries;

    let result = await this.requestVariables(firstPath, frameIndex, threadIndex);
    if (legacyCasing && (result?.data.errorCode as number) !== ErrorCode.OK) {
      result = await this.requestVariables(
        variablePathEntries.map((e) => e.toLowerCase()),
        frameIndex,
        threadIndex
      );
    }
    // If the path pointed at something missing/invalid, synthesize a friendly
    // placeholder variable rather than surfacing an empty/erroring response.
    const errorData = result?.data.errorData as { missingKeyIndex?: number; invalidPathIndex?: number } | undefined;
    if (result && errorData && (errorData.missingKeyIndex != null || errorData.invalidPathIndex != null)) {
      const isMissing = errorData.missingKeyIndex != null;
      const lastName = variablePathEntries[variablePathEntries.length - 1];
      result.data.variables = [
        {
          name: lastName,
          type: isMissing ? 'Uninitialized' : 'Invalid',
          value: isMissing ? null : 'Invalid (not defined)',
          isConst: false,
          isContainer: false,
          isVirtual: false,
          refCount: 0
        }
      ];
    }
    return result;
  }

  async executeCommand(
    sourceCode: string,
    stackFrameIndex = this.stackFrameIndex,
    threadIndex = this.primaryThread
  ): Promise<AnyResult | undefined> {
    if (!this.isStopped || !(threadIndex > -1)) return undefined;
    const frameIndex = this.protocolFrameIndex(threadIndex, stackFrameIndex ?? 0);
    const id = this.nextId();
    return this.send(CommandCode.Execute, id, encodeExecute(id, threadIndex, frameIndex, sourceCode));
  }

  async addBreakpoints(breakpoints: unknown): Promise<AnyResult> {
    const list: AddBreakpointInput[] = Array.isArray(breakpoints) ? (breakpoints as AddBreakpointInput[]) : [];
    if (list.length === 0) return { success: true, readOffset: 0, data: { breakpoints: [] } };

    const specs = list.map((b) => ({
      filePath: b.filePath,
      lineNumber: b.lineNumber,
      ignoreCount: b.hitCount ?? b.ignoreCount ?? 0,
      conditionalExpression: b.conditionalExpression
    }));
    const hasConditions = specs.some((b) => (b.conditionalExpression ?? '').trim().length > 0);
    const supportsConditional = versionGte(this.protocolVersion, 3, 1, 0);
    const useConditional = supportsConditional && hasConditions;
    if (hasConditions && !supportsConditional) {
      // The device's protocol predates conditional breakpoints (3.1.0 / Roku OS 11.5),
      // so encodeAddBreakpoints drops the condition and the breakpoint would halt on
      // EVERY hit. Register it anyway (so debugging still works) but tell the UI the
      // condition was dropped, instead of silently downgrading it with no feedback.
      this.emit('breakpoint-error', {
        reason: 'condition-unsupported',
        protocolVersion: this.protocolVersion,
        breakpoints: specs
          .filter((b) => (b.conditionalExpression ?? '').trim().length > 0)
          .map((b) => ({ filePath: b.filePath, lineNumber: b.lineNumber }))
      });
    }
    const id = this.nextId();
    const buffer = useConditional ? encodeAddConditionalBreakpoints(id, specs) : encodeAddBreakpoints(id, specs);
    const command = useConditional ? CommandCode.AddConditionalBreakpoints : CommandCode.AddBreakpoints;
    const result = await this.send(command, id, buffer);

    // Firmware without breakpoint verification (<3.2.0) never sends the verified
    // update — auto-mark them so the UI reflects reality.
    if (!versionGte(this.protocolVersion, 3, 2, 0)) {
      this.emit('breakpoints-verified', { breakpoints: (result?.data.breakpoints as unknown[]) ?? [] });
    }
    return result;
  }

  async removeBreakpoints(breakpointIds: number[]): Promise<AnyResult> {
    const ids = (breakpointIds ?? []).filter((x) => typeof x === 'number');
    if (ids.length === 0) return { success: true, readOffset: 0, data: { breakpoints: [] } };
    const id = this.nextId();
    return this.send(CommandCode.RemoveBreakpoints, id, encodeRemoveBreakpoints(id, ids));
  }

  /** Break on caught/uncaught BrightScript errors (device-wide filters, not tied to a
   *  file:line). No-ops on firmware that predates the command (<3.3.0 / Roku OS 14.1). */
  async setExceptionBreakpoints(filters: ExceptionBreakpointSpec[]): Promise<AnyResult | undefined> {
    if (!versionGte(this.protocolVersion, 3, 3, 0)) return undefined;
    const id = this.nextId();
    return this.send(CommandCode.SetExceptionBreakpoints, id, encodeSetExceptionBreakpoints(id, filters ?? []));
  }

  // --- IO port ---------------------------------------------------------------

  /** Connect to the device's read-only I/O port to stream the channel's print output. */
  private connectToIoPort(port: number): void {
    if (!port || port <= 0) return;
    this.openSocket(port)
      .then((io) => {
        this.ioSocket = io;
        io.on('data', (buf: Buffer) => {
          const text = this.ioPartialLine + buf.toString('utf8');
          const lastNl = text.lastIndexOf('\n');
          if (lastNl >= 0) {
            this.emit('io-output', text.slice(0, lastNl + 1));
            this.ioPartialLine = text.slice(lastNl + 1);
          } else {
            this.ioPartialLine = text;
          }
        });
        io.once('error', () => {
          try {
            io.destroy();
          } catch {
            /* best-effort */
          }
        });
        io.on('close', () => {
          // flush any trailing partial line
          if (this.ioPartialLine) {
            this.emit('io-output', this.ioPartialLine);
            this.ioPartialLine = '';
          }
        });
      })
      .catch(() => {
        // An IO-port connect failure only loses console-output streaming — the control session
        // (breakpoints/stepping) stays alive. Matches the old raw-`net.Socket` behavior, where a
        // connect error just destroyed this one socket via its 'error' event; don't emit
        // 'app-exit' here or a transient hiccup (or an RCE ports-bridge tunnel blip) tears down
        // the whole debug session over a lost print stream.
      });
  }

  // --- Teardown --------------------------------------------------------------

  private teardownControlSocket(): void {
    if (this.controlSocket) {
      try {
        this.controlSocket.removeAllListeners();
        this.controlSocket.destroy();
      } catch {
        /* best-effort */
      }
      this.controlSocket = undefined;
    }
  }

  private endSession(evt: 'close' | 'app-exit'): void {
    if (this.ended) return;
    this.ended = true;
    // Fail any in-flight requests so awaiting callers don't hang.
    for (const [, resolve] of this.pending) {
      resolve({ success: false, readOffset: 0, data: { errorCode: ErrorCode.OTHER_ERR } });
    }
    this.pending.clear();
    this.activeRequests.clear();
    this.emit(evt);
  }

  /**
   * Hard-close the control + IO sockets and fail any in-flight requests. Idempotent. Never
   * sends ExitChannel: that command exits the channel on the device, and every caller here is a
   * detach/teardown that must leave the app running (see DebugSessionController.detach).
   */
  async destroy(): Promise<void> {
    this.ended = true;
    this.teardownControlSocket();
    if (this.ioSocket) {
      try {
        this.ioSocket.removeAllListeners();
        this.ioSocket.destroy();
      } catch {
        /* best-effort */
      }
      this.ioSocket = undefined;
    }
    for (const [, resolve] of this.pending) {
      resolve({ success: false, readOffset: 0, data: { errorCode: ErrorCode.OTHER_ERR } });
    }
    this.pending.clear();
    this.activeRequests.clear();
    this.buffer = Buffer.alloc(0);
    this.removeAllListeners();
  }
}
