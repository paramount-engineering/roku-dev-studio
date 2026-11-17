/**
 * Ukrainian (uk) translation of the Console log surface strings (find/filter
 * bar, JSON/XML/URL viewer modals, Console Monitor, and fold controls). Sibling
 * of ../console-log.ts — same `consoleLog` shape, keys, order, and function
 * signatures.
 *
 * Parametrized strings are functions returning the composed text. Only literal
 * display text is translated; format tokens and code literals stay verbatim.
 * Count-based functions apply Ukrainian (Slavic) 3-form plural logic.
 */
export const consoleLog = {
  // ── Shared viewer modal chrome (console-modal-title.ts, structured + URL modals) ──────
  /** Default title prefix for the JSON/XML/URL viewer modals ("Console: JSON"). */
  titlePrefix: 'Консоль',
  jsonLabel: 'JSON',
  xmlLabel: 'XML',
  jsonPlusLabel: 'JSON+',
  urlLabel: 'URL',
  /** Transient button feedback after copying (plain text, no glyph — distinct from common.copied). */
  copied: 'Скопійовано',

  // ── Fold twisty (console-structured-syntax.ts) ────────────────────────────────────────
  collapse: 'Згорнути',
  expand: 'Розгорнути',

  // ── Structured JSON/XML viewer modal (console-structured-view-modal.ts) ───────────────
  copyFormattedTitle: 'Копіювати форматований текст',
  hintJsonFullNested: 'Натисніть, щоб переглянути повний JSON для цього рядка. Використовуйте JSON+ лише для вкладених фрагментів.',
  hintJsonFormatted: 'Натисніть, щоб переглянути форматований JSON (відкривається в модальному вікні)',
  hintXmlFull: 'Натисніть, щоб переглянути повний XML для цього рядка.',
  hintXmlFormatted: 'Натисніть, щоб переглянути форматований XML (відкривається в модальному вікні)',
  hintPillNestedJson: 'Лише вкладений JSON (з екранованого рядка). Не відкриває повний зовнішній JSON.',
  hintPillFullJson: 'Повний JSON для цього рядка (натисніть текст рядка для того самого).',

  // ── URL viewer modal (console-url-modal.ts) ───────────────────────────────────────────
  openInBrowser: 'Відкрити у браузері',
  openInBrowserTitle: 'Відкрити у браузері за замовчуванням',
  copyUrlTitle: 'Копіювати URL',
  fullUrlAria: 'Повний URL',
  queryParamsAria: 'Параметри запиту',
  colKey: 'Ключ',
  colValue: 'Значення',
  couldNotParseParams: 'Не вдалося проаналізувати параметри.',
  noQueryParams: 'Немає параметрів запиту.',
  parameterSet: (n: number): string => `Набір параметрів ${n}`,

  // ── Inline URL span (console-url-detect.ts) ───────────────────────────────────────────
  urlSpanTitle: 'Натисніть для попереднього перегляду. ⌘+клік або Ctrl+клік, щоб відкрити у браузері.',

  // ── Find/filter bar markup (console-find-bar-markup.ts) ───────────────────────────────
  modeSelectAria: 'Find, Filter or Exclude mode', // i18n-todo
  modeFind: 'Пошук',
  modeFilter: 'Фільтр',
  modeExclude: 'Exclude', // i18n-todo
  levelSelectAria: 'Log Level', // i18n-todo
  levelAll: 'All Levels', // i18n-todo
  levelWarnings: 'Warnings & Errors', // i18n-todo
  levelErrors: 'Errors Only', // i18n-todo
  queryPlaceholder: 'Пошук...',
  queryAria: 'Запит пошуку або фільтра',
  // Option-button tooltips: `alt` appends the (Alt+…) shortcut hint the main window binds.
  // The aria-label reuses the same text with `alt=false` (no shortcut suffix).
  optMatchCaseTitle: (alt: boolean): string => `Враховувати регістр${alt ? ' (Alt+C)' : ''}`,
  optWholeWordTitle: (alt: boolean): string => `Слово цілком${alt ? ' (Alt+W)' : ''}`,
  optRegexTitle: (alt: boolean): string => `Використовувати регулярний вираз${alt ? ' (Alt+R)' : ''}`,
  prevTitle: 'Попередній (Shift+Enter)',
  prevAria: 'Попередній збіг',
  nextTitle: 'Наступний (Enter)',
  nextAria: 'Наступний збіг',
  clearAria: 'Очистити пошук',

  // ── Find/filter bar runtime (console-find-bar.ts) ─────────────────────────────────────
  regexSuggestTitle: 'Це схоже на регулярний вираз — натисніть, щоб шукати за regex',
  searchingPct: (pct: number): string => `Пошук... ${pct}%`,
  noResults: 'Немає результатів',
  matchPosition: (current: number, total: number): string => `${current} з ${total}`,
  firstMatchesNote: ' (Перші збіги)',
  highlightsCappedNote: ' (Підсвічування обмежено)',
  searchingSuffix: (pct: number): string => ` (пошук ${pct}%)`,
  searchingRemote: 'Пошук…',
  filteringRemote: 'Фільтрування…',
  searchFailed: 'Помилка пошуку',
  filterFailed: 'Помилка фільтра',
  linesKept: (n: number, capped: boolean): string => `${n.toLocaleString()} line${n === 1 ? '' : 's'} kept${capped ? ' (capped)' : ''}`, // i18n-todo
  linesMatched: (n: number, capped: boolean): string => {
    const mod10 = n % 10;
    const mod100 = n % 100;
    const word =
      mod10 === 1 && mod100 !== 11
        ? 'рядок'
        : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
          ? 'рядки'
          : 'рядків';
    return `${n.toLocaleString()} ${word}${capped ? ' (обмежено)' : ''}`;
  },

  // ── Console Monitor / analytics modal (console-analytics-modal.ts) ────────────────────
  monitorTitle: 'Монітор консолі',
  noRecognizedIssues: 'Немає розпізнаних проблем BrightScript. 🎉',
  sectionCrashes: 'Збої',
  sectionIssues: 'Проблеми',
  labelWhat: 'Що',
  labelCause: 'Причина',
  labelFix: 'Виправлення',
  docsLink: 'документація ↗',
  copyMessageTitle: 'Копіювати повідомлення',
  copyMessageAria: 'Копіювати повідомлення про помилку',
  goToLineTitle: 'Перейти до цього рядка в журналі',
  goToCrashTitle: 'Перейти до цього збою в журналі',
  copyCrashTitle: 'Копіювати збій + трасування',
  copyCrashAria: 'Копіювати збій і трасування',
  backtraceHead: 'Трасування',
  noBacktrace:
    'Застосунок завершив роботу через збій BrightScript; трасування не було захоплено в цьому виводі консолі.',
  crashKindLabel: 'Збій',
  // Crash severity badge (rendered uppercase via CSS; kept lowercase to mirror the data-driven
  // severity tokens on the non-crash issue badges).
  severityCrash: 'збій',
  // Crash card annotations: "exited" badge and inline "runtime error <code>" (both lowercase; the
  // badge is uppercased by CSS, the code annotation reads inline).
  exitedLabel: 'завершено',
  exitedTitle: 'Процес застосунку завершив роботу',
  runtimeErrorLabel: 'помилка виконання',
  crashCount: (n: number): string => {
    const mod10 = n % 10;
    const mod100 = n % 100;
    const word =
      mod10 === 1 && mod100 !== 11
        ? 'збій'
        : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
          ? 'збої'
          : 'збоїв';
    return `${n.toLocaleString()} ${word}`;
  },
  issuesAcrossLines: (issues: number, lines: number): string => {
    const iMod10 = issues % 10;
    const iMod100 = issues % 100;
    const issueWord =
      iMod10 === 1 && iMod100 !== 11
        ? 'проблема'
        : iMod10 >= 2 && iMod10 <= 4 && (iMod100 < 12 || iMod100 > 14)
          ? 'проблеми'
          : 'проблем';
    const lMod10 = lines % 10;
    const lMod100 = lines % 100;
    const lineWord = lMod10 === 1 && lMod100 !== 11 ? 'рядку' : 'рядках';
    return `${issues.toLocaleString()} ${issueWord} у ${lines.toLocaleString()} ${lineWord}`;
  },
  spillNote: (total: number): string =>
    `(з ${total.toLocaleString()} захоплених — старіші рядки, вивантажені на диск, не скануються)`,
  occurrences: (n: number): string => {
    const mod10 = n % 10;
    const mod100 = n % 100;
    return mod10 === 1 && mod100 !== 11
      ? 'Випадок'
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? 'Випадки'
        : 'Випадків';
  },
  moreUniqueLines: (n: number): string => {
    const mod10 = n % 10;
    const mod100 = n % 100;
    const phrase =
      mod10 === 1 && mod100 !== 11
        ? 'унікальний рядок'
        : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
          ? 'унікальні рядки'
          : 'унікальних рядків';
    return `+${n.toLocaleString()} ${phrase}`;
  },

  sectionPerformance: 'Продуктивність',
  beaconFlows: {
    appLaunch: 'Запуск застосунку',
    appDialog: 'Запуск діалогу',
    epgLaunch: 'Запуск EPG',
    vodStart: 'Старт відео',
    liveStart: 'Старт прямого ефіру',
    liveChannelChange: 'Зміна каналу',
    appCompile: 'Компіляція застосунку',
    appExit: 'Вихід із каналу',
  },
  beaconAdjustedNote: (ms: number): string => `без діалогу: ${ms.toLocaleString()} мс`,
  beaconCertWindowNote: 'поза 5-секундним вікном сертифікації EPG',

  // ── BrightScript error catalog (brightscript-error-catalog.ts) ────────────────────────
  // Локалізований текст для кожного запису каталогу з ключем за `id`. Технічні токени
  // BrightScript/Roku (типи, API, оператори, сигнатури повідомлень) залишаються без змін.
  crashSourceMap: (sha: string): string => `Source map ${sha}`, // i18n-todo
  errors: {
    'type-mismatch': {
      title: 'Невідповідність типів',
      meaning: 'Оператор було застосовано до значень несумісних типів.',
      cause: 'Порівняння або поєднання невідповідних типів (напр. String проти Integer) або неініціалізована змінна, яку сприйнято як неправильний тип.',
      fix: 'Перетворіть за допомогою Str()/Val()/ToStr(), щоб обидва операнди мали спільний тип. Roku OS 10.5+ вказує оператор та обидва типи в повідомленні.',
    },
    'dot-on-invalid': {
      title: 'Оператор "Dot" на об’єкті invalid',
      meaning: 'Використано `.` для читання члена/поля значення, яке є invalid або не є компонентом/інтерфейсом.',
      cause: 'Об’єкт ніколи не було створено, або пошук повернув invalid — напр. `m.top.findNode("x").text`, де findNode повернув invalid.',
      fix: 'Перевіряйте на null перед зверненням через крапку (`if node <> invalid`); переконайтеся, що об’єкт існує та ім’я члена правильне.',
    },
    'for-each-non-enumerable': {
      title: 'FOR EACH на неперелічуваному значенні',
      meaning: '`for each` було виконано над значенням, яке є invalid або не є перелічуваним об’єктом.',
      cause: 'Ітерація результату функції, що повернула invalid (відсутній ключ AA, порожній GetChildElements()/GetBody()) або скаляра/вузла.',
      fix: 'Перевіряйте на null/тип перед циклом; перелічуйте лише roArray, roList, roAssociativeArray або roMessagePort (типи з ifEnum).',
    },
    'call-on-non-function': {
      title: 'Оператор виклику ( ) на не-функції',
      meaning: 'Код спробував викликати `()` для значення, яке не є функцією.',
      cause: 'Змінна перекрила функцію, ім’я написано з помилкою/не оголошено, або значення є invalid/даними, а не функцією.',
      fix: 'Переконайтеся, що ідентифікатор є визначеною функцією; перевіряйте на конфлікти імен та значення invalid перед викликом.',
    },
    'uninitialized-variable': {
      title: 'Використання неініціалізованої змінної',
      meaning: 'Змінну було прочитано до того, як їй було присвоєно значення.',
      cause: 'Ім’я змінної з помилкою, змінна оголошена лише в іншій області видимості, або умовний шлях, що пропустив присвоєння.',
      fix: 'Ініціалізуйте перед використанням; перевірте написання та область видимості; налагоджувач показує такі локальні змінні як `<uninitialized>`.',
    },
    'uninitialized-function-ref': {
      title: 'Неініціалізоване посилання на функцію',
      meaning: 'Виклик через змінну-функцію, яка не містить функції.',
      cause: 'Вказівник на функцію ніколи не було присвоєно або встановлено в invalid.',
      fix: 'Присвойте дійсне посилання на функцію перед її викликом.',
    },
    'invalid-left-side': {
      title: 'Недійсна ліва частина виразу',
      meaning: 'Ціль присвоєння не є чимось, чому можна присвоїти значення.',
      cause: 'Присвоєння літералу або виразу замість змінної чи поля об’єкта.',
      fix: 'Присвоюйте лише змінній або полю об’єкта.',
    },
    'divide-by-zero': {
      title: 'Ділення на нуль',
      meaning: 'Ділення або MOD використали нульовий знаменник під час виконання.',
      cause: 'Змінна-дільник обчислилася в 0 (або в invalid, приведене до 0).',
      fix: 'Перевіряйте знаменники перед діленням (`if d <> 0`).',
    },
    'array-out-of-bounds': {
      title: 'Індекс масиву поза межами',
      meaning: 'Читання або запис за кінцем (або за від’ємним індексом) масиву.',
      cause: 'Похибка на одиницю в межах циклу; індексація порожнього або коротшого масиву.',
      fix: 'Перевіряйте `arr.count()` перед індексацією; перевіряйте межі циклу.',
    },
    'array-not-dimd': {
      title: 'Операція з масивом над змінною, для якої не виконано DIM',
      meaning: 'Індексовано змінну, яку ніколи не було створено як масив.',
      cause: 'Використання `[]` для скаляра або для invalid.',
      fix: 'Ініціалізуйте масив (`arr = []`) перед його індексацією.',
    },
    'non-numeric-array-index': {
      title: 'Нечисловий індекс масиву',
      meaning: 'Використано рядок/об’єкт як індекс у roArray.',
      cause: 'Плутанина між roArray та roAssociativeArray.',
      fix: 'Використовуйте AA для рядкових ключів або числовий індекс для масивів.',
    },
    'invalid-num-array-indexes': {
      title: 'Недійсна кількість індексів масиву',
      meaning: 'Використано неправильну розмірність для індексації масиву.',
      cause: 'Використання `a[i,j]` для 1-вимірного масиву (або навпаки).',
      fix: 'Узгодьте кількість індексів з оголошеною розмірністю масиву.',
    },
    'wrong-num-params': {
      title: 'Неправильна кількість параметрів функції',
      meaning: 'Функцію було викликано із замалою або завеликою кількістю аргументів.',
      cause: 'Змінена сигнатура або необов’язковий параметр без значення за замовчуванням.',
      fix: 'Узгодьте виклик із сигнатурою; надайте необов’язковим параметрам значення за замовчуванням.',
    },
    'bad-throw': {
      title: 'Недійсний аргумент throw',
      meaning: '`throw` отримав щось інше, ніж рядок чи дійсний AA помилки.',
      cause: 'Викидання числа/об’єкта, у якого відсутні дійсні поля `number`/`message`.',
      fix: 'Викидайте рядок або AA з полями `number` типу Integer та `message` типу String.',
    },
    'user-thrown-exception': {
      title: 'Неперехоплений виняток користувача (THROW)',
      meaning: '`throw` поширився до верху без перехоплення, завершивши скрипт.',
      cause: '`throw "…"` (або `throw {message: …}`) без обгортаючого `try/catch` для обробки.',
      fix: 'Обгорніть виклик, що викидає виняток, у `try/catch` (Roku OS 9.4+) та перевірте `e.number`/`e.message`/`e.backtrace`.',
    },
    'invalid-format-specifier': {
      title: 'Недійсний специфікатор формату',
      meaning: 'До функції форматування передано неправильний специфікатор.',
      cause: 'Неправильно сформований токен у стилі Format()/printf.',
      fix: 'Виправте рядок формату.',
    },
    'invalid-param': {
      title: 'Недійсний параметр, переданий у функцію/масив',
      meaning: 'Вбудована функція отримала аргумент поза областю визначення (напр. sqrt від’ємного числа, від’ємна розмірність).',
      cause: 'Неправильна математична область визначення або від’ємна розмірність масиву.',
      fix: 'Перевіряйте аргументи перед викликом.',
    },
    'member-fn-not-found': {
      title: 'Функцію-член не знайдено',
      meaning: 'Викликано метод, який компонент або інтерфейс не надає.',
      cause: 'Ім’я методу з помилкою, виклик на invalid, неправильний тип компонента або відсутній метод у цій версії прошивки.',
      fix: 'Переконайтеся, що метод існує для цього об’єкта/ОС; перевіряйте об’єкти invalid перед викликом.',
    },
    'interface-not-member': {
      title: 'Інтерфейс не є членом компонента',
      meaning: 'Запитано інтерфейс, який компонент не реалізує.',
      cause: 'Виклик GetInterface() для інтерфейсу, якого об’єкт не має, або неправильне ім’я інтерфейсу.',
      fix: 'Використовуйте інтерфейс, який компонент дійсно надає.',
    },
    'component-class-not-found': {
      title: 'Клас компонента / вузла не знайдено',
      meaning: 'CreateObject / createChild використали клас або тип вузла, який не існує.',
      cause: 'Рядок типу з помилкою або в неправильному регістрі, або компонент не оголошено/не зареєстровано в пакеті.',
      fix: 'Виправте рядок типу (з урахуванням регістру); переконайтеся, що XML компонента включено до застосунку.',
    },
    'sg-field-type-mismatch': {
      title: 'Невідповідність типу поля SceneGraph',
      meaning: 'Значення, присвоєне полю вузла, не відповідало оголошеному типу поля.',
      cause: 'Присвоєння, напр., String полю int/uri або Array полю assocarray через setField/addReplace.',
      fix: 'Присвойте значення, що відповідає оголошеному типу інтерфейсу поля, або виправте тип поля в XML компонента.',
    },
    'sg-nonexistent-field': {
      title: 'Встановлення неіснуючого поля SceneGraph',
      meaning: 'Присвоєння полю вузла, яке тип вузла не оголошує (мовчазно ігнорується).',
      cause: 'Ім’я поля з помилкою або поле, не визначене в `<interface>` XML компонента.',
      fix: 'Використовуйте оголошене ім’я поля (з урахуванням регістру) або додайте поле до інтерфейсу XML компонента.',
    },
    'component-call-arg-count': {
      title: 'Виклик компонента має неправильну кількість параметрів',
      meaning: 'Вбудований метод компонента було викликано з неправильною кількістю аргументів.',
      cause: 'Кількість аргументів, що не відповідає сигнатурі методу ifXXX.',
      fix: 'Узгодьте з задокументованою сигнатурою методу.',
    },
    'rendezvous-aborted': {
      title: 'Rendezvous перервано',
      meaning: 'Міжпотоковий доступ до вузла не вдався, оскільки цільовий вузол був invalid або зник.',
      cause: 'Доступ до вузла, що належить іншому потоку, який було знищено або який завис (напр. глобальний вузол, втрачений після тривалого відтворення).',
      fix: 'Уникайте частих міжпотокових операцій з вузлами; перевіряйте на null перед доступом; профілюйте за допомогою `logrendezvous` / `sgperf`.',
    },
    'rendezvous-block': {
      title: 'Rendezvous SceneGraph (блокування потоку)',
      meaning: 'Точка синхронізації між потоком рендерингу ↔ потоком задач; часті блокують потік рендерингу.',
      cause: 'Потік Task читає/записує поля вузлів потоку рендерингу по одному.',
      fix: 'Групуйте доступ до полів за допомогою getFields/setFields; мінімізуйте міжпотоковий доступ до вузлів.',
    },
    'execution-timeout': {
      title: 'Перевищення часу виконання (скрипт виконувався занадто довго)',
      meaning: 'Код виконувався занадто довго в потоці (потік рендерингу має обмеження в кілька секунд).',
      cause: 'Важкі цикли, розбір великого JSON або синхронний ввід-вивід у потоці рендерингу чи Task.',
      fix: 'Перенесіть важку роботу до вузла Task; розбийте на частини або зробіть асинхронною.',
    },
    'too-many-task-threads': {
      title: 'Забагато потоків задач',
      meaning: 'Перевищено ліміт одночасних потоків Task.',
      cause: 'Створення вузлів Task у циклі без повторного використання чи очищення.',
      fix: 'Повторно використовуйте/об’єднуйте вузли Task у пул; обмежте паралелізм; дозвольте задачам завершитися.',
    },
    'wait-on-non-port': {
      title: 'Очікування об’єкта без порту повідомлень',
      meaning: '`wait()` було викликано для об’єкта, у якого відсутній ifMessagePort.',
      cause: 'Очікування неправильного об’єкта замість roMessagePort.',
      fix: 'Очікуйте лише на roMessagePort.',
    },
    'formatjson-nested': {
      title: 'Вкладене/циклічне посилання FormatJSON',
      meaning: 'FormatJSON завершився помилкою через циклічне посилання або вкладеність глибшу за 256 рівнів.',
      cause: 'Циклічний граф об’єктів або непідтримуваний тип значення (напр. roList) у дереві.',
      fix: 'Розірвіть цикли посилань; тримайте вкладеність нижче 256; серіалізуйте лише підтримувані типи (AA, array, string, number, boolean).',
    },
    'parsejson-failed': {
      title: 'ParseJSON завершився помилкою',
      meaning: 'ParseJSON не зміг розібрати вхідний рядок (повертає invalid).',
      cause: 'Порожній вхід/пробіли (напр. порожнє тіло HTTP-відповіді), неправильний JSON або аргумент, що не є рядком.',
      fix: 'Перевіряйте на порожній/недійсний вхід перед ParseJSON; перевірте джерело (спершу перевірте тіло/довжину HTTP).',
    },
    'file-write-failed': {
      title: 'Не вдалося записати файл',
      meaning: 'Файл не вдалося відкрити для запису (WriteAsciiFile / roCreateFile).',
      cause: 'Запис поза записуваним розташуванням — записуваними є лише `tmp:/` та `cachefs:/` (`pkg:/` доступний лише для читання) — або відсутній каталог / переповнений диск.',
      fix: 'Записуйте лише до `tmp:/` або `cachefs:/`; переконайтеся, що батьківський шлях існує.',
    },
    'stack-overflow': {
      title: 'Переповнення стека',
      meaning: 'Стек викликів вичерпано.',
      cause: 'Необмежена або дуже глибока рекурсія (Roku переповнюється після ~31 вкладеного виклику).',
      fix: 'Додайте базовий випадок; перетворіть глибоку рекурсію на ітерацію.',
    },
    'out-of-memory': {
      title: 'Недостатньо пам’яті',
      meaning: 'Виділення пам’яті не вдалося; купу вичерпано.',
      cause: 'Великі структури даних, витоки або утримувані вузли/текстури; величезне формування рядків у циклі.',
      fix: 'Звільняйте посилання, зменшуйте розмір даних, повторно використовуйте вузли; передавайте потоком/розбивайте на частини велику роботу з рядками.',
    },
    'string-too-long': {
      title: 'Рядок занадто довгий',
      meaning: 'Рядок перевищив максимальну довжину.',
      cause: 'Конкатенація необмеженого вводу.',
      fix: 'Обмежте або розділіть довжину рядка.',
    },
    'syntax-error': {
      title: 'Синтаксична помилка',
      meaning: 'Вихідний код не вдалося скомпілювати.',
      cause: 'Одруки, незбалансовані блоки або неправильні токени.',
      fix: 'Виправте синтаксис у вказаному рядку/стовпці; компілюйте локально перед сайдлоадингом.',
    },
    'compile-error-generic': {
      title: 'Помилка компіляції',
      meaning: 'Компілятор відхилив один або більше рядків до запуску застосунку.',
      cause: 'Одрук, відсутнє ключове слово або неправильно сформований вираз.',
      fix: 'Виправте кожен вказаний `line N:` у названому файлі.',
    },
    'unterminated-block': {
      title: 'Незавершений блок',
      meaning: 'Керуючий блок (FOR/NEXT, IF/ENDIF, WHILE/ENDWHILE) не має закриваючого ключового слова.',
      cause: 'Відсутнє або невідповідне `end if` / `next` / `end while`.',
      fix: 'Збалансуйте кожне ключове слово відкриття блоку з відповідним закриттям.',
    },
    'xml-parse-error': {
      title: 'Помилка розбору XML компонента',
      meaning: 'Файл XML компонента SceneGraph не вдалося розібрати або він має дефект.',
      cause: 'Неправильна розмітка, неправильний тег або неправильне посилання field/interface/script у компоненті.',
      fix: 'Перевірте розмітку .xml та виправте визначення компонента.',
    },
    'no-manifest': {
      title: 'Немає manifest — недійсний пакет',
      meaning: 'У завантаженому zip відсутній дійсний manifest.',
      cause: 'manifest відсутній або не знаходиться в корені архіву.',
      fix: 'Розмістіть дійсний файл `manifest` у корені zip.',
    },
    'unused-variable': {
      title: 'Невикористана змінна',
      meaning: 'Оголошена змінна — часто параметр функції або обробника подій — ніколи не використовується.',
      cause: 'Параметр обробника (`msg`/`event`/`field`) або локальна змінна, на яку тіло функції ніколи не посилається.',
      fix: 'Видаліть її, якщо вона справді не використовується; її безпечно залишати у релізі. Обов’язкові параметри сигнатури зворотного виклику можна залишити як є.',
    },
    'brightscript-warning': {
      title: 'Попередження BrightScript',
      meaning: 'Компілятор BrightScript видав нефатальне попередження.',
      cause: 'Проблема рівня лінтера (невикористаний код, застарілий шаблон), яка не зупиняє виконання.',
      fix: 'Перегляньте названу функцію/файл — попередження безпечні для виконання, але часто вказують на мертвий код чи помилки.',
    },
    'http-unsupported-protocol': {
      title: 'Непідтримуваний протокол (-1)',
      meaning: 'Схема URL не підтримується передачею.',
      cause: 'Неправильно сформований URL або неправильна схема.',
      fix: 'Використовуйте підтримуваний URL http(s)://.',
    },
    'http-resolve-host': {
      title: 'Не вдалося визначити хост (-6)',
      meaning: 'Не вдалося виконати DNS-розв’язання хоста запиту.',
      cause: 'Неправильне ім’я хоста, відсутність мережі або збій DNS.',
      fix: 'Перевірте URL/хост та мережеве з’єднання.',
    },
    'http-connect': {
      title: 'Не вдалося підключитися (-7)',
      meaning: 'Не вдалося встановити TCP-з’єднання з хостом/проксі.',
      cause: 'Сервер вимкнено, неправильний порт або брандмауер.',
      fix: 'Перевірте доступність кінцевої точки/порту.',
    },
    'http-timeout': {
      title: 'Час очікування HTTP-запиту вичерпано (-28)',
      meaning: 'Запит перевищив час очікування.',
      cause: 'Повільний або недоступний сервер, або замалий час очікування.',
      fix: 'Збільште час очікування; повторіть спробу; перевірте сервер.',
    },
    'http-ssl-peer': {
      title: 'Не вдалося перевірити SSL-вузол (-51)',
      meaning: 'TLS-сертифікат сервера не пройшов перевірку.',
      cause: 'Прострочений, самопідписаний або невідповідний сертифікат.',
      fix: 'Виправте ланцюжок сертифікатів; вимикайте EnablePeerVerification(false) лише для тестування.',
    },
    'http-ca-cert': {
      title: 'Файл CA-сертифіката неправильний/відсутній (-77)',
      meaning: 'Не вдалося завантажити набір CA.',
      cause: 'Відсутній або неправильний шлях SetCertificatesFile.',
      fix: 'Встановіть `common:/certs/ca-bundle.crt` та викличте InitClientCertificates().',
    },
    'deploy-update-check-required': {
      title: 'Пристрій має перевірити наявність оновлень',
      meaning: 'Пристрій відмовляє у з’єднаннях, доки не перевірить наявність системного оновлення.',
      cause: 'Очікує перевірки оновлення прошивки Roku.',
      fix: 'На пристрої: Settings → System → System update → Check now.',
    },
    'deploy-unauthorized': {
      title: 'Неавторизовано (неправильний пароль розробника)',
      meaning: 'Сервер розробника відхилив облікові дані.',
      cause: 'Неправильний пароль розробника, або режим розробника вимкнено.',
      fix: 'Встановіть правильний пароль; увімкніть режим розробника на пристрої.',
    },
    'deploy-connection-reset': {
      title: 'Скидання з’єднання під час розгортання',
      meaning: 'Пристрій розірвав сокет посеред розгортання.',
      cause: 'Пристрій зайнятий або потребує оновлення, або стався розрив мережі.',
      fix: 'Повторіть спробу; перевірте наявність оновлень; перевірте мережу.',
    },
    'stop-statement': {
      title: 'Досягнуто оператора STOP',
      meaning: 'Виконання призупинено, оскільки оператор `stop` перевів застосунок у Micro Debugger.',
      cause: 'Залишений налагоджувальний оператор `stop` у коді.',
      fix: 'Видаліть `stop` перед релізом; використовуйте `continue`/`step` для продовження.',
    },
    'cant-continue': {
      title: 'Неможливо продовжити',
      meaning: 'Налагоджувач не може продовжити — потік завершився через фатальну помилку.',
      cause: 'Невідновна помилка виконання, або потік завершився.',
      fix: 'Перезапустіть застосунок та виправте рядок, що спричиняє збій (див. трасування вище).',
    },
    'console-in-use': {
      title: 'З’єднання консолі вже використовується',
      meaning: 'Порт налагодження telnet (8085) вже зайнятий іншим клієнтом.',
      cause: 'Відкрито другу сесію налагоджувача/telnet до пристрою.',
      fix: 'Закрийте інші сесії telnet/VS Code до пристрою.',
    },
    'app-crash-exit': {
      title: 'Застосунок завершив роботу через збій BrightScript',
      meaning: 'Процес застосунку завершився, оскільки потік BrightScript зазнав збою (неперехоплена помилка виконання).',
      cause: 'Неперехоплена помилка виконання в потоці без обробника.',
      fix: 'Перегляньте збій + трасування в Моніторі консолі; захистіть проблемний виклик за допомогою try/catch або виправте проблемний рядок.',
    },
    'ts-hbc-not-permitted': {
      title: 'Compiled Hermes bytecode refused', // i18n-todo
      meaning: "The app's manifest ts_path points at a Hermes bytecode file (.hbc) and this device will not run it; the app exits right after launch.", // i18n-todo
      cause: 'The package was built with `rk dev --compile-ts` (or a dist-build bytecode bundle) and the device has no Roku-issued rsg_typescript token.', // i18n-todo
      fix: 'Build and sideload the JavaScript bundle instead (`rk dev --no-sideload`, zip dist-dev/pkg-dir). Bytecode needs a per-device token Roku issues out of band.', // i18n-todo
    },
    'ts-debugger-wait-timeout': {
      title: 'No TypeScript debugger connected in time', // i18n-todo
      meaning: 'The app was launched with inspect=true, waited about five seconds for a debugger on port 9999, and then continued without one.', // i18n-todo
      cause: 'Nothing connected to the Hermes inspector during the wait window.', // i18n-todo
      fix: 'Attach the TS Debugger before launching, or launch without the inspect flag if you do not need to break on startup.', // i18n-todo
    },
    'ts-debugger-wait': {
      title: 'Waiting for a TypeScript debugger', // i18n-todo
      meaning: 'The app is holding its TypeScript program until a debugger connects on port 9999 (launched with inspect=true).', // i18n-todo
      cause: 'Expected when a debugger launch is requested; it is not an error.', // i18n-todo
      fix: 'Nothing to fix. Connect a debugger within the window or wait for the timeout line.', // i18n-todo
    },
    'ts-debugger-connected': {
      title: 'TypeScript debugger connected', // i18n-todo
      meaning: 'A Chrome DevTools Protocol client connected to the Hermes inspector and the program resumed.', // i18n-todo
      cause: 'A debugger attached during the inspect wait window.', // i18n-todo
      fix: 'Nothing to fix.', // i18n-todo
    },
    'ts-component-render-error': {
      title: 'A TypeScript component threw while rendering', // i18n-todo
      meaning: "A component function threw inside the SDK's ErrorBoundary; that anchor renders nothing and the rest of the app keeps running.", // i18n-todo
      cause: 'An exception in a component body or in a reactive expression (often reading a property of an undefined input or a missing node).', // i18n-todo
      fix: "Read the stack printed after this line; decode it against the build's source map (`rk decode-stack`) to get the .tsx line, and guard the input.", // i18n-todo
    },
    'ts-uncaught-exception': {
      title: 'Uncaught TypeScript exception', // i18n-todo
      meaning: 'The TypeScript program ended on an uncaught JavaScript exception; this line names the build\'s source-map SHA. The frames are printed only when the app calls enableExceptionTagging(); while the TypeScript Debugger is attached, its Errors carry them.', // i18n-todo
      cause: 'An exception escaped every handler on the Program thread.', // i18n-todo
      fix: "Decode the stack with the matching build's source map (`rk decode-stack`), then add a try/catch or fix the faulting expression.", // i18n-todo
    },
    'ts-sourcemap-tag': {
      title: 'Source-map-tagged stack trace', // i18n-todo
      meaning: 'The stack above this tag was produced by a build whose source map has this SHA; the tag lets a decoder pick the right map.', // i18n-todo
      cause: "enableExceptionTagging() is on, so every Error.stack carries its build's SHA.", // i18n-todo
      fix: 'Nothing to fix. Keep the dist-*/bundle/source/compiled map of that build to decode the frames.', // i18n-todo
    },
  },

  // Distinct catalog category values (BrsErrorCategory). Keys == English category string;
  // values are natural short Ukrainian labels.
  errorCategories: {
    'Type/Runtime': 'Тип/Виконання',
    'SceneGraph/Component': 'SceneGraph/Компонент',
    'Threading/Rendezvous': 'Потоки/Rendezvous',
    'JSON': 'JSON',
    'Memory': 'Пам’ять',
    'Syntax/Compile': 'Синтаксис/Компіляція',
    'Network/HTTP': 'Мережа/HTTP',
    'Deploy': 'Розгортання',
    'Debugger': 'Налагоджувач',
    'TypeScript/Hermes': 'TypeScript/Hermes', // i18n-todo
    'Other': 'Інше',
  },
};
