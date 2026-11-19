/** UI strings for the Dev App panel (password auth, sideloading, screenshots, quick remote, Device Performance metrics). */
export const devApp = {
  // ── Password auth (password-auth.ts) ──────────────────────────────────────
  authenticated: 'Authenticated',
  notAuthenticated: 'Not Authenticated',
  verify: 'Verify',
  enterDeveloperPassword: 'Enter a developer password.',
  verificationNoResponse: 'Verification failed — no response from the Dev App.',

  // ── Quick remote (quick-remote.ts) ────────────────────────────────────────
  sendText: 'Send Text',
  sending: 'Sending...',

  // ── Screenshots (screenshots.ts) ──────────────────────────────────────────
  captureDisabledTitle: 'Launch the sideloaded Dev App on the device to capture a screenshot.',
  launchBeforeCapture: 'Launch the Dev App on the device before capturing a screenshot.',
  capturing: 'Capturing...',
  capture: 'Capture',
  copiedTitle: 'Copied!',
  copyScreenshot: 'Copy Screenshot',
  saveScreenshotAs: 'Save Screenshot As…',
  clearScreenshot: 'Clear Screenshot',
  copiedToClipboard: '✓ Copied to clipboard',
  savedTo: (filePath: string): string => `✓ Saved to: ${filePath}`,
  failedToCopy: (detail: string): string => `Failed to copy: ${detail}`,
  couldNotGetCanvasContext: 'Could not get canvas context',
  couldNotEncodeScreenshot: 'Could not encode screenshot',
  screenshotPreviewTitle: 'Screenshot',

  // ── RCE live video (rce-video.ts, screenshots.ts RCE branch, index.ts) ────
  captureSuccess: 'Captured!',
  rceStreamNotReady: 'The video stream is not ready yet.',
  rceVideoConnecting: 'Connecting to the video stream…',
  rceVideoReconnecting: 'Reconnecting to the video stream…',
  rceVideoStopped: 'Video stream stopped — the device is no longer running.',
  rceVideoError: (detail: string): string => `Video stream error: ${detail}`,
  rceVolumeLabel: 'Volume',
  rceMuteLabel: 'Mute',
  rceUnmuteLabel: 'Unmute',
  rceDeviceScreenRelay: 'Screen Relay',
  rceGalleryButton: 'Screenshots',
  rceGalleryTitle: 'Session Screenshots',
  rceGalleryEmpty: 'No screenshots captured yet this session.',
  rceGalleryCapturedAt: (time: string): string => `Captured ${time}`,
  downloadAll: 'Download All',
  clearAll: 'Clear All',

  // ── Sideloaded app card (sideloaded-app.ts) ───────────────────────────────
  versionLabel: 'Version:',
  unknown: 'Unknown',
  noChannelSideloaded: 'No App currently sideloaded',
  launching: 'Launching',
  selectPackageToReplace: 'Select Package to Replace',
  passwordRequired: 'Developer Password required',
  deleting: 'Deleting…',
  deleted: 'Deleted',
  deleteFailed: 'Delete Failed',
  launch: 'Launch',

  // ── Sideloading (sideloading.ts) ──────────────────────────────────────────
  dragDropUnavailable: 'Drag and drop is not available in this build',
  selectFileAndPassword: 'Please select a file and enter your developer password',
  installing: 'Installing...',
  install: 'Install',
  installed: 'Installed',
  installFailed: 'Install Failed',
  // Dev App card footer: per-device flags honored on Install and Launch.
  autoConnect: 'Auto Connect',
  autoConnectConsole: '8085',
  autoConnectConsoleTitle: 'Connect the Console (8085) on Install and Launch.',
  autoConnectDebugger: 'BRS',
  autoConnectDebuggerTitle: 'Install with the BrightScript debug protocol (8081) enabled and attach the Debugger.',
  autoConnectTsDebugger: 'TS',
  autoConnectTsDebuggerTitle: 'Install with the TypeScript debugger (9999) enabled and attach it on Install and Launch.',
  rsgBadge: 'RSG 2.0',
  rsgBadgePackageTitle: 'The installed package is an RSG 2.0 (TypeScript) app.',
  hbcPackageWarning: 'Hermes bytecode package: retail Rokus refuse to launch .hbc without the rsg_typescript device token. Rebuild without --compile-ts for a JavaScript package.',
  unknownError: 'Unknown error',
  deleteSideloadedChannelConfirm: 'Delete Sideloaded App?',
  deleteSideloadedChannelBody: "Removes the sideloaded app and its dev registry from the device. This can't be undone.",

  // Shared between screenshots + sideloading
  pleaseEnterDeveloperPassword: 'Please enter your developer password',

  // ── Channel performance parse messages (remote-metrics-charts.ts) ─────────
  channelPerfUnavailable: (err: string): string => `Channel Performance unavailable: ${err}`,
  channelPerfUnavailableFailed: 'Channel Performance unavailable (status failed).',
  chartAxisNow: 'now',

  // ── Device Performance Action Script capture (device-metrics-performance-step.ts) ──
  captionCpuGraph: 'CPU Usage (Graph)',
  captionCpuProcess: 'CPU Usage (Process)',
  captionSystemMemory: 'Memory Usage (System)',
  captionGraphicsMemory: 'Memory Usage (Graphics)',
  captionObjectsCount: 'BrightScript Objects (Count)',
  captionObjectsMemory: 'BrightScript Objects (Memory)',
  captionFrameRate: 'Frame Rate',
  captionSceneGraphNodes: 'SceneGraph Nodes',
  captionRegistryUsage: 'Registry Usage',
  captionRendezvous: 'SceneGraph Rendezvous',
  captionBeacons: 'App Beacons',
  invalidChartType: 'Invalid Device Performance chart type.',
  developerModeRequired: 'Developer Mode must be enabled on this device to capture performance metrics.',
  remoteMetricsRootNotFound: 'Remote metrics root not found for this device tab.',
  performanceCardNotFound: (selector: string): string => `Performance card not found: ${selector}`,
  performanceCardNoVisibleBounds:
    'Performance card has no visible bounds. Turn on “Show Device Performance” on the Remote Section.',
  chartRasterizeFailed: 'Chart rasterize failed (empty or invalid data URL).',
  canvasUnavailable: 'Canvas unavailable',
  couldNotDecodeCaptureForScaling: 'Could not decode capture for export scaling',
  devicePerfHidden:
    'Device Performance cards are hidden. On the Remote Section, turn on “Show Device Performance”, then run this step again.',
  couldNotShowDevicePerf:
    'Could not show Device Performance automatically. On the Remote Section, turn on “Show Device Performance”, then run this step again.',
  stopped: 'Stopped',
  couldNotCaptureDevicePerf:
    'Could not capture Device Performance cards. Ensure they are visible and the window is not minimized.',
  devicePerfAutoEnabledSummary:
    'Show Device Performance was turned on automatically for this step.',
  skippedNoProcStat: (caption: string): string =>
    `Skipped "${caption}" capture — device has not produced <proc-stat> yet (requires Roku OS 15.2+).`,
  skippedNoGraphics: (caption: string): string =>
    `Skipped "${caption}" capture — device did not return r2d2-bitmaps data.`,
  skippedNotConfigured: (caption: string): string => `Skipped "${caption}" capture — this chart is not selected for Device Performance on this device.`,

  // ── Device metrics: chart export button (device-metrics.ts) ───────────────
  exportAsJson: 'Export as JSON',
  exportAsCsv: 'Export as CSV',
  exportAsImage: 'Export as Image',
  exportHeapSnapshot: 'Export Heap Snapshot',
  exportHeapSnapshotDialogTitle: 'Save Heap Snapshot',
  exportCpuDialogTitle: 'Export CPU Usage Data',
  exportMemoryDialogTitle: 'Export Memory Usage Data',
  exportObjectsDialogTitle: 'Export BrightScript Objects Data',
  exportChartDialogTitleFor: (chart: string): string => `Export ${chart} Data`,
  nothingToExportYet: 'Nothing to export yet',
  exportedTo: (filePath: string): string => `✓ Exported to: ${filePath}`,
  exportFailed: (detail: string): string => `Export failed: ${detail}`,

  // ── Device metrics: process-state labels (device-metrics.ts) ──────────────
  stateRunning: 'Running',
  stateSleeping: 'Sleeping',
  stateIdle: 'Idle',
  stateTracingStop: 'Tracing Stop',
  stateDiskWait: 'Disk Wait',
  stateStopped: 'Stopped',
  stateZombie: 'Zombie',
  stateDead: 'Dead',

  // ── Device metrics: objects resource monitor ──────────────────────────────
  updatedAt: (time: string): string => `Updated: ${time}`,
  memoryEstimatedHint:
    'Memory is estimated from object counts and chanperf (“used”) memory when the device does not send per-type bytes.',
  totalBrightScriptObjects: 'Total BrightScript Objects',

  // ── Device metrics: header perf strip ─────────────────────────────────────
  latestDevicePerfTitle: 'Latest Device Performance (Click to Open Remote)',

  // ── Device metrics: CPU process table ─────────────────────────────────────
  processLabel: 'Process',
  waitingForProcStat: 'Waiting for proc-stat sample…',
  stateFieldLabel: 'State',
  channelUptime: 'App Uptime',
  sinceFirstObserved: 'Since first observed',
  userCpuTime: 'User CPU Time',
  kernelCpuTime: 'Kernel CPU Time',
  childCpuTime: 'Child CPU Time',
  childFaults: 'Child Faults',
  minorMajor: 'Minor/Major',
  clockTickRate: 'Clock Tick Rate',
  minorFaults: 'Minor Faults',
  majorFaults: 'Major Faults',
  stableFor: (duration: string): string => `Stable for ${duration}`,
  childCpuTimeSecondary: (user: string, kernel: string): string => `User ${user}, kernel ${kernel}`,

  // ── Device metrics: chart hover series labels ─────────────────────────────
  hoverTotal: 'Total',
  hoverUser: 'User',
  hoverKernel: 'Kernel',
  hoverUsed: 'Used',
  hoverResident: 'Resident',
  hoverAnonymous: 'Anonymous',
  hoverShared: 'Shared',
  hoverFile: 'File',
  hoverSwap: 'Swap',
  hoverLimit: 'Limit',
  hoverTexture: 'Texture',
  hoverGfxSystem: 'System',

  // ── Bitmaps modal (bitmaps-modal.ts) ───────────────────────────────────────
  bitmapsModalTitle: 'Graphics Bitmaps',
  bitmapsFooterTotal: 'Total',
  bitmapsFooterCount: (count: number): string => `${count} bitmap${count === 1 ? '' : 's'}`,
  bitmapsModalEmpty: 'No bitmap data yet.',
  bitmapsColName: 'Name',
  bitmapsColDimensions: 'Dimensions',
  bitmapsColBpp: 'BPP',
  bitmapsBppTooltip: 'Bits per pixel',
  bitmapsUpdatedAt: (timeStr: string, ago: string): string => `Updated ${timeStr} (${ago})`,
  bitmapsUpdatedAtPlain: (timeStr: string): string => `Updated ${timeStr}`,
  bitmapsUpdatedNever: 'Not yet updated',
  bitmapsAgoSeconds: (s: number): string => `${s}s ago`,
  bitmapsAgoMinutes: (m: number): string => `${m}m ago`,
  bitmapsColSize: 'Size',

  // ── Device metrics: error toasts ──────────────────────────────────────────
  chanperfRequestFailed: 'chanperf request failed',
  couldNotParseChanperf: 'Could not parse Channel Performance (Dev Mode / ECP / chanperf).',
  objectCountsFailed: 'Object counts failed',
  deviceMetricsUnavailable: 'Device Metrics unavailable',

  // ── Device metrics: objects empty states ──────────────────────────────────
  objectsEmptyBackground:
    'No BrightScript object breakdown while the Dev App is in the background. Launch or switch to the Dev App on the device — metrics and object counts update only when it is in the foreground.',
  objectsEmptyNoForeground:
    'No BrightScript object breakdown yet. After the connection reports the foreground App, launch the Dev App if you need sideloaded Dev App object counts.',
  objectsEmptyNoCounts:
    'No BrightScript object breakdown yet. Ensure Control by Mobile Apps (Network Access) is enabled and the foreground App exposes object counts.',
  objectsThreadGone: (thread: string): string =>
    `${thread} is no longer running. Pick another thread, or All, from the thread list.`,
  objectsThreadsNeedOs: 'Per-thread objects need Roku OS 14.6 or later on the device.',
  objectsThreadsNeedRelay:
    'Per-thread objects need an updated RDS Relay at this location. The current relay drops the query parameter that asks the device for them.',
  objectsThreadsUnavailable: 'This device did not report per-thread objects.',

  // ── Device metrics: extra Resource Monitor cards ──────────────────────────
  sgnodesTotal: 'Total SceneGraph Nodes',
  perfWaiting: 'Waiting for the first sample…',
  perfNotReported: 'Not reported by this device.',
  perfDeviceReports: (error: string): string => `Device reports: ${error}`,
  perfTrackingStarting: 'Starting tracking on the device…',
  perfTrackingDropped: (n: number): string => `Tracking · ${n} dropped`,
  perfNotTracking: 'Not tracking',
  perfInspectorConnecting: 'Connecting to the Hermes inspector…',
  perfInspectorUnreachable: 'Could not reach the Hermes inspector on this device. RDS keeps retrying while the RSG 2.0 app runs.',
  perfInspectorRefused: (n: number): string => `Port 9999 refused · ${n} attempts`,
  perfStateLiveTip: 'Hermes inspector attached — reading live',
  jsCpuBusyOf: (pct: string, window: string): string => `Busy ${pct} of the last ${window}`,
  jsCpuFunctionsStatus: (n: number, window: string): string => `Self time over the last ${window} · ${n} functions seen`,
  jsAllocFunctionsStatus: (size: string, window: string): string => `${size} allocated in the last ${window}`,
  jsCpuFunctionsEmpty: (window: string): string => `No JavaScript activity in the last ${window}`,
  jsAllocFunctionsEmpty: (window: string): string => `No allocations sampled in the last ${window}`,
  jsFnTipSelf: (ms: string): string => `Self time: ${ms}`,
  jsFnTipShare: (pct: string): string => `Share of busy time: ${pct}`,
  jsFnTipSamples: (n: number): string => `Samples: ${n}`,
  jsAllocTipBytes: (size: string): string => `Allocated: ${size}`,
  jsAllocTipShare: (pct: string): string => `Share of allocations: ${pct}`,
  jsAllocColumnTip: (size: string): string => `Allocated ${size} since the previous poll`,
  jsHeapGcLegend: (n: number, ago: string): string => `${n} · ${ago} ago`,
  jsGcToast: (size: string): string => `Garbage collected · JS heap now ${size}`,
  captionJsHeap: 'JS Heap',
  captionJsCpu: 'JS CPU',
  captionJsAllocations: 'JS Allocations',
  perfEmptyBackground: 'Paused while the Dev App is in the background. Launch or switch to it on the device to resume.',
  beaconsEmpty:
    'No beacons since tracking started. The device records them from now on: exit and relaunch the app for the launch, load and splash beacons, or start playback for VOD Start.',
  beaconColName: 'Beacon',
  beaconColDuration: 'Duration',
  beaconColWhen: 'Completed',
  beaconStartedAt: (time: string): string => `started ${time}`,
  rdvColSite: 'Call Site',
  rdvColCount: 'Count',
  rdvColBlocked: 'Blocked',
  rdvColLast: 'Last',
  rdvSitesEmpty: 'No rendezvous since tracking started.',
  rdvMoreSites: (n: number): string => `+${n} more`,
  rdvClickToCopy: 'Click to Copy',
  listColType: 'Type',
  listColShare: '%',
  beaconLabels: {
    appLaunch: 'App Launch',
    appCompile: 'App Compile',
    appLoad: 'App Load',
    appSplash: 'Splash Screen',
    appResume: 'App Resume',
    appSuspend: 'App Suspend',
    appExit: 'App Exit',
    epgLaunch: 'EPG Launch',
    vodStart: 'VOD Start',
    liveChannelChange: 'Live Channel Change'
  },

  // ── Device metrics: launch + paused nav ───────────────────────────────────
  launchingProgress: 'Launching…',
  launchFailed: 'Launch failed',
  pausedSideloadFull: 'Device Performance is paused until the Dev App is sideloaded.',
  pausedSideloadShort: 'Sideload to resume',
  pausedLaunchFull: 'Device Performance is paused until the Dev App is launched.',
  pausedLaunchShort: 'Launch to resume',
  pausedUnknownFull: 'Device Performance is paused until the Dev App is in the foreground.',
  pausedUnknownShort: 'Device Performance Paused',
  pausedAppFull: (app: string): string => `Device Performance is paused until ${app} is in the foreground.`,
  bringAppToForegroundTitle: (app: string): string => `Bring ${app} to the foreground on the device to enable Device Performance.`,
  perfEmptyBackgroundApp: (app: string): string => `Paused while ${app} is in the background. Launch or switch to it on the device to resume.`,
  objectsEmptyBackgroundApp: (app: string): string => `No BrightScript object breakdown while ${app} is in the background. Launch or switch to it on the device — counts update only when it is in the foreground.`,
  bringDevAppToForegroundTitle:
    'Bring the Dev App to the foreground on the device to enable Device Performance.',
  showDevicePerfAutoOnToast:
    'Show Device Performance was turned on so an Action Script could capture charts.',

  // ── Native dialogs + IPC results (main: dev-app-handlers.ts) ──────────────
  selectRokuChannelPackageTitle: 'Select Roku App Package',
  rokuChannelPackageFilter: 'Roku App Package',
  saveScreenshotDialogTitle: 'Save Screenshot',
  imagesFilter: 'Images',
  screenshotCapturedToast: 'Screenshot captured!',
  sideloadWrongTypeError: 'Select a .zip or .pkg Roku App package',
  failedToSaveScreenshot: (detail: string): string => `Failed to save screenshot: ${detail}`,

  // ── Rebuild & Install errors (main: rsg-rebuild-handlers.ts) ──────────────
  rsgRebuildErrNoIp: 'A device IP is required.',
  rsgRebuildErrAlreadyRunning: 'A rebuild is already running for this device.',
  rsgRebuildErrNoProject: 'No RSG 2.0 project is known for this device — install its zip from the project folder first.',
  rsgRebuildErrNoPkgDir: 'Build finished but no dist-<kind>/pkg-dir with a manifest was found.',
  rsgRebuildErrStart: (exec: string, detail: string): string => `Could not start rk (${exec}): ${detail}`,
  rsgRebuildErrExit: (code: string, tail: string): string => `rk dev exited with code ${code}${tail ? ` — ${tail}` : ''}`,
  // ── Project line (rsg-project-line.ts) + project link IPC (main: rsg-rebuild-handlers.ts) ──
  rsgLinkProject: 'Link Project Folder…',
  rsgLinkProjectDialogTitle: 'Select the RSG 2.0 Project Folder (the one holding roku-config.ts)',
  rsgLinkErrNoConfig: (dir: string): string => `No roku-config.ts in ${dir} or its parent folders.`,
  rsgLinkErrOff: 'Project folders are off: turn on Settings → RSG 2.0 → Link Project Folders.',
  rsgRebuildInstall: 'Rebuild & Install',
  rsgRebuilding: 'Rebuilding…',
  rsgRebuildFailed: 'Rebuild Failed',
  rsgProjectMenuTitle: 'Project Folder',
  rsgProjectChange: 'Change Project Folder…',
  rsgProjectOpen: 'Open Project Folder',
  rsgProjectRecent: 'Recent Projects',
  rsgProjectUnlink: 'Unlink Project',
  rsgProjectNoBuild: 'No build output yet — Rebuild & Install creates it',
  rsgProjectLinkedMap: (name: string): string => `Linked to ${name} — source map found`,
  rsgProjectLinkedNoBuild: (name: string): string => `Linked to ${name} — no build output yet; Rebuild & Install creates it`,
  rsgProjectUnlinked: 'Project folder unlinked',
} as const;
