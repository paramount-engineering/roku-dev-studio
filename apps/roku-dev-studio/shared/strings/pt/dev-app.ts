/** UI strings for the Dev App panel (password auth, sideloading, screenshots, quick remote, Device Performance metrics). */
export const devApp = {
  // ── Password auth (password-auth.ts) ──────────────────────────────────────
  authenticated: 'Autenticado',
  notAuthenticated: 'Não autenticado',
  verify: 'Verificar',
  enterDeveloperPassword: 'Digite uma senha de desenvolvedor.',
  verificationNoResponse: 'Falha na verificação — sem resposta do Dev App.',

  // ── Quick remote (quick-remote.ts) ────────────────────────────────────────
  sendText: 'Enviar texto',
  sending: 'Enviando...',

  // ── Screenshots (screenshots.ts) ──────────────────────────────────────────
  captureDisabledTitle: 'Inicie o Dev App carregado via sideload no dispositivo para fazer uma captura de tela.',
  launchBeforeCapture: 'Inicie o Dev App no dispositivo antes de fazer uma captura de tela.',
  capturing: 'Capturando...',
  capture: 'Capturar',
  copiedTitle: 'Copiado!',
  copyScreenshot: 'Copiar captura de tela',
  saveScreenshotAs: 'Salvar captura de tela como…',
  clearScreenshot: 'Limpar captura de tela',
  copiedToClipboard: '✓ Copiado para a área de transferência',
  savedTo: (filePath: string): string => `✓ Salvo em: ${filePath}`,
  failedToCopy: (detail: string): string => `Falha ao copiar: ${detail}`,
  couldNotGetCanvasContext: 'Não foi possível obter o contexto do canvas',
  couldNotEncodeScreenshot: 'Não foi possível codificar a captura de tela',
  screenshotPreviewTitle: 'Captura de tela',

  captureSuccess: 'Capturado!',
  rceStreamNotReady: 'A transmissão de vídeo ainda não está pronta.',
  rceVideoConnecting: 'Conectando à transmissão de vídeo…',
  rceVideoReconnecting: 'Reconectando à transmissão de vídeo…',
  rceVideoStopped: 'Transmissão de vídeo interrompida — o dispositivo não está mais em execução.',
  rceVideoError: (detail: string): string => `Erro na transmissão de vídeo: ${detail}`,
  rceVolumeLabel: 'Volume',
  rceMuteLabel: 'Silenciar',
  rceUnmuteLabel: 'Reativar som',
  rceDeviceScreenRelay: 'Retransmissão da Tela',
  rceGalleryButton: 'Capturas',
  rceGalleryTitle: 'Capturas da Sessão',
  rceGalleryEmpty: 'Nenhuma captura de tela feita nesta sessão ainda.',
  rceGalleryCapturedAt: (time: string): string => `Capturado ${time}`,
  downloadAll: 'Baixar Tudo',
  clearAll: 'Limpar Tudo',

  // ── Sideloaded app card (sideloaded-app.ts) ───────────────────────────────
  versionLabel: 'Versão:',
  unknown: 'Desconhecido',
  noChannelSideloaded: 'Nenhum app carregado via sideload no momento',
  launching: 'Iniciando',
  selectPackageToReplace: 'Selecionar pacote para substituir',
  passwordRequired: 'Senha de desenvolvedor necessária',
  deleting: 'Excluindo…',
  deleted: 'Excluído',
  deleteFailed: 'Falha ao excluir',
  launch: 'Iniciar',

  // ── Sideloading (sideloading.ts) ──────────────────────────────────────────
  dragDropUnavailable: 'Arrastar e soltar não está disponível nesta versão',
  selectFileAndPassword: 'Selecione um arquivo e digite sua senha de desenvolvedor',
  installing: 'Instalando...',
  installed: 'Instalado',
  installFailed: 'Falha na instalação',
  autoConnect: 'Conexão automática',
  autoConnectConsole: '8085',
  autoConnectConsoleTitle: 'Conectar o Console (8085) ao instalar e iniciar.',
  autoConnectDebugger: 'BRS', // i18n-todo
  autoConnectDebuggerTitle: 'Instalar com o protocolo de depuração (8081) ativado e anexar o Depurador.', // i18n-todo
  autoConnectTsDebugger: 'TS', // i18n-todo
  autoConnectTsDebuggerTitle: 'Install with the TypeScript debugger (9999) enabled and attach it on Install and Launch.', // i18n-todo
  rsgBadge: 'RSG 2.0', // i18n-todo
  rsgBadgePackageTitle: 'The installed package is an RSG 2.0 (TypeScript) app.', // i18n-todo
  hbcPackageWarning: 'Hermes bytecode package: retail Rokus refuse to launch .hbc without the rsg_typescript device token. Rebuild without --compile-ts for a JavaScript package.', // i18n-todo
  install: 'Instalar',
  unknownError: 'Erro desconhecido',
  deleteSideloadedChannelConfirm: 'Excluir o app carregado via sideload?',
  deleteSideloadedChannelBody: 'Remove o app carregado via sideload e seu registro de desenvolvimento do dispositivo. Isso não pode ser desfeito.',

  // Shared between screenshots + sideloading
  pleaseEnterDeveloperPassword: 'Digite sua senha de desenvolvedor',

  // ── Channel performance parse messages (remote-metrics-charts.ts) ─────────
  channelPerfUnavailable: (err: string): string => `Desempenho do canal indisponível: ${err}`,
  channelPerfUnavailableFailed: 'Desempenho do canal indisponível (status: falha).',
  chartAxisNow: 'agora',

  // ── Device Performance Action Script capture (device-metrics-performance-step.ts) ──
  captionCpuGraph: 'Uso da CPU (gráfico)',
  captionCpuProcess: 'Uso da CPU (processo)',
  captionSystemMemory: 'Uso de memória (Sistema)',
  captionGraphicsMemory: 'Uso de memória (Gráficos)',
  captionObjectsCount: 'Objetos BrightScript (contagem)',
  captionObjectsMemory: 'Objetos BrightScript (memória)',
  captionFrameRate: 'Taxa de quadros',
  captionSceneGraphNodes: 'Nós do SceneGraph',
  captionRegistryUsage: 'Uso do registro',
  captionRendezvous: 'Rendezvous do SceneGraph',
  captionBeacons: 'Beacons do app',
  invalidChartType: 'Tipo de gráfico de Desempenho do dispositivo inválido.',
  developerModeRequired: 'O Developer Mode deve estar ativado neste dispositivo para capturar métricas de desempenho.',
  remoteMetricsRootNotFound: 'Raiz de métricas do controle remoto não encontrada para esta aba do dispositivo.',
  performanceCardNotFound: (selector: string): string => `Card de desempenho não encontrado: ${selector}`,
  performanceCardNoVisibleBounds:
    'O card de desempenho não tem limites visíveis. Ative “Mostrar desempenho do dispositivo” na seção do controle remoto.',
  chartRasterizeFailed: 'Falha ao rasterizar o gráfico (data URL vazia ou inválida).',
  canvasUnavailable: 'Canvas indisponível',
  couldNotDecodeCaptureForScaling: 'Não foi possível decodificar a captura para o dimensionamento de exportação',
  devicePerfHidden:
    'Os cards de desempenho do dispositivo estão ocultos. Na seção do controle remoto, ative “Mostrar desempenho do dispositivo” e execute esta etapa novamente.',
  couldNotShowDevicePerf:
    'Não foi possível mostrar o desempenho do dispositivo automaticamente. Na seção do controle remoto, ative “Mostrar desempenho do dispositivo” e execute esta etapa novamente.',
  stopped: 'Parado',
  couldNotCaptureDevicePerf:
    'Não foi possível capturar os cards de desempenho do dispositivo. Verifique se estão visíveis e se a janela não está minimizada.',
  devicePerfAutoEnabledSummary:
    '“Mostrar desempenho do dispositivo” foi ativado automaticamente para esta etapa.',
  skippedNoProcStat: (caption: string): string =>
    `Captura de "${caption}" ignorada — o dispositivo ainda não produziu <proc-stat> (requer Roku OS 15.2+).`,
  skippedNoGraphics: (caption: string): string =>
    `Captura de "${caption}" ignorada — o dispositivo não retornou dados de r2d2-bitmaps.`,
  skippedNotConfigured: (caption: string): string => `Captura "${caption}" ignorada — este gráfico não está selecionado no Desempenho do dispositivo para este dispositivo.`,

  // ── Device metrics: chart export button (device-metrics.ts) ───────────────
  exportAsJson: 'Exportar como JSON',
  exportAsCsv: 'Exportar como CSV',
  exportAsImage: 'Exportar como Imagem',
  exportHeapSnapshot: 'Export Heap Snapshot', // i18n-todo
  exportHeapSnapshotDialogTitle: 'Save Heap Snapshot', // i18n-todo
  exportCpuDialogTitle: 'Exportar Dados de Uso da CPU',
  exportMemoryDialogTitle: 'Exportar Dados de Uso de Memória',
  exportObjectsDialogTitle: 'Exportar Dados de Objetos BrightScript',
  exportChartDialogTitleFor: (chart: string): string => `Exportar dados de ${chart}`,
  nothingToExportYet: 'Ainda não há nada para exportar',
  exportedTo: (filePath: string): string => `✓ Exportado para: ${filePath}`,
  exportFailed: (detail: string): string => `Falha na exportação: ${detail}`,

  // ── Device metrics: process-state labels (device-metrics.ts) ──────────────
  stateRunning: 'Em execução',
  stateSleeping: 'Dormindo',
  stateIdle: 'Ocioso',
  stateTracingStop: 'Parada de rastreamento',
  stateDiskWait: 'Aguardando disco',
  stateStopped: 'Parado',
  stateZombie: 'Zumbi',
  stateDead: 'Morto',

  // ── Device metrics: objects resource monitor ──────────────────────────────
  updatedAt: (time: string): string => `Atualizado: ${time}`,
  memoryEstimatedHint:
    'A memória é estimada a partir das contagens de objetos e da memória do chanperf (“usada”) quando o dispositivo não envia bytes por tipo.',
  totalBrightScriptObjects: 'Total de objetos BrightScript',

  // ── Device metrics: header perf strip ─────────────────────────────────────
  latestDevicePerfTitle: 'Desempenho do dispositivo mais recente (clique para abrir o controle remoto)',

  // ── Device metrics: CPU process table ─────────────────────────────────────
  processLabel: 'Processo',
  waitingForProcStat: 'Aguardando amostra de proc-stat…',
  stateFieldLabel: 'Estado',
  channelUptime: 'Tempo de atividade do app',
  sinceFirstObserved: 'Desde a primeira observação',
  userCpuTime: 'Tempo de CPU do usuário',
  kernelCpuTime: 'Tempo de CPU do kernel',
  childCpuTime: 'Tempo de CPU do filho',
  childFaults: 'Falhas do filho',
  minorMajor: 'Menores/maiores',
  clockTickRate: 'Taxa de ticks do relógio',
  minorFaults: 'Falhas menores',
  majorFaults: 'Falhas maiores',
  stableFor: (duration: string): string => `Estável há ${duration}`,
  childCpuTimeSecondary: (user: string, kernel: string): string => `Usuário ${user}, kernel ${kernel}`,

  // ── Device metrics: chart hover series labels ─────────────────────────────
  hoverTotal: 'Total',
  hoverUser: 'Usuário',
  hoverKernel: 'Kernel',
  hoverUsed: 'Usada',
  hoverResident: 'Residente',
  hoverAnonymous: 'Anônima',
  hoverShared: 'Compartilhada',
  hoverFile: 'Arquivo',
  hoverSwap: 'Swap',
  hoverLimit: 'Limite',
  hoverTexture: 'Textura',
  hoverGfxSystem: 'Sistema',

  // ── Bitmaps modal (bitmaps-modal.ts) ───────────────────────────────────────
  bitmapsModalTitle: 'Bitmaps Gráficos',
  bitmapsFooterTotal: 'Total',
  bitmapsFooterCount: (count: number): string => `${count} bitmap${count === 1 ? '' : 's'}`,
  bitmapsModalEmpty: 'Ainda não há dados de bitmaps.',
  bitmapsColName: 'Nome',
  bitmapsColDimensions: 'Dimensões',
  bitmapsColBpp: 'BPP',
  bitmapsBppTooltip: 'Bits por pixel',
  bitmapsUpdatedAt: (timeStr: string, ago: string): string => `Atualizado ${timeStr} (${ago})`,
  bitmapsUpdatedAtPlain: (timeStr: string): string => `Atualizado ${timeStr}`,
  bitmapsUpdatedNever: 'Ainda não atualizado',
  bitmapsAgoSeconds: (s: number): string => `há ${s}s`,
  bitmapsAgoMinutes: (m: number): string => `há ${m}m`,
  bitmapsColSize: 'Tamanho',

  // ── Device metrics: error toasts ──────────────────────────────────────────
  chanperfRequestFailed: 'falha na solicitação de chanperf',
  couldNotParseChanperf: 'Não foi possível analisar o Desempenho do canal (Dev Mode / ECP / chanperf).',
  objectCountsFailed: 'Falha nas contagens de objetos',
  deviceMetricsUnavailable: 'Métricas do dispositivo indisponíveis',

  // ── Device metrics: objects empty states ──────────────────────────────────
  objectsEmptyBackground:
    'Nenhum detalhamento de objetos BrightScript enquanto o Dev App está em segundo plano. Inicie ou alterne para o Dev App no dispositivo — as métricas e contagens de objetos só são atualizadas quando ele está em primeiro plano.',
  objectsEmptyNoForeground:
    'Ainda não há detalhamento de objetos BrightScript. Depois que a conexão informar o app em primeiro plano, inicie o Dev App se você precisar das contagens de objetos do Dev App carregado via sideload.',
  objectsEmptyNoCounts:
    'Ainda não há detalhamento de objetos BrightScript. Verifique se o Controle por apps móveis (acesso à rede) está ativado e se o app em primeiro plano expõe contagens de objetos.',
  objectsThreadGone: (thread: string): string =>
    `${thread} não está mais em execução. Escolha outra thread, ou Todos, na lista de threads.`,
  objectsThreadsNeedOs: 'Objetos por thread exigem Roku OS 14.6 ou posterior no dispositivo.',
  objectsThreadsNeedRelay:
    'Objetos por thread exigem um RDS Relay atualizado neste local. O relay atual descarta o parâmetro de consulta que os solicita ao dispositivo.',
  objectsThreadsUnavailable: 'Este dispositivo não informou objetos por thread.',
  sgnodesTotal: 'Total de nós do SceneGraph',
  perfWaiting: 'Aguardando a primeira amostra…',
  perfNotReported: 'Não informado por este dispositivo.',
  perfDeviceReports: (error: string): string => `O dispositivo informa: ${error}`,
  perfTrackingStarting: 'Iniciando o rastreamento no dispositivo…',
  perfTrackingDropped: (n: number): string => `Rastreando · ${n} descartados`,
  perfNotTracking: 'Sem rastreamento',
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
  perfEmptyBackground: 'Pausado enquanto o Dev App está em segundo plano. Inicie ou alterne para ele no dispositivo para retomar.',
  beaconsEmpty:
    'Nenhum beacon desde o início do rastreamento. O dispositivo os registra a partir de agora: saia e reinicie o app para os beacons de inicialização, carregamento e splash, ou inicie uma reprodução para VOD Start.',
  beaconColName: 'Beacon',
  beaconColDuration: 'Duração',
  beaconColWhen: 'Concluído',
  beaconStartedAt: (time: string): string => `iniciado ${time}`,
  rdvColSite: 'Ponto de chamada',
  rdvColCount: 'Contagem',
  rdvColBlocked: 'Bloqueado',
  rdvColLast: 'Último',
  rdvSitesEmpty: 'Nenhum rendezvous desde o início do rastreamento.',
  rdvMoreSites: (n: number): string => `+${n} mais`,
  rdvClickToCopy: 'Clique para copiar',
  listColType: 'Tipo',
  listColShare: '%',
  beaconLabels: {
    appLaunch: 'Inicialização do app',
    appCompile: 'Compilação do app',
    appLoad: 'Carregamento do app',
    appSplash: 'Tela de splash',
    appResume: 'Retomada do app',
    appSuspend: 'Suspensão do app',
    appExit: 'Saída do app',
    epgLaunch: 'Inicialização do EPG',
    vodStart: 'VOD Start',
    liveChannelChange: 'Troca de canal ao vivo'
  },

  // ── Device metrics: launch + paused nav ───────────────────────────────────
  launchingProgress: 'Iniciando…',
  launchFailed: 'Falha ao iniciar',
  pausedSideloadFull: 'O Desempenho do dispositivo fica pausado até que o Dev App seja carregado via sideload.',
  pausedSideloadShort: 'Faça o sideload para retomar',
  pausedLaunchFull: 'O Desempenho do dispositivo fica pausado até que o Dev App seja iniciado.',
  pausedLaunchShort: 'Inicie para retomar',
  pausedUnknownFull: 'O Desempenho do dispositivo fica pausado até que o Dev App esteja em primeiro plano.',
  pausedUnknownShort: 'Desempenho do dispositivo pausado',
  pausedAppFull: (app: string): string => `O Desempenho do dispositivo fica pausado até que ${app} esteja em primeiro plano.`,
  bringAppToForegroundTitle: (app: string): string => `Traga ${app} para o primeiro plano no dispositivo para ativar o Desempenho do dispositivo.`,
  perfEmptyBackgroundApp: (app: string): string => `Pausado enquanto ${app} está em segundo plano. Inicie o app ou alterne para ele no dispositivo para retomar.`,
  objectsEmptyBackgroundApp: (app: string): string => `Nenhum detalhamento de objetos BrightScript enquanto ${app} está em segundo plano. Inicie o app ou alterne para ele no dispositivo — as contagens só são atualizadas quando ele está em primeiro plano.`,
  bringDevAppToForegroundTitle:
    'Traga o Dev App para o primeiro plano no dispositivo para ativar o Desempenho do dispositivo.',
  showDevicePerfAutoOnToast:
    'Mostrar Desempenho do dispositivo foi ativado para que um Action Script pudesse capturar os gráficos.',

  // ── Native dialogs + IPC results (main: dev-app-handlers.ts) ──────────────
  selectRokuChannelPackageTitle: 'Selecionar pacote de app Roku',
  rokuChannelPackageFilter: 'Pacote de app Roku',
  saveScreenshotDialogTitle: 'Salvar captura de tela',
  imagesFilter: 'Imagens',
  screenshotCapturedToast: 'Captura de tela feita!',
  sideloadWrongTypeError: 'Selecione um pacote de app Roku .zip ou .pkg',
  failedToSaveScreenshot: (detail: string): string => `Falha ao salvar a captura de tela: ${detail}`,

  // ── Rebuild & Install errors (main: rsg-rebuild-handlers.ts) ──────────────
  rsgRebuildErrNoIp: 'A device IP is required.', // i18n-todo
  rsgRebuildErrAlreadyRunning: 'A rebuild is already running for this device.', // i18n-todo
  rsgRebuildErrNoProject: 'No RSG 2.0 project is known for this device — install its zip from the project folder first.', // i18n-todo
  rsgRebuildErrNoPkgDir: 'Build finished but no dist-<kind>/pkg-dir with a manifest was found.', // i18n-todo
  rsgRebuildErrStart: (exec: string, detail: string): string => `Could not start rk (${exec}): ${detail}`, // i18n-todo
  rsgRebuildErrExit: (code: string, tail: string): string => `rk dev exited with code ${code}${tail ? ` — ${tail}` : ''}`, // i18n-todo
};
