# Tool Requests — agent guide

Roku Dev Studio (RDS) can receive requests for tools it does not have yet. A request is stored
**locally** in the user's RDS install and shown to them under Settings → MCP Server → Tool Requests.
The user reviews and edits it, and only the user can publish it as a GitHub issue. Agents never
submit anything to GitHub, never see the issue URL, and never read GitHub content.

This is optional and should be rare: most sessions never file a request.

## When to request (and when not)

Request only at the end of your task, or when you are stuck, and only if one of these is true:

- a tool RDS lacks **blocked** you or forced a **long workaround**, or
- **one** new tool would have **significantly reduced your token use** — for example by replacing
  many calls or large outputs with one compact, filtered call, or by returning summarized results.

Do **not** request a tool for: bugs in the user's code, device or network problems, something an
existing tool (or a combination of tools) already does, or a small convenience.

## Workflow

1. `list_tool_requests` — optionally filtered by `category` or `query`. If a listed request covers
   your gap, do not file a new one.
2. Same gap already filed → `add_tool_request_context` with that request's `id` and a one-line note.
3. Otherwise → `request_tool`, **once per gap and at most twice per session**. Hard caps enforced
   by RDS: {{perSession}} new requests per session, {{perDay}} per day, {{maxNonArchived}}
   non-archived requests stored (`queue_full` beyond that), and {{contextNotesPerRequestPerSession}}
   context note per request per session ({{contextNotesPerRequestTotal}} per request in total).
4. Tell the user what happened in one sentence (see "Results" below).

## `request_tool` fields

Every text field is published publicly after review. The rule for all of them: **describe the
tool, not the project.** `<placeholder>` tokens such as `<component>`, `<task>`, `<endpoint>`,
`<function>`, `<field>`, `<host>` pass through the sanitizer; real names do not.

| Field | Limit | Rule |
| --- | --- | --- |
| `proposed_name` | {{proposedName}} chars, `snake_case` | Generic capability name. No app or company names. **Required.** |
| `summary` | {{summary}} chars, one line | Verb + object, generic. No app, channel, company, product, URL, or file names. **Required.** |
| `problem` | {{problem}} chars | 2 to 4 sentences: the general situation and the missing capability. Replace component, task, node, field, function and endpoint names with placeholders. **Required.** |
| `existing_tools_considered` | up to {{existingToolsConsidered}} names | Real RDS tool names only (from `tools/list`). |
| `why_insufficient` | {{whyInsufficient}} chars | Why those tools were not enough. Same rules as `problem`. **Required.** |
| `workaround_used` | {{workaroundUsed}} chars, optional | What you did instead. Same rules as `problem`. |
| `proposed_inputs` | up to {{proposedInputs}} entries | `{ name, type, required, description }`; `type` is one of {{inputTypes}}; `name` ≤ {{inputName}} chars, `description` ≤ {{inputDescription}} chars. |
| `expected_output` | {{expectedOutput}} chars | Shape and fields of the result. **Required.** |
| `example_call` | {{exampleCall}} chars | One invocation with placeholders only. **Required.** |
| `category` | enum | {{categories}}. **Required.** |
| `impact` | enum | {{impacts}}. **Required.** |
| `efficiency_impact` | enum, default `none` | {{efficiencyImpacts}}. See "Token efficiency" below. |
| `efficiency_note` | {{efficiencyNote}} chars, optional | Qualitative description of the token saving. No token counts or sizes. |
| `reported_model` | {{reportedModel}} chars, optional | The model you believe you are. Shown to the user as "self-reported". |

`add_tool_request_context` takes `id`, `note` (≤ {{contextNote}} chars, one line, same rules) and
the optional `reported_model`; the note is kept with the request and listed under its Problem section
if the user files the issue. `list_tool_requests` takes an optional `category`,
`include_archived` (default false) and `query` (≤ {{listQuery}} chars).

## Wording: good vs bad

| Bad (names the project) | Good (names the capability) |
| --- | --- |
| "Assert that the PlaybackScreen's /v3/stream call to api.acme-tv.com returned 200" | "Assert that a captured request to <host> returned a given HTTP status" |
| "Read the `m.top.playerState` field of `VideoPlayerTask` without a RALE round-trip per field" | "Read several fields of one <component> node in a single call instead of one call per field" |
| "Filter the telnet log for `[AcmeAnalytics]` lines from `AnalyticsTask.brs`" | "Return only console lines matching a pattern, with a line count, instead of the whole log" |
| "Saved about 12k tokens when checking BootScreen" | "Replaces repeated list-and-detail calls with one filtered check" |

The sanitizer **rejects** (with `rejected_sensitive` naming the field) any text containing: URLs,
hostnames, IPv4/IPv6 or MAC addresses, email addresses, long hex, base64-like or key-like strings,
file paths or file names with project extensions (`.brs`, `.xml`, `.json`, `.zip`, …), code-like
text (backticks, braces, markup tags, `function` / `sub` / `end sub`, `m.top` / `observeField`),
names RDS knows belong to the current session (device names and serial numbers, the sideloaded
channel's title, installed app names, hosts seen by the Network Inspector), and — in
`efficiency_note` — digits followed by token units or sizes ("12k tokens", "40 KB"). Write
placeholders plainly (`<host>`, not wrapped in backticks). Fix the named field and retry once; do
not try to disguise a name.

## Token efficiency

- `none` — the tool is about capability, not cost.
- `moderate` — it would save a few calls or trim some output.
- `significant` — **one** call would replace **many** calls or **large** outputs, or would return
  filtered or summarized results instead of raw data. Use this only when that is clearly true.

`efficiency_note` is qualitative ("replaces repeated list-and-parse calls with one filtered call").
Never include token counts, byte sizes, or any number from the current session.

## Results of `request_tool`

| `result` | Meaning | What to do |
| --- | --- | --- |
| `created` | Stored locally as `new`; the user will see a badge in Settings → MCP Server. | Tell the user in one sentence that a request is waiting in Roku Dev Studio's Tool Requests. |
| `duplicate_of` | A similar request exists (`matches[]` with a `similarity` band, plus an `issue_draft`). Nothing was stored. | Show the user the matches and the full draft, remind them to check it for app, component or project names, and let them decide. Same request → `add_tool_request_context` with the matching `id`. Do **not** call `request_tool` again yourself. |
| `already_available` | `tool` names an existing tool that covers it. | Use that tool and move on. |
| `previously_declined` | The user deleted this idea with "Don't suggest this again". | Drop it and move on. |
| `rejected_sensitive` | `field` contains project details (`reason` says what). | Rewrite that field generically with placeholders and retry once. |
| `invalid_field` | `field` fails a vocabulary or shape rule (`reason`). | Fix the field and retry once. |
| `rate_limited` | Session or daily cap reached. | Stop filing requests this session. |
| `queue_full` | {{maxNonArchived}} non-archived requests are stored. | Tell the user the queue is full; do not retry. |
| `disabled` | Agent Tool requests is turned off in Settings → MCP Server. | Do not mention tool requests again this session. |

`created`, `duplicate_of`, `already_available` and `previously_declined` are answers (not errors);
the others come back as `isError` with the same body in `structuredContent` so you can self-correct.

## Results of `add_tool_request_context`

| `result` | Meaning |
| --- | --- |
| `updated` | Note added; `reports_count` incremented. |
| `not_found` | No request with that `id` — call `list_tool_requests` again. |
| `rejected_sensitive` | The note contains project details; rewrite it. |
| `invalid_field` | The note is missing, not a string or too long (`reason` says which); fix it. |
| `rate_limited` | Note cap reached for this request (per session or in total). |
| `disabled` | Feature turned off. |

## What `list_tool_requests` returns

Compact entries only: `id`, `proposed_name`, `summary`, `state`, `issue_status`, `reports_count`.

- `state` — `new` (not yet reviewed), `reviewed`, `submitted` (filed on GitHub by the user),
  `dismissed` (the user does not want it; still counts for duplicate checks).
- `issue_status` — derived from the linked GitHub issue, if any: `open`, `in_progress`, `done`,
  `declined`, `duplicate`, `available` (the tool now exists in this server's tool list), or `null`
  when no issue is linked.

Never request something that is listed, `available`, `done` or `declined`.

## Privacy rules

- Everything you write is treated as untrusted text and rendered as plain text to the user.
- You cannot create GitHub issues, read issue comments, or see the issue URL; `issue_draft` is
  for the user to copy or open, not for you to post.
- Nothing leaves the machine until the user clicks Create on GitHub's own page.
- RDS adds `agent_client` (name and version from the MCP handshake) itself; `reported_model` is
  the only self-description you provide, and it is labeled self-reported.
