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
  autoConnectDebugger: 'BRS',
  autoConnectDebuggerTitle: 'Instalează cu protocolul de depanare BrightScript (8081) activat și atașează Depanatorul.',
  autoConnectTsDebugger: 'TS',
  autoConnectTsDebuggerTitle: 'Instalează cu depanatorul TypeScript (9999) activat și atașează-l la instalare și lansare.',
  rsgBadge: 'RSG 2.0',
  rsgBadgePackageTitle: 'Pachetul instalat este o aplicație RSG 2.0 (TypeScript).',
  hbcPackageWarning: 'Pachet bytecode Hermes: dispozitivele Roku de retail refuză să lanseze .hbc fără token-ul de dispozitiv rsg_typescript. Reconstruiește fără --compile-ts pentru un pachet JavaScript.',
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
  exportHeapSnapshot: 'Exportă Instantaneul Heap',
  exportHeapSnapshotDialogTitle: 'Salvează Instantaneul Heap',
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
  perfInspectorConnecting: 'Se conectează la inspectorul Hermes…',
  perfInspectorUnreachable: 'Nu s-a putut contacta inspectorul Hermes de pe acest dispozitiv. RDS reîncearcă cât timp rulează aplicația RSG 2.0.',
  perfInspectorRefused: (n: number): string => `Port 9999 refuzat · ${n} încercări`,
  perfStateLiveTip: 'Inspector Hermes atașat — citire în direct',
  jsCpuBusyOf: (pct: string, window: string): string => `Ocupat ${pct} din ultimele ${window}`,
  jsCpuFunctionsStatus: (n: number, window: string): string => `Timp propriu în ultimele ${window} · ${n} funcții văzute`,
  jsAllocFunctionsStatus: (size: string, window: string): string => `${size} alocați în ultimele ${window}`,
  jsCpuFunctionsEmpty: (window: string): string => `Nicio activitate JavaScript în ultimele ${window}`,
  jsAllocFunctionsEmpty: (window: string): string => `Nicio alocare eșantionată în ultimele ${window}`,
  jsFnTipSelf: (ms: string): string => `Timp propriu: ${ms}`,
  jsFnTipShare: (pct: string): string => `Pondere din timpul ocupat: ${pct}`,
  jsFnTipSamples: (n: number): string => `Mostre: ${n}`,
  jsAllocTipBytes: (size: string): string => `Alocat: ${size}`,
  jsAllocTipShare: (pct: string): string => `Pondere din alocări: ${pct}`,
  jsAllocColumnTip: (size: string): string => `${size} alocați de la interogarea anterioară`,
  jsHeapGcLegend: (n: number, ago: string): string => `${n} · acum ${ago}`,
  jsGcToast: (size: string): string => `Gunoi colectat · JS heap acum ${size}`,
  captionJsHeap: 'JS Heap',
  captionJsCpu: 'JS CPU',
  captionJsAllocations: 'Alocări JS',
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
  rsgRebuildErrNoIp: 'Este necesară adresa IP a dispozitivului.',
  rsgRebuildErrAlreadyRunning: 'O reconstruire este deja în curs pentru acest dispozitiv.',
  rsgRebuildErrNoProject: 'Nu se cunoaște niciun proiect RSG 2.0 pentru acest dispozitiv — instalați mai întâi zip-ul său din folderul proiectului.',
  rsgRebuildErrNoPkgDir: 'Build-ul s-a încheiat, dar nu s-a găsit niciun dist-<kind>/pkg-dir cu un manifest.',
  rsgRebuildErrStart: (exec: string, detail: string): string => `Nu s-a putut porni rk (${exec}): ${detail}`,
  rsgRebuildErrExit: (code: string, tail: string): string => `rk dev s-a încheiat cu codul ${code}${tail ? ` — ${tail}` : ''}`,
};
