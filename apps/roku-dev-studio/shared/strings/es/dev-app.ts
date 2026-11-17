/**
 * Latin American Spanish (neutral) translation of the Dev App panel strings.
 * Sibling of ../dev-app.ts — same `devApp` shape, keys, order, and function
 * signatures. Only literal display text is translated.
 */
export const devApp = {
  // ── Password auth (password-auth.ts) ──────────────────────────────────────
  authenticated: 'Autenticado',
  notAuthenticated: 'No autenticado',
  verify: 'Verificar',
  enterDeveloperPassword: 'Ingrese una contraseña de desarrollador.',
  verificationNoResponse: 'La verificación falló — no hubo respuesta de la Dev App.',

  // ── Quick remote (quick-remote.ts) ────────────────────────────────────────
  sendText: 'Enviar texto',
  sending: 'Enviando...',

  // ── Screenshots (screenshots.ts) ──────────────────────────────────────────
  captureDisabledTitle: 'Inicie la Dev App cargada con sideload en el dispositivo para tomar una captura de pantalla.',
  launchBeforeCapture: 'Inicie la Dev App en el dispositivo antes de tomar una captura de pantalla.',
  capturing: 'Capturando...',
  capture: 'Capturar',
  copiedTitle: '¡Copiado!',
  copyScreenshot: 'Copiar captura de pantalla',
  saveScreenshotAs: 'Guardar captura de pantalla como…',
  clearScreenshot: 'Borrar captura de pantalla',
  copiedToClipboard: '✓ Copiado al portapapeles',
  savedTo: (filePath: string): string => `✓ Guardado en: ${filePath}`,
  failedToCopy: (detail: string): string => `Error al copiar: ${detail}`,
  couldNotGetCanvasContext: 'No se pudo obtener el contexto del canvas',
  couldNotEncodeScreenshot: 'No se pudo codificar la captura de pantalla',
  screenshotPreviewTitle: 'Captura de pantalla',

  captureSuccess: '¡Capturado!',
  rceStreamNotReady: 'La transmisión de video aún no está lista.',
  rceVideoConnecting: 'Conectando a la transmisión de video…',
  rceVideoReconnecting: 'Reconectando a la transmisión de video…',
  rceVideoStopped: 'Transmisión de video detenida: el dispositivo ya no está en ejecución.',
  rceVideoError: (detail: string): string => `Error de la transmisión de video: ${detail}`,
  rceVolumeLabel: 'Volumen',
  rceMuteLabel: 'Silenciar',
  rceUnmuteLabel: 'Activar sonido',
  rceDeviceScreenRelay: 'Retransmisión de Pantalla',
  rceGalleryButton: 'Capturas',
  rceGalleryTitle: 'Capturas de la Sesión',
  rceGalleryEmpty: 'Aún no se han capturado imágenes en esta sesión.',
  rceGalleryCapturedAt: (time: string): string => `Capturado ${time}`,
  downloadAll: 'Descargar Todo',
  clearAll: 'Borrar Todo',

  // ── Sideloaded app card (sideloaded-app.ts) ───────────────────────────────
  versionLabel: 'Versión:',
  unknown: 'Desconocido',
  noChannelSideloaded: 'Actualmente no hay ninguna App cargada con sideload',
  launching: 'Iniciando',
  selectPackageToReplace: 'Seleccionar paquete para reemplazar',
  passwordRequired: 'Se requiere la contraseña de desarrollador',
  deleting: 'Eliminando…',
  deleted: 'Eliminado',
  deleteFailed: 'Error al eliminar',
  launch: 'Iniciar',

  // ── Sideloading (sideloading.ts) ──────────────────────────────────────────
  dragDropUnavailable: 'Arrastrar y soltar no está disponible en esta compilación',
  selectFileAndPassword: 'Seleccione un archivo e ingrese su contraseña de desarrollador',
  installing: 'Instalando...',
  installed: 'Instalado',
  installFailed: 'Error de instalación',
  autoConnect: 'Conexión automática',
  autoConnectConsole: '8085',
  autoConnectConsoleTitle: 'Conectar la Consola (8085) al instalar e iniciar.',
  autoConnectDebugger: 'BRS', // i18n-todo
  autoConnectDebuggerTitle: 'Instalar con el protocolo de depuración (8081) activado y conectar el Depurador.', // i18n-todo
  autoConnectTsDebugger: 'TS', // i18n-todo
  autoConnectTsDebuggerTitle: 'Install with the TypeScript debugger (9999) enabled and attach it on Install and Launch.', // i18n-todo
  rsgBadge: 'RSG 2.0', // i18n-todo
  rsgBadgePackageTitle: 'The installed package is an RSG 2.0 (TypeScript) app.', // i18n-todo
  hbcPackageWarning: 'Hermes bytecode package: retail Rokus refuse to launch .hbc without the rsg_typescript device token. Rebuild without --compile-ts for a JavaScript package.', // i18n-todo
  install: 'Instalar',
  unknownError: 'Error desconocido',
  deleteSideloadedChannelConfirm: '¿Eliminar la App cargada con sideload?',
  deleteSideloadedChannelBody: 'Quita la app cargada con sideload y su registro de desarrollo del dispositivo. Esta acción no se puede deshacer.',

  // Shared between screenshots + sideloading
  pleaseEnterDeveloperPassword: 'Ingrese su contraseña de desarrollador',

  // ── Channel performance parse messages (remote-metrics-charts.ts) ─────────
  channelPerfUnavailable: (err: string): string => `Rendimiento del canal no disponible: ${err}`,
  channelPerfUnavailableFailed: 'Rendimiento del canal no disponible (estado fallido).',
  chartAxisNow: 'ahora',

  // ── Device Performance Action Script capture (device-metrics-performance-step.ts) ──
  captionCpuGraph: 'Uso de CPU (gráfico)',
  captionCpuProcess: 'Uso de CPU (proceso)',
  captionSystemMemory: 'Uso de memoria (Sistema)',
  captionGraphicsMemory: 'Uso de memoria (Gráficos)',
  captionObjectsCount: 'Objetos de BrightScript (cantidad)',
  captionObjectsMemory: 'Objetos de BrightScript (memoria)',
  captionFrameRate: 'Velocidad de fotogramas',
  captionSceneGraphNodes: 'Nodos de SceneGraph',
  captionRegistryUsage: 'Uso del registro',
  captionRendezvous: 'Rendezvous de SceneGraph',
  captionBeacons: 'Beacons de la app',
  invalidChartType: 'Tipo de gráfico de rendimiento del dispositivo no válido.',
  developerModeRequired: 'El Modo de desarrollador debe estar habilitado en este dispositivo para capturar métricas de rendimiento.',
  remoteMetricsRootNotFound: 'No se encontró la raíz de métricas remotas para esta pestaña de dispositivo.',
  performanceCardNotFound: (selector: string): string => `Tarjeta de rendimiento no encontrada: ${selector}`,
  performanceCardNoVisibleBounds:
    'La tarjeta de rendimiento no tiene límites visibles. Active “Mostrar rendimiento del dispositivo” en la sección Remoto.',
  chartRasterizeFailed: 'La rasterización del gráfico falló (URL de datos vacía o no válida).',
  canvasUnavailable: 'Canvas no disponible',
  couldNotDecodeCaptureForScaling: 'No se pudo decodificar la captura para el escalado de exportación',
  devicePerfHidden:
    'Las tarjetas de rendimiento del dispositivo están ocultas. En la sección Remoto, active “Mostrar rendimiento del dispositivo” y luego ejecute este paso de nuevo.',
  couldNotShowDevicePerf:
    'No se pudo mostrar el rendimiento del dispositivo automáticamente. En la sección Remoto, active “Mostrar rendimiento del dispositivo” y luego ejecute este paso de nuevo.',
  stopped: 'Detenido',
  couldNotCaptureDevicePerf:
    'No se pudieron capturar las tarjetas de rendimiento del dispositivo. Asegúrese de que estén visibles y que la ventana no esté minimizada.',
  devicePerfAutoEnabledSummary:
    'Se activó automáticamente “Mostrar rendimiento del dispositivo” para este paso.',
  skippedNoProcStat: (caption: string): string =>
    `Se omitió la captura de "${caption}" — el dispositivo aún no ha producido <proc-stat> (requiere Roku OS 15.2+).`,
  skippedNoGraphics: (caption: string): string =>
    `Se omitió la captura de "${caption}" — el dispositivo no devolvió datos de r2d2-bitmaps.`,
  skippedNotConfigured: (caption: string): string => `Se omitió la captura "${caption}" — este gráfico no está seleccionado en Rendimiento del dispositivo para este dispositivo.`,

  // ── Device metrics: chart export button (device-metrics.ts) ───────────────
  exportAsJson: 'Exportar como JSON',
  exportAsCsv: 'Exportar como CSV',
  exportAsImage: 'Exportar como Imagen',
  exportHeapSnapshot: 'Export Heap Snapshot', // i18n-todo
  exportHeapSnapshotDialogTitle: 'Save Heap Snapshot', // i18n-todo
  exportCpuDialogTitle: 'Exportar Datos de Uso de CPU',
  exportMemoryDialogTitle: 'Exportar Datos de Uso de Memoria',
  exportObjectsDialogTitle: 'Exportar Datos de Objetos BrightScript',
  exportChartDialogTitleFor: (chart: string): string => `Exportar datos de ${chart}`,
  nothingToExportYet: 'Aún no hay nada que exportar',
  exportedTo: (filePath: string): string => `✓ Exportado a: ${filePath}`,
  exportFailed: (detail: string): string => `Error al exportar: ${detail}`,

  // ── Device metrics: process-state labels (device-metrics.ts) ──────────────
  stateRunning: 'En ejecución',
  stateSleeping: 'En reposo',
  stateIdle: 'Inactivo',
  stateTracingStop: 'Parada de rastreo',
  stateDiskWait: 'Espera de disco',
  stateStopped: 'Detenido',
  stateZombie: 'Zombi',
  stateDead: 'Muerto',

  // ── Device metrics: objects resource monitor ──────────────────────────────
  updatedAt: (time: string): string => `Actualizado: ${time}`,
  memoryEstimatedHint:
    'La memoria se estima a partir de las cantidades de objetos y la memoria de chanperf (“usada”) cuando el dispositivo no envía bytes por tipo.',
  totalBrightScriptObjects: 'Total de objetos de BrightScript',

  // ── Device metrics: header perf strip ─────────────────────────────────────
  latestDevicePerfTitle: 'Último rendimiento del dispositivo (clic para abrir el remoto)',

  // ── Device metrics: CPU process table ─────────────────────────────────────
  processLabel: 'Proceso',
  waitingForProcStat: 'Esperando muestra de proc-stat…',
  stateFieldLabel: 'Estado',
  channelUptime: 'Tiempo de actividad de la App',
  sinceFirstObserved: 'Desde la primera observación',
  userCpuTime: 'Tiempo de CPU de usuario',
  kernelCpuTime: 'Tiempo de CPU de kernel',
  childCpuTime: 'Tiempo de CPU de procesos hijos',
  childFaults: 'Fallos de procesos hijos',
  minorMajor: 'Menores/Mayores',
  clockTickRate: 'Frecuencia de ticks de reloj',
  minorFaults: 'Fallos menores',
  majorFaults: 'Fallos mayores',
  stableFor: (duration: string): string => `Estable durante ${duration}`,
  childCpuTimeSecondary: (user: string, kernel: string): string => `Usuario ${user}, kernel ${kernel}`,

  // ── Device metrics: chart hover series labels ─────────────────────────────
  hoverTotal: 'Total',
  hoverUser: 'Usuario',
  hoverKernel: 'Kernel',
  hoverUsed: 'Usada',
  hoverResident: 'Residente',
  hoverAnonymous: 'Anónima',
  hoverShared: 'Compartida',
  hoverFile: 'Archivo',
  hoverSwap: 'Swap',
  hoverLimit: 'Límite',
  hoverTexture: 'Textura',
  hoverGfxSystem: 'Sistema',

  // ── Bitmaps modal (bitmaps-modal.ts) ───────────────────────────────────────
  bitmapsModalTitle: 'Bitmaps Gráficos',
  bitmapsFooterTotal: 'Total',
  bitmapsFooterCount: (count: number): string => `${count} bitmap${count === 1 ? '' : 's'}`,
  bitmapsModalEmpty: 'Aún no hay datos de bitmaps.',
  bitmapsColName: 'Nombre',
  bitmapsColDimensions: 'Dimensiones',
  bitmapsColBpp: 'BPP',
  bitmapsBppTooltip: 'Bits por píxel',
  bitmapsUpdatedAt: (timeStr: string, ago: string): string => `Actualizado ${timeStr} (${ago})`,
  bitmapsUpdatedAtPlain: (timeStr: string): string => `Actualizado ${timeStr}`,
  bitmapsUpdatedNever: 'Aún no actualizado',
  bitmapsAgoSeconds: (s: number): string => `hace ${s}s`,
  bitmapsAgoMinutes: (m: number): string => `hace ${m}m`,
  bitmapsColSize: 'Tamaño',

  // ── Device metrics: error toasts ──────────────────────────────────────────
  chanperfRequestFailed: 'La solicitud de chanperf falló',
  couldNotParseChanperf: 'No se pudo analizar el rendimiento del canal (Modo dev / ECP / chanperf).',
  objectCountsFailed: 'Fallaron las cantidades de objetos',
  deviceMetricsUnavailable: 'Métricas del dispositivo no disponibles',

  // ── Device metrics: objects empty states ──────────────────────────────────
  objectsEmptyBackground:
    'No hay desglose de objetos de BrightScript mientras la Dev App está en segundo plano. Inicie o cambie a la Dev App en el dispositivo — las métricas y las cantidades de objetos se actualizan solo cuando está en primer plano.',
  objectsEmptyNoForeground:
    'Aún no hay desglose de objetos de BrightScript. Después de que la conexión informe la App en primer plano, inicie la Dev App si necesita las cantidades de objetos de la Dev App cargada con sideload.',
  objectsEmptyNoCounts:
    'Aún no hay desglose de objetos de BrightScript. Asegúrese de que Control por aplicaciones móviles (Acceso a la red) esté habilitado y que la App en primer plano exponga las cantidades de objetos.',
  objectsThreadGone: (thread: string): string =>
    `${thread} ya no está en ejecución. Elige otro hilo, o Todos, en la lista de hilos.`,
  objectsThreadsNeedOs: 'Los objetos por hilo requieren Roku OS 14.6 o posterior en el dispositivo.',
  objectsThreadsNeedRelay:
    'Los objetos por hilo requieren un RDS Relay actualizado en esta ubicación. El relay actual descarta el parámetro de consulta que se los pide al dispositivo.',
  objectsThreadsUnavailable: 'Este dispositivo no informó objetos por hilo.',
  sgnodesTotal: 'Total de nodos de SceneGraph',
  perfWaiting: 'Esperando la primera muestra…',
  perfNotReported: 'Este dispositivo no lo informa.',
  perfDeviceReports: (error: string): string => `El dispositivo informa: ${error}`,
  perfTrackingStarting: 'Iniciando el seguimiento en el dispositivo…',
  perfTrackingDropped: (n: number): string => `Seguimiento · ${n} descartados`,
  perfNotTracking: 'Sin seguimiento',
  perfInspectorConnecting: 'Connecting to the Hermes inspector…', // i18n-todo
  perfInspectorUnreachable: 'Could not reach the Hermes inspector on this device. RDS keeps retrying while the RSG 2.0 app runs.', // i18n-todo
  perfInspectorRefused: (n: number): string => `Port 9999 refused · ${n} attempts`, // i18n-todo
  perfStateLiveTip: 'Hermes inspector attached — reading live', // i18n-todo
  jsCpuBusyOf: (pct: string, window: string): string => `Busy ${pct} of the last ${window}`, // i18n-todo
  jsCpuFunctionsStatus: (n: number, window: string): string => `Self time over the last ${window} · ${n} functions seen`, // i18n-todo
  jsAllocFunctionsStatus: (size: string, window: string): string => `${size} allocated in the last ${window}`, // i18n-todo
  jsCpuFunctionsEmpty: (window: string): string => `No JavaScript activity in the last ${window}`, // i18n-todo
  jsAllocFunctionsEmpty: (window: string): string => `No allocations sampled in the last ${window}`, // i18n-todo
  jsFnTipSelf: (ms: string): string => `Self time: ${ms}`, // i18n-todo
  jsFnTipShare: (pct: string): string => `Share of busy time: ${pct}`, // i18n-todo
  jsFnTipSamples: (n: number): string => `Samples: ${n}`, // i18n-todo
  jsAllocTipBytes: (size: string): string => `Allocated: ${size}`, // i18n-todo
  jsAllocTipShare: (pct: string): string => `Share of allocations: ${pct}`, // i18n-todo
  jsAllocColumnTip: (size: string): string => `Allocated ${size} since the previous poll`, // i18n-todo
  jsHeapGcLegend: (n: number, ago: string): string => `${n} · ${ago} ago`, // i18n-todo
  jsGcToast: (size: string): string => `Garbage collected · JS heap now ${size}`, // i18n-todo
  captionJsHeap: 'JS Heap', // i18n-todo
  captionJsCpu: 'JS CPU', // i18n-todo
  captionJsAllocations: 'JS Allocations', // i18n-todo
  perfEmptyBackground: 'En pausa mientras la Dev App está en segundo plano. Iníciala o cambia a ella en el dispositivo para reanudar.',
  beaconsEmpty:
    'No hay beacons desde que comenzó el seguimiento. El dispositivo los registra a partir de ahora: sal y vuelve a iniciar la app para los beacons de inicio, carga y splash, o inicia una reproducción para VOD Start.',
  beaconColName: 'Beacon',
  beaconColDuration: 'Duración',
  beaconColWhen: 'Completado',
  beaconStartedAt: (time: string): string => `iniciado ${time}`,
  rdvColSite: 'Punto de llamada',
  rdvColCount: 'Conteo',
  rdvColBlocked: 'Bloqueado',
  rdvColLast: 'Último',
  rdvSitesEmpty: 'No hay rendezvous desde que comenzó el seguimiento.',
  rdvMoreSites: (n: number): string => `+${n} más`,
  rdvClickToCopy: 'Haz clic para copiar',
  listColType: 'Tipo',
  listColShare: '%',
  beaconLabels: {
    appLaunch: 'Inicio de la app',
    appCompile: 'Compilación de la app',
    appLoad: 'Carga de la app',
    appSplash: 'Pantalla splash',
    appResume: 'Reanudación de la app',
    appSuspend: 'Suspensión de la app',
    appExit: 'Salida de la app',
    epgLaunch: 'Inicio de EPG',
    vodStart: 'VOD Start',
    liveChannelChange: 'Cambio de canal en vivo'
  },

  // ── Device metrics: launch + paused nav ───────────────────────────────────
  launchingProgress: 'Iniciando…',
  launchFailed: 'Error al iniciar',
  pausedSideloadFull: 'Rendimiento del dispositivo está en pausa hasta que se haga sideload de la Dev App.',
  pausedSideloadShort: 'Haga sideload para reanudar',
  pausedLaunchFull: 'Rendimiento del dispositivo está en pausa hasta que se inicie la Dev App.',
  pausedLaunchShort: 'Inicie para reanudar',
  pausedUnknownFull: 'Rendimiento del dispositivo está en pausa hasta que la Dev App esté en primer plano.',
  pausedUnknownShort: 'Rendimiento del dispositivo en pausa',
  pausedAppFull: (app: string): string => `Rendimiento del dispositivo está en pausa hasta que ${app} esté en primer plano.`,
  bringAppToForegroundTitle: (app: string): string => `Lleva ${app} al primer plano en el dispositivo para habilitar Rendimiento del dispositivo.`,
  perfEmptyBackgroundApp: (app: string): string => `En pausa mientras ${app} está en segundo plano. Inicia la app o cambia a ella en el dispositivo para reanudar.`,
  objectsEmptyBackgroundApp: (app: string): string => `No hay desglose de objetos de BrightScript mientras ${app} está en segundo plano. Inicia la app o cambia a ella en el dispositivo — las cantidades se actualizan solo cuando está en primer plano.`,
  bringDevAppToForegroundTitle:
    'Traiga la Dev App al primer plano en el dispositivo para habilitar el rendimiento del dispositivo.',
  showDevicePerfAutoOnToast:
    'Se activó “Mostrar rendimiento del dispositivo” para que un Action Script pudiera capturar gráficos.',

  // ── Native dialogs + IPC results (main: dev-app-handlers.ts) ──────────────
  selectRokuChannelPackageTitle: 'Seleccionar paquete de App de Roku',
  rokuChannelPackageFilter: 'Paquete de App de Roku',
  saveScreenshotDialogTitle: 'Guardar captura de pantalla',
  imagesFilter: 'Imágenes',
  screenshotCapturedToast: '¡Captura de pantalla tomada!',
  sideloadWrongTypeError: 'Seleccione un paquete de App de Roku .zip o .pkg',
  failedToSaveScreenshot: (detail: string): string => `Error al guardar la captura de pantalla: ${detail}`,

  // ── Rebuild & Install errors (main: rsg-rebuild-handlers.ts) ──────────────
  rsgRebuildErrNoIp: 'A device IP is required.', // i18n-todo
  rsgRebuildErrAlreadyRunning: 'A rebuild is already running for this device.', // i18n-todo
  rsgRebuildErrNoProject: 'No RSG 2.0 project is known for this device — install its zip from the project folder first.', // i18n-todo
  rsgRebuildErrNoPkgDir: 'Build finished but no dist-<kind>/pkg-dir with a manifest was found.', // i18n-todo
  rsgRebuildErrStart: (exec: string, detail: string): string => `Could not start rk (${exec}): ${detail}`, // i18n-todo
  rsgRebuildErrExit: (code: string, tail: string): string => `rk dev exited with code ${code}${tail ? ` — ${tail}` : ''}`, // i18n-todo
};
