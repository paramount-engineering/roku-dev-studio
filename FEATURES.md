# Features

[← Back to README](README.md)

<a id="remote-control"></a>

### 🎮 Remote Control
- **Full D-Pad Control:** Navigate menus, select items, go back/home
- **Media Controls:** Play, pause, rewind, fast-forward, volume control
- **Optional Keyboard Remote:** Enable in **Settings → General → Roku Remote - Use Keyboard** (off by default); then arrow keys, Enter, Backspace, Escape, Space, etc. work as the remote on the **Remote** tab (with or without Device Performance showing) or **Dev App** tab for the open device, not in other UI.
- **Visual Remote Interface:** On-screen remote with all buttons
- **Works Locally & Remotely:** Control devices on local network or via remote server
- **Floating Remote:** A draggable mini remote you can pop open on any tab that doesn't already show a full remote (e.g. Query, App Connector), so D-pad control stays one click away while you work elsewhere
![Remote](docs/images/REMOTE.png)

<a id="device-performance"></a>

### 📊 Device Performance (Remote Section)
- **Live charts:** On **Remote**, turn on **Show Device Performance** for live chart cards with **CPU** (**CPU %** or a per-**Process** table), **memory** with a **System / Graphics** mode switch (system usage vs texture memory) plus a **View Graphics Bitmaps** (`r2d2`) modal, and **object** charts (count or memory view where available).
- **Chart history:** Every chart keeps a rolling time series (length set in Settings); the CPU **Process** view is built from successive `proc-stat` snapshots (Roku OS 15.2+).
- **Export Chart Data:** Per-chart export as **CSV**, **JSON** (the full retained series, not just the latest sample), or an **image**.
- **Chart Info:** Per-chart modal explaining what each series measures and where the data comes from.
- **When it applies:** Charts reflect the running app when the device has **Developer Mode** on and your **sideloaded dev channel** is in the foreground.
- **Settings → Device Performance:** Tune chart **sample interval** and **history** window; optional **Remember Device Performance** restores whether it was on **per device** between sessions.
- **Action Scripts:** Add **Device Performance** steps to capture chart cards into run results (for example PNGs included when you export results to PDF).
- **RSG 2.0 (TypeScript) charts:** **JS Heap** (used, retained after GC, garbage band, GC marks, a Collect Garbage button and heap snapshot), **JS CPU** (busy / native / host shares over time, Top 10 functions by self time) and **JS Allocations** (live objects, bytes allocated per poll, Top 10 allocating functions). They sample on the **TypeScript Heap Poll** cadence through the same Hermes inspector session the TypeScript debugger uses, appear only while an RSG 2.0 app is in front, and carry an **RSG 2.0** tag in Configure Device Performance. Exposed to agents via `device_performance_metrics` (`jsheap`, `jscpu`, `jsalloc`) and to Action Scripts.

![Device Performance tour — hover tooltip, Chart Info modal, Count/Memory switch and thread filter on BrightScript Objects, then Frame Rate, Registry, Rendezvous and App Beacons](docs/images/DEVICE_PERFORMANCE.gif)

<a id="device-discovery"></a>

### 🔍 Device Discovery
- **Automatic SSDP Discovery:** Automatically finds Roku devices on your local network
- **Subnet Scanning:** Fallback discovery method when SSDP multicast is unavailable
- **Remote Device Discovery:** Discover devices on remote networks via server bridge
- **Real-time Updates:** Devices appear as they're discovered
- **Device Announcements (mDNS):** With **Settings → Timing & Network → Automatic Scans → Listen for Device Announcements** on, a Roku that announces itself on the local network appears in the sidebar without a scan, with a toast naming it
- **Local Network Access Blocked:** When the operating system or a firewall refuses the app's LAN traffic (empty scans, every known device offline while it answers in a browser), the sidebar pins a card that says so and opens the relevant system setting
- **Device Info:** Click a tab's device image for the hardware photo, model, OS version and build, the **Developer Password** (kept in sync with the Dev App tab), the Sideload Relay toggle and the full device-info table

![Sidebar scan — Scanning…, the Roku devices appear as they are discovered, then Connect opens the device tab](docs/images/DEVICE_DISCOVERY.gif)

![Device Info modal — the Developer Password row mirrors the Dev App tab](docs/images/DEVICE_INFO.gif)

<a id="app-launcher"></a>

### 📱 App Launcher & Management
- **Installed Apps Browser:** View and launch all apps installed on the device
- **App Icons:** Display actual app icons loaded from the device in a grid layout
- **Custom App Launch:** Launch any app by entering App ID
- **Deep-Linking:** Launch apps with specific content (movies, shows, channels)
- **HDMI Inputs:** Switch to HDMI inputs on TV devices
- **Remote Launch:** Launch apps on remote devices via server
![Apps](docs/images/APPS.png)

<a id="device-queries"></a>

### 🔬 Device Queries
- **App UI Tree:** **SceneGraph → App UI Tree** runs ECP `/query/app-ui` and shows the rendered SceneGraph tree of the foreground app (node type, name, text, bounds, focus, visibility) as a foldable tree with a Tree / XML switch — BrightScript and TypeScript apps alike, no App Connector needed
- **Device Info:** Get device name, model, serial, software version, network info
- **All Apps:** List all installed apps with details
- **Active App:** Get currently running app information
- **Media Player:** Query current media playback status
- **SceneGraph Nodes:** Query all nodes or root nodes
- **SG Rendezvous:** Get SceneGraph events and track/untrack
- **FW Beacons:** Query firmware beacons
- **Console commands (port 8080):** The ECP Reference dropdown lists every 8080 console command (Plugins, Memory, Loaded Textures, FPS Display, Log Rendezvous, SG Perf, …) and runs it over the device's console; **Clear Launch Caches** (before a cold-launch measurement) and the **BS Profiler** Resume / Status / Pause actions have rows of their own in the quick-access list. A command that prints nothing is reported as sent
- **Command History:** View and re-run previous commands
- **Custom Queries:** Run any custom ECP query endpoint
![Queries](docs/images/QUERIES.png)

<a id="dev-app-management"></a>

### ⚡ Dev App Management
- **Remote Sideloading:** Upload and install dev channels to local or remote devices
- **Auto Screenshot:** Automatically capture screenshots after keypresses, text input, and Dev App Launch (when enabled)
- **Launch Dev App:** Launch sideloaded dev channel with one click
- **Delete Sideload:** Remove sideloaded channel remotely
- **Dev App Status:** View currently sideloaded app information
- **Progress Tracking:** Real-time upload progress for sideloading
- **Developer Password:** Verify once per device; the **Auth** badge shows the state, a failure's full text sits in its tooltip and a toast, and **Remember** keeps the password for that device
- **Auto Connect:** **8085** connects the Console (8085) on Install and Launch; **BRS** installs with the debug protocol (8081) enabled and attaches the BrightScript Debugger; **TS** (shown for RSG 2.0 packages) installs with the TypeScript debugger wait (`inspect`) so the TypeScript Debugger attaches on every launch
- **RSG 2.0 (TypeScript) apps:** An `RSG 2.0` chip beside the installed app marks a TypeScript package — read from the zip's manifest at install, or learned the first time the running app answers on the Hermes inspector port. Picking a Hermes bytecode (`.hbc`) package warns before the device refuses it. Installing a zip from inside its SDK project (next to `roku-config.ts`), or from beside a project folder with the same name or app title, binds that project's source maps to the device for decoded crashes and `.tsx` breakpoints (Settings → RSG 2.0 → **Detect Project Folders automatically**; **Link Project Folders** above it turns project links off altogether and forgets them), and a reinstall keeps a link you made by hand; for an app installed by `rk deploy` or by an agent, **Link Project Folder…** on the Dev App tab lets you pick the folder yourself and adds **Rebuild & Install**
![Verifying the developer password: error badge and toast, then Authenticated, with the Remember tooltip](docs/images/DEV_APP_AUTH.gif)

<a id="application-packager"></a>

### 📦 Application Packager
- **One window for signing:** **File → Application Packager** (`Ctrl/Cmd+Shift+K`), or the key button in the Dev App card header, wraps Roku's packaging pages: pick a device, see its signing key (Developer ID) and the app in its dev slot, and sign that app into a `.pkg`
- **Create Package:** The **File Name** starts as `<App Name>_<version>.pkg` and can be edited; the package lands in the folder you choose (Downloads by default) and a second run never overwrites. The Activity log keeps every step, with **Show in Folder** on the saved file
- **Signing password, remembered per key:** Enter it once; the save toggle beside the field remembers it for that Developer ID alongside your other saved passwords, so a device keeps its password across sessions and reinstalls
- **Rekey from .pkg…:** Replace the device's key with the one inside a package you signed elsewhere — the window asks for that package's signing password, and on success the password fills the field
- **Generate New Key:** Runs `genkey` on the device after a confirmation that says what it replaces. Roku prints the password exactly once; the Activity line offers **Copy** and **Remember**, and Remember also turns the field's save toggle on
- **Privacy Mode** masks Developer IDs and file paths in this window the way IPs and serials are masked elsewhere. Works for devices on this LAN, through an RDS Relay location (relay server with the developer-web proxy) and in the Roku Cloud Emulator
![Application Packager — key badge, Create Package with Show in Folder, Rekey from .pkg and the Generate New Key confirmation](docs/images/PACKAGER.gif)

<a id="try-demo-app"></a>

### 🎬 Try Demo App
- **No channel of your own required:** Sideload the bundled **Roku Dev Studio Showcase** channel to any Roku in Developer Mode. It exercises Remote Control, App Connector (real two-way function calls), Network Inspector traffic, Console Monitor findings, and MCP/AI-agent control, so you can explore RDS without building a channel of your own
- **One-click sideload:** Enable **Show Try Demo App Button** in **Settings → General** to add a title-bar button; pick a developer-mode device in the picker and RDS packages, sideloads, and launches it
- **Guided callouts:** A post-launch tips list points you at the exact App Connector functions (`PlayContentById`, `SetProxy`, `TriggerConsoleFinding`, and more) that light up each feature
- **Two demos:** **Showcase** (BrightScript) and **Showcase TS** — the same channel with a TypeScript (RSG 2.0) detail pane, `TriggerTsCrash` (a decodable TypeScript crash), `AllocateHeap` (moves the JS heap meter) and `GetTsState` / `showcase.state()` for the TypeScript Debugger's eval prompt. Roku OS 16 selects Showcase TS by default; older devices get the TypeScript card disabled with the reason

![Try Demo App — pick a device and the Showcase channel is packaged, sideloaded and launched](docs/images/TRY_DEMO_APP.gif)

<a id="sideload-relay"></a>

### 📡 Sideload Relay
- **One build → many devices:** With the relay on, Roku Dev Studio advertises itself as a Roku over SSDP; point your IDE (VS Code BrightScript / Eclipse / roku-deploy) or a browser at this machine, upload once, and RDS fans the build out (install → launch → console) to every targeted device — local or at a remote location
- **Enable in Settings → Sideload Relay** (off by default): set a **Relay Dev Password** (how your IDE authenticates to RDS) and pick targets in **Setup Devices**
- **Browser upload page:** A themed drag-and-drop `.zip` uploader is served at the relay address for sideloads without an IDE
- **Auto-connect:** Every target's device tab and Console open at the start of the run, and the console connects *before* the install — so a failed install is still visible, and the Console is already listening when the channel compiles; the debugger still attaches after install. Live fan-out progress streams on telnet `8085`
- **Source approval:** A sideload from another machine prompts for allow / deny on the RDS host; remote browser uploads also require the Relay Dev Password
![Sideload Relay — Settings panel and Setup Devices modal, then one upload opens the target tab and streams the install in the Console](docs/images/SIDELOAD_RELAY.gif)

<a id="console-debugging"></a>

### 💻 Console & Debugging
- **Telnet Console Access:** Direct access to Roku console logs (port 8085)
- **Remote Console:** Access console logs on remote devices via server
- **Real-time Output:** See console log output in real-time
- **System Commands:** Execute system commands via telnet (port 8080)
- **Log Export:** Save console logs to file
- **Find, Filter, Exclude:** The find bar's **Find** highlights matches, **Filter** keeps only matching lines, **Exclude** hides them; **Mark Log** drops a numbered, timed divider into the stream
![Console](docs/images/TELNET_CONSOLE.png)

<a id="port-terminal"></a>

### 🪟 Ports Window
- **Standalone per-device window:** Open it from the Console card header (**Open Ports Window**); one tab per port
- **Built-in tabs:** **8080** SceneGraph console (`plugins`, `free`, `sgnodes`, `fps_display`, …), **8087** screensaver console, **8081** debug protocol — debugger controls with a live trace of the protocol traffic — and, while a TypeScript (RSG 2.0) app is running, **9999 TypeScript Debugger** (below)
- **Custom Port:** Open any other port as a text console (Cloud Emulator devices tunnel `9999` and `49152–65535`)
- **The window holds the socket:** One-shot consumers in the main window (Query tab, Action Scripts, Toggle FPS) reuse the port it has open instead of dialing their own; everything is released when the window closes

![Ports window opened from the Console tab — pick SceneGraph Console 8080, then run plugins, free and sgnodes roots with their output](docs/images/PORTS_WINDOW.gif)


<a id="console-monitor"></a>

### 🩺 Console Monitor
- **Grouped issue modal:** Shows the matching findings in tabs by category, like the screenshot: Type/Runtime, SceneGraph/Component, JSON, and Other, with per-group counts at a glance
- **Automatic BrightScript issue detection:** Scans console output for recognized crash / error patterns and expands each issue into **What / Cause / Fix** guidance plus occurrence lines
- **Crashes & Issues:** Crashes show severity and full backtrace with a **Copy Crash + Backtrace** action; clicking an issue or an occurrence row jumps straight to the matching line in the log
- **Works live and on saved logs:** Available from both the Console tab and the Log File Viewer via the **Monitor** button
- **TypeScript / Hermes:** Recognizes what an RSG 2.0 app prints — the Hermes bytecode refusal, the TypeScript debugger wait / timeout / connected lines, `Error in TS component`, and uncaught TypeScript exceptions (a crash card with the build's source-map SHA; frames decode to `.tsx` lines when the device's project is known)
- **Launch & performance beacons:** A **Performance** section pairs Roku's `[beacon.signal]` Initiate / Complete lines into durations for App Compile, App Launch, Dialog Launch, EPG Launch, Video Start, Live Start, Channel Change, and Channel Exit — flagging an EPG launch beyond the 5 s certification window

![Console Monitor — the modal groups a crash with its backtrace, launch and video-start beacon timings, category counts and recognized BrightScript issues; expanding one shows What / Cause / Fix and clicking an occurrence jumps to that console line](docs/images/CONSOLE_MONITOR.gif)

| ![Console Monitor — grouped issues by category with per-group counts](docs/images/CONSOLE_MONITOR.png) |
| ![Console Monitor — expanded issue with What / Cause / Fix guidance and occurrences](docs/images/CONSOLE_MONITOR_ISSUE_DETAIL.png) | ![Console Monitor — clicking an occurrence jumps straight to that line in the log](docs/images/CONSOLE_MONITOR_JUMP_TO_LOG.png) |

<a id="brightscript-debugger"></a>

### 🐞 BrightScript Debugger
- **Socket debug protocol (port `8081`):** Tick the per-device **Enable Debugger** checkbox (Dev App tab / Fiddle) and RDS sideloads with the protocol turned on; while the flag is on it also attaches automatically whenever the running channel reports it is waiting for a debugger — on local, lab-server and Cloud Emulator devices alike
- **Execution control:** Attach / Detach, Continue, Pause, Step Over / In / Out, and Restart (re-sideload with debugging + reattach)
- **Breakpoints:** Add / edit / remove, including conditional breakpoints (Roku OS 11.5+), a skip count (break only after N hits — the device's ignore count) and **logpoints** (a message with `{expr}` values prints in the halted frame and the app continues); `STOP`s already in the channel are discovered automatically
- **Exception breakpoints:** **Caught** / **Uncaught** toggles in the Breakpoints header break where an exception is thrown — even inside a `try/catch` — remembered per device and re-armed on every attach (Roku OS 14.1+, debug protocol 3.3); agents get `debugger_set_exception_breakpoints`
- **Threads & Call Stack, Variables, Watch:** Inspect the call stack and live variables at a stop, and track watch expressions across stops
- **Lives in the Telnet Console sidebar:** Toggle the debug sidebar from the Console tab (the **BRS** tab; a **TS** tab joins it for RSG 2.0 apps); works on local and remote devices (server-capability-gated)

![BrightScript debugger in the Console sidebar — Pause shows Threads & Call Stack and Variables, a watch expression and a breakpoint are added, the REPL evaluates an expression, Step Over and Continue run, a remote key hits the breakpoint in onKeyEvent, then Detach](docs/images/DEBUGGER.gif)


<a id="typescript-debugger"></a>

### 🟦 TypeScript Debugger (RSG 2.0)
- **Hermes inspector over CDP (port `9999`):** Ports Window → **TypeScript Debugger** attaches to the TypeScript app in the foreground; the single-client port means attaching displaces an IDE's session (and the UI says so when another client takes it back)
- **Runtime tabs in the Console sidebar:** The Console's debug sidebar opens on **BRS** (8081) and, for an RSG 2.0 dev app, **TS** (9999) tabs — each with its enable switch (the same knob as Dev App → Auto Connect), its state, and its own controls. When the runtime you are not viewing halts, its tab pulses and a toast jumps to it; the eval bar under the console follows the tab that is showing
- **Console, exceptions, eval:** `console.*` output and uncaught exceptions since attach, plus an eval prompt in the app's global scope (`showcase.state()`, `HermesInternal.getRuntimeProperties()`)
- **Pause / Resume / Step, Call Stack, JS Heap:** Paused frames show the developer's `.tsx:line` when RDS knows the package's project (compiled position in the tooltip); the heap meter polls every 2 s by default (Settings → Timing & Network → TypeScript Heap Poll); **Save Heap Snapshot** writes a `.heapsnapshot` to Downloads for Chrome DevTools → Memory (also `ts_debugger_heap_snapshot`)
- **Breakpoints by `.tsx` line:** `src/components/sun.tsx:31` maps through the project's source map to the compiled position; breakpoints re-arm on every attach
- **Auto-attach:** With Auto Connect → TS on, RDS installs and launches the app with `inspect` and attaches the TypeScript Debugger itself as soon as the inspector answers — after a Dev App or Try Demo App install and on every Launch from RDS, no console connection required. An app launched elsewhere (ECP, the Roku remote, an IDE) is picked up when the dev-app poll sees its inspector, and the console's wait line still triggers an attach — the TypeScript analog of the 8081 flow
- **Agents:** `ts_debugger_*` MCP tools (attach, status, evaluate, console, errors, pause, continue, step, detach) and `decode_stack_trace` for pasted Hermes stacks

<a id="app-connector"></a>

### 🔌 App Connector (using RALE)
- **Expand nested values:** `{object}` fields and child nodes in a response expand in place, fetched from the device on click, and **Refresh Node** re-runs the last lookup; agents get the same through `rale_get_node_by_id` with `expand` / `expandDepth`
- **RALE Connection:** Connect to TrackerTask in your dev app (default port `49200`)
- **Function Discovery:** Auto-discover everything `GetExternalControlFunctions` exposes in your scene
- **Remote Execution:** Execute any BrightScript function with parameters; positional `functionParams` array
- **Return Values:** Get function return values in real-time
- **Update Node:** After **Get Node by ID**, open the *Update Node* modal to `selectNode`, `setField`, or `removeField` on the matched node
- **RALE built-ins:** Node lookup (`getNodeById`, `getNodeByName`) plus a full **registry editor** — get all sections, add / update section, remove section, set / edit / remove section key, clear all
- **Integration Guide modal:** In-app TrackerTask tutorial with BrightScript snippets, supported parameter types, and a *Save TrackerTask.xml* button
- **Remote Function Calls:** Works on local and remote devices via server

![App Connector — Connect discovers the Showcase's functions, then PlayContentById, GetPlaybackState, SetPlaybackState and GetMemoryInfo run with their return values in the Response panel; Get Node by ID returns the playerTitle Label, its font {object} value expands in place on click and Refresh Node collapses it again](docs/images/APP_CONNECTOR.gif)

![App Connector tab — Get Node by ID response with the font value expanded in place](docs/images/APP_CONNECTOR.png)
![Integration Guide modal — TrackerTask tutorial with BrightScript snippets and Save TrackerTask.xml](docs/images/INTEGRATION_GUIDE_MODAL.png)

<a id="network-inspector"></a>

### 🕵️ Network Inspector
- **MITM proxy:** A local proxy decrypts your dev channel's HTTPS so you can inspect full request / response headers and bodies — enable it in **Settings → Network Inspector** and point your channel at the proxy address shown
- **Hotspot capture (optional):** Records SNI / DNS metadata for all device traffic via OS packet capture (macOS BPF, Windows Npcap)
- **Session list & filters:** Filter by `host:`, `method:`, `status:`, `type:`, `kind:`, `path:` (comma = OR), group by host, and jump to errors
- **Inspect & export:** View request / response overview, headers, and bodies (JSON / XML / raw); copy a body or export as **cURL** / **HAR**; save captured packets as **.pcap**
- **Traffic rules:** Block all proxied traffic, throttle bandwidth / latency (device-wide or per host), and set per-host / path **Block** / **Reset** / **Mock** responses
- Available for locally connected devices; engine lives in [`roku-dev-studio-network-inspector`](packages/roku-dev-studio-network-inspector/)

![Network Inspector — the Showcase channel's HTTPS traffic captured through the MITM proxy: event list, Request overview with the decrypted-TLS note, Response headers and the timing bar](docs/images/NETWORK_INSPECTOR.png)

![Network Inspector — a captured JSON response body, pretty-printed with in-body search](docs/images/NETWORK_INSPECTOR_BODY.png)

![Network Inspector — Find in Traffic modal searching URLs, bodies and headers across every captured request](docs/images/NETWORK_INSPECTOR_FIND.png)


<a id="network-session-viewer"></a>

### 💾 Network Session Viewer
- **Open a saved capture:** *File → Open Network Session* (`Ctrl/Cmd+Shift+N`) loads a `.rds-network-inspector.json` bundle, a HAR 1.2 file, or a `.pcap`
- **Same UI, read-only:** Browses the session with the identical two-pane list / detail view as the live Network Inspector tab — filters, Find, and export all work the same way

<a id="action-scripts"></a>

### 📜 Action Scripts
- **Console presets:** The Device Query step's dropdown has a **Console (port 8080)** group — Plugins, Memory, Loaded Textures, Clear Launch Caches, FPS Display, Log Rendezvous, SG Perf and the BS Profiler actions — stored as `{ "type": "query", "endpoint": "telnet:<command>" }`; `validate_script` and the MCP `ecp_query` accept exactly that list
- **App UI Node condition:** Wait and If steps can watch one attribute of a node in ECP `/query/app-ui` (`exists`, `visible`, `focused`, `text`, `bounds`, …) by node name and/or type — works for BrightScript and TypeScript apps without an App Connector
- **Script Builder:** Create scripted sequences with keypresses, send-text, ECP query / POST, launch, sideload, delete-sideload, screenshots, App Connector Function calls, RALE commands, Device Performance chart capture, and waits
- **Variables (script v2):** *Set Variable* step or `assignToVar` on Device Query / App Function / RALE Command stores values; reference them as `${name}` in later step fields
- **Conditionals (script v2):** *If / Else if / Else* branches sourced from `media-player` state, the active app, a RALE node field, or a stored variable; branches can nest
- **Wait conditions:** Fixed `delayMs`, or wait until a condition becomes true — `media-player` state, or `rale-node-field` polling `getNodeById` with operators (`equals`, `contains`, `matches`, `hasAnyValue`, …) plus optional `timeoutMs` / `pollIntervalMs`
- **Per-step help:** Context-aware help modal for every action type
- **Script Executor:** Import / paste / validate, run with pause / resume / stop, per-step skip, drag-drop reorder, inline screenshots in results
- **PDF export:** Run results — including screenshots and Device Performance chart cards — exportable as PDF
- **Headless / CLI:** Same scripts run from the terminal via [`rds script run`](packages/roku-dev-studio-api/README.md#cli-rds)
- **Standalone window:** *File → View and Manage Action Scripts* (`Ctrl/Cmd+Shift+A`) opens the Builder over your saved-scripts library independent of any connected device — pick a script, edit steps / JSON, Save / Duplicate / Delete, or push it into the main window's Builder
![Action Scripts Builder](docs/images/ACTION-SCRIPTS_BUILDER.png)
![Action Scripts Executor — run results with step outcomes and captured charts](docs/images/ACTION-SCRIPTS_EXECUTOR.png)

![Executor running a script: launch, keypress, wait for playback, screenshot, query, Device Performance capture, then scrolling through every result](docs/images/ACTION-SCRIPTS_RUN.gif)

<a id="ai-agents-mcp-server"></a>

### 🤖 AI Agents (MCP Server)
- **Model Context Protocol:** Bundled `roku-dev-studio-mcp` server lets **Cursor**, **Claude Desktop**, and **VS Code** drive a real Roku through this app while it's open
- **Settings → MCP Server:** Toggle a client to add or remove its `roku-dev-studio` MCP entry; other entries in that client's MCP config are left untouched. **View MCP Tools** opens a reference modal listing every exposed tool grouped by capability area
- **Two surfaces:** Direct device ops for one-shot actions (`keypress`, `launch_app`, `screenshot`, `app_function`, `rale_command`, `telnet_connect` / `get_telnet_log` / `telnet_disconnect`, `network_inspector_find` for full-content search across captured requests / responses, `device_performance_metrics` for time-sliced CPU / memory / object series with chart selection, time window and downsampling, …) plus **Action Scripts** for multi-step / conditional flows that drop into the Builder for human review
- **Roku SDK tools:** With **Settings → RSG 2.0 → Let AI Agents Use rk MCP Tools** on and a device linked to its TypeScript project folder, agents also get that project's `rk` tools (`rk_build_app`, `rk_deploy_app`, `rk_package`, `rk_perfetto_*`, …) through the same `roku-dev-studio` server — Roku Dev Studio runs the project's own `rk mcp` against the selected device and forwards the calls
- **Toasts on agent actions:** Destructive ops surface a non-blocking toast in the app so you always see what the agent did
- **Passwords stay local:** Sideload / screenshot / delete-sideload / `create_package` reuse the password the device panel remembered — the agent never sends one
- **`create_package`:** Signs the sideloaded app into a `.pkg` with the signing password you saved in the Application Packager (never an argument), into the Packager's folder (never an agent-chosen path); without a key, an app or a saved password it answers with a code the agent can relay. `ecp_query` also accepts the 8080 console presets (`telnet:plugins`, `telnet:logrendezvous on`, `telnet:clear_launch_caches`, …) from the same allowlist Action Scripts validate against
- **Agent Tool Requests:** An agent can propose a new tool that would make its work faster or more efficient (`request_tool`, after checking `list_tool_requests`; `add_tool_request_context` adds a note to an existing request, listed under Problem when the issue is filed). Requests are sanitized (URLs, hosts, IDs, file names, code, and names from the current session are rejected in favour of placeholders like `<component>`), deduplicated and stored locally — nothing leaves the machine. Review them in **Settings → MCP Server → View Requests**: edit, archive, dismiss, delete, merge, search / filter / sort, and **Submit** as a prefilled issue you create yourself in the browser; **Link Issue** then tracks its status (Open / In Progress / Done / Declined / Duplicate / Available) with no GitHub credentials. On by default; the toggle in the same row turns it off
- See **[`packages/roku-dev-studio-mcp/README.md`](packages/roku-dev-studio-mcp/README.md)** for the tool catalog, bridge protocol, and design notes

![Settings → MCP Server — View MCP Tools reference and the Manual Setup modal](docs/images/MCP_TOOLS.gif)
![Settings → MCP Server — Agent Tool Requests queue, detail pane and Submit sheet](docs/images/AGENT_TOOL_REQUESTS.gif)

Each row is one supported host (Cursor, Claude Desktop, VS Code, Visual Studio Code Insiders, VSCodium, ChatGPT Desktop, Windsurf). Toggling a row writes / removes only the `roku-dev-studio` entry in that client's MCP config — other entries in the same file are left untouched. **Open Config File** opens the rendered JSON for inspection. Hosts that aren't installed are disabled with an inline hint. A final **Agent Tool Requests** row holds that feature's on/off toggle and the **View Requests** button, with a badge for unreviewed requests.

<a id="brightscript-fiddle"></a>

### 🧪 BrightScript Fiddle
- **Open Fiddle:** *File → Open Fiddle* (`Ctrl/Cmd+Shift+B`) or the *Open Fiddle* button on the Query tab
- **Monaco + brighterscript:** BrightScript editor with live linting; the Run button is disabled while errors are present
- **One-click run:** Wraps your snippet into a minimal SceneGraph channel ([`roku-components/fiddle/`](roku-components/README.md#fiddle)), sideloads it on the selected device, and streams the BrightScript debug console (`8085`) into the Fiddle window
- **Auto-cleanup:** Stop / window close removes the Fiddle channel from the device

| Fiddle window (desktop) |
|:---:|
| ![BrightScript Fiddle window — Monaco editor + live debug console](docs/images/BRIGHTSCRIPT_FIDDLE.png) |
| **Same snippet running on the Roku** |
| ![Fiddle channel on the Roku — source mirrored on screen, hint footer reports run state](docs/images/BRIGHTSCRIPT_FIDDLE_ON_TV.png) |

<a id="log-file-viewer"></a>

### 📂 Log File Viewer
- **Open saved logs:** *File → Open Log File* (`Ctrl/Cmd+Shift+O`) opens a dedicated window with the same find / structured-log / URL-detection chrome as the live Console tab — handy for triaging logs from a previous session or a teammate

<a id="static-channel-analysis"></a>

### 📋 Static Channel Analysis
- **Wraps Roku's own `sca-cmd`:** Runs Roku's static-analysis CLI against a packaged channel — RDS downloads the tool at runtime and checks for updates, never ships it
- **Filters:** Severity (Info / Warning / Error) and category (Manifest, Deprecated APIs / Components, RAF, Channel Store, Authentication, Billing, Deep Linking, Analytics, Performance, Monitoring, …)
- **Results table:** Cert Requirements chips link straight to the relevant section of Roku's certification / ad-requirements / Roku Pay docs; Documentation links open Roku's API reference for the flagged method
- **Terminal + Table tabs:** Live raw tool output alongside a structured, filterable results table; View JSON / Save the full report
- **Requires Java 21+:** RDS detects your Java install and reports version compatibility before running
- *File → Static Channel Analysis* (`Ctrl/Cmd+Shift+S`)

![Static Channel Analysis — choose the channel zip, Analyze, terminal output, then the Results table with an expanded finding and its certification requirement](docs/images/STATIC_ANALYSIS.gif)


<a id="rds-cli"></a>

### 🛠 `rds` CLI (terminal)
- Ships with [`roku-dev-studio-api`](packages/roku-dev-studio-api/README.md#cli-rds): `rds discover`, `rds device info`, `rds keypress`, `rds launch`, `rds ecp query`, `rds sideload`, `rds screenshot`, `rds script validate / run`, `rds rale repl`, `rds appconnector connect` — works direct over LAN or against a `--relay` server URL.

<a id="remote-server-support"></a>

### 🌐 Remote Server Support
- **Internet Bridge:** Control Roku devices over the internet via remote server
- **Full ECP Proxy:** Complete ECP protocol implementation through server
- **Device Discovery:** Automatically discovers all Roku devices on remote network
- **All Features Supported:** Remote control, queries, sideloading, console, and RALE work remotely
- **Swagger API:** Interactive API documentation for remote server
- **Two kinds of location:** **Add Location** offers two tabs — **RDS Relay** (a relay server address) and **RCE** (a Roku Cloud Emulator account + Personal Access Token)
- **Roku Cloud Emulator devices:** List as shutdown / pending / running and must be started (**Start**, with optional snapshot / firmware / Max Run Time options) before ECP, sideload or console respond
- **Forget it on App Quit/Close:** A location added with the box ticked is dropped when the app quits and again at next startup (crash safety), along with its RCE token and any Sideload Relay targets pointing at it; its device tabs are never remembered for auto-connect
![Remote server Swagger UI at /api-docs](docs/images/REMOTE_SERVER_SWAGGER.png)

Setup instructions (running the relay server, opening the port, connecting from the desktop app) live in the **[remote server package README](packages/roku-dev-studio-remote-server/README.md)**.

<a id="settings"></a>

### ⚙️ Settings
Open with `Ctrl/Cmd+,` (or *Roku Dev Studio → Settings* on macOS, *File → Settings* on Windows / Linux). Seven sections:

- **General:** Developer Mode, Privacy Mode (mask IPs / serials), Debug Logging to file, Roku Remote - Use Keyboard, Auto Connect to Devices, Auto Hide SideBar, Language, Show Try Demo App Button, Show Crash Reports
- **Action Scripts:** Default folder for run artifacts (screenshots, exported PDFs)
- **Device Performance:** Chart sample interval, chart history window, *Remember Device Performance* per device
- **Timing & Network:** Connection / query / telnet timeouts and other knobs (with *Reset to Defaults*)
- **Network Inspector:** Enable the local MITM proxy and hotspot packet capture, with per-platform capture setup
- **Sideload Relay:** Advertise RDS as a Roku and fan one sideload out to many devices; set the Relay Dev Password and target devices (off by default)
- **RSG 2.0 (Beta):** **Enable TypeScript Debugger**, **Show JavaScript Charts in Device Performance**, **TypeScript Heap Poll**, **Link Project Folders** (off forgets every link and disables the next two), **Detect Project Folders automatically**, and **Let AI Agents Use rk MCP Tools** (forwards a linked project's Roku SDK `rk_*` tools to agents; off by default)
- **MCP Server:** Toggle `roku-dev-studio` in your AI client(s); **Agent Tool Requests** on/off and **View Requests** — see [AI Agents (MCP Server)](#ai-agents-mcp-server) above for the screenshot

| General | Action Scripts |
|:---:|:---:|
| ![Settings → General](docs/images/SETTINGS_GENERAL.png) | ![Settings → Action Scripts](docs/images/SETTINGS_ACTION_SCRIPTS.png) |
| **Device Performance** | **Timing & Network** |
| ![Settings → Device Performance](docs/images/SETTINGS_DEVICE_PERFORMANCE.png) | ![Settings → Timing & Network](docs/images/SETTINGS_TIMING_NETWORK.png) |

<a id="language-switching"></a>

### 🌍 Language Switching
- **6 languages:** English, Español, Українська, Polski, Română, Português — pick one from **Settings → General → Language**, or leave it on **System Default** to follow the OS
- **No restart needed:** Switching retranslates the whole app, including already-open windows, immediately

<a id="crash-reporting"></a>

### 💥 Crash Reporting
- **Actionable failure reports:** An uncaught error in the app itself (not your device) shows a report modal instead of failing silently, with a prefilled **GitHub issue** link
- **Redacted by default:** IPs and MAC addresses are stripped from the report before display, copy, or submission
- **Toggle in Settings → General:** **Show Crash Reports** is on by default; turn it off to suppress the modal

<a id="developer-features"></a>

### 🛠️ Developer Features
- **Developer Mode:** Enhanced debugging and development features (`Ctrl/Cmd+Shift+D`)
- **Privacy Mode:** Mask IP addresses and serial numbers in UI (`Ctrl/Cmd+Shift+P`)
- **Debug Logging to file:** Optional file-based debug logging in app userData (`Ctrl/Cmd+Shift+L`)
- **Encrypted dev-password storage:** "Remember password" persists the Dev Password through Electron `safeStorage` — backed by macOS Keychain, Windows DPAPI, secret-service, or kwallet where available; UI shows the storage backend status (`encrypted` / `unencrypted` / `unavailable`)
- **Settings persistence:** Preferences and device connections saved between sessions
- **Quick Remote (Dev App tab):** Compact remote strip plus drag-drop sideload right next to the screenshot pane
- **Secret Screens modal:** One-click presets for Roku's hidden screens — Developer Settings, Secret Screens 1–3, Wi-Fi info, Channel Info, Reboot variants — opened from the Remote Section and Query footer
- **Device details modal:** Hardware photos are fetched through the main process so the modal always opens, with a placeholder when no photo resolves
- **Open from toast:** File-related toasts (saved logs, exports, screenshots) carry an **Open** action that launches the file through the OS
- **TrackerTask Export:** *Save TrackerTask.xml* from the App Connector → Integration Guide drops a ready-to-ship copy into your channel
- **Clear Cache and Reload:** Wipe Chromium cache without restarting the app (File menu)
