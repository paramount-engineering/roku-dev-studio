/**
 * Roku SDK tools, forwarded. With Settings → RSG 2.0 → "Let AI Agents Use rk MCP Tools" on, Roku Dev Studio runs
 * the selected device's linked project `rk mcp` and the bridge exposes its tools (`/rk/tools`, `/rk/call`;
 * main/rk-mcp-proxy.ts). This server lists them under the `rk_` prefix next to its own tools and forwards calls,
 * so the agent configures one MCP server and every action still runs through Roku Dev Studio.
 */
import { bridgeRequest } from './bridge-client.js';
import type { ToolResult } from './tools.js';

export const RK_PREFIX = 'rk_';
/** The first list spawns rk in the project and waits for its handshake. */
const LIST_TIMEOUT_MS = 45_000;
/** A build plus a deploy; the bridge's own ceiling is 180 s. */
const CALL_TIMEOUT_MS = 190_000;
const CACHE_MS = 10_000;

interface RkToolsBody {
  enabled?: boolean;
  project?: string | null;
  ip?: string | null;
  reason?: string;
  tools?: Array<{ name: string; title?: string; description?: string; inputSchema?: unknown; annotations?: unknown }>;
}

let cached: { at: number; tools: Record<string, unknown>[] } | null = null;

export function isRkTool(name: string): boolean {
  return name.startsWith(RK_PREFIX);
}

/** Wire-shaped entries for `tools/list` — empty when the bridge is down, the setting is off or no project is linked. */
export async function listRkToolsWire(): Promise<Record<string, unknown>[]> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.tools;
  const res = await bridgeRequest<RkToolsBody>({ method: 'GET', pathname: '/rk/tools', timeoutMs: LIST_TIMEOUT_MS });
  const body = res.ok && res.body && typeof res.body === 'object' ? res.body : null;
  const project = body?.project ?? null;
  const tools = (body?.tools ?? []).map((t) => ({
    name: `${RK_PREFIX}${t.name}`,
    title: `Roku SDK: ${t.title || t.name}`,
    description: `[Roku SDK \`rk\` tool run by Roku Dev Studio in the linked project${project ? ` ${project}` : ''}, targeting the device selected in Roku Dev Studio.] ${t.description ?? ''}`.trim(),
    inputSchema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object', properties: {} },
    ...(t.annotations ? { annotations: t.annotations } : {})
  }));
  cached = { at: Date.now(), tools };
  return tools;
}

/** Forward one call; the bridge's `result` is already an MCP tools/call result. */
export async function callRkTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const res = await bridgeRequest<{ result?: ToolResult }>({
    method: 'POST',
    pathname: '/rk/call',
    body: { name: name.slice(RK_PREFIX.length), arguments: args },
    timeoutMs: CALL_TIMEOUT_MS
  });
  if (!res.ok) {
    return { content: [{ type: 'text', text: `${name}: ${res.error}${res.status ? ` (HTTP ${res.status})` : ''}` }], isError: true };
  }
  const r = res.body?.result;
  if (r && typeof r === 'object' && Array.isArray((r as ToolResult).content)) return r as ToolResult;
  return { content: [{ type: 'text', text: JSON.stringify(r ?? res.body, null, 2) }] };
}
