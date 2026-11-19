/**
 * Polish (pl) translation of the BrightScript Debugger strings (socket debug protocol,
 * port 8081). Sibling of ../debugger.ts — same `debuggerStrings` shape, keys, order, and
 * function signatures. Count-driven text uses the Polish 3-form plural. Only literal
 * display text is translated.
 */
export const debuggerStrings = {
  // Execution controls
  attach: 'Podłącz',
  detach: 'Odłącz',

  // Per-device "Enable Debugger" flag (Dev App panel + Fiddle checkbox). It is not sideload-only:
  // while on, the debugger also attaches whenever the running channel reports it is waiting for one.
  enableDebugger: 'Włącz Debugger',
  enableDebuggerTitle: 'Wgraj z włączonym protokołem debugowania BrightScript (port 8081) i podłącz debugger. Gdy opcja jest włączona, debugger podłącza się też automatycznie, ilekroć to urządzenie zgłosi, że na niego czeka.',

  // Shown (toggle disabled) when a remote-managed device's server reports `debugger: false`
  // from its /capabilities — an older or reduced-build remote server without the debug
  // protocol wired in.
  unsupportedByServerTitle: "Zdalny serwer tej lokalizacji nie obsługuje debuggera BrightScript.",

  // Status labels
  statusDotAria: 'Stan debuggera',
  status: {
    idle: 'Niepodłączony',
    connecting: 'Łączenie…',
    attached: 'Podłączony',
    running: 'Działa',
    stopped: 'Zatrzymany',
    error: 'Błąd',
    disconnected: 'Rozłączony',
  },

  // Execution-control toolbar
  continue: 'Kontynuuj',
  pause: 'Wstrzymaj',
  stepOver: 'Przejdź dalej',
  stepIn: 'Wejdź',
  stepOut: 'Wyjdź',
  // Compact labels for the Telnet sidebar toolbar
  stepOverShort: 'Dalej',
  stepInShort: 'Wejdź',
  stepOutShort: 'Wyjdź',
  stop: 'Zatrzymaj i zamknij aplikację',
  waitingForStop: 'Działa — ustaw STOP lub punkt przerwania, aby zbadać stan.',

  // Telnet Console debug sidebar
  panelToggle: 'Przełącz panel debugowania',

  // Panes
  dragToResize: 'Przeciągnij, aby zmienić rozmiar. Kliknij dwukrotnie, aby zresetować.',
  callStackTitle: 'Wątki i stos wywołań',
  variablesTitle: 'Zmienne',
  breakpointsTitle: 'Punkty przerwania',
  callStackEmpty: 'Brak stosu — podłącz debugger i zatrzymaj się na punkcie przerwania.',
  variablesEmpty: 'Brak zmiennych do wyświetlenia.',
  breakpointsEmpty: 'Brak punktów przerwania — dodaj jeden albo pojawią się, gdy instrukcje STOP zostaną znalezione lub trafione.',

  // Exception breakpoints (Roku OS 14.1+, debug protocol 3.3) — two toggles in the Breakpoints header.
  excGroupLabel: 'Punkty przerwania na wyjątkach',
  excCaught: 'Przechwycone',
  excUncaught: 'Nieprzechwycone',
  excCaughtTitle: 'Przerywaj tam, gdzie rzucany jest wyjątek, nawet jeśli obsługuje go try/catch (Roku OS 14.1+).',
  excUncaughtTitle: 'Przerywaj tam, gdzie rzucany jest wyjątek, którego nic nie przechwytuje (Roku OS 14.1+).',
  excUnsupportedTitle: 'Punkty przerwania na wyjątkach wymagają Roku OS 14.1 lub nowszego (protokół debugowania 3.3).',
  excError: (msg: string): string => `Punkt przerwania na wyjątku: ${msg}`,

  // Breakpoints management
  addBreakpoint: 'Dodaj punkt przerwania',
  editBreakpoint: 'Edytuj punkt przerwania',
  removeBreakpoint: 'Usuń punkt przerwania',
  breakpointPlaceholder: 'pkg:/source/main.brs:42',
  breakpointConditionPlaceholder: 'Warunek (np. i = 500) — opcjonalnie',
  bpSkipHitsPlaceholder: 'Pomiń trafienia',
  bpSkipHitsTitle: 'Przerywaj dopiero po tylu trafieniach (urządzenie pomija pierwsze N).',
  bpSkipHitsBadge: (n: number): string => `Przerywa po ${n} ${n === 1 ? 'trafieniu' : 'trafieniach'} (urządzenie pomija pierwsze ${n})`,
  bpLogPlaceholder: 'Komunikat dziennika — {m.top.id} wypisuje swoją wartość, po czym aplikacja działa dalej',
  bpLogpoint: 'Punkt logowania (wypisuje i działa dalej)',
  bpNeedsLine: 'Podaj numer wiersza, np. pkg:/source/Main.brs:42',
  bpSourceScanned: 'Instrukcja STOP w kodzie źródłowym',
  bpSourceHit: 'Trafiony w czasie działania',
  bpSourceManaged: 'Ustawiony przez Ciebie punkt przerwania',
  bpVerified: 'Zweryfikowany przez urządzenie',
  bpInvalid: 'Odrzucony przez urządzenie',
  bpConditional: 'Warunkowy punkt przerwania',
  bpConditionRequiresOs: 'Warunki punktów przerwania wymagają Roku OS 11.5 lub nowszego — dodano bez warunku.',
  bpQueuedUntilStop: 'Punkty przerwania rejestrują się tylko wtedy, gdy aplikacja jest zatrzymana — ten zadziała przy następnym zatrzymaniu.',
  bpRejected: (msg: string): string => `Punkt przerwania odrzucony${msg ? `: ${msg}` : ''}`,

  // Threads
  threadPrimary: 'główny',

  // Fallback labels for an unnamed call-stack frame / thread / variable (the wire payload
  // omitted the name); the frame/thread ones are parametrized by index.
  frameN: (i: number): string => `ramka ${i}`,
  threadN: (i: number): string => `wątek ${i}`,
  anonVar: '(anonimowa)',
  containerType: 'kontener',

  // Watch expressions
  watchTitle: 'Obserwowane',
  addWatch: 'Dodaj obserwowane',
  editWatch: 'Edytuj obserwowane',
  removeWatch: 'Usuń obserwowane',
  watchPlaceholder: 'Wyrażenie (np. m.top.count)',
  watchEmpty: 'Brak obserwowanych — dodaj wyrażenie, aby śledzić je między zatrzymaniami.',
  watchUnavailable: 'niedostępne',

  // Restart / relaunch
  restart: 'Uruchom ponownie',
  /** Shown in place of the exec cluster while NOT attached — same re-sideload as Restart. */
  relaunch: 'Uruchom od nowa',
  relaunchTitle: 'Wgraj ponownie ostatnią kompilację debugowania z włączonym debuggerem — nowe uruchomienie czeka na porcie 8081 i podłącza debugger',
  restartTitle: 'Wgraj ponownie z debugowaniem i podłącz debugger ponownie',
  restarting: 'Ponowne uruchamianie…',
  restartNoPassword: 'Najpierw wprowadź hasło programisty na karcie Dev App, a potem uruchom ponownie.',
  errNoPreviousDebugSideload: 'Brak poprzedniego wgrania z debugowaniem do ponownego uruchomienia. Zaznacz „Włącz Debugger” i najpierw wgraj aplikację.',
  errPreviousDebugBuildMissing: 'Poprzedniej kompilacji debugowania nie ma już na dysku. Wgraj aplikację ponownie.',

  // Runtime / compile errors
  runtimeError: (msg: string): string => `Błąd wykonania${msg ? `: ${msg}` : ''}`,
  compileErrorTitle: 'Błąd kompilacji',

  // REPL / debug console (slides up under the console output while stopped)
  replTitle: 'Konsola debugowania',
  replPlaceholder: 'Oblicz wyrażenie BrightScript w bieżącej ramce — np. print m.top',

  // Parametrized notices
  discoveredToast: (n: number): string => `Znaleziono ${n} ${n === 1 ? 'punkt przerwania' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'punkty przerwania' : 'punktów przerwania'} — Debugger włączony`,
  attachFailed: (reason: string): string => `Nie udało się podłączyć: ${reason}`,

  // Attach failure — a compact status summary (the status dot + a "Why?" button) with the
  // full remediation on demand: the dot's hover tooltip, and clicking either opens the modal.
  attachWhy: 'Dlaczego?',
  attachErrorTitle: 'Podłączenie debuggera nie powiodło się',

  // Runtime tabs at the top of the Console sidebar: BrightScript (8081) and, for RSG 2.0 apps, TypeScript (9999).
  runtimeBrs: 'BRS',
  runtimeTs: 'TS',
  runtimeBrsSwitch: 'Włącz BrightScript Debugger',
  runtimeTsSwitch: 'Włącz TypeScript Debugger',
  runtimeOff: 'Wył.',
  /** Hover text for the badge + port. Trusted template rendered as markup by the instant tooltip. */
  runtimeBrsTipHtml: '<b>BrightScript Debugger</b> · Port 8081<br>Roku Debug Protocol<span class="rds-tip-hint">Wł.: instalacje włączają go i podłączają przy każdym uruchomieniu.</span>',
  runtimeTsTipHtml: '<b>TypeScript Debugger</b> · Port 9999<br>Inspektor Hermes aplikacji RSG 2.0<span class="rds-tip-hint">Wł.: instalacje czekają na niego i podłączają przy każdym uruchomieniu.</span>',
  runtimeBrsOffHint: 'Debugowanie BrightScript jest wyłączone dla tego urządzenia. Włącz je, aby instalować z włączonym protokołem debugowania (8081) i podłączać automatycznie przy każdym uruchomieniu — to samo ustawienie co Dev App → Automatyczne połączenie → BRS.',
  runtimeTsOffHint: 'Debugowanie TypeScript jest wyłączone. Włącz je, aby instalować z oczekiwaniem na inspektor (9999) i podłączać przy każdym uruchomieniu — to samo ustawienie co Dev App → Automatyczne połączenie → TS.',
  runtimeTsMasterOffHint: 'TypeScript Debugger jest wyłączony w sekcji Ustawienia → RSG 2.0 → Włącz TypeScript Debugger.',
  tsExceptionPaused: (message: string): string => `Wstrzymano na nieprzechwyconym wyjątku: ${message}`,
  replPlaceholderTs: 'Oblicz wyrażenie JavaScript w aplikacji (zakres globalny) — np. showcase.state()',
  tsPausedAlert: (device: string, loc: string): string => `${device} — TypeScript wstrzymany${loc ? ` w ${loc}` : ''}`,

  // Cross-tab stop alerts (a device halts while you're on another tab / section).
  stoppedAlert: (device: string, loc: string): string => `${device} zatrzymano${loc ? ` w ${loc}` : ''}`,
  stoppedAlertError: (device: string, loc: string): string => `${device} — błąd wykonania${loc ? ` w ${loc}` : ''}`,
  stoppedTabTooltip: (loc: string): string => `⏸ Zatrzymano${loc ? ` w ${loc}` : ''}`,
} as const;
