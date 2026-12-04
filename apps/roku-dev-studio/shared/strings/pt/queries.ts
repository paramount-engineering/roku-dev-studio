/**
 * UI strings for the Query / Device Queries tab: ECP query results, custom
 * queries, POST actions, telnet system commands, Remove Plugin, and the Secret
 * Screens modal (renderer/components/queries/*).
 *
 * Parametrized strings are functions returning the composed text — the standard
 * way to keep interpolation translatable without a runtime format library.
 */
export const queries = {
  // Results card
  findInResults: 'Buscar nos resultados',
  saveResultsDialog: 'Salvar resultados',
  treeView: 'Visualização em árvore',
  treeTabTree: 'Árvore',
  treeTabGraph: 'Grafo',
  expandAll: 'Expandir tudo',
  collapseAll: 'Recolher tudo',
  graphMoreAttrs: (n: number): string => `+${n} mais`,
  graphNodesCapped: (shown: number, total: number): string => `Exibindo ${shown} de ${total} nós`,
  graphHint: 'Clique duplo para aproximar · Ctrl/⌘ + roda para zoom · arraste para mover',
  graphShowLess: 'Mostrar menos',
  graphNodeCount: (n: number): string => `${n} nó${n === 1 ? '' : 's'}`,
  graphShowMoreNodes: 'Mostrar mais nós',
  nodeFocused: 'Em foco',
  nodeChildren: (n: number): string => `${n} ${n === 1 ? 'filho' : 'filhos'}`,

  // Results empty state — one line per visit, rotated while empty (queries/index.ts). Backticks → code.
  emptyLines: [
    'Escolha uma consulta. O Roku está ouvindo.',
    'Nada aqui ainda. Mas o seu Roku tem segredos.',
    'Os resultados aparecem aqui. Clique em uma linha ou digite um endpoint acima.',
    'Silêncio na linha. Pergunte algo ao dispositivo.',
    'Nenhum resultado ainda. `/query/device-info` é um clássico para começar.',
    'Vazio, como um canal sem deep links.',
    'O dispositivo aguarda seu comando. Experimente `free`.',
    'Execute algo e este espaço se enche de XML.',
    'Zero bytes de resultados. Possibilidades infinitas.',
    'Digite uma palavra como `nodes` e veja o que a referência encontra.',
  ],

  // Custom field = search over the ECP reference (query-combobox.ts)
  ecpReference: 'Referência ECP',
  hintMove: 'mover',
  hintFillRun: 'preencher e executar',
  hintFillOnly: 'só preencher',
  hintClose: 'fechar',
  // One line per catalog entry (shared/ecp-reference.ts), keyed by id. Roku tokens stay as-is.
  ecpRef: {
    'device-info': 'Modelo do dispositivo, versão do SO, estado da rede e de energia',
    'apps': 'Todos os apps instalados com seu id e versão',
    'active-app': 'O app em primeiro plano e o protetor de tela quando estiver ativo',
    'media-player': 'Estado de reprodução, posição, duração e buffering',
    'tv-channels': 'Lista de canais do sintonizador de uma Roku TV',
    'tv-active-channel': 'O canal da Roku TV exibido no momento',
    'sgnodes-all': 'Todos os nós criados pelo app em execução, com contagens de referência',
    'sgnodes-roots': 'Nós sem pai mantidos vivos por referências BrightScript',
    'sgnodes-node': 'Nós cujo campo id corresponde ao valor informado',
    'app-ui': 'Árvore de UI renderizada do app em execução',
    'sgrendezvous': 'Eventos de rendezvous desde o início do rastreamento ou da última consulta',
    'fwbeacons': 'Beacons do ciclo de vida do app e de mídia desde o início do rastreamento ou da última consulta',
    'chanperf': 'Uso de memória e CPU do app em primeiro plano',
    'chanperf-app': 'Uso de memória e CPU de um app instalado durante um período',
    'graphics-frame-rate': 'Taxa de quadros gráficos recente (não a taxa de quadros do vídeo)',
    'r2d2-bitmaps': 'Bitmaps na memória de texturas e uso da memória de texturas',
    'registry': 'Entradas do registro de um app; dev é o app carregado por sideload',
    'app-state': 'Se um app está ativo, em segundo plano ou inativo',
    'app-object-counts': 'Contagem de cada tipo de objeto BrightScript em um app',
    'keypress': 'Pressionar e soltar uma tecla do controle remoto, ou Lit_x para um caractere',
    'keydown': 'Manter uma tecla do controle remoto pressionada',
    'keyup': 'Soltar uma tecla do controle remoto pressionada',
    'launch': 'Iniciar um app, opcionalmente com deep link para um conteúdo',
    'input': 'Enviar pares name=value ao app em execução como um evento roInput',
    'exit-app': 'Suspender um app; acrescente /true para encerrá-lo',
    'sgrendezvous-track': 'Começar a registrar eventos de rendezvous de nós',
    'sgrendezvous-untrack': 'Parar de registrar eventos de rendezvous',
    'fwbeacons-track': 'Começar a rastrear beacons do ciclo de vida do app e de mídia',
    'fwbeacons-untrack': 'Parar de rastrear beacons e descartar eventos na fila',
    'plugins': 'Apps instalados como o console 8080 os lista',
    'free': 'Snapshot da memória do dispositivo em uso e livre',
    'brightscript-warnings': 'Quantos avisos BrightScript o console de depuração mostra',
    'chanperf-repeat': 'Repetir o relatório de memória e CPU a cada N segundos na 8085',
    'logrendezvous': 'Ligar ou desligar o registro no console dos rendezvous de threads',
    'loaded-textures': 'Imagens carregadas atualmente na memória de texturas',
    'r2d2-bitmaps-console': 'Recursos de textura com memória de texturas livre, usada e máxima',
    'remove-plugin': 'Remover um app deste dispositivo e dos dispositivos vinculados a ele',
    'sgnodes-id': 'Nós cujo campo id corresponde ao id informado',
    'sgperf': 'Tempos das operações de nós e porcentagem de rendezvous',
    'sgversion': 'Sobrescrever o modelo de observadores rsg_version do manifest',
    'fps-display': 'Ligar ou desligar o medidor na tela de FPS e memória livre',
    'clear-launch-caches': 'Limpa todos os caches que afetam o tempo de inicialização do app, antes de medir uma inicialização a frio',
    'bsprof-resume': 'Retoma o profiler do BrightScript (requer bs_prof_enabled=true no manifest)',
    'bsprof-status': 'Se o profiler do BrightScript está em execução',
    'bsprof-pause': 'Pausa o profiler do BrightScript',
  },

  // Shared error / status text (rendered into the results output)
  errorText: (msg: string): string => `Erro: ${msg}`,
  unknownError: 'Erro desconhecido',
  connectingToTelnet: 'Conectando ao Telnet (porta 8080)...',
  connectedSettingUpListener: 'Conectado. Configurando o listener...',
  failedToConnectTelnet: (err?: string): string => `Falha ao conectar ao Telnet (porta 8080): ${err}`,
  noOutputReceived: 'Nenhuma saída recebida',
  noOutputFromCommand: 'Nenhuma saída recebida do comando.',
  commandAccepted: (command: string): string => `${command} enviado. Este comando não imprime nada; o dispositivo apenas o executa.`,
  // Remove Plugin
  enterAppId: 'Insira um App ID',
  removePluginTitle: (appId: string): string => `Remover o plugin "${appId}"?`,
  removePluginBody: 'Remove o app deste dispositivo e de todos os dispositivos vinculados à mesma conta Roku. Isso não pode ser desfeito.',
  noResponseReceived: 'Nenhuma resposta recebida',
  noResponseFromCommand: 'Nenhuma resposta recebida do comando',

  // Secret Screens modal
  runSequence: 'Executar sequência',
  keySequenceAria: (title: string): string => `Sequência de teclas de ${title}`,
  rebootTitle: 'Reiniciar o Roku?',
  rebootBody: 'Envia a sequência de teclas que reinicia o dispositivo.',
  rebootAction: 'Reiniciar',

  // Secret screen titles
  developerSettings: 'Configurações de desenvolvedor',
  secretScreen: 'Tela secreta',
  secretScreen2: 'Tela secreta 2',
  wifiSecret: 'Tela secreta de Wi-Fi',
  antennaSecret: 'Tela secreta de antena',
  channelInfo: 'Informações do canal',
  network: 'Rede',
  reboot: 'Reiniciar',
  issueReportTracker: 'Rastreador de relatórios de problemas',
};
