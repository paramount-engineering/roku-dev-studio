/**
 * Polish (pl) translation of the Settings window strings (General, MCP,
 * Network Inspector, timing/validation, …). Sibling of ../settings.ts — same
 * `settings` shape, keys, order, and function signatures.
 *
 * Parametrized strings are functions returning the composed text. Only literal
 * display text is translated; product/feature names and tech tokens are verbatim.
 */
import { settings as en } from '../settings.js';

export const settings = {
  // Bootstrap / fatal
  apiUnavailable: 'API ustawień niedostępne.',
  loadFailedMessage: 'Nie udało się załadować Ustawień. Zamknij to okno i otwórz Ustawienia ponownie.',

  // General section
  noFolderSet: 'Nie ustawiono folderu',
  logFilePath: (path: string): string => `Plik dziennika: ${path}`,

  // Password storage / keychain
  keychainOff: 'Przełącznik szyfrowania jest wyłączony — zapamiętane hasła są przechowywane jako zwykły tekst na dysku.',
  keychainDefaultBackend: 'Systemowy pęk kluczy',
  keychainEncrypted: (backend: string): string => `Przechowywanie: zaszyfrowane przez ${backend}.`,
  keychainUnencrypted:
    'Ostrzeżenie: przełącznik jest włączony, ale ten system używa zwykłego tekstu — hasła są zapisywane na dysku jako zwykły tekst zakodowany Base64. Użyj pęku kluczy systemu Linux (Secret Service/KWallet), aby uzyskać prawdziwe szyfrowanie.',
  keychainUnavailable:
    'Ostrzeżenie: przełącznik jest włączony, ale pęk kluczy systemu operacyjnego jest niedostępny — hasła pozostają w pamięci tylko na czas tej sesji.',
  keychainStatus: (status: string, backend: string): string =>
    `Stan przechowywania: ${status}${backend ? ` (${backend})` : ''}.`,

  // MCP Server section
  // Client row labels (product/brand names — same across locales, but sourced here so the
  // catalog is the single place UI text lives). Keys match main's McpClientId union.
  // Product names never translate: share the English map so a new client needs no locale edit.
  mcpClientLabels: en.mcpClientLabels,
  // MCP panel help blurb — contains <a>/<code>, rendered via data-i18n-html.
  mcpServerBlurbHtml: `Udostępnij Roku Dev Studio agentom SI za pomocą <a href="https://modelcontextprotocol.io" target="_blank" rel="noopener noreferrer" class="mcp-link">Model Context Protocol</a>. Przełącz klienta, aby dodać lub usunąć jego wpis serwera MCP <code class="mcp-inline-code">roku-dev-studio</code>; pozostałe wpisy pozostają nietknięte.`,
  mcpNoClients: 'Nie wykryto obsługiwanych klientów MCP w tym systemie.',
  mcpInstalled: 'Zainstalowano',
  mcpNotDetected: 'Nie wykryto',
  mcpOpenConfigTitle: (path: string): string => `Otwórz ${path}`,
  mcpOpenConfigAria: (label: string): string => `Otwórz plik konfiguracyjny MCP dla ${label}`,
  mcpInstallToEnable: (label: string): string => `Zainstaluj ${label}, aby włączyć.`,
  mcpEnableAria: (label: string): string => `Włącz MCP dla ${label}`,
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
  mcpConfigUnreadable: (path: string): string => `Nie udało się przetworzyć ${path}; plik pozostawiono bez zmian.`,
  mcpConfigWriteFailed: (path: string): string => `Nie udało się zapisać ${path}.`,
  mcpServerUnresolved: 'Nie udało się odnaleźć dołączonego serwera MCP Roku Dev Studio. Spróbuj ponownie zainstalować Roku Dev Studio.',
  mcpManualSetupButton: 'Konfiguracja ręczna',
  mcpManualTitle: 'Dodaj Roku Dev Studio do dowolnego klienta MCP',
  mcpManualAria: 'Jak ręcznie dodać Roku Dev Studio jako serwer MCP',
  mcpManualIntro: 'Dla narzędzia, którego nie ma na liście powyżej, lub gdy przełącznik nie mógł zaktualizować pliku konfiguracji. Wszystkie wartości poniżej są już wypełnione dla tej instalacji.',
  mcpManualFormHeading: 'Pola formularza',
  mcpManualFormDesc: 'W narzędziach z formularzem dodawania serwera MCP wprowadź te wartości.',
  mcpManualFieldName: 'Nazwa',
  mcpManualFieldTransport: 'Transport',
  mcpManualFieldCommand: 'Polecenie',
  mcpManualFieldArgs: 'Argumenty',
  mcpManualFieldEnv: 'Środowisko',
  mcpManualJsonHeading: 'Konfiguracja JSON',
  mcpManualJsonDesc: 'W narzędziach z plikiem konfiguracji JSON wklej ten wpis. Większość narzędzi trzyma serwery w mcpServers; narzędzia w stylu VS Code używają servers, a Zed używa context_servers.',
  mcpManualTomlHeading: 'Konfiguracja TOML',
  mcpManualTomlDesc: 'Dla plików config.toml w stylu Codex.',
  mcpManualCopyJson: 'Kopiuj JSON',
  mcpManualCopyToml: 'Kopiuj TOML',
  mcpManualCopyValue: (field: string): string => `Kopiuj ${field}`,
  mcpManualRestartNote: 'Po zapisaniu uruchom narzędzie ponownie lub odśwież jego listę serwerów MCP.',
  mcpManualFailedHint: (path: string): string => `Wklej poniższy JSON samodzielnie do ${path}, a następnie uruchom narzędzie ponownie.`,
  mcpManualUnavailable: 'Nie udało się odnaleźć dołączonego serwera MCP. Spróbuj ponownie zainstalować Roku Dev Studio.',
  mcpToggleFailedToast: (clients: string): string => `Nie udało się zaktualizować konfiguracji MCP dla ${clients}. Kliknij tutaj, aby skonfigurować ręcznie.`,
  // Agent Tool Requests row (design §13.1). The modal's own copy lives in `toolRequests`.
  toolRequestsRowTitle: 'Prośby agentów o narzędzia',
  toolRequestsRowDesc: 'Pozwól agentom AI proponować nowe narzędzia, które przyspieszyłyby lub usprawniły ich pracę. Każdą sugestię przeglądasz i decydujesz, czy utworzyć z niej zgłoszenie w GitHub.',
  toolRequestsOpenBtn: 'Zobacz prośby',
  toolRequestsOpenAria: 'Otwórz okno przeglądu próśb o narzędzia',
  toolRequestsEnableAria: 'Włącz prośby agentów o narzędzia',
  toolRequestsBadgeAria: (n: number): string => {
    const few = n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
    const phrase = n === 1 ? 'nieprzejrzana prośba o narzędzie' : few ? 'nieprzejrzane prośby o narzędzia' : 'nieprzejrzanych próśb o narzędzia';
    return `${n} ${phrase}`;
  },
  mcpToolsButton: 'Zobacz narzędzia MCP',
  mcpToolsModalTitle: 'Narzędzia MCP',
  mcpToolsModalAria: 'Narzędzia MCP udostępnione agentom AI',
  mcpToolsSummary: (tools: number, categories: number): string => `${tools} narzędzi · ${categories} kategorii`,
  mcpToolsCopyName: 'Kopiuj nazwę narzędzia',
  mcpToolsCopyExample: 'Kopiuj przykład',
  mcpToolsCopyDefinition: 'Kopiuj JSON',
  mcpToolsBadgeReadOnly: 'Tylko do odczytu',
  mcpToolsBadgeMutating: 'Zmienia stan',
  mcpToolsBadgeDestructive: 'Destrukcyjne',
  mcpToolsBadgeIdempotent: 'Idempotentne',
  mcpToolsWhenToUse: 'Kiedy używać',
  mcpToolsExample: 'Przykład',
  mcpToolsInput: 'Wejście',
  mcpToolsResponse: 'Odpowiedź',
  mcpToolsRelated: 'Powiązane narzędzia',
  mcpToolsDefinition: 'Definicja MCP',
  mcpToolsNoParams: 'Brak parametrów.',
  mcpToolsNoResponseSchema: 'Brak zadeklarowanego schematu odpowiedzi — to narzędzie zwraca nieustrukturyzowaną treść text/JSON.',
  mcpToolsPermissiveResponse: 'Zadeklarowane jako obiekt bez ograniczeń — zobacz definicję MCP poniżej.',
  mcpToolsColField: 'Pole',
  mcpToolsColType: 'Typ',
  mcpToolsColRequired: 'Wymagane',
  mcpToolsColDescription: 'Opis',
  mcpToolsOptional: 'Opcjonalne',
  mcpToolsRequiredOneOf: (names: string): string => `Wymagane — dokładnie jedno z: ${names}`,
  mcpToolCategories: {
    discovery: 'Połączenie i wykrywanie urządzeń',
    remote: 'Zdalne sterowanie i ECP',
    sideload: 'Sideload',
    telnet: 'Telnet i konsola',
    appConnector: 'App Connector i RALE',
    debugger: 'Debugger',
    networkInspector: 'Inspektor sieci',
    actionScripts: 'Skrypty akcji',
    toolRequests: 'Prośby o narzędzia',
  },
  mcpToolDescriptions: {
    probe_bridge: 'Sprawdź, czy sam Roku Dev Studio jest uruchomiony i dostępny.',
    get_skill: 'Zwróć jedną z sześciu Agent Skills — przepis dla danego obszaru (pętla pracy z urządzeniem, debugowanie, inspekcja UI, Network Inspector, Action Scripts, wydajność).',
    scan_devices: 'Wykryj urządzenia Roku w sieci lokalnej (SSDP + opcjonalne skanowanie podsieci).',
    list_devices: 'Wypisz wszystkie urządzenia, które Dev Studio już zna — połączone, wykryte lub zapamiętane.',
    connect_device: 'Otwórz lub przełącz się na kartę Dev Studio dla danego urządzenia.',
    test_connection: 'Sprawdź dostępność ECP dla jednego adresu IP urządzenia.',
    get_selected_device: 'Zwróć kartę urządzenia aktualnie aktywną w Dev Studio.',
    keypress: 'Wyślij jeden klawisz zdalny ECP (Górę / Dół / Wybierz / Ekran główny / Odtwórz / …).',
    input_text: 'Wpisz zwykły tekst w aktualnie aktywnym polu wejściowym.',
    launch_app: 'Uruchom aplikację na jej ekranie głównym.',
    deep_link: 'Uruchom aplikację od razu na konkretnej treści za pomocą głębokiego linku ECP.',
    ecp_query: 'Wykonaj tylko-do-odczytu GET ECP po informacje o urządzeniu, zainstalowane aplikacje, aktywną aplikację, stan odtwarzacza i więcej.',
    ecp_post: 'Wykonaj POST na dowolny punkt końcowy ECP (ze skutkami).',
    screenshot: 'Przechwyć aktualny ekran urządzenia, zwrócony w treści jako obraz.',
    get_app_icon: "Pobierz ikonę aplikacji.",
    device_performance_metrics: 'Dane szeregów czasowych CPU / Pamięci / Obiektów BrightScript w żądanym okresie, z legendą dekodującą.',
    sideload: 'Wgraj i zainstaluj pakiet aplikacji .zip, zastępując bieżącą Dev App.',
    delete_sideload: 'Usuń aktualnie wgraną (sideload) Dev App.',
    create_package: 'Podpisz wgraną (sideload) Dev App do pliku .pkg hasłem podpisu zapisanym w Pakowaniu aplikacji.',
    telnet_connect: 'Otwórz konsolę debugowania BrightScript (port 8085).',
    telnet_disconnect: 'Zamknij konsolę debugowania BrightScript.',
    get_telnet_log: 'Odczytaj zbuforowane linie konsoli zebrane od momentu połączenia.',
    console_monitor_findings: 'Przeanalizuj bufor konsoli w poszukiwaniu rozpoznanych problemów i awarii BrightScript.',
    app_connector_connect: 'Otwórz sesję RALE / App Connector względem działającej Dev App.',
    app_connector_disconnect: 'Zamknij sesję RALE / App Connector.',
    app_function: 'Wywołaj jedną funkcję udostępnioną przez aplikację za pomocą App Connector.',
    list_app_connector_functions: "Wypisz dostępne funkcje RALE działającej aplikacji i ich parametry.",
    rale_command: 'Wykonaj dowolną wbudowaną komendę RALE, łącznie z destrukcyjnymi operacjami na rejestrze.',
    rale_get_node_by_id: 'Odczyt tylko-do-odczytu jednego węzła SceneGraph po id.',
    query_app_ui: 'Odczytaj wyrenderowane drzewo SceneGraph (ECP /query/app-ui): typy węzłów, nazwy, tekst, granice i fokus dla aplikacji BrightScript i TypeScript, bez App Connector.',
    wait_for_app_ui: 'Poczekaj, aż aplikacja na pierwszym planie wyrenderuje swoją pierwszą scenę (odpytuje ECP /query/app-ui), aby można było śledzić uruchomienie bez zgadywania ze zrzutów ekranu.',
    debugger_attach: 'Otwórz sesję debugowania BrightScript (aplikacja musi być uruchomiona z debugowaniem).',
    debugger_status: 'Zwróć stan sesji bez blokowania.',
    debugger_set_breakpoints: 'Dodaj pułapki (breakpointy) — rejestrują się natychmiast, jeśli zatrzymano.',
    debugger_list_breakpoints: 'Wypisz śledzone pułapki i ich stan (zweryfikowany / w kolejce).',
    debugger_remove_breakpoints: 'Usuń pułapki według pliku i linii.',
    debugger_set_exception_breakpoints: 'Przerywaj tam, gdzie rzucane są wyjątki — przechwycone, nieprzechwycone lub oba (Roku OS 14.1+).',
    debugger_pause: 'Poproś o zatrzymanie działającej aplikacji.',
    debugger_continue: 'Wznów wykonywanie z zatrzymanego stanu.',
    debugger_step: 'Wykonaj krok po kroku zatrzymany wątek (over / in / out).',
    debugger_wait_for_stop: 'Blokuj do następnego zatrzymania, zwracając pełny zrzut stanu.',
    debugger_get_callstack: 'Zwróć ramki stosu wywołań dla zatrzymanego wątku.',
    debugger_get_variables: 'Zwróć zmienne w zakresie danej ramki stosu.',
    debugger_evaluate: 'Wykonaj wyrażenie BrightScript w zatrzymanej ramce (REPL).',
    debugger_detach: 'Zamknij sesję debugowania.',
    ts_debugger_attach: 'Połącz się z inspektorem Hermes (port 9999) działającej aplikacji TypeScript RSG 2.0.',
    ts_debugger_status: 'Stan sesji, powód, ramki wywołań podczas wstrzymania i ostatnia próbka sterty JS.',
    ts_debugger_evaluate: 'Wykonaj wyrażenie JavaScript w podłączonej aplikacji TypeScript.',
    ts_debugger_console: 'Dane wyjściowe console.* od podłączenia, stronicowane kursorem.',
    ts_debugger_errors: 'Nieprzechwycone wyjątki TypeScript z ramkami skompilowanego kodu.',
    ts_debugger_heap_snapshot: 'Zapisz migawkę sterty Hermes (.heapsnapshot) podłączonej aplikacji TypeScript.',
    ts_debugger_pause: 'Wstrzymaj program TypeScript.',
    ts_debugger_continue: 'Wznów wstrzymany program TypeScript.',
    ts_debugger_step: 'Wykonaj krok wstrzymanego programu TypeScript: dalej, wejdź lub wyjdź.',
    ts_debugger_wait_for_stop: 'Czekaj, aż aplikacja TypeScript się wstrzyma (pułapka, wyjątek lub pauza), a potem zwróć jej ramki wywołań.',
    ts_debugger_get_callstack: 'Ramki wywołań wstrzymanego programu TypeScript, zdekodowane do pozycji .tsx, gdy znana jest mapa źródeł.',
    ts_debugger_get_variables: 'Rozwiń zakres lub obiekt wstrzymanego programu TypeScript (CDP Runtime.getProperties).',
    ts_debugger_set_breakpoints: 'Ustaw pułapki TypeScript według pliku .tsx i linii, opcjonalnie warunkowe.',
    ts_debugger_remove_breakpoints: 'Usuń pułapki TypeScript według id.',
    ts_debugger_list_breakpoints: 'Wypisz pułapki sesji TypeScript i ustawienie pułapek na wyjątkach.',
    ts_debugger_set_exception_breakpoints: 'Wstrzymuj aplikację TypeScript na przechwyconych i/lub nieprzechwyconych wyjątkach.',
    ts_debugger_detach: 'Zamknij sesję debugowania TypeScript.',
    decode_stack_trace: 'Zmapuj ślad stosu Hermes TypeScript na wiersze .tsx za pomocą mapy źródeł projektu.',
    network_inspector_status: 'Zgłoś stan przechwytywania / MITM oraz wymagania konfiguracyjne.',
    network_inspector_list_events: 'Wypisz przechwycone zdarzenia sieciowe jako lekkie, filtrowalne podsumowania.',
    network_inspector_get_event_detail: 'Pobierz pełne nagłówki i treść jednego przechwyconego zdarzenia.',
    network_inspector_find: 'Pełnotekstowe wyszukiwanie w przechwyconych adresach URL, nagłówkach i treściach.',
    network_inspector_analyze: 'Zagreguj bufor w hotspoty i podsumowania — status, hosty, typy treści.',
    network_inspector_get_ca_info: 'Zwróć odcisk CA MITM i informacje o proxy do odszyfrowywania HTTPS.',
    list_action_types: 'Wypisz wszystkie obsługiwane typy kroków Action Script.',
    get_action_schema: 'Zwróć schemat autorski dla jednego typu kroku.',
    get_capability_bundle: 'Jeden pakiet ze wszystkimi statycznymi możliwościami — akcje, słownik, ustawienia domyślne, kontrakt autorski.',
    validate_script: 'Zweryfikuj wieloetapowy Action Script przed wysłaniem go do buildera.',
    send_script_to_builder: 'Wyślij zweryfikowany Action Script do Dev Studio Buildera do przeglądu.',
    run_action_script: 'Uruchom zweryfikowany Action Script na urządzeniu. Działa tylko, gdy opcja „Pozwól agentom AI uruchamiać Action Scripts” jest włączona.',
    get_action_script_run: 'Sprawdź postęp i wyniki uruchomienia Action Script rozpoczętego przez agenta.',
    list_tool_requests: 'Wypisz prośby o narzędzia złożone już w tej instalacji wraz z ich statusem, aby agent nigdy nie prosił o to samo ponownie.',
    request_tool: 'Zaproponuj nowe narzędzie, które przyspieszyłoby lub usprawniło pracę agenta — jako oczyszczoną lokalną prośbę, którą przeglądasz, zanim zdecydujesz, czy utworzyć z niej zgłoszenie w GitHub.',
    add_tool_request_context: 'Dodaj krótką notatkę do istniejącej prośby o narzędzie po ponownym natrafieniu na tę samą lukę.',
  },

  // Network Inspector — status line
  niStatusDisabled: 'Stan: wyłączone — zapisz po włączeniu, aby rozpocząć wykrywanie klientów hotspotu.',
  niPlatformMac: 'bridge100 w systemie macOS',
  niPlatformWin: 'wirtualna karta sieciowa w systemie Windows',
  niPlatformLinux: 'interfejs hotspotu w systemie Linux',
  niStatusEnabled: (platformHint: string): string =>
    `Stan: włączone — oczekiwanie na interfejs hotspotu (${platformHint}).`,
  niMitmSuffix: (port: number): string => `, serwer proxy MITM na porcie ${port}`,

  // Network Inspector — capture setup (BPF)
  captureAccessEnabled: 'Dostęp do przechwytywania włączony',
  setupNeeded: 'Wymagana konfiguracja',
  // Static default for the setup modal <h2>; JS replaces it with a platform-suffixed title.
  hotspotCaptureSetupModalTitle: 'Konfiguracja przechwytywania hotspotu',
  niSetupRowDescOk: 'Opcjonalne — tylko do przechwytywania DNS/SNI hotspotu. Proxy nie wymaga konfiguracji.',
  niSetupRowDescNeeds: 'Przechwytywanie hotspotu wymaga konfiguracji — otwórz, aby je włączyć. (Proxy nadal działa.)',
  niSetupPacketCapture: 'Skonfiguruj przechwytywanie pakietów',
  bpfWaitingApproval: 'Oczekiwanie na zatwierdzenie przez administratora…',
  bpfInstalled: 'Dostęp do przechwytywania pakietów zainstalowany.',
  bpfInstalledHint: 'Zainstalowano — wróć do karty Inspektor sieci.',
  bpfCancelled: 'Anulowano.',
  bpfSetupFailed: 'Konfiguracja nie powiodła się.',

  niSetupGuide: {
    titlePrefix: `Konfiguracja przechwytywania hotspotu`,
    darwin: {
      intro: `<strong>Opcjonalne — tylko dla przechwytywania hotspotu.</strong> Odszyfrowywanie ruchu Twojej wgranej Dev App działa w każdej sieci bez tej konfiguracji. Te kroki dodają przechwytywanie hotspotu dla DNS/TLS SNI z <em>całego</em> ruchu urządzenia Roku przez hotspot Udostępniania internetu na Twoim Macu (<code class="mcp-inline-code">bridge100</code>). Tylko urządzenia lokalne.`,
      enableSharing: `<strong>Włącz Udostępnianie internetu</strong> — RDS przechwytuje na <code class="mcp-inline-code">bridge100</code>, gdy tylko jest ono włączone:`,
      sharingSteps: [
        `Otwórz <strong>Ustawienia systemowe → Ogólne → Udostępnianie</strong>`,
        `Włącz <strong>Udostępnianie internetu</strong>, udostępniając <strong>przez Wi-Fi</strong>`,
        `Podłącz Roku do udostępnionej sieci Wi-Fi Maca`
      ],
      captureHead: `Dostęp do przechwytywania pakietów`,
      captureBody: `macOS tworzy <code class="mcp-inline-code">/dev/bpf*</code> z dostępem tylko dla użytkownika root. Uruchom poniższą jednorazową konfigurację, aby przywrócić dostęp utrzymujący się po ponownych uruchomieniach (wymagane hasło administratora, tak jak w przypadku ChmodBPF z Wireshark). Możesz też zainstalować <a href="https://www.wireshark.org/download.html" target="_blank" rel="noopener noreferrer" class="mcp-link">Wireshark</a> i uruchomić jego instalator ChmodBPF.`
    },
    win32: {
      intro: `<strong>Opcjonalne — tylko dla przechwytywania hotspotu.</strong> Odszyfrowywanie ruchu Twojej wgranej Dev App działa w każdej sieci bez tej konfiguracji (serwer proxy MITM obsługuje zarówno tę samą sieć Wi-Fi, jak i hotspot). Te kroki dodają przechwytywanie hotspotu dla DNS/TLS SNI z <em>całego</em> ruchu urządzenia Roku, gdy jest ono połączone przez hotspot tego komputera. Tylko urządzenia lokalne.`,
      enableHotspot: `<strong>Włącz hotspot samodzielnie (opcjonalnie)</strong> — RDS nie przełącza ustawień sieciowych Windows; to Ty masz nad tym kontrolę:`,
      hotspotSteps: [
        `Otwórz <strong>Ustawienia → Sieć i Internet → Hotspot mobilny</strong>`,
        `Włącz <strong>Hotspot mobilny</strong> (udostępnianie przez Wi-Fi)`,
        `Podłącz Roku do tego hotspotu — RDS automatycznie wykrywa wirtualną kartę sieciową`
      ],
      npcapHead: `Dostęp do przechwytywania hotspotu (Npcap)`,
      npcapBody: `Przechwytywanie hotspotu (DNS/TLS SNI z całego ruchu urządzenia Roku) wymaga sterownika <a href="https://npcap.com/" target="_blank" rel="noopener noreferrer" class="mcp-link">Npcap</a>. Jest to opcjonalne — pomiń to, a serwer proxy MITM nadal będzie rejestrować ruch Twojej wgranej Dev App.`,
      npcapSteps: [
        `Pobierz i uruchom instalator ze strony <a href="https://npcap.com/" target="_blank" rel="noopener noreferrer" class="mcp-link">npcap.com</a>`,
        `Podczas instalacji zaznacz <strong>“Install Npcap in WinPcap API-compatible Mode”</strong>`,
        `<strong>Uruchom ponownie Roku Dev Studio</strong> po instalacji, aby załadował się dołączony moduł przechwytywania`
      ],
      npcapNote: `Masz już Npcap, ale przechwytywanie nadal się nie uruchamia? Zainstaluj ponownie Roku Dev Studio, aby jego natywny moduł przechwytywania pasował do tej wersji.`
    },
    linux: {
      intro: `<strong>Opcjonalne — tylko dla przechwytywania hotspotu.</strong> Odszyfrowywanie ruchu Twojej wgranej Dev App działa w każdej sieci bez tej konfiguracji. Te kroki dodają przechwytywanie hotspotu dla DNS/TLS SNI z <em>całego</em> ruchu urządzenia Roku poprzez udostępnienie połączenia tego komputera. Tylko urządzenia lokalne.`,
      shareConnection: `<strong>Udostępnij swoje połączenie</strong>, aby ruch Roku był kierowany przez ten komputer:`,
      shareSteps: [
        `Użyj NetworkManager → <strong>“Udostępnione innym komputerom”</strong> na połączeniu Wi-Fi/Ethernet (brama <code class="mcp-inline-code">10.42.0.1</code>) lub uruchom hotspot hostapd`,
        `Podłącz Roku do tej udostępnionej sieci — RDS automatycznie wykrywa interfejs bramy`
      ],
      captureHead: `Dostęp do przechwytywania pakietów`,
      captureBody: `Linux przechwytuje za pomocą <code class="mcp-inline-code">tcpdump</code>, który wymaga uprawnień do surowych gniazd. Uruchom poniższą jednorazową konfigurację (monit administratora), aby przyznać uprawnienia <code class="mcp-inline-code">cap_net_raw</code>/<code class="mcp-inline-code">cap_net_admin</code> — lub ręcznie: <code class="mcp-inline-code">sudo setcap cap_net_raw,cap_net_admin=eip $(which tcpdump)</code>.`
    }
  },
  // Network Inspector — place selector + Remote Locations
  placeLocal: 'Lokalnie (ten komputer)',
  placeRemoteFallback: 'Zdalnie',
  niRemoteRequiresRoot:
    'Ta lokalizacja wymaga uruchomienia serwera zdalnego jako root, aby włączyć Inspektor sieci.',
  niRemoteUnsupported:
    'Ta lokalizacja nie obsługuje Inspektor sieci. Zaktualizuj ten serwer zdalny, aby uzyskać funkcje Inspektor sieci.',
  niDisabled: 'Inspektor sieci jest wyłączony.',
  niEditingRemote: 'Edytowanie ustawień lokalizacji zdalnej. Przechwytywanie działa na serwerze zdalnym.',
  niPortConflictTitle: 'Port proxy niedostępny',
  niRemoteUnavailable: 'Zdalny Inspektor sieci jest niedostępny w tej wersji.',
  niCheckingRemote: 'Sprawdzanie lokalizacji zdalnej…',
  niCouldNotReachRemote: 'Nie można połączyć się z lokalizacją zdalną.',

  // Network Inspector — save status
  niSaved: 'Ustawienia Inspektor sieci zapisane.',
  niSavedRemote: 'Zapisano w lokalizacji zdalnej.',
  niRemoteSaveFailed: 'Zapis zdalny nie powiódł się',

  // Etykiety wierszy „Czasy i sieć” (tytuł + podpowiedź dla każdego klucza czasu),
  // zlokalizowane tutaj, aby interfejs ustawień renderował je w aktywnym języku.
  // Numeryczne granice min/maks nadal pochodzą z procesu głównego przez `timingMeta`.
  timingLabels: {
    DEFAULT_RALE_PORT: { title: 'Port RALE / App Connector', hint: 'Port TCP (domyślnie 49200).' },
    SCREENSHOT_DEBOUNCE_DELAY: { title: 'Debounce zrzutu ekranu', hint: 'Opóźnienie po naciśnięciu klawisza przed automatycznym zrzutem ekranu.' },
    SCREENSHOT_AFTER_LAUNCH_DELAY: { title: 'Zrzut ekranu po uruchomieniu', hint: 'Odczekaj po uruchomieniu Dev App przed zrzutem ekranu.' },
    TELNET_TIMEOUT: { title: 'Limit czasu połączenia Telnet', hint: 'Konsola debugowania / systemowy Telnet.' },
    CONNECTION_CHECK_INTERVAL: { title: 'Sprawdzanie aktywności urządzenia', hint: 'Jak często odpytywane są połączone urządzenia: informacje o urządzeniu, stan ECP oraz to, czy Dev App jest na pierwszym planie.' },
    DEVICE_METRICS_SAMPLE_INTERVAL_MS: { title: 'Częstotliwość próbkowania', hint: 'Częstotliwość odpytywania Chanperf i liczby obiektów. Mniej = świeższe dane, większy ruch ECP; wymaga Trybu dewelopera i Control by Mobile Apps.' },
    DEVICE_METRICS_CHART_HISTORY_MS: { title: 'Czas historii wykresu', hint: 'Jak daleko wstecz sięgają wykresy CPU i System Memory' },
    TS_DEBUGGER_HEAP_POLL_MS: { title: 'Odpytywanie sterty TypeScript', hint: 'Jak często RDS odczytuje użycie sterty JS z podłączonej aplikacji TypeScript.' },
    TOAST_DISPLAY_DURATION: { title: 'Czas trwania Toast', hint: 'Widoczność powiadomień Toast o sukcesie/błędzie.' },
    STATUS_MESSAGE_DURATION: { title: 'Czas trwania komunikatu statusu', hint: 'Widoczność wiersza statusu w nagłówku.' },
  },

  // Timing bounds + validation
  timingValueFallback: 'Wartość',
  timingMustBeWholeNumber: (label: string): string => `${label} musi być liczbą całkowitą.`,
  timingMustBeAtLeast: (label: string, bound: string): string => `${label} musi wynosić co najmniej ${bound}.`,
  timingMustBeAtMost: (label: string, bound: string): string => `${label} może wynosić najwyżej ${bound}.`,
  timingMoreOutOfRange: (n: number): string => ` (jeszcze ${n} poza zakresem)`,
  timingClamped: (label: string, value: string, which: string): string =>
    `${label} dostosowano do ${value} (${which}).`,
  timingClampMinimum: 'minimum',
  timingClampMaximum: 'maksimum',

  // Save status messages
  generalSaved: 'Ustawienia ogólne zapisane.',
  actionScriptsSaved: 'Ustawienia Action Scripts zapisane.',
  devicePerfSaved: 'Ustawienia wydajności urządzenia zapisane.',
  timingSaved: 'Ustawienia czasów i sieci zapisane.',
  mcpSaved: 'Ustawienia serwera MCP zapisane.',
  rsgSaved: 'Ustawienia RSG 2.0 zapisane.',
  saveFailed: 'Zapis nie powiódł się',
  saveWriteFailedError: 'Nie udało się zapisać pliku ustawień.',
  statusDetails: 'Szczegóły',
  statusSavedWithWarnings: 'Zapisano z ostrzeżeniami.',
  statusMcpClientsNotUpdated: (labels: string[]): string => labels.length === 1 ? `Zapisano, ale nie zaktualizowano ${labels[0]}.` : `Zapisano, ale nie zaktualizowano ${labels.length} klientów MCP.`,
  statusProblemShort: 'Coś poszło nie tak.',
  statusDoneShort: 'Gotowe.',
  statusSubmitIssue: 'Zgłoś problem',
  issueTitle: (section: string, message: string): string => `[Settings] ${section}: ${message}`,
  issueErrorHeading: 'Error',
  issueSectionLabel: 'Settings section',
  issueMcpClientLabel: 'MCP client',
  mcpConfigUpdateWarning: 'Ustawienia zapisano, ale nie udało się zaktualizować tych konfiguracji klientów MCP:',

  // ── Static settings.html shell ──────────────────────────────────────────
  // Header + nav
  windowTitle: 'Ustawienia — Roku Dev Studio',
  heading: 'Ustawienia',
  navAria: 'Sekcje ustawień',
  tabGeneral: 'Ogólne',
  tabActionScripts: 'Skrypty akcji',
  tabDevicePerformance: 'Wydajność urządzenia',
  tabTiming: 'Czasy i sieć',
  tabNetworkInspector: 'Inspektor sieci',
  tabSideloadRelay: 'Sideload Relay',
  tabRsg: 'RSG 2.0',
  tabMcpServer: 'Serwer MCP',
  navBadgeBeta: 'Beta',
  // Shared across every section's save dock
  resetToDefaults: 'Przywróć domyślne',

  // General section — toggle labels, descriptions, and (screen-reader) aria labels
  language: 'Język',
  languageDesc: 'Język interfejsu aplikacji.',
  languageAria: 'Język wyświetlania',
  languageSystemDefault: (name: string): string => `Domyślny systemowy (${name})`,
  developerMode: 'Tryb dewelopera',
  developerModeDesc: 'Dodatkowe logowanie w oknie głównym (tak samo jak Plik → Tryb dewelopera).',
  developerModeAria: 'Tryb dewelopera',
  privacyMode: 'Tryb prywatności',
  privacyModeDesc: 'Maskuj adresy IP, numery seryjne, adresy MAC i ścieżki plików w interfejsie (tak samo jak Plik → Tryb prywatności).',
  privacyModeAria: 'Tryb prywatności',
  debugLogging: 'Logowanie debugowania do pliku',
  debugLogHint: 'Po włączeniu zapisuje do pliku dziennika w danych użytkownika aplikacji.',
  debugLoggingAria: 'Logowanie debugowania do pliku',
  useKeyboardRemote: 'Używaj klawiatury do pilota Roku',
  useKeyboardRemoteDesc:
    'Gdy włączone, możesz sterować Roku za pomocą klawiatury. Skróty klawiszowe są wymienione w oknie pomocy pilota.',
  useKeyboardRemoteAria: 'Pilot Roku - używaj klawiatury ',
  tryDemoAppToggleHtml: 'Pokaż Przycisk <code>Wypróbuj Aplikację Demo</code>',
  tryDemoAppToggleDesc:
    'Gdy włączone, na pasku tytułu pojawia się przycisk Wypróbuj Aplikację Demo do wgrania dołączonej aplikacji demonstracyjnej Roku Dev Studio Showcase na urządzenie.',
  tryDemoAppToggleAria: 'Pokaż przycisk wypróbuj aplikację demo',
  tryDemoAppOpenBtn: 'Otwórz Aplikację Demo',
  tryDemoAppOpenBtnAria: 'Otwórz selektor wypróbuj aplikację demo',
  // Placeholder: reuse the English Crash Reporting toggle strings until a translation exists.
  crashReportingToggle: 'Show Crash Reports',
  crashReportingToggleDesc:
    'When On, an uncaught error shows a report modal with details you can file as a GitHub issue.',
  crashReportingToggleAria: 'Show crash reports',
  autoConnect: 'Automatycznie łącz z urządzeniami',
  autoConnectDesc:
    'Gdy włączone, aplikacja automatycznie połączy się z urządzeniami, które pozostały połączone przy zamykaniu aplikacji w poprzedniej sesji.',
  autoScanGroupTitle: 'Automatyczne skanowanie',
  autoScanGroupDesc: 'Skanuj urządzenia Roku ponownie, gdy coś sprawi, że lista będzie nieaktualna.',
  autoScanListen: 'Nasłuchuj ogłoszeń urządzeń',
  autoScanListenDesc: 'Urządzenia Roku ogłaszają się w sieci lokalnej (mDNS). Nowe pojawiają się na pasku bocznym bez skanowania.',
  autoScanOnReachabilityFlip: 'Gdy połączone urządzenie przejdzie w tryb offline lub wróci',
  autoScanOnReachabilityFlipDesc: 'Restart zasilania zwykle oznacza, że zmieniła się też sieć wokół urządzenia.',
  autoScanOnSystemResume: 'Po wybudzeniu komputera z uśpienia',
  autoScanOnSystemResumeDesc: 'Urządzenia też spały, a adresy mogły się zmienić.',
  autoScanBackgroundAfter: 'Po dłuższym czasie w tle',
  autoScanBackgroundAfterDesc: 'Skanuj, gdy aplikacja wróci po ukryciu przez co najmniej tyle czasu. „Wył.” nigdy nie skanuje z tego powodu.',
  autoScanBackgroundAria: 'Skanuj po dłuższym czasie w tle',
  autoScanBgOff: 'Wył.',
  autoScanBg10: '10 min',
  autoScanBg15: '15 min',
  autoScanBg30: '30 min',
  autoScanBg1h: '1 godz.',
  autoScanBg2h: '2 godz.',
  autoScanBg3h: '3 godz.',
  autoScanBg4h: '4 godz.',
  autoScanBg5h: '5 godz.',
  autoScanOnNetworkChange: 'Gdy zmieni się sieć komputera',
  autoScanOnNetworkChangeDesc: 'Nowa sieć Wi-Fi, kabel Ethernet lub udostępnianie Internetu zmienia całą podsieć.',
  autoScanOnRemoteLocationOnline: 'Gdy zdalna lokalizacja wróci do trybu online',
  autoScanOnRemoteLocationOnlineDesc: 'Odśwież listę urządzeń tej lokalizacji, gdy tylko jej serwer znów odpowie.',
  autoScanToastOnRun: 'Pokazuj powiadomienie przy automatycznym skanowaniu',
  autoScanToastOnRunDesc: 'Podaje przyczynę na starcie skanowania oraz co się zmieniło, gdy znajdzie lub usunie urządzenia.',
  autoHideSidebar: 'Automatycznie ukrywaj pasek boczny',
  autoHideSidebarDesc:
    'Gdy włączone, pasek boczny, który prezentuje listę urządzeń, będzie automatycznie przełączany, jeśli był ukryty w poprzedniej sesji.',
  encryptPasswords: 'Szyfruj zapisane hasła za pomocą systemowego pęku kluczy',
  encryptPasswordsDesc:
    'Szyfruj zapamiętane hasło każdego urządzenia za pomocą pęku kluczy systemu operacyjnego. Gdy wyłączone, hasło jest zachowywane, ale przechowywane na dysku bez szyfrowania.',
  encryptPasswordsAria: 'Przechowuj zapisane hasła w systemowym pęku kluczy',

  // Action Scripts section
  actionScriptsBlurb:
    'Domyślny folder na zrzuty ekranu i dzienniki, gdy skrypt musi coś zapisać. Nadal możesz wybrać inny folder przy każdym uruchomieniu.',
  chooseFolder: 'Wybierz folder…',
  agentRunScriptsToggle: 'Pozwól agentom AI uruchamiać Action Scripts',
  agentRunScriptsToggleDesc: 'Pozwala agentom AI połączonym przez MCP uruchamiać Action Scripts na Twoich urządzeniach. Gdy wyłączone, mogą jedynie przesyłać skrypty do Buildera do Twojego przeglądu. Wymaga włączonego klienta MCP.',
  agentRunScriptsToggleAria: 'Pozwól agentom AI uruchamiać Action Scripts',
  agentRunScriptsMcpLink: 'Otwórz ustawienia Serwera MCP',
  rsgIntroHtml: 'Aplikacje <strong>RSG 2.0</strong> są pisane w TypeScript i debugowane przez inspektor Hermes (port 9999). TypeScript Debugger i wykresy JavaScript współdzielą to połączenie; odpytywanie sterty wyznacza jego tempo. Folder projektu urządzenia, powiązany na jego karcie Dev App, dostarcza mapy źródeł, „Przebuduj i zainstaluj” oraz narzędzia <code>rk</code> dla agentów AI.',
  rsgTsDebuggerToggle: 'Włącz TypeScript Debugger',
  rsgTsDebuggerToggleDesc: 'Podłącza się do aplikacji TypeScript na porcie 9999 dla punktów przerwania, konsoli i ewaluacji. Każde urządzenie nadal samo wybiera Automatyczne połączenie → TS.',
  rsgTsDebuggerToggleAria: 'Włącz TypeScript Debugger',
  rsgJsChartsToggle: 'Pokaż wykresy JavaScript w sekcji Wydajność urządzenia',
  rsgJsChartsToggleDesc: 'Karty Sterta JS, CPU JS i Alokacje JS dla uruchomionej aplikacji TypeScript. Wyłączenie zatrzymuje też stojące za nimi profilowanie.',
  rsgJsChartsToggleAria: 'Pokaż wykresy JavaScript w sekcji Wydajność urządzenia',
  rsgAgentRkToolsToggleHtml: 'Pozwól agentom AI używać narzędzi MCP <code>rk</code>',
  rsgAgentRkToolsToggleDescHtml: 'Agenci AI mogą uruchamiać narzędzia <code>rk</code> Roku z powiązanego projektu (build, deploy, package, perfetto) przez serwer MCP. Wymaga włączonego klienta MCP.',
  rsgAgentRkToolsToggleAria: 'Pozwól agentom AI używać narzędzi MCP rk',
  rsgProjectLinkingToggle: 'Powiązuj foldery projektów',
  rsgProjectLinkingToggleDesc: 'Zapamiętuje, który folder projektu zbudował aplikację każdego urządzenia, na potrzeby map źródeł i „Przebuduj i zainstaluj”. Wyłączenie zapomina wszystkie powiązania.',
  rsgProjectLinkingToggleAria: 'Powiązuj foldery projektów',
  rsgAutoDetectToggle: 'Wykrywaj foldery projektów automatycznie',
  rsgAutoDetectToggleDesc: 'Przy instalacji powiązuje projekt, z którego pochodzi pakiet: folder nad plikiem zip albo sąsiedni o tej samej nazwie lub tytule.',
  rsgAutoDetectToggleAria: 'Wykrywaj foldery projektów automatycznie',

  // Device Performance section
  devicePerfIntroHtml: `Obowiązuje, gdy <strong>Pokaż wydajność urządzenia</strong> jest włączone, Roku ma Tryb dewelopera, a Dev App jest na pierwszym planie. Gdy poniżej włączone jest <strong>Zapamiętaj „Pokaż wydajność urządzenia”</strong>, sekcja pilota przywraca ją dla każdego urządzenia.`,
  rememberDevicePerf: 'Zapamiętaj „Pokaż wydajność urządzenia”',
  rememberDevicePerfAria: 'Zapamiętaj pokazywanie lub ukrywanie wydajności urządzenia dla każdego urządzenia',
  // Row description — contains <strong>, rendered via data-i18n-html.
  rememberDevicePerfDescHtml: `Przywróć, czy <strong>Pokaż wydajność urządzenia</strong> było włączone dla każdego urządzenia. Wyłącz, aby zawsze zaczynać tylko od sekcji pilota, dopóki nie włączysz jej ponownie.`,

  // Network Inspector section — place selector + field labels
  location: 'Lokalizacja',
  niPlaceAria: 'Lokalizacja Inspektor sieci',
  enableNetworkInspector: 'Włącz Inspektor sieci',
  enableNetworkInspectorDesc:
    "Analizuj ruch sieciowy urządzenia. Odszyfrowuje ruch HTTPS Twojej Dev App przez lokalny serwer proxy (dowolna sieć); hotspot przechwytuje także DNS/SNI. Przechowywane tylko lokalnie.",
  mitmProxyPort: 'Port serwera proxy MITM',
  mitmProxyPortDesc:
    "Port, na którym nasłuchuje lokalny serwer proxy odszyfrowujący. Kieruj przez niego swoją wgraną Dev App — aplikacji fabrycznych nie można przechwycić.",
  mitmProxyPortAria: 'Port serwera proxy MITM',
  packetLimit: 'Limit pakietów na urządzenie',
  packetLimitDesc:
    'Ramki zachowywane na urządzenie na potrzeby eksportu PCAP. Więcej = więcej historii i pamięci.',
  packetLimitAria: 'Limit pakietów na urządzenie',
  maxBodySize: 'Maksymalny rozmiar treści',
  maxBodySizeDesc:
    'Ile z treści każdego żądania/odpowiedzi jest zachowywane do wyświetlenia. Powyżej limitu pokazuje się plakietka „Treść skrócona” (nie wpływa to na urządzenie). Dotyczy tylko nowego ruchu.',
  maxBodySizeAria: 'Maksymalny zachowywany rozmiar treści w KB',
  hotspotCaptureSetup: 'Konfiguracja hotspotu i przechwytywania',
  viewSetup: 'Pokaż konfigurację',

  // Sideload Relay section — intro bullets. The first bullet has inline markup (<span>/<code>,
  // whose #srRelayUrlWrap/#srRelayUrl are populated at runtime) so it's rendered via data-i18n-html.
  srIntro1Html: `Skieruj swoje narzędzie do wgrywania (VS Code z rozszerzeniem BrightScript, Eclipse lub CLI roku-deploy)<span id="srRelayUrlWrap" hidden> — lub przeglądarkę na <code id="srRelayUrl">http://…/</code></span> — tutaj zamiast na pojedyncze Roku.`,
  srIntro2: 'RDS akceptuje wgranie raz, a następnie instaluje je na każdym włączonym urządzeniu docelowym, uruchamia Dev App i otwiera każdą konsolę.',
  srIntro3: 'Wgrania z tego komputera przebiegają automatycznie.',
  srIntro4: 'Wgranie z innego urządzenia w sieci LAN wymaga hasła deweloperskiego i prosi o zezwolenie.',

  // ── Network Inspector — Certificate Authority card (surface the CA) ──
  caSectionTitle: 'Urząd certyfikacji',
  caRowDesc: 'Lokalny urząd certyfikacji, którego serwer proxy używa do odszyfrowywania ruchu HTTPS.',
  caRowDescRemote: 'Urząd certyfikacji tej lokalizacji, używany przez jej serwer proxy do odszyfrowywania ruchu HTTPS.',
  caViewCert: 'Pokaż certyfikat',
  caSectionDesc:
    'Network Inspector podpisuje odszyfrowany ruch HTTPS lokalnym urzędem certyfikacji. Zaufaj mu lub zaimportuj go na urządzeniu, aby Twoja Dev App akceptowała serwer proxy. Klucz prywatny nigdy nie opuszcza tego komputera.',
  caSectionDescRemote:
    'Network Inspector podpisuje odszyfrowany ruch HTTPS urzędem certyfikacji tej lokalizacji. Zaufaj mu lub zaimportuj go na urządzeniu, aby Twoja Dev App akceptowała serwer proxy. Klucz prywatny nigdy nie opuszcza tego serwera.',
  caSubject: 'Podmiot',
  caFingerprint: 'Odcisk SHA-256',
  caValidity: 'Ważność',
  caProxyAddress: 'Adres serwera proxy',
  caValidityRange: (from: string, to: string): string => `${from} – ${to}`,
  caLoading: 'Ładowanie szczegółów certyfikatu…',
  caUnavailable: 'Szczegóły certyfikatu są niedostępne.',
  caExportAction: 'Eksportuj',
  exportCaPem: 'Eksportuj .pem',
  exportCaCrt: 'Eksportuj .crt',
  caExportedPem: 'Wyeksportowano CA jako .pem.',
  caExportedCrt: 'Wyeksportowano CA jako .crt.',
  caExportFailed: 'Eksport nie powiódł się.',
};
