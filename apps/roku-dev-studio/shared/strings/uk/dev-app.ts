/**
 * Ukrainian (uk) translation of the Dev App panel strings.
 * Sibling of ../dev-app.ts — same `devApp` shape, keys, order, and function
 * signatures. Only literal display text is translated.
 */
export const devApp = {
  // ── Password auth (password-auth.ts) ──────────────────────────────────────
  authenticated: 'Автентифіковано',
  notAuthenticated: 'Не автентифіковано',
  verify: 'Перевірити',
  enterDeveloperPassword: 'Введіть пароль розробника.',
  verificationNoResponse: 'Не вдалося перевірити — немає відповіді від Dev App.',

  // ── Quick remote (quick-remote.ts) ────────────────────────────────────────
  sendText: 'Надіслати текст',
  sending: 'Надсилання...',

  // ── Screenshots (screenshots.ts) ──────────────────────────────────────────
  captureDisabledTitle: 'Запустіть завантажений Dev App на пристрої, щоб зробити знімок екрана.',
  launchBeforeCapture: 'Запустіть Dev App на пристрої, перш ніж робити знімок екрана.',
  capturing: 'Захоплення...',
  capture: 'Зробити знімок',
  copiedTitle: 'Скопійовано!',
  copyScreenshot: 'Копіювати знімок екрана',
  saveScreenshotAs: 'Зберегти знімок екрана як…',
  clearScreenshot: 'Очистити знімок екрана',
  copiedToClipboard: '✓ Скопійовано в буфер обміну',
  savedTo: (filePath: string): string => `✓ Збережено у: ${filePath}`,
  failedToCopy: (detail: string): string => `Не вдалося скопіювати: ${detail}`,
  couldNotGetCanvasContext: 'Не вдалося отримати контекст полотна',
  couldNotEncodeScreenshot: 'Не вдалося закодувати знімок екрана',
  screenshotPreviewTitle: 'Знімок екрана',

  captureSuccess: 'Знято!',
  rceStreamNotReady: 'Відеопотік ще не готовий.',
  rceVideoConnecting: 'Підключення до відеопотоку…',
  rceVideoReconnecting: 'Повторне підключення до відеопотоку…',
  rceVideoStopped: 'Відеопотік зупинено — пристрій більше не запущений.',
  rceVideoError: (detail: string): string => `Помилка відеопотоку: ${detail}`,
  rceVolumeLabel: 'Гучність',
  rceMuteLabel: 'Вимкнути звук',
  rceUnmuteLabel: 'Увімкнути звук',
  rceDeviceScreenRelay: 'Трансляція Екрана',
  rceGalleryButton: 'Знімки',
  rceGalleryTitle: 'Знімки Сесії',
  rceGalleryEmpty: 'У цій сесії ще не зроблено жодного знімка.',
  rceGalleryCapturedAt: (time: string): string => `Знято ${time}`,
  downloadAll: 'Завантажити Все',
  clearAll: 'Очистити Все',

  // ── Sideloaded app card (sideloaded-app.ts) ───────────────────────────────
  versionLabel: 'Версія:',
  unknown: 'Невідомо',
  noChannelSideloaded: 'Наразі жоден застосунок не завантажено через sideload',
  launching: 'Запуск',
  selectPackageToReplace: 'Виберіть пакет для заміни',
  passwordRequired: 'Потрібен пароль розробника',
  deleting: 'Видалення…',
  deleted: 'Видалено',
  deleteFailed: 'Помилка видалення',
  launch: 'Запустити',

  // ── Sideloading (sideloading.ts) ──────────────────────────────────────────
  dragDropUnavailable: 'Перетягування недоступне в цій збірці',
  selectFileAndPassword: 'Виберіть файл і введіть пароль розробника',
  installing: 'Встановлення...',
  installed: 'Встановлено',
  installFailed: 'Помилка встановлення',
  autoConnect: 'Автопідключення',
  autoConnectConsole: '8085',
  autoConnectConsoleTitle: 'Підключати Консоль (8085) під час встановлення та запуску.',
  autoConnectDebugger: 'BRS', // i18n-todo
  autoConnectDebuggerTitle: 'Встановлювати з увімкненим протоколом налагодження (8081) і підключати Налагоджувач.', // i18n-todo
  autoConnectTsDebugger: 'TS', // i18n-todo
  autoConnectTsDebuggerTitle: 'Install with the TypeScript debugger (9999) enabled and attach it on Install and Launch.', // i18n-todo
  rsgBadge: 'RSG 2.0', // i18n-todo
  rsgBadgePackageTitle: 'The installed package is an RSG 2.0 (TypeScript) app.', // i18n-todo
  hbcPackageWarning: 'Hermes bytecode package: retail Rokus refuse to launch .hbc without the rsg_typescript device token. Rebuild without --compile-ts for a JavaScript package.', // i18n-todo
  install: 'Встановити',
  unknownError: 'Невідома помилка',
  deleteSideloadedChannelConfirm: 'Видалити завантажений через sideload застосунок?',
  deleteSideloadedChannelBody: 'Видаляє завантажений через sideload застосунок і його реєстр розробника з пристрою. Цю дію не можна скасувати.',

  // Shared between screenshots + sideloading
  pleaseEnterDeveloperPassword: 'Введіть пароль розробника',

  // ── Channel performance parse messages (remote-metrics-charts.ts) ─────────
  channelPerfUnavailable: (err: string): string => `Продуктивність каналу недоступна: ${err}`,
  channelPerfUnavailableFailed: 'Продуктивність каналу недоступна (статус: помилка).',
  chartAxisNow: 'зараз',

  // ── Device Performance Action Script capture (device-metrics-performance-step.ts) ──
  captionCpuGraph: 'Використання CPU (графік)',
  captionCpuProcess: 'Використання CPU (процес)',
  captionSystemMemory: 'Використання памʼяті (Система)',
  captionGraphicsMemory: 'Використання памʼяті (Графіка)',
  captionObjectsCount: 'Обʼєкти BrightScript (кількість)',
  captionObjectsMemory: 'Обʼєкти BrightScript (памʼять)',
  captionFrameRate: 'Частота кадрів',
  captionSceneGraphNodes: 'Вузли SceneGraph',
  captionRegistryUsage: 'Використання реєстру',
  captionRendezvous: 'Рандеву SceneGraph',
  captionBeacons: 'Маяки застосунку',
  invalidChartType: 'Недійсний тип графіка продуктивності пристрою.',
  developerModeRequired: 'Щоб зафіксувати метрики продуктивності, на цьому пристрої має бути ввімкнено режим розробника.',
  remoteMetricsRootNotFound: 'Не знайдено кореня віддалених метрик для цієї вкладки пристрою.',
  performanceCardNotFound: (selector: string): string => `Картку продуктивності не знайдено: ${selector}`,
  performanceCardNoVisibleBounds:
    'Картка продуктивності не має видимих меж. Увімкніть «Показати продуктивність пристрою» у розділі «Пульт».',
  chartRasterizeFailed: 'Не вдалося растеризувати графік (порожня або недійсна URL-адреса даних).',
  canvasUnavailable: 'Полотно недоступне',
  couldNotDecodeCaptureForScaling: 'Не вдалося декодувати захоплення для масштабування експорту',
  devicePerfHidden:
    'Картки продуктивності пристрою приховані. У розділі «Пульт» увімкніть «Показати продуктивність пристрою», потім запустіть цей крок знову.',
  couldNotShowDevicePerf:
    'Не вдалося показати продуктивність пристрою автоматично. У розділі «Пульт» увімкніть «Показати продуктивність пристрою», потім запустіть цей крок знову.',
  stopped: 'Зупинено',
  couldNotCaptureDevicePerf:
    'Не вдалося зафіксувати картки продуктивності пристрою. Переконайтеся, що вони видимі, а вікно не згорнуте.',
  devicePerfAutoEnabledSummary:
    '«Показати продуктивність пристрою» було ввімкнено автоматично для цього кроку.',
  skippedNoProcStat: (caption: string): string =>
    `Пропущено захоплення "${caption}" — пристрій ще не створив <proc-stat> (потрібен Roku OS 15.2+).`,
  skippedNoGraphics: (caption: string): string =>
    `Пропущено захоплення "${caption}" — пристрій не повернув дані r2d2-bitmaps.`,
  skippedNotConfigured: (caption: string): string => `Знімок «${caption}» пропущено — цей графік не вибрано в продуктивності пристрою для цього пристрою.`,

  // ── Device metrics: chart export button (device-metrics.ts) ───────────────
  exportAsJson: 'Експортувати як JSON',
  exportAsCsv: 'Експортувати як CSV',
  exportAsImage: 'Експортувати як зображення',
  exportHeapSnapshot: 'Export Heap Snapshot', // i18n-todo
  exportHeapSnapshotDialogTitle: 'Save Heap Snapshot', // i18n-todo
  exportCpuDialogTitle: 'Експортувати дані використання ЦП',
  exportMemoryDialogTitle: 'Експортувати дані використання пам’яті',
  exportObjectsDialogTitle: 'Експортувати дані об’єктів BrightScript',
  exportChartDialogTitleFor: (chart: string): string => `Експортувати дані: ${chart}`,
  nothingToExportYet: 'Поки що немає що експортувати',
  exportedTo: (filePath: string): string => `✓ Експортовано до: ${filePath}`,
  exportFailed: (detail: string): string => `Помилка експорту: ${detail}`,

  // ── Device metrics: process-state labels (device-metrics.ts) ──────────────
  stateRunning: 'Виконується',
  stateSleeping: 'Сон',
  stateIdle: 'Простій',
  stateTracingStop: 'Зупинка трасування',
  stateDiskWait: 'Очікування диска',
  stateStopped: 'Зупинено',
  stateZombie: 'Зомбі',
  stateDead: 'Мертвий',

  // ── Device metrics: objects resource monitor ──────────────────────────────
  updatedAt: (time: string): string => `Оновлено: ${time}`,
  memoryEstimatedHint:
    'Памʼять оцінюється за кількістю обʼєктів і памʼяттю chanperf («used»), коли пристрій не надсилає байти за типами.',
  totalBrightScriptObjects: 'Усього обʼєктів BrightScript',

  // ── Device metrics: header perf strip ─────────────────────────────────────
  latestDevicePerfTitle: 'Остання продуктивність пристрою (клацніть, щоб відкрити пульт)',

  // ── Device metrics: CPU process table ─────────────────────────────────────
  processLabel: 'Процес',
  waitingForProcStat: 'Очікування зразка proc-stat…',
  stateFieldLabel: 'Стан',
  channelUptime: 'Час роботи застосунку',
  sinceFirstObserved: 'Від першого спостереження',
  userCpuTime: 'Час CPU користувача',
  kernelCpuTime: 'Час CPU ядра',
  childCpuTime: 'Час CPU дочірніх процесів',
  childFaults: 'Помилки дочірніх процесів',
  minorMajor: 'Незначні/Значні',
  clockTickRate: 'Частота тактів годинника',
  minorFaults: 'Незначні помилки',
  majorFaults: 'Значні помилки',
  stableFor: (duration: string): string => `Стабільно протягом ${duration}`,
  childCpuTimeSecondary: (user: string, kernel: string): string => `Користувач ${user}, ядро ${kernel}`,

  // ── Device metrics: chart hover series labels ─────────────────────────────
  hoverTotal: 'Усього',
  hoverUser: 'Користувач',
  hoverKernel: 'Ядро',
  hoverUsed: 'Використано',
  hoverResident: 'Резидентна',
  hoverAnonymous: 'Анонімна',
  hoverShared: 'Спільна',
  hoverFile: 'Файлова',
  hoverSwap: 'Swap',
  hoverLimit: 'Ліміт',
  hoverTexture: 'Текстура',
  hoverGfxSystem: 'Система',

  // ── Bitmaps modal (bitmaps-modal.ts) ───────────────────────────────────────
  bitmapsModalTitle: 'Бітмапи графіки',
  bitmapsFooterTotal: 'Усього',
  bitmapsFooterCount: (count: number): string => `${count} бітмапів`,
  bitmapsModalEmpty: 'Дані про бітмапи ще відсутні.',
  bitmapsColName: 'Назва',
  bitmapsColDimensions: 'Розміри',
  bitmapsColBpp: 'BPP',
  bitmapsBppTooltip: 'Бітів на піксель',
  bitmapsUpdatedAt: (timeStr: string, ago: string): string => `Оновлено ${timeStr} (${ago})`,
  bitmapsUpdatedAtPlain: (timeStr: string): string => `Оновлено ${timeStr}`,
  bitmapsUpdatedNever: 'Ще не оновлено',
  bitmapsAgoSeconds: (s: number): string => `${s}с тому`,
  bitmapsAgoMinutes: (m: number): string => `${m}хв тому`,
  bitmapsColSize: 'Розмір',

  // ── Device metrics: error toasts ──────────────────────────────────────────
  chanperfRequestFailed: 'Запит chanperf не вдався',
  couldNotParseChanperf: 'Не вдалося розібрати продуктивність каналу (режим розробника / ECP / chanperf).',
  objectCountsFailed: 'Не вдалося отримати кількість обʼєктів',
  deviceMetricsUnavailable: 'Метрики пристрою недоступні',

  // ── Device metrics: objects empty states ──────────────────────────────────
  objectsEmptyBackground:
    'Немає розподілу обʼєктів BrightScript, поки Dev App у фоновому режимі. Запустіть Dev App на пристрої або перемкніться на нього — метрики та кількість обʼєктів оновлюються лише коли він на передньому плані.',
  objectsEmptyNoForeground:
    'Розподілу об’єктів BrightScript ще немає. Після того як з’єднання повідомить про застосунок на передньому плані, запустіть Dev App, якщо вам потрібна кількість об’єктів завантаженого через sideload Dev App.',
  objectsEmptyNoCounts:
    'Розподілу об’єктів BrightScript ще немає. Переконайтеся, що ввімкнено «Керування через мобільні застосунки» («Доступ до мережі») і що застосунок на передньому плані надає кількість об’єктів.',
  objectsThreadGone: (thread: string): string =>
    `${thread} більше не виконується. Виберіть інший потік або «Усі» у списку потоків.`,
  objectsThreadsNeedOs: 'Об’єкти за потоками потребують Roku OS 14.6 або новішої на пристрої.',
  objectsThreadsNeedRelay:
    'Об’єкти за потоками потребують оновленого RDS Relay у цьому розташуванні. Поточний relay відкидає параметр запиту, який запитує їх у пристрою.',
  objectsThreadsUnavailable: 'Цей пристрій не повідомив об’єкти за потоками.',
  sgnodesTotal: 'Усього вузлів SceneGraph',
  perfWaiting: 'Очікування першого зразка…',
  perfNotReported: 'Цей пристрій не повідомляє це.',
  perfDeviceReports: (error: string): string => `Пристрій повідомляє: ${error}`,
  perfTrackingStarting: 'Запуск відстеження на пристрої…',
  perfTrackingDropped: (n: number): string => `Відстеження · пропущено ${n}`,
  perfNotTracking: 'Не відстежується',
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
  perfEmptyBackground: 'Призупинено, поки Dev App у фоновому режимі. Запустіть його на пристрої або перемкніться на нього, щоб відновити.',
  beaconsEmpty:
    'Немає маяків відтоді, як почалося відстеження. Пристрій записує їх відтепер: вийдіть із застосунку й запустіть його знову для маяків запуску, завантаження та заставки або почніть відтворення для VOD Start.',
  beaconColName: 'Маяк',
  beaconColDuration: 'Тривалість',
  beaconColWhen: 'Завершено',
  beaconStartedAt: (time: string): string => `розпочато ${time}`,
  rdvColSite: 'Місце виклику',
  rdvColCount: 'Кількість',
  rdvColBlocked: 'Заблоковано',
  rdvColLast: 'Останній',
  rdvSitesEmpty: 'Немає рандеву відтоді, як почалося відстеження.',
  rdvMoreSites: (n: number): string => `+${n} ще`,
  rdvClickToCopy: 'Натисніть, щоб скопіювати',
  listColType: 'Тип',
  listColShare: '%',
  beaconLabels: {
    appLaunch: 'Запуск застосунку',
    appCompile: 'Компіляція застосунку',
    appLoad: 'Завантаження застосунку',
    appSplash: 'Заставка',
    appResume: 'Відновлення застосунку',
    appSuspend: 'Призупинення застосунку',
    appExit: 'Вихід із застосунку',
    epgLaunch: 'Запуск EPG',
    vodStart: 'VOD Start',
    liveChannelChange: 'Зміна каналу наживо'
  },

  // ── Device metrics: launch + paused nav ───────────────────────────────────
  launchingProgress: 'Запуск…',
  launchFailed: 'Не вдалося запустити',
  pausedSideloadFull: 'Продуктивність пристрою призупинено, доки Dev App не буде завантажено через sideload.',
  pausedSideloadShort: 'Завантажте, щоб відновити',
  pausedLaunchFull: 'Продуктивність пристрою призупинено, доки Dev App не буде запущено.',
  pausedLaunchShort: 'Запустіть, щоб відновити',
  pausedUnknownFull: 'Продуктивність пристрою призупинено, доки Dev App не буде на передньому плані.',
  pausedUnknownShort: 'Продуктивність пристрою призупинено',
  pausedAppFull: (app: string): string => `Продуктивність пристрою призупинено, доки ${app} не буде на передньому плані.`,
  bringAppToForegroundTitle: (app: string): string => `Виведіть ${app} на передній план на пристрої, щоб увімкнути продуктивність пристрою.`,
  perfEmptyBackgroundApp: (app: string): string => `Призупинено, поки ${app} у фоновому режимі. Запустіть застосунок на пристрої або перемкніться на нього, щоб відновити.`,
  objectsEmptyBackgroundApp: (app: string): string => `Немає розподілу об’єктів BrightScript, поки ${app} у фоновому режимі. Запустіть застосунок на пристрої або перемкніться на нього — кількість оновлюється лише коли він на передньому плані.`,
  bringDevAppToForegroundTitle:
    'Виведіть Dev App на передній план на пристрої, щоб увімкнути продуктивність пристрою.',
  showDevicePerfAutoOnToast:
    '«Показувати продуктивність пристрою» було ввімкнено, щоб Action Script міг зафіксувати графіки.',

  // ── Native dialogs + IPC results (main: dev-app-handlers.ts) ──────────────
  selectRokuChannelPackageTitle: 'Виберіть пакет застосунку Roku',
  rokuChannelPackageFilter: 'Пакет застосунку Roku',
  saveScreenshotDialogTitle: 'Зберегти знімок екрана',
  imagesFilter: 'Зображення',
  screenshotCapturedToast: 'Знімок екрана зроблено!',
  sideloadWrongTypeError: 'Виберіть пакет застосунку Roku у форматі .zip або .pkg',
  failedToSaveScreenshot: (detail: string): string => `Не вдалося зберегти знімок екрана: ${detail}`,

  // ── Rebuild & Install errors (main: rsg-rebuild-handlers.ts) ──────────────
  rsgRebuildErrNoIp: 'A device IP is required.', // i18n-todo
  rsgRebuildErrAlreadyRunning: 'A rebuild is already running for this device.', // i18n-todo
  rsgRebuildErrNoProject: 'No RSG 2.0 project is known for this device — install its zip from the project folder first.', // i18n-todo
  rsgRebuildErrNoPkgDir: 'Build finished but no dist-<kind>/pkg-dir with a manifest was found.', // i18n-todo
  rsgRebuildErrStart: (exec: string, detail: string): string => `Could not start rk (${exec}): ${detail}`, // i18n-todo
  rsgRebuildErrExit: (code: string, tail: string): string => `rk dev exited with code ${code}${tail ? ` — ${tail}` : ''}`, // i18n-todo
};
