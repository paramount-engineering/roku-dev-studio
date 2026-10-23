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
  launch: 'Iniciar',

  // ── Sideloading (sideloading.ts) ──────────────────────────────────────────
  dragDropUnavailable: 'Arrastrar y soltar no está disponible en esta compilación',
  selectFileAndPassword: 'Seleccione un archivo e ingrese su contraseña de desarrollador',
  installing: 'Instalando...',
  install: 'Instalar',
  unknownError: 'Error desconocido',
  deleteSideloadedChannelConfirm: '¿Eliminar la App cargada con sideload?',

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
  captionFrameRate: 'Frame Rate', // i18n-todo
  captionSceneGraphNodes: 'SceneGraph Nodes', // i18n-todo
  captionRegistryUsage: 'Registry Usage', // i18n-todo
  captionRendezvous: 'SceneGraph Rendezvous', // i18n-todo
  captionBeacons: 'App Beacons', // i18n-todo
  invalidChartType: 'Tipo de gráfico de rendimiento del dispositivo no válido.',
  developerModeRequired: 'El Modo de desarrollador debe estar habilitado en este dispositivo para capturar métricas de rendimiento.',
  remoteMetricsRootNotFound: 'No se encontró la raíz de métricas remotas para esta pestaña de dispositivo.',
  performanceCardNotFound: (selector: string): string => `Tarjeta de rendimiento no encontrada: ${selector}`,
  performanceCardNoVisibleBounds:
    'La tarjeta de rendimiento no tiene límites visibles. Active “Mostrar rendimiento del dispositivo” (diseño cuádruple) en la sección Remoto.',
  chartRasterizeFailed: 'La rasterización del gráfico falló (URL de datos vacía o no válida).',
  canvasUnavailable: 'Canvas no disponible',
  couldNotDecodeCaptureForScaling: 'No se pudo decodificar la captura para el escalado de exportación',
  devicePerfHidden:
    'Las tarjetas de rendimiento del dispositivo están ocultas. En la sección Remoto, active “Mostrar rendimiento del dispositivo” (diseño cuádruple) y luego ejecute este paso de nuevo.',
  couldNotShowDevicePerf:
    'No se pudo mostrar el rendimiento del dispositivo automáticamente. En la sección Remoto, active “Mostrar rendimiento del dispositivo” (diseño cuádruple) y luego ejecute este paso de nuevo.',
  stopped: 'Detenido',
  couldNotCaptureDevicePerf:
    'No se pudieron capturar las tarjetas de rendimiento del dispositivo. Asegúrese de que el cuádruple sea visible y que la ventana no esté minimizada.',
  devicePerfAutoEnabledSummary:
    'Se activó automáticamente “Mostrar rendimiento del dispositivo” (diseño cuádruple) para este paso.',
  skippedNoProcStat: (caption: string): string =>
    `Se omitió la captura de "${caption}" — el dispositivo aún no ha producido <proc-stat> (requiere Roku OS 15.2+).`,
  skippedNoGraphics: (caption: string): string =>
    `Se omitió la captura de "${caption}" — el dispositivo no devolvió datos de r2d2-bitmaps.`,
  skippedNotConfigured: (caption: string): string => `Skipped "${caption}" capture — this chart is not selected for Device Performance on this device.`, // i18n-todo

  // ── Device metrics: chart export button (device-metrics.ts) ───────────────
  exportAsJson: 'Exportar como JSON',
  exportAsCsv: 'Exportar como CSV',
  exportAsImage: 'Exportar como Imagen',
  exportCpuDialogTitle: 'Exportar Datos de Uso de CPU',
  exportMemoryDialogTitle: 'Exportar Datos de Uso de Memoria',
  exportObjectsDialogTitle: 'Exportar Datos de Objetos BrightScript',
  exportChartDialogTitleFor: (chart: string): string => `Export ${chart} Data`, // i18n-todo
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
  objectsThreadsNeedOs: 'Per-thread objects need Roku OS 14.6 or later on the device.', // i18n-todo
  objectsThreadsNeedRelay: // i18n-todo
    'Per-thread objects need an updated RDS Relay at this location. The current relay drops the query parameter that asks the device for them.',
  objectsThreadsUnavailable: 'This device did not report per-thread objects.', // i18n-todo
  sgnodesTotal: 'Total SceneGraph Nodes', // i18n-todo
  perfWaiting: 'Waiting for the first sample…', // i18n-todo
  perfNotReported: 'Not reported by this device.', // i18n-todo
  perfDeviceReports: (error: string): string => `Device reports: ${error}`, // i18n-todo
  perfTrackingStarting: 'Starting tracking on the device…', // i18n-todo
  perfTrackingDropped: (n: number): string => `Tracking · ${n} dropped`, // i18n-todo
  perfNotTracking: 'Not tracking', // i18n-todo
  perfEmptyBackground: 'Paused while the Dev App is in the background. Launch or switch to it on the device to resume.', // i18n-todo
  beaconsEmpty: // i18n-todo
    'No beacons since tracking started. The device records them from now on: exit and relaunch the app for the launch, load and splash beacons, or start playback for VOD Start.',
  beaconColName: 'Beacon', // i18n-todo
  beaconColDuration: 'Duration', // i18n-todo
  beaconColWhen: 'Completed', // i18n-todo
  beaconStartedAt: (time: string): string => `started ${time}`, // i18n-todo
  rdvColSite: 'Call Site', // i18n-todo
  rdvColCount: 'Count', // i18n-todo
  rdvColBlocked: 'Blocked', // i18n-todo
  rdvColLast: 'Last', // i18n-todo
  rdvSitesEmpty: 'No rendezvous since tracking started.', // i18n-todo
  rdvMoreSites: (n: number): string => `+${n} more`, // i18n-todo
  rdvClickToCopy: 'Click to Copy', // i18n-todo
  listColType: 'Type', // i18n-todo
  listColShare: '%', // i18n-todo
  beaconLabels: {
    appLaunch: 'App Launch', // i18n-todo
    appCompile: 'App Compile', // i18n-todo
    appLoad: 'App Load', // i18n-todo
    appSplash: 'Splash Screen', // i18n-todo
    appResume: 'App Resume', // i18n-todo
    appSuspend: 'App Suspend', // i18n-todo
    appExit: 'App Exit', // i18n-todo
    epgLaunch: 'EPG Launch', // i18n-todo
    vodStart: 'VOD Start', // i18n-todo
    liveChannelChange: 'Live Channel Change' // i18n-todo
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
  pausedAppFull: (app: string): string => `Device Performance is paused until ${app} is in the foreground.`, // i18n-todo
  bringAppToForegroundTitle: (app: string): string => `Bring ${app} to the foreground on the device to enable Device Performance.`, // i18n-todo
  perfEmptyBackgroundApp: (app: string): string => `Paused while ${app} is in the background. Launch or switch to it on the device to resume.`, // i18n-todo
  objectsEmptyBackgroundApp: (app: string): string => `No BrightScript object breakdown while ${app} is in the background. Launch or switch to it on the device — counts update only when it is in the foreground.`, // i18n-todo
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
};
