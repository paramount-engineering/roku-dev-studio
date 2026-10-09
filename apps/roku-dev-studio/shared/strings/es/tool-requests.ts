/**
 * Latin American Spanish (neutral) translation of the Agent Tool Requests modal strings
 * (Configuración → Servidor MCP → Abrir solicitudes de herramientas;
 * renderer/components/settings/tool-requests-modal.ts). Sibling of ../tool-requests.ts —
 * same `toolRequests` shape, keys, order, and function signatures.
 *
 * Only literal display text is translated. Product names (Roku Dev Studio, GitHub, MCP),
 * protocol enum keys, and technical tokens (JSON, hash, URL, HTTP, pull request, id) stay verbatim.
 * "Request" is "solicitud" (feminine) — labels that describe a request agree with it.
 */
export const toolRequests = {
  // Modal chrome
  modalTitle: 'Solicitudes de herramientas',
  modalAria: 'Solicitudes de herramientas de agentes',
  countOf: (shown: number, total: number): string => `${shown} de ${total}`,

  // Toolbar: search, Show (All + the state labels below + archivedBadge), Sort
  searchPlaceholder: 'Buscar por nombre, resumen, problema, salida, notas…',
  showLabel: 'Mostrar',
  showAll: 'Todas',
  sortLabel: 'Ordenar',
  selectAllVisible: 'Seleccionar todas las solicitudes mostradas',

  sort: {
    newest: 'Más recientes',
    oldest: 'Más antiguas',
    reports: 'Más reportadas',
    impact: 'Impacto (bloqueantes primero)',
    name: 'Nombre (A a Z)',
  },

  // Enum labels (badges, detail selects, Show options)
  filterGroups: {
    // Detail-pane meta label ("Origen: Agente").
    origin: 'Origen',
  },
  state: {
    new: 'Nueva',
    reviewed: 'Revisada',
    submitted: 'Enviada',
    dismissed: 'Descartada',
  },
  issueStatus: {
    open: 'Abierta',
    in_progress: 'En progreso',
    done: 'Completada',
    declined: 'Rechazada',
    duplicate: 'Duplicada',
    available: 'Disponible',
  },
  impact: {
    blocking: 'Bloqueante',
    slowed_down: 'Ralentizó el trabajo',
    nice_to_have: 'Deseable',
  },
  token: {
    none: 'Ninguno',
    moderate: 'Moderado',
    significant: 'Significativo',
  },
  // Category values are the protocol enum; shown as labels here.
  category: {
    network: 'Red',
    debugger: 'Depurador',
    console: 'Consola',
    device: 'Dispositivo',
    scripts: 'Scripts',
    other: 'Otro',
  },
  origin: {
    agent: 'Agente',
    imported: 'Importada',
  },
  extras: {
    // Row badge for requests the sanitizer flagged on open/edit.
    flagged: 'Marcada por el sanitizador',
  },
  archivedBadge: 'Archivada',

  // List rows
  reportsCount: (n: number): string => `${n} reporte${n === 1 ? '' : 's'}`,
  reportsHint: (n: number): string => (n === 1 ? 'Reportada una vez: la solicitud original.' : `Reportada ${n} veces: la solicitud original más ${n - 1} nota${n - 1 === 1 ? '' : 's'} de agentes (ver más abajo).`),
  tokenBadge: (label: string): string => `Tokens: ${label}`,
  selectRow: 'Seleccionar solicitud',

  // Empty states (design §13.1 / §14.1)
  emptyEnabled: 'Aún no hay solicitudes de herramientas. Cuando un agente sugiera una herramienta que haría su trabajo más rápido o eficiente, la solicitud aparecerá aquí para que la revise.',
  emptyDisabled: 'Solicitudes de herramientas de agentes está desactivado. Actívelo en Configuración → Servidor MCP para permitir que los agentes sugieran herramientas.',
  emptyFiltered: 'Ninguna solicitud coincide con estos filtros',
  detailPlaceholder: 'Seleccione una solicitud para revisarla.',
  closeDetails: 'Cerrar detalles',
  groupRequest: 'Solicitud',
  groupExisting: 'Herramientas existentes',
  groupProposal: 'Propuesta',
  groupClassification: 'Clasificación',

  // Detail pane — field labels
  fields: {
    proposed_name: 'Nombre propuesto',
    summary: 'Resumen',
    problem: 'Problema',
    existing_tools_considered: 'Herramientas existentes consideradas',
    why_insufficient: 'Por qué no fueron suficientes',
    workaround_used: 'Solución alternativa usada',
    proposed_inputs: 'Entradas propuestas',
    expected_output: 'Salida esperada',
    example_call: 'Llamada de ejemplo',
    category: 'Categoría',
    impact: 'Impacto',
    efficiency_impact: 'Impacto en tokens',
    efficiency_note: 'Nota sobre el impacto en tokens',
    reported_model: 'Modelo reportado',
  },
  existingToolsHint: 'Nombres de herramientas separados por comas',
  inputName: 'Nombre',
  inputType: 'Tipo',
  inputRequired: 'Obligatorio',
  inputDescription: 'Descripción',
  addInput: 'Agregar entrada',
  removeInput: 'Quitar entrada',
  noInputs: 'No se propusieron entradas.',
  notReported: 'no informado',
  agentLabel: 'Agente',
  agentUnknown: 'Cliente desconocido',
  rdsVersion: (v: string): string => `RDS v${v}`,
  saveChanges: 'Guardar cambios',
  discardChanges: 'Descartar',
  unsavedChanges: 'Cambios sin guardar',
  discardedChanges: (name: string): string => `Cambios en ${name} descartados`,
  saved: 'Cambios guardados.',
  sanitizerFlag: (reason: string): string => `Marcado por el sanitizador: ${reason}`,
  fieldRejected: (reason: string): string => `Rechazado: ${reason}`,

  // Detail pane — sections
  sectionExtraContext: 'Contexto adicional',
  noteMeta: (agent: string, model: string): string => `${agent} · modelo (autoinformado): ${model}`,
  sectionIssue: 'Incidencia de GitHub',
  issueNotLinked: 'Aún no está vinculada a una incidencia.',
  issueNumber: (n: number): string => `Incidencia n.º ${n}`,
  lastChecked: (when: string): string => `Última comprobación: ${when}`,
  neverChecked: 'Aún no comprobada',
  markAvailable: 'Marcar como disponible',
  markedAvailable: 'Marcada como disponible',
  markAvailableDesc: 'Los nombres de las herramientas pueden cambiar durante la revisión. Marque esta solicitud como disponible cuando la herramienta se publique con otro nombre.',
  sectionHistory: 'Historial',
  history: {
    created: 'Creada',
    edited: 'Editada',
    linked: 'Incidencia vinculada',
    status_changed: 'Cambió de estado',
    archived: 'Archivada',
    unarchived: 'Desarchivada',
    dismissed: 'Descartada',
    undismissed: 'Restaurada',
    imported: 'Importada',
    merged: 'Fusionada',
    submitted: 'Marcada como enviada',
    unsubmitted: 'Marca de enviada retirada',
    marked_available: 'Marcada como disponible',
    unmarked_available: 'Marca de disponible retirada',
    context_added: 'Nota agregada por un agente',
  },
  metaCreated: (when: string): string => `Creada: ${when}`,
  metaUpdated: (when: string): string => `Actualizada: ${when}`,

  // Footer actions (markSubmitted is the secondary button inside the Link Issue sheet)
  submitRequest: 'Enviar',
  linkIssue: 'Vincular incidencia',
  markSubmitted: 'Marcar como enviada',
  markedSubmitted: 'Marcada como enviada',
  archiveAction: 'Archivar',
  unarchive: 'Desarchivar',
  dismiss: 'Descartar',
  restore: 'Restaurar',
  merge: 'Fusionar',
  moreActions: 'Más acciones',

  // Submit to GitHub sheet (design §10)
  submitTitle: 'Enviar solicitud de herramienta MCP',
  issueTitleLabel: 'Título',
  issueBodyLabel: 'Cuerpo',
  previewTab: 'Vista previa',
  markdownTab: 'Markdown',
  includeAgentInfo: 'Incluir información del agente',
  submitConfirmLine: 'La incidencia será pública una vez creada. Elimine nombres, URL o cualquier dato que identifique su proyecto.',
  submitCopiedBody: 'El cuerpo de la incidencia era demasiado largo para el enlace, así que se copió al portapapeles. Péguelo en la incidencia en GitHub.',
  submitOpened: 'GitHub se abrió en su navegador. Pegue abajo la URL de la incidencia una vez creada.',
  submitFailed: 'No se pudo abrir GitHub.',
  draftUnavailable: 'No se pudo generar el borrador de la incidencia.',

  // Link issue sheet (design §11)
  linkIssueIntro: 'Pegue la URL de la incidencia que creó para poder seguir su estado aquí.',
  issueUrlPlaceholder: 'https://github.com/…/issues/123',
  linkAction: 'Vincular',
  linkFailed: 'No se pudo vincular esta incidencia.',
  linkSuggest: (n: number, name: string): string => `¿Vincular la incidencia n.º ${n} a ${name}?`,

  // Delete sheet (design §9)
  deleteTitle: (n: number): string => (n === 1 ? '¿Eliminar esta solicitud?' : `¿Eliminar ${n} solicitudes?`),
  deleteBody: 'La eliminación es permanente una vez que pasa el plazo para deshacer.',
  dontSuggestAgain: 'No volver a sugerir esto',
  dontSuggestAgainHint: 'Conserva solo un hash del nombre y el resumen para que los agentes reciban una respuesta de «rechazada anteriormente».',
  deletedToast: (n: number): string => (n === 1 ? 'Solicitud eliminada' : `${n} solicitudes eliminadas`),
  undo: 'Deshacer',

  // Merge sheet
  mergeTitle: (n: number): string => `Fusionar ${n} solicitudes`,
  mergeIntro: 'Elija la solicitud principal. Las demás se integran en ella: se suman los conteos de reportes, se combinan las notas y la principal conserva su enlace a la incidencia.',
  mergeAction: 'Fusionar en la principal',
  mergeNeedsTwo: 'Seleccione al menos dos solicitudes para fusionar.',
  merged: (n: number): string => `${n} solicitudes fusionadas.`,

  // Status refresh (design §11)
  statusChangedToast: (n: number): string => (n === 1 ? '1 solicitud cambió de estado' : `${n} solicitudes cambiaron de estado`),
  refreshNoChanges: 'Los estados están actualizados.',
  refreshErrors: (n: number): string => (n === 1 ? 'No se pudo comprobar 1 incidencia.' : `No se pudieron comprobar ${n} incidencias.`),

  // Bulk confirmations (count-aware, design §14.1)
  confirmArchive: (n: number): string => (n === 1 ? '¿Archivar esta solicitud?' : `¿Archivar ${n} solicitudes?`),
  confirmUnarchive: (n: number): string => (n === 1 ? '¿Desarchivar esta solicitud?' : `¿Desarchivar ${n} solicitudes?`),
  confirmDismiss: (n: number): string => (n === 1 ? '¿Descartar esta solicitud?' : `¿Descartar ${n} solicitudes?`),
  confirmRestore: (n: number): string => (n === 1 ? '¿Restaurar esta solicitud?' : `¿Restaurar ${n} solicitudes?`),

  // Generic
  actionFailed: 'Algo salió mal. Inténtelo de nuevo.',

  // First-launch notice (design §13.2) — main-window banner, renderer/components/modals/tool-requests-notice.ts.
  // `linkHtml` is the trusted "Configuración → Servidor MCP" button markup the module builds from `noticeLink`.
  noticeBodyHtml: (linkHtml: string): string => `Los agentes ahora pueden sugerir nuevas herramientas. Revíselas en ${linkHtml}. Allí también puede desactivar esta función.`,
  noticeLink: 'Configuración → Servidor MCP',
  pendingNoticeBodyHtml: (n: number, linkHtml: string): string => `${n === 1 ? 'Una solicitud de herramienta está pendiente' : `${n} solicitudes de herramientas están pendientes`} de su revisión. ${linkHtml}`,
  pendingNoticeLink: 'Revisar solicitudes',

  // Link Issue / status refresh / import errors raised in main (main/tool-requests/{issue,status,service}.ts)
  // and shown verbatim in the modal. `linkErrorOtherRepo` wording is fixed by design §11.
  linkErrorOtherRepo: 'Esta incidencia no pertenece al repositorio de esta aplicación.',
  linkErrorPullRequest: 'Esa es la URL de un pull request. Pegue en su lugar la URL de la incidencia.',
  linkErrorNotIssueUrl: (repoUrl: string): string => `Pegue la URL de una incidencia de ${repoUrl}/issues.`,
  statusErrorPullRequest: 'El número vinculado corresponde a un pull request, no a una incidencia.',
  statusErrorRateLimit: (remaining: string | null): string =>
    `Se alcanzó el límite de solicitudes sin autenticación de GitHub${remaining !== null ? ` (quedan ${remaining} solicitudes)` : ''}. La actualización de estados volverá a funcionar en menos de una hora.`,
  statusErrorHttp: (status: number): string => `GitHub devolvió HTTP ${status}.`,
  statusErrorBadBody: 'GitHub devolvió un cuerpo de respuesta inesperado.',
  importNotExportFile: (format: string): string => `No es un archivo de exportación de tipo ${format}.`,
  importNewerVersion: (version: number, supported: number): string =>
    `La versión ${version} del archivo de exportación es más reciente que la que admite esta aplicación (${supported}).`,
  importNotARequest: 'No es un objeto de solicitud de herramienta con un id.',

  // Main-window toast when an agent files a request over the MCP bridge (main/mcp-bridge.ts)
  agentRequestedToast: (summary: string): string => `Un agente de IA solicitó una nueva herramienta: ${summary}. Haga clic para revisar.`,

  // Export / import file dialogs (main/tool-requests/ipc.ts)
  jsonFileFilter: 'Archivos JSON',
  importFileTooLarge: (maxMb: number): string => `El archivo supera los ${maxMb} MB y no se importó.`,
  importFileUnreadable: 'El archivo no se pudo leer como JSON.',
} as const;
