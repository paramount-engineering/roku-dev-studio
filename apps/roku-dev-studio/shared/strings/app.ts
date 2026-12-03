/**
 * UI strings for the main app shell (renderer/app.ts): device sidebar cards,
 * device tabs, connect/scan flow, remote-location + server-info modals, device
 * hardware-image modal, Apps tab, ECP/Control-by-Mobile-Apps warnings, toasts,
 * and dialogs.
 *
 * Parametrized strings are functions returning the composed text — the standard
 * way to keep interpolation translatable without a runtime format library.
 */
export const app = {
  // Generic display fallbacks
  notAvailable: 'N/A',
  unknown: 'Unknown',
  unknownError: 'Unknown error',
  unknownRoku: 'Unknown Roku',
  rokuDevice: 'Roku device',
  remote: 'Remote',

  // Scan button (sidebar + title bar)
  scan: 'Scan',

  // Remote locations — sidebar section
  statusOffline: 'Offline',
  connecting: 'Connecting...',
  serverInfoTitle: 'Server Info',
  deviceCount: (n: number): string => `${n} device${n !== 1 ? 's' : ''}`,
  scanningForDevices: 'Scanning for devices...',
  connectingToRelayServer: 'Connecting to Relay Server...',
  serverOffline: 'Server Offline',
  noRokuDevicesFound: 'No Roku devices found',
  confirmRemoveLocation: (name: string): string => `Remove location "${name}"?`,
  removeLocationBody: "Its devices are disconnected and the saved connection details are forgotten. This can't be undone.",

  // Add-location flow (errors surfaced via alert)
  locationHostExists: (host: string, name: string): string =>
    `A location with host "${host}" already exists ("${name}").`,
  locationServerExists: (name: string): string =>
    `A location with this server address already exists ("${name}").`,
  unableToConnectRelay:
    'Unable to connect to Relay Server. Please check the address and ensure the server is running.',
  failedToConnectRelay: 'Failed to connect to Relay Server',
  addLocation: 'Add Location',

  // Add-location flow — RCE tab (errors surfaced via alert, same as the RDS Relay tab above)
  rceNameRequired: 'A name is required.',
  rceTokenRequired: 'A token is required.',
  rceAccountExists: (name: string): string => `An RCE account named "${name}" already exists.`,
  rceTokenExists: (name: string): string => `This token is already added as "${name}".`,
  rceUserExists: (name: string): string => `This RCE account is already added as "${name}".`,
  locationForgetOnQuitTip: 'Forgotten on App Quit',
  rceNoStoredAccount: (name: string): string => `No stored RCE account named "${name}".`,
  rceAccountStatus: 'RCE Account',

  // RCE device lifecycle — Start/Stop
  rceStart: 'Start',
  rceStop: 'Stop',
  rceStarting: 'Starting…',
  // RCE-only quick actions (Quick Remote / Floating Remote / Remote tab), mirroring Roku's own
  // RCE dashboard's "Wake device" / "Dev mode" buttons.
  rceWakeDevice: 'Wake Device',
  rceDevMode: 'Dev Mode',
  rceStatusOff: 'Off',
  rceNoStartableSnapshot: 'No usable snapshot or firmware version found for this device.',
  rceNoInstanceUrl: 'Device has no instance URL — is it still running?',
  rceNoLongerRunning: 'Device is no longer running.',
  rceDevPasswordRequired: 'A developer password is required.',

  // RCE "Start device" modal (Start button's split-button caret — POST /devices/{id}/start options)
  rceStartDeviceOptions: 'Options',
  rceStartDeviceOptionsAria: 'Start Device Options',
  rceStartDeviceModalTitle: (name: string): string => `Start RCE Device: ${name}`,
  rceStartDevice: 'Start Device',
  rceMaxRunTime: 'Max Run Time',
  rceMaxRunTimeHour: 'Hour',
  rceMaxRunTimeMin: 'Min',
  rceMaxRunTimeHint: 'Up to 48 hours',
  rceFirmwareVersion: 'Firmware Version',
  rceFirmwareSelectPlaceholder: 'Select Firmware',
  rceFirmwareNoData: 'No firmware data',
  rceFirmwareRequired: 'Please select a firmware version.',
  rceFirmwareRetired: (id: string): string => `This device's firmware (${id}) is no longer available — please select a different one.`,
  rceFirmwareUnavailable: (id: string): string =>
    `Firmware ${id} is no longer available for this device — click the dropdown next to Start to pick a different one.`,
  rceUseThisSnapshot: 'Use this Snapshot',
  rceSnapshotAria: 'Snapshot',
  rceSnapshotSelectPlaceholder: 'Select Snapshot',
  rceSnapshotInitialOption: 'Initial Snapshot',
  rceSnapshotLoadFailed: 'Could not load snapshots — using default.',
  rceSnapshotStarted: 'Started',
  rceSnapshotReady: 'Ready',
  rceSnapshotLive: 'Live',
  rceSnapshotBase: 'Base',

  // RCE user info modal ("User Info" button, GET /user/me)
  // "Roku Cloud Emulator" is the product name — stays untranslated in every locale (see rceIntro
  // in modals.ts for the same precedent).
  rceCloudEmulatorTitle: 'Roku Cloud Emulator',
  rceUserInfoTitle: 'User Info',
  rceUserInfoOrganization: 'Organization',
  rceUserInfoName: 'User',
  rceUserInfoEmail: 'Email',
  rceUserInfoDevices: 'Devices',
  rceUserInfoSnapshots: 'Snapshots',
  rceUserInfoMaxRuntime: 'Max Runtime',
  rceUserInfoDevicesValue: (used: number, max: number): string => `${used} / ${max}`,
  rceUserInfoRuntimeValue: (hours: number): string => `${hours}h`,
  rceUserInfoLoadFailed: 'Failed to load user info.',
  rceUserInfoLoading: 'Loading user info...',

  // RCE user info modal — usage chart (GET /usage/owner, falls back to /usage/user)
  rceUsageHeading: 'Usage — Last 7 Days',
  rceUsageHoursValue: (hours: number): string => `${hours}h`,
  rceUsageBarTooltip: (dateLabel: string, hoursLabel: string): string => `${dateLabel}: ${hoursLabel}`,

  // RCE device info modal (opened from the device card's icon)
  rceDeviceInfoTitle: 'Device Info',
  rceDeviceInfoCreated: 'Created',
  rceDeviceInfoLastSnapshot: 'Last Snapshot',
  rceDeviceInfoNote: 'Note',
  rceDeviceInfoInstanceId: 'Instance ID',
  rceDeviceInfoDurationValue: (h: number, m: number): string => (h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`),

  // Server capabilities modal
  // Grouped by relatedness, then by importance within each group: core control/read/launch
  // first, visual feedback next, the dev-tooling pipeline (sideload -> console -> debugger ->
  // App Connector) after that, and the standalone advanced/security capability last.
  serverCapabilities: {
    remote: { label: 'Remote Control', desc: 'Keypress and Navigation Commands' },
    query: { label: 'Query', desc: 'Device Info, Media Player Status' },
    apps: { label: 'Apps', desc: 'List and Launch Installed Apps' },
    deepLink: { label: 'Deep-Link', desc: 'Launch Content with Parameters' },
    screenshot: { label: 'Screenshot', desc: 'Capture Device Screen' },
    screenRelay: { label: 'Screen Relay', desc: 'Live Video Feed of the Device Screen' },
    devApp: { label: 'Dev App', desc: 'Sideload Development Apps' },
    console: { label: 'Console', desc: 'BrightScript Debug Output' },
    debugger: { label: 'Debugger', desc: 'Breakpoints, Step Execution, Variable Inspection' },
    tsDebugger: { label: 'TypeScript Debugger', desc: 'Hermes Inspector on Port 9999, Breakpoints, JS Heap' },
    appConnector: { label: 'App Connector', desc: 'RALE TrackerTask Integration' },
    networkInspector: { label: 'Network Inspector', desc: 'Capture DNS/SNI/HTTP + MITM Proxy' }
  },
  capSupported: 'Supported',
  capNeedsRoot: 'Needs Root',
  capNotSupported: 'Not Supported',
  serverVersionTitle: 'Remote Server version',
  apiVersionTitleHtml: 'Remote Server <code>roku-dev-studio-api</code> version',
  capabilitiesHeading: 'Capabilities',

  // Device cards + tabs
  devBadge: 'Dev',
  remoteOff: 'Remote Off',
  ecpBadgeDisabledTitle: 'Control by Mobile Apps is disabled',
  ecpLimited: 'ECP Limited',
  ecpBadgeLimitedTitle: 'ECP Limited: Text, App Launch, and Query Work; Full Keypress may not',
  deviceTypeTv: 'TV',
  deviceTypeStb: 'STB',
  labelType: 'Type',
  labelIp: 'IP',
  labelModel: 'Model',
  labelSerial: 'Serial',
  labelSw: 'SW',
  labelStatus: 'Status',
  labelFirmware: 'Firmware',
  labelSnapshots: 'Snapshots',
  expand: 'Expand',
  minimize: 'Minimize',
  atLocation: (value: string, location: string): string => `${value} @ ${location}`,

  // Device context menu
  copyDeviceName: 'Copy Device Name',
  copyIpAddress: 'Copy IP Address',
  copyModelNumber: 'Copy Model-Number',
  copySerialNumber: 'Copy Serial-Number',
  copyAllDetails: 'Copy All Details',
  deviceDetails: (d: {
    deviceName?: string;
    ip?: string;
    modelName?: string;
    modelNumber?: string;
    serialNumber?: string;
    softwareVersion?: string;
    deviceId?: string;
    networkType?: string;
    wifiMac?: string;
  }): string =>
    `Device Name: ${d.deviceName}
IP Address: ${d.ip}
Model Name: ${d.modelName}
Model-Number: ${d.modelNumber}
Serial-Number: ${d.serialNumber}
Software Version: ${d.softwareVersion || 'N/A'}
Device ID: ${d.deviceId || 'N/A'}
Network Type: ${d.networkType || 'N/A'}
WiFi MAC: ${d.wifiMac || 'N/A'}`,

  // Offline / connection state
  deviceOffline: 'Device Offline',
  unableToConnectDevice: 'Unable to connect to this Roku device.',
  retryConnection: 'Retry Connection',

  // Device hardware-image modal
  labelScreenSize: 'Screen Size',
  labelOsVersionBuild: 'OS Version & Build',
  labelDeveloperPassword: 'Developer Password',
  checkForUpdates: 'Check for Updates',
  restartDevice: 'Restart Device',
  checkForUpdatesLabel: 'Check for Updates',
  restartDeviceLabel: 'Restart Device',
  deviceImageAria: (name: string): string => `${name} — device image`,
  deviceImageNotFetched: 'Device image could not be fetched.',
  viewLargerImage: (name: string): string => `View larger image: ${name}`,
  deviceIpUnavailable: 'Device IP is unavailable.',
  setDevPasswordFirst: 'Set this device’s developer password first (Dev App tab).',
  actionSucceeded: (label: string): string => `${label} succeeded.`,
  actionFailed: (label: string): string => `${label} failed.`,
  actionFailedWith: (label: string, err: string): string => `${label} failed: ${err}`,
  deviceInfoPanelTitle: 'Device Info',
  deviceInfoUnavailable: 'Device info unavailable.',
  networkTypeWifi: 'Wi-Fi',
  networkTypeEthernet: 'Ethernet',
  refreshDeviceInfo: 'Refresh Device Info',

  // Apps tab
  installedApps: 'Installed Apps',
  installedAppsAndTvInputs: 'Installed Apps and TV Inputs',
  rawListOfApps: 'Raw List of Apps',
  appsAndInputsList: 'Apps and Inputs List',
  appTileTitle: (name: string, id: string): string =>
    `${name}\nID: ${id}\nClick to launch, or drag onto an App ID field`,
  switchToInput: (name: string): string => `Switch to ${name}`,
  failedToLoadApps: 'Failed to load apps:',
  errorPrefix: 'Error:',
  installedAppsHeader: 'INSTALLED APPS',
  inputsHeader: 'INPUTS',
  copied: 'Copied!',
  copyList: 'Copy List',

  // Auto-connect toasts
  connectedAutomatically: (label: string): string => `Connected to ${label} automatically.`,
  connectedMultipleAutomatically: (count: number): string =>
    `Connected to ${count} saved devices automatically.`,

  // Sidebar card for a connected device the probe can't reach: a disabled status replaces the action.
  offlineStatus: 'Offline',

  // Automatic scans — start toast names the trigger; completion toast only when the list changed.
  autoScanReasonOffline: (label: string): string => `${label} went offline. Rescanning local devices.`,
  autoScanReasonOnline: (label: string): string => `${label} is back online. Rescanning local devices.`,
  autoScanReasonResume: 'Computer woke from sleep. Rescanning local devices.',
  autoScanReasonBackground: (duration: string): string => `App was in the background for ${duration}. Rescanning local devices.`,
  autoScanReasonNetwork: 'Network changed. Rescanning local devices.',
  autoScanReasonRemoteOnline: (location: string): string => `${location} is back online. Refreshing its devices.`,
  autoScanReasonRemoteDeviceOffline: (label: string, location: string): string => `${label} went offline. Refreshing ${location}.`,
  autoScanReasonRemoteDeviceOnline: (label: string, location: string): string => `${label} is back online. Refreshing ${location}.`,
  autoScanBurst: (clauses: string): string => `${clauses}. Rescanning local devices.`,
  autoScanBurstOffline: (n: number): string => `${n} device${n === 1 ? '' : 's'} went offline`,
  autoScanBurstOnline: (n: number): string => `${n} device${n === 1 ? '' : 's'} came back online`,
  autoScanBurstResume: 'computer woke from sleep',
  autoScanBurstBackground: 'app returned from the background',
  autoScanBurstNetwork: 'network changed',
  autoScanFound: (n: number): string => `Found ${n} new device${n === 1 ? '' : 's'}.`,
  autoScanRetired: (n: number): string => `Removed ${n} device${n === 1 ? '' : 's'} no longer on the network.`,
  autoScanFoundAndRetired: (found: number, removed: number): string => `Found ${found} new device${found === 1 ? '' : 's'}, removed ${removed}.`,
  autoScanDurationMin: (m: number): string => `${m} min`,
  autoScanDurationHrMin: (h: number, m: number): string => `${h} hr ${m} min`,

  // Manual connect
  couldNotConnectToIp: (ip: string): string =>
    `Could not connect to ${ip}. Make sure the Roku device is on and accessible.`,
  connectionError: (err: string): string => `Connection error: ${err}`,

  // Custom title bar
  windowControlsUnavailable: 'Window controls are unavailable. Quit and restart Roku Dev Studio.',
  restoreDown: 'Restore Down',
  maximize: 'Maximize',

  // Log file
  couldNotOpenLogFile: (err: string): string => `Could not open log file: ${err}`,

  // File drag & drop onto the main window (main-window-file-drop.ts)
  fileDropOverlayReadyOne: (viewerLabel: string): string => `Drop to open in ${viewerLabel}`,
  fileDropOverlayReadyMany: 'Drop to open',
  fileDropOverlayUnsupported: 'Unsupported file type',
  fileDropOverlayGeneric: 'Drop files to open',
  fileDropLogViewerLabel: 'Log Viewer',
  fileDropNetworkSessionViewerLabel: 'Network Session Viewer',
  fileDropOpenedOne: (name: string, viewerLabel: string): string => `Opened "${name}" in ${viewerLabel}`,
  fileDropOpenedMany: (count: number): string => `Opened ${count} files`,
  fileDropOpenedWithSkipped: (openedCount: number, unsupportedCount: number): string =>
    `Opened ${openedCount} file${openedCount === 1 ? '' : 's'}, skipped ${unsupportedCount} unsupported`,
  fileDropUnsupportedOne: (name: string): string => `"${name}" is not a supported file type`,
  fileDropUnsupportedMany: (count: number): string => `${count} unsupported files — nothing opened`,
  fileDropFailed: 'Could not open the dropped file(s)',

  // Help modal
  searchHelpGuide: 'Search Help & Guide',

  // ECP / Control by Mobile Apps warnings
  ecpWarnDisabledTitle: 'Control by Mobile Apps Disabled',
  ecpWarnDisabledDesc:
    'Remote control is off. Enable "Control by Mobile Apps" → Network Access on your Roku device to use remote, apps, and text input.',
  ecpWarnLimitedTitle: 'Control by Mobile Apps: Limited',
  ecpWarnLimitedDesc:
    'Basic remote and text input work, but some app queries and full remote keypress may not be available—set Network Access to <strong>Permissive</strong> or <strong>Enabled</strong> for full functionality.',
  ecpWarnSubnetTitle: 'Permissive: Check Network',
  ecpWarnSubnetDesc:
    'Permissive mode accepts commands only from the same subnet. Your machine may be on a different subnet; if commands fail, check your network.',

  // App Connector / TrackerTask
  trackerTaskSaved: 'TrackerTask.xml saved successfully!',
  failedToSaveTrackerTask: 'Failed to save TrackerTask.xml:',
  errorSavingTrackerTask: 'Error saving TrackerTask:',
  integrationInfoCopied: 'Integration info copied to clipboard!',
  failedToCopyClipboard: 'Failed to copy to clipboard',

  // App init
  appInitFailed: 'App initialization failed:',

  // ───────────────────────────────────────────────────────────────────────
  // Static index.html markup (filled by applyI18n). Inline English is kept as
  // the fallback; these mirror it (with ui-text-casing applied to labels).
  // ───────────────────────────────────────────────────────────────────────

  // Title bar
  titleBarToggleSidebar: 'Toggle Sidebar',
  titleBarScanTitle: 'Scan for Local and Remote Devices',
  titleBarScanAria: 'Scan for Devices',
  titleBarHelpTitle: 'Help & User Guide',
  titleBarDevicesPeekTitle: 'Show Devices',
  titleBarDevicesPeekHideTitle: 'Hide Devices',
  titleBarHelpAria: 'Help and Guide',
  helpAndGuide: 'Help & Guide',
  floatingRemoteToggleTitle: 'Toggle a Floating Remote that follows you outside Remote and Dev App tabs',
  floatingRemoteToggleAria: 'Toggle Floating Remote',
  floatingRemote: 'Floating Remote',
  tryDemoAppTitle: 'Try the bundled Roku Dev Studio Showcase Demo App',
  tryDemoAppAria: 'Try Demo App',
  tryDemoApp: 'Try Demo App',
  appMenu: 'App Menu',
  zoomOut: 'Zoom Out',
  zoomIn: 'Zoom In',
  resetZoom: 'Reset Zoom to 100%',
  currentZoomAria: 'Current zoom; click to reset to 100%',

  // Sidebar — device discovery
  sidebarLocal: 'Local',
  manualConnect: 'Manual Connect',
  addRemoteLocation: 'Add Remote Location',
  viewLogsTitle: 'View Debug Logs (Desktop/roku-connector-debug.log)',
  viewLogs: 'View Logs',

  // Welcome panel
  welcomeSubtitle:
    'Discover Roku devices locally or via remote relays, sideload and deep-link Apps, debug live BrightScript with a streaming Telnet console, automate end-to-end test flows, and bring AI agents into your dev loop over MCP.',
  featureDeviceDiscovery: 'Device Discovery',
  featureDeviceDiscoveryDesc: 'Auto-discover Roku devices on your local network via SSDP.',
  featureAppsDeepLinking: 'Apps & Deep-Linking',
  featureAppsDeepLinkingDesc: 'Browse, launch apps, use Deep-Links with custom parameters.',
  featureDevAppDesc: 'Sideload dev Apps and auto-capture Dev App screenshots.',
  featureAppConnectorDesc: 'Execute BrightScript functions on a sideloaded app.',
  featureFiddle: 'Fiddle',
  featureFiddleDesc: 'Run BrightScript snippets on-device in a Monaco editor.',
  featureMcpServer: 'MCP Server',
  featureMcpServerDesc: 'Expose Roku Dev Studio to AI agents using MCP Server.',
  featureDeviceRemote: 'Device Remote',
  featureDeviceRemoteDesc: 'Full D-pad, media controls, and text input — like a real remote.',
  featureQueryDesc: 'Query device info, media-player state, and registry over ECP.',
  featureConsoleDesc: 'View BrightScript Debug Output via Telnet, plus other device ports.',
  featureActionScriptsDesc: 'Chain key presses, launches, and RALE calls into automated flows.',
  featureNetworkInspectorDesc: 'Inspect Dev App HTTP/HTTPS traffic via a MITM proxy.',
  featureRemoteLocations: 'Remote Locations',
  featureRemoteLocationsDesc: 'Connect to Roku devices via Relay Servers or a Roku Cloud Emulator.',

  // Device-panel tabs
  tabRemote: 'Remote',
  tabApps: 'Apps',
  tabQuery: 'Query',
  tabDevApp: 'Dev App',
  tabConsole: 'Console',
  tabAppConnector: 'App Connector',
  tabActionScripts: 'Action Scripts',
  tabNetwork: 'Network',

  // Device panel — performance strip & paused nav
  perfCpu: 'CPU',
  perfMem: 'Mem',
  perfObj: 'Obj',
  perfFps: 'FPS',
  perfNodes: 'Nodes',
  perfReg: 'Reg',
  perfRdv: 'Rdv',
  devicePerfPaused: 'Device Performance is paused until the Dev App is in the foreground.',
  devicePerfPausedShort: 'Device Performance Paused',
  launch: 'Launch',
  sideloadDevApp: 'Sideload Dev App',
  sideload: 'Sideload',

  // Shared warnings (Developer Mode / Control by Mobile Apps)
  developerModeNotEnabled: 'Developer Mode Not Enabled',
  ecpNotEnabledTitle: 'Control by Mobile Apps Not Enabled',
  howToEnable: 'How to Enable',
  devAppDevModeDesc: 'Dev App sideloading requires Developer Mode to be enabled on your Roku device.',
  queryDevModeDesc: 'Some query features may be limited. Enable Developer Mode for full access.',
  inspectorDevModeDesc: 'App Connector requires Developer Mode and a sideloaded App with TrackerTask.',

  // Remote Section
  keyboardShortcutsRemoteTitle: 'Keyboard Shortcuts for this Remote',
  keyboardShortcutsQuickRemoteTitle: 'Keyboard Shortcuts for Quick Remote',
  keyboardRemoteHelpAria: 'Keyboard Remote Shortcuts Help',
  showDevicePerformance: 'Show Device Performance',
  hideDevicePerformance: 'Hide Device Performance',
  devicePerformanceToggleTitle: 'Toggle Device Performance charts',
  devicePerformance: 'Device Performance',
  perfChartsBtnTitle: 'Choose Charts',
  perfChartsBtnAria: 'Choose Device Performance Charts',
  perfConfigureTitle: 'Configure Device Performance',
  perfConfigureAria: 'Configure Device Performance Charts and Options',
  perfNoCharts: 'No charts selected.',
  frameRate: 'Frame Rate',
  sceneGraphNodes: 'SceneGraph Nodes',
  sgnodesMetricsMode: 'SceneGraph Node Metrics Mode',
  registryUsage: 'Registry Usage',
  sgRendezvous: 'SceneGraph Rendezvous',
  appBeacons: 'App Beacons',
  legendFps: 'FPS',
  legendRendezvous: 'Rendezvous',
  legendBlockedMs: 'Blocked',
  toggleFps: 'Toggle FPS',
  fpsToggleTitle: 'Toggle On-Screen FPS meter',
  remoteBack: 'Back',
  remoteHome: 'Home',
  remoteOptions: 'Options',
  remoteReplay: 'Replay',
  remoteVolUp: 'Vol +',
  remoteMute: 'Mute',
  remoteVolDown: 'Vol -',
  remotePower: 'Power',
  remoteRewind: 'Rewind',
  remotePlayPause: 'Play/Pause',
  remoteForward: 'Forward',
  sendTextPlaceholder: 'Type Text to send to Roku...',
  sendText: 'Send Text',
  rokuSecretScreens: 'Roku Secret Screens',
  secretScreensTitle: 'Remote Key Sequences for Roku Secret and Diagnostic Screens',
  sectionRemoteControl: 'Remote Control',
  sectionObjectCounts: 'BrightScript Object Counts (Dev)',
  cpuUsage: 'CPU Usage',
  sectionMemoryUsage: 'Memory Usage',

  // Remote Section — metrics cards
  brightScriptObjects: 'BrightScript Objects',
  objectMetricsMode: 'Object Metrics Mode',
  objectsModeCount: 'Count',
  objectsModeMemory: 'Memory',
  objectsTop10: 'Top 10',
  jsHeap: 'JS Heap',
  jsCpu: 'JS CPU',
  jsAllocations: 'JS Allocations',
  rsgBadge: 'RSG 2.0',
  rsgChartBadgeTitle: 'Hermes chart — drawn while an RSG 2.0 (TypeScript) app is in front',
  perfJsHeap: 'JS Heap',
  perfJsCpu: 'JS CPU',
  perfJsAlloc: 'JS Alloc',
  perfStateLive: 'Live',
  perfStateConnecting: 'Connecting',
  perfStateOffline: 'Offline',
  collectGarbage: 'Collect Garbage',
  saveHeapSnapshot: 'Save Heap Snapshot',
  jsCpuMetricsMode: 'JS CPU View',
  jsAllocMetricsMode: 'JS Allocations View',
  jsModeActivity: 'Activity',
  jsModeTimeline: 'Timeline',
  jsModeFunctions: 'Functions',
  legendRetained: 'Retained',
  legendGarbage: 'Garbage',
  legendGc: 'GC',
  legendJsBusy: 'JS Busy',
  legendNative: 'Native',
  legendHost: 'Host',
  legendAllocatedPerPoll: 'Allocated / Poll',
  objectsThreadFilterTitle: 'Filter by Thread',
  objectsThreadFilterAria: 'Filter BrightScript Objects by Thread',
  objectsThreadsPanelTitle: 'Threads',
  objectsThreadAll: 'All',
  objectsChartTrendTitle: 'Show Trend Lines',
  objectsChartTrendAria: 'Show BrightScript Object Trend Lines',
  objectsChartBarsTitle: 'Show Top 10 Bars',
  objectsChartBarsAria: 'Show BrightScript Objects Top 10 Bars',
  objectsChartTrendLabel: 'Trend',
  objectsLegendScrollLeft: 'Scroll Legend Left',
  objectsLegendScrollRight: 'Scroll Legend Right',
  sgnodesChartTrendAria: 'Show SceneGraph Node Trend Lines',
  sgnodesChartBarsAria: 'Show SceneGraph Nodes Top 10 Bars',
  objectsTableTitle: 'Show All Types',
  objectsTableAria: 'Show All BrightScript Object Types as a Table',
  sgnodesTableAria: 'Show All SceneGraph Node Types as a Table',
  objectsChartTableLabel: 'Table',
  rendezvousChartSitesTitle: 'Show Call Sites',
  rendezvousChartSitesAria: 'Show Rendezvous Call Sites',
  rendezvousChartLinesAria: 'Show Rendezvous Trend Lines',
  rendezvousSitesLabel: 'Call Sites',
  cpuMetricsMode: 'CPU Metrics Mode',
  cpuModePercent: 'CPU %',
  cpuModeProcess: 'Process',
  memMetricsMode: 'Memory Metrics Mode',
  memModeSystem: 'System',
  memModeGraphics: 'Graphics',
  viewBitmapsTitle: 'View Graphics Bitmaps',
  viewBitmapsAria: 'View Graphics Bitmaps',
  legendTotal: 'Total',
  legendUser: 'User',
  legendKernel: 'Kernel',
  legendUsed: 'Used',
  legendResident: 'Resident',
  legendAnonymous: 'Anonymous',
  legendShared: 'Shared',
  legendFile: 'File',
  legendSwap: 'Swap',
  legendLimit: 'Limit',
  legendTexture: 'Texture',
  legendSystem: 'System',
  chartInfoTitle: 'Chart Info',
  chartInfoAria: 'Chart Info',
  chartExportTitle: 'Export Chart Data',
  chartExportAria: 'Export Chart Data',

  // Apps tab
  deepLink: 'Deep-Link',
  moreLaunchOptions: 'More Launch Options',
  saveAndLaunch: 'Save and Launch',
  deeplinkSaved: 'Saved',
  selectSavedDeepLink: '-- Select saved Deep-Link --',
  deleteSavedDeepLink: 'Delete Saved Deep-Link',
  appId: 'App ID',
  deeplinkAppIdPlaceholder: 'e.g., 31440',
  contentId: 'Content ID',
  contentIdPlaceholder: 'Content Identifier',
  mediaType: 'Media Type',
  selectPlaceholder: '-- Select --',
  mediaTypeMovie: 'Movie',
  mediaTypeSeries: 'Series',
  mediaTypeEpisode: 'Episode',
  mediaTypeLive: 'Live',
  manageMediaTypes: 'Manage Media Types',
  addParameter: 'Add Parameter',
  deeplinkParamKeyPlaceholder: 'Key',
  deeplinkParamValuePlaceholder: 'Value',
  removeParameter: 'Remove Parameter',
  listApps: 'List',
  loadingApps: 'Loading apps...',
  inputsSectionLabel: 'Inputs',
  noAppsFound: 'No apps found. Click Refresh to load.',

  // Dev App tab
  auth: 'Auth',
  password: 'Password',
  verify: 'Verify',
  rememberPasswordTitle: 'Remember Password for this device',
  rememberPasswordOn: 'On',
  rememberPasswordOff: 'Off',
  rememberPasswordLocked: 'Verify the password to enable',
  selectPackage: 'Select Package',
  install: 'Install',
  typeTextShortPlaceholder: 'Type Text...',
  send: 'Send',
  autoScreenshot: 'Auto Screenshot',
  screenshot: 'Screenshot',
  copyScreenshot: 'Copy Screenshot',
  downloadScreenshot: 'Download Screenshot',
  clearScreenshot: 'Clear Screenshot',
  capture: 'Capture',
  clickCapture: 'Click Capture',

  // Query tab
  queries: 'Queries',
  queryDeviceInfo: 'Device Info',
  queryAllApps: 'All Apps',
  queryActiveApp: 'Active App',
  queryMediaPlayer: 'Media Player',
  queryPlugins: 'Plugins',
  queryMemory: 'Memory',
  openFiddle: 'Open Fiddle',
  openFiddleTitle: 'Open BrightScript Fiddle with this device preselected',
  openFiddleAria: 'Open BrightScript Fiddle for this device',
  qsDevice: 'Device',
  qsSceneGraph: 'SceneGraph',
  qsSgRendezvous: 'SG Rendezvous',
  qsFwBeacons: 'FW Beacons',
  qsPerformance: 'Performance',
  qsOther: 'Other',
  qsTracking: 'Tracking',
  queryAllNodes: 'All Nodes',
  queryRootNodes: 'Root Nodes',
  queryAppUiTree: 'App UI Tree',
  track: 'Track',
  events: 'Events',
  untrack: 'Untrack',
  queryFrameRate: 'Frame Rate',
  queryChannelPerf: 'Channel Perf',
  queryAppState: 'App State',
  queryRegistry: 'Registry',
  queryObjectCounts: 'Object Counts',
  queryClearLaunchCaches: 'Clear Launch Caches',
  qsBsProfiler: 'BS Profiler',
  run: 'Run',
  customQueryPlaceholder: 'Search ECP, or type a command…',
  results: 'Results',
  removePluginPlaceholder: 'App ID (e.g., 987654_cf9a)',
  removePlugin: 'Remove Plugin',

  // Console (Telnet) tab
  telnetConsole: 'Telnet Console',
  copyAllLogs: 'Copy All Logs',
  saveLogsToFile: 'Save Logs to File',
  clearConsole: 'Clear Console',
  insertLogMarker: 'Insert Log Marker',
  clearOptions: 'Clear Options',
  clearRelayOnly: 'Clear (on Relay Server only)',
  clearLocalAndRelay: 'Clear (Local and on Relay Server)',
  findResizeTitle: 'Drag to widen Search (Double-click to reset)',
  consoleMonitor: 'Console Monitor',
  telnetPortBadge: 'Port 8085',
  connectPullRelayTitle: 'Connect and Pull Relay Buffer',
  connectOptions: 'Connect Options',
  connectLiveOnly: 'Connect (skip existing logs buffer)',
  telnetPlaceholder: 'Connect to view BrightScript Debug Output',
  jumpToLatestLogs: 'Jump to Latest Logs',

  // App Connector tab
  port: 'Port',
  logVerbosity: 'Log Verbosity',
  logVerbosityTitle: 'RALE Logger Level Applied on Connect',
  verbosityOff: 'Off',
  verbosityError: 'Error',
  verbosityWarning: 'Warning',
  verbosityInfo: 'Info',
  verbosityDebug: 'Debug',
  integrationGuide: 'Integration Guide',
  integrationGuideTitle: 'How to integrate TrackerTask with App Connector',
  functionLabel: 'Function',
  connectToLoadFunctions: '-- Connect to load functions --',
  execute: 'Execute',
  parameters: 'Parameters',
  selectFunctionParams: 'Select a function to see parameters',
  response: 'Response',
  updateNode: 'Update Node',
  updateNodeBtnTitle: 'After Get Node by ID: selectNode Then setField, removeField, or Add Field via setField',
  action: 'Action',
  fieldAction: 'Field Action',
  updateField: 'Update Field',
  addField: 'Add Field',
  removeField: 'Remove Field',
  field: 'Field',
  fieldName: 'Field Name',
  fieldNamePlaceholder: 'e.g. text, visible, width',
  fieldType: 'Field Type',
  typeString: 'String',
  typeInteger: 'Integer',
  typeFloat: 'Float',
  typeBoolean: 'Boolean',
  typeColor: 'Color',
  typeArray: 'Array',
  typeAssocArray: 'AssocArray',
  value: 'Value',
  fieldValuePlaceholder: 'Scalars, true/false, JSON for Arrays / Vectors / Objects',

  // Action Scripts tab
  builder: 'Builder',
  executor: 'Executor',
  copyToExecutor: 'Copy to Executor',
  copyActionScript: 'Copy Action Script',
  saveActionScript: 'Save Action Script',
  saveToDirectory: 'Save to Directory…',
  moreSaveOptions: 'More Save Options',
  addActionToEnable: 'Add at least one action to enable',
  connectToConsole: 'Connect to Console',
  editInBuilder: 'Edit in Builder',
  editInBuilderTitle: 'Open the Current Script in the Builder Tab',
  importActionScript: 'Import Action Script',
  importActionScriptTitle: 'Import or Update the Action Script',
  actions: 'Actions',
  builderImportTitle: 'Import Script from File or Paste JSON',
  undoTitle: 'Undo (Ctrl+Z)',
  redoTitle: 'Redo (Ctrl+Shift+Z)',
  clearAllActions: 'Clear All Actions',
  helpForActionType: 'Help for This Action Type',
  closeAddStep: 'Close Add Action',
  actionType: 'Action Type',
  addAction: 'Add Action',
  dragToResize: 'Drag to resize',
  resizePanels: 'Resize Panels',
  json: 'JSON',
  uploadJson: 'Upload JSON',
  orPasteBelow: 'Or paste below',
  validate: 'Validate',
  devPasswordRequired: 'Developer password required by some actions (screenshot, sideload):',
  enterDevPassword: 'Enter developer password',
  clearActions: 'Clear Actions',
  runActionScript: 'Run Action Script',
  stopExecution: 'Stop Execution',
  copyResultsToClipboard: 'Copy Results to Clipboard',
  saveResultsAsPdf: 'Save Results as PDF',
  clearResultsTitle: 'Clear Results and Free Memory (Save will have nothing until next Run)',

  // Network Inspector tab
  networkInspector: 'Network Inspector',
  niFindTitle: 'Find in Traffic — URL, Payloads, Headers, Response Bodies (⌘/Ctrl+F)',
  niFindAria: 'Find in Traffic',
  niFindPrevTitle: 'Previous Match (Shift+↑)',
  niFindPrev: 'Previous Match',
  niFindNextTitle: 'Next Match (Shift+↓)',
  niFindNext: 'Next Match',
  niFindClear: 'Clear Find Results',
  niDownloadTitle: 'Download Session…',
  niDownloadAria: 'Download Session',
  niExportHar: 'Export All as HAR',
  niExportSession: 'Export Session (.rds-network-inspector.json)',
  niSavePcap: 'Save Packet Capture (.pcap)',
  niClearTitle: 'Clear Session List',
  niSetupBadgeTitle: 'Hotspot Capture Setup Needed — Click for Instructions',
  niCaptureSetup: 'Capture Setup',
  niPortBadgeTitle: 'Proxy Port Unavailable — Click for Details',
  niProxyPortUnavailable: 'Proxy Port Unavailable',
  niFilterPlaceholder: 'Filter Traffic…',
  niFilterTitle: 'Filter Traffic — click the info icon for supported syntax.',
  niClearFilter: 'Clear Filter',
  niFilterHelpTitle: 'Filtering Help & Supported Syntax',
  niFilterHelpAria: 'Filtering Help',
  niSessionCountTitle: 'Captured Sessions',
  niControls: 'Network Inspector Controls',
  niToggleDetailLayout: 'Toggle Detail Layout',
  niConfigureTitle: 'Configure Traffic Rules',
  niGroupByHostTitle: 'Group Sessions by Hostname',
  niGroupByHost: 'Group by Host',
  niProxiedTitle:
    'Show Only Requests Proxied Through RDS (Full Headers + Body), Hiding Hotspot-capture SNI/DNS Metadata',
  niProxied: 'Proxied',
  niWaitingForTraffic: 'Waiting for traffic…',
  niScrollBottom: 'Scroll to Latest Sessions',

  // App menu (hamburger)
  developerMode: 'Developer Mode',
  privacyMode: 'Privacy Mode',
  // Title-bar / window-header button shown only while Privacy Mode is on; clicking turns it off everywhere.
  privacyModeOffTip: 'Privacy Mode on — click to turn off',
  privacyModeOffAria: 'Turn Off Privacy Mode',
  debugLogging: 'Debug Logging',
  openDiagnosticLogsFolder: 'Open Diagnostic Logs Folder',
  openLogFile: 'Open Log File',
  settings: 'Settings',
  clearCacheAndReload: 'Clear Cache and Reload',
  zoom: 'Zoom',
  aboutRokuDevStudio: 'About Roku Dev Studio',
  quitRokuDevStudio: 'Quit Roku Dev Studio',

  // ───────────────────────────────────────────────────────────────────────
  // index.html localization pass — cloned-template defaults, empty-states,
  // attribute-only strings, and multi-element prose (data-i18n-html) blocks
  // that the earlier migration left inline.
  // ───────────────────────────────────────────────────────────────────────

  // Sidebar — local devices empty state (prose with <br>/<strong>)
  noDevicesFoundHtml: 'No devices found.<br>Click <strong>Scan</strong> to discover Roku devices.',
  // Sidebar: this machine is refusing local network access to the app (main/lan-health.ts)
  lanBlockedTitle: 'Local Network Access Blocked',
  lanBlockedTitleLikely: 'Local Network Access May Be Blocked',
  lanBlockedBodyMac: 'This Mac is refusing local network connections from Roku Dev Studio. Devices can’t be found or reached until it’s allowed.',
  lanBlockedBodyWin: 'Windows is blocking Roku Dev Studio on this network. Devices can’t be found or reached until the app is allowed through the firewall and the network is set to Private.',
  lanBlockedBodyLinux: 'This computer is blocking local network connections from Roku Dev Studio. Devices can’t be found or reached until the firewall or sandbox allows it.',
  lanBlockedAlreadyAllowed: 'Already allowed? Then something else on this computer, such as a firewall or security software, is filtering the connection.',
  lanBlockedOpenMac: 'Open Local Network Settings',
  lanBlockedOpenWin: 'Open Firewall Settings',
  lanBlockedOpenLinux: 'Show How to Fix',
  lanBlockedToast: 'This computer is blocking local network access for Roku Dev Studio. Devices can’t be reached until it’s allowed.',
  lanRestoredToast: 'Local network access is back. Devices can be reached again.',

  // Device panel header (cloned-template defaults, replaced by JS at runtime)
  deviceNamePlaceholder: 'Device Name',
  perfStripPausedPlaceholder: 'Paused — launch Dev App to resume',

  // ECP / Control by Mobile Apps warning descriptions (prose with <strong>)
  ecpRemoteWarningDescHtml:
    'Remote control (keypress, apps, etc.) requires "Control by Mobile Apps" → Network Access to be set to <strong>Enabled</strong> on your Roku device.',
  ecpDevAppWarningDescHtml:
    'The Quick Remote and keypress features require "Control by Mobile Apps" → Network Access to be <strong>Enabled</strong> on your Roku device.',

  // Dev App tab — sideloaded-app default + screenshot image alt text
  noChannelSideloaded: 'No App sideloaded',
  screenshotAlt: 'Roku Screenshot',

  // App Connector — Update Node modal intro (prose with <strong>/<code>) + response empty-state
  updateNodeModalIntroHtml:
    'Uses the <strong>path</strong> from your last successful Get Node by ID. Actions: <code>removeField</code>, <code>setField</code> (add / update).',
  responseWillAppearHere: 'Response will appear here...',

  // Action Scripts — Executor nudge + password-prompt hint (prose with <strong>/<code>)
  executorBuilderNudgeHtml:
    'Use the <strong>Builder</strong> tab to add and edit steps with guided fields. Use this area to validate, import, or run JSON.',
  executorPasswordPromptHintHtml:
    'Enter it here and run again, or add <code>"devPassword": "..."</code> to your script JSON.'
} as const;
