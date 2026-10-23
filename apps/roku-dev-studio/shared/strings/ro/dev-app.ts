/**
 * Romanian (ro) translation of the Dev App panel strings.
 * Sibling of ../dev-app.ts — same `devApp` shape, keys, order, and function
 * signatures. Only literal display text is translated.
 */
export const devApp = {
  // ── Password auth (password-auth.ts) ──────────────────────────────────────
  authenticated: 'Autentificat',
  notAuthenticated: 'Neautentificat',
  verify: 'Verifică',
  enterDeveloperPassword: 'Introdu o parolă de dezvoltator.',
  verificationNoResponse: 'Verificare eșuată — niciun răspuns de la Dev App.',

  // ── Quick remote (quick-remote.ts) ────────────────────────────────────────
  sendText: 'Trimite text',
  sending: 'Se trimite...',

  // ── Screenshots (screenshots.ts) ──────────────────────────────────────────
  captureDisabledTitle: 'Lansează Dev App încărcat pe dispozitiv pentru a face o captură de ecran.',
  launchBeforeCapture: 'Lansează Dev App pe dispozitiv înainte de a face o captură de ecran.',
  capturing: 'Se capturează...',
  capture: 'Capturează',
  copiedTitle: 'Copiat!',
  copyScreenshot: 'Copiază captura de ecran',
  saveScreenshotAs: 'Salvează captura de ecran ca…',
  clearScreenshot: 'Golește captura de ecran',
  copiedToClipboard: '✓ Copiat în clipboard',
  savedTo: (filePath: string): string => `✓ Salvat în: ${filePath}`,
  failedToCopy: (detail: string): string => `Copierea a eșuat: ${detail}`,
  couldNotGetCanvasContext: 'Nu s-a putut obține contextul canvas',
  couldNotEncodeScreenshot: 'Nu s-a putut codifica captura de ecran',
  screenshotPreviewTitle: 'Captură de ecran',

  captureSuccess: 'Capturat!',
  rceStreamNotReady: 'Fluxul video nu este încă pregătit.',
  rceVideoConnecting: 'Se conectează la fluxul video…',
  rceVideoReconnecting: 'Se reconectează la fluxul video…',
  rceVideoStopped: 'Flux video oprit — dispozitivul nu mai rulează.',
  rceVideoError: (detail: string): string => `Eroare flux video: ${detail}`,
  rceVolumeLabel: 'Volum',
  rceMuteLabel: 'Dezactivare sunet',
  rceUnmuteLabel: 'Activare sunet',
  rceDeviceScreenRelay: 'Redirecționare Ecran',
  rceGalleryButton: 'Capturi',
  rceGalleryTitle: 'Capturi din Sesiune',
  rceGalleryEmpty: 'Nu s-a capturat nicio imagine în această sesiune încă.',
  rceGalleryCapturedAt: (time: string): string => `Capturat ${time}`,
  downloadAll: 'Descarcă Tot',
  clearAll: 'Șterge Tot',

  // ── Sideloaded app card (sideloaded-app.ts) ───────────────────────────────
  versionLabel: 'Versiune:',
  unknown: 'Necunoscut',
  noChannelSideloaded: 'Nicio aplicație încărcată momentan',
  launching: 'Se lansează',
  launch: 'Lansează',

  // ── Sideloading (sideloading.ts) ──────────────────────────────────────────
  dragDropUnavailable: 'Drag and drop nu este disponibil în această versiune',
  selectFileAndPassword: 'Selectează un fișier și introdu parola de dezvoltator',
  installing: 'Se instalează...',
  install: 'Instalează',
  unknownError: 'Eroare necunoscută',
  deleteSideloadedChannelConfirm: 'Ștergi aplicația încărcată?',

  // Shared between screenshots + sideloading
  pleaseEnterDeveloperPassword: 'Introdu parola de dezvoltator',

  // ── Channel performance parse messages (remote-metrics-charts.ts) ─────────
  channelPerfUnavailable: (err: string): string => `Performanța canalului indisponibilă: ${err}`,
  channelPerfUnavailableFailed: 'Performanța canalului indisponibilă (stare eșuată).',
  chartAxisNow: 'acum',

  // ── Device Performance Action Script capture (device-metrics-performance-step.ts) ──
  captionCpuGraph: 'Utilizare CPU (grafic)',
  captionCpuProcess: 'Utilizare CPU (proces)',
  captionSystemMemory: 'Utilizare memorie (Sistem)',
  captionGraphicsMemory: 'Utilizare memorie (Grafică)',
  captionObjectsCount: 'Obiecte BrightScript (număr)',
  captionObjectsMemory: 'Obiecte BrightScript (memorie)',
  captionFrameRate: 'Frame Rate', // i18n-todo
  captionSceneGraphNodes: 'SceneGraph Nodes', // i18n-todo
  captionRegistryUsage: 'Registry Usage', // i18n-todo
  captionRendezvous: 'SceneGraph Rendezvous', // i18n-todo
  captionBeacons: 'App Beacons', // i18n-todo
  invalidChartType: 'Tip de grafic nevalid pentru performanța dispozitivului.',
  developerModeRequired: 'Developer Mode trebuie activat pe acest dispozitiv pentru a captura metrici de performanță.',
  remoteMetricsRootNotFound: 'Rădăcina metricilor de la distanță nu a fost găsită pentru fila acestui dispozitiv.',
  performanceCardNotFound: (selector: string): string => `Cardul de performanță nu a fost găsit: ${selector}`,
  performanceCardNoVisibleBounds:
    'Cardul de performanță nu are limite vizibile. Activați „Afișează performanța dispozitivului” (aspect cvadruplu) în Remote Section.',
  chartRasterizeFailed: 'Rasterizarea graficului a eșuat (URL de date gol sau nevalid).',
  canvasUnavailable: 'Canvas indisponibil',
  couldNotDecodeCaptureForScaling: 'Nu s-a putut decoda captura pentru scalarea la export',
  devicePerfHidden:
    'Cardurile de performanță a dispozitivului sunt ascunse. În Remote Section, activează „Afișează performanța dispozitivului” (aspect cvadruplu), apoi rulează din nou acest pas.',
  couldNotShowDevicePerf:
    'Nu s-a putut afișa automat performanța dispozitivului. În Remote Section, activează „Afișează performanța dispozitivului” (aspect cvadruplu), apoi rulează din nou acest pas.',
  stopped: 'Oprit',
  couldNotCaptureDevicePerf:
    'Nu s-au putut captura cardurile de performanță a dispozitivului. Asigură-te că aspectul cvadruplu este vizibil și că fereastra nu este minimizată.',
  devicePerfAutoEnabledSummary:
    'Afișarea performanței dispozitivului (aspect cvadruplu) a fost activată automat pentru acest pas.',
  skippedNoProcStat: (caption: string): string =>
    `Captura „${caption}” a fost omisă — dispozitivul nu a produs încă <proc-stat> (necesită Roku OS 15.2+).`,
  skippedNoGraphics: (caption: string): string =>
    `Captura „${caption}” a fost omisă — dispozitivul nu a returnat date r2d2-bitmaps.`,
  skippedNotConfigured: (caption: string): string => `Skipped "${caption}" capture — this chart is not selected for Device Performance on this device.`, // i18n-todo

  // ── Device metrics: chart export button (device-metrics.ts) ───────────────
  exportAsJson: 'Exportă ca JSON',
  exportAsCsv: 'Exportă ca CSV',
  exportAsImage: 'Exportă ca Imagine',
  exportCpuDialogTitle: 'Exportă Datele de Utilizare CPU',
  exportMemoryDialogTitle: 'Exportă Datele de Utilizare a Memoriei',
  exportObjectsDialogTitle: 'Exportă Datele Obiectelor BrightScript',
  exportChartDialogTitleFor: (chart: string): string => `Export ${chart} Data`, // i18n-todo
  nothingToExportYet: 'Nimic de exportat încă',
  exportedTo: (filePath: string): string => `✓ Exportat în: ${filePath}`,
  exportFailed: (detail: string): string => `Exportul a eșuat: ${detail}`,

  // ── Device metrics: process-state labels (device-metrics.ts) ──────────────
  stateRunning: 'În execuție',
  stateSleeping: 'În repaus',
  stateIdle: 'Inactiv',
  stateTracingStop: 'Oprire pentru urmărire',
  stateDiskWait: 'Așteptare disc',
  stateStopped: 'Oprit',
  stateZombie: 'Zombie',
  stateDead: 'Terminat',

  // ── Device metrics: objects resource monitor ──────────────────────────────
  updatedAt: (time: string): string => `Actualizat: ${time}`,
  memoryEstimatedHint:
    'Memoria este estimată din numărul de obiecte și din memoria chanperf („used”) când dispozitivul nu trimite octeți pe tip.',
  totalBrightScriptObjects: 'Total obiecte BrightScript',

  // ── Device metrics: header perf strip ─────────────────────────────────────
  latestDevicePerfTitle: 'Ultima performanță a dispozitivului (apasă pentru a deschide telecomanda)',

  // ── Device metrics: CPU process table ─────────────────────────────────────
  processLabel: 'Proces',
  waitingForProcStat: 'Se așteaptă un eșantion proc-stat…',
  stateFieldLabel: 'Stare',
  channelUptime: 'Timp de funcționare al aplicației',
  sinceFirstObserved: 'De la prima observare',
  userCpuTime: 'Timp CPU utilizator',
  kernelCpuTime: 'Timp CPU kernel',
  childCpuTime: 'Timp CPU proces-copil',
  childFaults: 'Erori proces-copil',
  minorMajor: 'Minore/Majore',
  clockTickRate: 'Frecvența tacturilor de ceas',
  minorFaults: 'Erori minore',
  majorFaults: 'Erori majore',
  stableFor: (duration: string): string => `Stabil de ${duration}`,
  childCpuTimeSecondary: (user: string, kernel: string): string => `Utilizator ${user}, kernel ${kernel}`,

  // ── Device metrics: chart hover series labels ─────────────────────────────
  hoverTotal: 'Total',
  hoverUser: 'Utilizator',
  hoverKernel: 'Kernel',
  hoverUsed: 'Utilizată',
  hoverResident: 'Rezidentă',
  hoverAnonymous: 'Anonimă',
  hoverShared: 'Partajată',
  hoverLimit: 'Limită',
  hoverTexture: 'Textură',
  hoverGfxSystem: 'Sistem',

  // ── Bitmaps modal (bitmaps-modal.ts) ───────────────────────────────────────
  bitmapsModalTitle: 'Bitmapuri grafice',
  bitmapsFooterTotal: 'Total',
  bitmapsFooterCount: (count: number): string => `${count} bitmap-uri`,
  bitmapsModalEmpty: 'Încă nu există date despre bitmap-uri.',
  bitmapsColName: 'Nume',
  bitmapsColDimensions: 'Dimensiuni',
  bitmapsColBpp: 'BPP',
  bitmapsBppTooltip: 'Biți pe pixel',
  bitmapsUpdatedAt: (timeStr: string, ago: string): string => `Actualizat ${timeStr} (${ago})`,
  bitmapsUpdatedAtPlain: (timeStr: string): string => `Actualizat ${timeStr}`,
  bitmapsUpdatedNever: 'Încă neactualizat',
  bitmapsAgoSeconds: (s: number): string => `acum ${s}s`,
  bitmapsAgoMinutes: (m: number): string => `acum ${m}m`,
  bitmapsColSize: 'Dimensiune',

  // ── Device metrics: error toasts ──────────────────────────────────────────
  chanperfRequestFailed: 'Cererea chanperf a eșuat',
  couldNotParseChanperf: 'Nu s-a putut analiza performanța canalului (Dev Mode / ECP / chanperf).',
  objectCountsFailed: 'Numărarea obiectelor a eșuat',
  deviceMetricsUnavailable: 'Metrici dispozitiv indisponibile',

  // ── Device metrics: objects empty states ──────────────────────────────────
  objectsEmptyBackground:
    'Nicio defalcare a obiectelor BrightScript cât timp Dev App este în fundal. Lansează sau comută la Dev App pe dispozitiv — metricile și numărul de obiecte se actualizează doar când este în prim-plan.',
  objectsEmptyNoForeground:
    'Încă nicio defalcare a obiectelor BrightScript. După ce conexiunea raportează aplicația din prim-plan, lansează Dev App dacă ai nevoie de numărul de obiecte ale Dev App încărcate.',
  objectsEmptyNoCounts:
    'Încă nicio defalcare a obiectelor BrightScript. Asigură-te că opțiunea Control by Mobile Apps (Network Access) este activată și că aplicația din prim-plan expune numărul de obiecte.',
  objectsThreadGone: (thread: string): string =>
    `${thread} nu mai rulează. Alege alt fir sau „Toate” din lista de fire.`,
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
  launchingProgress: 'Se lansează…',
  launchFailed: 'Lansare eșuată',
  pausedSideloadFull: 'Performanța dispozitivului este în pauză până când Dev App este încărcată.',
  pausedSideloadShort: 'Încarcă pentru a relua',
  pausedLaunchFull: 'Performanța dispozitivului este în pauză până când Dev App este lansată.',
  pausedLaunchShort: 'Lansează pentru a relua',
  pausedUnknownFull: 'Performanța dispozitivului este în pauză până când Dev App este în prim-plan.',
  pausedUnknownShort: 'Performanța dispozitivului în pauză',
  pausedAppFull: (app: string): string => `Device Performance is paused until ${app} is in the foreground.`, // i18n-todo
  bringAppToForegroundTitle: (app: string): string => `Bring ${app} to the foreground on the device to enable Device Performance.`, // i18n-todo
  perfEmptyBackgroundApp: (app: string): string => `Paused while ${app} is in the background. Launch or switch to it on the device to resume.`, // i18n-todo
  objectsEmptyBackgroundApp: (app: string): string => `No BrightScript object breakdown while ${app} is in the background. Launch or switch to it on the device — counts update only when it is in the foreground.`, // i18n-todo
  bringDevAppToForegroundTitle:
    'Adu Dev App în prim-plan pe dispozitiv pentru a activa performanța dispozitivului.',
  showDevicePerfAutoOnToast:
    'Afișarea performanței dispozitivului a fost activată pentru ca un Action Script să poată captura graficele.',

  // ── Native dialogs + IPC results (main: dev-app-handlers.ts) ──────────────
  selectRokuChannelPackageTitle: 'Selectează pachetul de aplicație Roku',
  rokuChannelPackageFilter: 'Pachet de aplicație Roku',
  saveScreenshotDialogTitle: 'Salvează captura de ecran',
  imagesFilter: 'Imagini',
  screenshotCapturedToast: 'Captură de ecran realizată!',
  sideloadWrongTypeError: 'Selectați un pachet de aplicație Roku .zip sau .pkg',
  failedToSaveScreenshot: (detail: string): string => `Salvarea capturii de ecran a eșuat: ${detail}`,
};
