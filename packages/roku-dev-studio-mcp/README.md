# roku-dev-studio-mcp

Model Context Protocol (MCP) server that lets AI agents (Cursor, Claude Desktop, VS Code, …) drive a Roku from inside their chat. Ships bundled with the Roku Dev Studio Electron app. Users do not install it directly — they enable it from **Settings → MCP Server** in Dev Studio, which writes the launch config (`command`, `args`, `env`) into the supported client app(s).

> Part of [Roku Dev Studio](https://paramount-engineering.github.io/roku-dev-studio/) — see the [main repo](https://github.com/paramount-engineering/roku-dev-studio) for the desktop app and the rest of the monorepo. Also listed on [Glama](https://glama.ai/mcp/servers/paramount-engineering/roku-dev-studio) and [MCP Market](https://mcpmarket.com/server/roku-dev-studio).

![Settings → MCP Server panel](../../docs/images/SETTINGS_MCP_SERVER.png)

Each row is one supported host (ChatGPT Desktop, Codex, Claude Desktop, Claude Code, Cursor, Gemini CLI, Antigravity, GitHub Copilot CLI, Kiro, VS Code, VS Code Insiders, VSCodium, Windsurf, Zed; hosts that share a vendor sit under one heading: OpenAI, Claude, Gemini, VS Code; the list is alphabetical). The Gemini CLI row also serves Gemini Code Assist agent mode, which reads the same `~/.gemini/settings.json`. Toggling a row writes / removes only the `roku-dev-studio` entry in that client's MCP config — other entries in the same file are left untouched. **Open Config File** opens the rendered JSON for inspection. Hosts that aren't installed are disabled with an inline hint. **Manual Setup** shows the same command, arguments and a paste-ready JSON / TOML entry for any tool that isn't listed, and a failed toggle offers it from its error toast.

## What an agent actually gets

The server exposes **two surfaces** so the agent can pick the right tool for the job, not be forced to wrap everything in a script:

1. **Direct device ops** — one-shot tools that do exactly one thing and return immediately:
   `keypress`, `launch_app`, `input_text`, `deep_link`, `ecp_query`, `ecp_post`, `rale_command`, `app_function`, `screenshot`, `sideload`, `delete_sideload`, `create_package`, `test_connection`, `scan_devices`, `get_app_icon`, `app_connector_connect`, `app_connector_disconnect`, `telnet_connect`, `get_telnet_log`, `telnet_disconnect`, `console_monitor_findings`, `device_performance_metrics`, plus bespoke helpers (`connect_device`, `rale_get_node_by_id`, `query_app_ui`, `wait_for_app_ui`).
2. **Action Scripts** — `validate_script` + `send_script_to_builder`. The script lands in the Action Scripts Builder for the human to review and run; nothing executes automatically. Only when the user turns on Settings → Action Scripts → "Let AI Agents Run Action Scripts" do `run_action_script` + `get_action_script_run` let an agent run a validated script in the Executor and read back its results.

The picker rule (lives in the server's `instructions`, in the `roku-dev-studio://quick-start.md` resource, and in the `roku-action-script-quickstart` prompt): **single deterministic action → direct op**; **multi-step / conditional / polling / saved-or-reviewed flow → Action Script**.

A third, optional surface — **Tool Requests** (`list_tool_requests`, `request_tool`, `add_tool_request_context`) — lets an agent suggest a tool that would make its work faster or more efficient; the user reviews it and decides whether to file it as a GitHub issue. Requests are sanitized, deduplicated and stored locally; the user reviews them in **Settings → MCP Server → Tool Requests** and is the only one who can publish one. Design: `.discussion-docs/agent-tool-requests-design.md`.

## End-to-end flow

```
┌────────────────────┐  stdio JSON-RPC 2.0   ┌───────────────────────────┐
│  Agent host        │ ────────────────────▶ │ roku-dev-studio-mcp       │
│  (Cursor, Claude,  │                       │ (Node child process,      │
│   VS Code, …)      │                       │  this package)            │
└────────────────────┘                       └─────────────┬─────────────┘
                                                           │
                                                           │ HTTP loopback
                                                           │ 127.0.0.1:<rand>
                                                           │ + bearer token
                                                           ▼
                                              ┌─────────────────────────┐
                                              │ Dev Studio main process │
                                              │  (apps/roku-dev-studio  │
                                              │   /main/mcp-bridge.ts)  │
                                              └─────────────┬───────────┘
                                                            │
                                       ┌────────────────────┼────────────────────┐
                                       ▼                    ▼                    ▼
                              ┌──────────────┐   ┌──────────────────-┐   ┌──────────────┐
                              │ ECP / device │   │ Renderer (IPC)    │   │ Builder UI   │
                              │ (rokuApi)    │   │  - RALE writes    │   │  (drop a     │
                              │              │   │  - app connector  │   │   script for │
                              │              │   │  - stored creds   │   │   review)    │
                              │              │   │  - toasts         │   │              │
                              └──────┬───────┘   └─────────┬─────────┘   └──────────────┘
                                     │                     │
                                     ▼                     ▼
                             ┌─────────────────────────────────┐
                             │       Roku device (ECP,         │
                             │     RALE/App Connector)         │
                             └─────────────────────────────────┘
```

The contract on each hop:

| Hop | Transport | Auth | Format |
| --- | --- | --- | --- |
| Agent ↔ MCP server | stdio | none (host owns the process) | line-delimited JSON-RPC 2.0 |
| MCP server ↔ Dev Studio bridge | localhost HTTP (`127.0.0.1`, random port) | per-launch bearer token | JSON request / JSON response |
| Dev Studio main ↔ renderer | Electron `ipcMain`/`webContents.send` | in-process | typed channels (`shared/ipc/channels.ts`) |
| Dev Studio ↔ Roku device | ECP over HTTP / App Connector / sideload upload | dev-mode password where required | XML / JSON / multipart |

### A typical session

1. **Launch.** The MCP host (e.g. Cursor) spawns `dist/index.cjs` as a child process and reads/writes JSON-RPC frames over stdin/stdout.
2. **Initialize.** The host calls `initialize`. The server responds with capabilities (`tools`, `resources`, `prompts`) and a short `instructions` string sourced from `prose/server-instructions.md`.
3. **Discover surface.** The agent (or user via the host UI) lists `tools/list`, `resources/list`, `prompts/list`. For first-session priming the agent typically reads `roku-dev-studio://quick-start.md` once and (only if it's authoring a script) `roku-dev-studio://capability-bundle.json`.
4. **Probe the bridge.** First live action calls `probe_bridge`. The server reads `<userData>/mcp-bridge.json`, verifies the listed `pid` is alive, and either returns `{ live: true, port, pid, startedAt }` or `{ live: false, reason }`. If `false`, the agent stops and tells the user to open Dev Studio.
5. **Pick a surface and execute.**
   - **Single action:** the agent calls a direct op (e.g. `keypress`). The server posts to `POST /op/<id>` on the bridge with bearer auth. The bridge resolves `device` → `ip`, may fill a remembered Dev Password from the renderer, runs the op via `roku-dev-studio-api`, and returns the result. Every op that changes device state (`launch_app`, `ecp_post`, `sideload`, `delete_sideload`, `screenshot`, `rale_command` writes, …) emits a non-blocking toast back to the renderer (`McpBridgeAgentAction`) so the user always sees what the agent did; read-only renderer tools an agent polls (`get_telnet_log`, `console_monitor_findings`, `device_performance_metrics`) toast at most once a minute per device.
   - **Action Script:** the agent calls `validate_script`. If `ok: false` the response is `isError: true` with structured `errors[]` (path / code / expected) for self-correction. Once `ok`, the agent calls `send_script_to_builder`. The bridge IPCs the script to the renderer, the Builder UI opens with the script staged for review, and the human runs it.
6. **Shutdown.** When Dev Studio quits it removes `mcp-bridge.json` and closes the HTTP server. Subsequent `probe_bridge` calls return `live: false`.

## Source layout

```
src/
├── index.ts                ← stdio JSON-RPC 2.0 transport + dispatch
├── tools.ts                ← tool catalog (DISCOVERY_TOOLS, BRIDGE_TOOLS, NETWORK_INSPECTOR_TOOLS, DEBUGGER_TOOLS, tool-requests tools + auto-generated OP_BACKED_TOOLS)
├── tool-requests.ts        ← Tool Requests tools + initialize clientInfo, per-process session id, enabled probe, "unsupported" hint
├── resources.ts            ← MCP resources (quick-start.md, action-script-contract.md, capability-bundle.json, authoring-rules.json, tool-requests-guide.md)
├── prompts.ts              ← MCP prompts + tiny `{{var}}` renderer
├── agent-contract.ts       ← re-exports the script-authoring contract string
├── validator.ts            ← Action Script validator (mirrors roku-dev-studio-api)
├── bridge-client.ts        ← HTTP client for the Dev Studio bridge (token + descriptor lookup)
├── log.ts                  ← stderr-only logger (stdout is the JSON-RPC stream); `RDS_MCP_DEBUG=1` for verbose
├── output-schema-validator.ts ← warn-only check of op responses against their `outputSchema`
├── prose/                  ← all long-form prose lives here, NOT inline in TS
│   ├── server-instructions.md
│   ├── action-script-contract.md
│   ├── quick-start.md
│   ├── tool-requests-instructions.md   ← appended to server instructions unless the feature is off
│   ├── tool-requests-guide.md          ← roku-dev-studio://tool-requests-guide.md ({{limit}} placeholders filled from the shared contract)
│   └── prompts/
│       ├── one-shot-action.md
│       ├── action-script-quickstart.md
│       └── debug-device.md
└── prose.d.ts              ← `declare module '*.md'` so TS types `.md` imports as string

build.mjs                   ← esbuild bundle (CJS, single file, .md inlined via text loader)
scripts/gen-docs.mjs        ← bundles + runs gen-docs-entry.ts → docs/mcp-tools.json (the docs site's tool reference)
scripts/gen-docs-entry.ts
scripts/verify-tool-requests-contract.ts ← boots dist/index.cjs against a fake bridge; asserts the Tool Requests wire contract
dist/index.cjs              ← what ships and what hosts spawn
```

esbuild's `text` loader inlines every `.md` import at build time — the dist is a single self-contained CJS file with no runtime filesystem reads of prose. To edit any agent-facing copy, edit the markdown file and rebuild.

## Tool catalog (what `tools/list` returns)

### Bespoke (hand-written)

| Tool | Live? | Notes |
| --- | --- | --- |
| `list_action_types`, `get_action_schema` | static | Action Script step types & per-type schema. |
| `get_capability_bundle` | static | Full static catalog + `actionScriptAgentContract`. Load **once**. |
| `validate_script` | static | Runs the authoring validator; returns `isError` with structured `errors[]` on failure. |
| `probe_bridge` | hybrid | Read-only descriptor probe — works whether or not Dev Studio is up. |
| `get_skill` | static | One of the six Agent Skills from `skills/` (device loop, debugging, UI inspection, Network Inspector, Action Scripts, performance) as markdown with its revision, or — with no `name` — the index of all six with revisions; plus the host-install command. Same text as the `roku-dev-studio://skills/<name>.md` resources. |
| `get_selected_device`, `list_devices`, `connect_device` | live | Device picker. |
| `list_app_connector_functions` | live | RALE `getExternalControlFunctions` for the focused channel. |
| `rale_get_node_by_id` | live | Read-only SceneGraph lookup (wraps `rale_command`'s `getNodeById`). |
| `query_app_ui` | live | Rendered SceneGraph tree from ECP `/query/app-ui` (BrightScript + TypeScript apps, no App Connector), condensed to a filtered node list. |
| `wait_for_app_ui` | live | Polls ECP `/query/app-ui` until the foreground app has rendered its first scene (or a named node) — call it right after `launch_app` instead of polling screenshots. |
| `send_script_to_builder` | live | Pushes a validated Action Script into the Builder UI for human review. |
| `run_action_script` | live | Runs a validated Action Script in the Executor on the target tab. Main answers **403** unless Settings → Action Scripts → "Let AI Agents Run Action Scripts" is On (`probe_bridge` → `actionScriptAgentRun`). Returns a `runId` as soon as the run starts. |
| `get_action_script_run` | live | Status + per-step results for a `runId` (`running` / `completed` / `stopped` / `failed`). |

### Network Inspector (hand-written)

| Tool | Live? | Notes |
| --- | --- | --- |
| `network_inspector_status` | live | Report capture / MITM state and setup prerequisites. **Call first** — reads return nothing useful until `ready` is true. |
| `network_inspector_list_events` | live | List captured network events as filterable, lightweight summaries. |
| `network_inspector_get_event_detail` | live | Fetch full headers and body for one captured event. |
| `network_inspector_find` | live | Full-text search across captured URLs, headers, and bodies. |
| `network_inspector_analyze` | live | Aggregate the buffer into hotspots and rollups — status, hosts, content types. |
| `network_inspector_get_ca_info` | live | Return the MITM CA fingerprint and proxy info for HTTPS decryption. |

### BrightScript Debugger (hand-written)

Stateful and event-driven (control port 8081) — attach first, then most verbs only work while the target is halted: `debugger_attach` → set breakpoints → `debugger_wait_for_stop` → inspect → step / continue.

| Tool | Live? | Notes |
| --- | --- | --- |
| `debugger_attach`, `debugger_detach` | live | Open / close a debug session (the channel must be launched with debugging). |
| `debugger_status` | live | Return the session state without blocking. |
| `debugger_wait_for_stop` | live | Block until the next halt, returning a full stop snapshot. |
| `debugger_continue`, `debugger_pause`, `debugger_step` | live | Resume, request a halt, or single-step the halted thread (over / in / out). |
| `debugger_get_callstack`, `debugger_get_variables` | live | Return call-stack frames / in-scope variables for the halted thread. |
| `debugger_evaluate` | live | Run a BrightScript expression in the halted frame (REPL). |
| `debugger_set_breakpoints`, `debugger_remove_breakpoints`, `debugger_list_breakpoints` | live | Add, remove, or list tracked breakpoints and their verified / queued state. |
| `debugger_set_exception_breakpoints` | live | Break where exceptions are thrown — caught by `try/catch`, uncaught, or both, with an optional condition (Roku OS 14.1+). |

### TypeScript Debugger (hand-written)

For RSG 2.0 (TypeScript) apps: one Hermes inspector session per device over CDP on port 9999 (single-client — attaching displaces an IDE's session). Attach while the app is in the foreground; `evaluate` works running or paused.

| Tool | Live? | Notes |
| --- | --- | --- |
| `ts_debugger_attach`, `ts_debugger_detach` | live | Open / close the CDP session with the running TypeScript app. |
| `ts_debugger_status` | live | State (`disconnected` / `connecting` / `attached` / `paused` / `error`), `reason` (`displaced`, `app-exited`, `no-target`), call frames while paused, last heap sample. |
| `ts_debugger_evaluate` | live | Run a JavaScript expression in the app's global scope, or in a paused call frame with `frameIndex`. |
| `ts_debugger_console`, `ts_debugger_errors` | live | `console.*` lines since attach (cursor-paged) and uncaught exceptions with compiled-code frames. |
| `ts_debugger_heap_snapshot` | live | Save a Hermes heap snapshot of the attached app to Downloads (`.heapsnapshot`, for Chrome DevTools → Memory). |
| `ts_debugger_pause`, `ts_debugger_continue`, `ts_debugger_step` | live | Pause, resume, or step (over / in / out). |
| `ts_debugger_wait_for_stop` | live | Block (≤ 30 s) until the TypeScript app pauses; returns `stopped`, `state` and the decoded call frames when it did. |
| `ts_debugger_get_callstack` | live | The paused program’s call frames (compiled position + decoded `.tsx` `original`), without the rest of the status. |
| `ts_debugger_get_variables` | live | Expand a scope / object by `objectId` (CDP `Runtime.getProperties`) while paused. |
| `ts_debugger_set_breakpoints`, `ts_debugger_remove_breakpoints`, `ts_debugger_list_breakpoints` | live | Source breakpoints by `.tsx` file + line (optional condition) through the installed package’s source map; list / remove by id. |
| `ts_debugger_set_exception_breakpoints` | live | Pause on caught and/or uncaught JavaScript exceptions (`Debugger.setPauseOnExceptions`). |
| `decode_stack_trace` | hybrid | Map Hermes `index.js:LINE:COL` frames to `.tsx` lines through the installed package's project source map (or an explicit `projectRoot`). |

### Tool Requests (hand-written)

Agents suggest tools that would make their work faster or more efficient; the user reviews each one and decides whether to file it as a GitHub issue (`src/tool-requests.ts`). Every call POSTs to the bridge's `/tool-requests/*` routes with the agent's handshake `clientInfo`, a per-process `session_id` (rate limits) and the live tool list (dedup against existing tools); main sanitizes, deduplicates and stores. Result codes travel in the body: `created` / `duplicate_of` / `already_available` / `previously_declined` / `updated` are answers, everything else (`rejected_sensitive`, `invalid_field`, `rate_limited`, `queue_full`, `not_found`, `disabled`) is `isError` with the same body in `structuredContent`. When the user turns the feature off, all three return `disabled`, the server-instructions block is omitted on the next connection, and the "unsupported operation" hint stops.

| Tool | Live? | Notes |
| --- | --- | --- |
| `list_tool_requests` | live | Compact entries (`id`, `proposed_name`, `summary`, `state`, `issue_status`, `reports_count`); call before `request_tool`. |
| `request_tool` | live | File a sanitized, deduplicated request locally for the user to review. Never submits to GitHub. |
| `add_tool_request_context` | live | Add a one-line note to an existing request instead of filing a near-duplicate. |

### Auto-generated from `roku-dev-studio-api/lib/operations.ALL_OPS`

Every entry in `ALL_OPS` is wired into the MCP catalog by `opToMcpTool` in `tools.ts`. Today that produces these tools, each with `annotations` set from the op descriptor:

`keypress`, `launch_app`, `input_text`, `deep_link`, `ecp_query`, `ecp_post`, `test_connection`, `get_app_icon`, `sideload`, `delete_sideload`, `create_package`, `screenshot`, `scan_devices`, `rale_command`, `app_connector_connect`, `app_connector_disconnect`, `app_function`, `get_telnet_log`, `telnet_connect`, `telnet_disconnect`, `console_monitor_findings`, `device_performance_metrics`.

The `ip` field on the op's input schema is rewritten into an agent-friendly `device: <IP or serial>` field by `agentFacingSchema`; the bridge resolves `device` back to `ip` server-side.

### Annotations (MCP 2025-03-26 hints)

Every tool ships with `annotations` so hosts can make safe-by-default UI decisions without parsing prose:

| Hint | Meaning |
| --- | --- |
| `readOnlyHint: true` | Safe to call without confirmation. |
| `destructiveHint: true` | May reboot/launch/sideload — host should prompt the user. |
| `idempotentHint: true` | Same args produce the same result. |
| `openWorldHint: true` | Touches an external device or the network. |

For op-backed tools `readOnlyHint` comes from the op's `readOnly` axis, `destructiveHint` from its `destructive` flag, and `idempotentHint` from its explicit `idempotent` axis (falling back to `readOnly`, since reads are inherently idempotent — a mutating op such as `telnet_connect` or `delete_sideload` opts in) (`openWorldHint` is always true). For bespoke tools they're set inline in `tools.ts` / `tool-requests.ts`.

## Roku SDK (`rk_*`) tools, forwarded

With Settings → RSG 2.0 → **Let AI Agents Use rk MCP Tools** on, and the selected device linked to its SDK project
folder, `tools/list` also returns that project's Roku SDK tools under an `rk_` prefix (`rk_build_app`, `rk_deploy_app`,
`rk_sideload_app`, `rk_get_roku_config`, `rk_package`, `rk_dcl`, `rk_perfetto_*`, `rk_device_start` / `rk_device_stop`,
`rk_stop_dev_session`). They are not in the catalog above: the list is whatever the project's `@roku-sdk/tooling`
version offers, minus tools Roku Dev Studio already provides or that would fight it for a single-client device port
(`list_devices`, `ecp`, `capture_screen`, `logs`, `decode_stack_trace`, every `cdp_*` / `debug_*` / `dap_*`). The app's
main process spawns the project's own `rk mcp` (never a bundled SDK), bound to the device selected in Roku Dev Studio,
and forwards each call over the bridge (`GET /rk/tools`, `POST /rk/call`; `main/rk-mcp-proxy.ts`). `probe_bridge`
reports the state as `rkTools`.

## Resources

Lazy-loaded via `resources/list` + `resources/read`. Bodies are sourced from `src/prose/`.

| URI | Purpose |
| --- | --- |
| `roku-dev-studio://quick-start.md` | One-page primer: surface picker, probe, device picking, script vs op recipes. **Read first.** |
| `roku-dev-studio://action-script-contract.md` | Canonical JSON shape for `validate_script` / `send_script_to_builder`. |
| `roku-dev-studio://capability-bundle.json` | Same JSON as `get_capability_bundle` — actions, vocabularies, RALE built-ins, presets, authoring rules, op directory, the agent contract. Load **once**, cache. |
| `roku-dev-studio://authoring-rules.json` | Hard authoring rules in machine-readable form. |
| `roku-dev-studio://tool-requests-guide.md` | Tool Requests guide: full `request_tool` field schema with limits, good vs bad wording, token-efficiency guidance, every status / result code, privacy rules. The capability bundle's `toolRequests` section is the short form. |
| `roku-dev-studio://skills/<name>.md` (×6) | The Agent Skills from `skills/` — `roku-dev-studio-device-loop`, `-debugging`, `-ui-inspection`, `-network-inspector`, `-action-scripts`, `-performance` — same text as `get_skill`. |

## Prompts

Surfaced in hosts' prompt picker. `getPrompt(name, args)` substitutes `{{var}}` placeholders against precomputed conditional sections.

| Prompt | Args | Use |
| --- | --- | --- |
| `roku-one-shot-action` | `action` (required), `device` (optional) | Primes the agent to call **one direct op** for a single deterministic task and explicitly *not* author a script. |
| `roku-action-script-quickstart` | `goal` (optional) | Primes the agent for the multi-step authoring flow (probe → load → validate → send). |
| `roku-debug-device` | `device` (optional) | Read-only inspection workflow (probe → list / get-selected → ecp_query / rale_get_node_by_id). |

## Agent Skills

`skills/` at the repo root ships six [Agent Skills](https://agentskills.io) that teach an agent the order of calls for each area — device loop, debugging, UI inspection, Network Inspector, Action Scripts, performance — see [`skills/README.md`](../../skills/README.md). They reach an agent two ways, from the same files: **host-native** (`npx skills add paramount-engineering/roku-dev-studio -g`; the host auto-loads a skill whose description matches the task) and **from this server** (`src/skills.ts` inlines the files at build time; `get_skill({ name })` returns one, `roku-dev-studio://skills/<name>.md` exposes them as resources, and the server instructions carry a one-line index telling the agent which to read when). The tool exists because tools are the one MCP primitive every host lets the model call; resources are user-attached context in several hosts. `npm run verify:skills` (repo root, part of `ci:app-check`) fails when a skill names a tool that is not in the catalog, so renaming or removing a tool means updating the skill that mentions it.

## Bridge protocol (Dev Studio main process)

The bridge lives at `apps/roku-dev-studio/main/mcp-bridge.ts`. It starts on Electron's `ready` event (regardless of whether any host is currently using MCP) and stops on `will-quit` — **not** `before-quit`, which is preventable and would leave the bridge stranded if any window cancels the quit (e.g. the settings window's `close` handler). A periodic watcher re-writes the descriptor file if it disappears while we're still listening. See `.discussion-docs/engineering-principles.md` §19 for the full rationale.

### Descriptor

`<userData>/mcp-bridge.json` (mode `0600`):

```json
{
  "port": 49231,
  "token": "<32-byte hex>",
  "pid": 21847,
  "startedAt": "2026-04-28T13:55:09.123Z"
}
```

Per-launch token. Removed on shutdown. `userData` matches Electron's `app.getPath('userData')` for app name `Roku Dev Studio`. Override for tests with `RDS_MCP_BRIDGE_FILE=/abs/path`.

### Endpoints

| Path | Verb | Used by | Notes |
| --- | --- | --- | --- |
| `/health` | GET | smoke tests, `probe_bridge` | `{ ok, pid, actionScriptAgentRun }` |
| `/selected-device` | GET | `get_selected_device` | Last snapshot pushed by the renderer. |
| `/devices` | GET | `list_devices` | Connected + known + selected serial. |
| `/app-connector/functions` | GET | `list_app_connector_functions` | Borrows a renderer fetch (`McpBridgeFunctionsRequest`); returns `{ status, functions, fetchedAt }`. |
| `/op/<id>` | POST | every main-direct op tool | Generic dispatcher: looks up the op via `roku-dev-studio-api.findOp`, resolves `device` → `ip`, fills password from renderer if needed, runs `runOpForHttp`. |
| `/tool` | POST | every `runIn: 'renderer'` op (`rale_command`, `app_connector_connect` / `app_connector_disconnect`, `app_function`, `get_telnet_log`, `telnet_connect` / `telnet_disconnect`, `console_monitor_findings`, `device_performance_metrics`) plus `run_action_script` / `get_action_script_run` | Round-trips to the active renderer via `McpBridgeToolRequest/Result`. `run_action_script` is refused with 403 unless the user's "Let AI Agents Run Action Scripts" setting is On. |
| `/connect-device` | POST | `connect_device` | Round-trips to the renderer to open / focus a tab. Idempotent. |
| `/builder/drop-script` | POST | `send_script_to_builder` | Round-trips to the renderer; Builder opens with the script staged. |
| `/network-inspector/status` | GET | `network_inspector_status` | Capture / MITM state, `ready`, `prerequisites[]`. Optional `?device=`; a device connected through an RDS Relay location is answered from that relay's own `/network/*` capture (every NI route; responses then carry `relayServerUrl`), an RCE device gets 409. |
| `/network-inspector/events`, `/network-inspector/event-detail`, `/network-inspector/analyze`, `/network-inspector/find` | POST | `network_inspector_list_events` / `_get_event_detail` / `_analyze` / `_find` | Read the captured-event buffer held in main (or the device's relay). |
| `/network-inspector/ca-info` | GET | `network_inspector_get_ca_info` | MITM CA fingerprint + proxy info (the relay's CA for a relay device). Optional `?device=`. |
| `/tool-requests/status` | GET | `initialize` (short-timeout probe, cached per process) | `{ enabled }`. `false` omits the Tool Requests block from `instructions` and the "unsupported" hint; unknown (app closed, 404) counts as enabled. |
| `/tool-requests/list`, `/tool-requests/request`, `/tool-requests/context` | POST | `list_tool_requests` / `request_tool` / `add_tool_request_context` | Bodies `BridgeListBody` / `BridgeRequestToolBody` / `BridgeAddContextBody` (shared/tool-requests-types.ts): agent_client + session_id + the live tool list. Always HTTP 200 with the result code in the body; 400 only for unparseable JSON. |
| `/debugger/<verb>` | POST | every `debugger_*` tool | One verb per tool (`attach`, `status`, `wait-for-stop`, `callstack`, …) against the main-process debug session controller. Unknown verb → 404; no session yet → 409 ("attach first"). |

Every request requires `Authorization: Bearer <token>`. Anything else returns `401 Unauthorized`.

### Renderer round-trips

For tools that need live RALE / App Connector / Builder access, the bridge IPCs into the focused renderer with a correlation id and waits for the matching result. Channels (defined in `apps/roku-dev-studio/shared/ipc/channels.ts`):

| Request | Result | Used for |
| --- | --- | --- |
| `McpBridgeReportState` | (renderer → main only) | Renderer pushes `{ selectedDevice, knownDevices, appConnector }` whenever they change — `knownDevices` covers connected, discovered, and remembered devices, each tagged `isTabOpen`/`isTabFocused`/`isReachable`. The bridge serves the latest snapshot to GET endpoints. |
| `McpBridgeFunctionsRequest/Result` | – | Live App Connector Function list. |
| `McpBridgeRaleRequest/Result` | – | Read-only RALE `getNodeById` (legacy single-purpose). |
| `McpBridgeToolRequest/Result` | – | Generic dispatch for renderer-owned tools (full `rale_command` writes, `app_connector_connect`/`disconnect`, telnet). |
| `McpBridgeConnectRequest/Result` | – | Open / focus a device tab. |
| `McpBridgeDropScript / McpBridgeDropScriptResult` | – | Drop a validated script into the Builder. |
| `McpBridgeStoredPasswordRequest/Result` | – | When the agent omits `password` for `sideload` / `delete_sideload` / `create_package` / `screenshot`, the bridge asks the renderer for the value the user told the device panel to **Remember**. Never written to disk by the bridge. |
| `McpBridgeAgentAction` | (main → renderer) | Non-blocking toast on agent-initiated actions; destructive ops use `level: 'destructive'`, others `info`. |

### Password handling

Dev Passwords are never sent through the protocol unless the agent explicitly passes one. For `sideload`, `delete_sideload`, and `screenshot` the bridge asks the renderer for the saved password keyed by the device's serial (same storage as the device panel's "Remember" toggle). If no password is remembered and none was passed, the bridge returns 400 with a clear hint.

The Dev Password is **never** allowed inside Action Script JSON — `validate_script` rejects scripts containing literal `password` / `devPassword` values.

## Build, run, develop

```bash
# Install (root of monorepo handles workspace wiring).
npm install

# Type-check.
npm run typecheck            # tsc --noEmit

# Bundle.
npm run build                # node build.mjs → dist/index.cjs (≈287 KB)

# Regenerate the docs site's tool reference data.
npm run docs                 # node scripts/gen-docs.mjs → docs/mcp-tools.json
# Op-backed tools' description/outputSchema are read from roku-dev-studio-api's *built* dist,
# not its .ts source — run `npm run build -w roku-dev-studio-api` first after editing operations.ts.

# Manual smoke test against the bundle.
node dist/index.cjs <<EOF
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
EOF
```

The bundle is also runnable from Electron in pure-Node mode via `ELECTRON_RUN_AS_NODE=1 electron dist/index.cjs`.

### Wiring an MCP host manually (without Dev Studio's Settings UI)

Most hosts expect a JSON config block like:

```json
{
  "mcpServers": {
    "roku-dev-studio": {
      "command": "node",
      "args": ["/abs/path/to/packages/roku-dev-studio-mcp/dist/index.cjs"]
    }
  }
}
```

Dev Studio's **Settings → MCP Server** writes this for you into each supported host's config file — ChatGPT Desktop, Codex (one `[mcp_servers.roku-dev-studio]` table in `~/.codex/config.toml`, shared by the Codex CLI, desktop app and IDE extension), Claude Desktop, Claude Code (user scope, `~/.claude.json`), Cursor, Gemini CLI (`~/.gemini/settings.json`, shared with Gemini Code Assist), Antigravity (`~/.gemini/config/mcp_config.json`, or the older `antigravity/` / `antigravity-cli/` file if that is what the installed build has), GitHub Copilot CLI (`~/.copilot/mcp-config.json`), Kiro (`~/.kiro/settings/mcp.json`, shared by the IDE and `kiro-cli`), VS Code, VS Code Insiders, VSCodium, Windsurf, Zed (`context_servers` in `~/.config/zed/settings.json`; comments in that file are kept) (`MCP_CLIENT_IDS` in `apps/roku-dev-studio/main/mcp-clients.ts`). The written entry differs from the snippet above: `command` is the bundled Electron binary (not `node`), `args` is the absolute path to `dist/index.cjs`, and `env` sets `ELECTRON_RUN_AS_NODE=1` so the app's own runtime runs the server with no separate Node install.

### Postman collection

`postman/roku-dev-studio-mcp.postman_collection.json` exercises the core bridge endpoints with example bodies. Useful for diffing wire shape after a refactor.

## Adding things

### A new direct op

Almost always: just add the descriptor to `roku-dev-studio-api/lib/operations.ts` and the bridge handler logic in `apps/roku-dev-studio/main/mcp-bridge.ts` (if it's not already covered by `/op/<id>`'s generic dispatcher). The MCP server picks the new op up automatically — `OP_BACKED_TOOLS` reads `ALL_OPS` at module load, the agent-facing schema rewrite happens for free, and the annotations come from the op's `readOnly` / `destructive` axes.

### A new bespoke tool

Add an entry to the matching category array in `src/tools.ts` — `DISCOVERY_TOOLS`, `BRIDGE_TOOLS`, `NETWORK_INSPECTOR_TOOLS`, or `DEBUGGER_TOOLS` (Tool Requests tools live in `src/tool-requests.ts`) — with `name`, `title`, `description`, `inputSchema`, all four `annotations` hints, and `handler`; add its name to `TOOL_CATEGORY_GROUPS` (the docs-site / in-app grouping) and an example to `src/tool-examples.ts` — `npm run docs` fails on a tool missing either. Keep the description short and steer agents toward direct ops where appropriate (see the existing `validate_script` / `send_script_to_builder` descriptions for the picker-rule pattern).

### A new prompt

Add a `.md` body under `src/prose/prompts/` (use `{{name}}` for any args, compute conditional sections in TS), then register it in `src/prompts.ts` (`PROMPTS` array + a render function + a `getPrompt` branch).

### A new resource

Add a `.md` or `.json` body, import it at the top of `src/resources.ts`, and add an entry to `RESOURCES` plus a `case` in `readResource`. esbuild's text loader handles the inlining.

### Editing agent-facing prose

Edit the `.md` file under `src/prose/`. Run `npm run build`. The new copy ships next time the host restarts the MCP child process. (For Cursor: toggle the server off / on in Settings → MCP, or restart Cursor.)

## Refreshing Cursor's descriptor cache

Cursor caches the tool / resource / prompt list at `~/.cursor/projects/<project>/mcps/user-roku-dev-studio/`. After rebuilding the MCP server you need to make Cursor re-fetch:

1. **Cursor → Settings → MCP** → toggle `user-roku-dev-studio` off, then on. Cursor respawns the child process and re-runs discovery.
2. *Or* `rm -rf ~/.cursor/projects/<project>/mcps/user-roku-dev-studio` and restart Cursor.

After refresh you should see 79 tools (57 bespoke + 22 op-backed), 11 resources, and 3 prompts in the descriptor folder. To re-derive these counts after edits, `rg "^\s*name: '" src/tools.ts src/tool-requests.ts | wc -l` for bespoke tools, and `rg "^\s*id:\s*'" ../../packages/roku-dev-studio-api/lib/operations.ts | wc -l` for op-backed tools.

## Design background

`.discussion-docs/mcp-server-action-scripts.md` carries the original v1 design proposal plus a **Status (2026-04)** block describing what shipped and where the design has since evolved (notably: writes-as-direct-ops with `destructiveHint`, prose moved into `src/prose/`, picker-rule embedded in instructions/contract/quick-start).

---

## License

Released under the [MIT License](../../LICENSE). This package has no third-party runtime dependencies beyond the workspace's `roku-dev-studio-api` (whose own dependencies are listed in [its README](../roku-dev-studio-api/README.md#license)).
