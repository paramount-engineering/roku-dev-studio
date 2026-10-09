/**
 * Ukrainian (uk) translation of the Agent Tool Requests modal strings (Settings → MCP Server →
 * Open Tool Requests; renderer/components/settings/tool-requests-modal.ts). Sibling of
 * ../tool-requests.ts — same `toolRequests` shape, keys, order, and function signatures.
 *
 * Only literal display text is translated; product names (Roku Dev Studio, GitHub, MCP) and
 * protocol tokens stay verbatim. "issue" and "pull request" are kept as the GitHub terms
 * developers use. Count-based functions apply the Ukrainian (Slavic) 3-form plural via `plural`
 * below.
 */

/** Ukrainian 3-form plural: 1 → one, 2–4 → few, 5+/11–14 → many. */
const plural = (n: number, one: string, few: string, many: string): string => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
};
/** "N запит / запити / запитів" (accusative, the object of the surrounding verb). */
const requests = (n: number): string => `${n} ${plural(n, 'запит', 'запити', 'запитів')}`;

export const toolRequests = {
  // Modal chrome
  modalTitle: 'Запити інструментів',
  modalAria: 'Запити інструментів від агентів',
  countOf: (shown: number, total: number): string => `${shown} з ${total}`,

  // Toolbar: search, Show (All + the state labels below + archivedBadge), Sort
  searchPlaceholder: 'Пошук за назвою, описом, проблемою, результатом, примітками…',
  showLabel: 'Показати',
  showAll: 'Усі',
  sortLabel: 'Сортування',
  selectAllVisible: 'Вибрати всі показані запити',

  sort: {
    newest: 'Найновіші',
    oldest: 'Найстаріші',
    reports: 'Найбільше звернень',
    impact: 'Вплив (спочатку «Блокує»)',
    name: 'Назва (А–Я)',
  },

  // Enum labels (badges, detail selects, Show options)
  filterGroups: {
    // Detail-pane meta label ("Origin: Agent").
    origin: 'Походження',
  },
  state: {
    new: 'Новий',
    reviewed: 'Переглянуто',
    submitted: 'Надіслано',
    dismissed: 'Відхилено',
  },
  issueStatus: {
    open: 'Відкрито',
    in_progress: 'У роботі',
    done: 'Готово',
    declined: 'Не заплановано',
    duplicate: 'Дублікат',
    available: 'Доступно',
  },
  impact: {
    blocking: 'Блокує',
    slowed_down: 'Сповільнює',
    nice_to_have: 'Було б корисно',
  },
  token: {
    none: 'Немає',
    moderate: 'Помірний',
    significant: 'Значний',
  },
  // Category values are the protocol enum; shown as labels here.
  category: {
    network: 'Мережа',
    debugger: 'Дебагер',
    console: 'Консоль',
    device: 'Пристрій',
    scripts: 'Скрипти',
    other: 'Інше',
  },
  origin: {
    agent: 'Агент',
    imported: 'Імпортовано',
  },
  extras: {
    // Row badge for requests the sanitizer flagged on open/edit.
    flagged: 'Позначено санітайзером',
  },
  archivedBadge: 'Архівовано',

  // List rows
  reportsCount: (n: number): string => `${n} ${plural(n, 'звернення', 'звернення', 'звернень')}`,
  reportsHint: (n: number): string => (n === 1 ? 'Повідомлено один раз: початковий запит.' : `Повідомлено ${n} раз(и): початковий запит і нотатки агентів (${n - 1}, нижче).`),
  tokenBadge: (label: string): string => `Токени: ${label}`,
  selectRow: 'Вибрати запит',

  // Empty states (design §13.1 / §14.1)
  emptyEnabled: 'Запитів інструментів ще немає. Коли агент запропонує інструмент, який зробив би його роботу швидшою чи ефективнішою, запит з’явиться тут для вашого перегляду.',
  emptyDisabled: 'Запити інструментів від агентів вимкнено. Увімкніть їх у розділі Налаштування → Сервер MCP, щоб агенти могли пропонувати інструменти.',
  emptyFiltered: 'Жоден запит не відповідає цим фільтрам',
  detailPlaceholder: 'Виберіть запит, щоб переглянути його.',
  closeDetails: 'Закрити деталі',
  groupRequest: 'Запит',
  groupExisting: 'Наявні інструменти',
  groupProposal: 'Пропозиція',
  groupClassification: 'Класифікація',

  // Detail pane — field labels
  fields: {
    proposed_name: 'Запропонована назва',
    summary: 'Короткий опис',
    problem: 'Проблема',
    existing_tools_considered: 'Розглянуті наявні інструменти',
    why_insufficient: 'Чому їх було недостатньо',
    workaround_used: 'Застосований обхідний шлях',
    proposed_inputs: 'Запропоновані вхідні параметри',
    expected_output: 'Очікуваний результат',
    example_call: 'Приклад виклику',
    category: 'Категорія',
    impact: 'Вплив',
    efficiency_impact: 'Вплив на токени',
    efficiency_note: 'Примітка про вплив на токени',
    reported_model: 'Повідомлена модель',
  },
  existingToolsHint: 'Назви інструментів через кому',
  inputName: 'Назва',
  inputType: 'Тип',
  inputRequired: 'Обов’язковий',
  inputDescription: 'Опис',
  addInput: 'Додати параметр',
  removeInput: 'Вилучити параметр',
  noInputs: 'Вхідних параметрів не запропоновано.',
  notReported: 'не повідомлено',
  agentLabel: 'Агент',
  agentUnknown: 'Невідомий клієнт',
  rdsVersion: (v: string): string => `RDS v${v}`,
  saveChanges: 'Зберегти зміни',
  discardChanges: 'Відкинути',
  unsavedChanges: 'Незбережені зміни',
  discardedChanges: (name: string): string => `Зміни в ${name} відхилено`,
  saved: 'Зміни збережено.',
  sanitizerFlag: (reason: string): string => `Позначено санітайзером: ${reason}`,
  fieldRejected: (reason: string): string => `Відхилено: ${reason}`,

  // Detail pane — sections
  sectionExtraContext: 'Додатковий контекст',
  noteMeta: (agent: string, model: string): string => `${agent} · модель (за даними агента): ${model}`,
  sectionIssue: 'Issue на GitHub',
  issueNotLinked: 'Ще не прив’язано до issue.',
  issueNumber: (n: number): string => `Issue #${n}`,
  lastChecked: (when: string): string => `Перевірено ${when}`,
  neverChecked: 'Ще не перевірено',
  markAvailable: 'Позначити як доступний',
  markedAvailable: 'Позначено як доступну',
  markAvailableDesc: 'Під час розгляду назви інструментів можуть змінюватися. Позначте цей запит як доступний, коли інструмент вийде під іншою назвою.',
  sectionHistory: 'Історія',
  history: {
    created: 'Створено',
    edited: 'Відредаговано',
    linked: 'Прив’язано issue',
    status_changed: 'Стан змінено',
    archived: 'Архівовано',
    unarchived: 'Розархівовано',
    dismissed: 'Відхилено',
    undismissed: 'Відновлено',
    imported: 'Імпортовано',
    merged: 'Об’єднано',
    submitted: 'Позначено як надіслано',
    unsubmitted: 'Позначку надіслання знято',
    marked_available: 'Позначено як доступний',
    unmarked_available: 'Позначку доступності знято',
    context_added: 'Агент додав примітку',
  },
  metaCreated: (when: string): string => `Створено ${when}`,
  metaUpdated: (when: string): string => `Оновлено ${when}`,

  // Footer actions (markSubmitted is the secondary button inside the Link Issue sheet)
  submitRequest: 'Надіслати',
  linkIssue: 'Прив’язати issue',
  markSubmitted: 'Позначити як надіслану',
  markedSubmitted: 'Позначено як надіслану',
  archiveAction: 'Архівувати',
  unarchive: 'Розархівувати',
  dismiss: 'Відхилити',
  restore: 'Відновити',
  merge: 'Об’єднати',
  moreActions: 'Більше дій',

  // Submit to GitHub sheet (design §10)
  submitTitle: 'Надіслати запит на інструмент MCP',
  issueTitleLabel: 'Заголовок',
  issueBodyLabel: 'Текст',
  previewTab: 'Попередній перегляд',
  markdownTab: 'Markdown',
  includeAgentInfo: 'Включити інформацію про агента',
  submitConfirmLine: 'Після створення issue буде публічним. Видаліть назви, URL-адреси чи будь-які дані, що вказують на ваш проєкт.',
  submitCopiedBody: 'Текст issue задовгий для посилання, тому його скопійовано в буфер обміну. Вставте його в issue на GitHub.',
  submitOpened: 'GitHub відкрито у вашому браузері. Щойно issue буде створено, вставте його URL-адресу нижче.',
  submitFailed: 'Не вдалося відкрити GitHub.',
  draftUnavailable: 'Не вдалося сформувати чернетку issue.',

  // Link issue sheet (design §11)
  linkIssueIntro: 'Вставте URL-адресу створеного вами issue, щоб відстежувати його стан тут.',
  issueUrlPlaceholder: 'https://github.com/…/issues/123',
  linkAction: 'Прив’язати',
  linkFailed: 'Не вдалося прив’язати це issue.',
  linkSuggest: (n: number, name: string): string => `Пов’язати issue #${n} із ${name}?`,

  // Delete sheet (design §9)
  deleteTitle: (n: number): string => (n === 1 ? 'Видалити цей запит?' : `Видалити ${requests(n)}?`),
  deleteBody: 'Після завершення періоду скасування видалення стає остаточним.',
  dontSuggestAgain: 'Більше не пропонувати це',
  dontSuggestAgainHint: 'Зберігає лише хеш назви та короткого опису, щоб агенти отримували відповідь «раніше відхилено».',
  deletedToast: (n: number): string => (n === 1 ? 'Запит видалено' : `Видалено ${requests(n)}`),
  undo: 'Повернути',

  // Merge sheet
  mergeTitle: (n: number): string => `Об’єднати ${requests(n)}`,
  mergeIntro: 'Виберіть основний запит. Решту буде влито в нього: кількість звернень додається, примітки об’єднуються, а основний запит зберігає своє посилання на issue.',
  mergeAction: 'Об’єднати в основний',
  mergeNeedsTwo: 'Виберіть принаймні два запити для об’єднання.',
  merged: (n: number): string => `Об’єднано ${requests(n)}.`,

  // Status refresh (design §11)
  statusChangedToast: (n: number): string => `Змінився стан ${n} ${plural(n, 'запиту', 'запитів', 'запитів')}`,
  refreshNoChanges: 'Стани актуальні.',
  refreshErrors: (n: number): string => `Не вдалося перевірити ${n} issue.`,

  // Bulk confirmations (count-aware, design §14.1)
  confirmArchive: (n: number): string => (n === 1 ? 'Архівувати цей запит?' : `Архівувати ${requests(n)}?`),
  confirmUnarchive: (n: number): string => (n === 1 ? 'Розархівувати цей запит?' : `Розархівувати ${requests(n)}?`),
  confirmDismiss: (n: number): string => (n === 1 ? 'Відхилити цей запит?' : `Відхилити ${requests(n)}?`),
  confirmRestore: (n: number): string => (n === 1 ? 'Відновити цей запит?' : `Відновити ${requests(n)}?`),

  // Generic
  actionFailed: 'Щось пішло не так. Спробуйте ще раз.',

  // First-launch notice (design §13.2) — main-window banner, renderer/components/modals/tool-requests-notice.ts.
  // `linkHtml` is the trusted "Settings → MCP Server" button markup the module builds from `noticeLink`.
  noticeBodyHtml: (linkHtml: string): string => `Агенти тепер можуть пропонувати нові інструменти. Переглядайте їх у розділі ${linkHtml}. Там само це можна вимкнути.`,
  noticeLink: 'Налаштування → Сервер MCP',
  pendingNoticeBodyHtml: (n: number, linkHtml: string): string => `${n} ${plural(n, 'запит на інструмент очікує', 'запити на інструменти очікують', 'запитів на інструменти очікують')} на ваш перегляд. ${linkHtml}`,
  pendingNoticeLink: 'Переглянути запити',

  // Link Issue / status refresh / import errors raised in main (main/tool-requests/{issue,status,service}.ts)
  // and shown verbatim in the modal. `linkErrorOtherRepo` wording is fixed by design §11.
  linkErrorOtherRepo: 'Це issue не з репозиторію цього застосунку.',
  linkErrorPullRequest: 'Це URL-адреса pull request. Натомість вставте URL-адресу issue.',
  linkErrorNotIssueUrl: (repoUrl: string): string => `Вставте URL-адресу issue з ${repoUrl}/issues.`,
  statusErrorPullRequest: 'Прив’язаний номер — це pull request, а не issue.',
  statusErrorRateLimit: (remaining: string | null): string =>
    `Досягнуто ліміту неавтентифікованих запитів GitHub${remaining !== null ? ` (залишилося запитів: ${remaining})` : ''}. Оновлення станів знову запрацює протягом години.`,
  statusErrorHttp: (status: number): string => `GitHub повернув HTTP ${status}.`,
  statusErrorBadBody: 'GitHub повернув неочікуване тіло відповіді.',
  importNotExportFile: (format: string): string => `Це не файл експорту ${format}.`,
  importNewerVersion: (version: number, supported: number): string =>
    `Версія файлу експорту ${version} новіша, ніж підтримує цей застосунок (${supported}).`,
  importNotARequest: 'Це не об’єкт запиту інструмента з ідентифікатором.',

  // Main-window toast when an agent files a request over the MCP bridge (main/mcp-bridge.ts)
  agentRequestedToast: (summary: string): string => `ШІ-агент запропонував новий інструмент: ${summary}. Натисніть, щоб переглянути.`,

  // Export / import file dialogs (main/tool-requests/ipc.ts)
  jsonFileFilter: 'Файли JSON',
  importFileTooLarge: (maxMb: number): string => `Файл більший за ${maxMb} MB, тому його не імпортовано.`,
  importFileUnreadable: 'Не вдалося прочитати файл як JSON.',
} as const;
