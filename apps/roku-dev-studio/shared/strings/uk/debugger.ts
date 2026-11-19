/** Debugger strings — UK catalog. Mirrors ../debugger.ts — same shape, keys, order and function signatures;
 *  only literal display text is translated. */
export const debuggerStrings = {
  // Execution controls
  attach: 'Підключити',
  detach: 'Відключити',

  // Per-device "Enable Debugger" flag (Dev App panel + Fiddle checkbox). It is not sideload-only:
  // while on, the debugger also attaches whenever the running channel reports it is waiting for one.
  enableDebugger: 'Увімкнути налагоджувач',
  enableDebuggerTitle: 'Виконати sideload з увімкненим протоколом налагодження BrightScript (порт 8081) і підключити налагоджувач. Поки ввімкнено, налагоджувач також підключається автоматично щоразу, коли цей пристрій повідомляє, що чекає на нього.',

  // Shown (toggle disabled) when a remote-managed device's server reports `debugger: false`
  // from its /capabilities — an older or reduced-build remote server without the debug
  // protocol wired in.
  unsupportedByServerTitle: 'Віддалений сервер цього розташування не підтримує налагоджувач BrightScript.',

  // Status labels
  statusDotAria: 'Стан налагоджувача',
  status: {
    idle: 'Не підключено',
    connecting: 'Підключення…',
    attached: 'Підключено',
    running: 'Виконується',
    stopped: 'Зупинено',
    error: 'Помилка',
    disconnected: 'Зʼєднання втрачено',
  },

  // Execution-control toolbar
  continue: 'Продовжити',
  pause: 'Призупинити',
  stepOver: 'Крок через',
  stepIn: 'Крок усередину',
  stepOut: 'Крок назовні',
  // Compact labels for the Telnet sidebar toolbar
  stepOverShort: 'Через',
  stepInShort: 'Усередину',
  stepOutShort: 'Назовні',
  stop: 'Зупинити й вийти із застосунку',
  waitingForStop: 'Виконується — додайте STOP або точку зупинки, щоб дослідити стан.',

  // Telnet Console debug sidebar
  panelToggle: 'Показати/сховати панель налагодження',

  // Panes
  dragToResize: 'Перетягніть, щоб змінити розмір. Подвійний клік — скинути.',
  callStackTitle: 'Потоки та стек викликів',
  variablesTitle: 'Змінні',
  breakpointsTitle: 'Точки зупинки',
  callStackEmpty: 'Стека немає — підключіться й зупиніться на точці зупинки.',
  variablesEmpty: 'Немає змінних для показу.',
  breakpointsEmpty: 'Точок зупинки немає — додайте одну, або вони зʼявляться, коли буде знайдено чи спрацює STOP.',

  // Exception breakpoints (Roku OS 14.1+, debug protocol 3.3) — two toggles in the Breakpoints header.
  excGroupLabel: 'Точки зупинки на винятках',
  excCaught: 'Перехоплені',
  excUncaught: 'Неперехоплені',
  excCaughtTitle: 'Зупинятися там, де виникає виняток, навіть якщо його обробляє try/catch (Roku OS 14.1+).',
  excUncaughtTitle: 'Зупинятися там, де виникає виняток, який ніщо не перехоплює (Roku OS 14.1+).',
  excUnsupportedTitle: 'Для точок зупинки на винятках потрібна Roku OS 14.1 або новіша (протокол налагодження 3.3).',
  excError: (msg: string): string => `Точка зупинки на винятку: ${msg}`,

  // Breakpoints management
  addBreakpoint: 'Додати точку зупинки',
  editBreakpoint: 'Редагувати точку зупинки',
  removeBreakpoint: 'Видалити точку зупинки',
  breakpointPlaceholder: 'pkg:/source/main.brs:42',
  breakpointConditionPlaceholder: 'Умова (напр. i = 500) — необовʼязково',
  bpSkipHitsPlaceholder: 'Пропустити спрацювань',
  bpSkipHitsTitle: 'Зупинятися лише після такої кількості спрацювань (пристрій пропускає перші N).',
  bpSkipHitsBadge: (n: number): string => `Зупиняється після ${n} спрацюван${n === 1 ? 'ня' : 'ь'} (пристрій пропускає перші ${n})`,
  bpLogPlaceholder: 'Повідомлення журналу — {m.top.id} виводить своє значення, після чого застосунок продовжує роботу',
  bpLogpoint: 'Точка журналювання (виводить і продовжує)',
  bpNeedsLine: 'Укажіть номер рядка, напр. pkg:/source/Main.brs:42',
  bpSourceScanned: 'Оператор STOP у вихідному коді',
  bpSourceHit: 'Спрацювала під час виконання',
  bpSourceManaged: 'Точка зупинки, яку ви встановили',
  bpVerified: 'Підтверджено пристроєм',
  bpInvalid: 'Відхилено пристроєм',
  bpConditional: 'Умовна точка зупинки',
  bpConditionRequiresOs: 'Умови точок зупинки потребують Roku OS 11.5 або новішої — додано без умови.',
  bpQueuedUntilStop: 'Точки зупинки реєструються лише тоді, коли застосунок зупинено — ця набуде чинності під час наступної зупинки.',
  bpRejected: (msg: string): string => `Точку зупинки відхилено${msg ? `: ${msg}` : ''}`,

  // Threads
  threadPrimary: 'основний',

  // Fallback labels for an unnamed call-stack frame / thread / variable (the wire payload
  // omitted the name); the frame/thread ones are parametrized by index.
  frameN: (i: number): string => `кадр ${i}`,
  threadN: (i: number): string => `потік ${i}`,
  anonVar: '(анонімна)',
  containerType: 'контейнер',

  // Watch expressions
  watchTitle: 'Спостереження',
  addWatch: 'Додати спостереження',
  editWatch: 'Редагувати спостереження',
  removeWatch: 'Видалити спостереження',
  watchPlaceholder: 'Вираз (напр. m.top.count)',
  watchEmpty: 'Спостережень немає — додайте вираз, щоб відстежувати його між зупинками.',
  watchUnavailable: 'недоступно',

  // Restart / relaunch
  restart: 'Перезапустити',
  /** Shown in place of the exec cluster while NOT attached — same re-sideload as Restart. */
  relaunch: 'Запустити знову',
  relaunchTitle: 'Повторно виконати sideload останньої налагоджувальної збірки з увімкненим налагоджувачем — новий запуск чекає на 8081 і підключається',
  restartTitle: 'Повторно виконати sideload із налагодженням і підключитися знову',
  restarting: 'Перезапуск…',
  restartNoPassword: 'Спершу введіть пароль розробника на вкладці Dev App, потім натисніть «Перезапустити».',
  errNoPreviousDebugSideload: 'Немає попереднього налагоджувального sideload для перезапуску. Спершу ввімкніть «Увімкнути налагоджувач» і виконайте sideload.',
  errPreviousDebugBuildMissing: 'Попередньої налагоджувальної збірки більше немає на диску. Виконайте sideload знову.',

  // Runtime / compile errors
  runtimeError: (msg: string): string => `Помилка виконання${msg ? `: ${msg}` : ''}`,
  compileErrorTitle: 'Помилка компіляції',

  // REPL / debug console (slides up under the console output while stopped)
  replTitle: 'Консоль налагодження',
  replPlaceholder: 'Обчислити BrightScript у поточному кадрі — напр. print m.top',

  // Parametrized notices
  discoveredToast: (n: number): string => `Знайдено ${n} ${n === 1 ? 'точку зупинки' : 'точок зупинки'} — налагоджувач увімкнено`,
  attachFailed: (reason: string): string => `Не вдалося підключитися: ${reason}`,

  // Attach failure — a compact status summary (the status dot + a "Why?" button) with the
  // full remediation on demand: the dot's hover tooltip, and clicking either opens the modal.
  attachWhy: 'Чому?',
  attachErrorTitle: 'Не вдалося підключити налагоджувач',

  // Runtime tabs at the top of the Console sidebar: BrightScript (8081) and, for RSG 2.0 apps, TypeScript (9999).
  runtimeBrs: 'BRS',
  runtimeTs: 'TS',
  runtimeBrsSwitch: 'Увімкнути налагоджувач BrightScript',
  runtimeTsSwitch: 'Увімкнути налагоджувач TypeScript',
  runtimeOff: 'Вимк.',
  /** Hover text for the badge + port. Trusted template rendered as markup by the instant tooltip. */
  runtimeBrsTipHtml: '<b>Налагоджувач BrightScript</b> · Порт 8081<br>Roku Debug Protocol<span class="rds-tip-hint">Увімкнено: встановлення вмикають його та підключаються під час кожного запуску.</span>',
  runtimeTsTipHtml: '<b>Налагоджувач TypeScript</b> · Порт 9999<br>Інспектор Hermes застосунку RSG 2.0<span class="rds-tip-hint">Увімкнено: встановлення чекають на нього та підключаються під час кожного запуску.</span>',
  runtimeBrsOffHint: 'Налагодження BrightScript для цього пристрою вимкнено. Увімкніть його, щоб установлювати з увімкненим протоколом налагодження (8081) і автоматично підключатися під час кожного запуску — той самий перемикач, що й Dev App → Автопідключення → BRS.',
  runtimeTsOffHint: 'Налагодження TypeScript вимкнено. Увімкніть його, щоб установлювати з очікуванням інспектора (9999) і підключатися під час кожного запуску — той самий перемикач, що й Dev App → Автопідключення → TS.',
  runtimeTsMasterOffHint: 'Налагоджувач TypeScript вимкнено в розділі Налаштування → RSG 2.0 → Увімкнути налагоджувач TypeScript.',
  tsExceptionPaused: (message: string): string => `Призупинено на неперехопленому винятку: ${message}`,
  replPlaceholderTs: 'Обчислити JavaScript у застосунку (глобальна область) — напр. showcase.state()',
  tsPausedAlert: (device: string, loc: string): string => `${device} — TypeScript призупинено${loc ? ` у ${loc}` : ''}`,

  // Cross-tab stop alerts (a device halts while you're on another tab / section).
  stoppedAlert: (device: string, loc: string): string => `${device} зупинено${loc ? ` у ${loc}` : ''}`,
  stoppedAlertError: (device: string, loc: string): string => `${device} — помилка виконання${loc ? ` у ${loc}` : ''}`,
  stoppedTabTooltip: (loc: string): string => `⏸ Зупинено${loc ? ` у ${loc}` : ''}`,
} as const;
