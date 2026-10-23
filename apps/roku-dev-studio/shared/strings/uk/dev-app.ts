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
  launch: 'Запустити',

  // ── Sideloading (sideloading.ts) ──────────────────────────────────────────
  dragDropUnavailable: 'Перетягування недоступне в цій збірці',
  selectFileAndPassword: 'Виберіть файл і введіть пароль розробника',
  installing: 'Встановлення...',
  install: 'Встановити',
  unknownError: 'Невідома помилка',
  deleteSideloadedChannelConfirm: 'Видалити завантажений через sideload застосунок?',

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
  captionFrameRate: 'Frame Rate', // i18n-todo
  captionSceneGraphNodes: 'SceneGraph Nodes', // i18n-todo
  captionRegistryUsage: 'Registry Usage', // i18n-todo
  captionRendezvous: 'SceneGraph Rendezvous', // i18n-todo
  captionBeacons: 'App Beacons', // i18n-todo
  invalidChartType: 'Недійсний тип графіка продуктивності пристрою.',
  developerModeRequired: 'Щоб зафіксувати метрики продуктивності, на цьому пристрої має бути ввімкнено режим розробника.',
  remoteMetricsRootNotFound: 'Не знайдено кореня віддалених метрик для цієї вкладки пристрою.',
  performanceCardNotFound: (selector: string): string => `Картку продуктивності не знайдено: ${selector}`,
  performanceCardNoVisibleBounds:
    'Картка продуктивності не має видимих меж. Увімкніть «Показувати продуктивність пристрою» (чотиричастинний макет) у розділі «Пульт».',
  chartRasterizeFailed: 'Не вдалося растеризувати графік (порожня або недійсна URL-адреса даних).',
  canvasUnavailable: 'Полотно недоступне',
  couldNotDecodeCaptureForScaling: 'Не вдалося декодувати захоплення для масштабування експорту',
  devicePerfHidden:
    'Картки продуктивності пристрою приховані. У розділі «Пульт» увімкніть «Показувати продуктивність пристрою» (чотиричастинний макет), потім запустіть цей крок знову.',
  couldNotShowDevicePerf:
    'Не вдалося показати продуктивність пристрою автоматично. У розділі «Пульт» увімкніть «Показувати продуктивність пристрою» (чотиричастинний макет), потім запустіть цей крок знову.',
  stopped: 'Зупинено',
  couldNotCaptureDevicePerf:
    'Не вдалося зафіксувати картки продуктивності пристрою. Переконайтеся, що чотиричастинний макет видимий, а вікно не згорнуте.',
  devicePerfAutoEnabledSummary:
    '«Показувати продуктивність пристрою» (чотиричастинний макет) було ввімкнено автоматично для цього кроку.',
  skippedNoProcStat: (caption: string): string =>
    `Пропущено захоплення "${caption}" — пристрій ще не створив <proc-stat> (потрібен Roku OS 15.2+).`,
  skippedNoGraphics: (caption: string): string =>
    `Пропущено захоплення "${caption}" — пристрій не повернув дані r2d2-bitmaps.`,
  skippedNotConfigured: (caption: string): string => `Skipped "${caption}" capture — this chart is not selected for Device Performance on this device.`, // i18n-todo

  // ── Device metrics: chart export button (device-metrics.ts) ───────────────
  exportAsJson: 'Експортувати як JSON',
  exportAsCsv: 'Експортувати як CSV',
  exportAsImage: 'Експортувати як зображення',
  exportCpuDialogTitle: 'Експортувати дані використання ЦП',
  exportMemoryDialogTitle: 'Експортувати дані використання пам’яті',
  exportObjectsDialogTitle: 'Експортувати дані об’єктів BrightScript',
  exportChartDialogTitleFor: (chart: string): string => `Export ${chart} Data`, // i18n-todo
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
  launchingProgress: 'Запуск…',
  launchFailed: 'Не вдалося запустити',
  pausedSideloadFull: 'Продуктивність пристрою призупинено, доки Dev App не буде завантажено через sideload.',
  pausedSideloadShort: 'Завантажте, щоб відновити',
  pausedLaunchFull: 'Продуктивність пристрою призупинено, доки Dev App не буде запущено.',
  pausedLaunchShort: 'Запустіть, щоб відновити',
  pausedUnknownFull: 'Продуктивність пристрою призупинено, доки Dev App не буде на передньому плані.',
  pausedUnknownShort: 'Продуктивність пристрою призупинено',
  pausedAppFull: (app: string): string => `Device Performance is paused until ${app} is in the foreground.`, // i18n-todo
  bringAppToForegroundTitle: (app: string): string => `Bring ${app} to the foreground on the device to enable Device Performance.`, // i18n-todo
  perfEmptyBackgroundApp: (app: string): string => `Paused while ${app} is in the background. Launch or switch to it on the device to resume.`, // i18n-todo
  objectsEmptyBackgroundApp: (app: string): string => `No BrightScript object breakdown while ${app} is in the background. Launch or switch to it on the device — counts update only when it is in the foreground.`, // i18n-todo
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
};
