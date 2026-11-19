/**
 * Latin American Spanish (neutral) translation of the Debugger strings.
 * Sibling of ../debugger.ts — same `debuggerStrings` shape, keys, order, and function signatures.
 */
export const debuggerStrings = {
  // Execution controls
  attach: 'Conectar',
  detach: 'Desconectar',

  // Per-device "Enable Debugger" flag (Dev App panel + Fiddle checkbox). It is not sideload-only:
  // while on, the debugger also attaches whenever the running channel reports it is waiting for one.
  enableDebugger: 'Habilitar depurador',
  enableDebuggerTitle: 'Hacer sideload con el protocolo de depuración de BrightScript (puerto 8081) habilitado y conectar el depurador. Mientras está activado, el depurador también se conecta automáticamente cada vez que este dispositivo informa que está esperando uno.',

  // Shown (toggle disabled) when a remote-managed device's server reports `debugger: false`
  // from its /capabilities — an older or reduced-build remote server without the debug
  // protocol wired in.
  unsupportedByServerTitle: "El servidor remoto de esta ubicación no es compatible con el depurador de BrightScript.",

  // Status labels
  statusDotAria: 'Estado del depurador',
  status: {
    idle: 'No conectado',
    connecting: 'Conectando…',
    attached: 'Conectado',
    running: 'En ejecución',
    stopped: 'Detenido',
    error: 'Error',
    disconnected: 'Desconectado',
  },

  // Execution-control toolbar
  continue: 'Continuar',
  pause: 'Pausar',
  stepOver: 'Paso por encima',
  stepIn: 'Entrar',
  stepOut: 'Salir',
  // Compact labels for the Telnet sidebar toolbar
  stepOverShort: 'Encima',
  stepInShort: 'Entrar',
  stepOutShort: 'Salir',
  stop: 'Detener y salir de la app',
  waitingForStop: 'En ejecución — ponga un STOP / punto de interrupción para inspeccionar.',

  // Telnet Console debug sidebar
  panelToggle: 'Mostrar u ocultar el panel de depuración',

  // Panes
  dragToResize: 'Arrastre para cambiar el tamaño. Doble clic para restablecer.',
  callStackTitle: 'Hilos y pila de llamadas',
  variablesTitle: 'Variables',
  breakpointsTitle: 'Puntos de interrupción',
  callStackEmpty: 'Sin pila — conecte el depurador y deténgase en un punto de interrupción.',
  variablesEmpty: 'No hay variables para mostrar.',
  breakpointsEmpty: 'Sin puntos de interrupción — agregue uno, o aparecerán a medida que se encuentren / alcancen STOPs.',

  // Exception breakpoints (Roku OS 14.1+, debug protocol 3.3) — two toggles in the Breakpoints header.
  excGroupLabel: 'Puntos de interrupción de excepción',
  excCaught: 'Capturadas',
  excUncaught: 'No capturadas',
  excCaughtTitle: 'Detenerse donde se lanza una excepción, incluso si un try/catch la maneja (Roku OS 14.1+).',
  excUncaughtTitle: 'Detenerse donde se lanza una excepción que nada captura (Roku OS 14.1+).',
  excUnsupportedTitle: 'Los puntos de interrupción de excepción requieren Roku OS 14.1 o posterior (protocolo de depuración 3.3).',
  excError: (msg: string): string => `Punto de interrupción de excepción: ${msg}`,

  // Breakpoints management
  addBreakpoint: 'Agregar punto de interrupción',
  editBreakpoint: 'Editar punto de interrupción',
  removeBreakpoint: 'Quitar punto de interrupción',
  breakpointPlaceholder: 'pkg:/source/main.brs:42',
  breakpointConditionPlaceholder: 'Condición (p. ej. i = 500) — opcional',
  bpSkipHitsPlaceholder: 'Omitir pasadas',
  bpSkipHitsTitle: 'Detenerse solo después de esta cantidad de pasadas (el dispositivo omite las primeras N).',
  bpSkipHitsBadge: (n: number): string => `Se detiene después de ${n} pasada${n === 1 ? '' : 's'} (el dispositivo omite las primeras ${n})`,
  bpLogPlaceholder: 'Mensaje de registro — {m.top.id} imprime su valor y luego la app continúa',
  bpLogpoint: 'Punto de registro (imprime y luego continúa)',
  bpNeedsLine: 'Incluya un número de línea, p. ej. pkg:/source/Main.brs:42',
  bpSourceScanned: 'Instrucción STOP en el código fuente',
  bpSourceHit: 'Alcanzado en tiempo de ejecución',
  bpSourceManaged: 'Punto de interrupción que usted puso',
  bpVerified: 'Verificado por el dispositivo',
  bpInvalid: 'Rechazado por el dispositivo',
  bpConditional: 'Punto de interrupción condicional',
  bpConditionRequiresOs: 'Las condiciones de punto de interrupción requieren Roku OS 11.5 o posterior — se agregó sin condición.',
  bpQueuedUntilStop: 'Los puntos de interrupción solo se registran mientras la app está detenida — este tendrá efecto en la próxima detención.',
  bpRejected: (msg: string): string => `Punto de interrupción rechazado${msg ? `: ${msg}` : ''}`,

  // Threads
  threadPrimary: 'principal',

  // Fallback labels for an unnamed call-stack frame / thread / variable (the wire payload
  // omitted the name); the frame/thread ones are parametrized by index.
  frameN: (i: number): string => `marco ${i}`,
  threadN: (i: number): string => `hilo ${i}`,
  anonVar: '(anón.)',
  containerType: 'contenedor',

  // Watch expressions
  watchTitle: 'Inspección',
  addWatch: 'Agregar inspección',
  editWatch: 'Editar inspección',
  removeWatch: 'Quitar inspección',
  watchPlaceholder: 'Expresión (p. ej. m.top.count)',
  watchEmpty: 'Sin inspecciones — agregue una expresión para seguirla entre detenciones.',
  watchUnavailable: 'no disponible',

  // Restart / relaunch
  restart: 'Reiniciar',
  /** Shown in place of the exec cluster while NOT attached — same re-sideload as Restart. */
  relaunch: 'Volver a iniciar',
  relaunchTitle: 'Volver a hacer sideload de la última compilación de depuración con el depurador habilitado — una ejecución nueva espera en el 8081 y se conecta',
  restartTitle: 'Volver a hacer sideload con depuración y volver a conectar',
  restarting: 'Reiniciando…',
  restartNoPassword: 'Ingrese primero la contraseña de desarrollador en la pestaña Dev App y luego pulse Reiniciar.',
  errNoPreviousDebugSideload: 'No hay un sideload de depuración previo para reiniciar. Active Habilitar depurador y haga sideload primero.',
  errPreviousDebugBuildMissing: 'La compilación de depuración anterior ya no está en el disco. Haga sideload de nuevo.',

  // Runtime / compile errors
  runtimeError: (msg: string): string => `Error de ejecución${msg ? `: ${msg}` : ''}`,
  compileErrorTitle: 'Error de compilación',

  // REPL / debug console (slides up under the console output while stopped)
  replTitle: 'Consola de depuración',
  replPlaceholder: 'Evalúe BrightScript en el marco actual — p. ej. print m.top',

  // Parametrized notices
  discoveredToast: (n: number): string => `${n} punto${n === 1 ? '' : 's'} de interrupción encontrado${n === 1 ? '' : 's'} — Depurador habilitado`,
  attachFailed: (reason: string): string => `No se pudo conectar: ${reason}`,

  // Attach failure — a compact status summary (the status dot + a "Why?" button) with the
  // full remediation on demand: the dot's hover tooltip, and clicking either opens the modal.
  attachWhy: '¿Por qué?',
  attachErrorTitle: 'No se pudo conectar el depurador',

  // Runtime tabs at the top of the Console sidebar: BrightScript (8081) and, for RSG 2.0 apps, TypeScript (9999).
  runtimeBrs: 'BRS',
  runtimeTs: 'TS',
  runtimeBrsSwitch: 'Habilitar el depurador de BrightScript',
  runtimeTsSwitch: 'Habilitar el depurador de TypeScript',
  runtimeOff: 'Desactivado',
  /** Hover text for the badge + port. Trusted template rendered as markup by the instant tooltip. */
  runtimeBrsTipHtml: '<b>Depurador de BrightScript</b> · Puerto 8081<br>Protocolo de depuración de Roku<span class="rds-tip-hint">Activado: las instalaciones lo habilitan y se conecta en cada inicio.</span>',
  runtimeTsTipHtml: '<b>Depurador de TypeScript</b> · Puerto 9999<br>Inspector de Hermes de la app RSG 2.0<span class="rds-tip-hint">Activado: las instalaciones lo esperan y se conecta en cada inicio.</span>',
  runtimeBrsOffHint: 'La depuración de BrightScript está desactivada para este dispositivo. Actívela para instalar con el protocolo de depuración (8081) habilitado y conectar automáticamente en cada inicio — el mismo control que Dev App → Conexión automática → BRS.',
  runtimeTsOffHint: 'La depuración de TypeScript está desactivada. Actívela para instalar con la espera del inspector (9999) y conectar en cada inicio — el mismo control que Dev App → Conexión automática → TS.',
  runtimeTsMasterOffHint: 'El depurador de TypeScript está desactivado en Configuración → RSG 2.0 → Habilitar el depurador de TypeScript.',
  tsExceptionPaused: (message: string): string => `En pausa por una excepción no capturada: ${message}`,
  replPlaceholderTs: 'Evalúe JavaScript en la app (ámbito global) — p. ej. showcase.state()',
  tsPausedAlert: (device: string, loc: string): string => `${device} — TypeScript en pausa${loc ? ` en ${loc}` : ''}`,

  // Cross-tab stop alerts (a device halts while you're on another tab / section).
  stoppedAlert: (device: string, loc: string): string => `${device} se detuvo${loc ? ` en ${loc}` : ''}`,
  stoppedAlertError: (device: string, loc: string): string => `${device} — error de ejecución${loc ? ` en ${loc}` : ''}`,
  stoppedTabTooltip: (loc: string): string => `⏸ Detenido${loc ? ` en ${loc}` : ''}`,
} as const;
