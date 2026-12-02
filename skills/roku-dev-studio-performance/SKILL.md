---
name: roku-dev-studio-performance
description: Measure what a Roku app costs at runtime through Roku Dev Studio's MCP tools - device_performance_metrics for CPU, memory, FPS, SceneGraph node counts, registry, rendezvous, firmware beacons and BrightScript object counts per thread, the JS Heap / JS CPU / JS Allocations series and ts_debugger_heap_snapshot for TypeScript (RSG 2.0) apps, and the forwarded rk_perfetto_* tools when a project is linked. Use for jank, dropped frames, memory growth, leak triage, "what does this screen cost", or a before-and-after comparison of a change.
license: MIT
---

# Roku Dev Studio Performance

Revision 1 of this skill. If `get_skill` lists a higher revision for `roku-dev-studio-performance`, or a tool named here is missing from the tool list, fetch the current copy with `get_skill({ name: "roku-dev-studio-performance" })` and follow it instead. `npx skills update` refreshes the installed one.

## Overview

Roku Dev Studio's Device Performance view polls the device's `chanperf`, bitmap and
object-count endpoints while the sideloaded app is in the foreground and keeps a time series per
chart. `device_performance_metrics` returns that history as compact samples with a `legend`, so
one call covers a window instead of a stream of ECP queries. Measurement is a comparison: a
baseline window, an action, a second window of the same length.

## When to Use

- a screen or transition that janks or drops frames
- memory that grows with each visit to a screen, or a suspected leak
- too many SceneGraph nodes, a render thread waiting on Tasks (rendezvous)
- the cost of a change: before and after, same window
- a Hermes heap snapshot or a system trace for a TypeScript app

### When not to use

| Situation | Use instead |
|---|---|
| The app crashes or throws | The `roku-dev-studio-debugging` skill |
| A request is slow or failing | The `roku-dev-studio-network-inspector` skill |
| Which node is on screen | The `roku-dev-studio-ui-inspection` skill |
| Capturing a chart as part of a saved repro | A `devicePerformance` step in the `roku-dev-studio-action-scripts` skill |

Every skill named here is also one call away on the server: `get_skill({ name })`.

## Quick Reference

| Goal | Call | Notes |
|---|---|---|
| The default three | `device_performance_metrics { windowSec: 60 }` | `cpu`, `memory`, `objects` |
| Pick charts | `charts: ["cpu", "memory", "fps", "sgnodes", "registry", "rendezvous", "beacons", "objects"]` | Each appears per sample under its legend key (`c`, `m`, `f`, `g`, `r`, `v`, `o`) |
| TypeScript app charts | `charts: ["jsheap", "jscpu", "jsalloc"]` | Legend `h`, `j`, `a`; `jsFunctions` / `jsAllocFunctions` list the top functions over the window |
| Objects on one thread | `thread: "ui:Main"` or a Task node's name | `threads` in the response lists what exists (Roku OS 14.6+) |
| Longer history | `windowSec: 600`, `maxSamples: 300` | A window with more samples than `maxSamples` is evenly downsampled, never truncated |
| Hermes heap | `ts_debugger_heap_snapshot { collectGarbage: true }` | Needs `ts_debugger_attach`; writes a `.heapsnapshot` to Downloads and reports post-GC `gc.used` |
| System trace | `rk_perfetto_enable`, `rk_perfetto_start`, `rk_perfetto_stop` | Only while `probe_bridge` → `rkTools.enabled` and the device is linked to its project |

## Instructions

1. **Check the precondition in the response, not the error.** The tool never errors for a cold
   start: `devicePerformanceEnabled: false` with empty `samples` means Device Performance was not
   turned on for that device tab this session, or the sideloaded app is not in the foreground. Ask
   the user to turn it on in the Remote tab, launch the dev app, and give the window time to fill.
   `actualWindowSec` and `sampleCount` say how much history really existed.

2. **Measure as a pair.** Read a window, perform the action (`keypress`, `deep_link`,
   `launch_app`), read the same `windowSec` again. Report the deltas in the device's units (`units`
   in the response), not raw sample dumps.

3. **Pick the chart by the symptom.** Jank → `fps` with `cpu`. Growth across visits → `memory`
   over a long window, plus `objects` per thread to see which thread's count climbs. Many nodes →
   `sgnodes` and its `sgTop` (top node types right now). The render thread stalling → `rendezvous`
   (add `/sgrendezvous/track` through `ecp_post` only if the user wants tracking turned on).
   Launch timing → `beacons`. `cpuProcessSnapshot` is a single latest reading, not a series.

4. **TypeScript apps have a second heap.** `jsheap`, `jscpu` and `jsalloc` need an RSG 2.0 app and
   Settings → RSG 2.0 → Show JavaScript Charts. For leak triage take
   `ts_debugger_heap_snapshot { collectGarbage: true }` before and after the repetition and
   compare `gc.used`; the files open in Chrome DevTools → Memory for retainers.

5. **Repeat the action, not the measurement.** One visit proves nothing about a leak; five visits
   with `memory` or `gc.used` climbing each time does. Return to the same screen between runs so
   the baseline is comparable.

6. **Leave the device as you found it.** Detach a debugger you attached for a heap snapshot and
   stop a Perfetto trace you started; say where the trace or snapshot file landed.

## Example

```text
device_performance_metrics { charts: ["cpu", "memory", "fps"], windowSec: 30 }        -> baseline
deep_link { appId: "dev", contentId: "<id>", mediaType: "movie" }
device_performance_metrics { charts: ["cpu", "memory", "fps", "sgnodes"], windowSec: 30 }
device_performance_metrics { charts: ["objects"], thread: "ui:Main", windowSec: 120 }
ts_debugger_attach {}                                                                 (TypeScript app)
ts_debugger_heap_snapshot { collectGarbage: true }                                    -> gc.used, path
ts_debugger_detach {}
```

## Common Mistakes

| Symptom | Cause | Fix |
|---|---|---|
| `samples` is empty | Device Performance never turned on for this tab, or the dev app is in the background | Ask the user to enable it; `launch_app { appId: "dev" }`; wait, then read |
| JS charts are missing | Not a TypeScript app, or the JavaScript charts setting is off | Check `rsg2`; the user enables Show JavaScript Charts |
| `threads` is empty | Roku OS older than 14.6 | Read `objects` for the whole app |
| `threadFilter.matched` is false | A thread name that does not exist, or two Tasks share it | Use a name from `threads`, or its hex id |
| Numbers jump between reads | Different windows or different foreground app | Same `windowSec`, same screen, same thread |
| `rk_perfetto_*` is not listed | The rk tools setting is off, or the device is not linked | `probe_bridge` → `rkTools`; the user turns it on and links the project |
