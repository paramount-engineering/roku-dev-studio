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
  selectPackageToReplace: 'Selectează pachetul de înlocuire',
  passwordRequired: 'Este necesară parola de dezvoltator',
  deleting: 'Se șterge…',
  deleted: 'Șters',
  deleteFailed: 'Ștergere eșuată',
  launch: 'Lansează',

  // ── Sideloading (sideloading.ts) ──────────────────────────────────────────
  dragDropUnavailable: 'Drag and drop nu este disponibil în această versiune',
  selectFileAndPassword: 'Selectează un fișier și introdu parola de dezvoltator',
  installing: 'Se instalează...',
  installed: 'Instalat',
  installFailed: 'Instalare eșuată',
  autoConnect: 'Conectare automată',
  autoConnectConsole: '8085',
  autoConnectConsoleTitle: 'Conectează Consola (8085) la instalare și lansare.',
  autoConnectDebugger: 'BRS', // i18n-todo
  autoConnectDebuggerTitle: 'Instalează cu protocolul de depanare (8081) activat și atașează Depanatorul.', // i18n-todo
  autoConnectTsDebugger: 'TS', // i18n-todo
  autoConnectTsDebuggerTitle: 'Install with the TypeScript debugger (9999) enabled and attach it on Install and Launch.', // i18n-todo
  rsgBadge: 'RSG 2.0', // i18n-todo
  rsgBadgePackageTitle: 'The installed package is an RSG 2.0 (TypeScript) app.', // i18n-todo
  hbcPackageWarning: 'Hermes bytecode package: retail Rokus refuse to launch .hbc without the rsg_typescript device token. Rebuild without --compile-ts for a JavaScript package.', // i18n-todo
  install: 'Instalează',
  unknownError: 'Eroare necunoscută',
  deleteSideloadedChannelConfirm: 'Ștergi aplicația încărcată?',
  deleteSideloadedChannelBody: 'Elimină aplicația încărcată și registrul ei de dezvoltare de pe dispozitiv. Această acțiune nu poate fi anulată.',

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
  captionFrameRate: 'Rată de cadre',
  captionSceneGraphNodes: 'Noduri SceneGraph',
  captionRegistryUsage: 'Utilizare registru',
  captionRendezvous: 'Rendezvous SceneGraph',
  captionBeacons: 'Beacon-uri aplicație',
  invalidChartType: 'Tip de grafic nevalid pentru performanța dispozitivului.',
  developerModeRequired: 'Developer Mode trebuie activat pe acest dispozitiv pentru a captura metrici de performanță.',
  remoteMetricsRootNotFound: 'Rădăcina metricilor de la distanță nu a fost găsită pentru fila acestui dispozitiv.',
  performanceCardNotFound: (selector: string): string => `Cardul de performanță nu a fost găsit: ${selector}`,
  performanceCardNoVisibleBounds:
    'Cardul de performanță nu are limite vizibile. Activează „Afișează performanța dispozitivului” în secțiunea telecomenzii.',
  chartRasterizeFailed: 'Rasterizarea graficului a eșuat (URL de date gol sau nevalid).',
  canvasUnavailable: 'Canvas indisponibil',
  couldNotDecodeCaptureForScaling: 'Nu s-a putut decoda captura pentru scalarea la export',
  devicePerfHidden:
    'Cardurile de performanță a dispozitivului sunt ascunse. În secțiunea telecomenzii, activează „Afișează performanța dispozitivului”, apoi rulează din nou acest pas.',
  couldNotShowDevicePerf:
    'Nu s-a putut afișa automat performanța dispozitivului. În secțiunea telecomenzii, activează „Afișează performanța dispozitivului”, apoi rulează din nou acest pas.',
  stopped: 'Oprit',
  couldNotCaptureDevicePerf:
    'Nu s-au putut captura cardurile de performanță a dispozitivului. Asigură-te că sunt vizibile și că fereastra nu este minimizată.',
  devicePerfAutoEnabledSummary:
    '„Afișează performanța dispozitivului” a fost activat automat pentru acest pas.',
  skippedNoProcStat: (caption: string): string =>
    `Captura „${caption}” a fost omisă — dispozitivul nu a produs încă <proc-stat> (necesită Roku OS 15.2+).`,
  skippedNoGraphics: (caption: string): string =>
    `Captura „${caption}” a fost omisă — dispozitivul nu a returnat date r2d2-bitmaps.`,
  skippedNotConfigured: (caption: string): string => `Captura „${caption}” a fost omisă — acest grafic nu este selectat în performanța dispozitivului pentru acest dispozitiv.`,

  // ── Device metrics: chart export button (device-metrics.ts) ───────────────
  exportAsJson: 'Exportă ca JSON',
  exportAsCsv: 'Exportă ca CSV',
  exportAsImage: 'Exportă ca Imagine',
  exportHeapSnapshot: 'Export Heap Snapshot', // i18n-todo
  exportHeapSnapshotDialogTitle: 'Save Heap Snapshot', // i18n-todo
  exportCpuDialogTitle: 'Exportă Datele de Utilizare CPU',
  exportMemoryDialogTitle: 'Exportă Datele de Utilizare a Memoriei',
  exportObjectsDialogTitle: 'Exportă Datele Obiectelor BrightScript',
  exportChartDialogTitleFor: (chart: string): string => `Exportă datele ${chart}`,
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
  hoverFile: 'Fișier',
  hoverSwap: 'Swap',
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
  objectsThreadsNeedOs: 'Obiectele per fir necesită Roku OS 14.6 sau mai nou pe dispozitiv.',
  objectsThreadsNeedRelay:
    'Obiectele per fir necesită un RDS Relay actualizat în această locație. Relay-ul actual elimină parametrul de interogare care le cere dispozitivului.',
  objectsThreadsUnavailable: 'Acest dispozitiv nu a raportat obiecte per fir.',
  sgnodesTotal: 'Total noduri SceneGraph',
  perfWaiting: 'Se așteaptă prima mostră…',
  perfNotReported: 'Nu este raportat de acest dispozitiv.',
  perfDeviceReports: (error: string): string => `Dispozitivul raportează: ${error}`,
  perfTrackingStarting: 'Se pornește urmărirea pe dispozitiv…',
  perfTrackingDropped: (n: number): string => `Urmărire · ${n} omise`,
  perfNotTracking: 'Fără urmărire',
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
  perfEmptyBackground: 'În pauză cât timp Dev App este în fundal. Lansează-o sau comută la ea pe dispozitiv pentru a relua.',
  beaconsEmpty:
    'Niciun beacon de la pornirea urmăririi. Dispozitivul le înregistrează de acum înainte: ieși din aplicație și relanseaz-o pentru beacon-urile de lansare, încărcare și splash sau pornește o redare pentru VOD Start.',
  beaconColName: 'Beacon',
  beaconColDuration: 'Durată',
  beaconColWhen: 'Finalizat',
  beaconStartedAt: (time: string): string => `început ${time}`,
  rdvColSite: 'Punct de apel',
  rdvColCount: 'Număr',
  rdvColBlocked: 'Blocat',
  rdvColLast: 'Ultimul',
  rdvSitesEmpty: 'Niciun rendezvous de la pornirea urmăririi.',
  rdvMoreSites: (n: number): string => `+${n} în plus`,
  rdvClickToCopy: 'Clic pentru a copia',
  listColType: 'Tip',
  listColShare: '%',
  beaconLabels: {
    appLaunch: 'Lansare aplicație',
    appCompile: 'Compilare aplicație',
    appLoad: 'Încărcare aplicație',
    appSplash: 'Ecran splash',
    appResume: 'Reluare aplicație',
    appSuspend: 'Suspendare aplicație',
    appExit: 'Ieșire aplicație',
    epgLaunch: 'Lansare EPG',
    vodStart: 'VOD Start',
    liveChannelChange: 'Schimbare canal live'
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
  pausedAppFull: (app: string): string => `Performanța dispozitivului este în pauză până când ${app} este în prim-plan.`,
  bringAppToForegroundTitle: (app: string): string => `Adu ${app} în prim-plan pe dispozitiv pentru a activa performanța dispozitivului.`,
  perfEmptyBackgroundApp: (app: string): string => `În pauză cât timp ${app} este în fundal. Lansează aplicația sau comută la ea pe dispozitiv pentru a relua.`,
  objectsEmptyBackgroundApp: (app: string): string => `Nicio defalcare a obiectelor BrightScript cât timp ${app} este în fundal. Lansează aplicația sau comută la ea pe dispozitiv — numerele se actualizează doar când este în prim-plan.`,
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

  // ── Rebuild & Install errors (main: rsg-rebuild-handlers.ts) ──────────────
  rsgRebuildErrNoIp: 'A device IP is required.', // i18n-todo
  rsgRebuildErrAlreadyRunning: 'A rebuild is already running for this device.', // i18n-todo
  rsgRebuildErrNoProject: 'No RSG 2.0 project is known for this device — install its zip from the project folder first.', // i18n-todo
  rsgRebuildErrNoPkgDir: 'Build finished but no dist-<kind>/pkg-dir with a manifest was found.', // i18n-todo
  rsgRebuildErrStart: (exec: string, detail: string): string => `Could not start rk (${exec}): ${detail}`, // i18n-todo
  rsgRebuildErrExit: (code: string, tail: string): string => `rk dev exited with code ${code}${tail ? ` — ${tail}` : ''}`, // i18n-todo
};
