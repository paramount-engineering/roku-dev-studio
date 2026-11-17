/**
 * Latin American Spanish (neutral) translation of the Settings window strings
 * (General, MCP, Network Inspector, timing/validation, …). Sibling of
 * ../settings.ts — same `settings` shape, keys, order, and function signatures.
 *
 * Parametrized strings are functions returning the composed text. Only literal
 * display text is translated; product/feature names and tech tokens are verbatim.
 */
import { settings as en } from '../settings.js';

export const settings = {
  // Bootstrap / fatal
  apiUnavailable: 'API de configuración no disponible.',
  loadFailedMessage: 'No se pudo cargar Configuración. Cierre esta ventana y vuelva a abrir Configuración.',

  // General section
  noFolderSet: 'No se estableció una carpeta',
  logFilePath: (path: string): string => `Archivo de registro: ${path}`,

  // Password storage / keychain
  keychainOff: 'El interruptor de cifrado está desactivado — las contraseñas recordadas se almacenan como texto plano en el disco.',
  keychainDefaultBackend: 'Llavero del sistema',
  keychainEncrypted: (backend: string): string => `Almacenamiento: cifrado mediante ${backend}.`,
  keychainUnencrypted:
    'Advertencia: el interruptor está activado pero este sistema usa texto básico — las contraseñas son texto plano codificado en Base64 en el disco. Use un llavero de Linux (Secret Service/KWallet) para un cifrado real.',
  keychainUnavailable:
    'Advertencia: el interruptor está activado pero el llavero del sistema operativo no está disponible — las contraseñas permanecen en memoria solo durante esta sesión.',
  keychainStatus: (status: string, backend: string): string =>
    `Estado del almacenamiento: ${status}${backend ? ` (${backend})` : ''}.`,

  // MCP Server section
  // Client row labels (product/brand names — same across locales, but sourced here so the
  // catalog is the single place UI text lives). Keys match main's McpClientId union.
  // Product names never translate: share the English map so a new client needs no locale edit.
  mcpClientLabels: en.mcpClientLabels,
  // MCP panel help blurb — contains <a>/<code>, rendered via data-i18n-html.
  mcpServerBlurbHtml: `Exponga Roku Dev Studio a agentes de IA mediante el <a href="https://modelcontextprotocol.io" target="_blank" rel="noopener noreferrer" class="mcp-link">Model Context Protocol</a>. Active o desactive un cliente para agregar o quitar su entrada de servidor MCP <code class="mcp-inline-code">roku-dev-studio</code>; las demás entradas permanecen intactas.`,
  mcpNoClients: 'No se detectaron clientes MCP compatibles en este sistema.',
  mcpInstalled: 'Instalado',
  mcpNotDetected: 'No detectado',
  mcpOpenConfigTitle: (path: string): string => `Abrir ${path}`,
  mcpOpenConfigAria: (label: string): string => `Abrir el archivo de configuración de MCP para ${label}`,
  mcpOpenConfigFile: 'Abrir archivo de configuración',
  mcpInstallToEnable: (label: string): string => `Instale ${label} para habilitar.`,
  mcpEnableAria: (label: string): string => `Habilitar MCP para ${label}`,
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
  mcpConfigUnreadable: (path: string): string => `No se pudo analizar ${path}; se dejó sin cambios.`,
  mcpConfigWriteFailed: (path: string): string => `No se pudo escribir ${path}.`,
  mcpServerUnresolved: 'No se pudo localizar el servidor MCP de Roku Dev Studio incluido. Intente reinstalar Roku Dev Studio.',
  mcpManualSetupButton: 'Configuración manual',
  mcpManualTitle: 'Agregar Roku Dev Studio a cualquier cliente MCP',
  mcpManualAria: 'Cómo agregar Roku Dev Studio como servidor MCP manualmente',
  mcpManualIntro: 'Para una herramienta que no aparece arriba, o cuando un interruptor no pudo actualizar un archivo de configuración. Todos los valores de abajo ya están completados para esta instalación.',
  mcpManualFormHeading: 'Campos del formulario',
  mcpManualFormDesc: 'Para herramientas con un formulario de Agregar servidor MCP, ingrese estos valores.',
  mcpManualFieldName: 'Nombre',
  mcpManualFieldTransport: 'Transporte',
  mcpManualFieldCommand: 'Comando',
  mcpManualFieldArgs: 'Argumentos',
  mcpManualFieldEnv: 'Entorno',
  mcpManualJsonHeading: 'Configuración JSON',
  mcpManualJsonDesc: 'Para herramientas con un archivo de configuración JSON, pegue esta entrada. La mayoría guarda los servidores en mcpServers; las herramientas tipo VS Code usan servers y Zed usa context_servers.',
  mcpManualTomlHeading: 'Configuración TOML',
  mcpManualTomlDesc: 'Para archivos config.toml tipo Codex.',
  mcpManualCopyJson: 'Copiar JSON',
  mcpManualCopyToml: 'Copiar TOML',
  mcpManualCopyValue: (field: string): string => `Copiar ${field}`,
  mcpManualRestartNote: 'Después de guardar, reinicie la herramienta o actualice su lista de servidores MCP.',
  mcpManualFailedHint: (path: string): string => `Pegue usted mismo el JSON de abajo en ${path} y luego reinicie la herramienta.`,
  mcpManualUnavailable: 'No se pudo localizar el servidor MCP incluido. Intente reinstalar Roku Dev Studio.',
  mcpToggleFailedToast: (clients: string): string => `No se pudo actualizar la configuración MCP de ${clients}. Haga clic aquí para la configuración manual.`,
  // Agent Tool Requests row (design §13.1). The modal's own copy lives in `toolRequests`.
  toolRequestsRowTitle: 'Solicitudes de herramientas de agentes',
  toolRequestsRowDesc: 'Permita que los agentes de IA sugieran nuevas herramientas que harían su trabajo más rápido o eficiente. Usted revisa cada sugerencia y decide si registrarla como una incidencia de GitHub.',
  toolRequestsOpenBtn: 'Ver solicitudes',
  toolRequestsOpenAria: 'Abrir el modal de revisión de solicitudes de herramientas',
  toolRequestsEnableAria: 'Habilitar Solicitudes de herramientas de agentes',
  toolRequestsBadgeAria: (n: number): string => `${n} solicitud${n === 1 ? '' : 'es'} de herramientas sin revisar`,
  mcpToolsButton: 'Ver herramientas MCP',
  mcpToolsModalTitle: 'Herramientas MCP',
  mcpToolsModalAria: 'Herramientas MCP expuestas a agentes de IA',
  mcpToolsSummary: (tools: number, categories: number): string => `${tools} herramientas · ${categories} categorías`,
  mcpToolsCopyName: 'Copiar nombre de la herramienta',
  mcpToolsCopyExample: 'Copiar ejemplo',
  mcpToolsCopyDefinition: 'Copiar JSON',
  mcpToolsBadgeReadOnly: 'Solo lectura',
  mcpToolsBadgeMutating: 'Modifica estado',
  mcpToolsBadgeDestructive: 'Destructiva',
  mcpToolsBadgeIdempotent: 'Idempotente',
  mcpToolsWhenToUse: 'Cuándo usarla',
  mcpToolsExample: 'Ejemplo',
  mcpToolsInput: 'Entrada',
  mcpToolsResponse: 'Respuesta',
  mcpToolsRelated: 'Herramientas relacionadas',
  mcpToolsDefinition: 'Definición MCP',
  mcpToolsNoParams: 'Sin parámetros.',
  mcpToolsNoResponseSchema: 'Sin esquema de respuesta declarado: esta herramienta devuelve contenido de texto/JSON sin estructura.',
  mcpToolsPermissiveResponse: 'Declarada como un objeto permisivo; consulta la definición MCP más abajo.',
  mcpToolsColField: 'Campo',
  mcpToolsColType: 'Tipo',
  mcpToolsColRequired: 'Obligatorio',
  mcpToolsColDescription: 'Descripción',
  mcpToolsOptional: 'Opcional',
  mcpToolsRequiredOneOf: (names: string): string => `Obligatorio: exactamente uno de ${names}`,
  mcpToolCategories: {
    discovery: 'Conexión y detección de dispositivos',
    remote: 'Control remoto y ECP',
    sideload: 'Carga lateral (sideload)',
    telnet: 'Telnet y consola',
    appConnector: 'App Connector y RALE',
    debugger: 'Depurador',
    networkInspector: 'Inspector de red',
    actionScripts: 'Scripts de acción',
    toolRequests: 'Solicitudes de herramientas',
  },
  mcpToolDescriptions: {
    probe_bridge: 'Comprobar si Roku Dev Studio está en ejecución y accesible.',
    scan_devices: 'Descubrir dispositivos Roku en la red local (SSDP + barrido de subred opcional).',
    list_devices: 'Listar todos los dispositivos que Dev Studio ya conoce: conectados, descubiertos o recordados.',
    connect_device: 'Abrir o enfocar una pestaña de Dev Studio para un dispositivo dado.',
    test_connection: 'Probar la accesibilidad ECP de una IP de dispositivo.',
    get_selected_device: 'Devolver la pestaña de dispositivo actualmente enfocada en Dev Studio.',
    keypress: 'Enviar una tecla remota ECP (Arriba / Abajo / Seleccionar / Inicio / Reproducir / …).',
    input_text: 'Escribir texto literal en el campo de entrada actualmente enfocado.',
    launch_app: 'Iniciar una App en su pantalla de inicio.',
    deep_link: 'Iniciar una App directamente en un contenido específico mediante un enlace profundo ECP.',
    ecp_query: 'Ejecutar un GET ECP de solo lectura para información del dispositivo, apps instaladas, app activa, estado del reproductor y más.',
    ecp_post: 'Enviar un POST a un endpoint ECP arbitrario (con efectos secundarios).',
    screenshot: 'Capturar la pantalla actual del dispositivo, devuelta en línea como una imagen.',
    get_app_icon: "Obtener el icono de una App.",
    device_performance_metrics: 'Datos de series temporales de CPU / Memoria / Objetos BrightScript durante un período solicitado, con una leyenda de decodificación.',
    sideload: 'Subir e instalar un paquete de App .zip, reemplazando cualquier Dev App actual.',
    delete_sideload: 'Eliminar la Dev App actualmente cargada por sideload.',
    telnet_connect: 'Abrir la consola de depuración BrightScript (puerto 8085).',
    telnet_disconnect: 'Cerrar la consola de depuración BrightScript.',
    get_telnet_log: 'Leer las líneas de consola acumuladas en el búfer desde la conexión.',
    console_monitor_findings: 'Analizar el búfer de la consola para detectar problemas y fallos reconocidos de BrightScript.',
    app_connector_connect: 'Abrir una sesión RALE / App Connector contra la Dev App en ejecución.',
    app_connector_disconnect: 'Cerrar la sesión RALE / App Connector.',
    app_function: 'Invocar una función expuesta por la App a través del App Connector.',
    list_app_connector_functions: "Listar las funciones RALE disponibles de la App en ejecución y sus parámetros.",
    rale_command: 'Ejecutar cualquier comando integrado de RALE, incluidas operaciones destructivas del registro.',
    rale_get_node_by_id: 'Obtención de solo lectura de un nodo SceneGraph por su id.',
    query_app_ui: 'Read the rendered SceneGraph tree (ECP /query/app-ui): node types, names, text, bounds and focus for BrightScript and TypeScript apps, no App Connector needed.', // i18n-todo
    debugger_attach: 'Abrir una sesión de depuración de BrightScript (la App debe haberse iniciado con depuración).',
    debugger_status: 'Devolver el estado de la sesión sin bloquear.',
    debugger_set_breakpoints: 'Agregar puntos de interrupción — se registran de inmediato si está detenido.',
    debugger_list_breakpoints: 'Listar los puntos de interrupción registrados y su estado verificado / en cola.',
    debugger_remove_breakpoints: 'Eliminar puntos de interrupción por archivo y línea.',
    debugger_set_exception_breakpoints: 'Break where exceptions are thrown — caught, uncaught, or both (Roku OS 14.1+).', // i18n-todo
    debugger_pause: 'Solicitar la detención de una App en ejecución.',
    debugger_continue: 'Reanudar la ejecución desde un estado detenido.',
    debugger_step: 'Ejecutar paso a paso el hilo detenido (over / in / out).',
    debugger_wait_for_stop: 'Bloquear hasta la siguiente detención, devolviendo una instantánea completa.',
    debugger_get_callstack: 'Devolver los marcos de la pila de llamadas del hilo detenido.',
    debugger_get_variables: 'Devolver las variables en el ámbito de un marco de la pila.',
    debugger_evaluate: 'Ejecutar una expresión de BrightScript en el marco detenido (REPL).',
    debugger_detach: 'Cerrar la sesión de depuración.',
    ts_debugger_attach: 'Connect to the Hermes inspector (port 9999) of the running RSG 2.0 TypeScript app.', // i18n-todo
    ts_debugger_status: 'Session state, reason, call frames while paused and the last JS heap sample.', // i18n-todo
    ts_debugger_evaluate: 'Run a JavaScript expression in the attached TypeScript app.', // i18n-todo
    ts_debugger_console: 'console.* output since attach, cursor-paged.', // i18n-todo
    ts_debugger_errors: 'Uncaught TypeScript exceptions with compiled-code frames.', // i18n-todo
    ts_debugger_heap_snapshot: 'Save a Hermes heap snapshot (.heapsnapshot) of the attached TypeScript app.', // i18n-todo
    ts_debugger_pause: 'Pause the TypeScript program.', // i18n-todo
    ts_debugger_continue: 'Resume the paused TypeScript program.', // i18n-todo
    ts_debugger_step: 'Step the paused TypeScript program over, in or out.', // i18n-todo
    ts_debugger_wait_for_stop: 'Wait until the TypeScript app pauses (breakpoint, exception or pause), then return its call frames.', // i18n-todo
    ts_debugger_get_callstack: 'Call frames of the paused TypeScript program, decoded to .tsx positions when a source map is known.', // i18n-todo
    ts_debugger_get_variables: 'Expand a scope or object of the paused TypeScript program (CDP Runtime.getProperties).', // i18n-todo
    ts_debugger_set_breakpoints: 'Set TypeScript breakpoints by .tsx file and line, optionally conditional.', // i18n-todo
    ts_debugger_remove_breakpoints: 'Remove TypeScript breakpoints by id.', // i18n-todo
    ts_debugger_list_breakpoints: 'List the TypeScript session’s breakpoints and exception-breakpoint setting.', // i18n-todo
    ts_debugger_set_exception_breakpoints: 'Pause the TypeScript app on caught and/or uncaught exceptions.', // i18n-todo
    ts_debugger_detach: 'Close the TypeScript debug session.', // i18n-todo
    decode_stack_trace: 'Map a Hermes TypeScript stack trace to .tsx lines through the project source map.', // i18n-todo
    network_inspector_status: 'Informar el estado de captura / MITM y los requisitos previos de configuración.',
    network_inspector_list_events: 'Listar los eventos de red capturados como resúmenes ligeros y filtrables.',
    network_inspector_get_event_detail: 'Obtener los encabezados y el cuerpo completos de un evento capturado.',
    network_inspector_find: 'Búsqueda de texto completo en las URL, encabezados y cuerpos capturados.',
    network_inspector_analyze: 'Agregar el búfer en puntos calientes y resúmenes: estado, hosts, tipos de contenido.',
    network_inspector_get_ca_info: 'Devolver la huella digital de la CA MITM y la información del proxy para descifrar HTTPS.',
    list_action_types: 'Listar todos los tipos de paso de Action Script admitidos.',
    get_action_schema: 'Devolver el esquema de autoría de un tipo de paso.',
    get_capability_bundle: 'Un único payload con todas las capacidades estáticas: acciones, vocabulario, ajustes predefinidos, contrato de autoría.',
    validate_script: 'Validar un Action Script de varios pasos antes de enviarlo al generador.',
    send_script_to_builder: 'Enviar un Action Script validado al Dev Studio Builder para su revisión.',
    run_action_script: 'Ejecutar un Action Script validado en un dispositivo. Solo funciona mientras «Permitir que los agentes de IA ejecuten Action Scripts» está activado.',
    get_action_script_run: 'Consultar el progreso y los resultados de una ejecución de Action Script iniciada por un agente.',
    list_tool_requests: 'Listar las solicitudes de herramientas ya registradas en esta instalación, con su estado, para que un agente nunca vuelva a solicitar una.',
    request_tool: 'Proponer una nueva herramienta que haría el trabajo del agente más rápido o eficiente, como una solicitud local sanitizada que usted revisa antes de decidir si registrarla como una incidencia de GitHub.',
    add_tool_request_context: 'Agregar una nota breve a una solicitud de herramienta existente tras encontrarse de nuevo con la misma carencia.',
  },

  // Network Inspector — status line
  niStatusDisabled: 'Estado: deshabilitado — guarde después de habilitar para comenzar a monitorear los clientes del hotspot.',
  niPlatformMac: 'bridge100 en macOS',
  niPlatformWin: 'adaptador virtual en Windows',
  niPlatformLinux: 'interfaz de hotspot en Linux',
  niStatusEnabled: (platformHint: string): string =>
    `Estado: habilitado — esperando la interfaz de hotspot (${platformHint}).`,
  niMitmSuffix: (port: number): string => `, proxy MITM en el puerto ${port}`,

  // Network Inspector — capture setup (BPF)
  captureAccessEnabled: 'Acceso de captura habilitado',
  setupNeeded: 'Se requiere configuración',
  // Static default for the setup modal <h2>; JS replaces it with a platform-suffixed title.
  hotspotCaptureSetupModalTitle: 'Configuración de captura por hotspot',
  niSetupRowDescOk: 'Opcional — solo para la captura de DNS/SNI del hotspot. El proxy no requiere configuración.',
  niSetupRowDescNeeds: 'La captura del hotspot requiere configuración — ábrala para habilitarla. (El proxy sigue funcionando.)',
  niSetupPacketCapture: 'Configurar captura de paquetes',
  bpfWaitingApproval: 'Esperando la aprobación del administrador…',
  bpfInstalled: 'Acceso de captura de paquetes instalado.',
  bpfInstalledHint: 'Instalado — regrese a la pestaña de Inspector de red.',
  bpfCancelled: 'Cancelado.',
  bpfSetupFailed: 'La configuración falló.',

  niSetupGuide: {
    titlePrefix: `Configuración de captura por hotspot`,
    darwin: {
      intro: `<strong>Opcional — solo para la captura por hotspot.</strong> El descifrado de su Dev App cargada con sideload funciona en cualquier red sin esta configuración. Estos pasos añaden la captura por hotspot de DNS/TLS SNI de <em>todo</em> el tráfico de un Roku a través del hotspot de Compartir Internet de su Mac (<code class="mcp-inline-code">bridge100</code>). Solo dispositivos locales.`,
      enableSharing: `<strong>Active Compartir Internet</strong> — RDS captura en <code class="mcp-inline-code">bridge100</code> en cuanto esté activado:`,
      sharingSteps: [
        `Abra <strong>Ajustes del Sistema → General → Compartir</strong>`,
        `Active <strong>Compartir Internet</strong>, compartiendo <strong>por Wi-Fi</strong>`,
        `Conecte su Roku a la red Wi-Fi compartida del Mac`
      ],
      captureHead: `Acceso a la captura de paquetes`,
      captureBody: `macOS crea <code class="mcp-inline-code">/dev/bpf*</code> con acceso solo para root. Ejecute la configuración única que aparece a continuación para restaurar el acceso tras cada reinicio (se requiere la contraseña de administrador, como el ChmodBPF de Wireshark). O instale <a href="https://www.wireshark.org/download.html" target="_blank" rel="noopener noreferrer" class="mcp-link">Wireshark</a> y ejecute su instalador de ChmodBPF.`
    },
    win32: {
      intro: `<strong>Opcional — solo para la captura por hotspot.</strong> El descifrado de su Dev App cargada con sideload funciona en cualquier red sin esta configuración (el proxy MITM gestiona tanto la misma red Wi-Fi como el hotspot). Estos pasos añaden la captura por hotspot de DNS/TLS SNI de <em>todo</em> el tráfico de un Roku cuando está conectado a través del hotspot de este PC. Solo dispositivos locales.`,
      enableHotspot: `<strong>Active un hotspot usted mismo (opcional)</strong> — RDS no activa ni desactiva la red de Windows; usted la controla:`,
      hotspotSteps: [
        `Abra <strong>Configuración → Red &amp; Internet → Zona con cobertura inalámbrica móvil</strong>`,
        `Active la <strong>Zona con cobertura inalámbrica móvil</strong> (compartir por Wi-Fi)`,
        `Conecte su Roku a ese hotspot — RDS detecta automáticamente el adaptador virtual`
      ],
      npcapHead: `Acceso a la captura por hotspot (Npcap)`,
      npcapBody: `La captura por hotspot (DNS/TLS SNI de todo el tráfico del Roku) necesita el controlador <a href="https://npcap.com/" target="_blank" rel="noopener noreferrer" class="mcp-link">Npcap</a>. Esto es opcional — omítalo y el proxy MITM seguirá registrando su Dev App cargada con sideload.`,
      npcapSteps: [
        `Descargue y ejecute el instalador desde <a href="https://npcap.com/" target="_blank" rel="noopener noreferrer" class="mcp-link">npcap.com</a>`,
        `Durante la instalación, active <strong>“Install Npcap in WinPcap API-compatible Mode”</strong>`,
        `<strong>Reinicie Roku Dev Studio</strong> después de instalarlo para que se cargue el módulo de captura incluido`
      ],
      npcapNote: `¿Ya tiene Npcap pero la captura sigue sin iniciarse? Reinstale Roku Dev Studio para que su módulo de captura nativo coincida con esta compilación.`
    },
    linux: {
      intro: `<strong>Opcional — solo para la captura por hotspot.</strong> El descifrado de su Dev App cargada con sideload funciona en cualquier red sin esta configuración. Estos pasos añaden la captura por hotspot de DNS/TLS SNI de <em>todo</em> el tráfico de un Roku compartiendo la conexión de esta máquina. Solo dispositivos locales.`,
      shareConnection: `<strong>Comparta su conexión</strong> para que el Roku enrute el tráfico a través de esta máquina:`,
      shareSteps: [
        `Use NetworkManager → <strong>“Compartida con otros equipos”</strong> en una conexión Wi-Fi/Ethernet (puerta de enlace <code class="mcp-inline-code">10.42.0.1</code>), o ejecute un hotspot con hostapd`,
        `Conecte su Roku a esa red compartida — RDS detecta automáticamente la interfaz de la puerta de enlace`
      ],
      captureHead: `Acceso a la captura de paquetes`,
      captureBody: `Linux captura mediante <code class="mcp-inline-code">tcpdump</code>, que necesita privilegios de socket de bajo nivel. Ejecute la configuración única que aparece a continuación (solicita permisos de administrador) para otorgar las capacidades <code class="mcp-inline-code">cap_net_raw</code>/<code class="mcp-inline-code">cap_net_admin</code> — o manualmente: <code class="mcp-inline-code">sudo setcap cap_net_raw,cap_net_admin=eip $(which tcpdump)</code>.`
    }
  },
  // Network Inspector — place selector + Remote Locations
  placeLocal: 'Local (esta máquina)',
  placeRemoteFallback: 'Remoto',
  niRemoteRequiresRoot:
    'Esta ubicación requiere que el servidor remoto se ejecute como root para habilitar Inspector de red.',
  niRemoteUnsupported:
    'Esta ubicación no admite Inspector de red. Actualice este servidor remoto para la funcionalidad de Inspector de red.',
  niDisabled: 'Inspector de red está deshabilitado.',
  niEditingRemote: 'Editando la configuración de la ubicación remota. La captura se ejecuta en el servidor remoto.',
  niPortConflictTitle: 'Puerto de proxy no disponible',
  niRemoteUnavailable: 'Inspector de red remoto no está disponible en esta compilación.',
  niCheckingRemote: 'Verificando la ubicación remota…',
  niCouldNotReachRemote: 'No se pudo comunicar con la ubicación remota.',

  // Network Inspector — save status
  niSaved: 'Configuración de Inspector de red guardada.',
  niSavedRemote: 'Guardado en la ubicación remota.',
  niRemoteSaveFailed: 'Error al guardar en remoto',

  // Timing bounds + validation
  timingLabels: {
    DEFAULT_RALE_PORT: { title: 'RALE / App Connector Port', hint: 'TCP Port (predeterminado 49200).' },
    SCREENSHOT_DEBOUNCE_DELAY: { title: 'Antirrebote de captura de pantalla', hint: 'Retraso tras pulsar una tecla antes de la captura automática.' },
    SCREENSHOT_AFTER_LAUNCH_DELAY: { title: 'Captura de pantalla tras el inicio', hint: 'Espera tras iniciar la Dev App antes de la captura.' },
    TELNET_TIMEOUT: { title: 'Tiempo de espera de conexión Telnet', hint: 'Consola de depuración / Telnet del sistema.' },
    CONNECTION_CHECK_INTERVAL: { title: 'Comprobación de dispositivo activo', hint: 'Con qué frecuencia se sondean los dispositivos conectados: información del dispositivo, estado ECP y si la Dev App está en primer plano.' },
    DEVICE_METRICS_SAMPLE_INTERVAL_MS: { title: 'Frecuencia de muestreo', hint: 'Cadencia de sondeo de Chanperf y conteo de objetos. Menor = datos más recientes, más tráfico ECP; requiere Modo de desarrollador y Control por aplicaciones móviles.' },
    DEVICE_METRICS_CHART_HISTORY_MS: { title: 'Tiempo de historial del gráfico', hint: 'Cuánto tiempo atrás muestran los gráficos de CPU y System Memory' },
    TS_DEBUGGER_HEAP_POLL_MS: { title: 'TypeScript Heap Poll', hint: 'How often the TypeScript Debugger asks Hermes for JS heap usage while attached — one Runtime.getHeapUsage request on the debugger socket per tick.' }, // i18n-todo
    TOAST_DISPLAY_DURATION: { title: 'Duración del toast', hint: 'Visibilidad del toast de éxito/error.' },
    STATUS_MESSAGE_DURATION: { title: 'Duración del mensaje de estado', hint: 'Visibilidad de la línea de estado del encabezado.' },
  },
  timingValueFallback: 'Valor',
  timingMustBeWholeNumber: (label: string): string => `${label} debe ser un número entero.`,
  timingMustBeAtLeast: (label: string, bound: string): string => `${label} debe ser al menos ${bound}.`,
  timingMustBeAtMost: (label: string, bound: string): string => `${label} debe ser como máximo ${bound}.`,
  timingMoreOutOfRange: (n: number): string => ` (${n} más fuera de rango)`,
  timingClamped: (label: string, value: string, which: string): string =>
    `${label} ajustado a ${value} (${which}).`,
  timingClampMinimum: 'mínimo',
  timingClampMaximum: 'máximo',

  // Save status messages
  generalSaved: 'Configuración general guardada.',
  actionScriptsSaved: 'Configuración de Action Scripts guardada.',
  devicePerfSaved: 'Configuración de rendimiento del dispositivo guardada.',
  timingSaved: 'Configuración de tiempos y red guardada.',
  mcpSaved: 'Configuración del servidor MCP guardada.',
  saveFailed: 'Error al guardar',
  saveWriteFailedError: 'No se pudo escribir el archivo de configuración.',
  statusDetails: 'Detalles',
  statusSavedWithWarnings: 'Guardado con advertencias.',
  statusMcpClientsNotUpdated: (labels: string[]): string => labels.length === 1 ? `Guardado, pero ${labels[0]} no se actualizó.` : `Guardado, pero ${labels.length} clientes MCP no se actualizaron.`,
  statusProblemShort: 'Algo salió mal.',
  statusDoneShort: 'Listo.',
  statusSubmitIssue: 'Reportar problema',
  issueTitle: (section: string, message: string): string => `[Settings] ${section}: ${message}`,
  issueErrorHeading: 'Error',
  issueSectionLabel: 'Settings section',
  issueMcpClientLabel: 'MCP client',
  mcpConfigUpdateWarning: 'La configuración se guardó, pero no se pudieron actualizar estas configuraciones de clientes MCP:',

  // ── Static settings.html shell ──────────────────────────────────────────
  // Header + nav
  windowTitle: 'Configuración — Roku Dev Studio',
  heading: 'Configuración',
  navAria: 'Secciones de configuración',
  tabGeneral: 'General',
  tabActionScripts: 'Scripts de acción',
  tabDevicePerformance: 'Rendimiento del dispositivo',
  tabTiming: 'Tiempos y red',
  tabNetworkInspector: 'Inspector de red',
  tabSideloadRelay: 'Sideload Relay',
  tabMcpServer: 'Servidor MCP',
  // Shared across every section's save dock
  resetToDefaults: 'Restablecer predeterminados',

  // General section — toggle labels, descriptions, and (screen-reader) aria labels
  language: 'Idioma',
  languageDesc: 'Idioma de la interfaz de la aplicación.',
  languageAria: 'Idioma de visualización',
  languageSystemDefault: (name: string): string => `Predeterminado del sistema (${name})`,
  developerMode: 'Modo de desarrollador',
  developerModeDesc: 'Registro adicional en la ventana principal (igual que Archivo → Modo de desarrollador).',
  developerModeAria: 'Modo de desarrollador',
  privacyMode: 'Modo de privacidad',
  privacyModeDesc: 'Enmascara las IP, los números de serie, las direcciones MAC y las rutas de archivos en la interfaz (igual que Archivo → Modo de privacidad).',
  privacyModeAria: 'Modo de privacidad',
  debugLogging: 'Registro de depuración en archivo',
  debugLogHint: 'Escribe en el archivo de registro dentro de los datos de usuario de la aplicación cuando está habilitado.',
  debugLoggingAria: 'Registro de depuración en archivo',
  useKeyboardRemote: 'Usar el teclado para el control remoto de Roku',
  useKeyboardRemoteDesc:
    'Cuando está activado, puede usar el teclado para controlar el Roku. Los atajos de teclado se enumeran en el cuadro de ayuda del control remoto.',
  useKeyboardRemoteAria: 'Control remoto de Roku - Usar el teclado ',
  tryDemoAppToggle: 'Mostrar Botón de Probar App de Demostración',
  tryDemoAppToggleDesc:
    'Cuando está activado, aparece un botón Probar App de Demostración en la barra de título para cargar la app de demostración Roku Dev Studio Showcase incluida en un dispositivo.',
  tryDemoAppToggleAria: 'Mostrar botón de probar app de demostración',
  tryDemoAppOpenBtn: 'Abrir App de Demostración',
  tryDemoAppOpenBtnAria: 'Abrir el selector de probar app de demostración',
  // Placeholder: reuse the English Crash Reporting toggle strings until a translation exists.
  crashReportingToggle: 'Show Crash Reports',
  crashReportingToggleDesc:
    'When On, an uncaught error shows a report modal with details you can file as a GitHub issue.',
  crashReportingToggleAria: 'Show crash reports',
  autoConnect: 'Conectar automáticamente a los dispositivos',
  autoConnectDesc:
    'Cuando está activado, la aplicación se conectará automáticamente a los dispositivos que permanecían conectados al cerrar la aplicación en la sesión anterior.',
  autoScanGroupTitle: 'Escaneos automáticos',
  autoScanGroupDesc: 'Vuelve a escanear los dispositivos Roku cuando algo los deja desactualizados.',
  autoScanOnReachabilityFlip: 'Cuando un dispositivo conectado se desconecta o vuelve',
  autoScanOnReachabilityFlipDesc: 'Un reinicio suele significar que la red alrededor del dispositivo también cambió.',
  autoScanOnSystemResume: 'Después de que el equipo despierte de la suspensión',
  autoScanOnSystemResumeDesc: 'Los dispositivos también durmieron y las direcciones pueden haber cambiado.',
  autoScanBackgroundAfter: 'Después de mucho tiempo en segundo plano',
  autoScanBackgroundAfterDesc: 'Escanea cuando la app vuelve tras estar oculta al menos este tiempo. "Desactivado" nunca escanea por este motivo.',
  autoScanBackgroundAria: 'Escanear después de mucho tiempo en segundo plano',
  autoScanBgOff: 'Desactivado',
  autoScanBg10: '10 min',
  autoScanBg15: '15 min',
  autoScanBg30: '30 min',
  autoScanBg1h: '1 h',
  autoScanBg2h: '2 h',
  autoScanBg3h: '3 h',
  autoScanBg4h: '4 h',
  autoScanBg5h: '5 h',
  autoScanOnNetworkChange: 'Cuando cambia la red del equipo',
  autoScanOnNetworkChangeDesc: 'Una nueva red Wi-Fi, un cable Ethernet o compartir internet cambia toda la subred.',
  autoScanOnRemoteLocationOnline: 'Cuando una ubicación remota vuelve a estar en línea',
  autoScanOnRemoteLocationOnlineDesc: 'Actualiza la lista de dispositivos de esa ubicación en cuanto su servidor responda de nuevo.',
  autoScanToastOnRun: 'Mostrar un aviso cuando se ejecute un escaneo automático',
  autoScanToastOnRunDesc: 'Indica el disparador al iniciar el escaneo y qué cambió cuando encuentra o elimina dispositivos.',
  autoHideSidebar: 'Ocultar la barra lateral automáticamente',
  autoHideSidebarDesc:
    'Cuando está activado, la barra lateral, que muestra la lista de dispositivos, se alternará automáticamente si estaba oculta en la sesión anterior.',
  encryptPasswords: 'Cifrar las contraseñas guardadas con el llavero del sistema',
  encryptPasswordsDesc:
    'Cifra la contraseña recordada de cada dispositivo mediante el llavero del sistema operativo. Cuando está desactivado, persiste pero se almacena sin cifrar en el disco.',
  encryptPasswordsAria: 'Conservar las contraseñas guardadas en el llavero del sistema',

  // Action Scripts section
  actionScriptsBlurb:
    'Carpeta predeterminada para capturas de pantalla y registros cuando un script necesita guardarlos. Aún puede elegir otra carpeta en cada ejecución.',
  chooseFolder: 'Elegir carpeta…',
  agentRunScriptsToggle: 'Permitir que los agentes de IA ejecuten Action Scripts',
  agentRunScriptsToggleDesc: 'Permite que los agentes de IA conectados por MCP ejecuten Action Scripts en tus dispositivos. Cuando está desactivado, solo pueden enviar scripts al Builder para que los revises. Requiere un cliente MCP activado.',
  agentRunScriptsToggleAria: 'Permitir que los agentes de IA ejecuten Action Scripts',
  agentRunScriptsMcpLink: 'Abrir los ajustes del Servidor MCP',

  // Device Performance section
  devicePerfIntroHtml: `Se aplica mientras <strong>Mostrar rendimiento del dispositivo</strong> está activado, el Roku tiene el Modo de desarrollador y la Dev App está en primer plano. Cuando <strong>Recordar 'Mostrar rendimiento del dispositivo'</strong> está activado más abajo, la sección del control remoto lo restaura por dispositivo.`,
  rememberDevicePerf: "Recordar 'Mostrar rendimiento del dispositivo'",
  rememberDevicePerfAria: 'Recordar mostrar u ocultar el rendimiento del dispositivo por dispositivo',
  // Row description — contains <strong>, rendered via data-i18n-html.
  rememberDevicePerfDescHtml: `Restaura si <strong>Mostrar rendimiento del dispositivo</strong> estaba activado para cada dispositivo. Desactívelo para empezar siempre solo con la sección Remoto hasta que vuelva a activarlo.`,

  // Network Inspector section — place selector + field labels
  location: 'Ubicación',
  niPlaceAria: 'Ubicación de Inspector de red',
  enableNetworkInspector: 'Habilitar Inspector de red',
  enableNetworkInspectorDesc:
    "Inspeccione el tráfico de red de un dispositivo. Descifra el HTTPS de su Dev App mediante el proxy local (cualquier red); un hotspot también captura DNS/SNI. Se almacena solo localmente.",
  mitmProxyPort: 'Puerto del proxy MITM',
  mitmProxyPortDesc:
    "Puerto en el que escucha el proxy local de descifrado. Enrute su Dev App cargada con sideload a través de él — las apps de fábrica no se pueden interceptar.",
  mitmProxyPortAria: 'Puerto del proxy MITM',
  packetLimit: 'Límite de paquetes por dispositivo',
  packetLimitDesc:
    'Tramas conservadas por dispositivo para la exportación PCAP. Mayor = más historial y memoria.',
  packetLimitAria: 'Límite de paquetes por dispositivo',
  maxBodySize: 'Tamaño máximo del cuerpo',
  maxBodySizeDesc:
    'Cuánto del cuerpo de cada solicitud/respuesta se conserva para verlo. Por encima del límite, se muestra una insignia "Body Truncated" (el dispositivo no se ve afectado). Se aplica solo al tráfico nuevo.',
  maxBodySizeAria: 'Tamaño máximo del cuerpo conservado en KB',
  hotspotCaptureSetup: 'Configuración de hotspot y captura',
  viewSetup: 'Ver configuración',

  // Sideload Relay section — intro bullets. The first bullet has inline markup (<span>/<code>,
  // whose #srRelayUrlWrap/#srRelayUrl are populated at runtime) so it's rendered via data-i18n-html.
  srIntro1Html: `Apunte su herramienta de sideload (VS Code con la extensión de BrightScript, Eclipse o la CLI de roku-deploy)<span id="srRelayUrlWrap" hidden> — o un navegador en <code id="srRelayUrl">http://…/</code></span> — aquí en lugar de a un solo Roku.`,
  srIntro2: 'RDS acepta el sideload una vez, luego lo instala en cada destino habilitado, inicia la Dev App y abre cada consola.',
  srIntro3: 'Los sideloads desde esta máquina proceden automáticamente.',
  srIntro4: 'Un sideload desde otro dispositivo de la LAN necesita la contraseña de dev y le pide que lo permita.',

  // ── Network Inspector — Certificate Authority card (surface the CA) ──
  caSectionTitle: 'Autoridad de certificación',
  caRowDesc: 'La autoridad de certificación local que el proxy usa para descifrar HTTPS.',
  caRowDescRemote: 'La autoridad de certificación de esta ubicación, usada por su proxy para descifrar HTTPS.',
  caViewCert: 'Ver certificado',
  caSectionDesc:
    'Network Inspector firma el HTTPS descifrado con una autoridad de certificación local. Confíe en ella o impórtela en el dispositivo para que su Dev App acepte el proxy. La clave privada nunca sale de esta máquina.',
  caSectionDescRemote:
    'Network Inspector firma el HTTPS descifrado con la autoridad de certificación de esta ubicación. Confíe en ella o impórtela en el dispositivo para que su Dev App acepte el proxy. La clave privada nunca sale de ese servidor.',
  caSubject: 'Sujeto',
  caFingerprint: 'Huella SHA-256',
  caValidity: 'Validez',
  caProxyAddress: 'Dirección del proxy',
  caValidityRange: (from: string, to: string): string => `${from} – ${to}`,
  caLoading: 'Cargando los detalles del certificado…',
  caUnavailable: 'Los detalles del certificado no están disponibles.',
  caExportAction: 'Exportar',
  exportCaPem: 'Exportar .pem',
  exportCaCrt: 'Exportar .crt',
  caExportedPem: 'CA exportada como .pem.',
  caExportedCrt: 'CA exportada como .crt.',
  caExportFailed: 'La exportación falló.',
};
