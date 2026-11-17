/**
 * UI strings for the "Try Demo App" modal
 * (renderer/components/try-demo-app/try-demo-app-modal.ts) and its backing
 * main-process handler (main/ipc/demo-app-handlers.ts).
 */
export const tryDemoApp = {
  modalTitle: 'Try the Roku Dev Studio Showcase',
  explainer:
    'Explore everything Roku Dev Studio can do, no app of your own required. This bundled app exercises Remote Control, App Connector (real two-way function calls), Network Inspector traffic, Console Monitor findings, and MCP/AI-agent control.',
  postLaunchHeading: 'Once it launches, here is where to look:',
  // Inline `<strong>`/`<code>` markup, inserted as raw HTML by the modal (not escaped) —
  // same convention as shared/strings/network-inspector.ts's hint functions.
  postLaunchTips: [
    '<strong>Remote Control:</strong> move through the Home list and play a real video stream.',
    '<strong>App Connector:</strong> connect on port <code>49200</code> and call <code>PlayContentById</code>, <code>SetProxy</code>, <code>TriggerConsoleFinding</code>, and 11 more functions.',
    '<strong>Network Inspector:</strong> call <code>PingHealthCheck</code>, <code>SubmitTelemetryEvent</code>, or <code>SimulateNetworkError</code> from App Connector to generate live traffic.',
    '<strong>Console Monitor:</strong> call <code>TriggerConsoleFinding</code> from App Connector to surface real BrightScript findings.',
    '<strong>MCP / AI agent:</strong> from an MCP-connected client, call the <code>app_function</code> tool against <code>SearchCatalog</code> or <code>PlayContentById</code>.',
  ],
  // Two demo apps — the BrightScript Showcase and the TypeScript (RSG 2.0) Showcase TS. Equal cards,
  // one-line descriptions, no badges; the OS gate reason stays on one line (owner decisions 7 + 9).
  appPickerLabel: 'Demo App',
  appBrsTitle: 'Showcase',
  appBrsDesc: 'The BrightScript demo.',
  appBrsReq: 'Any Roku in Developer Mode',
  appTsTitle: 'Showcase TS',
  appTsDesc: 'TypeScript · RSG 2.0 detail pane · TS Debugger',
  appTsReq: 'Roku OS 16 or later',
  appTsBlocked: (version: string): string => `Needs Roku OS 16 · device runs ${version}`,
  appTsBlockedTitle: (version: string): string => `Showcase TS needs Roku OS 16 or later. This device runs ${version}.`,
  postLaunchTipsTs: [
    '<strong>Dev App:</strong> the <code>RSG 2.0</code> chip marks the TypeScript app; turn on Auto Connect → <strong>TS</strong> to attach the debugger on every launch.',
    '<strong>App Connector:</strong> all of the above plus <code>TriggerTsCrash</code>, <code>AllocateHeap</code> and <code>GetTsState</code>.',
    '<strong>Ports → TypeScript Debugger:</strong> evaluate <code>showcase.state()</code>, pause to see <code>.tsx</code> frames, set a breakpoint at <code>src/components/showcase-shelf.tsx:98</code>.',
    '<strong>Console Monitor:</strong> after <code>TriggerTsCrash</code> the crash lands under TypeScript/Hermes with its source-map SHA; <code>decode_stack_trace</code> maps frames to <code>.tsx</code> lines.',
  ],
  settingsLink: 'Turn this off in Settings',
  settingsLinkAria: 'Open Settings to turn off the Try Demo App button',
  deviceSelectLabel: 'Device',
  deviceSelectPlaceholder: 'Select a device',
  noDevicesText: 'No developer-mode devices found. Discover or add one first.',
  launchBtn: 'Sideload & Launch',
  launchBtnBusy: 'Sideloading…',
  toastSuccess: 'Demo app launched.',
  toastFailure: (message: string): string => `Could not launch the demo app: ${message}`,
  errDeviceNotFound: 'Select a device first.',
  errNoPasswordAvailable: 'No developer password available for this device.',
  errPackageFailed: (message: string): string => `Could not package the demo app: ${message}`,
  errSideloadFailed: 'Sideload failed.',
} as const;
