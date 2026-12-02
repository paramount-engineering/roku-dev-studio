---
name: roku-dev-studio-network-inspector
description: Read the HTTP, HTTPS, DNS and TLS traffic a Roku app makes, captured by Roku Dev Studio's Network Inspector, through its MCP tools (network_inspector_status, network_inspector_analyze, network_inspector_list_events, network_inspector_get_event_detail, network_inspector_find, network_inspector_get_ca_info). Use to check which requests an app sent, what an API returned, why a call failed, where a token or value appears in traffic, or why HTTPS bodies are not visible.
license: MIT
---

# Roku Dev Studio Network Inspector

Revision 1 of this skill. If `get_skill` lists a higher revision for `roku-dev-studio-network-inspector`, or a tool named here is missing from the tool list, fetch the current copy with `get_skill({ name: "roku-dev-studio-network-inspector" })` and follow it instead. `npx skills update` refreshes the installed one.

## Overview

Roku Dev Studio captures a device's traffic while its Network Inspector is on — packet capture
on the hotspot it serves, and a local MITM proxy that decrypts HTTPS for a dev channel that
trusts its certificate. The MCP tools read that buffer. They are summary-first by design: orient
with a rollup, narrow to a list of ids, open the few events that matter, and search the full
content when the question is "which request contains X".

## When to Use

- which requests the app made on a screen, and in what order
- what an API returned, headers included, and whether it matched what the app showed
- a failing call: status, response body, timing
- where a session id, token or field value travels
- TLS handshakes present but no decrypted transactions

### When not to use

| Situation | Use instead |
|---|---|
| The device itself is unreachable | The `roku-dev-studio-device-loop` skill |
| The app crashed after the response arrived | The `roku-dev-studio-debugging` skill |
| How long a request took to render | The `roku-dev-studio-performance` skill |
| Testing the backend without a device | The backend's own tooling; this reads a Roku's traffic only |

Every skill named here is also one call away on the server: `get_skill({ name })`.

## Quick Reference

| Step | Call | Notes |
|---|---|---|
| Is capture on | `network_inspector_status {}` | **Always first.** `ready: false` → relay `notice` and `remediation`; `status.mitmActive` says whether HTTPS is decrypted |
| Orient | `network_inspector_analyze { ...filters }` | Counts by type and status class, top hosts with error counts, content types, largest responses |
| Narrow | `network_inspector_list_events { host, method, type, status, statusClass, contentType, errorsOnly, mitmOnly, limit }` | Summaries with an `id` each; arrays OR within a field, fields AND together |
| Open one | `network_inspector_get_event_detail { id }` | Headers and body, each side capped at `maxBodyChars` (default 4096) with `warnings` when cut |
| Search content | `network_inspector_find { query, scopes?, regex?, caseSensitive? }` | Across URL, request/response headers and bodies; results carry match counts per scope |
| HTTPS not decrypted | `network_inspector_get_ca_info {}` | The CA fingerprint and proxy address the dev channel must trust |

`device` is optional everywhere: omitted, reads cover every Roku on the hotspot (or the focused
relay device's capture). For a Roku reached through an RDS Relay location, pass the same `device`
to `network_inspector_get_event_detail` that you listed with — the id lives in that relay's buffer.

## Instructions

1. **Status first, every session.** Reads return nothing useful until `ready` is true. When it is
   false, the fix is on the user's side — turn the Network Inspector on for that device tab, grant
   capture permission, connect the Roku to the machine's hotspot — so relay `remediation` word for
   word and stop. Capture holds only what happened while it was on; ask the user to reproduce
   after enabling it.

2. **Rollup, list, detail — in that order.** `network_inspector_analyze` names the hosts and the
   error classes; `network_inspector_list_events` with those as filters gives ids; open two or
   three with `network_inspector_get_event_detail`. Never page through every event.

3. **Search instead of paging.** "Which request carried this token", "where did this error string
   come from", "which response has field X" is `network_inspector_find`, scoped with `scopes`
   (`url`, `reqHeaders`, `reqBody`, `respHeaders`, `respBody`) and `regex: true` when a pattern
   is needed. An over-long or dangerous pattern degrades to a literal search rather than failing.

4. **Full bodies on request only.** The default cap keeps context small; `includeFullBody: true`
   only when the truncated part is the part that matters, and only for one event at a time.

5. **Know what you can and cannot see.** With `mitmActive: false` you get DNS, TLS handshakes,
   TCP connections and plain HTTP — enough to prove a host was contacted and when, not what it
   said. For bodies, the sideloaded channel has to trust Roku Dev Studio's CA and use its proxy;
   `network_inspector_get_ca_info` returns both so you can guide the user. Production channels
   and system traffic stay opaque by design.

6. **Treat captured bodies as the user's data.** They can hold tokens, account details and
   personal data. Quote the fields the task needs and nothing more, and never copy credentials
   into a file, a commit or a tool request.

## Example

```text
network_inspector_status {}                                       -> ready: true, status.mitmActive: true
network_inspector_analyze { errorsOnly: true }                    -> api.example.com: 3 × 5xx
network_inspector_list_events { host: "api.example.com", statusClass: ["5xx"], limit: 20 }
network_inspector_get_event_detail { id: "<id from the list>" }   -> request headers, response body (capped)
network_inspector_find { query: "sessionExpired", scopes: ["respBody"] }
network_inspector_list_events { type: "tls-handshake", host: "cdn.example.com", limit: 5 }
```

## Common Mistakes

| Symptom | Cause | Fix |
|---|---|---|
| Every read is empty | Capture was off, or the Roku is not on the hotspot | `network_inspector_status`; follow `remediation`; reproduce afterwards |
| Only `tls-handshake` events for a host | HTTPS is not being decrypted | `network_inspector_get_ca_info`; the dev channel must trust the CA and use the proxy |
| `network_inspector_get_event_detail` returns 404 | A DNS/TLS/TCP event has no body, or a relay device's id was read without its `device` | Open `http-transaction` events; pass the same `device` you listed with |
| The body ends mid-JSON | The per-side cap | `includeFullBody: true` for that one event |
| Too many results to read | Listing without filters | Filter by `host`, `statusClass`, `contentType`, or search with `find` |
| A request you expect is missing | It happened before capture started, or from another device | Reproduce with capture on; check `deviceIp` in the response |
