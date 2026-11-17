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
  treeView: 'Vista de árbol',
  treeTabTree: 'Árbol',
  treeTabGraph: 'Grafo',
  expandAll: 'Expandir todo',
  collapseAll: 'Contraer todo',
  graphMoreAttrs: (n: number): string => `+${n} más`,
  graphNodesCapped: (shown: number, total: number): string => `Mostrando ${shown} de ${total} nodos`,
  graphHint: 'Doble clic para acercar · Ctrl/⌘ + rueda para hacer zoom · arrastra para desplazar',
  graphShowLess: 'Mostrar menos',
  nodeFocused: 'Con foco',
  nodeChildren: (n: number): string => `${n} ${n === 1 ? 'hijo' : 'hijos'}`,

  // Results empty state — one line per visit, rotated while empty (queries/index.ts). Backticks → code.
  emptyLines: [
    'Elige una consulta. El Roku está escuchando.',
    'Aún no hay nada. Pero tu Roku guarda secretos.',
    'Los resultados aparecen aquí. Pulsa una fila o escribe un endpoint arriba.',
    'Silencio en la línea. Pregúntale algo al dispositivo.',
    'Aún sin resultados. `/query/device-info` es un clásico para empezar.',
    'Vacío, como un canal sin deep links.',
    'El dispositivo espera tu orden. Prueba `free`.',
    'Ejecuta algo y este espacio se llenará de XML.',
    'Cero bytes de resultados. Infinitas posibilidades.',
    'Escribe una palabra como `nodes` y mira qué encuentra la referencia.',
  ],

  // Custom field = search over the ECP reference (query-combobox.ts)
  ecpReference: 'Referencia ECP',
  hintMove: 'mover',
  hintFillRun: 'rellenar y ejecutar',
  hintFillOnly: 'solo rellenar',
  hintClose: 'cerrar',
  // One line per catalog entry (shared/ecp-reference.ts), keyed by id. Roku tokens stay as-is.
  ecpRef: {
    'device-info': 'Modelo del dispositivo, versión del SO, estado de red y de energía',
    'apps': 'Todas las apps instaladas con su id y versión',
    'active-app': 'La app en primer plano, y el salvapantallas cuando está activo',
    'media-player': 'Estado de reproducción, posición, duración y almacenamiento en búfer',
    'tv-channels': 'Lista de canales del sintonizador de un Roku TV',
    'tv-active-channel': 'El canal de Roku TV que se muestra actualmente',
    'sgnodes-all': 'Todos los nodos creados por la app en ejecución, con conteos de referencias',
    'sgnodes-roots': 'Nodos sin padre mantenidos vivos por referencias de BrightScript',
    'sgnodes-node': 'Nodos cuyo campo id coincide con el valor indicado',
    'app-ui': 'Árbol de UI renderizado de la app en ejecución',
    'sgrendezvous': 'Eventos de rendezvous desde que comenzó el seguimiento o la última consulta',
    'fwbeacons': 'Beacons del ciclo de vida de la app y de medios desde que comenzó el seguimiento o la última consulta',
    'chanperf': 'Uso de memoria y CPU de la app en primer plano',
    'chanperf-app': 'Uso de memoria y CPU de una app instalada durante un período',
    'graphics-frame-rate': 'Velocidad de fotogramas gráficos reciente (no la del video)',
    'r2d2-bitmaps': 'Bitmaps en memoria de texturas y uso de la memoria de texturas',
    'registry': 'Entradas del registro de una app; dev es la app cargada por sideload',
    'app-state': 'Si una app está activa, en segundo plano o inactiva',
    'app-object-counts': 'Conteo de cada tipo de objeto de BrightScript en una app',
    'keypress': 'Pulsar y soltar una tecla del control remoto, o Lit_x para un carácter',
    'keydown': 'Mantener pulsada una tecla del control remoto',
    'keyup': 'Soltar una tecla del control remoto mantenida',
    'launch': 'Iniciar una app, opcionalmente con deep link a un contenido',
    'input': 'Enviar pares name=value a la app en ejecución como un evento roInput',
    'exit-app': 'Suspender una app; añade /true para terminarla',
    'sgrendezvous-track': 'Empezar a registrar los eventos de rendezvous de nodos',
    'sgrendezvous-untrack': 'Dejar de registrar los eventos de rendezvous',
    'fwbeacons-track': 'Empezar a seguir los beacons del ciclo de vida de la app y de medios',
    'fwbeacons-untrack': 'Dejar de seguir beacons y descartar los eventos en cola',
    'plugins': 'Apps instaladas tal como las lista la consola 8080',
    'free': 'Instantánea de la memoria del dispositivo en uso y libre',
    'brightscript-warnings': 'Cuántas advertencias de BrightScript muestra la consola de depuración',
    'chanperf-repeat': 'Repetir el informe de memoria y CPU cada N segundos en 8085',
    'logrendezvous': 'Activar o desactivar el registro en consola de los rendezvous de hilos',
    'loaded-textures': 'Imágenes cargadas actualmente en la memoria de texturas',
    'r2d2-bitmaps-console': 'Recursos de textura con la memoria de texturas libre, usada y máxima',
    'remove-plugin': 'Quitar una app de este dispositivo y de sus dispositivos vinculados',
    'sgnodes-id': 'Nodos cuyo campo id coincide con el id indicado',
    'sgperf': 'Tiempos de las operaciones de nodos y porcentaje de rendezvous',
    'sgversion': 'Anular el modelo de observadores rsg_version del manifest',
    'fps-display': 'Activar o desactivar el medidor en pantalla de FPS y memoria libre',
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
