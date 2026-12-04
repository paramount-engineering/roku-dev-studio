/**
 * UI strings for the Query / Device Queries tab: ECP query results, custom
 * queries, POST actions, telnet system commands, Remove Plugin, and the Secret
 * Screens modal (renderer/components/queries/*).
 *
 * Parametrized strings are functions returning the composed text — the standard
 * way to keep interpolation translatable without a runtime format library.
 */
export const queries = {
  // Results card
  findInResults: 'Find in Results',
  saveResultsDialog: 'Save Results',
  /** Results → tree button, the XML / Tree / Graph modal title and its pop-out window title. */
  treeView: 'XML Viewer',
  treeTabXml: 'XML',
  treeTabTree: 'Tree',
  treeTabGraph: 'Graph',
  expandAll: 'Expand All',
  collapseAll: 'Collapse All',
  graphMoreAttrs: (n: number): string => `+${n} more`,
  graphNodesCapped: (shown: number, total: number): string => `Showing ${shown} of ${total} nodes`,
  graphHint: 'Double-click to zoom in · Ctrl/⌘ + wheel to zoom · drag to pan',
  graphShowLess: 'Show Less',
  graphNodeCount: (n: number): string => `${n} node${n === 1 ? '' : 's'}`,
  graphShowMoreNodes: 'Show More Nodes',
  nodeFocused: 'Focused',
  nodeChildren: (n: number): string => `${n} ${n === 1 ? 'child' : 'children'}`,

  // Results empty state — one line per visit, rotated while empty (queries/index.ts). Backticks → code.
  emptyLines: [
    'Pick a query. The Roku is listening.',
    'Nothing here yet. Your Roku has secrets, though.',
    'Results land here. Hit a row, or type an endpoint above.',
    'Quiet on the wire. Ask the device something.',
    'No results yet. `/query/device-info` is a classic opener.',
    'Empty, like a channel with no deep links.',
    'The device awaits your command. Try `free`.',
    'Run something and this space fills up with XML.',
    'Zero bytes of results. Infinite possibilities.',
    'Type a word like `nodes` and see what the reference turns up.',
  ],

  // Custom field = search over the ECP reference (query-combobox.ts)
  ecpReference: 'ECP Reference',
  hintMove: 'move',
  hintFillRun: 'fill & run',
  hintFillOnly: 'fill only',
  hintClose: 'close',
  // One line per catalog entry (shared/ecp-reference.ts), keyed by id. Roku tokens stay as-is.
  ecpRef: {
    'device-info': 'Device model, OS version, network and power state',
    'apps': 'Every installed app with its id and version',
    'active-app': 'The foreground app, and the screensaver when one is up',
    'media-player': 'Playback state, position, duration and buffering',
    'tv-channels': 'Channel list of a Roku TV tuner',
    'tv-active-channel': 'The Roku TV channel currently showing',
    'sgnodes-all': 'Every node the running app has created, with reference counts',
    'sgnodes-roots': 'Parentless nodes kept alive by BrightScript references',
    'sgnodes-node': 'Nodes whose id field matches the given value',
    'app-ui': 'Rendered UI tree of the running app',
    'sgrendezvous': 'Rendezvous events since tracking began or the last query',
    'fwbeacons': 'App and media lifecycle beacons since tracking began or the last query',
    'chanperf': 'Memory and CPU usage of the foreground app',
    'chanperf-app': 'Memory and CPU usage of one installed app over a duration',
    'graphics-frame-rate': 'Recent graphics frame rate (not the video frame rate)',
    'r2d2-bitmaps': 'Bitmaps in texture memory and texture memory usage',
    'registry': 'Registry entries of an app; dev is the sideloaded app',
    'app-state': 'Whether an app is active, in the background or inactive',
    'app-object-counts': 'Count of each BrightScript object type in an app',
    'keypress': 'Press and release a remote key, or Lit_x for a character',
    'keydown': 'Hold a remote key down',
    'keyup': 'Release a held remote key',
    'launch': 'Launch an app, optionally deep-linked to content',
    'input': 'Send name=value pairs to the running app as an roInput event',
    'exit-app': 'Suspend an app; append /true to terminate it',
    'sgrendezvous-track': 'Start logging node rendezvous events',
    'sgrendezvous-untrack': 'Stop logging rendezvous events',
    'fwbeacons-track': 'Start tracking app and media lifecycle beacons',
    'fwbeacons-untrack': 'Stop tracking beacons and discard queued events',
    'plugins': 'Installed apps as the 8080 console lists them',
    'free': 'Snapshot of in-use and free device memory',
    'brightscript-warnings': 'How many BrightScript warnings the debug console shows',
    'chanperf-repeat': 'Repeat the memory and CPU report every N seconds on 8085',
    'logrendezvous': 'Console logging of thread rendezvous on or off',
    'loaded-textures': 'Images currently loaded into texture memory',
    'r2d2-bitmaps-console': 'Texture assets with free, used and maximum texture memory',
    'remove-plugin': 'Remove an app from this device and its linked devices',
    'sgnodes-id': 'Nodes whose id field matches the given id',
    'sgperf': 'Node operation timings and rendezvous percentage',
    'sgversion': 'Override the manifest rsg_version observer model',
    'fps-display': 'On-screen FPS and free-memory meter off or on',
    'clear-launch-caches': 'Clear every cache that affects app launch time, before a cold-launch measurement',
    'bsprof-resume': 'Resume the BrightScript profiler (needs bs_prof_enabled=true in the manifest)',
    'bsprof-status': 'Whether the BrightScript profiler is running',
    'bsprof-pause': 'Pause the BrightScript profiler',
  },

  // Shared error / status text (rendered into the results output)
  errorText: (msg: string): string => `Error: ${msg}`,
  unknownError: 'Unknown error',
  connectingToTelnet: 'Connecting to Telnet (port 8080)...',
  connectedSettingUpListener: 'Connected. Setting up listener...',
  failedToConnectTelnet: (err?: string): string => `Failed to connect to Telnet (port 8080): ${err}`,
  noOutputReceived: 'No output received',
  noOutputFromCommand: 'No output received from command.',
  commandAccepted: (command: string): string => `${command} sent. This command prints nothing; the device just does it.`,

  // Remove Plugin
  enterAppId: 'Please enter an App ID',
  removePluginTitle: (appId: string): string => `Remove Plugin "${appId}"?`,
  removePluginBody: "This removes the app from this device and from every device linked to the same Roku account. This can't be undone.",
  noResponseReceived: 'No response received',
  noResponseFromCommand: 'No response received from command',

  // Secret Screens modal
  runSequence: 'Run Sequence',
  keySequenceAria: (title: string): string => `${title} Key Sequence`,
  rebootTitle: 'Reboot the Roku?',
  rebootBody: 'This sends the key sequence that reboots the device.',
  rebootAction: 'Reboot',

  // Secret screen titles
  developerSettings: 'Developer Settings',
  secretScreen: 'Secret Screen',
  secretScreen2: 'Secret Screen 2',
  wifiSecret: 'Wi-Fi Secret Screen',
  antennaSecret: 'Antenna Secret Screen',
  channelInfo: 'Channel Info',
  network: 'Network',
  reboot: 'Reboot',
  issueReportTracker: 'Issue Report Tracker',
} as const;
