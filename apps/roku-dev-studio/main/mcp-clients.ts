/**
 * MCP client integration for Settings → Action Scripts → MCP Server.
 *
 * Detects whether each supported MCP client is installed and reads / writes
 * its per-app MCP configuration so the user can toggle the `roku-dev-studio`
 * MCP server entry on or off from one place.
 *
 * When enabled, writes a stdio server entry that runs the bundled
 * `roku-dev-studio-mcp` entry (`dist/index.cjs`) via this app's Electron binary
 * with `ELECTRON_RUN_AS_NODE=1` (no separate Node install). Toggling off
 * removes the entry. Other servers in the same config are left untouched.
 */

import { S } from '../shared/strings/index';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { mainWarn, mainError } = require('./log');
const jsonc = require('jsonc-parser');

export type McpClientId =
  | 'chatgpt'
  | 'codex'
  | 'claude'
  | 'claude-code'
  | 'cursor'
  | 'gemini-cli'
  | 'antigravity'
  | 'copilot-cli'
  | 'kiro'
  | 'vscode'
  | 'vscode-insiders'
  | 'vscodium'
  | 'windsurf'
  | 'zed';

/**
 * Settings sorts rows by their displayed title (and sub-rows by sub-label), so this order is
 * for readability only: hosts that share a heading ("OpenAI", "Claude", "Gemini", "VS Code")
 * sit together, everything else alphabetical.
 */
export const MCP_CLIENT_IDS: readonly McpClientId[] = [
  'chatgpt',
  'codex',
  'claude',
  'claude-code',
  'cursor',
  'gemini-cli',
  'antigravity',
  'copilot-cli',
  'kiro',
  'vscode',
  'vscode-insiders',
  'vscodium',
  'windsurf',
  'zed'
] as const;

export const MCP_CLIENT_LABELS: Record<McpClientId, string> = S.settings.mcpClientLabels;

/**
 * VS Code-family clients all share the same MCP schema (`servers` key, per-entry
 * `type: "stdio"`). Centralized so config-key + entry-shape stay aligned.
 */
const VSCODE_FAMILY: ReadonlySet<McpClientId> = new Set([
  'vscode',
  'vscode-insiders',
  'vscodium'
]);

type ServerKey = 'mcpServers' | 'servers' | 'context_servers';

/**
 * Server name written into each client's config. Stable so the same entry can
 * be detected, updated, or removed across runs.
 */
const MCP_SERVER_KEY = 'roku-dev-studio';

/**
 * Resolve the bundled MCP server JS at runtime. We point client configs at
 *
 *   command: <absolute path to Roku Dev Studio binary (Electron)>
 *   args:    [<absolute path to roku-dev-studio-mcp/dist/index.cjs>]
 *   env:     { ELECTRON_RUN_AS_NODE: "1" }
 *
 * so the user does not need their own Node installation. Electron in
 * node-mode behaves like Node for our stdio JSON-RPC server. The path is
 * resolved once at toggle time; if Roku Dev Studio is later reinstalled to a
 * different location, the user re-toggles.
 */
function resolveMcpServerScript(): string {
  // require.resolve walks workspace symlinks; use it to find the package's
  // entry, then point at the bundled CJS file next to it.
  try {
    const pkgPath = require.resolve('roku-dev-studio-mcp/package.json');
    const pkgDir = path.dirname(pkgPath);
    return path.join(pkgDir, 'dist', 'index.cjs');
  } catch (e) {
    mainWarn('[MCP] Could not resolve roku-dev-studio-mcp package:', e);
    return '';
  }
}

function resolveElectronExecPath(): string {
  // process.execPath = path to the Electron binary running this main process.
  // When clients spawn it with ELECTRON_RUN_AS_NODE=1, it acts as plain node.
  return process.execPath || '';
}

export type McpClientDetection = {
  id: McpClientId;
  label: string;
  installed: boolean;
  configPath: string;
  /** True if our entry is already present in the client config on disk. */
  enabledOnDisk: boolean;
};

type StdioServerEntry = {
  command: string;
  args: string[];
  type?: string;
  env?: Record<string, string>;
  /** Copilot CLI: tool allowlist, `['*']` = all. */
  tools?: string[];
};

function homedir(): string {
  return os.homedir();
}

function codexHome(): string {
  return process.env.CODEX_HOME || path.join(homedir(), '.codex');
}

function kiroHome(): string {
  return process.env.KIRO_HOME || path.join(homedir(), '.kiro');
}

function existsAny(paths: string[]): boolean {
  for (const p of paths) {
    try {
      if (p && fs.existsSync(p)) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}

/**
 * MSIX-packaged apps (e.g. Claude's own Windows installer) keep per-user data under
 * `%LOCALAPPDATA%\Packages\<name>_<publisherHash>`.
 * Matched by prefix so the publisher hash isn't hard-coded.
 */
function findMsixPackageDir(namePrefix: string): string {
  const packagesDir = path.join(process.env.LOCALAPPDATA || '', 'Packages');
  try {
    const match = fs.readdirSync(packagesDir).find((name: string) => name.startsWith(`${namePrefix}_`));
    return match ? path.join(packagesDir, match) : '';
  } catch {
    return '';
  }
}

/**
 * MSIX redirects the app's `%APPDATA%` writes into its package
 * Claude reads its config from there rather than the real `%APPDATA%\Claude`.
 */
function getClaudeMsixAppDataDir(): string {
  const pkg = findMsixPackageDir('Claude');
  return pkg ? path.join(pkg, 'LocalCache', 'Roaming', 'Claude') : '';
}

/**
 * Antigravity's standalone MCP file, newest location first: `config/` is what Google's docs
 * list today; `antigravity/` (IDE) and `antigravity-cli/` (CLI 1.0) are earlier builds.
 */
function ANTIGRAVITY_CONFIG_CANDIDATES(): string[] {
  const g = path.join(homedir(), '.gemini');
  return [
    path.join(g, 'config', 'mcp_config.json'),
    path.join(g, 'antigravity', 'mcp_config.json'),
    path.join(g, 'antigravity-cli', 'mcp_config.json')
  ];
}

/**
 * Per-OS install candidates. We accept any of these as "installed".
 * For Linux we also accept the per-user config directory existing, since
 * AppImage / Flatpak users may not have a stable executable path.
 */
function getInstallCandidates(id: McpClientId): string[] {
  const home = homedir();
  const localAppData = process.env.LOCALAPPDATA || '';
  const programFiles = process.env.PROGRAMFILES || '';
  const programFilesX86 = process.env['PROGRAMFILES(X86)'] || '';
  const appData = process.env.APPDATA || '';

  if (id === 'claude-code') {
    // Claude Code is a CLI with no app bundle; it creates both of these on first run, on every OS.
    return [path.join(home, '.claude.json'), path.join(home, '.claude')];
  }

  if (id === 'gemini-cli') {
    // Gemini CLI writes its settings file on first run; Gemini Code Assist (VS Code / JetBrains
    // agent mode) reads the same file. `~/.gemini` alone is not enough: Antigravity lives there too.
    return [
      path.join(home, '.gemini', 'settings.json'),
      '/opt/homebrew/bin/gemini',
      '/usr/local/bin/gemini',
      path.join(process.env.APPDATA || '', 'npm', 'gemini.cmd')
    ];
  }

  if (id === 'antigravity') {
    // IDE bundle on macOS / Windows, plus the per-user dirs the IDE and the `agy` CLI create.
    return [
      '/Applications/Antigravity.app',
      path.join(home, 'Applications', 'Antigravity.app'),
      path.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
      '/usr/bin/antigravity',
      ...ANTIGRAVITY_CONFIG_CANDIDATES().map((f) => path.dirname(f))
    ];
  }

  if (id === 'codex') {
    // The Codex CLI, desktop app and IDE extension all share `~/.codex` (auth + config.toml),
    // created on first run; the binary / bundle paths catch an install that hasn't run yet.
    return [
      codexHome(),
      '/opt/homebrew/bin/codex',
      '/usr/local/bin/codex',
      path.join(appData, 'npm', 'codex.cmd'),
      '/Applications/Codex.app',
      path.join(home, 'Applications', 'Codex.app')
    ];
  }

  if (id === 'copilot-cli') {
    // `~/.copilot` alone is not enough: the VS Code Copilot extension creates it too. Accept the
    // CLI's own MCP file, or the `copilot` binary where brew / npm / the install script put it.
    return [
      path.join(home, '.copilot', 'mcp-config.json'),
      '/opt/homebrew/bin/copilot',
      '/usr/local/bin/copilot',
      path.join(home, '.local', 'bin', 'copilot'),
      path.join(appData, 'npm', 'copilot.cmd')
    ];
  }

  if (id === 'kiro') {
    // IDE bundle, the `kiro-cli` binary, or the per-user dir both create (they share one MCP file).
    return [
      '/Applications/Kiro.app',
      path.join(home, 'Applications', 'Kiro.app'),
      path.join(localAppData, 'Programs', 'Kiro', 'Kiro.exe'),
      '/usr/bin/kiro',
      '/usr/share/kiro/kiro',
      path.join(home, '.local', 'bin', 'kiro-cli'),
      '/opt/homebrew/bin/kiro-cli',
      kiroHome()
    ];
  }

  if (id === 'zed') {
    // Every Zed channel (stable / preview / nightly) reads the same settings file, so its
    // directory is the one install signal that works for all of them.
    return [
      '/Applications/Zed.app',
      path.join(home, 'Applications', 'Zed.app'),
      '/Applications/Zed Preview.app',
      path.join(home, 'Applications', 'Zed Preview.app'),
      path.join(localAppData, 'Programs', 'Zed', 'Zed.exe'),
      '/usr/bin/zed',
      '/usr/local/bin/zed',
      path.join(home, '.local', 'bin', 'zed'),
      path.dirname(getConfigPath('zed'))
    ];
  }

  if (process.platform === 'darwin') {
    if (id === 'chatgpt') {
      return [
        '/Applications/ChatGPT.app',
        path.join(home, 'Applications/ChatGPT.app')
      ];
    }
    if (id === 'claude') {
      return [
        '/Applications/Claude.app',
        path.join(home, 'Applications/Claude.app')
      ];
    }
    if (id === 'cursor') {
      return [
        '/Applications/Cursor.app',
        path.join(home, 'Applications/Cursor.app')
      ];
    }
    if (id === 'vscode') {
      return [
        '/Applications/Visual Studio Code.app',
        path.join(home, 'Applications/Visual Studio Code.app')
      ];
    }
    if (id === 'vscode-insiders') {
      return [
        '/Applications/Visual Studio Code - Insiders.app',
        path.join(home, 'Applications/Visual Studio Code - Insiders.app')
      ];
    }
    if (id === 'vscodium') {
      return [
        '/Applications/VSCodium.app',
        path.join(home, 'Applications/VSCodium.app')
      ];
    }
    if (id === 'windsurf') {
      return [
        '/Applications/Windsurf.app',
        path.join(home, 'Applications/Windsurf.app')
      ];
    }
  }

  if (process.platform === 'win32') {
    if (id === 'chatgpt') {
      return [
        path.join(localAppData, 'Programs', 'ChatGPT', 'ChatGPT.exe'),
        path.join(programFiles, 'OpenAI', 'ChatGPT', 'ChatGPT.exe'),
        path.join(programFilesX86, 'OpenAI', 'ChatGPT', 'ChatGPT.exe'),
        path.join(appData, 'OpenAI', 'ChatGPT')
      ];
    }
    if (id === 'claude') {
      return [
        path.join(localAppData, 'AnthropicClaude', 'Claude.exe'),
        path.join(localAppData, 'Programs', 'Claude', 'Claude.exe'),
        path.join(appData, 'Claude'),
        getClaudeMsixAppDataDir()
      ];
    }
    if (id === 'cursor') {
      return [
        path.join(localAppData, 'Programs', 'cursor', 'Cursor.exe'),
        path.join(localAppData, 'cursor', 'Cursor.exe'),
        path.join(programFiles, 'Cursor', 'Cursor.exe'),
        path.join(programFilesX86, 'Cursor', 'Cursor.exe')
      ];
    }
    if (id === 'vscode') {
      return [
        path.join(localAppData, 'Programs', 'Microsoft VS Code', 'Code.exe'),
        path.join(programFiles, 'Microsoft VS Code', 'Code.exe'),
        path.join(programFilesX86, 'Microsoft VS Code', 'Code.exe')
      ];
    }
    if (id === 'vscode-insiders') {
      return [
        path.join(localAppData, 'Programs', 'Microsoft VS Code Insiders', 'Code - Insiders.exe'),
        path.join(programFiles, 'Microsoft VS Code Insiders', 'Code - Insiders.exe'),
        path.join(programFilesX86, 'Microsoft VS Code Insiders', 'Code - Insiders.exe')
      ];
    }
    if (id === 'vscodium') {
      return [
        path.join(localAppData, 'Programs', 'VSCodium', 'VSCodium.exe'),
        path.join(programFiles, 'VSCodium', 'VSCodium.exe'),
        path.join(programFilesX86, 'VSCodium', 'VSCodium.exe')
      ];
    }
    if (id === 'windsurf') {
      return [
        path.join(localAppData, 'Programs', 'Windsurf', 'Windsurf.exe'),
        path.join(programFiles, 'Windsurf', 'Windsurf.exe'),
        path.join(programFilesX86, 'Windsurf', 'Windsurf.exe')
      ];
    }
  }

  if (process.platform === 'linux') {
    if (id === 'chatgpt') {
      // ChatGPT Desktop has no official Linux release; row will report
      // "Not detected" unless one of these speculative paths exists.
      return [
        '/usr/bin/chatgpt',
        '/opt/chatgpt/chatgpt',
        '/snap/bin/chatgpt',
        path.join(home, '.config', 'ChatGPT')
      ];
    }
    if (id === 'claude') {
      return [
        '/usr/bin/claude-desktop',
        '/opt/claude/claude',
        path.join(home, '.config', 'Claude')
      ];
    }
    if (id === 'cursor') {
      return [
        '/usr/bin/cursor',
        '/opt/cursor/cursor',
        '/snap/bin/cursor',
        path.join(home, '.local', 'share', 'cursor', 'cursor'),
        path.join(home, '.var', 'app', 'com.cursor.Cursor'),
        path.join(home, '.config', 'Cursor')
      ];
    }
    if (id === 'vscode') {
      return [
        '/usr/bin/code',
        '/usr/share/code/code',
        '/snap/bin/code',
        path.join(home, '.var', 'app', 'com.visualstudio.code'),
        path.join(home, '.config', 'Code')
      ];
    }
    if (id === 'vscode-insiders') {
      return [
        '/usr/bin/code-insiders',
        '/usr/share/code-insiders/code-insiders',
        '/snap/bin/code-insiders',
        path.join(home, '.config', 'Code - Insiders')
      ];
    }
    if (id === 'vscodium') {
      return [
        '/usr/bin/codium',
        '/usr/share/codium/codium',
        '/snap/bin/codium',
        path.join(home, '.config', 'VSCodium')
      ];
    }
    if (id === 'windsurf') {
      return [
        '/usr/bin/windsurf',
        '/opt/windsurf/windsurf',
        '/snap/bin/windsurf',
        path.join(home, '.config', 'Windsurf')
      ];
    }
  }

  return [];
}

/**
 * Per-OS MCP config path. We always return a path even if the file does not
 * yet exist — we may need to create it when the user enables the toggle.
 */
function getConfigPath(id: McpClientId): string {
  const home = homedir();
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');

  if (id === 'chatgpt') {
    if (process.platform === 'darwin') {
      return path.join(home, 'Library', 'Application Support', 'ChatGPT', 'chatgpt_mcp_config.json');
    }
    if (process.platform === 'win32') {
      return path.join(appData, 'OpenAI', 'ChatGPT', 'chatgpt_mcp_config.json');
    }
    return path.join(home, '.config', 'ChatGPT', 'chatgpt_mcp_config.json');
  }

  if (id === 'codex') {
    // TOML, shared by the Codex CLI, desktop app and IDE extension. See `applyCodexClient`.
    return path.join(codexHome(), 'config.toml');
  }

  if (id === 'copilot-cli') {
    return path.join(home, '.copilot', 'mcp-config.json');
  }

  if (id === 'kiro') {
    // User-level file, read by both the Kiro IDE and `kiro-cli`.
    return path.join(kiroHome(), 'settings', 'mcp.json');
  }

  if (id === 'zed') {
    // Zed's whole settings file (JSONC); our entry goes under its `context_servers` key.
    if (process.platform === 'win32') return path.join(appData, 'Zed', 'settings.json');
    const xdg = process.platform === 'linux' ? process.env.XDG_CONFIG_HOME : '';
    return path.join(xdg || path.join(home, '.config'), 'zed', 'settings.json');
  }

  if (id === 'claude') {
    if (process.platform === 'darwin') {
      return path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
    }
    if (process.platform === 'win32') {
      const claudeAppData = getClaudeMsixAppDataDir() || path.join(appData, 'Claude');
      return path.join(claudeAppData, 'claude_desktop_config.json');
    }
    return path.join(home, '.config', 'Claude', 'claude_desktop_config.json');
  }

  if (id === 'claude-code') {
    // User-scope MCP servers live under top-level `mcpServers` in Claude Code's state file
    // (what `claude mcp add --scope user` writes). Same file on every OS.
    return path.join(home, '.claude.json');
  }

  if (id === 'cursor') {
    return path.join(home, '.cursor', 'mcp.json');
  }

  if (id === 'gemini-cli') {
    // Top-level `mcpServers` in Gemini CLI's settings file (what `gemini mcp add -s user` writes).
    return path.join(home, '.gemini', 'settings.json');
  }

  if (id === 'antigravity') {
    // The documented path moved twice; write wherever the installed build already has a file,
    // else the current documented location (first candidate).
    const candidates = ANTIGRAVITY_CONFIG_CANDIDATES();
    return candidates.find((f) => existsAny([f])) || candidates[0];
  }

  if (id === 'vscode') {
    if (process.platform === 'darwin') {
      return path.join(home, 'Library', 'Application Support', 'Code', 'User', 'mcp.json');
    }
    if (process.platform === 'win32') {
      return path.join(appData, 'Code', 'User', 'mcp.json');
    }
    return path.join(home, '.config', 'Code', 'User', 'mcp.json');
  }

  if (id === 'vscode-insiders') {
    if (process.platform === 'darwin') {
      return path.join(home, 'Library', 'Application Support', 'Code - Insiders', 'User', 'mcp.json');
    }
    if (process.platform === 'win32') {
      return path.join(appData, 'Code - Insiders', 'User', 'mcp.json');
    }
    return path.join(home, '.config', 'Code - Insiders', 'User', 'mcp.json');
  }

  if (id === 'vscodium') {
    if (process.platform === 'darwin') {
      return path.join(home, 'Library', 'Application Support', 'VSCodium', 'User', 'mcp.json');
    }
    if (process.platform === 'win32') {
      return path.join(appData, 'VSCodium', 'User', 'mcp.json');
    }
    return path.join(home, '.config', 'VSCodium', 'User', 'mcp.json');
  }

  if (id === 'windsurf') {
    /**
     * Windsurf stores its MCP config under the user home `.codeium/windsurf/`
     * directory across all platforms (Codeium-style layout).
     */
    return path.join(home, '.codeium', 'windsurf', 'mcp_config.json');
  }

  return '';
}

/**
 * VS Code-family clients use `servers`, Zed uses `context_servers`; everyone else `mcpServers`.
 */
function getServerKeyName(id: McpClientId): ServerKey {
  if (id === 'zed') return 'context_servers';
  return VSCODE_FAMILY.has(id) ? 'servers' : 'mcpServers';
}

/** File text; `''` when the file does not exist yet, `null` when it exists but cannot be read. */
function readTextFile(filePath: string): string | null {
  try {
    return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : '';
  } catch (e) {
    mainWarn('[MCP] Failed to read config:', filePath, e);
    return null;
  }
}

type JsonConfigFile = { text: string; cfg: Record<string, unknown> };

/**
 * `null` means the file exists but is not a JSON object (corrupt, mid-write, or a
 * shape we don't know). Callers must never write over it in that state: for
 * Claude Code the file is the CLI's whole state, not a dedicated MCP config.
 * Comments and trailing commas are accepted — VS Code, Cursor and Zed all treat
 * these files as JSONC (Zed's default settings.json starts with a comment header) —
 * and `writeJsonEntry` preserves them.
 */
function readJsonConfig(filePath: string): JsonConfigFile | null {
  const text = readTextFile(filePath);
  if (text === null) return null;
  if (!text.trim()) return { text: '', cfg: {} };
  const errors: unknown[] = [];
  const parsed = jsonc.parse(text, errors, { allowTrailingComma: true });
  if (!errors.length && parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    return { text, cfg: parsed as Record<string, unknown> };
  }
  return null;
}

/**
 * Set one JSON path (`undefined` deletes it) and write the file back. Only that path's
 * text changes; the rest of the file — other servers, comments, key order, indentation —
 * stays byte-identical. New text follows the file's own indentation (2 spaces when empty).
 */
function writeJsonEntry(filePath: string, text: string, jsonPath: string[], value: unknown): boolean {
  try {
    const spaces = /\n( +)\S/.exec(text);
    const formattingOptions = /\n\t+\S/.test(text)
      ? { insertSpaces: false, tabSize: 1 }
      : { insertSpaces: true, tabSize: spaces ? spaces[1].length : 2 };
    const next = jsonc.applyEdits(text, jsonc.modify(text, jsonPath, value, { formattingOptions }));
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, next, 'utf-8');
    return true;
  } catch (e) {
    mainError('[MCP] Failed to write config:', filePath, e);
    return false;
  }
}

function getServersFromConfig(
  cfg: Record<string, unknown>,
  serverKey: ServerKey
): Record<string, StdioServerEntry> {
  const v = cfg[serverKey];
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    return v as Record<string, StdioServerEntry>;
  }
  return {};
}

/** The plain entry every client gets before any client-specific fields. */
function baseServerEntry(): StdioServerEntry | null {
  const electronBin = resolveElectronExecPath();
  const serverScript = resolveMcpServerScript();
  if (!electronBin || !serverScript) return null;
  return {
    command: electronBin,
    args: [serverScript],
    env: { ELECTRON_RUN_AS_NODE: '1' }
  };
}

function buildServerEntry(id: McpClientId): StdioServerEntry | null {
  const entry = baseServerEntry();
  if (!entry) return null;
  if (VSCODE_FAMILY.has(id)) {
    // VS Code-family schemas accept an explicit `type: "stdio"` discriminator.
    entry.type = 'stdio';
  }
  if (id === 'copilot-cli') {
    // Copilot CLI entries carry their transport and an explicit tool allowlist (`*` = all).
    entry.type = 'local';
    entry.tools = ['*'];
  }
  return entry;
}

/* ---- Codex: TOML, edited as text ---------------------------------------------------------- */

/**
 * Codex keeps MCP servers as `[mcp_servers.<name>]` tables in `config.toml`. No TOML library
 * here: we drop every line that belongs to our table (header, body, sub-tables, and the
 * inline-table form under a bare `[mcp_servers]`), then append a fresh table at the end.
 * Everything else in the file stays byte-identical.
 */
const CODEX_OUR_TABLE_RE = new RegExp(`^\\s*\\[\\s*mcp_servers\\s*\\.\\s*"?${MCP_SERVER_KEY}"?\\s*[.\\]]`);
const CODEX_SERVERS_TABLE_RE = /^\s*\[\s*mcp_servers\s*\]/;
const CODEX_OUR_INLINE_RE = new RegExp(`^\\s*"?${MCP_SERVER_KEY}"?\\s*=`);

function codexWithoutOurTable(text: string): string {
  const kept: string[] = [];
  let inOurs = false;
  let inServers = false;
  for (const line of text.split('\n')) {
    if (/^\s*\[/.test(line)) {
      inOurs = CODEX_OUR_TABLE_RE.test(line);
      inServers = CODEX_SERVERS_TABLE_RE.test(line);
      if (inOurs) continue;
    } else if (inOurs || (inServers && CODEX_OUR_INLINE_RE.test(line))) {
      continue;
    }
    kept.push(line);
  }
  return kept.join('\n');
}

function codexTable(entry: StdioServerEntry): string {
  // JSON string escapes (\\, \", \uXXXX, …) are a subset of TOML basic-string escapes.
  const q = (s: string): string => JSON.stringify(s);
  const env = Object.entries(entry.env || {})
    .map(([k, v]) => `${k} = ${q(v)}`)
    .join(', ');
  return `[mcp_servers.${MCP_SERVER_KEY}]\ncommand = ${q(entry.command)}\nargs = [${entry.args.map(q).join(', ')}]\nenv = { ${env} }\n`;
}

/**
 * Values for the Settings "Manual Setup" modal: the same entry the toggles write, plus paste-ready
 * JSON (`mcpServers` form) and TOML (Codex form). `null` when the bundled server can't be resolved.
 */
export function getMcpManualSetupInfo(): {
  name: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  json: string;
  toml: string;
} | null {
  const entry = baseServerEntry();
  if (!entry) return null;
  return {
    name: MCP_SERVER_KEY,
    command: entry.command,
    args: entry.args,
    env: entry.env || {},
    json: JSON.stringify({ mcpServers: { [MCP_SERVER_KEY]: entry } }, null, 2),
    toml: codexTable(entry)
  };
}

/** Whether our entry is present in the client's config as it is on disk. */
function configHasOurServer(id: McpClientId, configPath: string): boolean {
  if (id === 'codex') {
    const text = readTextFile(configPath);
    return text !== null && codexWithoutOurTable(text) !== text;
  }
  const file = readJsonConfig(configPath);
  return (
    !!file && Object.prototype.hasOwnProperty.call(getServersFromConfig(file.cfg, getServerKeyName(id)), MCP_SERVER_KEY)
  );
}

/**
 * Detect every supported client. Always returns one record per id so the UI
 * can render a stable list (uninstalled clients show as disabled rows).
 */
export function detectMcpClients(): McpClientDetection[] {
  return MCP_CLIENT_IDS.map((id) => {
    const installed = existsAny(getInstallCandidates(id));
    const configPath = getConfigPath(id);
    return {
      id,
      label: MCP_CLIENT_LABELS[id],
      installed,
      configPath,
      enabledOnDisk: installed && configHasOurServer(id, configPath)
    };
  });
}


export type ApplyResult = {
  id: McpClientId;
  /** Whether the on-disk config now contains our server entry. */
  enabled: boolean;
  /** True if the file changed in this call. */
  changed: boolean;
  configPath: string;
  error?: string;
};


/**
 * Add or remove the `roku-dev-studio` server entry in one client's config.
 * Other entries in the same config are preserved.
 */
function applyMcpClient(id: McpClientId, enable: boolean): ApplyResult {
  const configPath = getConfigPath(id);
  const out: ApplyResult = { id, enabled: enable, changed: false, configPath };
  if (!configPath) {
    out.error = `Unsupported client: ${id}`;
    out.enabled = false;
    return out;
  }
  try {
    if (id === 'codex') return applyCodexClient(enable, out);
    const file = readJsonConfig(configPath);
    if (!file) {
      out.error = S.settings.mcpConfigUnreadable(configPath);
      out.enabled = false;
      return out;
    }
    const serverKey = getServerKeyName(id);
    const servers = getServersFromConfig(file.cfg, serverKey);
    const had = Object.prototype.hasOwnProperty.call(servers, MCP_SERVER_KEY);
    let next: StdioServerEntry | undefined;

    if (enable) {
      const built = buildServerEntry(id);
      if (!built) {
        out.error = S.settings.mcpServerUnresolved;
        out.enabled = had;
        return out;
      }
      const prev = had ? servers[MCP_SERVER_KEY] : undefined;
      const same =
        !!prev &&
        (Object.keys(built) as (keyof StdioServerEntry)[]).every(
          (k) => JSON.stringify(prev[k]) === JSON.stringify(built[k])
        );
      if (same) {
        out.enabled = true;
        return out;
      }
      next = built;
    } else if (!had) {
      out.enabled = false;
      return out;
    }

    if (!writeJsonEntry(configPath, file.text, [serverKey, MCP_SERVER_KEY], next)) {
      out.error = S.settings.mcpConfigWriteFailed(configPath);
      out.enabled = had;
      return out;
    }
    out.changed = true;
    return out;
  } catch (e) {
    out.error = e instanceof Error ? e.message : String(e);
    out.enabled = false;
    return out;
  }
}

/** Codex's `config.toml`: strip our table, append a fresh one when enabling. */
function applyCodexClient(enable: boolean, out: ApplyResult): ApplyResult {
  const text = readTextFile(out.configPath);
  if (text === null) {
    out.error = S.settings.mcpConfigUnreadable(out.configPath);
    out.enabled = false;
    return out;
  }
  const stripped = codexWithoutOurTable(text);
  const had = stripped !== text;
  let next = stripped;
  if (enable) {
    const entry = buildServerEntry('codex');
    if (!entry) {
      out.error = S.settings.mcpServerUnresolved;
      out.enabled = had;
      return out;
    }
    next = (stripped.trim() ? stripped.trimEnd() + '\n\n' : '') + codexTable(entry);
  }
  if (next === text) return out;
  try {
    fs.mkdirSync(path.dirname(out.configPath), { recursive: true });
    fs.writeFileSync(out.configPath, next, 'utf-8');
  } catch (e) {
    mainError('[MCP] Failed to write config:', out.configPath, e);
    out.error = S.settings.mcpConfigWriteFailed(out.configPath);
    out.enabled = had;
    return out;
  }
  out.changed = true;
  return out;
}

/**
 * Apply enabled-state to all known clients. Caller passes a partial map; only
 * keys present are touched. Returns one ApplyResult per id that was touched.
 */
export function applyMcpClients(state: Partial<Record<McpClientId, boolean>>): ApplyResult[] {
  const results: ApplyResult[] = [];
  for (const id of MCP_CLIENT_IDS) {
    if (!Object.prototype.hasOwnProperty.call(state, id)) continue;
    const enable = !!state[id];
    results.push(applyMcpClient(id, enable));
  }
  return results;
}

/**
 * Sanitize the renderer-supplied toggle map: drop unknown keys, coerce values
 * to booleans. Used by the Settings save handler.
 */
/**
 * Each client's effective enabled state: for an installed host, whether our entry is in its config on
 * disk; otherwise the stored map (`mcpEnabledClients`) as a fallback. One rule for the Settings window
 * and for the agent gates in main — a "Let AI Agents …" toggle keeps its saved value while no client is
 * enabled, but nothing runs until one is.
 */
export function mcpClientsEnabledState(
  settings: Record<string, unknown>,
  detections: McpClientDetection[] = detectMcpClients()
): Record<McpClientId, boolean> {
  const raw = settings['mcpEnabledClients'];
  const stored = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out = {} as Record<McpClientId, boolean>;
  for (const det of detections) out[det.id] = det.installed ? det.enabledOnDisk : stored[det.id] === true;
  return out;
}

export function anyMcpClientEnabled(settings: Record<string, unknown>): boolean {
  return Object.values(mcpClientsEnabledState(settings)).some(Boolean);
}

export function sanitizeMcpClientsPayload(raw: unknown): Partial<Record<McpClientId, boolean>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const out: Partial<Record<McpClientId, boolean>> = {};
  for (const id of MCP_CLIENT_IDS) {
    if (id in o) out[id] = !!o[id];
  }
  return out;
}
