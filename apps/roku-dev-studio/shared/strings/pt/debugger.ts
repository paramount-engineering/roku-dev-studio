/** Debugger strings — PT catalog. Mirrors ../debugger.ts: same keys, order, nesting and function signatures. */
export const debuggerStrings = {
  // Execution controls
  attach: 'Anexar',
  detach: 'Desanexar',

  // Per-device "Enable Debugger" flag (Dev App panel + Fiddle checkbox). It is not sideload-only:
  // while on, the debugger also attaches whenever the running channel reports it is waiting for one.
  enableDebugger: 'Ativar Depurador',
  enableDebuggerTitle: 'Faça o sideload com o protocolo de depuração BrightScript (porta 8081) ativado e anexe o depurador. Enquanto ativo, o depurador também é anexado automaticamente sempre que este dispositivo informar que está aguardando um.',

  // Shown (toggle disabled) when a remote-managed device's server reports `debugger: false`
  // from its /capabilities — an older or reduced-build remote server without the debug
  // protocol wired in.
  unsupportedByServerTitle: 'O servidor remoto deste local não oferece suporte ao Depurador BrightScript.',

  // Status labels
  statusDotAria: 'Estado do depurador',
  status: {
    idle: 'Não anexado',
    connecting: 'Conectando…',
    attached: 'Anexado',
    running: 'Em execução',
    stopped: 'Parado',
    error: 'Erro',
    disconnected: 'Desconectado',
  },

  // Execution-control toolbar
  continue: 'Continuar',
  pause: 'Pausar',
  stepOver: 'Pular',
  stepIn: 'Entrar',
  stepOut: 'Sair',
  // Compact labels for the Telnet sidebar toolbar
  stepOverShort: 'Pular',
  stepInShort: 'Entrar',
  stepOutShort: 'Sair',
  stop: 'Parar e sair do app',
  waitingForStop: 'Em execução — defina um STOP / ponto de interrupção para inspecionar.',

  // Telnet Console debug sidebar
  panelToggle: 'Mostrar/ocultar painel de depuração',

  // Panes
  dragToResize: 'Arraste para redimensionar. Clique duas vezes para redefinir.',
  callStackTitle: 'Threads e pilha de chamadas',
  variablesTitle: 'Variáveis',
  breakpointsTitle: 'Pontos de interrupção',
  callStackEmpty: 'Sem pilha — anexe e pare em um ponto de interrupção.',
  variablesEmpty: 'Nenhuma variável para mostrar.',
  breakpointsEmpty: 'Nenhum ponto de interrupção — adicione um, ou eles aparecem conforme STOPs são encontrados / atingidos.',

  // Exception breakpoints (Roku OS 14.1+, debug protocol 3.3) — two toggles in the Breakpoints header.
  excGroupLabel: 'Pontos de interrupção de exceção',
  excCaught: 'Capturadas',
  excUncaught: 'Não capturadas',
  excCaughtTitle: 'Parar onde uma exceção é lançada, mesmo que um try/catch a trate (Roku OS 14.1+).',
  excUncaughtTitle: 'Parar onde uma exceção é lançada e nada a captura (Roku OS 14.1+).',
  excUnsupportedTitle: 'Pontos de interrupção de exceção exigem Roku OS 14.1 ou mais recente (protocolo de depuração 3.3).',
  excError: (msg: string): string => `Ponto de interrupção de exceção: ${msg}`,

  // Breakpoints management
  addBreakpoint: 'Adicionar ponto de interrupção',
  editBreakpoint: 'Editar ponto de interrupção',
  removeBreakpoint: 'Remover ponto de interrupção',
  breakpointPlaceholder: 'pkg:/source/main.brs:42',
  breakpointConditionPlaceholder: 'Condição (ex.: i = 500) — opcional',
  bpSkipHitsPlaceholder: 'Ignorar ocorrências',
  bpSkipHitsTitle: 'Parar somente após este número de ocorrências (o dispositivo ignora as primeiras N).',
  bpSkipHitsBadge: (n: number): string => `Para após ${n} ocorrência${n === 1 ? '' : 's'} (o dispositivo ignora as primeiras ${n})`,
  bpLogPlaceholder: 'Mensagem de log — {m.top.id} imprime seu valor e o app continua',
  bpLogpoint: 'Ponto de log (imprime e continua)',
  bpNeedsLine: 'Inclua um número de linha, ex.: pkg:/source/Main.brs:42',
  bpSourceScanned: 'Instrução STOP no código-fonte',
  bpSourceHit: 'Atingido em tempo de execução',
  bpSourceManaged: 'Ponto de interrupção definido por você',
  bpVerified: 'Verificado pelo dispositivo',
  bpInvalid: 'Rejeitado pelo dispositivo',
  bpConditional: 'Ponto de interrupção condicional',
  bpConditionRequiresOs: 'Condições de ponto de interrupção exigem Roku OS 11.5 ou mais recente — adicionado sem condição.',
  bpQueuedUntilStop: 'Pontos de interrupção só são registrados enquanto o app está parado — este entrará em vigor na próxima parada.',
  bpRejected: (msg: string): string => `Ponto de interrupção rejeitado${msg ? `: ${msg}` : ''}`,

  // Threads
  threadPrimary: 'principal',

  // Fallback labels for an unnamed call-stack frame / thread / variable (the wire payload
  // omitted the name); the frame/thread ones are parametrized by index.
  frameN: (i: number): string => `quadro ${i}`,
  threadN: (i: number): string => `thread ${i}`,
  anonVar: '(anôn.)',
  containerType: 'contêiner',

  // Watch expressions
  watchTitle: 'Observar',
  addWatch: 'Adicionar observação',
  editWatch: 'Editar observação',
  removeWatch: 'Remover observação',
  watchPlaceholder: 'Expressão (ex.: m.top.count)',
  watchEmpty: 'Nenhuma observação — adicione uma expressão para acompanhar entre as paradas.',
  watchUnavailable: 'indisponível',

  // Restart / relaunch
  restart: 'Reiniciar',
  /** Shown in place of the exec cluster while NOT attached — same re-sideload as Restart. */
  relaunch: 'Relançar',
  relaunchTitle: 'Refaz o sideload da última build de depuração com o depurador ativado — uma nova execução aguarda na 8081 e anexa',
  restartTitle: 'Refazer o sideload com depuração e anexar novamente',
  restarting: 'Reiniciando…',
  restartNoPassword: 'Insira primeiro a senha de desenvolvedor na aba Dev App e depois clique em Reiniciar.',
  errNoPreviousDebugSideload: 'Nenhum sideload de depuração anterior para reiniciar. Ative "Ativar Depurador" e faça o sideload primeiro.',
  errPreviousDebugBuildMissing: 'A build de depuração anterior não está mais no disco. Faça o sideload novamente.',

  // Runtime / compile errors
  runtimeError: (msg: string): string => `Erro em tempo de execução${msg ? `: ${msg}` : ''}`,
  compileErrorTitle: 'Erro de compilação',

  // REPL / debug console (slides up under the console output while stopped)
  replTitle: 'Console de depuração',
  replPlaceholder: 'Avalie BrightScript no quadro atual — ex.: print m.top',

  // Parametrized notices
  discoveredToast: (n: number): string => `${n} ponto${n === 1 ? '' : 's'} de interrupção encontrado${n === 1 ? '' : 's'} — Depurador ativado`,
  attachFailed: (reason: string): string => `Não foi possível anexar: ${reason}`,

  // Attach failure — a compact status summary (the status dot + a "Why?" button) with the
  // full remediation on demand: the dot's hover tooltip, and clicking either opens the modal.
  attachWhy: 'Por quê?',
  attachErrorTitle: 'Falha ao anexar o depurador',

  // Runtime tabs at the top of the Console sidebar: BrightScript (8081) and, for RSG 2.0 apps, TypeScript (9999).
  runtimeBrs: 'BRS',
  runtimeTs: 'TS',
  runtimeBrsSwitch: 'Ativar Depurador BrightScript',
  runtimeTsSwitch: 'Ativar Depurador TypeScript',
  runtimeOff: 'Desligado',
  /** Hover text for the badge + port. Trusted template rendered as markup by the instant tooltip. */
  runtimeBrsTipHtml: '<b>Depurador BrightScript</b> · Porta 8081<br>Roku Debug Protocol<span class="rds-tip-hint">Ligado: as instalações o ativam e anexam a cada inicialização.</span>',
  runtimeTsTipHtml: '<b>Depurador TypeScript</b> · Porta 9999<br>Hermes Inspector do app RSG 2.0<span class="rds-tip-hint">Ligado: as instalações aguardam por ele e anexam a cada inicialização.</span>',
  runtimeBrsOffHint: 'A depuração BrightScript está desligada para este dispositivo. Ligue-a para instalar com o protocolo de depuração (8081) ativado e anexar automaticamente a cada inicialização — o mesmo controle de Dev App → Conexão automática → BRS.',
  runtimeTsOffHint: 'A depuração TypeScript está desligada. Ligue-a para instalar com a espera do inspector (9999) e anexar a cada inicialização — o mesmo controle de Dev App → Conexão automática → TS.',
  runtimeTsMasterOffHint: 'O Depurador TypeScript está desativado em Configurações → RSG 2.0 → Ativar Depurador TypeScript.',
  tsExceptionPaused: (message: string): string => `Pausado em uma exceção não capturada: ${message}`,
  replPlaceholderTs: 'Avalie JavaScript no app (escopo global) — ex.: showcase.state()',
  tsPausedAlert: (device: string, loc: string): string => `${device} — TypeScript pausado${loc ? ` em ${loc}` : ''}`,

  // Cross-tab stop alerts (a device halts while you're on another tab / section).
  stoppedAlert: (device: string, loc: string): string => `${device} parou${loc ? ` em ${loc}` : ''}`,
  stoppedAlertError: (device: string, loc: string): string => `${device} — erro em tempo de execução${loc ? ` em ${loc}` : ''}`,
  stoppedTabTooltip: (loc: string): string => `⏸ Parado${loc ? ` em ${loc}` : ''}`,
} as const;
