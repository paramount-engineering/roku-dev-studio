/**
 * One place that says what each MCP bridge route IS — audited or not, destructive or not, which rate bucket — so
 * the audit log (`seedAuditFromPath` in mcp-bridge.ts) and the rate limiter (`rateBudgetForRequest` in
 * mcp-rate-limit.ts) derive from the same table and can never disagree. Add a route here, not in both.
 *
 * `destructive` is the audit's axis (did the call change device / session state, or run code on the device);
 * `rateCap` is the limiter's (how fast an agent may loop on it). They differ on purpose for the debugger verbs:
 * `step` / `continue` change state but an agent legitimately issues dozens a minute, so they keep the read cap.
 */
export type McpRouteClass = {
  /** Audit `op` label: the op id, `tool` (refined to `tool:<name>` once the body is parsed), `debugger:<verb>`, … */
  op: string;
  destructive: boolean;
  /** Whether the audit log records the call. Read-state GETs served from memory are not recorded. */
  audited: boolean;
  /** Rate bucket key, or null for routes that are never rate-limited. */
  rateKey: string | null;
  rateCap: 'read' | 'destructive';
};

/** BrightScript debugger verbs that only observe the halted session. */
const BRS_READ_ONLY_VERBS: ReadonlySet<string> = new Set(['status', 'wait-for-stop', 'callstack', 'variables', 'list-breakpoints']);
/** TypeScript (Hermes CDP) debugger verbs that only observe. `evaluate` runs JavaScript in the app, so it is not here. */
const TS_READ_ONLY_VERBS: ReadonlySet<string> = new Set(['status', 'console', 'errors', 'wait-for-stop', 'callstack', 'variables', 'list-breakpoints']);

export function classifyMcpRoute(
  method: string,
  pathname: string,
  lookupOp: (id: string) => { destructive: boolean } | undefined
): McpRouteClass | null {
  if (method === 'GET') {
    if (pathname === '/app-connector/functions') {
      return { op: 'list_app_connector_functions', destructive: false, audited: true, rateKey: 'GET:/app-connector/functions', rateCap: 'read' };
    }
    // /health, /selected-device, /devices and the Network Inspector GETs: in-memory state, no audit, no limit.
    return null;
  }
  if (method !== 'POST') return null;

  if (pathname.startsWith('/op/')) {
    const opId = pathname.slice('/op/'.length);
    const op = lookupOp(opId);
    const destructive = op ? op.destructive : true;
    return { op: opId, destructive, audited: true, rateKey: `op:${opId}`, rateCap: destructive ? 'destructive' : 'read' };
  }
  if (pathname === '/tool') {
    // Renderer-routed tools are mostly state-changing (RALE writes, telnet connect, app connector control).
    return { op: 'tool', destructive: true, audited: true, rateKey: 'tool', rateCap: 'destructive' };
  }
  if (pathname === '/connect-device') {
    return { op: 'connect_device', destructive: false, audited: true, rateKey: 'tool:connect-device', rateCap: 'read' };
  }
  if (pathname === '/builder/drop-script') {
    return { op: 'send_script_to_builder', destructive: true, audited: true, rateKey: 'tool:builder/drop-script', rateCap: 'destructive' };
  }
  if (pathname.startsWith('/ts-debugger/')) {
    const verb = pathname.slice('/ts-debugger/'.length);
    return { op: `ts-debugger:${verb}`, destructive: !TS_READ_ONLY_VERBS.has(verb), audited: true, rateKey: `path:${pathname}`, rateCap: 'read' };
  }
  if (pathname.startsWith('/debugger/')) {
    const verb = pathname.slice('/debugger/'.length);
    return { op: `debugger:${verb}`, destructive: !BRS_READ_ONLY_VERBS.has(verb), audited: true, rateKey: `path:${pathname}`, rateCap: 'read' };
  }
  if (pathname === '/decode-stack-trace') {
    return { op: 'decode_stack_trace', destructive: false, audited: true, rateKey: `path:${pathname}`, rateCap: 'read' };
  }
  if (pathname === '/rk/call') {
    // A forwarded Roku SDK tool (build, deploy, package, …): runs the project's own tooling — audited under `rk:<tool>`.
    return { op: 'rk', destructive: true, audited: true, rateKey: 'rk-call', rateCap: 'destructive' };
  }
  // Network Inspector reads and Tool Requests: never touch a device, so no audit record; per-path read cap.
  return { op: pathname, destructive: false, audited: false, rateKey: `path:${pathname}`, rateCap: 'read' };
}
