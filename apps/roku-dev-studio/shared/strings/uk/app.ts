/**
 * Ukrainian (uk) UI strings for the main app shell (renderer/app.ts): device
 * sidebar cards, device tabs, connect/scan flow, remote-location + server-info
 * modals, device hardware-image modal, Apps tab, ECP/Control-by-Mobile-Apps
 * warnings, toasts, and dialogs.
 *
 * Parametrized strings are functions returning the composed text — the standard
 * way to keep interpolation translatable without a runtime format library.
 * Count-based functions apply Ukrainian (Slavic) 3-form plural logic.
 */
export const app = {
  // Generic display fallbacks
  notAvailable: 'Н/Д',
  unknown: 'Невідомо',
  unknownError: 'Невідома помилка',
  unknownRoku: 'Невідомий Roku',
  rokuDevice: 'Пристрій Roku',
  remote: 'Віддалений',

  // Scan button (sidebar + title bar)
  scan: 'Сканувати',

  // Remote locations — sidebar section
  statusOffline: 'Офлайн',
  connecting: 'Підключення...',
  serverInfoTitle: 'Інформація про сервер',
  deviceCount: (n: number): string => {
    const mod10 = n % 10;
    const mod100 = n % 100;
    const word =
      mod10 === 1 && mod100 !== 11
        ? 'пристрій'
        : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
          ? 'пристрої'
          : 'пристроїв';
    return `${n} ${word}`;
  },
  scanningForDevices: 'Сканування пристроїв...',
  connectingToRelayServer: 'Підключення до relay-сервера...',
  serverOffline: 'Сервер офлайн',
  noRokuDevicesFound: 'Пристроїв Roku не знайдено',
  confirmRemoveLocation: (name: string): string => `Видалити розташування «${name}»?`,
  removeLocationBody: 'Її пристрої буде від’єднано, а збережені дані підключення — забуто. Цю дію не можна скасувати.',

  // Add-location flow (errors surfaced via alert)
  locationHostExists: (host: string, name: string): string =>
    `Розташування з хостом «${host}» вже існує («${name}»).`,
  locationServerExists: (name: string): string =>
    `Розташування з цією адресою сервера вже існує («${name}»).`,
  unableToConnectRelay:
    'Не вдалося підключитися до relay-сервера. Перевірте адресу та переконайтеся, що сервер запущено.',
  failedToConnectRelay: 'Не вдалося підключитися до relay-сервера',
  addLocation: 'Додати розташування',

  // Add-location flow — вкладка RCE
  rceNameRequired: 'Потрібно вказати назву.',
  rceTokenRequired: 'Потрібен токен.',
  rceAccountExists: (name: string): string => `Обліковий запис RCE з назвою «${name}» вже існує.`,
  rceTokenExists: (name: string): string => `Цей токен уже додано як «${name}».`,
  rceUserExists: (name: string): string => `Цей обліковий запис RCE уже додано як «${name}».`,
  locationForgetOnQuitTip: 'Забувається під час виходу із застосунку',
  rceNoStoredAccount: (name: string): string => `Немає збереженого облікового запису RCE з назвою «${name}».`,
  rceAccountStatus: 'Обліковий запис RCE',

  // RCE device lifecycle — Start/Stop
  rceStart: 'Запустити',
  rceStop: 'Зупинити',
  rceStarting: 'Запуск…',
  rceWakeDevice: 'Активувати пристрій',
  rceDevMode: 'Режим розробника',
  rceStatusOff: 'Вимкнено',
  rceNoStartableSnapshot: 'Не знайдено придатного знімка або версії прошивки для цього пристрою.',
  rceNoInstanceUrl: 'Пристрій не має URL-адреси інстансу — він досі запущений?',
  rceNoLongerRunning: 'Пристрій більше не запущений.',
  rceDevPasswordRequired: 'Потрібен пароль розробника.',

  rceStartDeviceOptions: 'Параметри',
  rceStartDeviceOptionsAria: 'Параметри запуску пристрою',
  rceStartDeviceModalTitle: (name: string): string => `Запустити пристрій RCE: ${name}`,
  rceStartDevice: 'Запустити пристрій',
  rceMaxRunTime: 'Максимальний час роботи',
  rceMaxRunTimeHour: 'Год',
  rceMaxRunTimeMin: 'Хв',
  rceMaxRunTimeHint: 'До 48 годин',
  rceFirmwareVersion: 'Версія прошивки',
  rceFirmwareSelectPlaceholder: 'Виберіть прошивку',
  rceFirmwareNoData: 'Немає даних про прошивку',
  rceFirmwareRequired: 'Виберіть версію прошивки.',
  rceFirmwareRetired: (id: string): string => `Прошивка цього пристрою (${id}) більше недоступна — виберіть іншу.`,
  rceFirmwareUnavailable: (id: string): string =>
    `Прошивка ${id} більше недоступна для цього пристрою — натисніть спадне меню поруч із кнопкою «Пуск», щоб вибрати іншу.`,
  rceUseThisSnapshot: 'Використати цей знімок',
  rceSnapshotAria: 'Знімок',
  rceSnapshotSelectPlaceholder: 'Вибрати знімок',
  rceSnapshotInitialOption: 'Початковий знімок',
  rceSnapshotLoadFailed: 'Не вдалося завантажити знімки — використано типове значення.',
  rceSnapshotStarted: 'Запущено',
  rceSnapshotReady: 'Готовий',
  rceSnapshotLive: 'Активний',
  rceSnapshotBase: 'Базовий',

  // RCE user info modal ("User Info" button, GET /user/me)
  rceCloudEmulatorTitle: 'Roku Cloud Emulator',
  rceUserInfoTitle: 'Інформація про користувача',
  rceUserInfoOrganization: 'Організація',
  rceUserInfoName: 'Користувач',
  rceUserInfoEmail: 'Електронна пошта',
  rceUserInfoDevices: 'Пристрої',
  rceUserInfoSnapshots: 'Знімки',
  rceUserInfoMaxRuntime: 'Максимальний час роботи',
  rceUserInfoDevicesValue: (used: number, max: number): string => `${used} / ${max}`,
  rceUserInfoRuntimeValue: (hours: number): string => `${hours}h`,
  rceUserInfoLoadFailed: 'Не вдалося завантажити інформацію про користувача.',
  rceUserInfoLoading: 'Завантаження інформації про користувача...',

  rceUsageHeading: 'Використання — останні 7 днів',
  rceUsageHoursValue: (hours: number): string => `${hours}h`,
  rceUsageBarTooltip: (dateLabel: string, hoursLabel: string): string => `${dateLabel}: ${hoursLabel}`,

  rceDeviceInfoTitle: 'Інформація про пристрій',
  rceDeviceInfoCreated: 'Створено',
  rceDeviceInfoLastSnapshot: 'Останній знімок',
  rceDeviceInfoNote: 'Примітка',
  rceDeviceInfoInstanceId: 'ID екземпляра',
  rceDeviceInfoDurationValue: (h: number, m: number): string => (h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`),

  // Server capabilities modal
  serverCapabilities: {
    remote: { label: 'Дистанційне керування', desc: 'Команди натискання клавіш і навігації' },
    query: { label: 'Запити', desc: 'Інформація про пристрій, стан медіапрогравача' },
    apps: { label: 'Застосунки', desc: 'Список і запуск встановлених застосунків' },
    deepLink: { label: 'Deep-Link', desc: 'Запуск контенту з параметрами' },
    screenshot: { label: 'Знімок екрана', desc: 'Захоплення екрана пристрою' },
    screenRelay: { label: 'Трансляція екрана', desc: 'Пряма відеотрансляція екрана пристрою' },
    devApp: { label: 'Dev App', desc: 'Sideload застосунків розробки' },
    console: { label: 'Консоль', desc: 'Налагоджувальний вивід BrightScript' },
    debugger: { label: 'Налагоджувач', desc: 'Точки зупинки, покрокове виконання, перегляд змінних' },
    tsDebugger: { label: 'Налагоджувач TypeScript', desc: 'Hermes Inspector на порту 9999, точки зупинки, JS Heap' },
    appConnector: { label: 'App Connector', desc: 'Інтеграція RALE TrackerTask' },
    networkInspector: { label: 'Інспектор мережі', desc: 'Захоплення DNS/SNI/HTTP + MITM-проксі' }
  },
  capSupported: 'Підтримується',
  capNeedsRoot: 'Потрібен root',
  capNotSupported: 'Не підтримується',
  serverVersionTitle: 'Версія віддаленого сервера',
  apiVersionTitleHtml: 'Версія <code>roku-dev-studio-api</code>, включена в цей сервер',
  capabilitiesHeading: 'Можливості',

  // Device cards + tabs
  devBadge: 'Dev',
  remoteOff: 'Пульт вимкнено',
  ecpBadgeDisabledTitle: 'Керування через мобільні застосунки вимкнено',
  ecpLimited: 'ECP обмежено',
  ecpBadgeLimitedTitle: 'ECP обмежено: працюють текст, запуск застосунків і запити; повне натискання клавіш може не працювати',
  deviceTypeTv: 'TV',
  deviceTypeStb: 'STB',
  labelType: 'Тип',
  labelIp: 'IP',
  labelModel: 'Модель',
  labelSerial: 'Серійний №',
  labelSw: 'SW',
  labelStatus: 'Статус',
  labelFirmware: 'Прошивка',
  labelSnapshots: 'Знімки',
  expand: 'Розгорнути',
  minimize: 'Згорнути',
  atLocation: (value: string, location: string): string => `${value} @ ${location}`,

  // Device context menu
  copyDeviceName: 'Копіювати назву пристрою',
  copyIpAddress: 'Копіювати IP-адресу',
  copyModelNumber: 'Копіювати номер моделі',
  copySerialNumber: 'Копіювати серійний номер',
  copyAllDetails: 'Копіювати всі відомості',
  deviceDetails: (d: {
    deviceName?: string;
    ip?: string;
    modelName?: string;
    modelNumber?: string;
    serialNumber?: string;
    softwareVersion?: string;
    deviceId?: string;
    networkType?: string;
    wifiMac?: string;
  }): string =>
    `Назва пристрою: ${d.deviceName}
IP-адреса: ${d.ip}
Назва моделі: ${d.modelName}
Номер моделі: ${d.modelNumber}
Серійний номер: ${d.serialNumber}
Версія ПЗ: ${d.softwareVersion || 'Н/Д'}
ID пристрою: ${d.deviceId || 'Н/Д'}
Тип мережі: ${d.networkType || 'Н/Д'}
WiFi MAC: ${d.wifiMac || 'Н/Д'}`,

  // Offline / connection state
  deviceOffline: 'Пристрій офлайн',
  unableToConnectDevice: 'Не вдалося підключитися до цього пристрою Roku.',
  retryConnection: 'Повторити підключення',

  // Device hardware-image modal
  labelScreenSize: 'Розмір екрана',
  labelOsVersionBuild: 'Версія та збірка ОС',
  labelDeveloperPassword: 'Пароль розробника',
  checkForUpdates: 'Перевірити наявність оновлень',
  restartDevice: 'Перезапустити пристрій',
  checkForUpdatesLabel: 'Перевірити наявність оновлень',
  restartDeviceLabel: 'Перезапустити пристрій',
  deviceImageAria: (name: string): string => `${name} — зображення пристрою`,
  deviceImageNotFetched: 'Не вдалося отримати зображення пристрою.',
  viewLargerImage: (name: string): string => `Переглянути більше зображення: ${name}`,
  deviceIpUnavailable: 'IP-адреса пристрою недоступна.',
  setDevPasswordFirst: 'Спочатку встановіть пароль розробника для цього пристрою (вкладка Dev App).',
  actionSucceeded: (label: string): string => `${label} — виконано успішно.`,
  actionFailed: (label: string): string => `${label} — не вдалося.`,
  actionFailedWith: (label: string, err: string): string => `${label} — не вдалося: ${err}`,
  deviceInfoPanelTitle: 'Інформація про пристрій',
  deviceInfoUnavailable: 'Інформація про пристрій недоступна.',
  networkTypeWifi: 'Wi-Fi',
  networkTypeEthernet: 'Ethernet',
  refreshDeviceInfo: 'Оновити інформацію про пристрій',

  // Apps tab
  installedApps: 'Встановлені застосунки',
  installedAppsAndTvInputs: 'Встановлені застосунки та TV-входи',
  rawListOfApps: 'Необроблений список застосунків',
  appsAndInputsList: 'Список застосунків і входів',
  appTileTitle: (name: string, id: string): string => `${name}\nID: ${id}\nНатисніть, щоб запустити`,
  switchToInput: (name: string): string => `Перемкнути на ${name}`,
  failedToLoadApps: 'Не вдалося завантажити застосунки:',
  errorPrefix: 'Помилка:',
  installedAppsHeader: 'ВСТАНОВЛЕНІ ЗАСТОСУНКИ',
  inputsHeader: 'ВХОДИ',
  copied: 'Скопійовано!',
  copyList: 'Копіювати список',

  // Auto-connect toasts
  connectedAutomatically: (label: string): string => `Автоматично підключено до ${label}.`,
  connectedMultipleAutomatically: (count: number): string => {
    const mod10 = count % 10;
    const mod100 = count % 100;
    const phrase =
      mod10 === 1 && mod100 !== 11
        ? 'збереженого пристрою'
        : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
          ? 'збережених пристроїв'
          : 'збережених пристроїв';
    return `Автоматично підключено до ${count} ${phrase}.`;
  },

  offlineStatus: 'Офлайн',

  autoScanReasonOffline: (label: string): string => `${label} зник з мережі. Повторне сканування локальних пристроїв.`,
  autoScanReasonOnline: (label: string): string => `${label} знову в мережі. Повторне сканування локальних пристроїв.`,
  autoScanReasonResume: 'Комп’ютер прокинувся зі сну. Повторне сканування локальних пристроїв.',
  autoScanReasonBackground: (duration: string): string => `Застосунок був у фоні ${duration}. Повторне сканування локальних пристроїв.`,
  autoScanReasonNetwork: 'Мережа змінилася. Повторне сканування локальних пристроїв.',
  autoScanReasonRemoteOnline: (location: string): string => `${location} знову в мережі. Оновлення її пристроїв.`,
  autoScanReasonRemoteDeviceOffline: (label: string, location: string): string => `${label} зник з мережі. Оновлення: ${location}.`,
  autoScanReasonRemoteDeviceOnline: (label: string, location: string): string => `${label} знову в мережі. Оновлення: ${location}.`,
  autoScanBurst: (clauses: string): string => `${clauses}. Повторне сканування локальних пристроїв.`,
  autoScanBurstOffline: (n: number): string => `офлайн: ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'пристрій' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'пристрої' : 'пристроїв'}`,
  autoScanBurstOnline: (n: number): string => `знову в мережі: ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'пристрій' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'пристрої' : 'пристроїв'}`,
  autoScanBurstResume: 'комп’ютер прокинувся зі сну',
  autoScanBurstBackground: 'застосунок повернувся з фону',
  autoScanBurstNetwork: 'мережа змінилася',
  autoScanFound: (n: number): string => `Знайдено нових пристроїв: ${n}.`,
  autoScanRetired: (n: number): string => `Вилучено пристроїв, яких більше немає в мережі: ${n}.`,
  autoScanFoundAndRetired: (found: number, removed: number): string => `Знайдено нових: ${found}, вилучено: ${removed}.`,
  autoScanDurationMin: (m: number): string => `${m} хв`,
  autoScanDurationHrMin: (h: number, m: number): string => `${h} год ${m} хв`,

  // Manual connect
  couldNotConnectToIp: (ip: string): string =>
    `Не вдалося підключитися до ${ip}. Переконайтеся, що пристрій Roku увімкнено та доступний.`,
  connectionError: (err: string): string => `Помилка підключення: ${err}`,

  // Custom title bar
  windowControlsUnavailable: 'Елементи керування вікном недоступні. Закрийте та перезапустіть Roku Dev Studio.',
  restoreDown: 'Відновити',
  maximize: 'Розгорнути',

  // Log file
  couldNotOpenLogFile: (err: string): string => `Не вдалося відкрити файл журналу: ${err}`,

  // File drag & drop onto the main window
  fileDropOverlayReadyOne: (viewerLabel: string): string => `Відпустіть, щоб відкрити у ${viewerLabel}`,
  fileDropOverlayReadyMany: 'Відпустіть, щоб відкрити',
  fileDropOverlayUnsupported: 'Непідтримуваний тип файлу',
  fileDropOverlayGeneric: 'Відпустіть файли, щоб відкрити',
  fileDropLogViewerLabel: 'Переглядач журналів',
  fileDropNetworkSessionViewerLabel: 'Переглядач мережевих сесій',
  fileDropOpenedOne: (name: string, viewerLabel: string): string => `Відкрито «${name}» у ${viewerLabel}`,
  fileDropOpenedMany: (count: number): string => `Відкрито ${count} файлів`,
  fileDropOpenedWithSkipped: (openedCount: number, unsupportedCount: number): string =>
    `Відкрито ${openedCount} файл(ів), пропущено ${unsupportedCount} непідтримуваних`,
  fileDropUnsupportedOne: (name: string): string => `«${name}» — непідтримуваний тип файлу`,
  fileDropUnsupportedMany: (count: number): string => `${count} непідтримуваних файлів — нічого не відкрито`,
  fileDropFailed: 'Не вдалося відкрити перекинуті файли',

  // Help modal
  searchHelpGuide: 'Пошук у довідці та посібнику',

  // ECP / Control by Mobile Apps warnings
  ecpWarnDisabledTitle: 'Керування через мобільні застосунки вимкнено',
  ecpWarnDisabledDesc:
    'Дистанційне керування вимкнено. Увімкніть «Керування через мобільні застосунки» → «Доступ до мережі» на пристрої Roku, щоб користуватися пультом, застосунками та введенням тексту.',
  ecpWarnLimitedTitle: 'Керування через мобільні застосунки: обмежено',
  ecpWarnLimitedDesc:
    'Базовий пульт і введення тексту працюють, але деякі запити застосунків і повне натискання клавіш пульта можуть бути недоступні — встановіть «Доступ до мережі» на <strong>Permissive</strong> або <strong>Enabled</strong> для повної функціональності.',
  ecpWarnSubnetTitle: 'Permissive: перевірте мережу',
  ecpWarnSubnetDesc:
    'Режим Permissive приймає команди лише з тієї самої підмережі. Ваш комп’ютер може бути в іншій підмережі; якщо команди не працюють, перевірте мережу.',

  // App Connector / TrackerTask
  trackerTaskSaved: 'TrackerTask.xml успішно збережено!',
  failedToSaveTrackerTask: 'Не вдалося зберегти TrackerTask.xml:',
  errorSavingTrackerTask: 'Помилка збереження TrackerTask:',
  integrationInfoCopied: 'Інформацію про інтеграцію скопійовано в буфер обміну!',
  failedToCopyClipboard: 'Не вдалося скопіювати в буфер обміну',

  // App init
  appInitFailed: 'Не вдалося ініціалізувати застосунок:',

  // ───────────────────────────────────────────────────────────────────────
  // Static index.html markup (filled by applyI18n). Inline English is kept as
  // the fallback; these mirror it (with ui-text-casing applied to labels).
  // ───────────────────────────────────────────────────────────────────────

  // Title bar
  titleBarToggleSidebar: 'Перемкнути бічну панель',
  titleBarScanTitle: 'Сканувати локальні та віддалені пристрої',
  titleBarScanAria: 'Сканувати пристрої',
  titleBarHelpTitle: 'Довідка та посібник користувача',
  titleBarDevicesPeekTitle: 'Показати пристрої',
  titleBarDevicesPeekHideTitle: 'Сховати пристрої',
  titleBarHelpAria: 'Довідка та посібник',
  helpAndGuide: 'Довідка та посібник',
  floatingRemoteToggleTitle: 'Перемкнути плаваючий пульт, що супроводжує вас за межами вкладок Remote і Dev App',
  floatingRemoteToggleAria: 'Перемкнути плаваючий пульт',
  floatingRemote: 'Плаваючий пульт',
  tryDemoAppTitle: 'Спробувати вбудований демонстраційний застосунок Roku Dev Studio Showcase',
  tryDemoAppAria: 'Спробувати демо-додаток',
  tryDemoApp: 'Спробувати Демо-Додаток',
  appMenu: 'Меню застосунку',
  zoomOut: 'Зменшити масштаб',
  zoomIn: 'Збільшити масштаб',
  resetZoom: 'Скинути масштаб до 100%',
  currentZoomAria: 'Поточний масштаб; натисніть, щоб скинути до 100%',

  // Sidebar — device discovery
  sidebarLocal: 'Локальні',
  manualConnect: 'Підключити вручну',
  addRemoteLocation: 'Додати віддалене розташування',
  viewLogsTitle: 'Переглянути журнали налагодження (Desktop/roku-connector-debug.log)',
  viewLogs: 'Переглянути журнали',

  // Welcome panel
  welcomeSubtitle:
    'Знаходьте пристрої Roku локально або через віддалені relay-сервери, виконуйте sideload і deep-link застосунків, налагоджуйте BrightScript у реальному часі за допомогою потокової Telnet-консолі, автоматизуйте наскрізні тестові сценарії та залучайте ШІ-агентів до циклу розробки через MCP.',
  featureDeviceDiscovery: 'Виявлення пристроїв',
  featureDeviceDiscoveryDesc: 'Автоматично виявляйте пристрої Roku у локальній мережі через SSDP.',
  featureAppsDeepLinking: 'Застосунки та Deep-Linking',
  featureAppsDeepLinkingDesc: 'Переглядайте, запускайте застосунки, використовуйте Deep-Links з власними параметрами.',
  featureDevAppDesc: 'Виконуйте sideload застосунків розробки та автоматично робіть знімки екрана Dev App.',
  featureAppConnectorDesc: 'Виконуйте функції BrightScript у застосунку, завантаженому через sideload.',
  featureFiddle: 'Fiddle',
  featureFiddleDesc: 'Запускайте фрагменти BrightScript на пристрої в редакторі Monaco.',
  featureMcpServer: 'MCP-сервер',
  featureMcpServerDesc: 'Відкрийте доступ до Roku Dev Studio для ШІ-агентів через MCP-сервер.',
  featureDeviceRemote: 'Пульт пристрою',
  featureDeviceRemoteDesc: 'Повноцінний D-pad, медіакерування та введення тексту — як справжній пульт.',
  featureQueryDesc: 'Робіть запити інформації про пристрій, стану медіапрогравача та реєстру через ECP.',
  featureConsoleDesc: 'Переглядайте налагоджувальний вивід BrightScript через Telnet та інші порти пристрою.',
  featureActionScriptsDesc: 'Об’єднуйте натискання клавіш, запуски та виклики RALE в автоматизовані сценарії.',
  featureNetworkInspectorDesc: 'Аналізуйте HTTP/HTTPS-трафік Dev App через MITM-проксі.',
  featureRemoteLocations: 'Віддалені розташування',
  featureRemoteLocationsDesc: 'Підключайтеся до пристроїв Roku через relay-сервери або Roku Cloud Emulator.',

  // Device-panel tabs
  tabRemote: 'Пульт',
  tabApps: 'Застосунки',
  tabQuery: 'Запити',
  tabDevApp: 'Dev App',
  tabConsole: 'Консоль',
  tabAppConnector: 'App Connector',
  tabActionScripts: 'Скрипти дій',
  tabNetwork: 'Мережа',

  // Device panel — performance strip & paused nav
  perfCpu: 'CPU',
  perfMem: 'Пам’ять',
  perfObj: 'Об’єкти',
  perfFps: 'FPS',
  perfNodes: 'Вузли',
  perfReg: 'Реєстр',
  perfRdv: 'Rdv',
  devicePerfPaused: 'Продуктивність пристрою призупинено, доки Dev App не буде на передньому плані.',
  devicePerfPausedShort: 'Продуктивність пристрою призупинено',
  launch: 'Запустити',
  sideloadDevApp: 'Sideload Dev App',
  sideload: 'Sideload',

  // Shared warnings (Developer Mode / Control by Mobile Apps)
  developerModeNotEnabled: 'Режим розробника не увімкнено',
  ecpNotEnabledTitle: 'Керування через мобільні застосунки не увімкнено',
  howToEnable: 'Як увімкнути',
  devAppDevModeDesc: 'Для sideload Dev App потрібно увімкнути режим розробника на пристрої Roku.',
  queryDevModeDesc: 'Деякі функції запитів можуть бути обмежені. Увімкніть режим розробника для повного доступу.',
  inspectorDevModeDesc: 'App Connector потребує Developer Mode та завантаженого через sideload застосунку з TrackerTask.',

  // Remote Section
  keyboardShortcutsRemoteTitle: 'Комбінації клавіш для цього пульта',
  keyboardShortcutsQuickRemoteTitle: 'Комбінації клавіш для швидкого пульта',
  keyboardRemoteHelpAria: 'Довідка з клавіатурних комбінацій пульта',
  showDevicePerformance: 'Показати продуктивність пристрою',
  hideDevicePerformance: 'Приховати продуктивність пристрою',
  devicePerformanceToggleTitle: 'Перемкнути графіки продуктивності пристрою',
  devicePerformance: 'Продуктивність пристрою',
  perfChartsBtnTitle: 'Вибрати графіки',
  perfChartsBtnAria: 'Вибрати графіки продуктивності пристрою',
  perfConfigureTitle: 'Налаштувати продуктивність пристрою',
  perfConfigureAria: 'Налаштувати графіки та параметри продуктивності пристрою',
  perfNoCharts: 'Графіки не вибрано.',
  frameRate: 'Частота кадрів',
  sceneGraphNodes: 'Вузли SceneGraph',
  sgnodesMetricsMode: 'Режим метрик вузлів SceneGraph',
  registryUsage: 'Використання реєстру',
  sgRendezvous: 'Рандеву SceneGraph',
  appBeacons: 'Маяки застосунку',
  legendFps: 'FPS',
  legendRendezvous: 'Рандеву',
  legendBlockedMs: 'Заблоковано',
  toggleFps: 'Перемкнути FPS',
  fpsToggleTitle: 'Перемкнути лічильник FPS на екрані',
  remoteBack: 'Назад',
  remoteHome: 'Головна',
  remoteOptions: 'Опції',
  remoteReplay: 'Повтор',
  remoteVolUp: 'Гучн. +',
  remoteMute: 'Без звуку',
  remoteVolDown: 'Гучн. -',
  remotePower: 'Живлення',
  remoteRewind: 'Перемотка назад',
  remotePlayPause: 'Відтворити/пауза',
  remoteForward: 'Перемотка вперед',
  sendTextPlaceholder: 'Введіть текст для надсилання на Roku...',
  sendText: 'Надіслати текст',
  rokuSecretScreens: 'Секретні екрани Roku',
  secretScreensTitle: 'Послідовності клавіш пульта для секретних і діагностичних екранів Roku',
  sectionRemoteControl: 'Дистанційне керування',
  sectionObjectCounts: 'Кількість об’єктів BrightScript (Dev)',
  cpuUsage: 'Використання CPU',
  sectionMemoryUsage: 'Використання пам’яті',

  // Remote Section — metrics cards
  brightScriptObjects: 'Об’єкти BrightScript',
  objectMetricsMode: 'Режим метрик об’єктів',
  objectsModeCount: 'Кількість',
  objectsModeMemory: 'Пам’ять',
  objectsTop10: 'Топ-10',
  jsHeap: 'JS Heap',
  jsCpu: 'JS CPU',
  jsAllocations: 'Алокації JS',
  rsgBadge: 'RSG 2.0',
  rsgChartBadgeTitle: 'Графік Hermes — малюється, поки застосунок RSG 2.0 (TypeScript) на передньому плані',
  perfJsHeap: 'JS Heap',
  perfJsCpu: 'JS CPU',
  perfJsAlloc: 'Алок. JS',
  perfStateLive: 'Наживо',
  perfStateConnecting: 'Підключення',
  perfStateOffline: 'Офлайн',
  collectGarbage: 'Зібрати сміття',
  saveHeapSnapshot: 'Зберегти знімок купи',
  jsCpuMetricsMode: 'Подання JS CPU',
  jsAllocMetricsMode: 'Подання алокацій JS',
  jsModeActivity: 'Активність',
  jsModeTimeline: 'Часова шкала',
  jsModeFunctions: 'Функції',
  legendRetained: 'Утримано',
  legendGarbage: 'Сміття',
  legendGc: 'GC',
  legendJsBusy: 'JS зайнятий',
  legendNative: 'Нативний',
  legendHost: 'Хост',
  legendAllocatedPerPoll: 'Виділено / опитування',
  objectsThreadFilterTitle: 'Фільтрувати за потоком',
  objectsThreadFilterAria: 'Фільтрувати обʼєкти BrightScript за потоком',
  objectsThreadsPanelTitle: 'Потоки',
  objectsThreadAll: 'Усі',
  objectsChartTrendTitle: 'Показати лінії тренду',
  objectsChartTrendAria: 'Показати лінії тренду об’єктів BrightScript',
  objectsChartBarsTitle: 'Показати стовпчики Топ-10',
  objectsChartBarsAria: 'Показати стовпчики Топ-10 об’єктів BrightScript',
  objectsChartTrendLabel: 'Тренд',
  objectsLegendScrollLeft: 'Прокрутити легенду ліворуч',
  objectsLegendScrollRight: 'Прокрутити легенду праворуч',
  sgnodesChartTrendAria: 'Показати лінії тренду вузлів SceneGraph',
  sgnodesChartBarsAria: 'Показати стовпчики Топ-10 вузлів SceneGraph',
  objectsTableTitle: 'Показати всі типи',
  objectsTableAria: 'Показати всі типи об’єктів BrightScript таблицею',
  sgnodesTableAria: 'Показати всі типи вузлів SceneGraph таблицею',
  objectsChartTableLabel: 'Таблиця',
  rendezvousChartSitesTitle: 'Показати місця виклику',
  rendezvousChartSitesAria: 'Показати місця виклику рандеву',
  rendezvousChartLinesAria: 'Показати лінії тренду рандеву',
  rendezvousSitesLabel: 'Місця виклику',
  cpuMetricsMode: 'Режим метрик CPU',
  cpuModePercent: 'CPU %',
  cpuModeProcess: 'Процес',
  memMetricsMode: 'Режим метрик пам’яті',
  memModeSystem: 'Система',
  memModeGraphics: 'Графіка',
  viewBitmapsTitle: 'Переглянути бітмапи графіки',
  viewBitmapsAria: 'Переглянути бітмапи графіки',
  legendTotal: 'Усього',
  legendUser: 'Користувач',
  legendKernel: 'Ядро',
  legendUsed: 'Використано',
  legendResident: 'Резидентна',
  legendAnonymous: 'Анонімна',
  legendShared: 'Спільна',
  legendFile: 'Файлова',
  legendSwap: 'Swap',
  legendLimit: 'Ліміт',
  legendTexture: 'Текстура',
  legendSystem: 'Система',
  chartInfoTitle: 'Про графік',
  chartInfoAria: 'Про графік',
  chartExportTitle: 'Експортувати дані графіка',
  chartExportAria: 'Експортувати дані графіка',

  // Apps tab
  deepLink: 'Deep-Link',
  moreLaunchOptions: 'Більше параметрів запуску',
  saveAndLaunch: 'Зберегти та запустити',
  deeplinkSaved: 'Збережено',
  selectSavedDeepLink: '-- Виберіть збережений Deep-Link --',
  deleteSavedDeepLink: 'Видалити збережений Deep-Link',
  appId: 'ID застосунку',
  deeplinkAppIdPlaceholder: 'напр., 31440',
  contentId: 'ID контенту',
  contentIdPlaceholder: 'Ідентифікатор контенту',
  mediaType: 'Тип медіа',
  selectPlaceholder: '-- Виберіть --',
  mediaTypeMovie: 'Фільм',
  mediaTypeSeries: 'Серіал',
  mediaTypeEpisode: 'Епізод',
  mediaTypeLive: 'Наживо',
  manageMediaTypes: 'Керувати типами медіа',
  addParameter: 'Додати параметр',
  deeplinkParamKeyPlaceholder: 'Ключ',
  deeplinkParamValuePlaceholder: 'Значення',
  removeParameter: 'Видалити параметр',
  listApps: 'Список',
  loadingApps: 'Завантаження застосунків...',
  inputsSectionLabel: 'Входи',
  noAppsFound: 'Застосунків не знайдено. Натисніть «Оновити», щоб завантажити.',

  // Dev App tab
  auth: 'Автентифікація',
  password: 'Пароль',
  verify: 'Перевірити',
  rememberPasswordTitle: 'Запам’ятати пароль для цього пристрою',
  rememberPasswordOn: 'Увімкнено',
  rememberPasswordOff: 'Вимкнено',
  rememberPasswordLocked: 'Перевірте пароль, щоб увімкнути',
  selectPackage: 'Вибрати пакет',
  install: 'Встановити',
  typeTextShortPlaceholder: 'Введіть текст...',
  send: 'Надіслати',
  autoScreenshot: 'Авто знімок екрана',
  screenshot: 'Знімок екрана',
  copyScreenshot: 'Копіювати знімок екрана',
  downloadScreenshot: 'Завантажити знімок екрана',
  clearScreenshot: 'Очистити знімок екрана',
  capture: 'Захопити',
  clickCapture: 'Захоплення за кліком',

  // Query tab
  queries: 'Запити',
  queryDeviceInfo: 'Device Info',
  queryAllApps: 'All Apps',
  queryActiveApp: 'Active App',
  queryMediaPlayer: 'Media Player',
  queryPlugins: 'Plugins',
  queryMemory: 'Memory',
  openFiddle: 'Відкрити Fiddle',
  openFiddleTitle: 'Відкрити BrightScript Fiddle з попередньо вибраним цим пристроєм',
  openFiddleAria: 'Відкрити BrightScript Fiddle для цього пристрою',
  qsDevice: 'Пристрій',
  qsSceneGraph: 'SceneGraph',
  qsSgRendezvous: 'SG Rendezvous',
  qsFwBeacons: 'FW Beacons',
  qsPerformance: 'Продуктивність',
  qsOther: 'Інше',
  qsTracking: 'Відстеження',
  queryAllNodes: 'All Nodes',
  queryRootNodes: 'Root Nodes',
  queryAppUiTree: 'App UI Tree',
  track: 'Track',
  events: 'Events',
  untrack: 'Untrack',
  queryFrameRate: 'Frame Rate',
  queryChannelPerf: 'Channel Perf',
  queryAppState: 'App State',
  queryRegistry: 'Registry',
  queryObjectCounts: 'Object Counts',
  queryClearLaunchCaches: 'Очистити кеші запуску',
  qsBsProfiler: 'BS Profiler',
  run: 'Запустити',
  customQueryPlaceholder: 'Шукайте в ECP або введіть команду…',
  results: 'Результати',
  removePluginPlaceholder: 'ID застосунку (напр., 987654_cf9a)',
  removePlugin: 'Видалити плагін',

  // Console (Telnet) tab
  telnetConsole: 'Telnet-консоль',
  copyAllLogs: 'Копіювати всі журнали',
  saveLogsToFile: 'Зберегти журнали у файл',
  clearConsole: 'Очистити консоль',
  insertLogMarker: 'Вставити позначку в журнал',
  clearOptions: 'Параметри очищення',
  clearRelayOnly: 'Очистити (лише на relay-сервері)',
  clearLocalAndRelay: 'Очистити (локально та на relay-сервері)',
  findResizeTitle: 'Перетягніть, щоб розширити пошук (подвійний клік — скидання)',
  consoleMonitor: 'Монітор консолі',
  telnetPortBadge: 'Порт 8085',
  connectPullRelayTitle: 'Підключитися та отримати буфер relay',
  connectOptions: 'Параметри підключення',
  connectLiveOnly: 'Підключитися (пропустити наявний буфер журналів)',
  telnetPlaceholder: 'Підключіться, щоб переглянути налагоджувальний вивід BrightScript',
  jumpToLatestLogs: 'Перейти до останніх журналів',

  // App Connector tab
  port: 'Порт',
  logVerbosity: 'Докладність журналу',
  logVerbosityTitle: 'Рівень RALE Logger, що застосовується при підключенні',
  verbosityOff: 'Вимкнено',
  verbosityError: 'Помилка',
  verbosityWarning: 'Попередження',
  verbosityInfo: 'Інформація',
  verbosityDebug: 'Налагодження',
  integrationGuide: 'Посібник з інтеграції',
  integrationGuideTitle: 'Як інтегрувати TrackerTask з App Connector',
  functionLabel: 'Функція',
  connectToLoadFunctions: '-- Підключіться, щоб завантажити функції --',
  execute: 'Виконати',
  parameters: 'Параметри',
  selectFunctionParams: 'Виберіть функцію, щоб побачити параметри',
  response: 'Відповідь',
  updateNode: 'Оновити вузол',
  updateNodeBtnTitle: 'Після Get Node by ID: selectNode, потім setField, removeField або Add Field через setField',
  action: 'Дія',
  fieldAction: 'Дія з полем',
  updateField: 'Оновити поле',
  addField: 'Додати поле',
  removeField: 'Видалити поле',
  field: 'Поле',
  fieldName: 'Назва поля',
  fieldNamePlaceholder: 'напр. text, visible, width',
  fieldType: 'Тип поля',
  typeString: 'String',
  typeInteger: 'Integer',
  typeFloat: 'Float',
  typeBoolean: 'Boolean',
  typeColor: 'Color',
  typeArray: 'Array',
  typeAssocArray: 'AssocArray',
  value: 'Значення',
  fieldValuePlaceholder: 'Скаляри, true/false, JSON для масивів / векторів / об’єктів',

  // Action Scripts tab
  builder: 'Конструктор',
  executor: 'Виконавець',
  copyToExecutor: 'Копіювати до виконавця',
  copyActionScript: 'Копіювати Action Script',
  saveActionScript: 'Зберегти Action Script',
  saveToDirectory: 'Зберегти в папку…',
  moreSaveOptions: 'Більше параметрів збереження',
  addActionToEnable: 'Додайте принаймні одну дію, щоб увімкнути',
  connectToConsole: 'Підключитися до консолі',
  editInBuilder: 'Редагувати в конструкторі',
  editInBuilderTitle: 'Відкрити поточний скрипт на вкладці «Конструктор»',
  importActionScript: 'Імпортувати Action Script',
  importActionScriptTitle: 'Імпортувати або оновити Action Script',
  actions: 'Дії',
  builderImportTitle: 'Імпортувати скрипт з файлу або вставити JSON',
  undoTitle: 'Скасувати (Ctrl+Z)',
  redoTitle: 'Повторити (Ctrl+Shift+Z)',
  clearAllActions: 'Очистити всі дії',
  helpForActionType: 'Довідка для цього типу дії',
  closeAddStep: 'Закрити додавання дії',
  actionType: 'Тип дії',
  addAction: 'Додати дію',
  dragToResize: 'Перетягніть, щоб змінити розмір',
  resizePanels: 'Змінити розмір панелей',
  json: 'JSON',
  uploadJson: 'Завантажити JSON',
  orPasteBelow: 'Або вставте нижче',
  validate: 'Перевірити',
  devPasswordRequired: 'Деякі дії потребують пароль розробника (знімок екрана, sideload):',
  enterDevPassword: 'Введіть пароль розробника',
  clearActions: 'Очистити дії',
  runActionScript: 'Запустити Action Script',
  stopExecution: 'Зупинити виконання',
  copyResultsToClipboard: 'Копіювати результати в буфер обміну',
  saveResultsAsPdf: 'Зберегти результати як PDF',
  clearResultsTitle: 'Очистити результати та звільнити пам’ять (до наступного запуску немає що зберігати)',

  // Network Inspector tab
  networkInspector: 'Інспектор мережі',
  niFindTitle: 'Знайти в трафіку — URL, корисні дані, заголовки, тіла відповідей (⌘/Ctrl+F)',
  niFindAria: 'Знайти в трафіку',
  niFindPrevTitle: 'Попередній збіг (Shift+↑)',
  niFindPrev: 'Попередній збіг',
  niFindNextTitle: 'Наступний збіг (Shift+↓)',
  niFindNext: 'Наступний збіг',
  niFindClear: 'Очистити результати пошуку',
  niDownloadTitle: 'Завантажити сеанс…',
  niDownloadAria: 'Завантажити сеанс',
  niExportHar: 'Експортувати все як HAR',
  niExportSession: 'Експортувати сеанс (.rds-network-inspector.json)',
  niSavePcap: 'Зберегти захоплення пакетів (.pcap)',
  niClearTitle: 'Очистити список сеансів',
  niSetupBadgeTitle: 'Потрібне налаштування захоплення через точку доступу — натисніть для інструкцій',
  niCaptureSetup: 'Налаштування захоплення',
  niPortBadgeTitle: 'Порт проксі недоступний — натисніть для деталей',
  niProxyPortUnavailable: 'Порт проксі недоступний',
  niFilterPlaceholder: 'Фільтрувати трафік…',
  niFilterTitle: 'Фільтрувати трафік — натисніть значок інформації для підтримуваного синтаксису.',
  niClearFilter: 'Очистити фільтр',
  niFilterHelpTitle: 'Довідка з фільтрації та підтримуваний синтаксис',
  niFilterHelpAria: 'Довідка з фільтрації',
  niSessionCountTitle: 'Захоплені сеанси',
  niControls: 'Елементи керування Інспектор мережі',
  niToggleDetailLayout: 'Перемкнути макет деталей',
  niConfigureTitle: 'Налаштувати правила трафіку',
  niGroupByHostTitle: 'Групувати сеанси за іменем хоста',
  niGroupByHost: 'Групувати за хостом',
  niProxiedTitle:
    'Показувати лише запити, що проходять через проксі RDS (повні заголовки + тіло), приховуючи метадані SNI/DNS від захоплення через точку доступу',
  niProxied: 'Через проксі',
  niWaitingForTraffic: 'Очікування трафіку…',
  niScrollBottom: 'Прокрутити до останніх сеансів',

  // App menu (hamburger)
  developerMode: 'Режим розробника',
  privacyMode: 'Режим конфіденційності',
  privacyModeOffTip: 'Режим конфіденційності увімкнено — натисніть, щоб вимкнути',
  privacyModeOffAria: 'Вимкнути режим конфіденційності',
  debugLogging: 'Журналювання налагодження',
  openDiagnosticLogsFolder: 'Відкрити папку діагностичних журналів',
  openLogFile: 'Відкрити файл журналу',
  settings: 'Налаштування',
  clearCacheAndReload: 'Очистити кеш і перезавантажити',
  zoom: 'Масштаб',
  aboutRokuDevStudio: 'Про Roku Dev Studio',
  quitRokuDevStudio: 'Вийти з Roku Dev Studio',

  // ───────────────────────────────────────────────────────────────────────
  // index.html localization pass — cloned-template defaults, empty-states,
  // attribute-only strings, and multi-element prose (data-i18n-html) blocks
  // that the earlier migration left inline.
  // ───────────────────────────────────────────────────────────────────────

  // Sidebar — local devices empty state (prose with <br>/<strong>)
  noDevicesFoundHtml: 'Пристроїв не знайдено.<br>Натисніть <strong>Сканувати</strong>, щоб виявити пристрої Roku.',
  // Sidebar: this machine is refusing local network access to the app (main/lan-health.ts)
  lanBlockedTitle: 'Доступ до локальної мережі заблоковано',
  lanBlockedTitleLikely: 'Доступ до локальної мережі, можливо, заблоковано',
  lanBlockedBodyMac: 'Цей Mac відхиляє з’єднання Roku Dev Studio з локальною мережею. Пристрої не вдасться знайти чи досягти, доки доступ не буде дозволено.',
  lanBlockedBodyWin: 'Windows блокує Roku Dev Studio в цій мережі. Пристрої не вдасться знайти чи досягти, доки застосунок не буде дозволено в брандмауері, а мережу не буде позначено як приватну.',
  lanBlockedBodyLinux: 'Цей комп’ютер блокує з’єднання Roku Dev Studio з локальною мережею. Пристрої не вдасться знайти чи досягти, доки брандмауер або пісочниця не дозволять це.',
  lanBlockedAlreadyAllowed: 'Уже дозволено? Тоді з’єднання фільтрує щось інше на цьому комп’ютері, наприклад брандмауер або захисне програмне забезпечення.',
  lanBlockedOpenMac: 'Відкрити налаштування локальної мережі',
  lanBlockedOpenWin: 'Відкрити налаштування брандмауера',
  lanBlockedOpenLinux: 'Показати, як виправити',
  lanBlockedToast: 'Цей комп’ютер блокує доступ Roku Dev Studio до локальної мережі. Пристрої будуть недоступні, доки доступ не буде дозволено.',
  lanRestoredToast: 'Доступ до локальної мережі відновлено. Пристрої знову доступні.',

  // Device panel header (cloned-template defaults, replaced by JS at runtime)
  deviceNamePlaceholder: 'Назва пристрою',
  perfStripPausedPlaceholder: 'Призупинено — запустіть Dev App, щоб відновити',

  // ECP / Control by Mobile Apps warning descriptions (prose with <strong>)
  ecpRemoteWarningDescHtml:
    'Дистанційне керування (натискання клавіш, застосунки тощо) потребує, щоб «Керування через мобільні застосунки» → «Доступ до мережі» було встановлено на <strong>Enabled</strong> на вашому пристрої Roku.',
  ecpDevAppWarningDescHtml:
    'Функції швидкого пульта та натискання клавіш потребують, щоб «Керування через мобільні застосунки» → «Доступ до мережі» було <strong>Enabled</strong> на вашому пристрої Roku.',

  // Dev App tab — sideloaded-app default + screenshot image alt text
  noChannelSideloaded: 'Застосунок не завантажено через sideload',
  screenshotAlt: 'Знімок екрана Roku',

  // App Connector — Update Node modal intro (prose with <strong>/<code>) + response empty-state
  updateNodeModalIntroHtml:
    'Використовує <strong>шлях</strong> з вашого останнього успішного Get Node by ID. Дії: <code>removeField</code>, <code>setField</code> (додати / оновити).',
  responseWillAppearHere: 'Відповідь з’явиться тут...',

  // Action Scripts — Executor nudge + password-prompt hint (prose with <strong>/<code>)
  executorBuilderNudgeHtml:
    'Використовуйте вкладку <strong>Конструктор</strong>, щоб додавати й редагувати кроки за допомогою підказаних полів. Використовуйте цю область, щоб перевіряти, імпортувати або запускати JSON.',
  executorPasswordPromptHintHtml:
    'Введіть його тут і запустіть знову, або додайте <code>"devPassword": "..."</code> до JSON вашого скрипту.'
};
