---
name: roku-dev-studio-debugging
description: Debug a Roku app through Roku Dev Studio's MCP tools - read the debug console (get_telnet_log, console_monitor_findings), decode crash stacks (decode_stack_trace), and run the BrightScript debugger (debugger_* on port 8081) or the TypeScript / RSG 2.0 debugger (ts_debugger_* on port 9999) with breakpoints, pause, step, call stacks, variables and evaluate. Use for a crash, a runtime error, a stack trace, an uncaught exception, "why does this value", or any breakpoint request on a BrightScript or TypeScript Roku app.
license: MIT
---

# Roku Dev Studio Debugging

Revision 1 of this skill. If `get_skill` lists a higher revision for `roku-dev-studio-debugging`, or a tool named here is missing from the tool list, fetch the current copy with `get_skill({ name: "roku-dev-studio-debugging" })` and follow it instead. `npx skills update` refreshes the installed one.

## Overview

Roku Dev Studio (RDS) exposes three sources of truth about a failing app: the device console on
port 8085 (both app kinds print there), the BrightScript debugger on port 8081, and the Hermes
inspector on port 9999 for TypeScript (RSG 2.0) apps. One device flag picks the debugger:
`rsg2: true` in `get_selected_device` / `list_devices` means TypeScript → `ts_debugger_*`;
`false` means BrightScript → `debugger_*`. The flag is only reliable for a connected device
(`isTabOpen: true`). Read the console first in every case: most crashes are solved there, and
every debugger step costs a round trip.

## When to Use

- the app crashed, exited, or printed a runtime error
- a stack trace from the console, a crash report or `ts_debugger_errors`
- setting a breakpoint, pausing the app, stepping, reading locals or `m`
- "what is this value at this point", "which branch ran", "why is this undefined"

### When not to use

| Situation | Use instead |
|---|---|
| Installing, launching or driving the app | The `roku-dev-studio-device-loop` skill |
| A node is on screen but wrong, or focus is in the wrong place | The `roku-dev-studio-ui-inspection` skill |
| The app's network call failed or returned the wrong data | The `roku-dev-studio-network-inspector` skill |
| Slow, janky, or memory keeps growing | The `roku-dev-studio-performance` skill |
| Writing the fix in the project's source | The project's own skills; this skill ends with the file and line |

Every skill named here is also one call away on the server: `get_skill({ name })`.

## Quick Reference

| Need | BrightScript app (`rsg2: false`) | TypeScript app (`rsg2: true`) |
|---|---|---|
| Console lines | `telnet_connect`, `get_telnet_log { tail }` / `{ afterCursor }` / `{ pattern }` | Same 8085 console (`[TS]:` lines), plus `ts_debugger_console { afterCursor }` for `console.*` after attach |
| Recognized issues and crash dumps | `console_monitor_findings` | `console_monitor_findings` (covers `[TS]:` and `tse.*` cues too), `ts_debugger_errors` after attach |
| Decode a stack | Crash dumps already name file and line | `decode_stack_trace { stackTrace }` for `at fn (/source/compiled/index.js:L:C)` frames |
| Session state | `debugger_status` | `ts_debugger_status` |
| Attach | `debugger_attach` | `ts_debugger_attach` (displaces any other client) |
| Breakpoint | `debugger_set_breakpoints { breakpoints: [{ path: "pkg:/components/X.brs", line }] }` | `ts_debugger_set_breakpoints { breakpoints: [{ file: "src/x.tsx", line }] }` |
| Break on throw | `debugger_set_exception_breakpoints { uncaught: true }` (Roku OS 14.1+) | `ts_debugger_set_exception_breakpoints { uncaught: true }` |
| Wait for a halt | `debugger_wait_for_stop { timeoutMs }` | `ts_debugger_wait_for_stop { timeoutMs }` |
| Pause now | `debugger_pause`, then wait | `ts_debugger_pause` (lands on the next JS activity) |
| Where am I | `debugger_get_callstack` | `ts_debugger_get_callstack` (frames carry the decoded `original` position) |
| Values | `debugger_get_variables { allFrames: true }`, `{ variablePath: ["m","top"] }` | `ts_debugger_get_variables { objectId }` from a frame's `scopeChain[].objectId` or `thisObjectId` |
| Run an expression | `debugger_evaluate { expression: "print m.top.count" }` | `ts_debugger_evaluate { expression, frameIndex: 0 }` |
| Step / resume | `debugger_step { kind }`, `debugger_continue` | `ts_debugger_step { kind }`, `ts_debugger_continue` |
| Heap | — | `ts_debugger_heap_snapshot { collectGarbage: true }` |
| Done | `debugger_detach` | `ts_debugger_detach` |

Every wait caps at 30 s; loop on it for longer waits. Both debuggers need a connected device tab
(`connect_device` if `list_devices` shows `isTabOpen: false`).

## Instructions

1. **Console before debugger.** `telnet_connect` (idempotent; returns the newest lines and a
   `cursor`), reproduce, then `console_monitor_findings` — each finding carries `meaning`,
   `cause`, `fix` and the offending lines; each crash carries `message`, `file`, `line` and a
   `backtrace`, `exited: true` when it was fatal. Pass `sinceCursor` to analyse only what
   happened after your trigger. `get_telnet_log { pattern }` finds a specific line.

2. **A Hermes stack decodes without the debugger.** Frames shaped
   `at fn (/source/compiled/index.js:LINE:COL)` go to `decode_stack_trace { stackTrace }`; it
   maps them through the source map RDS remembers for the installed package, or through
   `projectRoot` when you know the project folder. `original: null` on a frame means that build's
   map does not cover it — a stack decoded against the wrong build reads perfectly and points at
   the wrong line, so check `sourceMapFrom`.

3. **Check the state before attaching.** `debugger_status` / `ts_debugger_status` first; a
   session that already reports `attached`, `running`, `stopped` or `paused` (the user's own
   debugger UI, for instance) is yours to use — skip the attach.

4. **The BrightScript port is only open when the app was launched for debugging.** That means the
   device's Enable Debugger setting, a `STOP` in the source, or `sideload { remoteDebug: true }`.
   A plain install leaves 8081 closed and `debugger_attach` fails with that explanation: reinstall
   with `remoteDebug: true` and relaunch, then attach.

5. **BrightScript breakpoints register only while halted.** One set while the app runs comes back
   `pending: true` and lands at the next stop. The reliable pattern is set → trigger with
   `keypress` → `debugger_wait_for_stop`. On the stop, `debugger_get_variables { allFrames: true }`
   gives every frame's locals in one call; drill into a container with `variablePath`.
   `debugger_evaluate` executes code on the device (it is not read-only) — for a plain read use
   `debugger_get_variables`.

6. **`ts_debugger_attach` takes the only inspector slot.** It displaces an IDE or `rk cdp`, so say
   so when the user might have one open. It fails when no TypeScript app is in the foreground; to
   catch startup code, `launch_app { appId: "dev", inspect: true }` holds the app for a few seconds
   and RDS auto-attaches — then `ts_debugger_status`.

7. **TypeScript breakpoints need the source map.** `list_devices` → `rsgApp.hasSourceMap`. Without
   it, ask the user to link the project folder in the Dev App tab; a `.tsx` line the map does not
   cover comes back with `generated: null` and an `error`. `ts_debugger_pause` only lands on the
   next JavaScript activity: send a key, or use `ts_debugger_wait_for_stop` after setting a
   breakpoint.

8. **Read TypeScript values from a scope, not from the globe.** `ts_debugger_get_callstack` gives
   each frame's `scopeChain[].objectId` and `thisObjectId`; pass one to
   `ts_debugger_get_variables`. The global scope lists the whole runtime (about 90 entries) — prefer
   a local or closure scope. `ts_debugger_evaluate` with `frameIndex` runs in that paused frame
   (locals, closures and `this` resolve); without it the expression runs globally and works while
   the app is running.

9. **Detach when done.** The app keeps running either way; the BrightScript port and the inspector
   are single-client, so a session you leave open blocks the user's IDE.

## Example

BrightScript:

```text
get_selected_device                         -> rsg2: false, isTabOpen: true
telnet_connect {}                           -> cursor: 80
console_monitor_findings { sinceCursor: 80 } -> a crash: file "pkg:/components/Home.brs", line 42, backtrace
debugger_status {}                          -> state: "disconnected"
debugger_attach {}                          -> state: "running"   (fails? reinstall with sideload { remoteDebug: true })
debugger_set_breakpoints { breakpoints: [{ path: "pkg:/components/Home.brs", line: 41 }] }   -> pending: true
keypress { key: "Select" }
debugger_wait_for_stop { timeoutMs: 30000 } -> stopped: true, stop.reason, stackFrames, variables
debugger_get_variables { variablePath: ["m", "top", "content"] }
debugger_step { kind: "over" }
debugger_wait_for_stop {}
debugger_continue {}
debugger_detach {}
```

TypeScript (RSG 2.0):

```text
list_devices                                -> rsg2: true, rsgApp.hasSourceMap: true
launch_app { appId: "dev", inspect: true }
ts_debugger_status {}                       -> state: "attached"
ts_debugger_set_exception_breakpoints { uncaught: true }
ts_debugger_set_breakpoints { breakpoints: [{ file: "src/screens/home.tsx", line: 18 }] }
keypress { key: "Select" }
ts_debugger_wait_for_stop {}                -> stopped: true, callFrames[0].original = { file, line }
ts_debugger_get_callstack {}                -> callFrames[0].scopeChain[0].objectId
ts_debugger_get_variables { objectId: "<scope objectId>" }
ts_debugger_evaluate { expression: "props.items.length", frameIndex: 0 }
ts_debugger_continue {}
ts_debugger_errors {}                       -> uncaught exceptions since attach, frames already decoded
ts_debugger_detach {}
```

## Common Mistakes

| Symptom | Cause | Fix |
|---|---|---|
| `debugger_attach` fails on a TypeScript app | 8081 never opens for a pure TypeScript app | Check `rsg2`; use `ts_debugger_attach` |
| `debugger_attach` says the port is closed | The app was installed without debugging | `sideload { remoteDebug: true }`, relaunch, attach |
| A breakpoint never hits | It is `pending` until the next halt, or the path is wrong | Keep the `pkg:/` path exact; trigger the code and `debugger_wait_for_stop` |
| `ts_debugger_set_breakpoints` returns `generated: null` | No source map, or the line is not covered | Link the project folder in RDS; pick a line with code on it |
| `ts_debugger_pause` returns `attached`, not `paused` | Hermes stops only on its next JS activity | Send a `keypress`, or set a breakpoint and wait |
| `ts_debugger_console` lacks the lines you expect | Output printed before attach | `get_telnet_log { pattern: "\\[TS\\]" }` |
| The decoded stack points at an unrelated line | Decoded against a different build's map | Check `sourceMapFrom`; pass `projectRoot` for the build on the device |
| `debugger_set_exception_breakpoints` returns `supported: false` | Roku OS older than 14.1 | Use `console_monitor_findings` crashes instead |
| The user's IDE lost its debugger | You attached to a single-client port | Say so; detach when done |
