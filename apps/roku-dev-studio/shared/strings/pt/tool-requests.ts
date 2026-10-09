/**
 * Brazilian Portuguese (pt-BR) translation of shared/strings/tool-requests.ts — UI strings for
 * the Agent Tool Requests modal (Configurações → Servidor MCP → Abrir solicitações de ferramentas;
 * renderer/components/settings/tool-requests-modal.ts). Same `toolRequests` shape, keys, order
 * and function signatures as the English base. The Settings-row copy and the three MCP tool
 * descriptions live in `settings` next to their siblings.
 *
 * Parametrized strings are functions returning the composed text. Generic words (Salvar,
 * Cancelar, Fechar, Excluir, Atualizar, Buscar, Limpar, …) come from `common` — only Tool Requests
 * copy belongs here. Enum labels are keyed by the protocol value so the modal can look them up
 * directly. "Issue" and "pull request" (GitHub) are kept as the loanwords Brazilian developers
 * use; a "solicitação" is feminine, so participles and counts agree with it. HTTP requests are
 * "requisições" so they never read as tool "solicitações".
 */
export const toolRequests = {
  // Modal chrome
  modalTitle: 'Solicitações de ferramentas',
  modalAria: 'Solicitações de ferramentas de agentes',
  countOf: (shown: number, total: number): string => `${shown} de ${total}`,

  // Toolbar: search, Show (All + the state labels below + archivedBadge), Sort
  searchPlaceholder: 'Buscar por nome, resumo, problema, saída, notas…',
  showLabel: 'Mostrar',
  showAll: 'Todas',
  sortLabel: 'Ordenar',
  selectAllVisible: 'Selecionar todas as solicitações exibidas',

  sort: {
    newest: 'Mais recentes',
    oldest: 'Mais antigas',
    reports: 'Mais relatadas',
    impact: 'Impacto (bloqueantes primeiro)',
    name: 'Nome (A a Z)',
  },

  // Enum labels (badges, detail selects, Show options)
  filterGroups: {
    // Detail-pane meta label ("Origem: Agente").
    origin: 'Origem',
  },
  state: {
    new: 'Nova',
    reviewed: 'Revisada',
    submitted: 'Enviada',
    dismissed: 'Dispensada',
  },
  issueStatus: {
    open: 'Aberta',
    in_progress: 'Em andamento',
    done: 'Concluída',
    declined: 'Recusada',
    duplicate: 'Duplicada',
    available: 'Disponível',
  },
  impact: {
    blocking: 'Bloqueante',
    slowed_down: 'Deixou mais lento',
    nice_to_have: 'Desejável',
  },
  token: {
    none: 'Nenhum',
    moderate: 'Moderado',
    significant: 'Significativo',
  },
  // Category values are the protocol enum; shown as labels here.
  category: {
    network: 'Rede',
    debugger: 'Depurador',
    console: 'Console',
    device: 'Dispositivo',
    scripts: 'Scripts',
    other: 'Outros',
  },
  origin: {
    agent: 'Agente',
    imported: 'Importada',
  },
  extras: {
    // Row badge for requests the sanitizer flagged on open/edit.
    flagged: 'Sinalizada pelo sanitizador',
  },
  archivedBadge: 'Arquivada',

  // List rows
  reportsCount: (n: number): string => `${n} relato${n === 1 ? '' : 's'}`,
  reportsHint: (n: number): string => (n === 1 ? 'Relatada uma vez: a solicitação original.' : `Relatada ${n} vezes: a solicitação original mais ${n - 1} nota${n - 1 === 1 ? '' : 's'} de agentes (veja abaixo).`),
  tokenBadge: (label: string): string => `Tokens: ${label}`,
  selectRow: 'Selecionar solicitação',

  // Empty states (design §13.1 / §14.1)
  emptyEnabled: 'Ainda não há solicitações de ferramentas. Quando um agente sugerir uma ferramenta que tornaria o trabalho dele mais rápido ou eficiente, a solicitação aparecerá aqui para você revisar.',
  emptyDisabled: 'As Solicitações de ferramentas de agentes estão desativadas. Ative-as em Configurações → Servidor MCP para permitir que agentes sugiram ferramentas.',
  emptyFiltered: 'Nenhuma solicitação corresponde a estes filtros',
  detailPlaceholder: 'Selecione uma solicitação para revisá-la.',
  closeDetails: 'Fechar detalhes',
  groupRequest: 'Solicitação',
  groupExisting: 'Ferramentas existentes',
  groupProposal: 'Proposta',
  groupClassification: 'Classificação',

  // Detail pane — field labels
  fields: {
    proposed_name: 'Nome proposto',
    summary: 'Resumo',
    problem: 'Problema',
    existing_tools_considered: 'Ferramentas existentes consideradas',
    why_insufficient: 'Por que não foram suficientes',
    workaround_used: 'Solução alternativa usada',
    proposed_inputs: 'Entradas propostas',
    expected_output: 'Saída esperada',
    example_call: 'Exemplo de chamada',
    category: 'Categoria',
    impact: 'Impacto',
    efficiency_impact: 'Impacto em tokens',
    efficiency_note: 'Nota sobre o impacto em tokens',
    reported_model: 'Modelo informado',
  },
  existingToolsHint: 'Nomes de ferramentas separados por vírgula',
  inputName: 'Nome',
  inputType: 'Tipo',
  inputRequired: 'Obrigatório',
  inputDescription: 'Descrição',
  addInput: 'Adicionar entrada',
  removeInput: 'Remover entrada',
  noInputs: 'Nenhuma entrada proposta.',
  notReported: 'não informado',
  agentLabel: 'Agente',
  agentUnknown: 'Cliente desconhecido',
  rdsVersion: (v: string): string => `RDS v${v}`,
  saveChanges: 'Salvar alterações',
  discardChanges: 'Descartar',
  unsavedChanges: 'Alterações não salvas',
  discardedChanges: (name: string): string => `Alterações em ${name} descartadas`,
  saved: 'Alterações salvas.',
  sanitizerFlag: (reason: string): string => `Sinalizado pelo sanitizador: ${reason}`,
  fieldRejected: (reason: string): string => `Rejeitado: ${reason}`,

  // Detail pane — sections
  sectionExtraContext: 'Contexto adicional',
  noteMeta: (agent: string, model: string): string => `${agent} · modelo (autodeclarado): ${model}`,
  sectionIssue: 'Issue do GitHub',
  issueNotLinked: 'Ainda não vinculada a uma issue.',
  issueNumber: (n: number): string => `Issue #${n}`,
  lastChecked: (when: string): string => `Última verificação em ${when}`,
  neverChecked: 'Ainda não verificada',
  markAvailable: 'Marcar como disponível',
  markedAvailable: 'Marcada como disponível',
  markAvailableDesc: 'Os nomes das ferramentas podem mudar durante a revisão. Marque esta solicitação como disponível quando a ferramenta for lançada com outro nome.',
  sectionHistory: 'Histórico',
  history: {
    created: 'Criada',
    edited: 'Editada',
    linked: 'Issue vinculada',
    status_changed: 'Status alterado',
    archived: 'Arquivada',
    unarchived: 'Desarquivada',
    dismissed: 'Dispensada',
    undismissed: 'Restaurada',
    imported: 'Importada',
    merged: 'Mesclada',
    submitted: 'Marcada como enviada',
    unsubmitted: 'Marcação de enviada removida',
    marked_available: 'Marcada como disponível',
    unmarked_available: 'Marcação de disponível removida',
    context_added: 'Nota adicionada por um agente',
  },
  metaCreated: (when: string): string => `Criada em ${when}`,
  metaUpdated: (when: string): string => `Atualizada em ${when}`,

  // Footer actions (markSubmitted is the secondary button inside the Link Issue sheet)
  submitRequest: 'Enviar',
  linkIssue: 'Vincular issue',
  markSubmitted: 'Marcar como enviada',
  markedSubmitted: 'Marcada como enviada',
  archiveAction: 'Arquivar',
  unarchive: 'Desarquivar',
  dismiss: 'Dispensar',
  restore: 'Restaurar',
  merge: 'Mesclar',
  moreActions: 'Mais ações',

  // Submit to GitHub sheet (design §10)
  submitTitle: 'Enviar solicitação de ferramenta MCP',
  issueTitleLabel: 'Título',
  issueBodyLabel: 'Corpo',
  previewTab: 'Pré-visualização',
  markdownTab: 'Markdown',
  includeAgentInfo: 'Incluir informações do agente',
  submitConfirmLine: 'Depois de criada, a issue será pública. Remova nomes, URLs ou qualquer informação que identifique o seu projeto.',
  submitCopiedBody: 'O corpo da issue era longo demais para o link, então foi copiado para a área de transferência. Cole-o na issue no GitHub.',
  submitOpened: 'O GitHub foi aberto no seu navegador. Cole a URL da issue abaixo assim que ela for criada.',
  submitFailed: 'Não foi possível abrir o GitHub.',
  draftUnavailable: 'Não foi possível montar o rascunho da issue.',

  // Link issue sheet (design §11)
  linkIssueIntro: 'Cole a URL da issue que você criou para que o status dela possa ser acompanhado aqui.',
  issueUrlPlaceholder: 'https://github.com/…/issues/123',
  linkAction: 'Vincular',
  linkFailed: 'Não foi possível vincular esta issue.',
  linkSuggest: (n: number, name: string): string => `Vincular a issue #${n} a ${name}?`,

  // Delete sheet (design §9)
  deleteTitle: (n: number): string => (n === 1 ? 'Excluir esta solicitação?' : `Excluir ${n} solicitações?`),
  deleteBody: 'A exclusão se torna permanente quando o tempo para desfazer termina.',
  dontSuggestAgain: 'Não sugerir isso novamente',
  dontSuggestAgainHint: 'Mantém apenas um hash do nome e do resumo para que os agentes recebam uma resposta de "recusada anteriormente".',
  deletedToast: (n: number): string => (n === 1 ? 'Solicitação excluída' : `${n} solicitações excluídas`),
  undo: 'Desfazer',

  // Merge sheet
  mergeTitle: (n: number): string => `Mesclar ${n} solicitações`,
  mergeIntro: 'Escolha a solicitação principal. As outras são incorporadas a ela: as contagens de relatos são somadas, as notas são combinadas e a principal mantém o link da issue.',
  mergeAction: 'Mesclar na principal',
  mergeNeedsTwo: 'Selecione pelo menos duas solicitações para mesclar.',
  merged: (n: number): string => `${n} solicitações mescladas.`,

  // Status refresh (design §11)
  statusChangedToast: (n: number): string => (n === 1 ? '1 solicitação mudou de status' : `${n} solicitações mudaram de status`),
  refreshNoChanges: 'Os status estão atualizados.',
  refreshErrors: (n: number): string => (n === 1 ? 'Não foi possível verificar 1 issue.' : `Não foi possível verificar ${n} issues.`),

  // Bulk confirmations (count-aware, design §14.1)
  confirmArchive: (n: number): string => (n === 1 ? 'Arquivar esta solicitação?' : `Arquivar ${n} solicitações?`),
  confirmUnarchive: (n: number): string => (n === 1 ? 'Desarquivar esta solicitação?' : `Desarquivar ${n} solicitações?`),
  confirmDismiss: (n: number): string => (n === 1 ? 'Dispensar esta solicitação?' : `Dispensar ${n} solicitações?`),
  confirmRestore: (n: number): string => (n === 1 ? 'Restaurar esta solicitação?' : `Restaurar ${n} solicitações?`),

  // Generic
  actionFailed: 'Algo deu errado. Tente novamente.',

  // First-launch notice (design §13.2) — main-window banner, renderer/components/modals/tool-requests-notice.ts.
  // `linkHtml` is the trusted "Configurações → Servidor MCP" button markup the module builds from `noticeLink`.
  noticeBodyHtml: (linkHtml: string): string => `Agora os agentes podem sugerir novas ferramentas. Revise-as em ${linkHtml}. Você pode desativar isso lá.`,
  noticeLink: 'Configurações → Servidor MCP',
  pendingNoticeBodyHtml: (n: number, linkHtml: string): string => `${n === 1 ? 'Uma solicitação de ferramenta aguarda' : `${n} solicitações de ferramentas aguardam`} sua revisão. ${linkHtml}`,
  pendingNoticeLink: 'Revisar solicitações',

  // Link Issue / status refresh / import errors raised in main (main/tool-requests/{issue,status,service}.ts)
  // and shown verbatim in the modal. `linkErrorOtherRepo` wording is fixed by design §11.
  linkErrorOtherRepo: 'Esta issue não está no repositório deste app.',
  linkErrorPullRequest: 'Essa é a URL de um pull request. Cole a URL da issue em vez disso.',
  linkErrorNotIssueUrl: (repoUrl: string): string => `Cole a URL de uma issue em ${repoUrl}/issues.`,
  statusErrorPullRequest: 'O número vinculado é de um pull request, não de uma issue.',
  statusErrorRateLimit: (remaining: string | null): string =>
    `O limite de requisições não autenticadas do GitHub foi atingido${remaining !== null ? ` (${remaining} requisições restantes)` : ''}. A atualização de status voltará a funcionar em até uma hora.`,
  statusErrorHttp: (status: number): string => `O GitHub retornou HTTP ${status}.`,
  statusErrorBadBody: 'O GitHub retornou um corpo de resposta inesperado.',
  importNotExportFile: (format: string): string => `Não é um arquivo de exportação ${format}.`,
  importNewerVersion: (version: number, supported: number): string =>
    `A versão ${version} do arquivo de exportação é mais recente do que este app suporta (${supported}).`,
  importNotARequest: 'Não é um objeto de solicitação de ferramenta com um id.',

  // Main-window toast when an agent files a request over the MCP bridge (main/mcp-bridge.ts)
  agentRequestedToast: (summary: string): string => `Um agente de IA solicitou uma nova ferramenta: ${summary}. Clique para revisar.`,

  // Export / import file dialogs (main/tool-requests/ipc.ts)
  jsonFileFilter: 'Arquivos JSON',
  importFileTooLarge: (maxMb: number): string => `O arquivo tem mais de ${maxMb} MB e não foi importado.`,
  importFileUnreadable: 'Não foi possível ler o arquivo como JSON.',
} as const;
