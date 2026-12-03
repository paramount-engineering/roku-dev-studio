/**
 * Romanian (ro) UI strings for the main app shell — a translation of
 * shared/strings/app.ts. Same shape, keys, order, and function signatures as the
 * English source; only the string values are localized.
 *
 * Parametrized strings are functions returning the composed Romanian text.
 * Count-based plurals follow Romanian rules: singular for n === 1, plural
 * otherwise, and the preposition "de" is inserted before the noun when n === 0,
 * or when (n % 100) is 0 or falls in 20..99 (e.g. "1 dispozitiv",
 * "3 dispozitive", "20 de dispozitive", "105 dispozitive").
 */
export const app = {
  // Generic display fallbacks
  notAvailable: 'N/A',
  unknown: 'Necunoscut',
  unknownError: 'Eroare necunoscută',
  unknownRoku: 'Roku necunoscut',
  rokuDevice: 'Dispozitiv Roku',
  remote: 'La distanță',

  // Scan button (sidebar + title bar)
  scan: 'Scanează',

  // Remote locations — sidebar section
  statusOffline: 'Offline',
  connecting: 'Se conectează...',
  serverInfoTitle: 'Informații server',
  deviceCount: (n: number): string => {
    const de = n === 0 || n % 100 === 0 || (n % 100 >= 20 && n % 100 <= 99);
    return `${n} ${de ? 'de ' : ''}${n === 1 ? 'dispozitiv' : 'dispozitive'}`;
  },
  scanningForDevices: 'Se caută dispozitive...',
  connectingToRelayServer: 'Se conectează la serverul releu...',
  serverOffline: 'Server offline',
  noRokuDevicesFound: 'Nu s-au găsit dispozitive Roku',
  confirmRemoveLocation: (name: string): string => `Eliminați locația „${name}”?`,
  removeLocationBody: 'Dispozitivele sale sunt deconectate, iar detaliile de conectare salvate sunt uitate. Această acțiune nu poate fi anulată.',

  // Add-location flow (errors surfaced via alert)
  locationHostExists: (host: string, name: string): string =>
    `Există deja o locație cu gazda „${host}” („${name}”).`,
  locationServerExists: (name: string): string =>
    `Există deja o locație cu această adresă de server („${name}”).`,
  unableToConnectRelay:
    'Nu se poate conecta la serverul releu. Verificați adresa și asigurați-vă că serverul rulează.',
  failedToConnectRelay: 'Conectarea la serverul releu a eșuat',
  addLocation: 'Adaugă locație',

  // Add-location flow — fila RCE
  rceNameRequired: 'Este necesar un nume.',
  rceTokenRequired: 'Este necesar un token.',
  rceAccountExists: (name: string): string => `Există deja un cont RCE numit „${name}”.`,
  rceTokenExists: (name: string): string => `Acest token este deja adăugat ca „${name}”.`,
  rceUserExists: (name: string): string => `Acest cont RCE este deja adăugat ca „${name}”.`,
  locationForgetOnQuitTip: 'Uitată la ieșirea din aplicație',
  rceNoStoredAccount: (name: string): string => `Nu există niciun cont RCE salvat numit „${name}”.`,
  rceAccountStatus: 'Cont RCE',

  // RCE device lifecycle — Start/Stop
  rceStart: 'Pornește',
  rceStop: 'Oprește',
  rceStarting: 'Se pornește…',
  rceWakeDevice: 'Trezește dispozitivul',
  rceDevMode: 'Mod dezvoltator',
  rceStatusOff: 'Oprit',
  rceNoStartableSnapshot: 'Nu s-a găsit niciun instantaneu sau nicio versiune de firmware utilizabilă pentru acest dispozitiv.',
  rceNoInstanceUrl: 'Dispozitivul nu are o adresă URL de instanță — mai rulează?',
  rceNoLongerRunning: 'Dispozitivul nu mai rulează.',
  rceDevPasswordRequired: 'Este necesară o parolă de dezvoltator.',

  rceStartDeviceOptions: 'Opțiuni',
  rceStartDeviceOptionsAria: 'Opțiuni de pornire a dispozitivului',
  rceStartDeviceModalTitle: (name: string): string => `Pornește dispozitivul RCE: ${name}`,
  rceStartDevice: 'Pornește dispozitivul',
  rceMaxRunTime: 'Durată maximă de rulare',
  rceMaxRunTimeHour: 'Oră',
  rceMaxRunTimeMin: 'Min',
  rceMaxRunTimeHint: 'Până la 48 de ore',
  rceFirmwareVersion: 'Versiune firmware',
  rceFirmwareSelectPlaceholder: 'Selectează firmware',
  rceFirmwareNoData: 'Fără date despre firmware',
  rceFirmwareRequired: 'Selectează o versiune de firmware.',
  rceFirmwareRetired: (id: string): string => `Firmware-ul acestui dispozitiv (${id}) nu mai este disponibil — selectează unul diferit.`,
  rceFirmwareUnavailable: (id: string): string =>
    `Firmware-ul ${id} nu mai este disponibil pentru acest dispozitiv — apasă pe meniul derulant de lângă Pornește pentru a alege altul.`,
  rceUseThisSnapshot: 'Utilizează acest instantaneu',
  rceSnapshotAria: 'Instantaneu',
  rceSnapshotSelectPlaceholder: 'Selectează instantaneu',
  rceSnapshotInitialOption: 'Instantaneu inițial',
  rceSnapshotLoadFailed: 'Nu s-au putut încărca instantaneele — se folosește valoarea implicită.',
  rceSnapshotStarted: 'Pornit',
  rceSnapshotReady: 'Pregătit',
  rceSnapshotLive: 'Live',
  rceSnapshotBase: 'Bază',

  // RCE user info modal ("User Info" button, GET /user/me)
  rceCloudEmulatorTitle: 'Roku Cloud Emulator',
  rceUserInfoTitle: 'Informații despre utilizator',
  rceUserInfoOrganization: 'Organizație',
  rceUserInfoName: 'Utilizator',
  rceUserInfoEmail: 'E-mail',
  rceUserInfoDevices: 'Dispozitive',
  rceUserInfoSnapshots: 'Instantanee',
  rceUserInfoMaxRuntime: 'Durată maximă de rulare',
  rceUserInfoDevicesValue: (used: number, max: number): string => `${used} / ${max}`,
  rceUserInfoRuntimeValue: (hours: number): string => `${hours}h`,
  rceUserInfoLoadFailed: 'Nu s-au putut încărca informațiile despre utilizator.',
  rceUserInfoLoading: 'Se încarcă informațiile despre utilizator...',

  rceUsageHeading: 'Utilizare — ultimele 7 zile',
  rceUsageHoursValue: (hours: number): string => `${hours}h`,
  rceUsageBarTooltip: (dateLabel: string, hoursLabel: string): string => `${dateLabel}: ${hoursLabel}`,

  rceDeviceInfoTitle: 'Informații despre dispozitiv',
  rceDeviceInfoCreated: 'Creat',
  rceDeviceInfoLastSnapshot: 'Ultimul instantaneu',
  rceDeviceInfoNote: 'Notă',
  rceDeviceInfoInstanceId: 'ID instanță',
  rceDeviceInfoDurationValue: (h: number, m: number): string => (h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`),

  // Server capabilities modal
  serverCapabilities: {
    remote: { label: 'Telecomandă', desc: 'Comenzi de taste și navigare' },
    query: { label: 'Interogare', desc: 'Informații dispozitiv, stare player media' },
    apps: { label: 'Aplicații', desc: 'Listează și lansează aplicațiile instalate' },
    deepLink: { label: 'Deep-Link', desc: 'Lansează conținut cu parametri' },
    screenshot: { label: 'Captură de ecran', desc: 'Capturează ecranul dispozitivului' },
    screenRelay: { label: 'Redirecționare ecran', desc: 'Flux video live al ecranului dispozitivului' },
    devApp: { label: 'Dev App', desc: 'Încarcă lateral aplicații de dezvoltare' },
    console: { label: 'Consolă', desc: 'Ieșire de depanare BrightScript' },
    debugger: { label: 'Depanator', desc: 'Puncte de întrerupere, execuție pas cu pas, inspecția variabilelor' },
    tsDebugger: { label: 'Depanator TypeScript', desc: 'Hermes Inspector pe portul 9999, puncte de întrerupere, JS Heap' },
    appConnector: { label: 'App Connector', desc: 'Integrare RALE TrackerTask' },
    networkInspector: { label: 'Inspector de rețea', desc: 'Capturează DNS/SNI/HTTP + proxy MITM' }
  },
  capSupported: 'Acceptat',
  capNeedsRoot: 'Necesită root',
  capNotSupported: 'Neacceptat',
  serverVersionTitle: 'Versiunea serverului la distanță',
  apiVersionTitleHtml: 'Versiunea <code>roku-dev-studio-api</code> inclusă de acest server',
  capabilitiesHeading: 'Capabilități',

  // Device cards + tabs
  devBadge: 'Dev',
  remoteOff: 'Telecomandă oprită',
  ecpBadgeDisabledTitle: 'Control by Mobile Apps este dezactivat',
  ecpLimited: 'ECP limitat',
  ecpBadgeLimitedTitle: 'ECP limitat: textul, lansarea aplicațiilor și interogarea funcționează; apăsarea completă a tastelor s-ar putea să nu',
  deviceTypeTv: 'TV',
  deviceTypeStb: 'STB',
  labelType: 'Tip',
  labelIp: 'IP',
  labelModel: 'Model',
  labelSerial: 'Serie',
  labelSw: 'SW',
  labelStatus: 'Stare',
  labelFirmware: 'Firmware',
  labelSnapshots: 'Instantanee',
  expand: 'Extinde',
  minimize: 'Minimizează',
  atLocation: (value: string, location: string): string => `${value} @ ${location}`,

  // Device context menu
  copyDeviceName: 'Copiază numele dispozitivului',
  copyIpAddress: 'Copiază adresa IP',
  copyModelNumber: 'Copiază numărul modelului',
  copySerialNumber: 'Copiază numărul de serie',
  copyAllDetails: 'Copiază toate detaliile',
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
    `Nume dispozitiv: ${d.deviceName}
Adresă IP: ${d.ip}
Nume model: ${d.modelName}
Număr model: ${d.modelNumber}
Număr de serie: ${d.serialNumber}
Versiune software: ${d.softwareVersion || 'N/A'}
ID dispozitiv: ${d.deviceId || 'N/A'}
Tip de rețea: ${d.networkType || 'N/A'}
MAC WiFi: ${d.wifiMac || 'N/A'}`,

  // Offline / connection state
  deviceOffline: 'Dispozitiv offline',
  unableToConnectDevice: 'Nu se poate conecta la acest dispozitiv Roku.',
  retryConnection: 'Reîncearcă conectarea',

  // Device hardware-image modal
  labelScreenSize: 'Dimensiune ecran',
  labelOsVersionBuild: 'Versiune și build OS',
  labelDeveloperPassword: 'Parolă de dezvoltator',
  checkForUpdates: 'Caută actualizări',
  restartDevice: 'Repornește dispozitivul',
  checkForUpdatesLabel: 'Caută actualizări',
  restartDeviceLabel: 'Repornește dispozitivul',
  deviceImageAria: (name: string): string => `${name} — imaginea dispozitivului`,
  deviceImageNotFetched: 'Imaginea dispozitivului nu a putut fi obținută.',
  viewLargerImage: (name: string): string => `Vezi imaginea mărită: ${name}`,
  deviceIpUnavailable: 'Adresa IP a dispozitivului nu este disponibilă.',
  setDevPasswordFirst: 'Setați mai întâi parola de dezvoltator a acestui dispozitiv (fila Dev App).',
  actionSucceeded: (label: string): string => `${label} a reușit.`,
  actionFailed: (label: string): string => `${label} a eșuat.`,
  actionFailedWith: (label: string, err: string): string => `${label} a eșuat: ${err}`,
  deviceInfoPanelTitle: 'Informații dispozitiv',
  deviceInfoUnavailable: 'Informațiile despre dispozitiv nu sunt disponibile.',
  networkTypeWifi: 'Wi-Fi',
  networkTypeEthernet: 'Ethernet',
  refreshDeviceInfo: 'Actualizează informațiile dispozitivului',

  // Apps tab
  installedApps: 'Aplicații instalate',
  installedAppsAndTvInputs: 'Aplicații instalate și intrări TV',
  rawListOfApps: 'Listă brută de aplicații',
  appsAndInputsList: 'Listă de aplicații și intrări',
  appTileTitle: (name: string, id: string): string => `${name}\nID: ${id}\nFaceți clic pentru a lansa`,
  switchToInput: (name: string): string => `Comută la ${name}`,
  failedToLoadApps: 'Încărcarea aplicațiilor a eșuat:',
  errorPrefix: 'Eroare:',
  installedAppsHeader: 'APLICAȚII INSTALATE',
  inputsHeader: 'INTRĂRI',
  copied: 'Copiat!',
  copyList: 'Copiază lista',

  // Auto-connect toasts
  connectedAutomatically: (label: string): string => `Conectat automat la ${label}.`,
  connectedMultipleAutomatically: (count: number): string => {
    const de = count === 0 || count % 100 === 0 || (count % 100 >= 20 && count % 100 <= 99);
    return `Conectat automat la ${count} ${de ? 'de ' : ''}dispozitive salvate.`;
  },

  offlineStatus: 'Offline',

  autoScanReasonOffline: (label: string): string => `${label} a devenit offline. Rescanare dispozitive locale.`,
  autoScanReasonOnline: (label: string): string => `${label} este din nou online. Rescanare dispozitive locale.`,
  autoScanReasonResume: 'Computerul s-a trezit din repaus. Rescanare dispozitive locale.',
  autoScanReasonBackground: (duration: string): string => `Aplicația a stat în fundal ${duration}. Rescanare dispozitive locale.`,
  autoScanReasonNetwork: 'Rețeaua s-a schimbat. Rescanare dispozitive locale.',
  autoScanReasonRemoteOnline: (location: string): string => `${location} este din nou online. Se reîmprospătează dispozitivele sale.`,
  autoScanReasonRemoteDeviceOffline: (label: string, location: string): string => `${label} a devenit offline. Se reîmprospătează ${location}.`,
  autoScanReasonRemoteDeviceOnline: (label: string, location: string): string => `${label} este din nou online. Se reîmprospătează ${location}.`,
  autoScanBurst: (clauses: string): string => `${clauses}. Rescanare dispozitive locale.`,
  autoScanBurstOffline: (n: number): string => `offline: ${n} ${n === 1 ? 'dispozitiv' : n < 20 ? 'dispozitive' : 'de dispozitive'}`,
  autoScanBurstOnline: (n: number): string => `din nou online: ${n} ${n === 1 ? 'dispozitiv' : n < 20 ? 'dispozitive' : 'de dispozitive'}`,
  autoScanBurstResume: 'computerul s-a trezit din repaus',
  autoScanBurstBackground: 'aplicația a revenit din fundal',
  autoScanBurstNetwork: 'rețeaua s-a schimbat',
  autoScanFound: (n: number): string => `Dispozitive noi găsite: ${n}.`,
  autoScanRetired: (n: number): string => `Dispozitive eliminate (nu mai sunt în rețea): ${n}.`,
  autoScanFoundAndRetired: (found: number, removed: number): string => `Dispozitive noi: ${found}, eliminate: ${removed}.`,
  autoScanDurationMin: (m: number): string => `${m} min`,
  autoScanDurationHrMin: (h: number, m: number): string => `${h} h ${m} min`,

  // Manual connect
  couldNotConnectToIp: (ip: string): string =>
    `Nu s-a putut conecta la ${ip}. Asigurați-vă că dispozitivul Roku este pornit și accesibil.`,
  connectionError: (err: string): string => `Eroare de conexiune: ${err}`,

  // Custom title bar
  windowControlsUnavailable: 'Comenzile ferestrei nu sunt disponibile. Închideți și reporniți Roku Dev Studio.',
  restoreDown: 'Restabilește în jos',
  maximize: 'Maximizează',

  // Log file
  couldNotOpenLogFile: (err: string): string => `Nu s-a putut deschide fișierul jurnal: ${err}`,

  // File drag & drop onto the main window
  fileDropOverlayReadyOne: (viewerLabel: string): string => `Plasați pentru a deschide în ${viewerLabel}`,
  fileDropOverlayReadyMany: 'Plasați pentru a deschide',
  fileDropOverlayUnsupported: 'Tip de fișier neacceptat',
  fileDropOverlayGeneric: 'Plasați fișiere pentru a deschide',
  fileDropLogViewerLabel: 'Vizualizator jurnale',
  fileDropNetworkSessionViewerLabel: 'Vizualizator sesiune de rețea',
  fileDropOpenedOne: (name: string, viewerLabel: string): string => `S-a deschis „${name}” în ${viewerLabel}`,
  fileDropOpenedMany: (count: number): string => `S-au deschis ${count} fișiere`,
  fileDropOpenedWithSkipped: (openedCount: number, unsupportedCount: number): string =>
    `S-au deschis ${openedCount} fișiere, s-au omis ${unsupportedCount} neacceptate`,
  fileDropUnsupportedOne: (name: string): string => `„${name}” nu este un tip de fișier acceptat`,
  fileDropUnsupportedMany: (count: number): string => `${count} fișiere neacceptate — nu s-a deschis nimic`,
  fileDropFailed: 'Fișierul (fișierele) plasat(e) nu au putut fi deschise',

  // Help modal
  searchHelpGuide: 'Caută în ajutor și ghid',

  // ECP / Control by Mobile Apps warnings
  ecpWarnDisabledTitle: 'Control by Mobile Apps dezactivat',
  ecpWarnDisabledDesc:
    'Telecomanda este oprită. Activați „Control by Mobile Apps” → Network Access pe dispozitivul Roku pentru a folosi telecomanda, aplicațiile și introducerea de text.',
  ecpWarnLimitedTitle: 'Control by Mobile Apps: limitat',
  ecpWarnLimitedDesc:
    'Telecomanda de bază și introducerea de text funcționează, dar unele interogări ale aplicațiilor și apăsarea completă a tastelor de pe telecomandă s-ar putea să nu fie disponibile — setați Network Access la <strong>Permissive</strong> sau <strong>Enabled</strong> pentru funcționalitate completă.',
  ecpWarnSubnetTitle: 'Permissive: verificați rețeaua',
  ecpWarnSubnetDesc:
    'Modul Permissive acceptă comenzi doar din aceeași subrețea. Este posibil ca mașina dvs. să fie într-o subrețea diferită; dacă comenzile eșuează, verificați rețeaua.',

  // App Connector / TrackerTask
  trackerTaskSaved: 'TrackerTask.xml a fost salvat cu succes!',
  failedToSaveTrackerTask: 'Salvarea TrackerTask.xml a eșuat:',
  errorSavingTrackerTask: 'Eroare la salvarea TrackerTask:',
  integrationInfoCopied: 'Informațiile de integrare au fost copiate în clipboard!',
  failedToCopyClipboard: 'Copierea în clipboard a eșuat',

  // App init
  appInitFailed: 'Inițializarea aplicației a eșuat:',

  // ───────────────────────────────────────────────────────────────────────
  // Static index.html markup (filled by applyI18n). Inline English is kept as
  // the fallback; these mirror it (with ui-text-casing applied to labels).
  // ───────────────────────────────────────────────────────────────────────

  // Title bar
  titleBarToggleSidebar: 'Comută bara laterală',
  titleBarScanTitle: 'Scanează dispozitive locale și la distanță',
  titleBarScanAria: 'Scanează dispozitive',
  titleBarHelpTitle: 'Ajutor și ghid de utilizare',
  titleBarDevicesPeekTitle: 'Afișează dispozitivele',
  titleBarDevicesPeekHideTitle: 'Ascunde dispozitivele',
  titleBarHelpAria: 'Ajutor și ghid',
  helpAndGuide: 'Ajutor și ghid',
  floatingRemoteToggleTitle: 'Comută o telecomandă flotantă care te urmează în afara filelor Telecomandă și Dev App',
  floatingRemoteToggleAria: 'Comută telecomanda flotantă',
  floatingRemote: 'Telecomandă flotantă',
  tryDemoAppTitle: 'Încearcă aplicația demonstrativă inclusă Roku Dev Studio Showcase',
  tryDemoAppAria: 'Încearcă aplicația demo',
  tryDemoApp: 'Încearcă Aplicația Demo',
  appMenu: 'Meniul aplicației',
  zoomOut: 'Micșorează',
  zoomIn: 'Mărește',
  resetZoom: 'Resetează zoomul la 100%',
  currentZoomAria: 'Zoom curent; faceți clic pentru a reseta la 100%',

  // Sidebar — device discovery
  sidebarLocal: 'Local',
  manualConnect: 'Conectare manuală',
  addRemoteLocation: 'Adaugă locație la distanță',
  viewLogsTitle: 'Vezi jurnalele de depanare (Desktop/roku-connector-debug.log)',
  viewLogs: 'Vezi jurnalele',

  // Welcome panel
  welcomeSubtitle:
    'Descoperă dispozitive Roku local sau prin relee la distanță, încarcă lateral aplicații și accesează-le prin deep-link, depanează BrightScript în timp real cu o consolă Telnet în flux, automatizează fluxuri de testare cap la cap și adu agenți IA în bucla de dezvoltare prin MCP.',
  featureDeviceDiscovery: 'Descoperire dispozitive',
  featureDeviceDiscoveryDesc: 'Descoperă automat dispozitive Roku în rețeaua locală prin SSDP.',
  featureAppsDeepLinking: 'Aplicații și Deep-Linking',
  featureAppsDeepLinkingDesc: 'Răsfoiește, lansează aplicații, folosește Deep-Links cu parametri personalizați.',
  featureDevAppDesc: 'Încarcă lateral aplicații de dezvoltare și capturează automat ecrane din Dev App.',
  featureAppConnectorDesc: 'Execută funcții BrightScript pe o aplicație încărcată lateral.',
  featureFiddle: 'Fiddle',
  featureFiddleDesc: 'Rulează fragmente BrightScript pe dispozitiv într-un editor Monaco.',
  featureMcpServer: 'Server MCP',
  featureMcpServerDesc: 'Expune Roku Dev Studio agenților IA folosind serverul MCP.',
  featureDeviceRemote: 'Telecomandă dispozitiv',
  featureDeviceRemoteDesc: 'D-pad complet, comenzi media și introducere de text — ca o telecomandă reală.',
  featureQueryDesc: 'Interoghează informații despre dispozitiv, starea player-ului media și registrul prin ECP.',
  featureConsoleDesc: 'Vezi ieșirea de depanare BrightScript prin Telnet și alte porturi ale dispozitivului.',
  featureActionScriptsDesc: 'Înlănțuie apăsări de taste, lansări și apeluri RALE în fluxuri automatizate.',
  featureNetworkInspectorDesc: 'Inspectează traficul HTTP/HTTPS al Dev App printr-un proxy MITM.',
  featureRemoteLocations: 'Locații la distanță',
  featureRemoteLocationsDesc: 'Conectează-te la dispozitive Roku prin servere releu sau un Roku Cloud Emulator.',

  // Device-panel tabs
  tabRemote: 'Telecomandă',
  tabApps: 'Aplicații',
  tabQuery: 'Interogare',
  tabDevApp: 'Dev App',
  tabConsole: 'Consolă',
  tabAppConnector: 'App Connector',
  tabActionScripts: 'Scripturi de acțiune',
  tabNetwork: 'Rețea',

  // Device panel — performance strip & paused nav
  perfCpu: 'CPU',
  perfMem: 'Mem',
  perfObj: 'Obj',
  perfFps: 'FPS',
  perfNodes: 'Noduri',
  perfReg: 'Reg',
  perfRdv: 'Rdv',
  devicePerfPaused: 'Performanța dispozitivului este în pauză până când Dev App este în prim-plan.',
  devicePerfPausedShort: 'Performanța dispozitivului în pauză',
  launch: 'Lansează',
  sideloadDevApp: 'Încarcă lateral Dev App',
  sideload: 'Încarcă lateral',

  // Shared warnings (Developer Mode / Control by Mobile Apps)
  developerModeNotEnabled: 'Developer Mode nu este activat',
  ecpNotEnabledTitle: 'Control by Mobile Apps nu este activat',
  howToEnable: 'Cum se activează',
  devAppDevModeDesc: 'Încărcarea laterală a Dev App necesită activarea Developer Mode pe dispozitivul Roku.',
  queryDevModeDesc: 'Unele funcții de interogare pot fi limitate. Activați Developer Mode pentru acces complet.',
  inspectorDevModeDesc: 'App Connector necesită Developer Mode și o aplicație încărcată lateral cu TrackerTask.',

  // Remote Section
  keyboardShortcutsRemoteTitle: 'Scurtături de tastatură pentru această telecomandă',
  keyboardShortcutsQuickRemoteTitle: 'Scurtături de tastatură pentru telecomanda rapidă',
  keyboardRemoteHelpAria: 'Ajutor pentru scurtăturile de tastatură ale telecomenzii',
  showDevicePerformance: 'Afișează performanța dispozitivului',
  hideDevicePerformance: 'Ascunde performanța dispozitivului',
  devicePerformanceToggleTitle: 'Comută graficele de performanță ale dispozitivului',
  devicePerformance: 'Performanța dispozitivului',
  perfChartsBtnTitle: 'Alege graficele',
  perfChartsBtnAria: 'Alege graficele de performanță ale dispozitivului',
  perfConfigureTitle: 'Configurează performanța dispozitivului',
  perfConfigureAria: 'Configurează graficele și opțiunile de performanță ale dispozitivului',
  perfNoCharts: 'Niciun grafic selectat.',
  frameRate: 'Rată de cadre',
  sceneGraphNodes: 'Noduri SceneGraph',
  sgnodesMetricsMode: 'Mod metrici noduri SceneGraph',
  registryUsage: 'Utilizare registru',
  sgRendezvous: 'Rendezvous SceneGraph',
  appBeacons: 'Beacon-uri aplicație',
  legendFps: 'FPS',
  legendRendezvous: 'Rendezvous',
  legendBlockedMs: 'Blocat',
  toggleFps: 'Comută FPS',
  fpsToggleTitle: 'Comută contorul FPS de pe ecran',
  remoteBack: 'Înapoi',
  remoteHome: 'Acasă',
  remoteOptions: 'Opțiuni',
  remoteReplay: 'Reluare',
  remoteVolUp: 'Vol +',
  remoteMute: 'Mut',
  remoteVolDown: 'Vol -',
  remotePower: 'Pornire',
  remoteRewind: 'Derulare înapoi',
  remotePlayPause: 'Redare/Pauză',
  remoteForward: 'Derulare înainte',
  sendTextPlaceholder: 'Scrieți textul de trimis către Roku...',
  sendText: 'Trimite text',
  rokuSecretScreens: 'Ecrane secrete Roku',
  secretScreensTitle: 'Secvențe de taste pe telecomandă pentru ecranele secrete și de diagnosticare Roku',
  sectionRemoteControl: 'Telecomandă',
  sectionObjectCounts: 'Număr de obiecte BrightScript (Dev)',
  cpuUsage: 'Utilizare CPU',
  sectionMemoryUsage: 'Utilizare memorie',

  // Remote Section — metrics cards
  brightScriptObjects: 'Obiecte BrightScript',
  objectMetricsMode: 'Mod metrici obiecte',
  objectsModeCount: 'Număr',
  objectsModeMemory: 'Memorie',
  objectsTop10: 'Top 10',
  jsHeap: 'JS Heap',
  jsCpu: 'JS CPU',
  jsAllocations: 'Alocări JS',
  rsgBadge: 'RSG 2.0',
  rsgChartBadgeTitle: 'Grafic Hermes — desenat cât timp o aplicație RSG 2.0 (TypeScript) este în prim-plan',
  perfJsHeap: 'JS Heap',
  perfJsCpu: 'JS CPU',
  perfJsAlloc: 'Aloc. JS',
  perfStateLive: 'În direct',
  perfStateConnecting: 'Se conectează',
  perfStateOffline: 'Offline',
  collectGarbage: 'Colectează gunoiul',
  saveHeapSnapshot: 'Salvează instantaneul heap',
  jsCpuMetricsMode: 'Vizualizare JS CPU',
  jsAllocMetricsMode: 'Vizualizare alocări JS',
  jsModeActivity: 'Activitate',
  jsModeTimeline: 'Cronologie',
  jsModeFunctions: 'Funcții',
  legendRetained: 'Reținută',
  legendGarbage: 'Gunoi',
  legendGc: 'GC',
  legendJsBusy: 'JS ocupat',
  legendNative: 'Nativ',
  legendHost: 'Host',
  legendAllocatedPerPoll: 'Alocat / interogare',
  objectsThreadFilterTitle: 'Filtrează după fir',
  objectsThreadFilterAria: 'Filtrează obiectele BrightScript după fir',
  objectsThreadsPanelTitle: 'Fire',
  objectsThreadAll: 'Toate',
  objectsChartTrendTitle: 'Afișează liniile de tendință',
  objectsChartTrendAria: 'Afișează liniile de tendință ale obiectelor BrightScript',
  objectsChartBarsTitle: 'Afișează barele Top 10',
  objectsChartBarsAria: 'Afișează barele Top 10 ale obiectelor BrightScript',
  objectsChartTrendLabel: 'Tendință',
  objectsLegendScrollLeft: 'Derulează legenda la stânga',
  objectsLegendScrollRight: 'Derulează legenda la dreapta',
  sgnodesChartTrendAria: 'Afișează liniile de tendință ale nodurilor SceneGraph',
  sgnodesChartBarsAria: 'Afișează barele Top 10 ale nodurilor SceneGraph',
  objectsTableTitle: 'Afișează toate tipurile',
  objectsTableAria: 'Afișează toate tipurile de obiecte BrightScript ca tabel',
  sgnodesTableAria: 'Afișează toate tipurile de noduri SceneGraph ca tabel',
  objectsChartTableLabel: 'Tabel',
  rendezvousChartSitesTitle: 'Afișează punctele de apel',
  rendezvousChartSitesAria: 'Afișează punctele de apel ale rendezvous',
  rendezvousChartLinesAria: 'Afișează liniile de tendință ale rendezvous',
  rendezvousSitesLabel: 'Puncte de apel',
  cpuMetricsMode: 'Mod metrici CPU',
  cpuModePercent: 'CPU %',
  cpuModeProcess: 'Proces',
  memMetricsMode: 'Mod metrici memorie',
  memModeSystem: 'Sistem',
  memModeGraphics: 'Grafică',
  viewBitmapsTitle: 'Vizualizare bitmapuri grafice',
  viewBitmapsAria: 'Vizualizare bitmapuri grafice',
  legendTotal: 'Total',
  legendUser: 'Utilizator',
  legendKernel: 'Kernel',
  legendUsed: 'Utilizat',
  legendResident: 'Rezident',
  legendAnonymous: 'Anonim',
  legendShared: 'Partajat',
  legendFile: 'Fișier',
  legendSwap: 'Swap',
  legendLimit: 'Limită',
  legendTexture: 'Textură',
  legendSystem: 'Sistem',
  chartInfoTitle: 'Informații despre Grafic',
  chartInfoAria: 'Informații despre Grafic',
  chartExportTitle: 'Exportă Datele Graficului',
  chartExportAria: 'Exportă Datele Graficului',

  // Apps tab
  deepLink: 'Deep-Link',
  moreLaunchOptions: 'Mai multe opțiuni de lansare',
  saveAndLaunch: 'Salvează și lansează',
  deeplinkSaved: 'Salvat',
  selectSavedDeepLink: '-- Selectează un Deep-Link salvat --',
  deleteSavedDeepLink: 'Șterge Deep-Link-ul salvat',
  appId: 'ID aplicație',
  deeplinkAppIdPlaceholder: 'ex.: 31440',
  contentId: 'ID conținut',
  contentIdPlaceholder: 'Identificator de conținut',
  mediaType: 'Tip media',
  selectPlaceholder: '-- Selectează --',
  mediaTypeMovie: 'Film',
  mediaTypeSeries: 'Serial',
  mediaTypeEpisode: 'Episod',
  mediaTypeLive: 'În direct',
  manageMediaTypes: 'Gestionează tipurile media',
  addParameter: 'Adaugă parametru',
  deeplinkParamKeyPlaceholder: 'Cheie',
  deeplinkParamValuePlaceholder: 'Valoare',
  removeParameter: 'Elimină parametru',
  listApps: 'Listează',
  loadingApps: 'Se încarcă aplicațiile...',
  inputsSectionLabel: 'Intrări',
  noAppsFound: 'Nu s-au găsit aplicații. Faceți clic pe Reîmprospătează pentru a le încărca.',

  // Dev App tab
  auth: 'Autentificare',
  password: 'Parolă',
  verify: 'Verifică',
  rememberPasswordTitle: 'Reține parola pentru acest dispozitiv',
  rememberPasswordOn: 'Pornit',
  rememberPasswordOff: 'Oprit',
  rememberPasswordLocked: 'Verifică parola pentru a activa',
  selectPackage: 'Selectează pachetul',
  install: 'Instalează',
  typeTextShortPlaceholder: 'Scrieți textul...',
  send: 'Trimite',
  autoScreenshot: 'Captură automată',
  screenshot: 'Captură de ecran',
  copyScreenshot: 'Copiază captura',
  downloadScreenshot: 'Descarcă captura',
  clearScreenshot: 'Șterge captura',
  capture: 'Capturează',
  clickCapture: 'Faceți clic pe Capturează',

  // Query tab
  queries: 'Interogări',
  queryDeviceInfo: 'Device Info',
  queryAllApps: 'All Apps',
  queryActiveApp: 'Active App',
  queryMediaPlayer: 'Media Player',
  queryPlugins: 'Plugins',
  queryMemory: 'Memory',
  openFiddle: 'Deschide Fiddle',
  openFiddleTitle: 'Deschide BrightScript Fiddle cu acest dispozitiv preselectat',
  openFiddleAria: 'Deschide BrightScript Fiddle pentru acest dispozitiv',
  qsDevice: 'Dispozitiv',
  qsSceneGraph: 'SceneGraph',
  qsSgRendezvous: 'SG Rendezvous',
  qsFwBeacons: 'FW Beacons',
  qsPerformance: 'Performanță',
  qsOther: 'Altele',
  qsTracking: 'Urmărire',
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
  queryClearLaunchCaches: 'Golește cache-urile de lansare',
  qsBsProfiler: 'BS Profiler',
  run: 'Rulează',
  customQueryPlaceholder: 'Caută în ECP sau tastează o comandă…',
  results: 'Rezultate',
  removePluginPlaceholder: 'ID aplicație (ex.: 987654_cf9a)',
  removePlugin: 'Elimină plugin-ul',

  // Console (Telnet) tab
  telnetConsole: 'Consolă Telnet',
  copyAllLogs: 'Copiază toate jurnalele',
  saveLogsToFile: 'Salvează jurnalele într-un fișier',
  clearConsole: 'Golește consola',
  insertLogMarker: 'Inserează marcaj în jurnal',
  clearOptions: 'Opțiuni de golire',
  clearRelayOnly: 'Golește (doar pe serverul releu)',
  clearLocalAndRelay: 'Golește (local și pe serverul releu)',
  findResizeTitle: 'Trageți pentru a lărgi căutarea (dublu-clic pentru resetare)',
  consoleMonitor: 'Monitor consolă',
  telnetPortBadge: 'Port 8085',
  connectPullRelayTitle: 'Conectează și preia bufferul releului',
  connectOptions: 'Opțiuni de conectare',
  connectLiveOnly: 'Conectează (omite bufferul de jurnale existent)',
  telnetPlaceholder: 'Conectați-vă pentru a vedea ieșirea de depanare BrightScript',
  jumpToLatestLogs: 'Sari la cele mai recente jurnale',

  // App Connector tab
  port: 'Port',
  logVerbosity: 'Detaliere jurnal',
  logVerbosityTitle: 'Nivelul logger-ului RALE aplicat la conectare',
  verbosityOff: 'Oprit',
  verbosityError: 'Eroare',
  verbosityWarning: 'Avertisment',
  verbosityInfo: 'Info',
  verbosityDebug: 'Depanare',
  integrationGuide: 'Ghid de integrare',
  integrationGuideTitle: 'Cum se integrează TrackerTask cu App Connector',
  functionLabel: 'Funcție',
  connectToLoadFunctions: '-- Conectați-vă pentru a încărca funcțiile --',
  execute: 'Execută',
  parameters: 'Parametri',
  selectFunctionParams: 'Selectați o funcție pentru a vedea parametrii',
  response: 'Răspuns',
  updateNode: 'Actualizează nodul',
  updateNodeBtnTitle: 'După Get Node by ID: selectNode apoi setField, removeField sau Add Field prin setField',
  action: 'Acțiune',
  fieldAction: 'Acțiune câmp',
  updateField: 'Actualizează câmpul',
  addField: 'Adaugă câmp',
  removeField: 'Elimină câmpul',
  field: 'Câmp',
  fieldName: 'Nume câmp',
  fieldNamePlaceholder: 'ex.: text, visible, width',
  fieldType: 'Tip câmp',
  typeString: 'String',
  typeInteger: 'Integer',
  typeFloat: 'Float',
  typeBoolean: 'Boolean',
  typeColor: 'Color',
  typeArray: 'Array',
  typeAssocArray: 'AssocArray',
  value: 'Valoare',
  fieldValuePlaceholder: 'Scalari, true/false, JSON pentru Arrays / Vectors / Objects',

  // Action Scripts tab
  builder: 'Constructor',
  executor: 'Executor',
  copyToExecutor: 'Copiază în Executor',
  copyActionScript: 'Copiază scriptul de acțiune',
  saveActionScript: 'Salvează scriptul de acțiune',
  saveToDirectory: 'Salvează în folder…',
  moreSaveOptions: 'Mai multe opțiuni de salvare',
  addActionToEnable: 'Adăugați cel puțin o acțiune pentru a activa',
  connectToConsole: 'Conectează-te la consolă',
  editInBuilder: 'Editează în Constructor',
  editInBuilderTitle: 'Deschide scriptul curent în fila Constructor',
  importActionScript: 'Importă scriptul de acțiune',
  importActionScriptTitle: 'Importă sau actualizează scriptul de acțiune',
  actions: 'Acțiuni',
  builderImportTitle: 'Importă scriptul dintr-un fișier sau lipește JSON',
  undoTitle: 'Anulează (Ctrl+Z)',
  redoTitle: 'Refă (Ctrl+Shift+Z)',
  clearAllActions: 'Șterge toate acțiunile',
  helpForActionType: 'Ajutor pentru acest tip de acțiune',
  closeAddStep: 'Închide adăugarea acțiunii',
  actionType: 'Tip de acțiune',
  addAction: 'Adaugă acțiune',
  dragToResize: 'Trageți pentru redimensionare',
  resizePanels: 'Redimensionează panourile',
  json: 'JSON',
  uploadJson: 'Încarcă JSON',
  orPasteBelow: 'Sau lipiți mai jos',
  validate: 'Validează',
  devPasswordRequired: 'Parola de dezvoltator este necesară pentru unele acțiuni (captură de ecran, încărcare laterală):',
  enterDevPassword: 'Introduceți parola de dezvoltator',
  clearActions: 'Șterge acțiunile',
  runActionScript: 'Rulează scriptul de acțiune',
  stopExecution: 'Oprește execuția',
  copyResultsToClipboard: 'Copiază rezultatele în clipboard',
  saveResultsAsPdf: 'Salvează rezultatele ca PDF',
  clearResultsTitle: 'Șterge rezultatele și eliberează memoria (Salvarea nu va avea nimic până la următoarea Rulare)',

  // Network Inspector tab
  networkInspector: 'Inspector de rețea',
  niFindTitle: 'Caută în trafic — URL, payload-uri, anteturi, corpuri de răspuns (⌘/Ctrl+F)',
  niFindAria: 'Caută în trafic',
  niFindPrevTitle: 'Potrivirea anterioară (Shift+↑)',
  niFindPrev: 'Potrivirea anterioară',
  niFindNextTitle: 'Potrivirea următoare (Shift+↓)',
  niFindNext: 'Potrivirea următoare',
  niFindClear: 'Șterge rezultatele căutării',
  niDownloadTitle: 'Descarcă sesiunea…',
  niDownloadAria: 'Descarcă sesiunea',
  niExportHar: 'Exportă tot ca HAR',
  niExportSession: 'Exportă sesiunea (.rds-network-inspector.json)',
  niSavePcap: 'Salvează captura de pachete (.pcap)',
  niClearTitle: 'Șterge lista de sesiuni',
  niSetupBadgeTitle: 'Este necesară configurarea capturii prin hotspot — faceți clic pentru instrucțiuni',
  niCaptureSetup: 'Configurare captură',
  niPortBadgeTitle: 'Portul proxy nu este disponibil — faceți clic pentru detalii',
  niProxyPortUnavailable: 'Portul proxy nu este disponibil',
  niFilterPlaceholder: 'Filtrează traficul…',
  niFilterTitle: 'Filtrează traficul — faceți clic pe pictograma info pentru sintaxa acceptată.',
  niClearFilter: 'Șterge filtrul',
  niFilterHelpTitle: 'Ajutor pentru filtrare și sintaxa acceptată',
  niFilterHelpAria: 'Ajutor pentru filtrare',
  niSessionCountTitle: 'Sesiuni capturate',
  niControls: 'Comenzi Inspector de rețea',
  niToggleDetailLayout: 'Comută aspectul detaliilor',
  niConfigureTitle: 'Configurează regulile de trafic',
  niGroupByHostTitle: 'Grupează sesiunile după numele gazdei',
  niGroupByHost: 'Grupează după gazdă',
  niProxiedTitle:
    'Afișează doar cererile trecute prin proxy RDS (anteturi complete + corp), ascunzând metadatele SNI/DNS din captura prin hotspot',
  niProxied: 'Prin proxy',
  niWaitingForTraffic: 'Se așteaptă trafic…',
  niScrollBottom: 'Derulează la cele mai recente sesiuni',

  // App menu (hamburger)
  developerMode: 'Developer Mode',
  privacyMode: 'Mod confidențialitate',
  privacyModeOffTip: 'Mod confidențialitate activat — faceți clic pentru a-l dezactiva',
  privacyModeOffAria: 'Dezactivează modul confidențialitate',
  debugLogging: 'Jurnalizare de depanare',
  openDiagnosticLogsFolder: 'Deschide folderul jurnalelor de diagnosticare',
  openLogFile: 'Deschide fișierul jurnal',
  settings: 'Setări',
  clearCacheAndReload: 'Golește cache-ul și reîncarcă',
  zoom: 'Zoom',
  aboutRokuDevStudio: 'Despre Roku Dev Studio',
  quitRokuDevStudio: 'Ieși din Roku Dev Studio',

  // ───────────────────────────────────────────────────────────────────────
  // index.html localization pass — cloned-template defaults, empty-states,
  // attribute-only strings, and multi-element prose (data-i18n-html) blocks
  // that the earlier migration left inline.
  // ───────────────────────────────────────────────────────────────────────

  // Sidebar — local devices empty state (prose with <br>/<strong>)
  noDevicesFoundHtml: 'Nu s-au găsit dispozitive.<br>Apasă <strong>Scanează</strong> pentru a descoperi dispozitive Roku.',
  // Sidebar: this machine is refusing local network access to the app (main/lan-health.ts)
  lanBlockedTitle: 'Acces la rețeaua locală blocat',
  lanBlockedTitleLikely: 'Accesul la rețeaua locală ar putea fi blocat',
  lanBlockedBodyMac: 'Acest Mac refuză conexiunile Roku Dev Studio la rețeaua locală. Dispozitivele nu pot fi găsite sau accesate până când accesul nu este permis.',
  lanBlockedBodyWin: 'Windows blochează Roku Dev Studio în această rețea. Dispozitivele nu pot fi găsite sau accesate până când aplicația nu este permisă prin firewall, iar rețeaua nu este setată ca Privată.',
  lanBlockedBodyLinux: 'Acest computer blochează conexiunile Roku Dev Studio la rețeaua locală. Dispozitivele nu pot fi găsite sau accesate până când firewall-ul sau sandbox-ul nu permite acest lucru.',
  lanBlockedAlreadyAllowed: 'Este deja permis? Atunci altceva de pe acest computer, cum ar fi un firewall sau un software de securitate, filtrează conexiunea.',
  lanBlockedOpenMac: 'Deschide setările pentru rețeaua locală',
  lanBlockedOpenWin: 'Deschide setările firewall-ului',
  lanBlockedOpenLinux: 'Arată cum se rezolvă',
  lanBlockedToast: 'Acest computer blochează accesul Roku Dev Studio la rețeaua locală. Dispozitivele nu pot fi accesate până când accesul nu este permis.',
  lanRestoredToast: 'Accesul la rețeaua locală a revenit. Dispozitivele pot fi accesate din nou.',

  // Device panel header (cloned-template defaults, replaced by JS at runtime)
  deviceNamePlaceholder: 'Nume dispozitiv',
  perfStripPausedPlaceholder: 'În pauză — lansează Dev App pentru a relua',

  // ECP / Control by Mobile Apps warning descriptions (prose with <strong>)
  ecpRemoteWarningDescHtml:
    'Telecomanda (apăsare de taste, aplicații etc.) necesită ca „Control by Mobile Apps” → Network Access să fie setat la <strong>Enabled</strong> pe dispozitivul Roku.',
  ecpDevAppWarningDescHtml:
    'Telecomanda rapidă și funcțiile de apăsare a tastelor necesită ca „Control by Mobile Apps” → Network Access să fie <strong>Enabled</strong> pe dispozitivul Roku.',

  // Dev App tab — sideloaded-app default + screenshot image alt text
  noChannelSideloaded: 'Nicio aplicație încărcată lateral',
  screenshotAlt: 'Captură de ecran Roku',

  // App Connector — Update Node modal intro (prose with <strong>/<code>) + response empty-state
  updateNodeModalIntroHtml:
    'Folosește <strong>calea</strong> de la ultima executare reușită a Get Node by ID. Acțiuni: <code>removeField</code>, <code>setField</code> (adaugă / actualizează).',
  responseWillAppearHere: 'Răspunsul va apărea aici...',

  // Action Scripts — Executor nudge + password-prompt hint (prose with <strong>/<code>)
  executorBuilderNudgeHtml:
    'Folosește fila <strong>Constructor</strong> pentru a adăuga și edita pași cu câmpuri ghidate. Folosește această zonă pentru a valida, importa sau rula JSON.',
  executorPasswordPromptHintHtml:
    'Introdu-o aici și rulează din nou sau adaugă <code>"devPassword": "..."</code> în JSON-ul scriptului.'
};
