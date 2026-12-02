---
name: roku-dev-studio-action-scripts
description: Author, validate and hand over Roku Dev Studio Action Scripts - JSON automations that chain keypresses, launches, ECP queries, sideloads, App Connector calls, screenshots, polling waits and conditions - through the MCP tools get_capability_bundle, validate_script, send_script_to_builder, run_action_script and get_action_script_run. Use when a Roku task needs several ordered steps, an if, a wait on a condition, variables, a saved or shareable repro, or a human review before it runs; never for a single action.
license: MIT
---

# Roku Dev Studio Action Scripts

Revision 1 of this skill. If `get_skill` lists a higher revision for `roku-dev-studio-action-scripts`, or a tool named here is missing from the tool list, fetch the current copy with `get_skill({ name: "roku-dev-studio-action-scripts" })` and follow it instead. `npx skills update` refreshes the installed one.

## Overview

An Action Script is a JSON list of steps Roku Dev Studio (RDS) runs against a device, with
`wait` and `if` steps that read the media player, the rendered UI tree or a RALE node field.
The agent authors it, `validate_script` checks it, and by default `send_script_to_builder`
drops it into RDS's Builder for the human to review and run. Only while the user has turned on
Settings → Action Scripts → "Let AI Agents Run Action Scripts" may an agent run one itself.

## When to Use

- several ordered steps that depend on each other
- an `if`, or a `wait` for a condition (player state, a node's visibility, a field value)
- a value captured in one step and used later
- a repro the user wants to save, share or re-run
- destructive work the user should review before it runs (sideload + launch + deep link, registry writes, unfamiliar POSTs)

### When not to use

| Situation | Use instead |
|---|---|
| One keypress, one launch, one query, one screenshot, one function call | The matching direct tool (`keypress`, `launch_app`, `ecp_query`, `screenshot`, `app_function`, …) — the `roku-dev-studio-device-loop` skill |
| Reading state to answer a question | `query_app_ui`, `ecp_query`, `get_telnet_log`; a script is for doing, not looking |
| A test the project runs without a device | The project's test tooling |

Rule of thumb: if you would write one tool call, make one tool call. Wrap it in a script only when
you would otherwise write a loop or a branch around it, or the user asked for a saved artifact.

Every skill named here is also one call away on the server: `get_skill({ name })`.

## Quick Reference

| Step | Call | Notes |
|---|---|---|
| Permission to run | `probe_bridge` | `actionScriptAgentRun: true` is the only case `run_action_script` is allowed |
| Vocabulary, once | resource `roku-dev-studio://capability-bundle.json` or `get_capability_bundle` | `actions` (step schemas), `keypress.all`, `presets.query` / `presets.post`, `conditions`, `raleBuiltins`, `authoringRules`, the JSON contract |
| Exact shape | resource `roku-dev-studio://action-script-contract.md` | Condition shapes for `wait` / `if`; `get_action_schema { type }` for one step |
| Channel functions | `list_app_connector_functions` | Before any `appFunction` step |
| Check | `validate_script { script }` | Repeat until `ok: true`; each error has `path`, `code`, `message`, often `expected` |
| Hand over | `send_script_to_builder { script, device? }` | The default. The human reviews and runs |
| Run yourself | `run_action_script { script \| savedName, device? }` then `get_action_script_run { runId }` | Only with `actionScriptAgentRun: true` **and** the user asked for execution; a 403 means go back to the Builder |

Step types: `query` (`endpoint`), `post` (`endpoint`), `keypress` (`key`), `inputText` (`text`),
`launch` (`appId`), `sideload` (`filePath`), `deleteSideload`, `appFunction` (`functionName`,
`functionParams`), `raleCommand` (`command`, `args`), `screenshot`, `devicePerformance`
(`chart`), `wait`, `if` (`then`, `else`). Condition sources: `media-player`, `app-ui-node`,
`rale-node-field`; `if` also `active-app` and `variables`.

## Instructions

1. **Confirm it is script-shaped**, using the table above. A one-step script is an anti-pattern
   the validator will not catch for you.

2. **Load the bundle once and cache it.** It does not change during a session. Author only step
   types, keys, presets and condition fields it lists; do not invent fields.

3. **Obey the authoring rules** (they are `authoringRules` in the bundle):
   - `version` is `"2"` when any step is an `if`, otherwise `"1"`.
   - Never put a `devPassword` or `password` in the JSON; RDS supplies the stored one at run time.
   - Prefer `wait` with a `condition` over a fixed `delayMs`.
   - Put a `screenshot` step right after the claimed repro point.
   - `raleCommand` steps and `rale-node-field` conditions need the App Connector connected at run
     time; `appFunction` needs the channel to advertise that function, and `functionParams` is a
     positional array — `[]` for no parameters, `[ { … } ]` for a single `roAssociativeArray`.

4. **Prefer `app-ui-node` conditions.** They read the rendered tree with no App Connector: `node`
   is the target's `name` and/or `type`, `attribute` one of `exists`, `visible`, `focused`, `text`,
   `type`, `bounds`, `translation`, `uri`, `color`, `opacity`, `loadStatus`, `children`, with an
   `operator` from `is`, `isNot`, `hasAnyValue`, `hasNoValue`, `contains`, `doesNotContain`,
   `beginsWith`, `endsWith` (the same vocabulary as `rale-node-field`; there is no `equals`) and a
   `value` (`exists` / `visible` / `focused` compare against `"true"` / `"false"`).
   A missing node only satisfies `exists` checks; other attributes keep a wait polling until it
   appears, so give waits a `timeoutMs`.

5. **Validate until clean, then hand over.** Fix every `errors[]` entry from its `path` and
   `expected`; do not paraphrase. `send_script_to_builder` is the end of the task unless the user
   asked you to execute and `actionScriptAgentRun` is true.

6. **Running it yourself is visible and polled.** `run_action_script` returns `runId` as soon as
   the run starts in RDS's Executor, where the user watches and can stop it. Poll
   `get_action_script_run` every few seconds until `status` leaves `running`; `steps[]` carry a
   `status` and `detail`. One run per device tab at a time. `savedName` runs a script the user
   saved in the Builder without resending JSON. Destructive steps (`sideload`, `deleteSideload`,
   `post`, registry `raleCommand`) still deserve an explicit go-ahead.

## Example

```json
{
  "version": "1",
  "name": "Open the dev app, wait for the hero row, capture it",
  "steps": [
    { "type": "launch", "appId": "dev" },
    { "type": "wait", "condition": { "source": "app-ui-node", "node": { "name": "heroRow" }, "attribute": "visible", "operator": "is", "value": "true" }, "timeoutMs": 15000 },
    { "type": "keypress", "key": "Select" },
    { "type": "wait", "condition": { "source": "media-player", "state": "play" }, "timeoutMs": 20000 },
    { "type": "screenshot" },
    { "type": "query", "endpoint": "/query/media-player" }
  ]
}
```

```text
probe_bridge                         -> actionScriptAgentRun: false
get_capability_bundle                -> cached for the session
validate_script { script }           -> ok: true, humanSummary
send_script_to_builder { script }    -> delivered: true; the user runs it in the Builder
```

## Common Mistakes

| Symptom | Cause | Fix |
|---|---|---|
| The user is annoyed by a one-step script | A direct op was wrapped | Call the direct tool |
| `validate_script` rejects an `if` | `version` is `"1"` | Set `"2"` |
| `run_action_script` answers 403 | The user has not allowed agent runs | `send_script_to_builder`; name the setting if they want you to run scripts |
| An `appFunction` step no-ops | `functionParams` is an object, or the function name came from memory | `list_app_connector_functions`; positional array |
| A `wait` never completes | The node name or attribute is wrong, or no `timeoutMs` | Check the name with `query_app_ui`; always set a timeout |
| `validate_script` rejects a condition's `operator` | `equals` or another word outside the vocabulary | Use `is` / `isNot` / `contains` / … exactly as listed above |
| A `raleCommand` step fails at run time | The App Connector is not connected on the device | Tell the user, or use an `app-ui-node` condition instead |
| The script asks for a password | A `password` field was authored | Remove it; RDS fills it from the device tab |
