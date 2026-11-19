/**
 * Settings → RSG 2.0 (TypeScript apps): the app-settings keys of that tab, shared by main (settings allowlists, the
 * MCP bridge's rk-tools gate), the Settings window and the renderer surfaces that read them.
 */

/** "Let AI Agents Use rk MCP Tools" — the MCP bridge forwards the linked project's `rk` tools while true. Default off. */
export const RSG_AGENT_RK_TOOLS_KEY = 'rsgAgentRkToolsEnabled';

/** "Show JavaScript Charts in Device Performance" (JS Heap / JS CPU / JS Allocations). Default on: absent reads as on. */
export const RSG_JS_CHARTS_KEY = 'rsgJsChartsEnabled';

/** The one reading of the JavaScript-charts value — main and the renderer both go through it. */
export function rsgJsChartsEnabledFrom(value: unknown): boolean {
  return value !== false;
}

/**
 * "Link Project Folders" — the master switch of a device's project link (the Dev App project line, the Console TS
 * pane's source-map row, Rebuild & Install, the `rk` tools). Off: installs record manifest facts only, the link
 * controls hide, auto-detect and the rk-tools gate read as off, and every stored link is forgotten
 * (main/rsg-project-detect.ts forgetRsgProjectLinks). Default on.
 */
export const RSG_PROJECT_LINKING_KEY = 'rsgProjectLinkingEnabled';
export function rsgProjectLinkingEnabledFrom(value: unknown): boolean {
  return value !== false;
}

/**
 * "Enable TypeScript Debugger" — the debugger consumer of a device's shared Hermes session (attach, auto-attach,
 * the inspect flag on installs and launches). Device Performance's JavaScript charts are the other consumer and
 * have their own switch; the session and its heap poll live while at least one consumer holds it. Default on.
 */
export const RSG_TS_DEBUGGER_KEY = 'rsgTsDebuggerEnabled';
export function rsgTsDebuggerEnabledFrom(value: unknown): boolean {
  return value !== false;
}

/** "Detect Project Folders automatically" — on install, find the SDK project the package was built in. Sits under "Link Project Folders". Default on. */
export const RSG_AUTO_DETECT_KEY = 'rsgAutoDetectProjectsEnabled';
export function rsgAutoDetectEnabledFrom(value: unknown): boolean {
  return value !== false;
}
