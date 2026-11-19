/**
 * BrightScript Debugger (socket-based debug protocol, port 8081).
 *
 * All user-facing text for the debugger UI (the device panel's Telnet Console
 * sidebar). Exported as `debuggerStrings` because `debugger` is a reserved word and can't be a binding
 * name; the parent index composes it into the catalog under the `debugger` key
 * (`S.debugger.*`). The non-English locale catalogs currently re-export this
 * English module as a placeholder — translate by giving each locale its own copy.
 */
export const debuggerStrings = {
  // Execution controls
  attach: 'Attach',
  detach: 'Detach',

  // Per-device "Enable Debugger" flag (Dev App panel + Fiddle checkbox). It is not sideload-only:
  // while on, the debugger also attaches whenever the running channel reports it is waiting for one.
  enableDebugger: 'Enable Debugger',
  enableDebuggerTitle: 'Sideload with the BrightScript debug protocol (port 8081) enabled and attach the debugger. While on, the debugger also attaches automatically whenever this device reports it is waiting for one.',

  // Shown (toggle disabled) when a remote-managed device's server reports `debugger: false`
  // from its /capabilities — an older or reduced-build remote server without the debug
  // protocol wired in.
  unsupportedByServerTitle: "This location's remote server does not support the BrightScript Debugger.",

  // Status labels
  statusDotAria: 'Debugger Status',
  status: {
    idle: 'Not attached',
    connecting: 'Connecting…',
    attached: 'Attached',
    running: 'Running',
    stopped: 'Stopped',
    error: 'Error',
    disconnected: 'Disconnected',
  },

  // Execution-control toolbar
  continue: 'Continue',
  pause: 'Pause',
  stepOver: 'Step Over',
  stepIn: 'Step In',
  stepOut: 'Step Out',
  // Compact labels for the Telnet sidebar toolbar
  stepOverShort: 'Over',
  stepInShort: 'In',
  stepOutShort: 'Out',
  stop: 'Stop & Exit App',
  waitingForStop: 'Running — set a STOP / breakpoint to inspect.',

  // Telnet Console debug sidebar
  panelToggle: 'Toggle Debug Panel',

  // Panes
  dragToResize: 'Drag to resize. Double-click to reset.',
  callStackTitle: 'Threads & Call Stack',
  variablesTitle: 'Variables',
  breakpointsTitle: 'Breakpoints',
  callStackEmpty: 'No stack — attach and stop at a breakpoint.',
  variablesEmpty: 'No variables to show.',
  breakpointsEmpty: 'No breakpoints — add one, or they appear as STOPs are found / hit.',

  // Exception breakpoints (Roku OS 14.1+, debug protocol 3.3) — two toggles in the Breakpoints header.
  excGroupLabel: 'Exception Breakpoints',
  excCaught: 'Caught',
  excUncaught: 'Uncaught',
  excCaughtTitle: 'Break where an exception is thrown even if a try/catch handles it (Roku OS 14.1+).',
  excUncaughtTitle: 'Break where an exception is thrown that nothing catches (Roku OS 14.1+).',
  excUnsupportedTitle: 'Exception breakpoints need Roku OS 14.1 or newer (debug protocol 3.3).',
  excError: (msg: string): string => `Exception breakpoint: ${msg}`,

  // Breakpoints management
  addBreakpoint: 'Add Breakpoint',
  editBreakpoint: 'Edit Breakpoint',
  removeBreakpoint: 'Remove Breakpoint',
  breakpointPlaceholder: 'pkg:/source/main.brs:42',
  breakpointConditionPlaceholder: 'Condition (e.g. i = 500) — optional',
  bpSkipHitsPlaceholder: 'Skip Hits',
  bpSkipHitsTitle: 'Break only after this many hits (the device skips the first N).',
  bpSkipHitsBadge: (n: number): string => `Breaks after ${n} hit${n === 1 ? '' : 's'} (the device skips the first ${n})`,
  bpLogPlaceholder: 'Log message — {m.top.id} prints its value, then the app continues',
  bpLogpoint: 'Logpoint (prints, then continues)',
  bpNeedsLine: 'Include a line number, e.g. pkg:/source/Main.brs:42',
  bpSourceScanned: 'STOP statement in source',
  bpSourceHit: 'Hit at runtime',
  bpSourceManaged: 'Breakpoint you set',
  bpVerified: 'Verified by device',
  bpInvalid: 'Rejected by device',
  bpConditional: 'Conditional breakpoint',
  bpConditionRequiresOs: 'Breakpoint conditions require Roku OS 11.5 or newer — added without a condition.',
  bpQueuedUntilStop: 'Breakpoints only register while the app is stopped — this one will take effect at the next stop.',
  bpRejected: (msg: string): string => `Breakpoint rejected${msg ? `: ${msg}` : ''}`,

  // Threads
  threadPrimary: 'primary',

  // Fallback labels for an unnamed call-stack frame / thread / variable (the wire payload
  // omitted the name); the frame/thread ones are parametrized by index.
  frameN: (i: number): string => `frame ${i}`,
  threadN: (i: number): string => `thread ${i}`,
  anonVar: '(anon)',
  containerType: 'container',

  // Watch expressions
  watchTitle: 'Watch',
  addWatch: 'Add Watch',
  editWatch: 'Edit Watch',
  removeWatch: 'Remove Watch',
  watchPlaceholder: 'Expression (e.g. m.top.count)',
  watchEmpty: 'No watches — add an expression to track across stops.',
  watchUnavailable: 'unavailable',

  // Restart / relaunch
  restart: 'Restart',
  /** Shown in place of the exec cluster while NOT attached — same re-sideload as Restart. */
  relaunch: 'Relaunch',
  relaunchTitle: 'Re-sideload the last debug build with the debugger enabled — a fresh run waits on 8081 and attaches',
  restartTitle: 'Re-sideload with debugging and reattach',
  restarting: 'Restarting…',
  restartNoPassword: 'Enter the developer password in the Dev App tab first, then Restart.',
  errNoPreviousDebugSideload: 'No previous debug sideload to restart. Turn on Enable Debugger and sideload first.',
  errPreviousDebugBuildMissing: 'The previous debug build is no longer on disk. Sideload again.',

  // Runtime / compile errors
  runtimeError: (msg: string): string => `Runtime error${msg ? `: ${msg}` : ''}`,
  compileErrorTitle: 'Compile error',

  // REPL / debug console (slides up under the console output while stopped)
  replTitle: 'Debug Console',
  replPlaceholder: 'Evaluate BrightScript in the current frame — e.g. print m.top',

  // Parametrized notices
  discoveredToast: (n: number): string => `Found ${n} breakpoint${n === 1 ? '' : 's'} — Debugger enabled`,
  attachFailed: (reason: string): string => `Could not attach: ${reason}`,

  // Attach failure — a compact status summary (the status dot + a "Why?" button) with the
  // full remediation on demand: the dot's hover tooltip, and clicking either opens the modal.
  attachWhy: 'Why?',
  attachErrorTitle: 'Debugger Attach Failed',

  // Runtime tabs at the top of the Console sidebar: BrightScript (8081) and, for RSG 2.0 apps, TypeScript (9999).
  runtimeBrs: 'BRS',
  runtimeTs: 'TS',
  runtimeBrsSwitch: 'Enable BrightScript Debugger',
  runtimeTsSwitch: 'Enable TypeScript Debugger',
  runtimeOff: 'Off',
  /** Hover text for the badge + port. Trusted template rendered as markup by the instant tooltip. */
  runtimeBrsTipHtml: '<b>BrightScript Debugger</b> · Port 8081<br>Roku Debug Protocol<span class="rds-tip-hint">On: installs enable it and attach on every launch.</span>',
  runtimeTsTipHtml: '<b>TypeScript Debugger</b> · Port 9999<br>Hermes Inspector of the RSG 2.0 app<span class="rds-tip-hint">On: installs wait for it and attach on every launch.</span>',
  runtimeBrsOffHint: 'BrightScript debugging is off for this device. Turn it on to install with the debug protocol (8081) enabled and attach automatically on every launch — the same knob as Dev App → Auto Connect → BRS.',
  runtimeTsOffHint: 'TypeScript debugging is off. Turn it on to install with the inspector wait (9999) and attach on every launch — the same knob as Dev App → Auto Connect → TS.',
  /** Settings → RSG 2.0 → "Enable TypeScript Debugger" is off: the pane's notice, the Dev App knob's tooltip, main's attach refusal. */
  runtimeTsMasterOffHint: 'The TypeScript Debugger is turned off in Settings → RSG 2.0 → Enable TypeScript Debugger.',
  tsExceptionPaused: (message: string): string => `Paused on an uncaught exception: ${message}`,
  replPlaceholderTs: 'Evaluate JavaScript in the app (global scope) — e.g. showcase.state()',
  tsPausedAlert: (device: string, loc: string): string => `${device} — TypeScript paused${loc ? ` at ${loc}` : ''}`,

  // Cross-tab stop alerts (a device halts while you're on another tab / section).
  stoppedAlert: (device: string, loc: string): string => `${device} stopped${loc ? ` at ${loc}` : ''}`,
  stoppedAlertError: (device: string, loc: string): string => `${device} — runtime error${loc ? ` at ${loc}` : ''}`,
  stoppedTabTooltip: (loc: string): string => `⏸ Stopped${loc ? ` at ${loc}` : ''}`,
} as const;
