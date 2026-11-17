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
  selectPackageToReplace: 'Wybierz pakiet do zastąpienia',
  passwordRequired: 'Wymagane hasło programisty',
  deleting: 'Usuwanie…',
  deleted: 'Usunięto',
  deleteFailed: 'Usuwanie nie powiodło się',
  launch: 'Uruchom',

  // ── Sideloading (sideloading.ts) ──────────────────────────────────────────
  dragDropUnavailable: 'Przeciąganie i upuszczanie nie jest dostępne w tej kompilacji',
  selectFileAndPassword: 'Wybierz plik i wprowadź hasło programisty',
  installing: 'Instalowanie...',
  installed: 'Zainstalowano',
  installFailed: 'Instalacja nie powiodła się',
  autoConnect: 'Automatyczne połączenie',
  autoConnectConsole: '8085',
  autoConnectConsoleTitle: 'Łącz z Konsolą (8085) przy instalacji i uruchomieniu.',
  autoConnectDebugger: 'BRS',
  autoConnectDebuggerTitle: 'Instaluj z włączonym protokołem debugowania BrightScript (8081) i podłącz Debugger.',
  autoConnectTsDebugger: 'TS',
  autoConnectTsDebuggerTitle: 'Instaluj z włączonym debuggerem TypeScript (9999) i podłączaj go przy instalacji i uruchomieniu.',
  rsgBadge: 'RSG 2.0',
  rsgBadgePackageTitle: 'Zainstalowany pakiet to aplikacja RSG 2.0 (TypeScript).',
  hbcPackageWarning: 'Pakiet kodu bajtowego Hermes: detaliczne urządzenia Roku odmawiają uruchomienia .hbc bez tokenu urządzenia rsg_typescript. Przebuduj bez --compile-ts, aby uzyskać pakiet JavaScript.',
  install: 'Zainstaluj',
  unknownError: 'Nieznany błąd',
  deleteSideloadedChannelConfirm: 'Usunąć wgraną aplikację?',
  deleteSideloadedChannelBody: 'Usuwa wgraną aplikację i jej rejestr deweloperski z urządzenia. Tej operacji nie można cofnąć.',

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
  captionFrameRate: 'Liczba klatek',
  captionSceneGraphNodes: 'Węzły SceneGraph',
  captionRegistryUsage: 'Użycie rejestru',
  captionRendezvous: 'Rendezvous SceneGraph',
  captionBeacons: 'Beacony aplikacji',
  invalidChartType: 'Nieprawidłowy typ wykresu wydajności urządzenia.',
  developerModeRequired: 'Aby przechwytywać metryki wydajności, na tym urządzeniu musi być włączony Tryb programisty.',
  remoteMetricsRootNotFound: 'Nie znaleziono elementu głównego metryk zdalnych dla tej karty urządzenia.',
  performanceCardNotFound: (selector: string): string => `Nie znaleziono karty wydajności: ${selector}`,
  performanceCardNoVisibleBounds:
    'Karta wydajności nie ma widocznych granic. Włącz „Pokaż wydajność urządzenia” w sekcji pilota.',
  chartRasterizeFailed: 'Rasteryzacja wykresu nie powiodła się (pusty lub nieprawidłowy adres data URL).',
  canvasUnavailable: 'Canvas niedostępny',
  couldNotDecodeCaptureForScaling: 'Nie udało się zdekodować przechwyconego obrazu do skalowania eksportu',
  devicePerfHidden:
    'Karty wydajności urządzenia są ukryte. W sekcji pilota włącz „Pokaż wydajność urządzenia”, a następnie uruchom ten krok ponownie.',
  couldNotShowDevicePerf:
    'Nie udało się automatycznie pokazać wydajności urządzenia. W sekcji pilota włącz „Pokaż wydajność urządzenia”, a następnie uruchom ten krok ponownie.',
  stopped: 'Zatrzymano',
  couldNotCaptureDevicePerf:
    'Nie udało się przechwycić kart wydajności urządzenia. Upewnij się, że są widoczne, a okno nie jest zminimalizowane.',
  devicePerfAutoEnabledSummary:
    'Opcja „Pokaż wydajność urządzenia” została włączona automatycznie dla tego kroku.',
  skippedNoProcStat: (caption: string): string =>
    `Pominięto przechwytywanie „${caption}” — urządzenie nie utworzyło jeszcze <proc-stat> (wymaga Roku OS 15.2+).`,
  skippedNoGraphics: (caption: string): string =>
    `Pominięto przechwytywanie „${caption}” — urządzenie nie zwróciło danych r2d2-bitmaps.`,
  skippedNotConfigured: (caption: string): string => `Pominięto przechwycenie „${caption}” — ten wykres nie jest wybrany w wydajności urządzenia dla tego urządzenia.`,

  // ── Device metrics: chart export button (device-metrics.ts) ───────────────
  exportAsJson: 'Eksportuj jako JSON',
  exportAsCsv: 'Eksportuj jako CSV',
  exportAsImage: 'Eksportuj jako Obraz',
  exportHeapSnapshot: 'Eksportuj migawkę sterty',
  exportHeapSnapshotDialogTitle: 'Zapisz migawkę sterty',
  exportCpuDialogTitle: 'Eksportuj Dane Użycia CPU',
  exportMemoryDialogTitle: 'Eksportuj Dane Użycia Pamięci',
  exportObjectsDialogTitle: 'Eksportuj Dane Obiektów BrightScript',
  exportChartDialogTitleFor: (chart: string): string => `Eksportuj dane: ${chart}`,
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
  hoverFile: 'Plikowa',
  hoverSwap: 'Swap',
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
  objectsThreadsNeedOs: 'Obiekty na wątek wymagają Roku OS 14.6 lub nowszego na urządzeniu.',
  objectsThreadsNeedRelay:
    'Obiekty na wątek wymagają zaktualizowanego RDS Relay w tej lokalizacji. Obecny relay odrzuca parametr zapytania, który prosi o nie urządzenie.',
  objectsThreadsUnavailable: 'To urządzenie nie zgłosiło obiektów na wątek.',
  sgnodesTotal: 'Łączna liczba węzłów SceneGraph',
  perfWaiting: 'Oczekiwanie na pierwszą próbkę…',
  perfNotReported: 'Nie zgłaszane przez to urządzenie.',
  perfDeviceReports: (error: string): string => `Urządzenie zgłasza: ${error}`,
  perfTrackingStarting: 'Uruchamianie śledzenia na urządzeniu…',
  perfTrackingDropped: (n: number): string => `Śledzenie · pominięto ${n}`,
  perfNotTracking: 'Bez śledzenia',
  perfInspectorConnecting: 'Łączenie z inspektorem Hermes…',
  perfInspectorUnreachable: 'Nie udało się połączyć z inspektorem Hermes na tym urządzeniu. RDS ponawia próby, dopóki działa aplikacja RSG 2.0.',
  perfInspectorRefused: (n: number): string => `Port 9999 odrzucił połączenie · prób: ${n}`,
  perfStateLiveTip: 'Inspektor Hermes podłączony — odczyt na żywo',
  jsCpuBusyOf: (pct: string, window: string): string => `Zajętość ${pct} w ciągu ostatnich ${window}`,
  jsCpuFunctionsStatus: (n: number, window: string): string => `Czas własny z ostatnich ${window} · funkcji: ${n}`,
  jsAllocFunctionsStatus: (size: string, window: string): string => `Zaalokowano ${size} w ciągu ostatnich ${window}`,
  jsCpuFunctionsEmpty: (window: string): string => `Brak aktywności JavaScript w ciągu ostatnich ${window}`,
  jsAllocFunctionsEmpty: (window: string): string => `Brak próbkowanych alokacji w ciągu ostatnich ${window}`,
  jsFnTipSelf: (ms: string): string => `Czas własny: ${ms}`,
  jsFnTipShare: (pct: string): string => `Udział w czasie zajętości: ${pct}`,
  jsFnTipSamples: (n: number): string => `Próbki: ${n}`,
  jsAllocTipBytes: (size: string): string => `Zaalokowano: ${size}`,
  jsAllocTipShare: (pct: string): string => `Udział w alokacjach: ${pct}`,
  jsAllocColumnTip: (size: string): string => `Zaalokowano ${size} od poprzedniego odpytania`,
  jsHeapGcLegend: (n: number, ago: string): string => `${n} · ${ago} temu`,
  jsGcToast: (size: string): string => `Odśmiecanie zakończone · sterta JS: ${size}`,
  captionJsHeap: 'Sterta JS',
  captionJsCpu: 'CPU JS',
  captionJsAllocations: 'Alokacje JS',
  perfEmptyBackground: 'Wstrzymane, gdy Dev App działa w tle. Uruchom ją lub przełącz się na nią na urządzeniu, aby wznowić.',
  beaconsEmpty:
    'Brak beaconów od rozpoczęcia śledzenia. Urządzenie rejestruje je od teraz: wyjdź z aplikacji i uruchom ją ponownie, aby uzyskać beacony uruchomienia, ładowania i ekranu powitalnego, lub rozpocznij odtwarzanie dla VOD Start.',
  beaconColName: 'Beacon',
  beaconColDuration: 'Czas trwania',
  beaconColWhen: 'Ukończono',
  beaconStartedAt: (time: string): string => `rozpoczęto ${time}`,
  rdvColSite: 'Miejsce wywołania',
  rdvColCount: 'Liczba',
  rdvColBlocked: 'Zablokowane',
  rdvColLast: 'Ostatni',
  rdvSitesEmpty: 'Brak rendezvous od rozpoczęcia śledzenia.',
  rdvMoreSites: (n: number): string => `+${n} więcej`,
  rdvClickToCopy: 'Kliknij, aby skopiować',
  listColType: 'Typ',
  listColShare: '%',
  beaconLabels: {
    appLaunch: 'Uruchomienie aplikacji',
    appCompile: 'Kompilacja aplikacji',
    appLoad: 'Ładowanie aplikacji',
    appSplash: 'Ekran powitalny',
    appResume: 'Wznowienie aplikacji',
    appSuspend: 'Wstrzymanie aplikacji',
    appExit: 'Wyjście z aplikacji',
    epgLaunch: 'Uruchomienie EPG',
    vodStart: 'VOD Start',
    liveChannelChange: 'Zmiana kanału na żywo'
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
  pausedAppFull: (app: string): string => `Wydajność urządzenia jest wstrzymana, dopóki ${app} nie będzie na pierwszym planie.`,
  bringAppToForegroundTitle: (app: string): string => `Przenieś ${app} na pierwszy plan na urządzeniu, aby włączyć wydajność urządzenia.`,
  perfEmptyBackgroundApp: (app: string): string => `Wstrzymane, gdy ${app} działa w tle. Uruchom aplikację lub przełącz się na nią na urządzeniu, aby wznowić.`,
  objectsEmptyBackgroundApp: (app: string): string => `Brak podziału obiektów BrightScript, gdy ${app} działa w tle. Uruchom aplikację lub przełącz się na nią na urządzeniu — liczby aktualizują się tylko wtedy, gdy jest na pierwszym planie.`,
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

  // ── Rebuild & Install errors (main: rsg-rebuild-handlers.ts) ──────────────
  rsgRebuildErrNoIp: 'Wymagany jest adres IP urządzenia.',
  rsgRebuildErrAlreadyRunning: 'Przebudowa dla tego urządzenia już trwa.',
  rsgRebuildErrNoProject: 'Nie jest znany żaden projekt RSG 2.0 dla tego urządzenia — najpierw zainstaluj jego zip z folderu projektu.',
  rsgRebuildErrNoPkgDir: 'Kompilacja zakończona, ale nie znaleziono dist-<kind>/pkg-dir z manifestem.',
  rsgRebuildErrStart: (exec: string, detail: string): string => `Nie udało się uruchomić rk (${exec}): ${detail}`,
  rsgRebuildErrExit: (code: string, tail: string): string => `rk dev zakończył się kodem ${code}${tail ? ` — ${tail}` : ''}`,
};
