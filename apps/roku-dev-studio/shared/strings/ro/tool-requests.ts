/**
 * Romanian (ro) translation of the Agent Tool Requests modal strings
 * (Settings → MCP Server → Open Tool Requests; renderer/components/settings/tool-requests-modal.ts).
 * Mirrors the exact shape of shared/strings/tool-requests.ts — same keys, order, and
 * function signatures/placeholders. Only literal display text is translated; product
 * names (Roku Dev Studio, GitHub, MCP), protocol enum keys and code tokens stay verbatim.
 *
 * Counts follow the Romanian numeral rule: 1 → singular; 0 and 2–19 (per hundred) → plural;
 * 20+ / exact hundreds → "de " + plural ("1 cerere", "5 cereri", "20 de cereri", "101 cereri").
 */
const count = (n: number, one: string, many: string): string => {
  const m = n % 100;
  const de = n !== 0 && (m === 0 || m >= 20);
  return `${n} ${de ? 'de ' : ''}${n === 1 ? one : many}`;
};

export const toolRequests = {
  // Modal chrome
  modalTitle: 'Cereri de instrumente',
  modalAria: 'Cereri de instrumente de la agenți',
  countOf: (shown: number, total: number): string => `${shown} din ${total}`,

  // Toolbar: search, Show (All + the state labels below + archivedBadge), Sort
  searchPlaceholder: 'Caută în nume, rezumat, problemă, rezultat, note…',
  showLabel: 'Afișează',
  showAll: 'Toate',
  sortLabel: 'Sortare',
  selectAllVisible: 'Selectează toate cererile afișate',

  sort: {
    newest: 'Cele mai noi',
    oldest: 'Cele mai vechi',
    reports: 'Cele mai raportate',
    impact: 'Impact (blocante mai întâi)',
    name: 'Nume (de la A la Z)',
  },

  // Enum labels (badges, detail selects, Show options)
  filterGroups: {
    // Detail-pane meta label ("Origin: Agent").
    origin: 'Origine',
  },
  state: {
    new: 'Nouă',
    reviewed: 'Revizuită',
    submitted: 'Trimisă',
    dismissed: 'Respinsă',
  },
  issueStatus: {
    open: 'Deschis',
    in_progress: 'În lucru',
    done: 'Finalizat',
    declined: 'Refuzat',
    duplicate: 'Duplicat',
    available: 'Disponibil',
  },
  impact: {
    blocking: 'Blocant',
    slowed_down: 'Încetinește lucrul',
    nice_to_have: 'De dorit',
  },
  token: {
    none: 'Fără',
    moderate: 'Moderat',
    significant: 'Semnificativ',
  },
  // Category values are the protocol enum; shown as labels here.
  category: {
    network: 'Rețea',
    debugger: 'Depanator',
    console: 'Consolă',
    device: 'Dispozitiv',
    scripts: 'Scripturi',
    other: 'Altele',
  },
  origin: {
    agent: 'Agent',
    imported: 'Importată',
  },
  extras: {
    // Row badge for requests the sanitizer flagged on open/edit.
    flagged: 'Semnalată la sanitizare',
  },
  archivedBadge: 'Arhivată',

  // List rows
  reportsCount: (n: number): string => count(n, 'raportare', 'raportări'),
  reportsHint: (n: number): string => (n === 1 ? 'Raportată o dată: cererea inițială.' : `Raportată de ${n} ori: cererea inițială plus ${n - 1} ${n - 1 === 1 ? 'notă' : 'note'} de la agenți (vezi mai jos).`),
  tokenBadge: (label: string): string => `Tokeni: ${label}`,
  selectRow: 'Selectează cererea',

  // Empty states (design §13.1 / §14.1)
  emptyEnabled: 'Nicio cerere de instrumente deocamdată. Când un agent sugerează un instrument care i-ar face munca mai rapidă sau mai eficientă, cererea va apărea aici pentru a fi revizuită.',
  emptyDisabled: 'Cererile de instrumente de la agenți sunt dezactivate. Activați-le din Setări → Server MCP pentru a le permite agenților să sugereze instrumente.',
  emptyFiltered: 'Nicio cerere nu corespunde acestor filtre',
  detailPlaceholder: 'Selectați o cerere pentru a o revizui.',
  closeDetails: 'Închide detaliile',
  groupRequest: 'Cerere',
  groupExisting: 'Instrumente existente',
  groupProposal: 'Propunere',
  groupClassification: 'Clasificare',

  // Detail pane — field labels
  fields: {
    proposed_name: 'Nume propus',
    summary: 'Rezumat',
    problem: 'Problemă',
    existing_tools_considered: 'Instrumente existente luate în considerare',
    why_insufficient: 'De ce nu au fost suficiente',
    workaround_used: 'Soluție alternativă folosită',
    proposed_inputs: 'Parametri de intrare propuși',
    expected_output: 'Rezultat așteptat',
    example_call: 'Exemplu de apel',
    category: 'Categorie',
    impact: 'Impact',
    efficiency_impact: 'Impact asupra tokenilor',
    efficiency_note: 'Notă despre impactul asupra tokenilor',
    reported_model: 'Model raportat',
  },
  existingToolsHint: 'Nume de instrumente separate prin virgulă',
  inputName: 'Nume',
  inputType: 'Tip',
  inputRequired: 'Obligatoriu',
  inputDescription: 'Descriere',
  addInput: 'Adaugă parametru',
  removeInput: 'Elimină parametrul',
  noInputs: 'Niciun parametru de intrare propus.',
  notReported: 'neraportat',
  agentLabel: 'Agent',
  agentUnknown: 'Client necunoscut',
  rdsVersion: (v: string): string => `RDS v${v}`,
  saveChanges: 'Salvează modificările',
  discardChanges: 'Renunță',
  unsavedChanges: 'Modificări nesalvate',
  discardedChanges: (name: string): string => `Modificările la ${name} au fost anulate`,
  saved: 'Modificările au fost salvate.',
  sanitizerFlag: (reason: string): string => `Semnalat la sanitizare: ${reason}`,
  fieldRejected: (reason: string): string => `Respins: ${reason}`,

  // Detail pane — sections
  sectionExtraContext: 'Context suplimentar',
  noteMeta: (agent: string, model: string): string => `${agent} · model (autoraportat): ${model}`,
  sectionIssue: 'Issue GitHub',
  issueNotLinked: 'Încă nu este legată de niciun issue.',
  issueNumber: (n: number): string => `Issue #${n}`,
  lastChecked: (when: string): string => `Ultima verificare: ${when}`,
  neverChecked: 'Neverificat încă',
  markAvailable: 'Marchează ca disponibilă',
  markedAvailable: 'Marcată ca disponibilă',
  markAvailableDesc: 'Numele instrumentelor se pot schimba în timpul revizuirii. Marcați această cerere ca disponibilă atunci când instrumentul este livrat sub alt nume.',
  sectionHistory: 'Istoric',
  history: {
    created: 'Creată',
    edited: 'Editată',
    linked: 'Issue legat',
    status_changed: 'Stare modificată',
    archived: 'Arhivată',
    unarchived: 'Dezarhivată',
    dismissed: 'Respinsă',
    undismissed: 'Restaurată',
    imported: 'Importată',
    merged: 'Îmbinată',
    submitted: 'Marcată ca trimisă',
    unsubmitted: 'Marcajul de trimisă retras',
    marked_available: 'Marcată ca disponibilă',
    unmarked_available: 'Marcajul de disponibilă retras',
    context_added: 'Notă adăugată de un agent',
  },
  metaCreated: (when: string): string => `Creată: ${when}`,
  metaUpdated: (when: string): string => `Actualizată: ${when}`,

  // Footer actions (markSubmitted is the secondary button inside the Link Issue sheet)
  submitRequest: 'Trimite',
  linkIssue: 'Leagă un issue',
  markSubmitted: 'Marchează ca trimisă',
  markedSubmitted: 'Marcată ca trimisă',
  archiveAction: 'Arhivează',
  unarchive: 'Dezarhivează',
  dismiss: 'Respinge',
  restore: 'Restaurează',
  merge: 'Îmbină',
  moreActions: 'Mai multe acțiuni',

  // Submit to GitHub sheet (design §10)
  submitTitle: 'Trimite cererea de instrument MCP',
  issueTitleLabel: 'Titlu',
  issueBodyLabel: 'Conținut',
  previewTab: 'Previzualizare',
  markdownTab: 'Markdown',
  includeAgentInfo: 'Include informațiile despre agent',
  submitConfirmLine: 'Odată creat, issue-ul va fi public. Eliminați numele, URL-urile sau orice informație care vă identifică proiectul.',
  submitCopiedBody: 'Conținutul issue-ului era prea lung pentru link, așa că a fost copiat în clipboard. Lipiți-l în issue pe GitHub.',
  submitOpened: 'GitHub s-a deschis în browser. După ce creați issue-ul, lipiți URL-ul lui mai jos.',
  submitFailed: 'GitHub nu a putut fi deschis.',
  draftUnavailable: 'Schița issue-ului nu a putut fi generată.',

  // Link issue sheet (design §11)
  linkIssueIntro: 'Lipiți URL-ul issue-ului pe care l-ați creat, pentru ca starea lui să poată fi urmărită aici.',
  issueUrlPlaceholder: 'https://github.com/…/issues/123',
  linkAction: 'Leagă',
  linkFailed: 'Acest issue nu a putut fi legat.',
  linkSuggest: (n: number, name: string): string => `Legați issue-ul #${n} de ${name}?`,

  // Delete sheet (design §9)
  deleteTitle: (n: number): string => (n === 1 ? 'Ștergeți această cerere?' : `Ștergeți ${count(n, 'cerere', 'cereri')}?`),
  deleteBody: 'Ștergerea devine permanentă după ce trece intervalul de anulare.',
  dontSuggestAgain: 'Nu mai sugera acest instrument',
  dontSuggestAgainHint: 'Păstrează doar un hash al numelui și al rezumatului, astfel încât agenții să primească răspunsul „refuzată anterior”.',
  deletedToast: (n: number): string => (n === 1 ? 'Cerere ștearsă' : `${count(n, 'cerere ștearsă', 'cereri șterse')}`),
  undo: 'Anulează',

  // Merge sheet
  mergeTitle: (n: number): string => `Îmbină ${count(n, 'cerere', 'cereri')}`,
  mergeIntro: 'Alegeți cererea principală. Celelalte sunt încorporate în ea: numărul de raportări se adună, notele se combină, iar cererea principală își păstrează link-ul către issue.',
  mergeAction: 'Îmbină în cea principală',
  mergeNeedsTwo: 'Selectați cel puțin două cereri pentru a le îmbina.',
  merged: (n: number): string => `${count(n, 'cerere îmbinată', 'cereri îmbinate')}.`,

  // Status refresh (design §11)
  statusChangedToast: (n: number): string =>
    n === 1 ? '1 cerere și-a schimbat starea' : `${count(n, 'cerere', 'cereri')} și-au schimbat starea`,
  refreshNoChanges: 'Stările sunt la zi.',
  refreshErrors: (n: number): string =>
    n === 1 ? '1 issue nu a putut fi verificat.' : `${count(n, 'issue', 'issue-uri')} nu au putut fi verificate.`,

  // Bulk confirmations (count-aware, design §14.1)
  confirmArchive: (n: number): string => (n === 1 ? 'Arhivați această cerere?' : `Arhivați ${count(n, 'cerere', 'cereri')}?`),
  confirmUnarchive: (n: number): string => (n === 1 ? 'Dezarhivați această cerere?' : `Dezarhivați ${count(n, 'cerere', 'cereri')}?`),
  confirmDismiss: (n: number): string => (n === 1 ? 'Respingeți această cerere?' : `Respingeți ${count(n, 'cerere', 'cereri')}?`),
  confirmRestore: (n: number): string => (n === 1 ? 'Restaurați această cerere?' : `Restaurați ${count(n, 'cerere', 'cereri')}?`),

  // Generic
  actionFailed: 'Ceva nu a funcționat. Încercați din nou.',

  // First-launch notice (design §13.2) — main-window banner, renderer/components/modals/tool-requests-notice.ts.
  // `linkHtml` is the trusted "Settings → MCP Server" button markup the module builds from `noticeLink`.
  noticeBodyHtml: (linkHtml: string): string => `Agenții pot sugera acum instrumente noi. Revizuiți-le în ${linkHtml}. Puteți dezactiva opțiunea tot de acolo.`,
  noticeLink: 'Setări → Server MCP',
  pendingNoticeBodyHtml: (n: number, linkHtml: string): string => `${count(n, 'cerere de instrument', 'cereri de instrumente')} așteaptă revizuirea dvs. ${linkHtml}`,
  pendingNoticeLink: 'Revizuiți cererile',

  // Link Issue / status refresh / import errors raised in main (main/tool-requests/{issue,status,service}.ts)
  // and shown verbatim in the modal. `linkErrorOtherRepo` wording is fixed by design §11.
  linkErrorOtherRepo: 'Acest issue nu se află în depozitul acestei aplicații.',
  linkErrorPullRequest: 'Acesta este URL-ul unui pull request. Lipiți în schimb URL-ul issue-ului.',
  linkErrorNotIssueUrl: (repoUrl: string): string => `Lipiți un URL de issue din ${repoUrl}/issues.`,
  statusErrorPullRequest: 'Numărul legat corespunde unui pull request, nu unui issue.',
  statusErrorRateLimit: (remaining: string | null): string =>
    `Limita de cereri neautentificate a GitHub a fost atinsă${remaining !== null ? ` (cereri rămase: ${remaining})` : ''}. Actualizarea stărilor va funcționa din nou în cel mult o oră.`,
  statusErrorHttp: (status: number): string => `GitHub a returnat HTTP ${status}.`,
  statusErrorBadBody: 'GitHub a returnat un corp de răspuns neașteptat.',
  importNotExportFile: (format: string): string => `Nu este un fișier de export ${format}.`,
  importNewerVersion: (version: number, supported: number): string =>
    `Versiunea ${version} a fișierului de export este mai nouă decât cea acceptată de această aplicație (${supported}).`,
  importNotARequest: 'Nu este un obiect de cerere de instrument cu un id.',

  // Main-window toast when an agent files a request over the MCP bridge (main/mcp-bridge.ts)
  agentRequestedToast: (summary: string): string => `Un agent IA a solicitat un instrument nou: ${summary}. Faceți clic pentru a revizui.`,

  // Export / import file dialogs (main/tool-requests/ipc.ts)
  jsonFileFilter: 'Fișiere JSON',
  importFileTooLarge: (maxMb: number): string => `Fișierul depășește ${maxMb} MB și nu a fost importat.`,
  importFileUnreadable: 'Fișierul nu a putut fi citit ca JSON.',
} as const;
