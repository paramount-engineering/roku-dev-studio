/**
 * Latin American Spanish (neutral) translation of the Query / Device Queries tab
 * strings: ECP query results, custom queries, POST actions, telnet system commands,
 * Remove Plugin, and the Secret Screens modal. Sibling of ../queries.ts — same
 * `queries` shape, keys, order, and function signatures. Only literal display text
 * is translated.
 */
export const queries = {
  // Results card
  findInResults: 'Buscar en los resultados',
  saveResultsDialog: 'Guardar resultados',
  treeView: 'Tree View', // i18n-todo
  treeTabTree: 'Tree', // i18n-todo
  treeTabGraph: 'Graph', // i18n-todo
  expandAll: 'Expand All', // i18n-todo
  collapseAll: 'Collapse All', // i18n-todo
  graphMoreAttrs: (n: number): string => `+${n} more`, // i18n-todo
  graphNodesCapped: (shown: number, total: number): string => `Showing ${shown} of ${total} nodes`, // i18n-todo
  graphHint: 'Double-click to zoom in · Ctrl/⌘ + wheel to zoom · drag to pan', // i18n-todo
  graphShowLess: 'Show Less', // i18n-todo
  nodeFocused: 'Focused', // i18n-todo
  nodeChildren: (n: number): string => `${n} ${n === 1 ? 'child' : 'children'}`, // i18n-todo

  // Results empty state — one line per visit, rotated while empty (queries/index.ts). Backticks → code.
  emptyLines: [
    'Pick a query. The Roku is listening.', // i18n-todo
    'Nothing here yet. Your Roku has secrets, though.', // i18n-todo
    'Results land here. Hit a row, or type an endpoint above.', // i18n-todo
    'Quiet on the wire. Ask the device something.', // i18n-todo
    'No results yet. `/query/device-info` is a classic opener.', // i18n-todo
    'Empty, like a channel with no deep links.', // i18n-todo
    'The device awaits your command. Try `free`.', // i18n-todo
    'Run something and this space fills up with XML.', // i18n-todo
    'Zero bytes of results. Infinite possibilities.', // i18n-todo
    'Type a word like `nodes` and see what the reference turns up.', // i18n-todo
  ],

  // Custom field = search over the ECP reference (query-combobox.ts)
  ecpReference: 'ECP Reference', // i18n-todo
  hintMove: 'move', // i18n-todo
  hintFillRun: 'fill & run', // i18n-todo
  hintFillOnly: 'fill only', // i18n-todo
  hintClose: 'close', // i18n-todo
  // One line per catalog entry (shared/ecp-reference.ts), keyed by id. Roku tokens stay as-is.
  ecpRef: {
    'device-info': 'Device model, OS version, network and power state', // i18n-todo
    'apps': 'Every installed app with its id and version', // i18n-todo
    'active-app': 'The foreground app, and the screensaver when one is up', // i18n-todo
    'media-player': 'Playback state, position, duration and buffering', // i18n-todo
    'tv-channels': 'Channel list of a Roku TV tuner', // i18n-todo
    'tv-active-channel': 'The Roku TV channel currently showing', // i18n-todo
    'sgnodes-all': 'Every node the running app has created, with reference counts', // i18n-todo
    'sgnodes-roots': 'Parentless nodes kept alive by BrightScript references', // i18n-todo
    'sgnodes-node': 'Nodes whose id field matches the given value', // i18n-todo
    'app-ui': 'Rendered UI tree of the running app', // i18n-todo
    'sgrendezvous': 'Rendezvous events since tracking began or the last query', // i18n-todo
    'fwbeacons': 'App and media lifecycle beacons since tracking began or the last query', // i18n-todo
    'chanperf': 'Memory and CPU usage of the foreground app', // i18n-todo
    'chanperf-app': 'Memory and CPU usage of one installed app over a duration', // i18n-todo
    'graphics-frame-rate': 'Recent graphics frame rate (not the video frame rate)', // i18n-todo
    'r2d2-bitmaps': 'Bitmaps in texture memory and texture memory usage', // i18n-todo
    'registry': 'Registry entries of an app; dev is the sideloaded app', // i18n-todo
    'app-state': 'Whether an app is active, in the background or inactive', // i18n-todo
    'app-object-counts': 'Count of each BrightScript object type in an app', // i18n-todo
    'keypress': 'Press and release a remote key, or Lit_x for a character', // i18n-todo
    'keydown': 'Hold a remote key down', // i18n-todo
    'keyup': 'Release a held remote key', // i18n-todo
    'launch': 'Launch an app, optionally deep-linked to content', // i18n-todo
    'input': 'Send name=value pairs to the running app as an roInput event', // i18n-todo
    'exit-app': 'Suspend an app; append /true to terminate it', // i18n-todo
    'sgrendezvous-track': 'Start logging node rendezvous events', // i18n-todo
    'sgrendezvous-untrack': 'Stop logging rendezvous events', // i18n-todo
    'fwbeacons-track': 'Start tracking app and media lifecycle beacons', // i18n-todo
    'fwbeacons-untrack': 'Stop tracking beacons and discard queued events', // i18n-todo
    'plugins': 'Installed apps as the 8080 console lists them', // i18n-todo
    'free': 'Snapshot of in-use and free device memory', // i18n-todo
    'brightscript-warnings': 'How many BrightScript warnings the debug console shows', // i18n-todo
    'chanperf-repeat': 'Repeat the memory and CPU report every N seconds on 8085', // i18n-todo
    'logrendezvous': 'Console logging of thread rendezvous on or off', // i18n-todo
    'loaded-textures': 'Images currently loaded into texture memory', // i18n-todo
    'r2d2-bitmaps-console': 'Texture assets with free, used and maximum texture memory', // i18n-todo
    'remove-plugin': 'Remove an app from this device and its linked devices', // i18n-todo
    'sgnodes-id': 'Nodes whose id field matches the given id', // i18n-todo
    'sgperf': 'Node operation timings and rendezvous percentage', // i18n-todo
    'sgversion': 'Override the manifest rsg_version observer model', // i18n-todo
    'fps-display': 'On-screen FPS and free-memory meter off or on', // i18n-todo
  },

  // Shared error / status text (rendered into the results output)
  errorText: (msg: string): string => `Error: ${msg}`,
  unknownError: 'Error desconocido',
  connectingToTelnet: 'Conectando a Telnet (puerto 8080)...',
  connectedSettingUpListener: 'Conectado. Configurando el receptor...',
  failedToConnectTelnet: (err?: string): string => `Error al conectar a Telnet (puerto 8080): ${err}`,
  noOutputReceived: 'No se recibió salida',
  noOutputFromCommand: 'No se recibió salida del comando.',

  // Remove Plugin
  enterAppId: 'Ingrese un App ID',
  removePluginTitle: (appId: string): string => `¿Quitar el plugin "${appId}"?`,
  removePluginBody: 'Quita la app de este dispositivo y de todos los dispositivos vinculados a la misma cuenta de Roku. Esta acción no se puede deshacer.',
  noResponseReceived: 'No se recibió respuesta',
  noResponseFromCommand: 'No se recibió respuesta del comando',

  // Secret Screens modal
  runSequence: 'Ejecutar secuencia',
  keySequenceAria: (title: string): string => `Secuencia de teclas de ${title}`,
  rebootTitle: '¿Reiniciar el Roku?',
  rebootBody: 'Envía la secuencia de teclas que reinicia el dispositivo.',
  rebootAction: 'Reiniciar',

  // Secret screen titles
  developerSettings: 'Configuración de desarrollador',
  secretScreen: 'Pantalla secreta',
  secretScreen2: 'Pantalla secreta 2',
  wifiSecret: 'Pantalla secreta de Wi-Fi',
  antennaSecret: 'Pantalla secreta de antena',
  channelInfo: 'Información del canal',
  network: 'Red',
  reboot: 'Reiniciar',
  issueReportTracker: 'Registro de incidencias',
};
