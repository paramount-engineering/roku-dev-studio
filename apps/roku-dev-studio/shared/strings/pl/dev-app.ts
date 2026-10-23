/**
 * Polish (pl) translation of the Dev App panel strings.
 * Sibling of ../dev-app.ts — same `devApp` shape, keys, order, and function
 * signatures. Only literal display text is translated.
 */
export const devApp = {
  // ── Password auth (password-auth.ts) ──────────────────────────────────────
  authenticated: 'Uwierzytelniono',
  notAuthenticated: 'Nie uwierzytelniono',
  verify: 'Zweryfikuj',
  enterDeveloperPassword: 'Wprowadź hasło programisty.',
  verificationNoResponse: 'Weryfikacja nie powiodła się — brak odpowiedzi od Dev App.',

  // ── Quick remote (quick-remote.ts) ────────────────────────────────────────
  sendText: 'Wyślij tekst',
  sending: 'Wysyłanie...',

  // ── Screenshots (screenshots.ts) ──────────────────────────────────────────
  captureDisabledTitle: 'Uruchom wgraną Dev App na urządzeniu, aby zrobić zrzut ekranu.',
  launchBeforeCapture: 'Uruchom Dev App na urządzeniu przed zrobieniem zrzutu ekranu.',
  capturing: 'Przechwytywanie...',
  capture: 'Przechwyć',
  copiedTitle: 'Skopiowano!',
  copyScreenshot: 'Kopiuj zrzut ekranu',
  saveScreenshotAs: 'Zapisz zrzut ekranu jako…',
  clearScreenshot: 'Wyczyść zrzut ekranu',
  copiedToClipboard: '✓ Skopiowano do schowka',
  savedTo: (filePath: string): string => `✓ Zapisano w: ${filePath}`,
  failedToCopy: (detail: string): string => `Nie udało się skopiować: ${detail}`,
  couldNotGetCanvasContext: 'Nie udało się uzyskać kontekstu canvas',
  couldNotEncodeScreenshot: 'Nie udało się zakodować zrzutu ekranu',
  screenshotPreviewTitle: 'Zrzut ekranu',

  captureSuccess: 'Przechwycono!',
  rceStreamNotReady: 'Strumień wideo nie jest jeszcze gotowy.',
  rceVideoConnecting: 'Łączenie ze strumieniem wideo…',
  rceVideoReconnecting: 'Ponowne łączenie ze strumieniem wideo…',
  rceVideoStopped: 'Strumień wideo zatrzymany — urządzenie już nie działa.',
  rceVideoError: (detail: string): string => `Błąd strumienia wideo: ${detail}`,
  rceVolumeLabel: 'Głośność',
  rceMuteLabel: 'Wycisz',
  rceUnmuteLabel: 'Wyłącz wyciszenie',
  rceDeviceScreenRelay: 'Przekaz Ekranu',
  rceGalleryButton: 'Zrzuty ekranu',
  rceGalleryTitle: 'Zrzuty Ekranu z Sesji',
  rceGalleryEmpty: 'W tej sesji nie przechwycono jeszcze żadnych zrzutów ekranu.',
  rceGalleryCapturedAt: (time: string): string => `Przechwycono ${time}`,
  downloadAll: 'Pobierz Wszystko',
  clearAll: 'Wyczyść Wszystko',

  // ── Sideloaded app card (sideloaded-app.ts) ───────────────────────────────
  versionLabel: 'Wersja:',
  unknown: 'Nieznane',
  noChannelSideloaded: 'Obecnie nie wgrano żadnej aplikacji',
  launching: 'Uruchamianie',
  launch: 'Uruchom',

  // ── Sideloading (sideloading.ts) ──────────────────────────────────────────
  dragDropUnavailable: 'Przeciąganie i upuszczanie nie jest dostępne w tej kompilacji',
  selectFileAndPassword: 'Wybierz plik i wprowadź hasło programisty',
  installing: 'Instalowanie...',
  install: 'Zainstaluj',
  unknownError: 'Nieznany błąd',
  deleteSideloadedChannelConfirm: 'Usunąć wgraną aplikację?',

  // Shared between screenshots + sideloading
  pleaseEnterDeveloperPassword: 'Wprowadź hasło programisty',

  // ── Channel performance parse messages (remote-metrics-charts.ts) ─────────
  channelPerfUnavailable: (err: string): string => `Wydajność kanału niedostępna: ${err}`,
  channelPerfUnavailableFailed: 'Wydajność kanału niedostępna (status: niepowodzenie).',
  chartAxisNow: 'teraz',

  // ── Device Performance Action Script capture (device-metrics-performance-step.ts) ──
  captionCpuGraph: 'Użycie CPU (wykres)',
  captionCpuProcess: 'Użycie CPU (proces)',
  captionSystemMemory: 'Użycie pamięci (System)',
  captionGraphicsMemory: 'Użycie pamięci (Grafika)',
  captionObjectsCount: 'Obiekty BrightScript (liczba)',
  captionObjectsMemory: 'Obiekty BrightScript (pamięć)',
  captionFrameRate: 'Frame Rate', // i18n-todo
  captionSceneGraphNodes: 'SceneGraph Nodes', // i18n-todo
  captionRegistryUsage: 'Registry Usage', // i18n-todo
  captionRendezvous: 'SceneGraph Rendezvous', // i18n-todo
  captionBeacons: 'App Beacons', // i18n-todo
  invalidChartType: 'Nieprawidłowy typ wykresu wydajności urządzenia.',
  developerModeRequired: 'Aby przechwytywać metryki wydajności, na tym urządzeniu musi być włączony Tryb programisty.',
  remoteMetricsRootNotFound: 'Nie znaleziono elementu głównego metryk zdalnych dla tej karty urządzenia.',
  performanceCardNotFound: (selector: string): string => `Nie znaleziono karty wydajności: ${selector}`,
  performanceCardNoVisibleBounds:
    'Karta wydajności nie ma widocznych granic. Włącz „Pokaż wydajność urządzenia” (układ poczwórny) w Remote Section.',
  chartRasterizeFailed: 'Rasteryzacja wykresu nie powiodła się (pusty lub nieprawidłowy adres data URL).',
  canvasUnavailable: 'Canvas niedostępny',
  couldNotDecodeCaptureForScaling: 'Nie udało się zdekodować przechwyconego obrazu do skalowania eksportu',
  devicePerfHidden:
    'Karty wydajności urządzenia są ukryte. W Remote Section włącz „Pokaż wydajność urządzenia” (układ poczwórny), a następnie uruchom ten krok ponownie.',
  couldNotShowDevicePerf:
    'Nie udało się automatycznie pokazać wydajności urządzenia. W Remote Section włącz „Pokaż wydajność urządzenia” (układ poczwórny), a następnie uruchom ten krok ponownie.',
  stopped: 'Zatrzymano',
  couldNotCaptureDevicePerf:
    'Nie udało się przechwycić kart wydajności urządzenia. Upewnij się, że układ poczwórny jest widoczny, a okno nie jest zminimalizowane.',
  devicePerfAutoEnabledSummary:
    'Opcja „Pokaż wydajność urządzenia” (układ poczwórny) została włączona automatycznie dla tego kroku.',
  skippedNoProcStat: (caption: string): string =>
    `Pominięto przechwytywanie „${caption}” — urządzenie nie utworzyło jeszcze <proc-stat> (wymaga Roku OS 15.2+).`,
  skippedNoGraphics: (caption: string): string =>
    `Pominięto przechwytywanie „${caption}” — urządzenie nie zwróciło danych r2d2-bitmaps.`,
  skippedNotConfigured: (caption: string): string => `Skipped "${caption}" capture — this chart is not selected for Device Performance on this device.`, // i18n-todo

  // ── Device metrics: chart export button (device-metrics.ts) ───────────────
  exportAsJson: 'Eksportuj jako JSON',
  exportAsCsv: 'Eksportuj jako CSV',
  exportAsImage: 'Eksportuj jako Obraz',
  exportCpuDialogTitle: 'Eksportuj Dane Użycia CPU',
  exportMemoryDialogTitle: 'Eksportuj Dane Użycia Pamięci',
  exportObjectsDialogTitle: 'Eksportuj Dane Obiektów BrightScript',
  exportChartDialogTitleFor: (chart: string): string => `Export ${chart} Data`, // i18n-todo
  nothingToExportYet: 'Nie ma jeszcze nic do wyeksportowania',
  exportedTo: (filePath: string): string => `✓ Wyeksportowano do: ${filePath}`,
  exportFailed: (detail: string): string => `Eksport nie powiódł się: ${detail}`,

  // ── Device metrics: process-state labels (device-metrics.ts) ──────────────
  stateRunning: 'Działa',
  stateSleeping: 'Uśpiony',
  stateIdle: 'Bezczynny',
  stateTracingStop: 'Zatrzymanie śledzenia',
  stateDiskWait: 'Oczekiwanie na dysk',
  stateStopped: 'Zatrzymany',
  stateZombie: 'Zombie',
  stateDead: 'Martwy',

  // ── Device metrics: objects resource monitor ──────────────────────────────
  updatedAt: (time: string): string => `Zaktualizowano: ${time}`,
  memoryEstimatedHint:
    'Pamięć jest szacowana na podstawie liczby obiektów i pamięci chanperf („used”), gdy urządzenie nie wysyła bajtów w podziale na typy.',
  totalBrightScriptObjects: 'Łączna liczba obiektów BrightScript',

  // ── Device metrics: header perf strip ─────────────────────────────────────
  latestDevicePerfTitle: 'Najnowsza wydajność urządzenia (kliknij, aby otworzyć pilota)',

  // ── Device metrics: CPU process table ─────────────────────────────────────
  processLabel: 'Proces',
  waitingForProcStat: 'Oczekiwanie na próbkę proc-stat…',
  stateFieldLabel: 'Stan',
  channelUptime: 'Czas działania aplikacji',
  sinceFirstObserved: 'Od pierwszej obserwacji',
  userCpuTime: 'Czas CPU użytkownika',
  kernelCpuTime: 'Czas CPU jądra',
  childCpuTime: 'Czas CPU procesów potomnych',
  childFaults: 'Błędy procesów potomnych',
  minorMajor: 'Drobne/Poważne',
  clockTickRate: 'Częstotliwość taktów zegara',
  minorFaults: 'Drobne błędy',
  majorFaults: 'Poważne błędy',
  stableFor: (duration: string): string => `Stabilne od ${duration}`,
  childCpuTimeSecondary: (user: string, kernel: string): string => `Użytkownik ${user}, jądro ${kernel}`,

  // ── Device metrics: chart hover series labels ─────────────────────────────
  hoverTotal: 'Łącznie',
  hoverUser: 'Użytkownik',
  hoverKernel: 'Jądro',
  hoverUsed: 'Użyte',
  hoverResident: 'Rezydentna',
  hoverAnonymous: 'Anonimowa',
  hoverShared: 'Współdzielona',
  hoverLimit: 'Limit',
  hoverTexture: 'Tekstura',
  hoverGfxSystem: 'System',

  // ── Bitmaps modal (bitmaps-modal.ts) ───────────────────────────────────────
  bitmapsModalTitle: 'Bitmapy grafiki',
  bitmapsFooterTotal: 'Łącznie',
  bitmapsFooterCount: (count: number): string => `${count} bitmap`,
  bitmapsModalEmpty: 'Brak jeszcze danych o bitmapach.',
  bitmapsColName: 'Nazwa',
  bitmapsColDimensions: 'Wymiary',
  bitmapsColBpp: 'BPP',
  bitmapsBppTooltip: 'Bitów na piksel',
  bitmapsUpdatedAt: (timeStr: string, ago: string): string => `Zaktualizowano ${timeStr} (${ago})`,
  bitmapsUpdatedAtPlain: (timeStr: string): string => `Zaktualizowano ${timeStr}`,
  bitmapsUpdatedNever: 'Jeszcze nie zaktualizowano',
  bitmapsAgoSeconds: (s: number): string => `${s}s temu`,
  bitmapsAgoMinutes: (m: number): string => `${m}min temu`,
  bitmapsColSize: 'Rozmiar',

  // ── Device metrics: error toasts ──────────────────────────────────────────
  chanperfRequestFailed: 'Żądanie chanperf nie powiodło się',
  couldNotParseChanperf: 'Nie udało się przeanalizować wydajności kanału (Tryb programisty / ECP / chanperf).',
  objectCountsFailed: 'Nie udało się pobrać liczby obiektów',
  deviceMetricsUnavailable: 'Metryki urządzenia niedostępne',

  // ── Device metrics: objects empty states ──────────────────────────────────
  objectsEmptyBackground:
    'Brak podziału obiektów BrightScript, gdy Dev App działa w tle. Uruchom Dev App na urządzeniu lub przełącz się na nią — metryki i liczby obiektów aktualizują się tylko wtedy, gdy jest na pierwszym planie.',
  objectsEmptyNoForeground:
    'Brak jeszcze podziału obiektów BrightScript. Gdy połączenie zgłosi aplikację na pierwszym planie, uruchom Dev App, jeśli potrzebujesz liczby obiektów wgranej Dev App.',
  objectsEmptyNoCounts:
    'Brak jeszcze podziału obiektów BrightScript. Upewnij się, że opcja Control by Mobile Apps (Network Access) jest włączona, a aplikacja na pierwszym planie udostępnia liczby obiektów.',
  objectsThreadGone: (thread: string): string =>
    `${thread} już nie działa. Wybierz inny wątek lub „Wszystkie” z listy wątków.`,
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
  launchingProgress: 'Uruchamianie…',
  launchFailed: 'Uruchomienie nie powiodło się',
  pausedSideloadFull: 'Wydajność urządzenia jest wstrzymana, dopóki Dev App nie zostanie wgrana.',
  pausedSideloadShort: 'Wgraj, aby wznowić',
  pausedLaunchFull: 'Wydajność urządzenia jest wstrzymana, dopóki Dev App nie zostanie uruchomiona.',
  pausedLaunchShort: 'Uruchom, aby wznowić',
  pausedUnknownFull: 'Wydajność urządzenia jest wstrzymana, dopóki Dev App nie będzie na pierwszym planie.',
  pausedUnknownShort: 'Wydajność urządzenia wstrzymana',
  pausedAppFull: (app: string): string => `Device Performance is paused until ${app} is in the foreground.`, // i18n-todo
  bringAppToForegroundTitle: (app: string): string => `Bring ${app} to the foreground on the device to enable Device Performance.`, // i18n-todo
  perfEmptyBackgroundApp: (app: string): string => `Paused while ${app} is in the background. Launch or switch to it on the device to resume.`, // i18n-todo
  objectsEmptyBackgroundApp: (app: string): string => `No BrightScript object breakdown while ${app} is in the background. Launch or switch to it on the device — counts update only when it is in the foreground.`, // i18n-todo
  bringDevAppToForegroundTitle:
    'Przełącz Dev App na pierwszy plan na urządzeniu, aby włączyć wydajność urządzenia.',
  showDevicePerfAutoOnToast:
    'Opcja „Pokaż wydajność urządzenia” została włączona, aby Action Script mógł przechwycić wykresy.',

  // ── Native dialogs + IPC results (main: dev-app-handlers.ts) ──────────────
  selectRokuChannelPackageTitle: 'Wybierz pakiet aplikacji Roku',
  rokuChannelPackageFilter: 'Pakiet aplikacji Roku',
  saveScreenshotDialogTitle: 'Zapisz zrzut ekranu',
  imagesFilter: 'Obrazy',
  screenshotCapturedToast: 'Zrzut ekranu przechwycony!',
  sideloadWrongTypeError: 'Wybierz pakiet aplikacji Roku .zip lub .pkg',
  failedToSaveScreenshot: (detail: string): string => `Nie udało się zapisać zrzutu ekranu: ${detail}`,
};
