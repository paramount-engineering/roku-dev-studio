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
  autoConnectDebugger: 'BRS', // i18n-todo
  autoConnectDebuggerTitle: 'Instaluj z włączonym protokołem debugowania (8081) i podłącz Debugger.', // i18n-todo
  autoConnectTsDebugger: 'TS', // i18n-todo
  autoConnectTsDebuggerTitle: 'Install with the TypeScript debugger (9999) enabled and attach it on Install and Launch.', // i18n-todo
  rsgBadge: 'RSG 2.0', // i18n-todo
  rsgBadgePackageTitle: 'The installed package is an RSG 2.0 (TypeScript) app.', // i18n-todo
  hbcPackageWarning: 'Hermes bytecode package: retail Rokus refuse to launch .hbc without the rsg_typescript device token. Rebuild without --compile-ts for a JavaScript package.', // i18n-todo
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
  exportHeapSnapshot: 'Export Heap Snapshot', // i18n-todo
  exportHeapSnapshotDialogTitle: 'Save Heap Snapshot', // i18n-todo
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
  rsgRebuildErrNoIp: 'A device IP is required.', // i18n-todo
  rsgRebuildErrAlreadyRunning: 'A rebuild is already running for this device.', // i18n-todo
  rsgRebuildErrNoProject: 'No RSG 2.0 project is known for this device — install its zip from the project folder first.', // i18n-todo
  rsgRebuildErrNoPkgDir: 'Build finished but no dist-<kind>/pkg-dir with a manifest was found.', // i18n-todo
  rsgRebuildErrStart: (exec: string, detail: string): string => `Could not start rk (${exec}): ${detail}`, // i18n-todo
  rsgRebuildErrExit: (code: string, tail: string): string => `rk dev exited with code ${code}${tail ? ` — ${tail}` : ''}`, // i18n-todo
};
