/**
 * UI strings for the Settings window (General, MCP, Network Inspector, timing/validation, …).
 *
 * Parametrized strings are functions returning the composed text — the standard way to keep
 * interpolation translatable without a runtime format library. Generic words (Save, Cancel, …)
 * live in `common`; only Settings-specific copy belongs here.
 */
export const settings = {
  // Bootstrap / fatal
  apiUnavailable: 'Settings API unavailable.',
  loadFailedMessage: 'Settings could not load. Close this window and open Settings again.',

  // General section
  noFolderSet: 'No folder set',
  logFilePath: (path: string): string => `Log file: ${path}`,

  // Password storage / keychain
  keychainOff: 'Encryption toggle is off — remembered passwords are stored as plaintext on disk.',
  keychainDefaultBackend: 'System Keychain',
  keychainEncrypted: (backend: string): string => `Storage: encrypted via ${backend}.`,
  keychainUnencrypted:
    'Warning: toggle is on but this system uses basic text — passwords are Base64-encoded plaintext on disk. Use a Linux keyring (Secret Service/KWallet) for real encryption.',
  keychainUnavailable:
    'Warning: toggle is on but the OS keychain is unavailable — passwords stay in memory for this session only.',
  keychainStatus: (status: string, backend: string): string =>
    `Storage status: ${status}${backend ? ` (${backend})` : ''}.`,

  // MCP Server section
  // Client row labels (product/brand names — same across locales, but sourced here so the
  // catalog is the single place UI text lives). Keys match main's McpClientId union.
  mcpClientLabels: {
    chatgpt: 'ChatGPT Desktop',
    codex: 'Codex',
    claude: 'Claude Desktop',
    'claude-code': 'Claude Code',
    cursor: 'Cursor',
    'gemini-cli': 'Gemini CLI',
    antigravity: 'Antigravity',
    'copilot-cli': 'GitHub Copilot CLI',
    kiro: 'Kiro',
    vscode: 'Visual Studio Code',
    'vscode-insiders': 'VS Code Insiders',
    vscodium: 'VSCodium',
    windsurf: 'Windsurf',
    zed: 'Zed',
  },
  // MCP panel help blurb — contains <a>/<code>, rendered via data-i18n-html.
  mcpServerBlurbHtml: `Expose Roku Dev Studio to AI agents via the <a href="https://modelcontextprotocol.io" target="_blank" rel="noopener noreferrer" class="mcp-link">Model Context Protocol</a>. Toggle a client to add or remove its <code class="mcp-inline-code">roku-dev-studio</code> MCP server entry; other entries are left untouched.`,
  mcpNoClients: 'No supported MCP clients detected on this system.',
  mcpInstalled: 'Installed',
  mcpNotDetected: 'Not Detected',
  mcpOpenConfigTitle: (path: string): string => `Open ${path}`,
  mcpOpenConfigAria: (label: string): string => `Open MCP config file for ${label}`,
  mcpInstallToEnable: (label: string): string => `Install ${label} to enable.`,
  mcpEnableAria: (label: string): string => `Enable MCP for ${label}`,
  // Vendors with several MCP hosts show under one heading with a sub-row each (OpenAI: ChatGPT Desktop /
  // Codex; Claude: Desktop / Code; Gemini: CLI / Antigravity; VS Code: VS Code / Insiders / VSCodium). A host
  // with no sub-label falls back to its full label. The full names in mcpClientLabels still feed aria labels, hints
  // and save errors.
  mcpClientGroups: {
    openai: 'OpenAI',
    claude: 'Claude',
    gemini: 'Gemini',
    vscode: 'VS Code',
  },
  mcpClientSubLabels: {
    claude: 'Desktop',
    'claude-code': 'Code',
    'gemini-cli': 'CLI',
    antigravity: 'Antigravity',
    vscode: 'VS Code',
    'vscode-insiders': 'Insiders',
    vscodium: 'VSCodium',
  },
  mcpConfigUnreadable: (path: string): string => `Could not parse ${path}; it was left untouched.`,
  mcpConfigWriteFailed: (path: string): string => `Could not write ${path}.`,
  mcpServerUnresolved: 'Could not resolve the bundled Roku Dev Studio MCP server. Try reinstalling Roku Dev Studio.',
  // "Manual Setup" modal (mcp-manual-setup-modal.ts): how to add the server to a tool that is not
  // listed, or whose toggle failed. The values themselves come from main (getMcpManualSetupInfo).
  mcpManualSetupButton: 'Manual Setup',
  mcpManualTitle: 'Add Roku Dev Studio to Any MCP Client',
  mcpManualAria: 'How to add Roku Dev Studio as an MCP server manually',
  mcpManualIntro: 'For a tool that is not listed above, or when a toggle could not update a config file. Every value below is already filled in for this installation.',
  mcpManualFormHeading: 'Form Fields',
  mcpManualFormDesc: 'For tools with an Add MCP Server form, enter these values.',
  mcpManualFieldName: 'Name',
  mcpManualFieldTransport: 'Transport',
  mcpManualFieldCommand: 'Command',
  mcpManualFieldArgs: 'Arguments',
  mcpManualFieldEnv: 'Environment',
  mcpManualJsonHeading: 'JSON Config',
  mcpManualJsonDesc: 'For tools with a JSON config file, paste this entry. Most tools keep servers under mcpServers; VS Code-style tools use servers and Zed uses context_servers.',
  mcpManualTomlHeading: 'TOML Config',
  mcpManualTomlDesc: 'For Codex-style config.toml files.',
  mcpManualCopyJson: 'Copy JSON',
  mcpManualCopyToml: 'Copy TOML',
  mcpManualCopyValue: (field: string): string => `Copy ${field}`,
  mcpManualRestartNote: 'After saving, restart the tool or refresh its MCP server list.',
  mcpManualFailedHint: (path: string): string => `Paste the JSON below into ${path} yourself, then restart the tool.`,
  mcpManualUnavailable: 'Could not resolve the bundled MCP server. Try reinstalling Roku Dev Studio.',
  mcpToggleFailedToast: (clients: string): string => `Could not update the MCP config for ${clients}. Click here for manual setup.`,
  // Agent Tool Requests row (design §13.1). The modal's own copy lives in `toolRequests`.
  toolRequestsRowTitle: 'Agent Tool Requests',
  toolRequestsRowDesc: 'Allow AI agents to suggest new tools that would make their work faster or more efficient. You review each suggestion and decide whether to file it as a GitHub issue.',
  toolRequestsOpenBtn: 'View Requests',
  toolRequestsOpenAria: 'Open the Tool Requests review modal',
  toolRequestsEnableAria: 'Enable Agent Tool Requests',
  toolRequestsBadgeAria: (n: number): string => `${n} unreviewed tool request${n === 1 ? '' : 's'}`,
  mcpToolsButton: 'View MCP Tools',
  mcpToolsModalTitle: 'MCP Tools',
  mcpToolsModalAria: 'MCP tools exposed to AI agents',
  mcpToolsSummary: (tools: number, categories: number): string => `${tools} tools · ${categories} categories`,
  mcpToolsCopyName: 'Copy Tool Name',
  mcpToolsCopyExample: 'Copy Example',
  mcpToolsCopyDefinition: 'Copy JSON',
  mcpToolsBadgeReadOnly: 'Read-only',
  mcpToolsBadgeMutating: 'Mutating',
  mcpToolsBadgeDestructive: 'Destructive',
  mcpToolsBadgeIdempotent: 'Idempotent',
  mcpToolsWhenToUse: 'When to Use',
  mcpToolsExample: 'Example',
  mcpToolsInput: 'Input',
  mcpToolsResponse: 'Response',
  mcpToolsRelated: 'Related Tools',
  mcpToolsDefinition: 'MCP Definition',
  mcpToolsNoParams: 'No parameters.',
  mcpToolsNoResponseSchema: 'No declared response schema — this tool returns unstructured text/JSON content.',
  mcpToolsPermissiveResponse: 'Declared as a permissive object — see the MCP definition below.',
  mcpToolsColField: 'Field',
  mcpToolsColType: 'Type',
  mcpToolsColRequired: 'Required',
  mcpToolsColDescription: 'Description',
  mcpToolsOptional: 'Optional',
  mcpToolsRequiredOneOf: (names: string): string => `Required — exactly one of: ${names}`,
  // Category headers for the View MCP Tools modal. Tool names/descriptions themselves stay in
  // English there (protocol-facing content, the same text an AI agent sees — not AppUI copy),
  // but these group labels ARE AppUI copy, so they route through the catalog like everything else.
  mcpToolCategories: {
    discovery: 'Device Connection & Discovery',
    remote: 'Remote Control & ECP',
    sideload: 'Sideloading',
    telnet: 'Telnet & Console',
    appConnector: 'App Connector & RALE',
    debugger: 'Debugger',
    networkInspector: 'Network Inspector',
    actionScripts: 'Action Scripts',
    toolRequests: 'Tool Requests',
  },
  // One-line description per MCP tool for the View MCP Tools modal, keyed by the tool's literal
  // MCP name (kept as-is — those are protocol identifiers, not translatable). The descriptions
  // themselves ARE AppUI copy (shown to a human in Settings), so unlike the tool names they route
  // through the catalog and get translated per locale.
  mcpToolDescriptions: {
    probe_bridge: 'Check whether Roku Dev Studio itself is running and reachable.',
    get_skill: 'Return one of the six Agent Skills — the recipe for an area (device loop, debugging, UI inspection, Network Inspector, Action Scripts, performance).',
    scan_devices: 'Discover Roku devices on the local network (SSDP + optional subnet sweep).',
    list_devices: 'List every device Dev Studio already knows about — connected, discovered, or remembered.',
    connect_device: 'Open or focus a Dev Studio tab for a given device.',
    test_connection: 'Probe one device IP for ECP reachability.',
    get_selected_device: 'Return the device tab currently focused in Dev Studio.',
    keypress: 'Send one ECP remote key (Up / Down / Select / Home / Play / …).',
    input_text: 'Type literal text into the currently focused input field.',
    launch_app: 'Launch an App to its home screen.',
    deep_link: 'Launch an App straight into specific content via an ECP deep link.',
    ecp_query: 'Run a read-only ECP GET for device info, installed apps, the active app, media state and more.',
    ecp_post: 'POST to an arbitrary ECP endpoint (side-effecting).',
    screenshot: 'Capture the current device screen, returned inline as an image.',
    get_app_icon: "Fetch an App's icon.",
    device_performance_metrics: 'Time-series CPU / Memory / BrightScript Objects data over a requested window, with a decoding legend.',
    sideload: 'Upload and install a .zip App package, replacing any current Dev App.',
    delete_sideload: 'Remove the currently sideloaded Dev App.',
    create_package: 'Sign the sideloaded Dev App into a .pkg with the signing password saved in the Application Packager.',
    telnet_connect: 'Open the BrightScript debug console (port 8085).',
    telnet_disconnect: 'Close the BrightScript debug console.',
    get_telnet_log: 'Read buffered console lines accumulated since connecting.',
    console_monitor_findings: 'Analyze the console buffer for recognized BrightScript issues and crashes.',
    app_connector_connect: 'Open a RALE / App Connector session against the running Dev App.',
    app_connector_disconnect: 'Close the RALE / App Connector session.',
    app_function: 'Invoke one App-exposed function through the App Connector.',
    list_app_connector_functions: "List the running App's available RALE functions and parameters.",
    rale_command: 'Run any built-in RALE command, including destructive registry operations.',
    rale_get_node_by_id: 'Read-only fetch of one SceneGraph node by id.',
    query_app_ui: 'Read the rendered SceneGraph tree (ECP /query/app-ui): node types, names, text, bounds and focus for BrightScript and TypeScript apps, no App Connector needed.',
    wait_for_app_ui: 'Wait until the app in the foreground has rendered its first scene (polls ECP /query/app-ui), so a launch can be followed without guessing from screenshots.',
    debugger_attach: 'Open a BrightScript debug session (the App must be launched with debugging).',
    debugger_status: 'Return the session state without blocking.',
    debugger_set_breakpoints: 'Add breakpoints — registers immediately while halted.',
    debugger_list_breakpoints: 'List tracked breakpoints and their verified / queued state.',
    debugger_remove_breakpoints: 'Remove breakpoints by file and line.',
    debugger_set_exception_breakpoints: 'Break where exceptions are thrown — caught, uncaught, or both (Roku OS 14.1+).',
    debugger_pause: 'Request a halt of a running App.',
    debugger_continue: 'Resume execution from a halted state.',
    debugger_step: 'Single-step the halted thread (over / in / out).',
    debugger_wait_for_stop: 'Block until the next halt, returning a full stop snapshot.',
    debugger_get_callstack: 'Return call-stack frames for the halted thread.',
    debugger_get_variables: 'Return in-scope variables at a stack frame.',
    debugger_evaluate: 'Run a BrightScript expression in the halted frame (REPL).',
    debugger_detach: 'Close the debug session.',
    ts_debugger_attach: 'Connect to the Hermes inspector (port 9999) of the running RSG 2.0 TypeScript app.',
    ts_debugger_status: 'Session state, reason, call frames while paused and the last JS heap sample.',
    ts_debugger_evaluate: 'Run a JavaScript expression in the attached TypeScript app.',
    ts_debugger_console: 'console.* output since attach, cursor-paged.',
    ts_debugger_errors: 'Uncaught TypeScript exceptions with compiled-code frames.',
    ts_debugger_heap_snapshot: 'Save a Hermes heap snapshot (.heapsnapshot) of the attached TypeScript app.',
    ts_debugger_pause: 'Pause the TypeScript program.',
    ts_debugger_continue: 'Resume the paused TypeScript program.',
    ts_debugger_step: 'Step the paused TypeScript program over, in or out.',
    ts_debugger_wait_for_stop: 'Wait until the TypeScript app pauses (breakpoint, exception or pause), then return its call frames.',
    ts_debugger_get_callstack: 'Call frames of the paused TypeScript program, decoded to .tsx positions when a source map is known.',
    ts_debugger_get_variables: 'Expand a scope or object of the paused TypeScript program (CDP Runtime.getProperties).',
    ts_debugger_set_breakpoints: 'Set TypeScript breakpoints by .tsx file and line, optionally conditional.',
    ts_debugger_remove_breakpoints: 'Remove TypeScript breakpoints by id.',
    ts_debugger_list_breakpoints: 'List the TypeScript session’s breakpoints and exception-breakpoint setting.',
    ts_debugger_set_exception_breakpoints: 'Pause the TypeScript app on caught and/or uncaught exceptions.',
    ts_debugger_detach: 'Close the TypeScript debug session.',
    decode_stack_trace: 'Map a Hermes TypeScript stack trace to .tsx lines through the project source map.',
    network_inspector_status: 'Report capture / MITM state and setup prerequisites.',
    network_inspector_list_events: 'List captured network events as filterable, lightweight summaries.',
    network_inspector_get_event_detail: 'Fetch full headers and body for one captured event.',
    network_inspector_find: 'Full-text search across captured URLs, headers, and bodies.',
    network_inspector_analyze: 'Aggregate the buffer into hotspots and rollups — status, hosts, content types.',
    network_inspector_get_ca_info: 'Return the MITM CA fingerprint and proxy info for HTTPS decryption.',
    list_action_types: 'List every supported Action Script step type.',
    get_action_schema: 'Return the authoring schema for one step type.',
    get_capability_bundle: 'Single payload of every static capability — actions, vocab, presets, authoring contract.',
    validate_script: 'Validate a multi-step Action Script before sending it to the builder.',
    send_script_to_builder: 'Drop a validated Action Script into Dev Studio Builder for review.',
    run_action_script: 'Run a validated Action Script on a device. Only works while "Let AI Agents Run Action Scripts" is On.',
    get_action_script_run: 'Check the progress and results of an Action Script run started by an agent.',
    list_tool_requests: 'List tool requests already filed in this install, with their status, so an agent never re-requests one.',
    request_tool: 'Propose a new tool that would make agent work faster or more efficient, as a sanitized local request you review before deciding whether to file it as a GitHub issue.',
    add_tool_request_context: 'Add a short note to an existing tool request after hitting the same gap again.',
  },

  // Network Inspector — status line
  niStatusDisabled: 'Status: disabled — save after enabling to start watching for hotspot clients.',
  niPlatformMac: 'bridge100 on macOS',
  niPlatformWin: 'virtual adapter on Windows',
  niPlatformLinux: 'hotspot interface on Linux',
  niStatusEnabled: (platformHint: string): string =>
    `Status: enabled — waiting for hotspot interface (${platformHint}).`,
  niMitmSuffix: (port: number): string => `, MITM proxy on port ${port}`,

  // Network Inspector — capture setup (BPF)
  captureAccessEnabled: 'Capture Access Enabled',
  setupNeeded: 'Setup Needed',
  // Static default for the setup modal <h2>; JS replaces it with a platform-suffixed title.
  hotspotCaptureSetupModalTitle: 'Hotspot Capture Setup',
  niSetupRowDescOk: 'Optional — only for hotspot DNS/SNI capture. Proxying needs no setup.',
  niSetupRowDescNeeds: 'Hotspot capture needs setup — open to enable it. (Proxying still works.)',
  niSetupPacketCapture: 'Setup Packet Capture',
  bpfWaitingApproval: 'Waiting for administrator approval…',
  bpfInstalled: 'Packet capture access installed.',
  bpfInstalledHint: 'Installed — return to the Network Inspector tab.',
  bpfCancelled: 'Cancelled.',
  bpfSetupFailed: 'Setup failed.',

  // Network Inspector — Hotspot Capture Setup guide body (per-platform paragraphs + steps).
  // Injected as HTML, so these carry inline <strong>/<em>/<code>/<a> markup. Keep code literals
  // (bridge100, /dev/bpf*, tcpdump, URLs) and product names (Wi-Fi, Npcap, Wireshark) as-is.
  niSetupGuide: {
    titlePrefix: 'Hotspot Capture Setup',
    darwin: {
      intro: `<strong>Optional — for hotspot capture only.</strong> Decrypting your sideloaded Dev App works on any network without this setup. These steps add hotspot capture of DNS/TLS SNI from <em>all</em> of a Roku's traffic via your Mac's Internet Sharing hotspot (<code class="mcp-inline-code">bridge100</code>). Local devices only.`,
      enableSharing: `<strong>Enable Internet Sharing</strong> — RDS captures on <code class="mcp-inline-code">bridge100</code> once it's on:`,
      sharingSteps: [
        `Open <strong>System Settings → General → Sharing</strong>`,
        `Turn on <strong>Internet Sharing</strong>, sharing <strong>to Wi-Fi</strong>`,
        `Connect your Roku to the Mac's shared Wi-Fi network`
      ],
      captureHead: 'Packet Capture Access',
      captureBody: `macOS creates <code class="mcp-inline-code">/dev/bpf*</code> as root-only. Run the one-time setup below to restore access across reboots (admin password required, like Wireshark's ChmodBPF). Or install <a href="https://www.wireshark.org/download.html" target="_blank" rel="noopener noreferrer" class="mcp-link">Wireshark</a> and run its ChmodBPF installer.`
    },
    win32: {
      intro: `<strong>Optional — for hotspot capture only.</strong> Decrypting your sideloaded Dev App works on any network without this setup (the MITM proxy handles both same-Wi-Fi and hotspot). These steps add hotspot capture of DNS/TLS SNI from <em>all</em> of a Roku's traffic when it's connected through this PC's hotspot. Local devices only.`,
      enableHotspot: `<strong>Enable a hotspot yourself (optional)</strong> — RDS doesn't toggle Windows networking; you control it:`,
      hotspotSteps: [
        `Open <strong>Settings → Network &amp; internet → Mobile hotspot</strong>`,
        `Turn <strong>Mobile hotspot</strong> on (share over Wi-Fi)`,
        `Connect your Roku to that hotspot — RDS auto-detects the virtual adapter`
      ],
      npcapHead: 'Hotspot Capture Access (Npcap)',
      npcapBody: `Hotspot capture (DNS/TLS SNI from all of the Roku's traffic) needs the <a href="https://npcap.com/" target="_blank" rel="noopener noreferrer" class="mcp-link">Npcap</a> driver. This is optional — leave it out and MITM proxying still records your sideloaded Dev App.`,
      npcapSteps: [
        `Download and run the installer from <a href="https://npcap.com/" target="_blank" rel="noopener noreferrer" class="mcp-link">npcap.com</a>`,
        `During setup, enable <strong>“Install Npcap in WinPcap API-compatible Mode”</strong>`,
        `<strong>Restart Roku Dev Studio</strong> after installing so the bundled capture module loads`
      ],
      npcapNote: `Already have Npcap but capture still won't start? Reinstall Roku Dev Studio so its native capture module matches this build.`
    },
    linux: {
      intro: `<strong>Optional — for hotspot capture only.</strong> Decrypting your sideloaded Dev App works on any network without this setup. These steps add hotspot capture of DNS/TLS SNI from <em>all</em> of a Roku's traffic by sharing this machine's connection. Local devices only.`,
      shareConnection: `<strong>Share your connection</strong> so the Roku routes through this machine:`,
      shareSteps: [
        `Use NetworkManager → <strong>“Shared to other computers”</strong> on a Wi-Fi/Ethernet connection (gateway <code class="mcp-inline-code">10.42.0.1</code>), or run a hostapd hotspot`,
        `Connect your Roku to that shared network — RDS auto-detects the gateway interface`
      ],
      captureHead: 'Packet Capture Access',
      captureBody: `Linux captures via <code class="mcp-inline-code">tcpdump</code>, which needs raw-socket privileges. Run the one-time setup below (admin prompt) to grant the <code class="mcp-inline-code">cap_net_raw</code>/<code class="mcp-inline-code">cap_net_admin</code> capabilities — or manually: <code class="mcp-inline-code">sudo setcap cap_net_raw,cap_net_admin=eip $(which tcpdump)</code>.`
    }
  },

  // Network Inspector — place selector + Remote Locations
  placeLocal: 'Local (This Machine)',
  placeRemoteFallback: 'Remote',
  niRemoteRequiresRoot:
    'This location requires the remote server to run as root to enable Network Inspector.',
  niRemoteUnsupported:
    'This location does not support Network Inspector. Update this Remote Server for Network Inspector functionality.',
  niDisabled: 'Network Inspector is disabled.',
  niEditingRemote: 'Editing Remote Location settings. Capture runs on the remote server.',
  niPortConflictTitle: 'Proxy Port Unavailable',
  niRemoteUnavailable: 'Remote Network Inspector is not available in this build.',
  niCheckingRemote: 'Checking Remote Location…',
  niCouldNotReachRemote: 'Could not reach the Remote Location.',

  // Network Inspector — save status
  niSaved: 'Network Inspector settings saved.',
  niSavedRemote: 'Saved to Remote Location.',
  niRemoteSaveFailed: 'Remote Save Failed',

  // Timing & Network row labels (title + hint per timing key), localized here so the
  // Settings UI renders them in the active language. Numeric min/max bounds still come
  // from the main process via `timingMeta`.
  timingLabels: {
    DEFAULT_RALE_PORT: { title: 'RALE / App Connector Port', hint: 'TCP Port(Default 49200).' },
    SCREENSHOT_DEBOUNCE_DELAY: { title: 'Screenshot Debounce', hint: 'Delay after key press before auto-screenshot.' },
    SCREENSHOT_AFTER_LAUNCH_DELAY: { title: 'Screenshot After Launch', hint: 'Wait after Dev App launch before screenshot.' },
    TELNET_TIMEOUT: { title: 'Telnet Connect Timeout', hint: 'Debug Console / System Telnet.' },
    CONNECTION_CHECK_INTERVAL: { title: 'Device Active Check', hint: 'How often connected devices are polled: device info, ECP state, and whether the Dev App is in the foreground.' },
    DEVICE_METRICS_SAMPLE_INTERVAL_MS: { title: 'Sampling Rate', hint: 'Chanperf + object-count poll cadence. Lower = fresher data, more ECP traffic; needs Developer Mode and Control by Mobile Apps.' },
    DEVICE_METRICS_CHART_HISTORY_MS: { title: 'Chart History', hint: 'How far back the CPU and System Memory charts plot' },
    TS_DEBUGGER_HEAP_POLL_MS: { title: 'TypeScript Heap Poll', hint: 'How often RDS reads JS heap usage from an attached TypeScript app.' },
    TOAST_DISPLAY_DURATION: { title: 'Toast Duration', hint: 'Success/Error toast visibility.' },
    STATUS_MESSAGE_DURATION: { title: 'Status Message Duration', hint: 'Header Status Line Visibility.' },
  },

  // Timing bounds + validation
  timingValueFallback: 'Value',
  timingMustBeWholeNumber: (label: string): string => `${label} must be a whole number.`,
  timingMustBeAtLeast: (label: string, bound: string): string => `${label} must be at least ${bound}.`,
  timingMustBeAtMost: (label: string, bound: string): string => `${label} must be at most ${bound}.`,
  timingMoreOutOfRange: (n: number): string => ` (${n} more out of range)`,
  timingClamped: (label: string, value: string, which: string): string =>
    `${label} adjusted to ${value} (${which}).`,
  timingClampMinimum: 'minimum',
  timingClampMaximum: 'maximum',

  // Save status messages
  generalSaved: 'General Settings saved.',
  actionScriptsSaved: 'Action Scripts Settings saved.',
  devicePerfSaved: 'Device Performance Settings saved.',
  timingSaved: 'Timing & Network Settings saved.',
  mcpSaved: 'MCP Server Settings saved.',
  rsgSaved: 'RSG 2.0 Settings saved.',
  saveFailed: 'Save Failed',
  saveWriteFailedError: 'Could not write settings file.',
  // Footer save status: text longer than ~100 chars collapses to a short line + "Details" (a modal with
  // the full text — settings.ts setSectionStatus / settings-details-modal.ts).
  statusDetails: 'Details',
  statusSavedWithWarnings: 'Saved with warnings.',
  statusMcpClientsNotUpdated: (labels: string[]): string => labels.length === 1 ? `Saved, but ${labels[0]} was not updated.` : `Saved, but ${labels.length} MCP clients were not updated.`,
  statusProblemShort: 'Something went wrong.',
  statusDoneShort: 'Done.',
  statusSubmitIssue: 'Submit Issue',
  // Submit Issue (Details modal): prefilled GitHub issue naming the section and the error.
  issueTitle: (section: string, message: string): string => `[Settings] ${section}: ${message}`,
  issueErrorHeading: 'Error',
  issueSectionLabel: 'Settings section',
  issueMcpClientLabel: 'MCP client',
  mcpConfigUpdateWarning: 'Settings were saved, but these MCP client configs could not be updated:',

  // ── Static settings.html shell ──────────────────────────────────────────
  // Header + nav
  windowTitle: 'Settings — Roku Dev Studio',
  heading: 'Settings',
  navAria: 'Settings sections',
  tabGeneral: 'General',
  tabActionScripts: 'Action Scripts',
  tabDevicePerformance: 'Device Performance',
  tabTiming: 'Timing & Network',
  tabNetworkInspector: 'Network Inspector',
  tabSideloadRelay: 'Sideload Relay',
  tabRsg: 'RSG 2.0',
  tabMcpServer: 'MCP Server',
  /** Status badge on the RSG 2.0 tab (settings.html data-nav-badge). */
  navBadgeBeta: 'Beta',
  // Shared across every section's save dock
  resetToDefaults: 'Reset to Defaults',

  // General section — toggle labels, descriptions, and (screen-reader) aria labels
  language: 'Language',
  languageDesc: 'Display language for the app interface.',
  languageAria: 'Display language',
  languageSystemDefault: (name: string): string => `System Default (${name})`,
  developerMode: 'Developer Mode',
  developerModeDesc: 'Extra logging in the main window (same as File → Developer Mode).',
  developerModeAria: 'Developer mode',
  privacyMode: 'Privacy Mode',
  privacyModeDesc: 'Mask IPs, Serial Numbers, MAC Addresses and File Paths in the UI (same as File → Privacy Mode).',
  privacyModeAria: 'Privacy mode',
  debugLogging: 'Debug Logging to File',
  debugLogHint: 'Writes to the log file under app user data when enabled.',
  debugLoggingAria: 'Debug logging to file',
  useKeyboardRemote: 'Use Keyboard for Roku Remote',
  useKeyboardRemoteDesc:
    'When On, you can use the keyboard to control the Roku. Keyboard shortcuts are listed in the Remote Help modal.',
  useKeyboardRemoteAria: 'Roku Remote - Use Keyboard ',
  tryDemoAppToggleHtml: 'Show <code>Try Demo App</code> Button',
  tryDemoAppToggleDesc:
    'When On, a Try Demo App button appears in the title bar for sideloading the bundled Roku Dev Studio Showcase Demo App to a device.',
  tryDemoAppToggleAria: 'Show Try Demo App button',
  tryDemoAppOpenBtn: 'Open Demo App',
  tryDemoAppOpenBtnAria: 'Open the Try Demo App picker',
  crashReportingToggle: 'Show Crash Reports',
  crashReportingToggleDesc:
    'When On, an uncaught error shows a report modal with details you can file as a GitHub issue.',
  crashReportingToggleAria: 'Show crash reports',
  autoConnect: 'Auto Connect to Devices',
  autoConnectDesc:
    'When On, the app will automatically connect to devices that were still connected when the app was closed in the previous session.',
  // Timing & Network ▸ Automatic Scans (shared/auto-scan-policy.ts)
  autoScanGroupTitle: 'Automatic Scans',
  autoScanGroupDesc: 'Rescan the Roku devices when something makes it stale.',
  autoScanListen: 'Listen for Device Announcements',
  autoScanListenDesc: 'Roku devices announce themselves on the local network (mDNS). New ones appear in the sidebar without a scan.',
  autoScanOnReachabilityFlip: 'When a Connected Device Goes Offline or Comes Back',
  autoScanOnReachabilityFlipDesc: 'A power cycle usually means the network around the device changed too.',
  autoScanOnSystemResume: 'After the Computer Wakes from Sleep',
  autoScanOnSystemResumeDesc: 'Devices slept too and addresses may have changed.',
  autoScanBackgroundAfter: 'After a Long Stay in the Background',
  autoScanBackgroundAfterDesc: 'Scan when the app comes back after being hidden at least this long. Off never scans for this reason.',
  autoScanBackgroundAria: 'Scan after a long stay in the background',
  autoScanBgOff: 'Off',
  autoScanBg10: '10 min',
  autoScanBg15: '15 min',
  autoScanBg30: '30 min',
  autoScanBg1h: '1 hr',
  autoScanBg2h: '2 hr',
  autoScanBg3h: '3 hr',
  autoScanBg4h: '4 hr',
  autoScanBg5h: '5 hr',
  autoScanOnNetworkChange: "When the Computer's Network Changes",
  autoScanOnNetworkChangeDesc: 'A new Wi-Fi network, Ethernet cable, or Internet Sharing changes the whole subnet.',
  autoScanOnRemoteLocationOnline: 'When a Remote Location Comes Back Online',
  autoScanOnRemoteLocationOnlineDesc: "Refresh that location's device list as soon as its server answers again.",
  autoScanToastOnRun: 'Show a Toast When an Automatic Scan Runs',
  autoScanToastOnRunDesc: 'Names the trigger when a scan starts, and what changed when it finds or removes devices.',
  autoHideSidebar: 'Auto-Hide Sidebar',
  autoHideSidebarDesc:
    'When On, the Sidebar, which presents the devices list, will auto-toggle if the Sidebar was hidden in the previous session.',
  encryptPasswords: 'Encrypt Saved Passwords with System Keychain',
  encryptPasswordsDesc:
    'Encrypt each device\'s remembered password via the OS keychain. When Off, it persists but is stored unencrypted on disk.',
  encryptPasswordsAria: 'Persist saved passwords in system keychain',

  // Action Scripts section
  actionScriptsBlurb:
    'Default folder for screenshots and logs when a script needs saves. You can still pick another folder per run.',
  chooseFolder: 'Choose Folder…',
  agentRunScriptsToggle: 'Let AI Agents Run Action Scripts',
  agentRunScriptsToggleDesc: 'Lets MCP-connected AI agents run Action Scripts on your devices. When Off, they can only send scripts to the Builder for your review. Requires an enabled MCP client.',
  agentRunScriptsToggleAria: 'Let AI agents run Action Scripts',
  agentRunScriptsMcpLink: 'Open MCP Server settings',
  // MCP Server section: RSG 2.0 project linking (Dev App project line + TypeScript source-map row)
  // Settings → RSG 2.0 (TypeScript apps) — Beta tab.
  rsgIntroHtml: '<strong>RSG 2.0</strong> apps are written in TypeScript and debugged over the Hermes inspector (port 9999). The TypeScript Debugger and the JavaScript charts share that connection; the heap poll sets its pace. A device\'s project folder, linked on its Dev App tab, supplies the source maps, Rebuild & Install and the <code>rk</code> tools for AI agents.',
  rsgTsDebuggerToggle: 'Enable TypeScript Debugger',
  rsgTsDebuggerToggleDesc: 'Attach to TypeScript apps on port 9999 for breakpoints, console and eval. Each device still picks Auto Connect → TS.',
  rsgTsDebuggerToggleAria: 'Enable TypeScript Debugger',
  rsgJsChartsToggle: 'Show JavaScript Charts in Device Performance',
  rsgJsChartsToggleDesc: 'JS Heap, JS CPU and JS Allocations cards for a launched TypeScript app. Off also stops the profiling behind them.',
  rsgJsChartsToggleAria: 'Show JavaScript charts in Device Performance',
  rsgAgentRkToolsToggleHtml: 'Let AI Agents Use <code>rk</code> MCP Tools',
  rsgAgentRkToolsToggleDescHtml: 'AI agents can run Roku\'s <code>rk</code> tools from the linked project (build, deploy, package, perfetto) via the MCP server. Needs an enabled MCP client.',
  rsgAgentRkToolsToggleAria: 'Let AI agents use rk MCP tools',
  rsgProjectLinkingToggle: 'Link Project Folders',
  rsgProjectLinkingToggleDesc: 'Remember which project folder built each device\'s app, for source maps and Rebuild & Install. Off forgets every link.',
  rsgProjectLinkingToggleAria: 'Link project folders',
  rsgAutoDetectToggle: 'Detect Project Folders automatically',
  rsgAutoDetectToggleDesc: 'On install, link the project the package came from: the folder above the zip, or one beside it with the same name or title.',
  rsgAutoDetectToggleAria: 'Detect project folders automatically',

  // Device Performance section
  devicePerfIntroHtml: `Applies while <strong>Device Performance</strong> is showing, the Roku has Developer Mode, and the Dev App is in the foreground. When <strong>Remember Device Performance</strong> is on below, the Remote Section restores it per device.`,
  rememberDevicePerf: 'Remember Device Performance',
  rememberDevicePerfAria: 'Remember whether Device Performance is showing, per device',
  // Row description — contains <strong>, rendered via data-i18n-html.
  rememberDevicePerfDescHtml: `Restore whether <strong>Device Performance</strong> was showing for each device. Turn off to always start with just the Remote Section until you show it again.`,

  // Network Inspector section — place selector + field labels
  location: 'Location',
  niPlaceAria: 'Network Inspector location',
  enableNetworkInspector: 'Enable Network Inspector',
  enableNetworkInspectorDesc:
    "Inspect a device's network traffic. Decrypts your Dev App's HTTPS via the local proxy (any network); a hotspot also captures DNS/SNI. Stored locally only.",
  mitmProxyPort: 'MITM Proxy Port',
  mitmProxyPortDesc:
    "Port the local decrypting proxy listens on. Route your sideloaded Dev App through it — stock apps can't be intercepted.",
  mitmProxyPortAria: 'MITM proxy port',
  packetLimit: 'Per-Device Packet Limit',
  packetLimitDesc:
    'Frames kept per device for the PCAP export. Higher = more history and memory.',
  packetLimitAria: 'Per-device packet limit',
  maxBodySize: 'Max Body Size',
  maxBodySizeDesc:
    'How much of each request/response body is kept for viewing. Over the limit, a "Body Truncated" badge shows (the device is unaffected). Applies to new traffic only.',
  maxBodySizeAria: 'Max retained body size in KB',
  hotspotCaptureSetup: 'Hotspot & Capture Setup',
  viewSetup: 'View Setup',

  // Sideload Relay section — intro bullets. The first bullet has inline markup (<span>/<code>,
  // whose #srRelayUrlWrap/#srRelayUrl are populated at runtime) so it's rendered via data-i18n-html.
  srIntro1Html: `Point your sideload tool (VS Code with the BrightScript extension, Eclipse, or the roku-deploy CLI)<span id="srRelayUrlWrap" hidden> — or a browser at <code id="srRelayUrl">http://…/</code></span> — here instead of a single Roku.`,
  srIntro2: 'RDS accepts the sideload once, then installs it on every enabled target, launches the Dev App, and opens each console.',
  srIntro3: 'Sideloads from this machine proceed automatically.',
  srIntro4: 'A sideload from another LAN device needs the Dev Password and asks you to allow it.',

  // ── Network Inspector — Certificate Authority (compact row + details modal) ──
  caSectionTitle: 'Certificate Authority',
  // Short description shown on the settings row; the full caSectionDesc lives in the modal.
  caRowDesc: 'The local certificate authority the proxy uses to decrypt HTTPS.',
  // Shown instead of caRowDesc/caSectionDesc when the selected place is a remote location —
  // the certificate authority (and its private key) live on that server, not this machine.
  caRowDescRemote: "This location's certificate authority, used by its proxy to decrypt HTTPS.",
  caViewCert: 'View Certificate',
  caSectionDesc:
    'The Network Inspector signs decrypted HTTPS with a local certificate authority. Trust or import it on the device so your Dev App accepts the proxy. The private key never leaves this machine.',
  caSectionDescRemote:
    'The Network Inspector signs decrypted HTTPS with this location’s certificate authority. Trust or import it on the device so your Dev App accepts the proxy. The private key never leaves that server.',
  caSubject: 'Subject',
  caFingerprint: 'SHA-256 Fingerprint',
  caValidity: 'Validity',
  caProxyAddress: 'Proxy Address',
  caValidityRange: (from: string, to: string): string => `${from} – ${to}`,
  caLoading: 'Loading certificate details…',
  caUnavailable: 'Certificate details are unavailable.',
  // Verb-only label; the file extension (.pem/.crt) is a non-translatable literal shown beside it.
  caExportAction: 'Export',
  exportCaPem: 'Export .pem',
  exportCaCrt: 'Export .crt',
  caExportedPem: 'CA exported as .pem.',
  caExportedCrt: 'CA exported as .crt.',
  caExportFailed: 'Export failed.',
} as const;
