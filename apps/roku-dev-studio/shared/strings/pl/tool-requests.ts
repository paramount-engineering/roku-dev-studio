/**
 * Polish (pl) translation of the Agent Tool Requests modal strings (Settings → MCP Server →
 * Open Tool Requests; renderer/components/settings/tool-requests-modal.ts). Sibling of
 * ../tool-requests.ts — same `toolRequests` shape, keys, order, and function signatures.
 *
 * Only literal display text is translated; product names (Roku Dev Studio, GitHub, MCP),
 * protocol tokens and placeholders stay verbatim. Count-driven text uses the Polish 3-form
 * plural (one / few / many) via `plural` below. A request is "prośba" (feminine — the state
 * badges agree with it), a GitHub issue is "zgłoszenie", a request's report count is
 * "wystąpienia", and an HTTP request (rate limit) is "żądanie", so the four never collide.
 */

/** Polish plural: 1 → one; 2–4 (except 12–14) → few; everything else → many. */
const plural = (n: number, one: string, few: string, many: string): string =>
  n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? few : many;

/** Accusative "N request(s)" — the object of Archive / Delete / Merge. */
const requestsAcc = (n: number): string => `${n} ${plural(n, 'prośbę', 'prośby', 'próśb')}`;

export const toolRequests = {
  // Modal chrome
  modalTitle: 'Prośby o narzędzia',
  modalAria: 'Prośby agentów o narzędzia',
  countOf: (shown: number, total: number): string => `${shown} z ${total}`,

  // Toolbar: search, Show (All + the state labels below + archivedBadge), Sort
  searchPlaceholder: 'Szukaj w nazwie, podsumowaniu, problemie, wyniku, notatkach…',
  showLabel: 'Pokaż',
  showAll: 'Wszystkie',
  sortLabel: 'Sortowanie',
  selectAllVisible: 'Zaznacz wszystkie wyświetlane prośby',

  sort: {
    newest: 'Najnowsze',
    oldest: 'Najstarsze',
    reports: 'Najwięcej wystąpień',
    impact: 'Wpływ (najpierw blokujące)',
    name: 'Nazwa (od A do Z)',
  },

  // Enum labels (badges, detail selects, Show options)
  filterGroups: {
    // Detail-pane meta label ("Origin: Agent").
    origin: 'Pochodzenie',
  },
  state: {
    new: 'Nowa',
    reviewed: 'Przejrzana',
    submitted: 'Przesłana',
    dismissed: 'Odrzucona',
  },
  issueStatus: {
    open: 'Otwarte',
    in_progress: 'W toku',
    done: 'Ukończone',
    declined: 'Niezaplanowane',
    duplicate: 'Duplikat',
    available: 'Dostępne',
  },
  impact: {
    blocking: 'Blokujący',
    slowed_down: 'Spowalniający',
    nice_to_have: 'Mile widziany',
  },
  token: {
    none: 'Brak',
    moderate: 'Umiarkowany',
    significant: 'Znaczny',
  },
  // Category values are the protocol enum; shown as labels here.
  category: {
    network: 'Sieć',
    debugger: 'Debugger',
    console: 'Konsola',
    device: 'Urządzenie',
    scripts: 'Skrypty',
    other: 'Inne',
  },
  origin: {
    agent: 'Agent',
    imported: 'Import',
  },
  extras: {
    // Row badge for requests the sanitizer flagged on open/edit.
    flagged: 'Oznaczone podczas sanityzacji',
  },
  archivedBadge: 'Zarchiwizowana',

  // List rows
  reportsCount: (n: number): string => `${n} ${plural(n, 'wystąpienie', 'wystąpienia', 'wystąpień')}`,
  reportsHint: (n: number): string => (n === 1 ? 'Zgłoszona raz: pierwotna prośba.' : `Zgłoszona ${n} razy: pierwotna prośba oraz notatki agentów (${n - 1}, poniżej).`),
  tokenBadge: (label: string): string => `Tokeny: ${label}`,
  selectRow: 'Zaznacz prośbę',

  // Empty states (design §13.1 / §14.1)
  emptyEnabled: 'Nie ma jeszcze żadnych próśb o narzędzia. Gdy agent zaproponuje narzędzie, które przyspieszyłoby lub usprawniło jego pracę, prośba pojawi się tutaj do przejrzenia.',
  emptyDisabled: 'Prośby agentów o narzędzia są wyłączone. Włącz je w sekcji Ustawienia → Serwer MCP, aby agenci mogli proponować narzędzia.',
  emptyFiltered: 'Żadna prośba nie pasuje do tych filtrów',
  detailPlaceholder: 'Wybierz prośbę, aby ją przejrzeć.',
  closeDetails: 'Zamknij szczegóły',
  groupRequest: 'Prośba',
  groupExisting: 'Istniejące narzędzia',
  groupProposal: 'Propozycja',
  groupClassification: 'Klasyfikacja',

  // Detail pane — field labels
  fields: {
    proposed_name: 'Proponowana nazwa',
    summary: 'Podsumowanie',
    problem: 'Problem',
    existing_tools_considered: 'Rozważone istniejące narzędzia',
    why_insufficient: 'Dlaczego nie wystarczyły',
    workaround_used: 'Zastosowane obejście',
    proposed_inputs: 'Proponowane parametry',
    expected_output: 'Oczekiwany wynik',
    example_call: 'Przykładowe wywołanie',
    category: 'Kategoria',
    impact: 'Wpływ',
    efficiency_impact: 'Wpływ na tokeny',
    efficiency_note: 'Uwaga o wpływie na tokeny',
    reported_model: 'Zgłoszony model',
  },
  existingToolsHint: 'Nazwy narzędzi rozdzielone przecinkami',
  inputName: 'Nazwa',
  inputType: 'Typ',
  inputRequired: 'Wymagany',
  inputDescription: 'Opis',
  addInput: 'Dodaj parametr',
  removeInput: 'Usuń parametr',
  noInputs: 'Nie zaproponowano żadnych parametrów.',
  notReported: 'nie podano',
  agentLabel: 'Agent',
  agentUnknown: 'Nieznany klient',
  rdsVersion: (v: string): string => `RDS v${v}`,
  saveChanges: 'Zapisz zmiany',
  discardChanges: 'Porzuć zmiany',
  unsavedChanges: 'Niezapisane zmiany',
  discardedChanges: (name: string): string => `Odrzucono zmiany w ${name}`,
  saved: 'Zapisano zmiany.',
  sanitizerFlag: (reason: string): string => `Oznaczono podczas sanityzacji: ${reason}`,
  fieldRejected: (reason: string): string => `Odrzucono: ${reason}`,

  // Detail pane — sections
  sectionExtraContext: 'Dodatkowy kontekst',
  noteMeta: (agent: string, model: string): string => `${agent} · model (deklarowany): ${model}`,
  sectionIssue: 'Zgłoszenie GitHub',
  issueNotLinked: 'Nie powiązano jeszcze ze zgłoszeniem.',
  issueNumber: (n: number): string => `Zgłoszenie #${n}`,
  lastChecked: (when: string): string => `Ostatnio sprawdzono ${when}`,
  neverChecked: 'Jeszcze nie sprawdzono',
  markAvailable: 'Oznacz jako dostępną',
  markedAvailable: 'Oznaczona jako dostępna',
  markAvailableDesc: 'Nazwy narzędzi mogą się zmienić podczas przeglądu. Oznacz tę prośbę jako dostępną, gdy narzędzie zostanie wydane pod inną nazwą.',
  sectionHistory: 'Historia',
  history: {
    created: 'Utworzono',
    edited: 'Edytowano',
    linked: 'Powiązano zgłoszenie',
    status_changed: 'Zmieniono status',
    archived: 'Zarchiwizowano',
    unarchived: 'Przywrócono z archiwum',
    dismissed: 'Odrzucono',
    undismissed: 'Przywrócono',
    imported: 'Zaimportowano',
    merged: 'Scalono',
    submitted: 'Oznaczono jako przesłaną',
    unsubmitted: 'Cofnięto oznaczenie przesłania',
    marked_available: 'Oznaczono jako dostępną',
    unmarked_available: 'Cofnięto oznaczenie dostępności',
    context_added: 'Agent dodał notatkę',
  },
  metaCreated: (when: string): string => `Utworzono ${when}`,
  metaUpdated: (when: string): string => `Zaktualizowano ${when}`,

  // Footer actions (markSubmitted is the secondary button inside the Link Issue sheet)
  submitRequest: 'Prześlij',
  linkIssue: 'Powiąż zgłoszenie',
  markSubmitted: 'Oznacz jako przesłaną',
  markedSubmitted: 'Oznaczona jako przesłana',
  archiveAction: 'Archiwizuj',
  unarchive: 'Przywróć z archiwum',
  dismiss: 'Odrzuć',
  restore: 'Przywróć',
  merge: 'Scal',
  moreActions: 'Więcej działań',

  // Submit to GitHub sheet (design §10)
  submitTitle: 'Prześlij prośbę o narzędzie MCP',
  issueTitleLabel: 'Tytuł',
  issueBodyLabel: 'Treść',
  previewTab: 'Podgląd',
  markdownTab: 'Markdown',
  includeAgentInfo: 'Dołącz informacje o agencie',
  submitConfirmLine: 'Po utworzeniu zgłoszenie będzie publiczne. Usuń nazwy, adresy URL i wszelkie informacje wskazujące na Twój projekt.',
  submitCopiedBody: 'Treść zgłoszenia była zbyt długa dla linku, więc skopiowano ją do schowka. Wklej ją do zgłoszenia w GitHub.',
  submitOpened: 'GitHub otwarto w przeglądarce. Gdy zgłoszenie zostanie utworzone, wklej poniżej jego adres URL.',
  submitFailed: 'Nie udało się otworzyć GitHub.',
  draftUnavailable: 'Nie udało się przygotować szkicu zgłoszenia.',

  // Link issue sheet (design §11)
  linkIssueIntro: 'Wklej adres URL utworzonego zgłoszenia, aby można było śledzić tutaj jego status.',
  issueUrlPlaceholder: 'https://github.com/…/issues/123',
  linkAction: 'Powiąż',
  linkFailed: 'Nie udało się powiązać tego zgłoszenia.',
  linkSuggest: (n: number, name: string): string => `Powiązać zgłoszenie #${n} z ${name}?`,

  // Delete sheet (design §9)
  deleteTitle: (n: number): string => (n === 1 ? 'Usunąć tę prośbę?' : `Usunąć ${requestsAcc(n)}?`),
  deleteBody: 'Po upływie czasu na cofnięcie usunięcie jest nieodwracalne.',
  dontSuggestAgain: 'Nie proponuj tego ponownie',
  dontSuggestAgainHint: 'Zachowuje tylko skrót (hash) nazwy i podsumowania, aby agenci otrzymywali odpowiedź „wcześniej odrzucona”.',
  deletedToast: (n: number): string => (n === 1 ? 'Usunięto prośbę' : `Usunięto ${requestsAcc(n)}`),
  undo: 'Cofnij',

  // Merge sheet
  mergeTitle: (n: number): string => `Scal ${requestsAcc(n)}`,
  mergeIntro: 'Wybierz prośbę główną. Pozostałe zostaną do niej włączone: liczby wystąpień zostaną zsumowane, notatki połączone, a prośba główna zachowa swoje powiązane zgłoszenie.',
  mergeAction: 'Scal z główną',
  mergeNeedsTwo: 'Zaznacz co najmniej dwie prośby, aby je scalić.',
  merged: (n: number): string => `Scalono ${requestsAcc(n)}.`,

  // Status refresh (design §11)
  statusChangedToast: (n: number): string => `${n} ${plural(n, 'prośba zmieniła', 'prośby zmieniły', 'próśb zmieniło')} status`,
  refreshNoChanges: 'Statusy są aktualne.',
  refreshErrors: (n: number): string => (n === 1 ? 'Nie udało się sprawdzić 1 zgłoszenia.' : `Nie udało się sprawdzić ${n} zgłoszeń.`),

  // Bulk confirmations (count-aware, design §14.1)
  confirmArchive: (n: number): string => (n === 1 ? 'Zarchiwizować tę prośbę?' : `Zarchiwizować ${requestsAcc(n)}?`),
  confirmUnarchive: (n: number): string => (n === 1 ? 'Przywrócić tę prośbę z archiwum?' : `Przywrócić ${requestsAcc(n)} z archiwum?`),
  confirmDismiss: (n: number): string => (n === 1 ? 'Odrzucić tę prośbę?' : `Odrzucić ${requestsAcc(n)}?`),
  confirmRestore: (n: number): string => (n === 1 ? 'Przywrócić tę prośbę?' : `Przywrócić ${requestsAcc(n)}?`),

  // Generic
  actionFailed: 'Coś poszło nie tak. Spróbuj ponownie.',

  // First-launch notice (design §13.2) — main-window banner, renderer/components/modals/tool-requests-notice.ts.
  // `linkHtml` is the trusted "Settings → MCP Server" button markup the module builds from `noticeLink`.
  noticeBodyHtml: (linkHtml: string): string => `Agenci mogą teraz proponować nowe narzędzia. Przeglądaj je w sekcji ${linkHtml}. Tam też możesz to wyłączyć.`,
  noticeLink: 'Ustawienia → Serwer MCP',
  pendingNoticeBodyHtml: (n: number, linkHtml: string): string => `${n} ${plural(n, 'prośba o narzędzie czeka', 'prośby o narzędzia czekają', 'próśb o narzędzia czeka')} na Twoją ocenę. ${linkHtml}`,
  pendingNoticeLink: 'Przejrzyj prośby',

  // Link Issue / status refresh / import errors raised in main (main/tool-requests/{issue,status,service}.ts)
  // and shown verbatim in the modal. `linkErrorOtherRepo` wording is fixed by design §11.
  linkErrorOtherRepo: 'To zgłoszenie nie należy do repozytorium tej aplikacji.',
  linkErrorPullRequest: 'Ten adres URL wskazuje pull request, a nie zgłoszenie. Wklej adres URL zgłoszenia.',
  linkErrorNotIssueUrl: (repoUrl: string): string => `Wklej adres URL zgłoszenia z ${repoUrl}/issues.`,
  statusErrorPullRequest: 'Powiązany numer to pull request, a nie zgłoszenie.',
  statusErrorRateLimit: (remaining: string | null): string =>
    `Osiągnięto limit nieuwierzytelnionych żądań do GitHub${remaining !== null ? ` (pozostało żądań: ${remaining})` : ''}. Odświeżanie statusów będzie znów działać w ciągu godziny.`,
  statusErrorHttp: (status: number): string => `GitHub zwrócił HTTP ${status}.`,
  statusErrorBadBody: 'GitHub zwrócił nieoczekiwaną treść odpowiedzi.',
  importNotExportFile: (format: string): string => `To nie jest plik eksportu ${format}.`,
  importNewerVersion: (version: number, supported: number): string =>
    `Wersja pliku eksportu (${version}) jest nowsza niż obsługiwana przez tę aplikację (${supported}).`,
  importNotARequest: 'To nie jest obiekt prośby o narzędzie z identyfikatorem.',

  // Main-window toast when an agent files a request over the MCP bridge (main/mcp-bridge.ts)
  agentRequestedToast: (summary: string): string => `Agent SI poprosił o nowe narzędzie: ${summary}. Kliknij, aby przejrzeć.`,

  // Export / import file dialogs (main/tool-requests/ipc.ts)
  jsonFileFilter: 'Pliki JSON',
  importFileTooLarge: (maxMb: number): string => `Plik jest większy niż ${maxMb} MB i nie został zaimportowany.`,
  importFileUnreadable: 'Nie udało się odczytać pliku jako JSON.',
} as const;
