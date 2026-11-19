/**
 * Roku SDK tools through Roku Dev Studio. Main spawns the linked project's own `rk mcp` (the SDK's MCP server:
 * newline-delimited JSON-RPC on stdio) as a child, keeps one session per project + device, and the bridge
 * forwards `tools/list` and `tools/call` to it (`/rk/tools`, `/rk/call` in mcp-bridge.ts). The agent only ever
 * talks to the `roku-dev-studio` server, which lists these under an `rk_` prefix
 * (packages/roku-dev-studio-mcp/src/rk-tools.ts), so every action still runs through Roku Dev Studio.
 *
 * Binding: the child runs with cwd = the project folder (rk reads roku-config.* and finds its own tooling there),
 * `ROKU_DEV_TARGET` = the device's IP and `ROKU_DEV_PASSWORD` = the password RDS remembers for it, so rk's "active
 * device" is the device selected in RDS without touching rk's own device store (rk falls back to these only while
 * it has no store of its own). A project-local rk runs under Electron's Node (`ELECTRON_RUN_AS_NODE=1`), the same
 * way Rebuild & Install runs `rk dev`. RDS never bundles the SDK: without a linked project there is no rk to run.
 *
 * Gate: Settings → RSG 2.0 → "Link Project Folders" + "Let AI Agents Use rk MCP Tools", checked by the bridge.
 */
import { spawn, type ChildProcess } from 'child_process';
import { mainLog, mainWarn } from './log.js';

export interface RkTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: unknown;
  annotations?: unknown;
}
/** An MCP `tools/call` result as the child returned it. */
export interface RkCallResult {
  content?: unknown[];
  isError?: boolean;
  structuredContent?: unknown;
}
export interface RkBinding {
  projectRoot: string;
  ip: string;
  password?: string;
}

/**
 * rk tools RDS does not forward: the agent already has them as RDS tools (devices, ECP, screenshots, both
 * debuggers, stack decode), or they take a single-client device port RDS owns (8085 console sessions behind
 * `logs`, the 9999 inspector behind every `cdp_*` tool). Widening the surface = removing an entry here.
 */
const HIDDEN_EXACT: ReadonlySet<string> = new Set([
  'list_devices', 'get_device_ip', 'get_device_dev_id', 'add_device', 'update_device', 'remove_device', 'activate_device',
  'clear_active_device', 'update_default_auth', 'device_reboot', 'device_check_update', 'ecp', 'capture_screen', 'logs',
  'decode_stack_trace', 'get_server_health', 'mcp'
]);
const HIDDEN_PREFIXES = ['cdp_', 'debug_', 'dap_'];
export function isHiddenRkTool(name: string): boolean {
  return HIDDEN_EXACT.has(name) || HIDDEN_PREFIXES.some((p) => name.startsWith(p));
}

const INIT_TIMEOUT_MS = 30_000;
/** A build plus a deploy. */
const CALL_TIMEOUT_MS = 180_000;
const PROTOCOL_VERSION = '2025-06-18';

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}
interface Session {
  key: string;
  binding: RkBinding;
  child: ChildProcess;
  pending: Map<number, Pending>;
  nextId: number;
  buf: string;
  ready: Promise<RkTool[]>;
  tools: RkTool[] | null;
  exited: boolean;
}
// ponytail: one child at a time (the selected device's project); a per-project pool if agents drive several devices at once.
let session: Session | null = null;

const keyOf = (b: RkBinding): string => `${b.projectRoot}\u0000${b.ip}`;

function send(s: Session, msg: object): void {
  s.child.stdin?.write(`${JSON.stringify(msg)}\n`);
}

function request(s: Session, method: string, params: object | undefined, timeoutMs: number): Promise<unknown> {
  if (s.exited) return Promise.reject(new Error('rk mcp is not running'));
  const id = s.nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      s.pending.delete(id);
      reject(new Error(`rk mcp: ${method} timed out after ${Math.round(timeoutMs / 1000)} s`));
    }, timeoutMs);
    s.pending.set(id, { resolve, reject, timer });
    send(s, { jsonrpc: '2.0', id, method, ...(params ? { params } : {}) });
  });
}

function onLine(s: Session, line: string): void {
  const t = line.trim();
  if (!t) return;
  let msg: { id?: unknown; result?: unknown; error?: { message?: string; code?: number } };
  try {
    msg = JSON.parse(t) as typeof msg;
  } catch {
    return; // not protocol traffic
  }
  if (typeof msg.id !== 'number') return; // the child's notifications
  const p = s.pending.get(msg.id);
  if (!p) return;
  s.pending.delete(msg.id);
  clearTimeout(p.timer);
  if (msg.error) p.reject(new Error(msg.error.message || `rk mcp error ${msg.error.code ?? ''}`.trim()));
  else p.resolve(msg.result);
}

function failAll(s: Session, why: string): void {
  for (const p of s.pending.values()) {
    clearTimeout(p.timer);
    p.reject(new Error(why));
  }
  s.pending.clear();
}

function stopSession(s: Session): void {
  if (session === s) session = null;
  failAll(s, 'rk mcp stopped');
  if (!s.exited) {
    try {
      s.child.kill();
    } catch {
      /* already gone */
    }
  }
}

function start(b: RkBinding): Session {
  // Lazy: rsg-rebuild-handlers pulls the sideload path in; this module is imported by the bridge at startup.
  const { resolveRkCommand } = require('./ipc/rsg-rebuild-handlers') as typeof import('./ipc/rsg-rebuild-handlers');
  const cmd = resolveRkCommand(b.projectRoot);
  const env: NodeJS.ProcessEnv = { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', ROKU_DEV_TARGET: b.ip };
  if (b.password) env.ROKU_DEV_PASSWORD = b.password;
  else delete env.ROKU_DEV_PASSWORD;
  if (cmd.via === 'project') env.ELECTRON_RUN_AS_NODE = '1';
  else delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(cmd.exec, [...cmd.args, 'mcp'], { cwd: b.projectRoot, env, stdio: ['pipe', 'pipe', 'pipe'] });
  const s: Session = { key: keyOf(b), binding: b, child, pending: new Map(), nextId: 1, buf: '', ready: Promise.resolve([]), tools: null, exited: false };
  child.stdout?.setEncoding('utf8');
  child.stdout?.on('data', (chunk: string) => {
    s.buf += chunk;
    let i: number;
    while ((i = s.buf.indexOf('\n')) >= 0) {
      onLine(s, s.buf.slice(0, i));
      s.buf = s.buf.slice(i + 1);
    }
  });
  child.stderr?.setEncoding('utf8');
  child.stderr?.on('data', (chunk: string) => {
    const t = chunk.trim();
    if (t) mainLog(`[rk-mcp] ${t.slice(0, 300)}`);
  });
  child.on('error', (e) => {
    s.exited = true;
    failAll(s, `rk could not start (${cmd.exec}): ${e.message}`);
    if (session === s) session = null;
  });
  child.on('close', (code) => {
    s.exited = true;
    failAll(s, `rk mcp exited with code ${code ?? '?'}`);
    if (session === s) session = null;
    mainLog(`[rk-mcp] exited code=${code ?? '?'} project=${b.projectRoot}`);
  });
  let version = '';
  try {
    version = (require('electron') as typeof import('electron')).app.getVersion();
  } catch {
    /* tests outside Electron */
  }
  s.ready = (async () => {
    await request(s, 'initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'roku-dev-studio', version } }, INIT_TIMEOUT_MS);
    send(s, { jsonrpc: '2.0', method: 'notifications/initialized' });
    const res = (await request(s, 'tools/list', {}, INIT_TIMEOUT_MS)) as { tools?: RkTool[] };
    const offered = res.tools ?? [];
    const tools = offered.filter((t) => t && typeof t.name === 'string' && !isHiddenRkTool(t.name));
    s.tools = tools;
    mainLog(`[rk-mcp] ready (${cmd.via === 'project' ? 'project rk' : cmd.exec}): ${tools.length} of ${offered.length} tools forwarded, project=${b.projectRoot} target=${b.ip}`);
    return tools;
  })();
  s.ready.catch((e) => {
    mainWarn('[rk-mcp] handshake failed:', e instanceof Error ? e.message : String(e));
    stopSession(s);
  });
  return s;
}

/** The session for this binding — restarted when the project or the device changed. */
function ensure(b: RkBinding): Session {
  if (session && session.key === keyOf(b) && !session.exited) return session;
  if (session) stopSession(session);
  session = start(b);
  return session;
}

/** The forwardable tool list (starts the child on first use). */
export function listRkTools(b: RkBinding): Promise<RkTool[]> {
  return ensure(b).ready;
}

/** `tools/call` on the child. `root` defaults to the linked project so the agent can leave it out. */
export async function callRkTool(b: RkBinding, name: string, args: Record<string, unknown>): Promise<RkCallResult> {
  const s = ensure(b);
  const tools = await s.ready;
  const tool = tools.find((t) => t.name === name);
  if (!tool) throw new Error(`Unknown Roku SDK tool: ${name}`);
  const props = (tool.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties ?? {};
  const merged: Record<string, unknown> = { ...args };
  if ('root' in props && merged.root === undefined) merged.root = b.projectRoot;
  const res = await request(s, 'tools/call', { name, arguments: merged }, CALL_TIMEOUT_MS);
  return res && typeof res === 'object' ? (res as RkCallResult) : { content: [{ type: 'text', text: String(res) }] };
}

export function rkProxyStatus(): { running: boolean; project?: string; ip?: string; tools?: number } {
  if (!session || session.exited) return { running: false };
  return { running: true, project: session.binding.projectRoot, ip: session.binding.ip, ...(session.tools ? { tools: session.tools.length } : {}) };
}

/** Quit (the bridge's `will-quit`) and the setting turning off. */
export function stopRkProxy(): void {
  if (session) stopSession(session);
}
