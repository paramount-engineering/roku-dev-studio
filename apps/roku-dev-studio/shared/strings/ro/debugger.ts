/** Romanian (ro) translation of the Debugger strings. Sibling of ../debugger.ts — same
 *  `debuggerStrings` shape, keys, order and function signatures; only literal display text is translated. */
export const debuggerStrings = {
  // Execution controls
  attach: 'Atașează',
  detach: 'Detașează',

  // Per-device "Enable Debugger" flag (Dev App panel + Fiddle checkbox). It is not sideload-only:
  // while on, the debugger also attaches whenever the running channel reports it is waiting for one.
  enableDebugger: 'Activează depanatorul',
  enableDebuggerTitle: 'Încarcă aplicația cu protocolul de depanare BrightScript (portul 8081) activat și atașează depanatorul. Cât timp opțiunea este pornită, depanatorul se atașează automat și ori de câte ori acest dispozitiv raportează că așteaptă unul.',

  // Shown (toggle disabled) when a remote-managed device's server reports `debugger: false`
  // from its /capabilities — an older or reduced-build remote server without the debug
  // protocol wired in.
  unsupportedByServerTitle: 'Serverul la distanță al acestei locații nu acceptă Depanatorul BrightScript.',

  // Status labels
  statusDotAria: 'Starea depanatorului',
  status: {
    idle: 'Neatașat',
    connecting: 'Se conectează…',
    attached: 'Atașat',
    running: 'În execuție',
    stopped: 'Oprit',
    error: 'Eroare',
    disconnected: 'Deconectat',
  },

  // Execution-control toolbar
  continue: 'Continuă',
  pause: 'Pauză',
  stepOver: 'Pas peste',
  stepIn: 'Pas în',
  stepOut: 'Pas afară',
  // Compact labels for the Telnet sidebar toolbar
  stepOverShort: 'Peste',
  stepInShort: 'În',
  stepOutShort: 'Afară',
  stop: 'Oprește și închide aplicația',
  waitingForStop: 'În execuție — setează un STOP / punct de întrerupere pentru a inspecta.',

  // Telnet Console debug sidebar
  panelToggle: 'Comută panoul de depanare',

  // Panes
  dragToResize: 'Trage pentru a redimensiona. Dublu-clic pentru a reseta.',
  callStackTitle: 'Fire de execuție și stiva de apeluri',
  variablesTitle: 'Variabile',
  breakpointsTitle: 'Puncte de întrerupere',
  callStackEmpty: 'Nicio stivă — atașează depanatorul și oprește execuția la un punct de întrerupere.',
  variablesEmpty: 'Nicio variabilă de afișat.',
  breakpointsEmpty: 'Niciun punct de întrerupere — adaugă unul sau vor apărea pe măsură ce instrucțiunile STOP sunt găsite / atinse.',

  // Exception breakpoints (Roku OS 14.1+, debug protocol 3.3) — two toggles in the Breakpoints header.
  excGroupLabel: 'Puncte de întrerupere la excepții',
  excCaught: 'Prinse',
  excUncaught: 'Neprinse',
  excCaughtTitle: 'Oprește acolo unde este aruncată o excepție, chiar dacă un try/catch o tratează (Roku OS 14.1+).',
  excUncaughtTitle: 'Oprește acolo unde este aruncată o excepție pe care nimic nu o prinde (Roku OS 14.1+).',
  excUnsupportedTitle: 'Punctele de întrerupere la excepții necesită Roku OS 14.1 sau mai nou (protocolul de depanare 3.3).',
  excError: (msg: string): string => `Punct de întrerupere la excepție: ${msg}`,

  // Breakpoints management
  addBreakpoint: 'Adaugă punct de întrerupere',
  editBreakpoint: 'Editează punctul de întrerupere',
  removeBreakpoint: 'Elimină punctul de întrerupere',
  breakpointPlaceholder: 'pkg:/source/main.brs:42',
  breakpointConditionPlaceholder: 'Condiție (ex. i = 500) — opțional',
  bpSkipHitsPlaceholder: 'Atingeri omise',
  bpSkipHitsTitle: 'Oprește doar după acest număr de atingeri (dispozitivul le omite pe primele N).',
  bpSkipHitsBadge: (n: number): string => `Se oprește după ${n} ${n === 1 ? 'atingere' : 'atingeri'} (dispozitivul omite primele ${n})`,
  bpLogPlaceholder: 'Mesaj de jurnal — {m.top.id} își afișează valoarea, apoi aplicația continuă',
  bpLogpoint: 'Logpoint (afișează, apoi continuă)',
  bpNeedsLine: 'Include un număr de linie, ex. pkg:/source/Main.brs:42',
  bpSourceScanned: 'Instrucțiune STOP în sursă',
  bpSourceHit: 'Atins la execuție',
  bpSourceManaged: 'Punct de întrerupere setat de tine',
  bpVerified: 'Verificat de dispozitiv',
  bpInvalid: 'Respins de dispozitiv',
  bpConditional: 'Punct de întrerupere condițional',
  bpConditionRequiresOs: 'Condițiile punctelor de întrerupere necesită Roku OS 11.5 sau mai nou — adăugat fără condiție.',
  bpQueuedUntilStop: 'Punctele de întrerupere se înregistrează doar cât timp aplicația este oprită — acesta va intra în vigoare la următoarea oprire.',
  bpRejected: (msg: string): string => `Punct de întrerupere respins${msg ? `: ${msg}` : ''}`,

  // Threads
  threadPrimary: 'principal',

  // Fallback labels for an unnamed call-stack frame / thread / variable (the wire payload
  // omitted the name); the frame/thread ones are parametrized by index.
  frameN: (i: number): string => `cadrul ${i}`,
  threadN: (i: number): string => `firul ${i}`,
  anonVar: '(anonim)',
  containerType: 'container',

  // Watch expressions
  watchTitle: 'Urmărire',
  addWatch: 'Adaugă urmărire',
  editWatch: 'Editează urmărirea',
  removeWatch: 'Elimină urmărirea',
  watchPlaceholder: 'Expresie (ex. m.top.count)',
  watchEmpty: 'Nicio urmărire — adaugă o expresie de urmărit de la o oprire la alta.',
  watchUnavailable: 'indisponibil',

  // Restart / relaunch
  restart: 'Repornește',
  /** Shown in place of the exec cluster while NOT attached — same re-sideload as Restart. */
  relaunch: 'Relansează',
  relaunchTitle: 'Reîncarcă ultimul build de depanare cu depanatorul activat — o rulare nouă așteaptă pe 8081 și se atașează',
  restartTitle: 'Reîncarcă cu depanare și reatașează',
  restarting: 'Se repornește…',
  restartNoPassword: 'Introdu mai întâi parola de dezvoltator în fila Dev App, apoi apasă Repornește.',
  errNoPreviousDebugSideload: 'Nicio încărcare de depanare anterioară de repornit. Pornește mai întâi „Activează depanatorul” și încarcă aplicația.',
  errPreviousDebugBuildMissing: 'Build-ul de depanare anterior nu mai există pe disc. Încarcă aplicația din nou.',

  // Runtime / compile errors
  runtimeError: (msg: string): string => `Eroare de execuție${msg ? `: ${msg}` : ''}`,
  compileErrorTitle: 'Eroare de compilare',

  // REPL / debug console (slides up under the console output while stopped)
  replTitle: 'Consolă de depanare',
  replPlaceholder: 'Evaluează BrightScript în cadrul curent — ex. print m.top',

  // Parametrized notices
  discoveredToast: (n: number): string => `${n} ${n === 1 ? 'punct de întrerupere găsit' : 'puncte de întrerupere găsite'} — depanator activat`,
  attachFailed: (reason: string): string => `Nu s-a putut atașa: ${reason}`,

  // Attach failure — a compact status summary (the status dot + a "Why?" button) with the
  // full remediation on demand: the dot's hover tooltip, and clicking either opens the modal.
  attachWhy: 'De ce?',
  attachErrorTitle: 'Atașarea depanatorului a eșuat',

  // Runtime tabs at the top of the Console sidebar: BrightScript (8081) and, for RSG 2.0 apps, TypeScript (9999).
  runtimeBrs: 'BRS',
  runtimeTs: 'TS',
  runtimeBrsSwitch: 'Activează depanatorul BrightScript',
  runtimeTsSwitch: 'Activează depanatorul TypeScript',
  runtimeOff: 'Oprit',
  /** Hover text for the badge + port. Trusted template rendered as markup by the instant tooltip. */
  runtimeBrsTipHtml: '<b>Depanator BrightScript</b> · Portul 8081<br>Protocolul de depanare Roku<span class="rds-tip-hint">Pornit: instalările îl activează și se atașează la fiecare lansare.</span>',
  runtimeTsTipHtml: '<b>Depanator TypeScript</b> · Portul 9999<br>Inspectorul Hermes al aplicației RSG 2.0<span class="rds-tip-hint">Pornit: instalările îl așteaptă și se atașează la fiecare lansare.</span>',
  runtimeBrsOffHint: 'Depanarea BrightScript este oprită pentru acest dispozitiv. Pornește-o pentru a instala cu protocolul de depanare (8081) activat și a atașa automat la fiecare lansare — același comutator ca Dev App → Conectare automată → BRS.',
  runtimeTsOffHint: 'Depanarea TypeScript este oprită. Pornește-o pentru a instala cu așteptarea inspectorului (9999) și a atașa la fiecare lansare — același comutator ca Dev App → Conectare automată → TS.',
  runtimeTsMasterOffHint: 'Depanatorul TypeScript este oprit în Setări → RSG 2.0 → Activează depanatorul TypeScript.',
  tsExceptionPaused: (message: string): string => `În pauză la o excepție neprinsă: ${message}`,
  replPlaceholderTs: 'Evaluează JavaScript în aplicație (domeniul global) — ex. showcase.state()',
  tsPausedAlert: (device: string, loc: string): string => `${device} — TypeScript în pauză${loc ? ` la ${loc}` : ''}`,

  // Cross-tab stop alerts (a device halts while you're on another tab / section).
  stoppedAlert: (device: string, loc: string): string => `${device} s-a oprit${loc ? ` la ${loc}` : ''}`,
  stoppedAlertError: (device: string, loc: string): string => `${device} — eroare de execuție${loc ? ` la ${loc}` : ''}`,
  stoppedTabTooltip: (loc: string): string => `⏸ Oprit${loc ? ` la ${loc}` : ''}`,
} as const;
