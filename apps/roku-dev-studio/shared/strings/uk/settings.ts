/**
 * Ukrainian (uk) translation of the Settings window strings (General, MCP,
 * Network Inspector, timing/validation, …). Sibling of ../settings.ts — same
 * `settings` shape, keys, order, and function signatures.
 *
 * Parametrized strings are functions returning the composed text. Only literal
 * display text is translated; product/feature names and tech tokens are verbatim.
 */
import { settings as en } from '../settings.js';

export const settings = {
  // Bootstrap / fatal
  apiUnavailable: 'API налаштувань недоступний.',
  loadFailedMessage: 'Не вдалося завантажити налаштування. Закрийте це вікно та відкрийте Налаштування знову.',

  // General section
  noFolderSet: 'Папку не встановлено',
  logFilePath: (path: string): string => `Файл журналу: ${path}`,

  // Password storage / keychain
  keychainOff: 'Перемикач шифрування вимкнено — збережені паролі зберігаються як відкритий текст на диску.',
  keychainDefaultBackend: 'Системне сховище ключів',
  keychainEncrypted: (backend: string): string => `Сховище: зашифровано за допомогою ${backend}.`,
  keychainUnencrypted:
    'Попередження: перемикач увімкнено, але ця система використовує звичайний текст — паролі зберігаються як відкритий текст у кодуванні Base64 на диску. Використовуйте сховище ключів Linux (Secret Service/KWallet) для справжнього шифрування.',
  keychainUnavailable:
    'Попередження: перемикач увімкнено, але сховище ключів ОС недоступне — паролі зберігаються в пам’яті лише для цієї сесії.',
  keychainStatus: (status: string, backend: string): string =>
    `Стан сховища: ${status}${backend ? ` (${backend})` : ''}.`,

  // MCP Server section
  // Client row labels (product/brand names — same across locales, but sourced here so the
  // catalog is the single place UI text lives). Keys match main's McpClientId union.
  // Product names never translate: share the English map so a new client needs no locale edit.
  mcpClientLabels: en.mcpClientLabels,
  // MCP panel help blurb — contains <a>/<code>, rendered via data-i18n-html.
  mcpServerBlurbHtml: `Надайте ШІ-агентам доступ до Roku Dev Studio через <a href="https://modelcontextprotocol.io" target="_blank" rel="noopener noreferrer" class="mcp-link">Model Context Protocol</a>. Перемкніть клієнта, щоб додати або вилучити його запис MCP-сервера <code class="mcp-inline-code">roku-dev-studio</code>; інші записи залишаються незмінними.`,
  mcpNoClients: 'У цій системі не виявлено підтримуваних клієнтів MCP.',
  mcpInstalled: 'Встановлено',
  mcpNotDetected: 'Не виявлено',
  mcpOpenConfigTitle: (path: string): string => `Відкрити ${path}`,
  mcpOpenConfigAria: (label: string): string => `Відкрити файл конфігурації MCP для ${label}`,
  mcpInstallToEnable: (label: string): string => `Встановіть ${label}, щоб увімкнути.`,
  mcpEnableAria: (label: string): string => `Увімкнути MCP для ${label}`,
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
  mcpConfigUnreadable: (path: string): string => `Не вдалося розібрати ${path}; файл залишено без змін.`,
  mcpConfigWriteFailed: (path: string): string => `Не вдалося записати ${path}.`,
  mcpServerUnresolved: 'Не вдалося знайти вбудований сервер MCP Roku Dev Studio. Спробуйте перевстановити Roku Dev Studio.',
  mcpManualSetupButton: 'Налаштувати вручну',
  mcpManualTitle: 'Додати Roku Dev Studio до будь-якого клієнта MCP',
  mcpManualAria: 'Як додати Roku Dev Studio як сервер MCP вручну',
  mcpManualIntro: 'Для інструмента, якого немає в списку вище, або коли перемикач не зміг оновити файл конфігурації. Усі значення нижче вже заповнені для цієї інсталяції.',
  mcpManualFormHeading: 'Поля форми',
  mcpManualFormDesc: 'Для інструментів із формою додавання сервера MCP введіть ці значення.',
  mcpManualFieldName: 'Назва',
  mcpManualFieldTransport: 'Транспорт',
  mcpManualFieldCommand: 'Команда',
  mcpManualFieldArgs: 'Аргументи',
  mcpManualFieldEnv: 'Середовище',
  mcpManualJsonHeading: 'Конфігурація JSON',
  mcpManualJsonDesc: 'Для інструментів із файлом конфігурації JSON вставте цей запис. Більшість інструментів зберігає сервери в mcpServers; інструменти на кшталт VS Code використовують servers, а Zed — context_servers.',
  mcpManualTomlHeading: 'Конфігурація TOML',
  mcpManualTomlDesc: 'Для файлів config.toml на кшталт Codex.',
  mcpManualCopyJson: 'Копіювати JSON',
  mcpManualCopyToml: 'Копіювати TOML',
  mcpManualCopyValue: (field: string): string => `Копіювати ${field}`,
  mcpManualRestartNote: 'Після збереження перезапустіть інструмент або оновіть його список серверів MCP.',
  mcpManualFailedHint: (path: string): string => `Вставте наведений нижче JSON у ${path} самостійно, а потім перезапустіть інструмент.`,
  mcpManualUnavailable: 'Не вдалося знайти вбудований сервер MCP. Спробуйте перевстановити Roku Dev Studio.',
  mcpToggleFailedToast: (clients: string): string => `Не вдалося оновити конфігурацію MCP для ${clients}. Натисніть тут, щоб налаштувати вручну.`,
  // Agent Tool Requests row (design §13.1). The modal's own copy lives in `toolRequests`.
  toolRequestsRowTitle: 'Запити інструментів від агентів',
  toolRequestsRowDesc: 'Дозвольте ШІ-агентам пропонувати нові інструменти, які зробили б їхню роботу швидшою чи ефективнішою. Ви переглядаєте кожну пропозицію та вирішуєте, чи подавати її як issue на GitHub.',
  toolRequestsOpenBtn: 'Переглянути запити',
  toolRequestsOpenAria: 'Відкрити вікно перегляду запитів інструментів',
  toolRequestsEnableAria: 'Увімкнути запити інструментів від агентів',
  toolRequestsBadgeAria: (n: number): string => {
    const mod10 = n % 10;
    const mod100 = n % 100;
    const phrase =
      mod10 === 1 && mod100 !== 11
        ? 'непереглянутий запит інструмента'
        : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
          ? 'непереглянуті запити інструментів'
          : 'непереглянутих запитів інструментів';
    return `${n} ${phrase}`;
  },
  mcpToolsButton: 'Переглянути інструменти MCP',
  mcpToolsModalTitle: 'Інструменти MCP',
  mcpToolsModalAria: 'Інструменти MCP, доступні AI-агентам',
  mcpToolsSummary: (tools: number, categories: number): string => `${tools} інструментів · ${categories} категорій`,
  mcpToolsCopyName: 'Копіювати назву інструмента',
  mcpToolsCopyExample: 'Копіювати приклад',
  mcpToolsCopyDefinition: 'Копіювати JSON',
  mcpToolsBadgeReadOnly: 'Лише читання',
  mcpToolsBadgeMutating: 'Змінює стан',
  mcpToolsBadgeDestructive: 'Деструктивний',
  mcpToolsBadgeIdempotent: 'Ідемпотентний',
  mcpToolsWhenToUse: 'Коли використовувати',
  mcpToolsExample: 'Приклад',
  mcpToolsInput: 'Вхідні дані',
  mcpToolsResponse: 'Відповідь',
  mcpToolsRelated: 'Пов’язані інструменти',
  mcpToolsDefinition: 'Визначення MCP',
  mcpToolsNoParams: 'Без параметрів.',
  mcpToolsNoResponseSchema: 'Схему відповіді не оголошено — цей інструмент повертає неструктурований вміст text/JSON.',
  mcpToolsPermissiveResponse: 'Оголошено як довільний об’єкт — див. визначення MCP нижче.',
  mcpToolsColField: 'Поле',
  mcpToolsColType: 'Тип',
  mcpToolsColRequired: 'Обов’язково',
  mcpToolsColDescription: 'Опис',
  mcpToolsOptional: 'Необов’язково',
  mcpToolsRequiredOneOf: (names: string): string => `Обов’язково — рівно один із: ${names}`,
  mcpToolCategories: {
    discovery: 'Підключення та виявлення пристроїв',
    remote: 'Дистанційне керування та ECP',
    sideload: 'Сайдлоуд',
    telnet: 'Telnet і консоль',
    appConnector: 'App Connector і RALE',
    debugger: 'Дебагер',
    networkInspector: 'Інспектор мережі',
    actionScripts: 'Скрипти дій',
    toolRequests: 'Запити інструментів',
  },
  mcpToolDescriptions: {
    probe_bridge: 'Перевірити, чи запущений і доступний сам Roku Dev Studio.',
    get_skill: 'Повернути одну з шести Agent Skills — рецепт для певної ділянки (цикл роботи з пристроєм, налагодження, інспекція UI, Network Inspector, Action Scripts, продуктивність).',
    scan_devices: 'Виявити пристрої Roku в локальній мережі (SSDP + опційне сканування підмережі).',
    list_devices: 'Перелічити всі пристрої, які Dev Studio вже знає — підключені, виявлені або збережені.',
    connect_device: 'Відкрити або сфокусувати вкладку Dev Studio для заданого пристрою.',
    test_connection: 'Перевірити доступність ECP за IP-адресою одного пристрою.',
    get_selected_device: 'Повернути вкладку пристрою, яка наразі активна в Dev Studio.',
    keypress: 'Надіслати одну клавішу дистанційного керування ECP (Вгору / Вниз / Вибрати / Головна / Відтворити / …).',
    input_text: 'Ввести буквальний текст у поточне активне поле введення.',
    launch_app: 'Запустити застосунок на його головний екран.',
    deep_link: 'Запустити застосунок одразу на конкретний контент через глибоке посилання ECP.',
    ecp_query: 'Виконати read-only ECP GET для інформації про пристрій, встановлених додатків, активного додатка, стану плеєра тощо.',
    ecp_post: 'Виконати POST на довільний ECP-ендпоінт (зі побічними ефектами).',
    screenshot: 'Зробити знімок поточного екрана пристрою, повернутий одразу як зображення.',
    get_app_icon: "Отримати іконку застосунку.",
    device_performance_metrics: 'Дані часових рядів ЦП / Пам’яті / Об’єктів BrightScript за запитаний період, з легендою розшифрування.',
    sideload: 'Завантажити та встановити .zip-пакет застосунку, замінивши поточний Dev App.',
    delete_sideload: 'Видалити наразі сайдлоуднутий Dev App.',
    create_package: 'Підписати сайдлоуднутий Dev App у .pkg паролем підпису, збереженим у Пакувальнику застосунків.',
    telnet_connect: 'Відкрити консоль налагодження BrightScript (порт 8085).',
    telnet_disconnect: 'Закрити консоль налагодження BrightScript.',
    get_telnet_log: 'Прочитати буферизовані рядки консолі, накопичені з моменту підключення.',
    console_monitor_findings: 'Проаналізувати буфер консолі на розпізнані проблеми та збої BrightScript.',
    app_connector_connect: 'Відкрити сесію RALE / App Connector до запущеного Dev App.',
    app_connector_disconnect: 'Закрити сесію RALE / App Connector.',
    app_function: 'Викликати одну функцію, яку надає застосунок, через App Connector.',
    list_app_connector_functions: "Перелічити доступні функції RALE запущеного застосунку та їх параметри.",
    rale_command: 'Виконати будь-яку вбудовану команду RALE, включно з деструктивними операціями реєстру.',
    rale_get_node_by_id: 'Read-only отримання одного вузла SceneGraph за id.',
    query_app_ui: 'Прочитати відрендерене дерево SceneGraph (ECP /query/app-ui): типи вузлів, назви, текст, межі та фокус для застосунків BrightScript і TypeScript, без App Connector.',
    wait_for_app_ui: 'Зачекати, доки застосунок на передньому плані відрендерить свою першу сцену (опитує ECP /query/app-ui), щоб за запуском можна було стежити, не вгадуючи зі знімків екрана.',
    debugger_attach: 'Відкрити сесію налагодження BrightScript (застосунок має бути запущений із налагодженням).',
    debugger_status: 'Повернути стан сесії без блокування.',
    debugger_set_breakpoints: 'Додати точки зупину — реєструються негайно, якщо зупинено.',
    debugger_list_breakpoints: 'Перелічити відстежувані точки зупину та їх стан (підтверджено / у черзі).',
    debugger_remove_breakpoints: 'Видалити точки зупину за файлом і рядком.',
    debugger_set_exception_breakpoints: 'Зупинятися там, де виникають винятки — перехоплені, неперехоплені або обидва типи (Roku OS 14.1+).',
    debugger_pause: 'Запросити зупинку запущеного застосунку.',
    debugger_continue: 'Продовжити виконання зі зупиненого стану.',
    debugger_step: 'Покроково виконати зупинений потік (over / in / out).',
    debugger_wait_for_stop: 'Блокувати до наступної зупинки, повертаючи повний знімок стану.',
    debugger_get_callstack: 'Повернути кадри стеку викликів для зупиненого потоку.',
    debugger_get_variables: 'Повернути змінні в межах кадру стеку.',
    debugger_evaluate: 'Виконати вираз BrightScript у зупиненому кадрі (REPL).',
    debugger_detach: 'Закрити сесію налагодження.',
    ts_debugger_attach: 'Підключитися до інспектора Hermes (порт 9999) запущеного застосунку RSG 2.0 на TypeScript.',
    ts_debugger_status: 'Стан сесії, причина, кадри викликів під час паузи та останній зразок купи JS.',
    ts_debugger_evaluate: 'Виконати вираз JavaScript у підключеному застосунку TypeScript.',
    ts_debugger_console: 'Вивід console.* з моменту підключення, посторінково за курсором.',
    ts_debugger_errors: 'Неперехоплені винятки TypeScript із кадрами скомпільованого коду.',
    ts_debugger_heap_snapshot: 'Зберегти знімок купи Hermes (.heapsnapshot) підключеного застосунку TypeScript.',
    ts_debugger_pause: 'Призупинити програму TypeScript.',
    ts_debugger_continue: 'Продовжити призупинену програму TypeScript.',
    ts_debugger_step: 'Покроково виконати призупинену програму TypeScript (over, in або out).',
    ts_debugger_wait_for_stop: 'Зачекати, доки застосунок TypeScript зупиниться (точка зупину, виняток або пауза), і повернути його кадри викликів.',
    ts_debugger_get_callstack: 'Кадри викликів призупиненої програми TypeScript, декодовані до позицій .tsx, коли відомий source map.',
    ts_debugger_get_variables: 'Розгорнути область видимості або об’єкт призупиненої програми TypeScript (CDP Runtime.getProperties).',
    ts_debugger_set_breakpoints: 'Установити точки зупину TypeScript за файлом .tsx і рядком, за потреби з умовою.',
    ts_debugger_remove_breakpoints: 'Видалити точки зупину TypeScript за id.',
    ts_debugger_list_breakpoints: 'Перелічити точки зупину сесії TypeScript і налаштування зупинки на винятках.',
    ts_debugger_set_exception_breakpoints: 'Призупиняти застосунок TypeScript на перехоплених та/або неперехоплених винятках.',
    ts_debugger_detach: 'Закрити сесію налагодження TypeScript.',
    decode_stack_trace: 'Зіставити трасування стека TypeScript Hermes з рядками .tsx через source map проєкту.',
    network_inspector_status: 'Повідомити стан захоплення / MITM та передумови налаштування.',
    network_inspector_list_events: 'Перелічити захоплені мережеві події як легкі, фільтровані підсумки.',
    network_inspector_get_event_detail: 'Отримати повні заголовки та тіло для однієї захопленої події.',
    network_inspector_find: 'Повнотекстовий пошук у захоплених URL, заголовках і тілах.',
    network_inspector_analyze: 'Агрегувати буфер у хотспоти та підсумки — статус, хости, типи контенту.',
    network_inspector_get_ca_info: 'Повернути відбиток CA MITM та інформацію про проксі для розшифрування HTTPS.',
    list_action_types: 'Перелічити всі підтримувані типи кроків Action Script.',
    get_action_schema: 'Повернути схему авторства для одного типу кроку.',
    get_capability_bundle: 'Єдиний пакет усіх статичних можливостей — дії, словник, шаблони, контракт авторства.',
    validate_script: 'Перевірити багатокроковий Action Script перед надсиланням у builder.',
    send_script_to_builder: 'Надіслати перевірений Action Script у Dev Studio Builder для перегляду.',
    run_action_script: 'Запустити перевірений Action Script на пристрої. Працює лише тоді, коли ввімкнено «Дозволити ШІ-агентам запускати Action Scripts».',
    get_action_script_run: 'Перевірити перебіг і результати запуску Action Script, розпочатого агентом.',
    list_tool_requests: 'Перелічити запити інструментів, уже подані в цій інсталяції, з їхнім станом, щоб агент ніколи не запитував один і той самий інструмент повторно.',
    request_tool: 'Запропонувати новий інструмент, який зробив би роботу агента швидшою чи ефективнішою, як очищений локальний запит, що ви переглядаєте, перш ніж вирішити, чи подавати його як issue на GitHub.',
    add_tool_request_context: 'Додати коротку примітку до наявного запиту інструмента після повторного зіткнення з тією самою прогалиною.',
  },

  // Network Inspector — status line
  niStatusDisabled: 'Стан: вимкнено — збережіть після ввімкнення, щоб почати відстеження клієнтів точки доступу.',
  niPlatformMac: 'bridge100 у macOS',
  niPlatformWin: 'віртуальний адаптер у Windows',
  niPlatformLinux: 'інтерфейс точки доступу в Linux',
  niStatusEnabled: (platformHint: string): string =>
    `Стан: увімкнено — очікування інтерфейсу точки доступу (${platformHint}).`,
  niMitmSuffix: (port: number): string => `, проксі MITM на порту ${port}`,

  // Network Inspector — capture setup (BPF)
  captureAccessEnabled: 'Доступ до захоплення ввімкнено',
  setupNeeded: 'Потрібне налаштування',
  // Static default for the setup modal <h2>; JS replaces it with a platform-suffixed title.
  hotspotCaptureSetupModalTitle: 'Налаштування захоплення через точку доступу',
  niSetupRowDescOk: 'Необов’язково — лише для захоплення DNS/SNI через точку доступу. Проксіювання не потребує налаштування.',
  niSetupRowDescNeeds: 'Захоплення через точку доступу потребує налаштування — відкрийте, щоб увімкнути. (Проксіювання все одно працює.)',
  niSetupPacketCapture: 'Налаштувати захоплення пакетів',
  bpfWaitingApproval: 'Очікування схвалення адміністратором…',
  bpfInstalled: 'Доступ до захоплення пакетів встановлено.',
  bpfInstalledHint: 'Встановлено — поверніться на вкладку Інспектор мережі.',
  bpfCancelled: 'Скасовано.',
  bpfSetupFailed: 'Помилка налаштування.',

  niSetupGuide: {
    titlePrefix: `Налаштування захоплення через точку доступу`,
    darwin: {
      intro: `<strong>Необов’язково — лише для захоплення через точку доступу.</strong> Розшифрування вашого завантаженого через sideload Dev App працює в будь-якій мережі без цього налаштування. Ці кроки додають захоплення DNS/TLS SNI через точку доступу з <em>усього</em> трафіку Roku за допомогою точки доступу Спільного доступу до Інтернету на вашому Mac (<code class="mcp-inline-code">bridge100</code>). Лише локальні пристрої.`,
      enableSharing: `<strong>Увімкніть Спільний доступ до Інтернету</strong> — RDS захоплює на <code class="mcp-inline-code">bridge100</code>, щойно його ввімкнено:`,
      sharingSteps: [
        `Відкрийте <strong>Системні параметри → Загальні → Спільний доступ</strong>`,
        `Увімкніть <strong>Спільний доступ до Інтернету</strong>, надаючи доступ <strong>через Wi-Fi</strong>`,
        `Підключіть Roku до спільної мережі Wi-Fi вашого Mac`
      ],
      captureHead: `Доступ до захоплення пакетів`,
      captureBody: `macOS створює <code class="mcp-inline-code">/dev/bpf*</code> з доступом лише для root. Виконайте наведене нижче одноразове налаштування, щоб відновити доступ після перезавантажень (потрібен пароль адміністратора, як у ChmodBPF від Wireshark). Або встановіть <a href="https://www.wireshark.org/download.html" target="_blank" rel="noopener noreferrer" class="mcp-link">Wireshark</a> та запустіть його інсталятор ChmodBPF.`
    },
    win32: {
      intro: `<strong>Необов’язково — лише для захоплення через точку доступу.</strong> Розшифрування вашого завантаженого через sideload Dev App працює в будь-якій мережі без цього налаштування (проксі MITM обробляє як спільний Wi-Fi, так і точку доступу). Ці кроки додають захоплення DNS/TLS SNI через точку доступу з <em>усього</em> трафіку Roku, коли він підключений через точку доступу цього ПК. Лише локальні пристрої.`,
      enableHotspot: `<strong>Увімкніть точку доступу самостійно (необов'язково)</strong> — RDS не керує мережею Windows; ви керуєте нею самі:`,
      hotspotSteps: [
        `Відкрийте <strong>Параметри → Мережа &amp; Інтернет → Мобільна точка доступу</strong>`,
        `Увімкніть <strong>Мобільну точку доступу</strong> (спільний доступ через Wi-Fi)`,
        `Підключіть Roku до цієї точки доступу — RDS автоматично виявляє віртуальний адаптер`
      ],
      npcapHead: `Доступ до захоплення через точку доступу (Npcap)`,
      npcapBody: `Захоплення через точку доступу (DNS/TLS SNI з усього трафіку Roku) потребує драйвера <a href="https://npcap.com/" target="_blank" rel="noopener noreferrer" class="mcp-link">Npcap</a>. Це необов’язково — можна обійтися без нього, і проксіювання MITM усе одно записуватиме ваш завантажений через sideload Dev App.`,
      npcapSteps: [
        `Завантажте та запустіть інсталятор з <a href="https://npcap.com/" target="_blank" rel="noopener noreferrer" class="mcp-link">npcap.com</a>`,
        `Під час встановлення увімкніть <strong>“Install Npcap in WinPcap API-compatible Mode”</strong>`,
        `<strong>Перезапустіть Roku Dev Studio</strong> після встановлення, щоб завантажився вбудований модуль захоплення`
      ],
      npcapNote: `Уже маєте Npcap, але захоплення все одно не запускається? Перевстановіть Roku Dev Studio, щоб його власний модуль захоплення відповідав цій збірці.`
    },
    linux: {
      intro: `<strong>Необов’язково — лише для захоплення через точку доступу.</strong> Розшифрування вашого завантаженого через sideload Dev App працює в будь-якій мережі без цього налаштування. Ці кроки додають захоплення DNS/TLS SNI через точку доступу з <em>усього</em> трафіку Roku шляхом надання спільного доступу до з’єднання цього комп’ютера. Лише локальні пристрої.`,
      shareConnection: `<strong>Надайте спільний доступ до з'єднання</strong>, щоб трафік Roku проходив через цей комп'ютер:`,
      shareSteps: [
        `Скористайтеся NetworkManager → <strong>“Спільний з іншими комп'ютерами”</strong> для з'єднання Wi-Fi/Ethernet (шлюз <code class="mcp-inline-code">10.42.0.1</code>) або запустіть точку доступу hostapd`,
        `Підключіть Roku до цієї спільної мережі — RDS автоматично виявляє інтерфейс шлюзу`
      ],
      captureHead: `Доступ до захоплення пакетів`,
      captureBody: `Linux захоплює за допомогою <code class="mcp-inline-code">tcpdump</code>, який потребує привілеїв raw-сокетів. Виконайте наведене нижче одноразове налаштування (запит адміністратора), щоб надати можливості <code class="mcp-inline-code">cap_net_raw</code>/<code class="mcp-inline-code">cap_net_admin</code> — або вручну: <code class="mcp-inline-code">sudo setcap cap_net_raw,cap_net_admin=eip $(which tcpdump)</code>.`
    }
  },
  // Network Inspector — place selector + Remote Locations
  placeLocal: 'Локально (цей комп’ютер)',
  placeRemoteFallback: 'Віддалено',
  niRemoteRequiresRoot:
    'Це розташування вимагає, щоб віддалений сервер працював від імені root для ввімкнення Інспектор мережі.',
  niRemoteUnsupported:
    'Це розташування не підтримує Інспектор мережі. Оновіть цей віддалений сервер для функціональності Інспектор мережі.',
  niDisabled: 'Інспектор мережі вимкнено.',
  niEditingRemote: 'Редагування налаштувань віддаленого розташування. Захоплення виконується на віддаленому сервері.',
  niPortConflictTitle: 'Порт проксі недоступний',
  niRemoteUnavailable: 'Віддалений Інспектор мережі недоступний у цій збірці.',
  niCheckingRemote: 'Перевірка віддаленого розташування…',
  niCouldNotReachRemote: 'Не вдалося зв’язатися з віддаленим розташуванням.',

  // Network Inspector — save status
  niSaved: 'Налаштування Інспектор мережі збережено.',
  niSavedRemote: 'Збережено у віддаленому розташуванні.',
  niRemoteSaveFailed: 'Не вдалося зберегти на віддаленому сервері',

  // Timing & Network row labels (title + hint per timing key), локалізовані тут, щоб
  // UI налаштувань відображав їх активною мовою. Числові межі min/max все ще надходять
  // з головного процесу через `timingMeta`.
  timingLabels: {
    DEFAULT_RALE_PORT: { title: 'RALE / App Connector Port', hint: 'TCP Port (за замовчуванням 49200).' },
    SCREENSHOT_DEBOUNCE_DELAY: { title: 'Дебаунс знімка екрана', hint: 'Затримка після натискання клавіші перед авто-знімком екрана.' },
    SCREENSHOT_AFTER_LAUNCH_DELAY: { title: 'Знімок екрана після запуску', hint: 'Очікування після запуску Dev App перед знімком екрана.' },
    TELNET_TIMEOUT: { title: 'Тайм-аут підключення Telnet', hint: 'Консоль налагодження / системний Telnet.' },
    CONNECTION_CHECK_INTERVAL: { title: 'Перевірка активності пристрою', hint: 'Як часто опитуються підключені пристрої: інформація про пристрій, стан ECP і чи Dev App на передньому плані.' },
    DEVICE_METRICS_SAMPLE_INTERVAL_MS: { title: 'Частота дискретизації', hint: 'Частота опитування Chanperf + кількості об’єктів. Менше = свіжіші дані, більше трафіку ECP; потрібні Developer Mode і Control by Mobile Apps.' },
    DEVICE_METRICS_CHART_HISTORY_MS: { title: 'Час історії графіка', hint: 'Наскільки далеко в минуле відображають графіки CPU і System Memory' },
    TS_DEBUGGER_HEAP_POLL_MS: { title: 'Опитування купи TypeScript', hint: 'Як часто RDS зчитує використання купи JS із підключеного застосунку TypeScript.' },
    TOAST_DISPLAY_DURATION: { title: 'Тривалість toast', hint: 'Видимість toast успіху/помилки.' },
    STATUS_MESSAGE_DURATION: { title: 'Тривалість повідомлення стану', hint: 'Видимість рядка стану в заголовку.' },
  },

  // Timing bounds + validation
  timingValueFallback: 'Значення',
  timingMustBeWholeNumber: (label: string): string => `${label} має бути цілим числом.`,
  timingMustBeAtLeast: (label: string, bound: string): string => `${label} має бути не менше ${bound}.`,
  timingMustBeAtMost: (label: string, bound: string): string => `${label} має бути не більше ${bound}.`,
  timingMoreOutOfRange: (n: number): string => ` (ще ${n} поза діапазоном)`,
  timingClamped: (label: string, value: string, which: string): string =>
    `${label} скориговано до ${value} (${which}).`,
  timingClampMinimum: 'мінімум',
  timingClampMaximum: 'максимум',

  // Save status messages
  generalSaved: 'Загальні налаштування збережено.',
  actionScriptsSaved: 'Налаштування Action Scripts збережено.',
  devicePerfSaved: 'Налаштування продуктивності пристрою збережено.',
  timingSaved: 'Налаштування таймінгів і мережі збережено.',
  mcpSaved: 'Налаштування сервера MCP збережено.',
  rsgSaved: 'Налаштування RSG 2.0 збережено.',
  saveFailed: 'Не вдалося зберегти',
  saveWriteFailedError: 'Не вдалося записати файл налаштувань.',
  statusDetails: 'Деталі',
  statusSavedWithWarnings: 'Збережено з попередженнями.',
  statusMcpClientsNotUpdated: (labels: string[]): string => labels.length === 1 ? `Збережено, але ${labels[0]} не оновлено.` : `Збережено, але не оновлено ${labels.length} клієнтів MCP.`,
  statusProblemShort: 'Щось пішло не так.',
  statusDoneShort: 'Готово.',
  statusSubmitIssue: 'Повідомити про проблему',
  issueTitle: (section: string, message: string): string => `[Settings] ${section}: ${message}`,
  issueErrorHeading: 'Error',
  issueSectionLabel: 'Settings section',
  issueMcpClientLabel: 'MCP client',
  mcpConfigUpdateWarning: 'Налаштування збережено, але ці конфігурації клієнтів MCP не вдалося оновити:',

  // ── Static settings.html shell ──────────────────────────────────────────
  // Header + nav
  windowTitle: 'Налаштування — Roku Dev Studio',
  heading: 'Налаштування',
  navAria: 'Розділи налаштувань',
  tabGeneral: 'Загальні',
  tabActionScripts: 'Скрипти дій',
  tabDevicePerformance: 'Продуктивність пристрою',
  tabTiming: 'Таймінги та мережа',
  tabNetworkInspector: 'Інспектор мережі',
  tabSideloadRelay: 'Sideload Relay',
  tabRsg: 'RSG 2.0',
  tabMcpServer: 'Сервер MCP',
  navBadgeBeta: 'Бета',
  // Shared across every section's save dock
  resetToDefaults: 'Скинути до типових значень',

  // General section — toggle labels, descriptions, and (screen-reader) aria labels
  language: 'Мова',
  languageDesc: 'Мова інтерфейсу застосунку.',
  languageAria: 'Мова відображення',
  languageSystemDefault: (name: string): string => `Системна (${name})`,
  developerMode: 'Режим розробника',
  developerModeDesc: 'Додаткове журналювання в головному вікні (те саме, що Файл → Режим розробника).',
  developerModeAria: 'Режим розробника',
  privacyMode: 'Режим конфіденційності',
  privacyModeDesc: 'Маскувати IP-адреси, серійні номери, MAC-адреси та шляхи до файлів в інтерфейсі (те саме, що Файл → Режим конфіденційності).',
  privacyModeAria: 'Режим конфіденційності',
  debugLogging: 'Журналювання налагодження у файл',
  debugLogHint: 'Записує у файл журналу в даних користувача застосунку, коли ввімкнено.',
  debugLoggingAria: 'Журналювання налагодження у файл',
  useKeyboardRemote: 'Використовувати клавіатуру для пульта Roku',
  useKeyboardRemoteDesc:
    'Коли ввімкнено, ви можете використовувати клавіатуру для керування Roku. Комбінації клавіш перелічені у вікні довідки пульта.',
  useKeyboardRemoteAria: 'Пульт Roku - використовувати клавіатуру ',
  tryDemoAppToggleHtml: 'Показувати Кнопку <code>Спробувати Демо-Додаток</code>',
  tryDemoAppToggleDesc:
    'Коли увімкнено, у заголовку вікна з’являється кнопка «Спробувати демо-додаток» для завантаження вбудованого демонстраційного застосунку Roku Dev Studio Showcase на пристрій.',
  tryDemoAppToggleAria: 'Показувати кнопку спробувати демо-додаток',
  tryDemoAppOpenBtn: 'Відкрити Демо-Додаток',
  tryDemoAppOpenBtnAria: 'Відкрити вікно вибору спробувати демо-додаток',
  // Placeholder: reuse the English Crash Reporting toggle strings until a translation exists.
  crashReportingToggle: 'Show Crash Reports',
  crashReportingToggleDesc:
    'When On, an uncaught error shows a report modal with details you can file as a GitHub issue.',
  crashReportingToggleAria: 'Show crash reports',
  autoConnect: 'Автопідключення до пристроїв',
  autoConnectDesc:
    'Коли ввімкнено, застосунок автоматично підключатиметься до пристроїв, які залишалися підключеними під час закриття застосунку в попередній сесії.',
  autoScanGroupTitle: 'Автоматичне сканування',
  autoScanGroupDesc: 'Пересканувати пристрої Roku, коли щось робить список застарілим.',
  autoScanListen: 'Слухати оголошення пристроїв',
  autoScanListenDesc: 'Пристрої Roku оголошують про себе в локальній мережі (mDNS). Нові з’являються на бічній панелі без сканування.',
  autoScanOnReachabilityFlip: 'Коли підключений пристрій зникає з мережі або повертається',
  autoScanOnReachabilityFlipDesc: 'Перезапуск живлення зазвичай означає, що мережа навколо пристрою теж змінилася.',
  autoScanOnSystemResume: 'Після пробудження комп’ютера зі сну',
  autoScanOnSystemResumeDesc: 'Пристрої теж спали, а адреси могли змінитися.',
  autoScanBackgroundAfter: 'Після тривалого перебування у фоні',
  autoScanBackgroundAfterDesc: 'Сканувати, коли застосунок повертається після приховування щонайменше на цей час. «Вимк.» ніколи не сканує з цієї причини.',
  autoScanBackgroundAria: 'Сканувати після тривалого перебування у фоні',
  autoScanBgOff: 'Вимк.',
  autoScanBg10: '10 хв',
  autoScanBg15: '15 хв',
  autoScanBg30: '30 хв',
  autoScanBg1h: '1 год',
  autoScanBg2h: '2 год',
  autoScanBg3h: '3 год',
  autoScanBg4h: '4 год',
  autoScanBg5h: '5 год',
  autoScanOnNetworkChange: 'Коли змінюється мережа комп’ютера',
  autoScanOnNetworkChangeDesc: 'Нова мережа Wi-Fi, кабель Ethernet або спільний доступ до інтернету змінюють усю підмережу.',
  autoScanOnRemoteLocationOnline: 'Коли віддалена локація знову в мережі',
  autoScanOnRemoteLocationOnlineDesc: 'Оновити список пристроїв цієї локації, щойно її сервер знову відповість.',
  autoScanToastOnRun: 'Показувати сповіщення під час автоматичного сканування',
  autoScanToastOnRunDesc: 'Називає причину на початку сканування та зміни, коли знайдено або вилучено пристрої.',
  autoHideSidebar: 'Автоприховування бічної панелі',
  autoHideSidebarDesc:
    'Коли ввімкнено, бічна панель, яка відображає список пристроїв, автоматично перемкнеться, якщо її було приховано в попередній сесії.',
  encryptPasswords: 'Шифрувати збережені паролі за допомогою системного сховища ключів',
  encryptPasswordsDesc:
    'Шифрувати збережений пароль кожного пристрою через сховище ключів ОС. Коли вимкнено, він зберігається, але записується на диск без шифрування.',
  encryptPasswordsAria: 'Зберігати збережені паролі в системному сховищі ключів',

  // Action Scripts section
  actionScriptsBlurb:
    'Типова папка для знімків екрана та журналів, коли скрипту потрібно щось зберегти. Ви все одно можете вибрати іншу папку для кожного запуску.',
  chooseFolder: 'Вибрати папку…',
  agentRunScriptsToggle: 'Дозволити ШІ-агентам запускати Action Scripts',
  agentRunScriptsToggleDesc: 'Дозволяє ШІ-агентам, підключеним через MCP, запускати Action Scripts на ваших пристроях. Коли вимкнено, вони можуть лише надсилати скрипти в Builder для вашого перегляду. Потрібен увімкнений клієнт MCP.',
  agentRunScriptsToggleAria: 'Дозволити ШІ-агентам запускати Action Scripts',
  agentRunScriptsMcpLink: 'Відкрити налаштування Сервера MCP',
  rsgIntroHtml: 'Застосунки <strong>RSG 2.0</strong> пишуться на TypeScript і налагоджуються через інспектор Hermes (порт 9999). Налагоджувач TypeScript і графіки JavaScript спільно використовують це з’єднання; опитування купи задає його темп. Папка проєкту пристрою, прив’язана на його вкладці Dev App, дає source maps, «Перезібрати й установити» та інструменти <code>rk</code> для ШІ-агентів.',
  rsgTsDebuggerToggle: 'Увімкнути налагоджувач TypeScript',
  rsgTsDebuggerToggleDesc: 'Підключається до застосунків TypeScript через порт 9999 для точок зупинки, консолі та обчислення виразів. Кожен пристрій і далі сам обирає Автопідключення → TS.',
  rsgTsDebuggerToggleAria: 'Увімкнути налагоджувач TypeScript',
  rsgJsChartsToggle: 'Показувати графіки JavaScript у розділі «Продуктивність пристрою»',
  rsgJsChartsToggleDesc: 'Картки JS Heap, JS CPU та Алокації JS для запущеного застосунку TypeScript. Вимкнення також зупиняє профілювання, що стоїть за ними.',
  rsgJsChartsToggleAria: 'Показувати графіки JavaScript у розділі Продуктивність пристрою',
  rsgAgentRkToolsToggleHtml: 'Дозволити ШІ-агентам використовувати інструменти MCP <code>rk</code>',
  rsgAgentRkToolsToggleDescHtml: 'ШІ-агенти можуть запускати інструменти <code>rk</code> від Roku з прив’язаного проєкту (build, deploy, package, perfetto) через сервер MCP. Потрібен увімкнений клієнт MCP.',
  rsgAgentRkToolsToggleAria: 'Дозволити ШІ-агентам використовувати інструменти MCP rk',
  rsgProjectLinkingToggle: 'Прив’язувати папки проєктів',
  rsgProjectLinkingToggleDesc: 'Запам’ятовує, яка папка проєкту зібрала застосунок кожного пристрою, для source maps і «Перезібрати й установити». Вимкнення забуває всі прив’язки.',
  rsgProjectLinkingToggleAria: 'Прив’язувати папки проєктів',
  rsgAutoDetectToggle: 'Визначати папки проєктів автоматично',
  rsgAutoDetectToggleDesc: 'Під час установлення прив’язує проєкт, із якого створено пакет: папку над zip або сусідню з такою самою назвою чи заголовком.',
  rsgAutoDetectToggleAria: 'Визначати папки проєктів автоматично',

  // Device Performance section
  devicePerfIntroHtml: `Застосовується, коли ввімкнено <strong>Показувати продуктивність пристрою</strong>, на Roku є Режим розробника, а Dev App на передньому плані. Коли <strong>Запам’ятати «Показувати продуктивність пристрою»</strong> ввімкнено нижче, розділ пульта відновлює її для кожного пристрою.`,
  rememberDevicePerf: 'Запам’ятати «Показувати продуктивність пристрою»',
  rememberDevicePerfAria: 'Запам’ятовувати показ або приховування продуктивності для кожного пристрою',
  // Row description — contains <strong>, rendered via data-i18n-html.
  rememberDevicePerfDescHtml: `Відновлювати, чи було ввімкнено <strong>Показувати продуктивність пристрою</strong> для кожного пристрою. Вимкніть, щоб завжди починати лише з розділу пульта, доки ви знову його не ввімкнете.`,

  // Network Inspector section — place selector + field labels
  location: 'Розташування',
  niPlaceAria: 'Розташування Інспектор мережі',
  enableNetworkInspector: 'Увімкнути Інспектор мережі',
  enableNetworkInspectorDesc:
    "Перевіряйте мережевий трафік пристрою. Розшифровує HTTPS вашого Dev App через локальний проксі (будь-яка мережа); точка доступу також захоплює DNS/SNI. Зберігається лише локально.",
  mitmProxyPort: 'Порт проксі MITM',
  mitmProxyPortDesc:
    "Порт, який прослуховує локальний проксі розшифрування. Спрямуйте через нього свій завантажений через sideload Dev App — стандартні застосунки неможливо перехопити.",
  mitmProxyPortAria: 'Порт проксі MITM',
  packetLimit: 'Ліміт пакетів на пристрій',
  packetLimitDesc:
    'Кадри, що зберігаються на пристрій для експорту PCAP. Більше = більше історії та пам’яті.',
  packetLimitAria: 'Ліміт пакетів на пристрій',
  maxBodySize: 'Максимальний розмір тіла',
  maxBodySizeDesc:
    'Яка частина тіла кожного запиту/відповіді зберігається для перегляду. Понад ліміт показується позначка "Body Truncated" (пристрій не зазнає впливу). Застосовується лише до нового трафіку.',
  maxBodySizeAria: 'Максимальний розмір тіла, що зберігається, у KB',
  hotspotCaptureSetup: 'Налаштування точки доступу та захоплення',
  viewSetup: 'Переглянути налаштування',

  // Sideload Relay section — intro bullets. The first bullet has inline markup (<span>/<code>,
  // whose #srRelayUrlWrap/#srRelayUrl are populated at runtime) so it's rendered via data-i18n-html.
  srIntro1Html: `Спрямуйте свій інструмент sideload (VS Code з розширенням BrightScript, Eclipse або CLI roku-deploy)<span id="srRelayUrlWrap" hidden> — чи браузер на <code id="srRelayUrl">http://…/</code></span> — сюди замість одного Roku.`,
  srIntro2: 'RDS приймає sideload один раз, потім встановлює його на кожну ввімкнену ціль, запускає Dev App і відкриває кожну консоль.',
  srIntro3: 'Sideload із цього комп’ютера виконується автоматично.',
  srIntro4: 'Sideload з іншого пристрою LAN потребує пароля розробника та просить вас це дозволити.',

  // ── Network Inspector — Certificate Authority card (surface the CA) ──
  caSectionTitle: 'Центр сертифікації',
  caRowDesc: 'Локальний центр сертифікації, який проксі використовує для розшифрування HTTPS.',
  caRowDescRemote: 'Центр сертифікації цієї локації, який її проксі використовує для розшифрування HTTPS.',
  caViewCert: 'Переглянути сертифікат',
  caSectionDesc:
    'Network Inspector підписує розшифрований HTTPS локальним центром сертифікації. Довірте або імпортуйте його на пристрої, щоб ваш Dev App приймав проксі. Приватний ключ ніколи не залишає цей комп’ютер.',
  caSectionDescRemote:
    'Network Inspector підписує розшифрований HTTPS центром сертифікації цієї локації. Довірте або імпортуйте його на пристрої, щоб ваш Dev App приймав проксі. Приватний ключ ніколи не залишає той сервер.',
  caSubject: 'Суб’єкт',
  caFingerprint: 'Відбиток SHA-256',
  caValidity: 'Термін дії',
  caProxyAddress: 'Адреса проксі',
  caValidityRange: (from: string, to: string): string => `${from} – ${to}`,
  caLoading: 'Завантаження деталей сертифіката…',
  caUnavailable: 'Деталі сертифіката недоступні.',
  caExportAction: 'Експортувати',
  exportCaPem: 'Експортувати .pem',
  exportCaCrt: 'Експортувати .crt',
  caExportedPem: 'CA експортовано як .pem.',
  caExportedCrt: 'CA експортовано як .crt.',
  caExportFailed: 'Не вдалося експортувати.',
};
