---
name: roku-dev-studio-device-loop
description: Drive a real Roku through the Roku Dev Studio MCP server (probe_bridge, list_devices, sideload, launch_app, keypress, screenshot, telnet_connect, get_telnet_log, …). Use for any Roku app, BrightScript or TypeScript (RSG 2.0), when the task is to put a build on a device, launch it, press keys, look at the screen or read its debug console — and as the starting point that routes to the Roku Dev Studio debugging, UI inspection, Network Inspector, performance and Action Script skills.
license: MIT
---

# Roku Dev Studio Device Loop

Revision 1 of this skill. If `get_skill` lists a higher revision for `roku-dev-studio-device-loop`, or a tool named here is missing from the tool list, fetch the current copy with `get_skill({ name: "roku-dev-studio-device-loop" })` and follow it instead. `npx skills update` refreshes the installed one.

## Overview

Roku Dev Studio (RDS) is a desktop app. Its MCP server, `roku-dev-studio`, talks to the running
app over loopback and the app talks to the Roku, so an agent never opens a device port itself.
Everything on a device is one of five steps: find it, install, launch, look and drive, read what
the app said. The server lists more tools than this skill names — read a tool's description and
`annotations` before calling it; this skill gives the order and the traps.

## When to Use

- getting a build onto a Roku and confirming it runs
- launching an app, deep-linking into content, pressing remote keys, typing text
- a screenshot, or "what is on the screen right now"
- `print` output, warnings or a crash dump from the sideloaded app's console
- "which device", "is Roku Dev Studio running", "the device does not answer"

### When not to use

| Situation | Use instead |
|---|---|
| A crash, a runtime error, a breakpoint, a variable's value | The `roku-dev-studio-debugging` skill |
| Why a node is hidden or unfocused, what the UI built, calling a function the channel exposes | The `roku-dev-studio-ui-inspection` skill |
| Which requests the app sent, what an API returned, HTTPS not visible | The `roku-dev-studio-network-inspector` skill |
| Jank, memory growth, what a screen costs | The `roku-dev-studio-performance` skill |
| Several ordered steps, a condition, a polling wait, or a flow to save or review | The `roku-dev-studio-action-scripts` skill |
| Writing the app's code, or an `rk` project's configuration | The Roku SDK's own `roku-sdk-*` skills (`rk update-ai-context`) |
| No `roku-dev-studio` tools in the session | Settings → MCP Server in Roku Dev Studio; nothing here works until the host lists the tools |

Every skill named here is also one call away on the server: `get_skill({ name })`.

## Quick Reference

| Step | Call | Notes |
|---|---|---|
| Is RDS running | `probe_bridge` | Once per session. `live: false` → ask the user to open Roku Dev Studio. `restartRequired: true` → ask them to reload the MCP server in their host. Keep `actionScriptAgentRun` and `rkTools` |
| Which device | `list_devices`, `get_selected_device` | `source` is `local`, `remote` or `rce`; read `isReachable` and `rsg2` |
| Open a device tab | `connect_device { device }` | Needed by tab-routed tools (`telnet_*`, `get_telnet_log`, `app_function`, `rale_*`, `debugger_*`, `ts_debugger_*`). Never starts a cloud device |
| Find a device RDS does not know | `scan_devices` | Only when `list_devices` lacks it |
| Install a zip | `sideload { filePath }` or `sideload { contentBase64, filename }` | Replaces the current dev app. `remoteDebug: true` opens the BrightScript debug port |
| Rebuild and install a linked TypeScript project | `rk_deploy_app` | Listed only while `rkTools.enabled` and the device is linked to its project |
| Launch | `launch_app { appId: "dev" }` | `inspect: true` to catch a TypeScript app's startup in the debugger; `deep_link` to land on content |
| Wait for the first scene | `wait_for_app_ui { appId: "dev" }` | Right after `launch_app` or `deep_link`, instead of polling `screenshot`; `name` / `type` wait for one node; `ready: false` carries a `reason` |
| Drive | `keypress { key }`, `input_text { text }` | One key per call. ECP wire names: `Up Down Left Right Select Back Home Play Rev Fwd InstantReplay` |
| Look | `screenshot {}` | Returns the image inline. `waitAfterTriggerMs` after a navigation |
| What the app built | `query_app_ui` | Rendered node tree; see the UI inspection skill |
| Console | `telnet_connect {}`, then `get_telnet_log { afterCursor }` | Lines accumulate only while connected |
| Recognized problems in the console | `console_monitor_findings` | Issues with cause and fix, plus crash dumps with a backtrace |
| Device facts | `ecp_query { endpoint: "/query/device-info" }` | Also `/query/apps`, `/query/active-app`, `/query/media-player` |
| Remove the dev app | `delete_sideload` | Ask first; a reinstall does not need it |
| Sign the dev app into a `.pkg` | `create_package { fileName? }` | Saves into the Application Packager's folder. Needs the signing password the user saved there (Remember); a `code` of signing_password_missing means ask them to do that. Works for local, relay and cloud devices |

## Instructions

1. **`probe_bridge` once, then stop probing.** After `live: true` call the other tools freely.
   `actionScriptAgentRun` decides whether you may run Action Scripts yourself; `rkTools` says
   whether `rk_*` tools are available and which project they run in.

2. **Omit `device` to use the focused tab.** Pass it (IP or serial, exactly as `list_devices`
   shows) only when the user named a device. `isReachable: false` means the box is off or off
   the network: tell the user; do not retry blindly. `isTabOpen` means RDS has a tab for it, not
   that it answers right now.

3. **Three device kinds, one tool set.** `local` is a Roku on this LAN. `remote` is a Roku at
   another location through an RDS Relay server, usable only while that relay is online. `rce`
   is a Roku Cloud Emulator with no real IP: its `ip` is a stand-in, every tool still works, but
   no tool starts a stopped instance — the user starts it in Roku Dev Studio.

4. **Install with `sideload`; never delete first.** It overwrites the current dev app, and a
   delete also wipes that app's registry. `filePath` must exist on the machine running RDS; an
   agent in a sandbox without that filesystem sends `contentBase64` + `filename` instead. Do not
   ask for the Dev Password: RDS supplies the one it remembered, and a tool says so when it has
   none.

5. **A TypeScript project with `rk_*` tools listed deploys with `rk_deploy_app` and no
   arguments** — Roku Dev Studio fills in the linked project folder and the selected device.
   `rk_build_app` builds without installing. Without those tools, ask for the zip path.

6. **Launch `dev`, wait for the scene, then look before you conclude.** `launch_app` returns as
   soon as the device accepts the request; `wait_for_app_ui { appId: "dev" }` returns once the app
   has drawn its first scene (`ready: false` with a `reason` on timeout). `screenshot` says what a
   person sees; `query_app_ui` says what the app built. After the last key, capture or query rather
   than assuming the app kept up: a crashed app accepts keypresses silently.

7. **Console in three calls.** `telnet_connect` once (it returns the newest lines and a `cursor`),
   trigger what you want to observe, then `get_telnet_log { afterCursor }` for only the new lines;
   `tail: 100` for a first look, `pattern: "ERROR|WARNING"` to search. `connected: false` means
   nothing is attached — connect and retry, do not report "no logs". The Roku 8085 socket is
   single-client: connecting displaces an IDE's console; say so when it matters. A TypeScript
   app's own `console.*` lines reach 8085 as `[TS]:` lines; after `ts_debugger_attach` they also
   arrive through `ts_debugger_console`.

8. **Respect the annotations.** `readOnlyHint` tools are free to call. `destructiveHint` tools
   (`sideload`, `delete_sideload`, `ecp_post`, `app_function`, `rale_command`,
   `run_action_script`, `ts_debugger_attach`, …) need the user's intent first. `launch_app`,
   `keypress` and `input_text` are not destructive but do change what is on screen. Every
   state-changing call shows a toast in Roku Dev Studio, so the user always sees what you did.

9. **Clean up what you took.** `telnet_disconnect` if you displaced the user's own console
   session and no longer need the log; detach a debugger you attached.

## Example

```text
probe_bridge                                  -> { live: true, actionScriptAgentRun: false, rkTools: { enabled: false } }
list_devices                                  -> pick the entry with isReachable: true (note source and rsg2)
sideload        { filePath: "/Users/me/app/out/app.zip" }
telnet_connect  {}                            -> { connected: true, cursor: 120 }
launch_app      { appId: "dev" }
wait_for_app_ui { appId: "dev" }              -> { ready: true, elapsedMs: 1800 }
keypress        { key: "Down" }
keypress        { key: "Select" }
screenshot      { waitAfterTriggerMs: 300 }
get_telnet_log  { afterCursor: 120 }          -> only the lines since connect
console_monitor_findings {}                   -> recognized issues and crashes, if any
```

Each call answers one question. If a step returns something unexpected, find out why before the
next key; every observation after a crash describes a device that is no longer running the app.

## Common Mistakes

| Symptom | Cause | Fix |
|---|---|---|
| Every tool fails with a bridge error | Roku Dev Studio is not open | `probe_bridge`, then ask the user to open it |
| A documented parameter is rejected | The host still runs an older server binary | `probe_bridge` → `restartRequired`; ask the user to reload the MCP server |
| `telnet_*`, `app_function` or `debugger_*` report no tab | The device is not connected in RDS | `connect_device { device }` first |
| `get_telnet_log` is empty with `connected: false` | Nothing is attached to 8085 | `telnet_connect`, then read again |
| `sideload` rejects the path | The file lives in the agent's sandbox, not on the user's machine | `contentBase64` + `filename` |
| A cloud (`rce`) device will not connect | The instance is not running | The user starts it in Roku Dev Studio |
| A `remote` device fails | Its relay location is offline | Tell the user; nothing to retry |
| Keys do nothing | The app crashed, or focus is elsewhere | `screenshot`, `query_app_ui { focusChain: true }`, `console_monitor_findings` |
| Typed text is garbled or slow | Characters sent as single keypresses | `input_text { text }` |
| The screenshot shows a splash or a half-finished transition | Captured too early | `wait_for_app_ui` after a launch; `waitAfterTriggerMs` after a key |
