/**
 * Brazilian Portuguese (pt-BR) translation of the Settings window strings
 * (General, MCP, Network Inspector, timing/validation, …). Sibling of
 * ../settings.ts — same `settings` shape, keys, order, and function signatures.
 *
 * Parametrized strings are functions returning the composed text. Only literal
 * display text is translated; product/feature names and tech tokens are verbatim.
 */
import { settings as en } from '../settings.js';

export const settings = {
  // Bootstrap / fatal
  apiUnavailable: 'API de configurações indisponível.',
  loadFailedMessage: 'As Configurações não puderam ser carregadas. Feche esta janela e abra as Configurações novamente.',

  // General section
  noFolderSet: 'Nenhuma pasta definida',
  logFilePath: (path: string): string => `Arquivo de log: ${path}`,

  // Password storage / keychain
  keychainOff: 'A opção de criptografia está desativada — as senhas lembradas são armazenadas como texto puro no disco.',
  keychainDefaultBackend: 'Chaveiro do sistema',
  keychainEncrypted: (backend: string): string => `Armazenamento: criptografado via ${backend}.`,
  keychainUnencrypted:
    'Aviso: a opção está ativada, mas este sistema usa texto básico — as senhas são texto puro codificado em Base64 no disco. Use um chaveiro do Linux (Secret Service/KWallet) para criptografia real.',
  keychainUnavailable:
    'Aviso: a opção está ativada, mas o chaveiro do sistema operacional está indisponível — as senhas permanecem na memória apenas nesta sessão.',
  keychainStatus: (status: string, backend: string): string =>
    `Status do armazenamento: ${status}${backend ? ` (${backend})` : ''}.`,

  // MCP Server section
  // Client row labels (product/brand names — same across locales, but sourced here so the
  // catalog is the single place UI text lives). Keys match main's McpClientId union.
  // Product names never translate: share the English map so a new client needs no locale edit.
  mcpClientLabels: en.mcpClientLabels,
  // MCP panel help blurb — contains <a>/<code>, rendered via data-i18n-html.
  mcpServerBlurbHtml: `Exponha o Roku Dev Studio a agentes de IA via <a href="https://modelcontextprotocol.io" target="_blank" rel="noopener noreferrer" class="mcp-link">Model Context Protocol</a>. Ative um cliente para adicionar ou remover a entrada de servidor MCP <code class="mcp-inline-code">roku-dev-studio</code> dele; outras entradas permanecem intactas.`,
  mcpNoClients: 'Nenhum cliente MCP compatível detectado neste sistema.',
  mcpInstalled: 'Instalado',
  mcpNotDetected: 'Não detectado',
  mcpOpenConfigTitle: (path: string): string => `Abrir ${path}`,
  mcpOpenConfigAria: (label: string): string => `Abrir o arquivo de configuração do MCP para ${label}`,
  mcpInstallToEnable: (label: string): string => `Instale ${label} para ativar.`,
  mcpEnableAria: (label: string): string => `Ativar MCP para ${label}`,
  mcpClientGroups: {
    openai: 'OpenAI',
    claude: 'Claude',
    gemini: 'Gemini',
    vscode: 'VS Code',
  },
  mcpClientSubLabels: {
    claude: 'Desktop',
    'claude-code': 'Code',
    'gemini-cli': 'CLI',
    antigravity: 'Antigravity',
    vscode: 'VS Code',
    'vscode-insiders': 'Insiders',
    vscodium: 'VSCodium',
  },
  mcpConfigUnreadable: (path: string): string => `Não foi possível analisar ${path}; ele foi deixado inalterado.`,
  mcpConfigWriteFailed: (path: string): string => `Não foi possível gravar ${path}.`,
  mcpServerUnresolved: 'Não foi possível localizar o servidor MCP do Roku Dev Studio incluído. Tente reinstalar o Roku Dev Studio.',
  mcpManualSetupButton: 'Configuração manual',
  mcpManualTitle: 'Adicionar o Roku Dev Studio a qualquer cliente MCP',
  mcpManualAria: 'Como adicionar o Roku Dev Studio como servidor MCP manualmente',
  mcpManualIntro: 'Para uma ferramenta que não está listada acima, ou quando uma opção não conseguiu atualizar um arquivo de configuração. Todos os valores abaixo já estão preenchidos para esta instalação.',
  mcpManualFormHeading: 'Campos do formulário',
  mcpManualFormDesc: 'Para ferramentas com um formulário Adicionar servidor MCP, insira estes valores.',
  mcpManualFieldName: 'Nome',
  mcpManualFieldTransport: 'Transporte',
  mcpManualFieldCommand: 'Comando',
  mcpManualFieldArgs: 'Argumentos',
  mcpManualFieldEnv: 'Ambiente',
  mcpManualJsonHeading: 'Configuração JSON',
  mcpManualJsonDesc: 'Para ferramentas com um arquivo de configuração JSON, cole esta entrada. A maioria das ferramentas mantém os servidores em mcpServers; ferramentas no estilo do VS Code usam servers e o Zed usa context_servers.',
  mcpManualTomlHeading: 'Configuração TOML',
  mcpManualTomlDesc: 'Para arquivos config.toml no estilo do Codex.',
  mcpManualCopyJson: 'Copiar JSON',
  mcpManualCopyToml: 'Copiar TOML',
  mcpManualCopyValue: (field: string): string => `Copiar ${field}`,
  mcpManualRestartNote: 'Depois de salvar, reinicie a ferramenta ou atualize a lista de servidores MCP dela.',
  mcpManualFailedHint: (path: string): string => `Cole você mesmo o JSON abaixo em ${path} e depois reinicie a ferramenta.`,
  mcpManualUnavailable: 'Não foi possível localizar o servidor MCP incluído. Tente reinstalar o Roku Dev Studio.',
  mcpToggleFailedToast: (clients: string): string => `Não foi possível atualizar a configuração MCP de ${clients}. Clique aqui para a configuração manual.`,
  // Agent Tool Requests row (design §13.1). The modal's own copy lives in `toolRequests`.
  toolRequestsRowTitle: 'Solicitações de ferramentas de agentes',
  toolRequestsRowDesc: 'Permita que agentes de IA sugiram novas ferramentas que tornariam o trabalho deles mais rápido ou eficiente. Você revisa cada sugestão e decide se deseja registrá-la como uma issue no GitHub.',
  toolRequestsOpenBtn: 'Ver solicitações',
  toolRequestsOpenAria: 'Abrir o modal de revisão de solicitações de ferramentas',
  toolRequestsEnableAria: 'Ativar solicitações de ferramentas de agentes',
  toolRequestsBadgeAria: (n: number): string =>
    `${n} solicitaç${n === 1 ? 'ão' : 'ões'} de ferramenta${n === 1 ? '' : 's'} não revisada${n === 1 ? '' : 's'}`,
  mcpToolsButton: 'Ver ferramentas MCP',
  mcpToolsModalTitle: 'Ferramentas MCP',
  mcpToolsModalAria: 'Ferramentas MCP expostas a agentes de IA',
  mcpToolsSummary: (tools: number, categories: number): string => `${tools} ferramentas · ${categories} categorias`,
  mcpToolsCopyName: 'Copiar nome da ferramenta',
  mcpToolsCopyExample: 'Copiar exemplo',
  mcpToolsCopyDefinition: 'Copiar JSON',
  mcpToolsBadgeReadOnly: 'Somente leitura',
  mcpToolsBadgeMutating: 'Altera estado',
  mcpToolsBadgeDestructive: 'Destrutiva',
  mcpToolsBadgeIdempotent: 'Idempotente',
  mcpToolsWhenToUse: 'Quando usar',
  mcpToolsExample: 'Exemplo',
  mcpToolsInput: 'Entrada',
  mcpToolsResponse: 'Resposta',
  mcpToolsRelated: 'Ferramentas relacionadas',
  mcpToolsDefinition: 'Definição MCP',
  mcpToolsNoParams: 'Sem parâmetros.',
  mcpToolsNoResponseSchema: 'Nenhum esquema de resposta declarado — esta ferramenta retorna conteúdo text/JSON não estruturado.',
  mcpToolsPermissiveResponse: 'Declarada como um objeto permissivo — veja a definição MCP abaixo.',
  mcpToolsColField: 'Campo',
  mcpToolsColType: 'Tipo',
  mcpToolsColRequired: 'Obrigatório',
  mcpToolsColDescription: 'Descrição',
  mcpToolsOptional: 'Opcional',
  mcpToolsRequiredOneOf: (names: string): string => `Obrigatório — exatamente um de: ${names}`,
  mcpToolCategories: {
    discovery: 'Conexão e descoberta de dispositivos',
    remote: 'Controle remoto e ECP',
    sideload: 'Sideload',
    telnet: 'Telnet e console',
    appConnector: 'App Connector e RALE',
    debugger: 'Depurador',
    networkInspector: 'Inspetor de rede',
    actionScripts: 'Scripts de ação',
    toolRequests: 'Solicitações de ferramentas',
  },
  mcpToolDescriptions: {
    probe_bridge: 'Verificar se o próprio Roku Dev Studio está em execução e acessível.',
    get_skill: 'Retornar uma das seis Agent Skills — a receita para uma área (ciclo do dispositivo, depuração, inspeção da UI, Network Inspector, Action Scripts, desempenho).',
    scan_devices: 'Descobrir dispositivos Roku na rede local (SSDP + varredura opcional de subrede).',
    list_devices: 'Listar todos os dispositivos que o Dev Studio já conhece — conectados, descobertos ou lembrados.',
    connect_device: 'Abrir ou focar uma aba do Dev Studio para um dispositivo específico.',
    test_connection: 'Testar a acessibilidade ECP de um IP de dispositivo.',
    get_selected_device: 'Retornar a aba de dispositivo atualmente focada no Dev Studio.',
    keypress: 'Enviar uma tecla remota ECP (Cima / Baixo / Selecionar / Início / Reproduzir / …).',
    input_text: 'Digitar texto literal no campo de entrada atualmente focado.',
    launch_app: 'Iniciar um app na sua tela inicial.',
    deep_link: 'Iniciar um app diretamente em um conteúdo específico via deep link ECP.',
    ecp_query: 'Executar um GET ECP somente leitura para informações do dispositivo, apps instalados, app ativo, estado do player e mais.',
    ecp_post: 'Enviar um POST para um endpoint ECP arbitrário (com efeitos colaterais).',
    screenshot: 'Capturar a tela atual do dispositivo, retornada inline como imagem.',
    get_app_icon: "Obter o ícone de um app.",
    device_performance_metrics: 'Dados de séries temporais de CPU / Memória / Objetos BrightScript durante um período solicitado, com uma legenda de decodificação.',
    sideload: 'Enviar e instalar um pacote .zip de app, substituindo qualquer Dev App atual.',
    delete_sideload: 'Remover o Dev App atualmente instalado via sideload.',
    create_package: 'Assinar o Dev App instalado via sideload em um .pkg com a senha de assinatura salva no Empacotador de aplicativos.',
    telnet_connect: 'Abrir o console de depuração BrightScript (porta 8085).',
    telnet_disconnect: 'Fechar o console de depuração BrightScript.',
    get_telnet_log: 'Ler as linhas do console armazenadas em buffer desde a conexão.',
    console_monitor_findings: 'Analisar o buffer do console em busca de problemas e falhas reconhecidos do BrightScript.',
    app_connector_connect: 'Abrir uma sessão RALE / App Connector com o Dev App em execução.',
    app_connector_disconnect: 'Fechar a sessão RALE / App Connector.',
    app_function: 'Invocar uma função exposta pelo app através do App Connector.',
    list_app_connector_functions: "Listar as funções RALE disponíveis do app em execução e seus parâmetros.",
    rale_command: 'Executar qualquer comando RALE embutido, incluindo operações destrutivas de registro.',
    rale_get_node_by_id: 'Busca somente leitura de um nó SceneGraph pelo id.',
    query_app_ui: 'Ler a árvore SceneGraph renderizada (ECP /query/app-ui): tipos de nó, nomes, texto, limites e foco de apps BrightScript e TypeScript, sem precisar de App Connector.',
    wait_for_app_ui: 'Aguardar até que o app em primeiro plano tenha renderizado sua primeira cena (consulta ECP /query/app-ui), para acompanhar uma inicialização sem adivinhar a partir de capturas de tela.',
    debugger_attach: 'Abrir uma sessão de depuração BrightScript (o app deve ser iniciado com depuração ativada).',
    debugger_status: 'Retornar o estado da sessão sem bloquear.',
    debugger_set_breakpoints: 'Adicionar breakpoints — registrados imediatamente se estiver parado.',
    debugger_list_breakpoints: 'Listar os breakpoints rastreados e seu estado (verificado / na fila).',
    debugger_remove_breakpoints: 'Remover breakpoints por arquivo e linha.',
    debugger_set_exception_breakpoints: 'Parar onde exceções são lançadas — capturadas, não capturadas ou ambas (Roku OS 14.1+).',
    debugger_pause: 'Solicitar a parada de um app em execução.',
    debugger_continue: 'Retomar a execução a partir de um estado parado.',
    debugger_step: 'Executar passo a passo a thread parada (over / in / out).',
    debugger_wait_for_stop: 'Bloquear até a próxima parada, retornando um snapshot completo.',
    debugger_get_callstack: 'Retornar os quadros da pilha de chamadas da thread parada.',
    debugger_get_variables: 'Retornar as variáveis no escopo de um quadro da pilha.',
    debugger_evaluate: 'Executar uma expressão BrightScript no quadro parado (REPL).',
    debugger_detach: 'Fechar a sessão de depuração.',
    ts_debugger_attach: 'Conectar ao inspector Hermes (porta 9999) do app TypeScript RSG 2.0 em execução.',
    ts_debugger_status: 'Estado da sessão, motivo, quadros de chamada enquanto pausado e a última amostra do heap JS.',
    ts_debugger_evaluate: 'Executar uma expressão JavaScript no app TypeScript anexado.',
    ts_debugger_console: 'Saída de console.* desde a anexação, paginada por cursor.',
    ts_debugger_errors: 'Exceções TypeScript não capturadas com quadros do código compilado.',
    ts_debugger_heap_snapshot: 'Salvar um snapshot do heap Hermes (.heapsnapshot) do app TypeScript anexado.',
    ts_debugger_pause: 'Pausar o programa TypeScript.',
    ts_debugger_continue: 'Retomar o programa TypeScript pausado.',
    ts_debugger_step: 'Executar passo a passo o programa TypeScript pausado (over, in ou out).',
    ts_debugger_wait_for_stop: 'Aguardar o app TypeScript pausar (breakpoint, exceção ou pausa) e então retornar seus quadros de chamada.',
    ts_debugger_get_callstack: 'Quadros de chamada do programa TypeScript pausado, decodificados para posições .tsx quando um source map é conhecido.',
    ts_debugger_get_variables: 'Expandir um escopo ou objeto do programa TypeScript pausado (CDP Runtime.getProperties).',
    ts_debugger_set_breakpoints: 'Definir breakpoints TypeScript por arquivo .tsx e linha, opcionalmente condicionais.',
    ts_debugger_remove_breakpoints: 'Remover breakpoints TypeScript por id.',
    ts_debugger_list_breakpoints: 'Listar os breakpoints da sessão TypeScript e a configuração de breakpoints de exceção.',
    ts_debugger_set_exception_breakpoints: 'Pausar o app TypeScript em exceções capturadas e/ou não capturadas.',
    ts_debugger_detach: 'Fechar a sessão de depuração TypeScript.',
    decode_stack_trace: 'Mapear um stack trace TypeScript do Hermes para linhas .tsx pelo source map do projeto.',
    network_inspector_status: 'Relatar o estado de captura / MITM e os pré-requisitos de configuração.',
    network_inspector_list_events: 'Listar os eventos de rede capturados como resumos leves e filtráveis.',
    network_inspector_get_event_detail: 'Obter os cabeçalhos e o corpo completos de um evento capturado.',
    network_inspector_find: 'Busca de texto completo nas URLs, cabeçalhos e corpos capturados.',
    network_inspector_analyze: 'Agregar o buffer em pontos críticos e resumos — status, hosts, tipos de conteúdo.',
    network_inspector_get_ca_info: 'Retornar a impressão digital da CA MITM e as informações do proxy para descriptografia HTTPS.',
    list_action_types: 'Listar todos os tipos de etapa de Action Script suportados.',
    get_action_schema: 'Retornar o esquema de criação para um tipo de etapa.',
    get_capability_bundle: 'Um único payload com todas as capacidades estáticas — ações, vocabulário, predefinições, contrato de criação.',
    validate_script: 'Validar um Action Script de múltiplas etapas antes de enviá-lo ao builder.',
    send_script_to_builder: 'Enviar um Action Script validado para o Dev Studio Builder para revisão.',
    run_action_script: 'Executar um Action Script validado em um dispositivo. Só funciona enquanto "Permitir que agentes de IA executem Action Scripts" estiver ativado.',
    get_action_script_run: 'Verificar o progresso e os resultados de uma execução de Action Script iniciada por um agente.',
    list_tool_requests: 'Listar as solicitações de ferramentas já registradas nesta instalação, com seu status, para que um agente nunca solicite a mesma ferramenta de novo.',
    request_tool: 'Propor uma nova ferramenta que tornaria o trabalho do agente mais rápido ou eficiente, como uma solicitação local sanitizada que você revisa antes de decidir se a registra como uma issue no GitHub.',
    add_tool_request_context: 'Adicionar uma nota curta a uma solicitação de ferramenta existente ao esbarrar na mesma limitação de novo.',
  },

  // Network Inspector — status line
  niStatusDisabled: 'Status: desativado — salve após ativar para começar a monitorar os clientes do hotspot.',
  niPlatformMac: 'bridge100 no macOS',
  niPlatformWin: 'adaptador virtual no Windows',
  niPlatformLinux: 'interface de hotspot no Linux',
  niStatusEnabled: (platformHint: string): string =>
    `Status: ativado — aguardando a interface de hotspot (${platformHint}).`,
  niMitmSuffix: (port: number): string => `, proxy MITM na porta ${port}`,

  // Network Inspector — capture setup (BPF)
  captureAccessEnabled: 'Acesso à captura ativado',
  setupNeeded: 'Configuração necessária',
  // Static default for the setup modal <h2>; JS replaces it with a platform-suffixed title.
  hotspotCaptureSetupModalTitle: 'Configuração da captura por hotspot',
  niSetupRowDescOk: 'Opcional — apenas para a captura de DNS/SNI do hotspot. O proxy não requer configuração.',
  niSetupRowDescNeeds: 'A captura do hotspot requer configuração — abra para ativá-la. (O proxy continua funcionando.)',
  niSetupPacketCapture: 'Configurar captura de pacotes',
  bpfWaitingApproval: 'Aguardando a aprovação do administrador…',
  bpfInstalled: 'Acesso à captura de pacotes instalado.',
  bpfInstalledHint: 'Instalado — volte para a aba do Inspetor de rede.',
  bpfCancelled: 'Cancelado.',
  bpfSetupFailed: 'Falha na configuração.',

  niSetupGuide: {
    titlePrefix: `Configuração da captura por hotspot`,
    darwin: {
      intro: `<strong>Opcional — apenas para captura por hotspot.</strong> A descriptografia do seu Dev App carregado via sideload funciona em qualquer rede sem esta configuração. Estas etapas adicionam a captura por hotspot de DNS/TLS SNI de <em>todo</em> o tráfego de um Roku pelo hotspot de Compartilhamento de Internet do seu Mac (<code class="mcp-inline-code">bridge100</code>). Apenas dispositivos locais.`,
      enableSharing: `<strong>Ative o Compartilhamento de Internet</strong> — o RDS captura em <code class="mcp-inline-code">bridge100</code> assim que estiver ativado:`,
      sharingSteps: [
        `Abra <strong>Ajustes do Sistema → Geral → Compartilhamento</strong>`,
        `Ative o <strong>Compartilhamento de Internet</strong>, compartilhando <strong>via Wi-Fi</strong>`,
        `Conecte o seu Roku à rede Wi-Fi compartilhada do Mac`
      ],
      captureHead: `Acesso à captura de pacotes`,
      captureBody: `O macOS cria <code class="mcp-inline-code">/dev/bpf*</code> com acesso apenas para root. Execute a configuração única abaixo para restaurar o acesso após reinicializações (é necessária a senha de administrador, como o ChmodBPF do Wireshark). Ou instale o <a href="https://www.wireshark.org/download.html" target="_blank" rel="noopener noreferrer" class="mcp-link">Wireshark</a> e execute o instalador do ChmodBPF dele.`
    },
    win32: {
      intro: `<strong>Opcional — apenas para captura por hotspot.</strong> A descriptografia do seu Dev App carregado via sideload funciona em qualquer rede sem esta configuração (o proxy MITM lida tanto com a mesma rede Wi-Fi quanto com o hotspot). Estas etapas adicionam a captura por hotspot de DNS/TLS SNI de <em>todo</em> o tráfego de um Roku quando ele está conectado pelo hotspot deste PC. Apenas dispositivos locais.`,
      enableHotspot: `<strong>Ative um hotspot você mesmo (opcional)</strong> — o RDS não altera as configurações de rede do Windows; você tem o controle:`,
      hotspotSteps: [
        `Abra <strong>Configurações → Rede &amp; Internet → Ponto de acesso móvel</strong>`,
        `Ative o <strong>Ponto de acesso móvel</strong> (compartilhe via Wi-Fi)`,
        `Conecte o seu Roku a esse hotspot — o RDS detecta o adaptador virtual automaticamente`
      ],
      npcapHead: `Acesso à captura por hotspot (Npcap)`,
      npcapBody: `A captura por hotspot (DNS/TLS SNI de todo o tráfego do Roku) precisa do driver <a href="https://npcap.com/" target="_blank" rel="noopener noreferrer" class="mcp-link">Npcap</a>. Isto é opcional — sem ele, o proxy MITM ainda registra o seu Dev App carregado via sideload.`,
      npcapSteps: [
        `Baixe e execute o instalador em <a href="https://npcap.com/" target="_blank" rel="noopener noreferrer" class="mcp-link">npcap.com</a>`,
        `Durante a instalação, ative <strong>“Install Npcap in WinPcap API-compatible Mode”</strong>`,
        `<strong>Reinicie o Roku Dev Studio</strong> após a instalação para que o módulo de captura incluído seja carregado`
      ],
      npcapNote: `Já tem o Npcap, mas a captura ainda não inicia? Reinstale o Roku Dev Studio para que o módulo de captura nativo corresponda a esta versão.`
    },
    linux: {
      intro: `<strong>Opcional — apenas para captura por hotspot.</strong> A descriptografia do seu Dev App carregado via sideload funciona em qualquer rede sem esta configuração. Estas etapas adicionam a captura por hotspot de DNS/TLS SNI de <em>todo</em> o tráfego de um Roku compartilhando a conexão desta máquina. Apenas dispositivos locais.`,
      shareConnection: `<strong>Compartilhe a sua conexão</strong> para que o Roku seja roteado por esta máquina:`,
      shareSteps: [
        `Use o NetworkManager → <strong>“Compartilhado com outros computadores”</strong> em uma conexão Wi-Fi/Ethernet (gateway <code class="mcp-inline-code">10.42.0.1</code>), ou execute um hotspot hostapd`,
        `Conecte o seu Roku a essa rede compartilhada — o RDS detecta a interface do gateway automaticamente`
      ],
      captureHead: `Acesso à captura de pacotes`,
      captureBody: `O Linux captura via <code class="mcp-inline-code">tcpdump</code>, que precisa de privilégios de raw socket. Execute a configuração única abaixo (solicitação de administrador) para conceder as capabilities <code class="mcp-inline-code">cap_net_raw</code>/<code class="mcp-inline-code">cap_net_admin</code> — ou manualmente: <code class="mcp-inline-code">sudo setcap cap_net_raw,cap_net_admin=eip $(which tcpdump)</code>.`
    }
  },
  // Network Inspector — place selector + Remote Locations
  placeLocal: 'Local (esta máquina)',
  placeRemoteFallback: 'Remoto',
  niRemoteRequiresRoot:
    'Este local exige que o servidor remoto seja executado como root para ativar o Inspetor de rede.',
  niRemoteUnsupported:
    'Este local não oferece suporte ao Inspetor de rede. Atualize este servidor remoto para a funcionalidade do Inspetor de rede.',
  niDisabled: 'O Inspetor de rede está desativado.',
  niEditingRemote: 'Editando as configurações do local remoto. A captura é executada no servidor remoto.',
  niPortConflictTitle: 'Porta do proxy indisponível',
  niRemoteUnavailable: 'O Inspetor de rede remoto não está disponível nesta compilação.',
  niCheckingRemote: 'Verificando o local remoto…',
  niCouldNotReachRemote: 'Não foi possível acessar o local remoto.',

  // Network Inspector — save status
  niSaved: 'Configurações do Inspetor de rede salvas.',
  niSavedRemote: 'Salvo no local remoto.',
  niRemoteSaveFailed: 'Falha ao salvar remotamente',

  // Timing & Network row labels (title + hint per timing key), localized here so the
  // Settings UI renders them in the active language. Numeric min/max bounds still come
  // from the main process via `timingMeta`.
  timingLabels: {
    DEFAULT_RALE_PORT: { title: 'RALE / App Connector Port', hint: 'TCP Port (padrão 49200).' },
    SCREENSHOT_DEBOUNCE_DELAY: { title: 'Debounce da captura de tela', hint: 'Atraso após pressionar a tecla antes da captura automática.' },
    SCREENSHOT_AFTER_LAUNCH_DELAY: { title: 'Captura de tela após iniciar', hint: 'Espera após iniciar o Dev App antes da captura de tela.' },
    TELNET_TIMEOUT: { title: 'Tempo limite de conexão Telnet', hint: 'Console de depuração / Telnet do sistema.' },
    CONNECTION_CHECK_INTERVAL: { title: 'Verificação de dispositivo ativo', hint: 'Com que frequência os dispositivos conectados são consultados: informações do dispositivo, estado ECP e se o Dev App está em primeiro plano.' },
    DEVICE_METRICS_SAMPLE_INTERVAL_MS: { title: 'Taxa de amostragem', hint: 'Cadência de consulta do Chanperf + contagem de objetos. Menor = dados mais recentes, mais tráfego ECP; requer o Modo de desenvolvedor e Control by Mobile Apps.' },
    DEVICE_METRICS_CHART_HISTORY_MS: { title: 'Tempo de histórico do gráfico', hint: 'Até onde os gráficos de CPU e System Memory retrocedem' },
    TS_DEBUGGER_HEAP_POLL_MS: { title: 'Consulta do heap TypeScript', hint: 'Com que frequência o RDS lê o uso do heap JS de um app TypeScript anexado.' },
    TOAST_DISPLAY_DURATION: { title: 'Duração do toast', hint: 'Visibilidade do toast de sucesso/erro.' },
    STATUS_MESSAGE_DURATION: { title: 'Duração da mensagem de status', hint: 'Visibilidade da linha de status do cabeçalho.' },
  },

  // Timing bounds + validation
  timingValueFallback: 'Valor',
  timingMustBeWholeNumber: (label: string): string => `${label} deve ser um número inteiro.`,
  timingMustBeAtLeast: (label: string, bound: string): string => `${label} deve ser no mínimo ${bound}.`,
  timingMustBeAtMost: (label: string, bound: string): string => `${label} deve ser no máximo ${bound}.`,
  timingMoreOutOfRange: (n: number): string => ` (mais ${n} fora do intervalo)`,
  timingClamped: (label: string, value: string, which: string): string =>
    `${label} ajustado para ${value} (${which}).`,
  timingClampMinimum: 'mínimo',
  timingClampMaximum: 'máximo',

  // Save status messages
  generalSaved: 'Configurações gerais salvas.',
  actionScriptsSaved: 'Configurações de Action Scripts salvas.',
  devicePerfSaved: 'Configurações de desempenho do dispositivo salvas.',
  timingSaved: 'Configurações de tempos e rede salvas.',
  mcpSaved: 'Configurações do servidor MCP salvas.',
  rsgSaved: 'Configurações de RSG 2.0 salvas.',
  saveFailed: 'Falha ao salvar',
  saveWriteFailedError: 'Não foi possível gravar o arquivo de configurações.',
  statusDetails: 'Detalhes',
  statusSavedWithWarnings: 'Salvo com avisos.',
  statusMcpClientsNotUpdated: (labels: string[]): string => labels.length === 1 ? `Salvo, mas ${labels[0]} não foi atualizado.` : `Salvo, mas ${labels.length} clientes MCP não foram atualizados.`,
  statusProblemShort: 'Algo deu errado.',
  statusDoneShort: 'Concluído.',
  statusSubmitIssue: 'Reportar problema',
  issueTitle: (section: string, message: string): string => `[Settings] ${section}: ${message}`,
  issueErrorHeading: 'Error',
  issueSectionLabel: 'Settings section',
  issueMcpClientLabel: 'MCP client',
  mcpConfigUpdateWarning: 'As configurações foram salvas, mas estas configurações de clientes MCP não puderam ser atualizadas:',

  // ── Static settings.html shell ──────────────────────────────────────────
  // Header + nav
  windowTitle: 'Configurações — Roku Dev Studio',
  heading: 'Configurações',
  navAria: 'Seções de configurações',
  tabGeneral: 'Geral',
  tabActionScripts: 'Scripts de ação',
  tabDevicePerformance: 'Desempenho do dispositivo',
  tabTiming: 'Tempos e rede',
  tabNetworkInspector: 'Inspetor de rede',
  tabSideloadRelay: 'Sideload Relay',
  tabRsg: 'RSG 2.0',
  tabMcpServer: 'Servidor MCP',
  navBadgeBeta: 'Beta',
  // Shared across every section's save dock
  resetToDefaults: 'Restaurar padrões',

  // General section — toggle labels, descriptions, and (screen-reader) aria labels
  language: 'Idioma',
  languageDesc: 'Idioma de exibição da interface do aplicativo.',
  languageAria: 'Idioma de exibição',
  languageSystemDefault: (name: string): string => `Padrão do sistema (${name})`,
  developerMode: 'Modo de desenvolvedor',
  developerModeDesc: 'Registro extra na janela principal (o mesmo que Arquivo → Modo de desenvolvedor).',
  developerModeAria: 'Modo de desenvolvedor',
  privacyMode: 'Modo de privacidade',
  privacyModeDesc: 'Mascarar IPs, números de série, endereços MAC e caminhos de arquivos na interface (o mesmo que Arquivo → Modo de privacidade).',
  privacyModeAria: 'Modo de privacidade',
  debugLogging: 'Registro de depuração em arquivo',
  debugLogHint: 'Grava no arquivo de log dentro dos dados de usuário do aplicativo quando ativado.',
  debugLoggingAria: 'Registro de depuração em arquivo',
  useKeyboardRemote: 'Usar o teclado para o controle remoto do Roku',
  useKeyboardRemoteDesc:
    'Quando ativado, você pode usar o teclado para controlar o Roku. Os atalhos de teclado estão listados na janela de ajuda do controle remoto.',
  useKeyboardRemoteAria: 'Controle remoto do Roku - Usar o teclado ',
  tryDemoAppToggleHtml: 'Mostrar Botão <code>Experimentar App de Demonstração</code>',
  tryDemoAppToggleDesc:
    'Quando ativado, um botão Experimentar App de Demonstração aparece na barra de título para carregar o app de demonstração Roku Dev Studio Showcase incluso em um dispositivo.',
  tryDemoAppToggleAria: 'Mostrar botão experimentar app de demonstração',
  tryDemoAppOpenBtn: 'Abrir App de Demonstração',
  tryDemoAppOpenBtnAria: 'Abrir o seletor experimentar app de demonstração',
  // Placeholder: reuse the English Crash Reporting toggle strings until a translation exists.
  crashReportingToggle: 'Show Crash Reports',
  crashReportingToggleDesc:
    'When On, an uncaught error shows a report modal with details you can file as a GitHub issue.',
  crashReportingToggleAria: 'Show crash reports',
  autoConnect: 'Conectar automaticamente aos dispositivos',
  autoConnectDesc:
    'Quando ativado, o aplicativo se conectará automaticamente aos dispositivos que permaneceram conectados ao fechar o aplicativo na sessão anterior.',
  autoScanGroupTitle: 'Verificações automáticas',
  autoScanGroupDesc: 'Verifica os dispositivos Roku novamente quando algo os deixa desatualizados.',
  autoScanListen: 'Ouvir anúncios de dispositivos',
  autoScanListenDesc: 'Os dispositivos Roku se anunciam na rede local (mDNS). Os novos aparecem na barra lateral sem precisar escanear.',
  autoScanOnReachabilityFlip: 'Quando um dispositivo conectado fica offline ou volta',
  autoScanOnReachabilityFlipDesc: 'Reiniciar a energia geralmente significa que a rede ao redor do dispositivo também mudou.',
  autoScanOnSystemResume: 'Depois que o computador acorda da suspensão',
  autoScanOnSystemResumeDesc: 'Os dispositivos também dormiram e os endereços podem ter mudado.',
  autoScanBackgroundAfter: 'Depois de muito tempo em segundo plano',
  autoScanBackgroundAfterDesc: 'Verifica quando o app volta depois de ficar oculto por pelo menos este tempo. "Desligado" nunca verifica por este motivo.',
  autoScanBackgroundAria: 'Verificar depois de muito tempo em segundo plano',
  autoScanBgOff: 'Desligado',
  autoScanBg10: '10 min',
  autoScanBg15: '15 min',
  autoScanBg30: '30 min',
  autoScanBg1h: '1 h',
  autoScanBg2h: '2 h',
  autoScanBg3h: '3 h',
  autoScanBg4h: '4 h',
  autoScanBg5h: '5 h',
  autoScanOnNetworkChange: 'Quando a rede do computador muda',
  autoScanOnNetworkChangeDesc: 'Uma nova rede Wi-Fi, um cabo Ethernet ou o compartilhamento de internet muda toda a sub-rede.',
  autoScanOnRemoteLocationOnline: 'Quando um local remoto volta a ficar online',
  autoScanOnRemoteLocationOnlineDesc: 'Atualiza a lista de dispositivos desse local assim que o servidor dele responder de novo.',
  autoScanToastOnRun: 'Mostrar um aviso quando uma verificação automática for executada',
  autoScanToastOnRunDesc: 'Informa o gatilho quando a verificação começa e o que mudou quando encontra ou remove dispositivos.',
  autoHideSidebar: 'Ocultar a barra lateral automaticamente',
  autoHideSidebarDesc:
    'Quando ativado, a barra lateral, que apresenta a lista de dispositivos, será alternada automaticamente se estivesse oculta na sessão anterior.',
  encryptPasswords: 'Criptografar as senhas salvas com o chaveiro do sistema',
  encryptPasswordsDesc:
    'Criptografe a senha lembrada de cada dispositivo por meio do chaveiro do sistema operacional. Quando desativado, ela é mantida, mas armazenada sem criptografia no disco.',
  encryptPasswordsAria: 'Manter as senhas salvas no chaveiro do sistema',

  // Action Scripts section
  actionScriptsBlurb:
    'Pasta padrão para capturas de tela e logs quando um script precisa salvar. Você ainda pode escolher outra pasta a cada execução.',
  chooseFolder: 'Escolher pasta…',
  agentRunScriptsToggle: 'Permitir que agentes de IA executem Action Scripts',
  agentRunScriptsToggleDesc: 'Permite que agentes de IA conectados via MCP executem Action Scripts nos seus dispositivos. Quando desativado, eles só podem enviar scripts ao Builder para sua revisão. Requer um cliente MCP ativado.',
  agentRunScriptsToggleAria: 'Permitir que agentes de IA executem Action Scripts',
  agentRunScriptsMcpLink: 'Abrir as configurações do Servidor MCP',
  rsgIntroHtml: 'Apps <strong>RSG 2.0</strong> são escritos em TypeScript e depurados pelo inspector Hermes (porta 9999). O Depurador TypeScript e os gráficos JavaScript compartilham essa conexão; a consulta do heap dita o ritmo. A pasta do projeto de um dispositivo, vinculada na aba Dev App dele, fornece os source maps, Recompilar e instalar e as ferramentas <code>rk</code> para agentes de IA.',
  rsgTsDebuggerToggle: 'Ativar Depurador TypeScript',
  rsgTsDebuggerToggleDesc: 'Anexa a apps TypeScript na porta 9999 para pontos de interrupção, console e avaliação. Cada dispositivo continua escolhendo Conexão automática → TS.',
  rsgTsDebuggerToggleAria: 'Ativar Depurador TypeScript',
  rsgJsChartsToggle: 'Mostrar gráficos JavaScript em Desempenho do dispositivo',
  rsgJsChartsToggleDesc: 'Cards JS Heap, JS CPU e Alocações JS para um app TypeScript iniciado. Desativado também interrompe o profiling por trás deles.',
  rsgJsChartsToggleAria: 'Mostrar gráficos JavaScript em Desempenho do dispositivo',
  rsgAgentRkToolsToggleHtml: 'Permitir que agentes de IA usem as ferramentas MCP <code>rk</code>',
  rsgAgentRkToolsToggleDescHtml: 'Agentes de IA podem executar as ferramentas <code>rk</code> da Roku a partir do projeto vinculado (build, deploy, package, perfetto) via servidor MCP. Requer um cliente MCP ativado.',
  rsgAgentRkToolsToggleAria: 'Permitir que agentes de IA usem as ferramentas MCP rk',
  rsgProjectLinkingToggle: 'Vincular pastas de projeto',
  rsgProjectLinkingToggleDesc: 'Lembra qual pasta de projeto compilou o app de cada dispositivo, para source maps e Recompilar e instalar. Desativado esquece todos os vínculos.',
  rsgProjectLinkingToggleAria: 'Vincular pastas de projeto',
  rsgAutoDetectToggle: 'Detectar pastas de projeto automaticamente',
  rsgAutoDetectToggleDesc: 'Na instalação, vincula o projeto de origem do pacote: a pasta acima do zip ou uma ao lado com o mesmo nome ou título.',
  rsgAutoDetectToggleAria: 'Detectar pastas de projeto automaticamente',

  // Device Performance section
  devicePerfIntroHtml: `Aplica-se enquanto <strong>Mostrar desempenho do dispositivo</strong> está ativado, o Roku tem o modo de desenvolvedor e o Dev App está em primeiro plano. Quando <strong>Lembrar 'Mostrar desempenho do dispositivo'</strong> está ativado abaixo, a seção do controle remoto o restaura por dispositivo.`,
  rememberDevicePerf: "Lembrar 'Mostrar desempenho do dispositivo'",
  rememberDevicePerfAria: 'Lembrar mostrar ou ocultar o desempenho do dispositivo por dispositivo',
  // Row description — contains <strong>, rendered via data-i18n-html.
  rememberDevicePerfDescHtml: `Restaura se <strong>Mostrar desempenho do dispositivo</strong> estava ativado para cada dispositivo. Desative para sempre começar apenas com a seção do controle remoto até você ativá-lo novamente.`,

  // Network Inspector section — place selector + field labels
  location: 'Local',
  niPlaceAria: 'Local do Inspetor de rede',
  enableNetworkInspector: 'Ativar o Inspetor de rede',
  enableNetworkInspectorDesc:
    "Inspecione o tráfego de rede de um dispositivo. Descriptografa o HTTPS do seu Dev App pelo proxy local (qualquer rede); um hotspot também captura DNS/SNI. Armazenado apenas localmente.",
  mitmProxyPort: 'Porta do proxy MITM',
  mitmProxyPortDesc:
    "Porta em que o proxy local de descriptografia escuta. Roteie o seu Dev App carregado via sideload por ela — apps de fábrica não podem ser interceptados.",
  mitmProxyPortAria: 'Porta do proxy MITM',
  packetLimit: 'Limite de pacotes por dispositivo',
  packetLimitDesc:
    'Quadros mantidos por dispositivo para a exportação PCAP. Maior = mais histórico e memória.',
  packetLimitAria: 'Limite de pacotes por dispositivo',
  maxBodySize: 'Tamanho máximo do corpo',
  maxBodySizeDesc:
    'Quanto de cada corpo de requisição/resposta é mantido para visualização. Acima do limite, um selo "Body Truncated" é exibido (o dispositivo não é afetado). Aplica-se apenas ao novo tráfego.',
  maxBodySizeAria: 'Tamanho máximo do corpo retido em KB',
  hotspotCaptureSetup: 'Configuração de hotspot e captura',
  viewSetup: 'Ver configuração',

  // Sideload Relay section — intro bullets. The first bullet has inline markup (<span>/<code>,
  // whose #srRelayUrlWrap/#srRelayUrl are populated at runtime) so it's rendered via data-i18n-html.
  srIntro1Html: `Aponte sua ferramenta de sideload (VS Code com a extensão BrightScript, Eclipse ou a CLI roku-deploy)<span id="srRelayUrlWrap" hidden> — ou um navegador em <code id="srRelayUrl">http://…/</code></span> — para cá em vez de um único Roku.`,
  srIntro2: 'O RDS aceita o sideload uma vez, depois o instala em cada destino ativado, inicia o Dev App e abre cada console.',
  srIntro3: 'Os sideloads desta máquina prosseguem automaticamente.',
  srIntro4: 'Um sideload de outro dispositivo na LAN precisa da senha de desenvolvedor e pede que você o permita.',

  // ── Network Inspector — Certificate Authority card (surface the CA) ──
  caSectionTitle: 'Autoridade de certificação',
  caRowDesc: 'A autoridade de certificação local que o proxy usa para descriptografar o HTTPS.',
  caRowDescRemote: 'A autoridade de certificação deste local, usada pelo proxy dele para descriptografar o HTTPS.',
  caViewCert: 'Ver certificado',
  caSectionDesc:
    'O Network Inspector assina o HTTPS descriptografado com uma autoridade de certificação local. Confie nela ou importe-a no dispositivo para que o seu Dev App aceite o proxy. A chave privada nunca sai desta máquina.',
  caSectionDescRemote:
    'O Network Inspector assina o HTTPS descriptografado com a autoridade de certificação deste local. Confie nela ou importe-a no dispositivo para que o seu Dev App aceite o proxy. A chave privada nunca sai daquele servidor.',
  caSubject: 'Assunto',
  caFingerprint: 'Impressão digital SHA-256',
  caValidity: 'Validade',
  caProxyAddress: 'Endereço do proxy',
  caValidityRange: (from: string, to: string): string => `${from} – ${to}`,
  caLoading: 'Carregando detalhes do certificado…',
  caUnavailable: 'Os detalhes do certificado estão indisponíveis.',
  caExportAction: 'Exportar',
  exportCaPem: 'Exportar .pem',
  exportCaCrt: 'Exportar .crt',
  caExportedPem: 'CA exportada como .pem.',
  caExportedCrt: 'CA exportada como .crt.',
  caExportFailed: 'Falha na exportação.',
};
