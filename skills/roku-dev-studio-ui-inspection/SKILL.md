---
name: roku-dev-studio-ui-inspection
description: Inspect and drive a Roku app's user interface through Roku Dev Studio's MCP tools - query_app_ui for the rendered SceneGraph tree (focus, visibility, text, bounds), screenshot for what a person sees, rale_get_node_by_id and rale_command for a node's full fields and the registry over the App Connector (RALE), and list_app_connector_functions + app_function to call the functions a channel exposes. Use to verify a screen, find why a node is hidden or unfocused, walk the UI with keypress, input_text or deep_link, or invoke a channel's own debug functions.
license: MIT
---

# Roku Dev Studio UI Inspection

Revision 1 of this skill. If `get_skill` lists a higher revision for `roku-dev-studio-ui-inspection`, or a tool named here is missing from the tool list, fetch the current copy with `get_skill({ name: "roku-dev-studio-ui-inspection" })` and follow it instead. `npx skills update` refreshes the installed one.

## Overview

Three tools answer three different questions about a screen, and they disagree in exactly the
cases worth debugging. `screenshot` shows what a person sees. `query_app_ui` shows what the app
built — the rendered SceneGraph tree, for BrightScript and TypeScript apps alike, with no setup
in the app. `rale_get_node_by_id` reads a node's full field set through the App Connector, which
needs the channel to include Roku Dev Studio's TrackerTask component. A node present in the tree
but invisible on screen is a layout, visibility or colour bug, not a rendering one; a node absent
from the tree was never created.

## When to Use

- "is the right thing focused", "why can I not reach this button"
- "why is this poster / label not showing", "is the text correct"
- walking to a screen with remote keys, typing into a search field, deep-linking to content
- reading or editing the app's registry through RALE
- calling a function the channel exposes to the App Connector

### When not to use

| Situation | Use instead |
|---|---|
| A crash or a value inside app code | The `roku-dev-studio-debugging` skill |
| Installing or launching the build | The `roku-dev-studio-device-loop` skill |
| A screen is slow to render | The `roku-dev-studio-performance` skill |
| A whole walk-through to save, repeat or review | The `roku-dev-studio-action-scripts` skill |

Every skill named here is also one call away on the server: `get_skill({ name })`.

## Quick Reference

| Goal | Call | Notes |
|---|---|---|
| Who has focus | `query_app_ui { focusedOnly: true, focusChain: true }` | `focusChain` is the root → focused path |
| Find a node | `query_app_ui { name }`, `{ type }`, `{ text }` | `name` exact, `type` case-insensitive, `text` substring; filtering returns a flat `list` |
| Whole tree | `query_app_ui {}` | Indented text; `maxDepth` to trim; `attributes` to pick columns |
| Full fields of one node | `rale_get_node_by_id { id, path: [], fields?, expand? }` | Needs the App Connector; always pass `path: []` (a root-wide lookup); `fields` keeps the answer small; `expand` opens `"{object}"` values in the same call |
| Other RALE reads | `rale_command { command: "getNodeByName" \| "getRegistrySections" }` | Argument templates in `get_capability_bundle` → `raleBuiltins` |
| Registry edits | `rale_command` with `addRegistrySection`, `addRegistryField`, `editRegistryField`, `removeRegistryField`, `removeRegistrySection`, `clearRegistry` | All destructive — ask first |
| Channel functions | `list_app_connector_functions {}`, then `app_function { functionName, functionParams }` | Names are channel-specific; `functionParams` is positional |
| Move | `keypress { key }` | One key per call: `Up Down Left Right Select Back Home Play Rev Fwd InstantReplay` |
| Type | `input_text { text }` | Into the focused text field; navigate there first |
| Land on content | `deep_link { appId, contentId, mediaType, params? }` | `launch_app { appId: "dev" }` for the app's home |
| See it | `screenshot { waitAfterTriggerMs }` | Inline image; wait after a transition |

## Instructions

1. **Query before you screenshot, screenshot before you conclude.** `query_app_ui` is cheap and
   exact (`focused`, `visible`, `bounds`, `translation`, `text`, `uri`); use it to check state,
   and `screenshot` to confirm what the user will actually see. When the task is visual (an
   image, a colour, an overlap), the screenshot is the evidence; when it is behavioural (focus,
   a label's text, whether a row exists), the tree is.

2. **Filter, do not dump.** A full tree of a content-heavy screen is hundreds of nodes. Ask for a
   `name`, a `type` or a `text` substring, cap with `maxDepth`, and pick `attributes`. The list is
   capped at `maxNodes` (default 500) and says `truncated: true` when cut.

3. **Reach for RALE only for what the tree cannot show.** `query_app_ui` has the rendered
   attributes; a custom field, an `itemFocused` index, an `opacity`, a `content` subtree need
   `rale_get_node_by_id { id, path: [], fields }`. Pass `path: []` explicitly: the RALE built-in
   requires it, and a call without it can come back as an empty `{}`. An empty `{}` with no error
   means the App Connector returned nothing — check that `list_app_connector_functions` reports
   `status: "connected"`, confirm the id with `query_app_ui { name }`, and retry once. The tool
   auto-connects the App Connector. If it cannot connect, the channel probably does not include
   the TrackerTask component — say so and fall back to the tree. Array, associative-array and node
   fields arrive as the placeholder `"{object}"`: the device summarises them. Name them in `expand`
   (`["availableAudioTracks", "availableAudioTracks[0]", "streamInfo.cdn"]`) and their values come
   back under `expanded` in the same call, one device round trip each at any depth. `expandDepth`
   also opens the `"{object}"` entries nested inside them, capped at 24 calls per request, so prefer
   exact labels over depth.

4. **Discover functions, never assume them.** Every channel exports its own set through
   `getExternalControlFunctions`. `list_app_connector_functions` returns `name`, `params`
   (`[{ name, type }]` in declaration order) and sometimes a `description` — quote that to the
   user verbatim. Then `app_function { functionName, functionParams: [ … ] }` with one positional
   entry per declared parameter: a string for `String`, a number for `Integer`/`Float`, a JSON
   object for `roAssociativeArray` (still inside the array), a JSON array for `roArray`, `[]` for
   no parameters. A function runs channel code, so treat it as a state change and ask before
   calling one that writes.

5. **One key per call, then look.** Keys are ECP wire names (`Select`, not `OK`). After the last
   key, query or capture; do not assume the UI kept up. `Home` leaves the app — use
   `launch_app { appId: "dev" }` to return to its home screen, `deep_link` to go straight to
   content.

6. **Screenshot pixels are not layout coordinates.** The app lays out in its design resolution
   (commonly 1920×1080); the capture is the device's output (`/query/device-info` →
   `ui-resolution`, 1280×720 on an HD box). `bounds` from `query_app_ui` are in design space —
   compare those, and convert before reporting a measured pixel back as a coordinate.

7. **Registry writes are destructive.** `clearRegistry` and the `remove*` commands cannot be
   undone and may sign the user out of their own app. Read with `getRegistrySections` first and
   confirm before writing.

## Example

```text
launch_app     { appId: "dev" }
query_app_ui   { focusedOnly: true, focusChain: true }                    -> focused node and its path
keypress       { key: "Right" }
query_app_ui   { type: "RowList", attributes: ["name", "focused", "visible", "bounds"] }
screenshot     { waitAfterTriggerMs: 300 }
rale_get_node_by_id { id: "heroRow", path: [], fields: ["visible", "opacity", "itemFocused"], expand: ["content"] }
list_app_connector_functions {}       -> [{ name: "<Fn>", params: [{ name: "id", type: "String" }], description }]
app_function   { functionName: "<Fn>", functionParams: ["abc"] }
```

## Common Mistakes

| Symptom | Cause | Fix |
|---|---|---|
| A node is in the tree but not on screen | `visible: false`, zero `bounds`, off-screen `translation`, or a transparent colour | Read those attributes; `rale_get_node_by_id` for `opacity` |
| The node is missing from the tree | Not created yet, or a different screen is in front | `query_app_ui { maxDepth: 3 }` to see which screen is up; `wait_for_app_ui { name }` to wait for it |
| `app_function` silently does nothing | `functionParams` sent as an object instead of a positional array | Wrap the values in `[ … ]`, one per declared parameter |
| `app_function` reports an unknown function | A name from another channel or from memory | `list_app_connector_functions` for this channel |
| RALE tools cannot connect | The channel lacks the TrackerTask component, or the app is not running | Fall back to `query_app_ui`; launch the app first |
| `rale_get_node_by_id` returns `{}` | `path` omitted, a wrong id, or the App Connector answered nothing | Pass `path: []`, confirm the id with `query_app_ui`, check `list_app_connector_functions` is connected |
| A value reads `"{object}"` | Arrays, associative arrays and nodes are summarised by the device | Add the field's label to `expand`; nested ones as `availableAudioTracks[0]` or `streamInfo.cdn` |
| `input_text` has no effect | No text field is focused | Navigate into the field with `keypress`, then type |
| Measured positions do not match the code | Device pixels compared with design coordinates | Convert, or compare `bounds` from the tree |
| Searching with `text` finds nothing | The text lives in a child node, or differs in case | Filter by `type` or `name`, then read the children |
