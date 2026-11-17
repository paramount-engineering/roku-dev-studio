/** "Try Demo App" strings — UK catalog. Mirrors ../try-demo-app.ts — same shape, keys, order and function signatures;
 *  only literal display text is translated. */
export const tryDemoApp = {
  modalTitle: 'Спробуйте Roku Dev Studio Showcase',
  explainer:
    'Дослідіть усе, що вміє Roku Dev Studio, без власного застосунку. Цей вбудований застосунок демонструє Пульт, App Connector (справжні двосторонні виклики функцій), трафік Network Inspector, знахідки Console Monitor і керування через MCP/ШІ-агентів.',
  postLaunchHeading: 'Після запуску ось куди дивитися:',
  // Inline `<strong>`/`<code>` markup, inserted as raw HTML by the modal (not escaped) —
  // same convention as shared/strings/network-inspector.ts's hint functions.
  postLaunchTips: [
    '<strong>Пульт:</strong> пересувайтеся списком Home і відтворіть справжній відеопотік.',
    '<strong>App Connector:</strong> підключіться до порту <code>49200</code> і викличте <code>PlayContentById</code>, <code>SetProxy</code>, <code>TriggerConsoleFinding</code> та ще 11 функцій.',
    '<strong>Network Inspector:</strong> викличте <code>PingHealthCheck</code>, <code>SubmitTelemetryEvent</code> або <code>SimulateNetworkError</code> з App Connector, щоб згенерувати живий трафік.',
    '<strong>Console Monitor:</strong> викличте <code>TriggerConsoleFinding</code> з App Connector, щоб побачити справжні знахідки BrightScript.',
    '<strong>MCP / ШІ-агент:</strong> із клієнта, підключеного через MCP, викличте інструмент <code>app_function</code> для <code>SearchCatalog</code> або <code>PlayContentById</code>.',
  ],
  // Two demo apps — the BrightScript Showcase and the TypeScript (RSG 2.0) Showcase TS. Equal cards,
  // one-line descriptions, no badges; the OS gate reason stays on one line (owner decisions 7 + 9).
  appPickerLabel: 'Демо-додаток',
  appBrsTitle: 'Showcase',
  appBrsDesc: 'Демо на BrightScript.',
  appBrsReq: 'Будь-який Roku у Developer Mode',
  appTsTitle: 'Showcase TS',
  appTsDesc: 'TypeScript · панель деталей RSG 2.0 · Налагоджувач TS',
  appTsReq: 'Roku OS 16 або новіша',
  appTsBlocked: (version: string): string => `Потрібна Roku OS 16 · на пристрої ${version}`,
  appTsBlockedTitle: (version: string): string => `Для Showcase TS потрібна Roku OS 16 або новіша. На цьому пристрої ${version}.`,
  postLaunchTipsTs: [
    '<strong>Dev App:</strong> позначка <code>RSG 2.0</code> вказує на застосунок TypeScript; увімкніть Автопідключення → <strong>TS</strong>, щоб підключати налагоджувач під час кожного запуску.',
    '<strong>App Connector:</strong> усе перелічене вище, а також <code>TriggerTsCrash</code>, <code>AllocateHeap</code> і <code>GetTsState</code>.',
    '<strong>Порти → Налагоджувач TypeScript:</strong> обчисліть <code>showcase.state()</code>, призупиніть, щоб побачити кадри <code>.tsx</code>, установіть точку зупинки в <code>src/components/showcase-shelf.tsx:98</code>.',
    '<strong>Console Monitor:</strong> після <code>TriggerTsCrash</code> збій потрапляє в розділ TypeScript/Hermes зі своїм SHA source map; <code>decode_stack_trace</code> зіставляє кадри з рядками <code>.tsx</code>.',
  ],
  settingsLink: 'Вимкнути це в Налаштуваннях',
  settingsLinkAria: 'Відкрити Налаштування, щоб вимкнути кнопку «Спробувати Демо-Додаток»',
  deviceSelectLabel: 'Пристрій',
  deviceSelectPlaceholder: 'Виберіть пристрій',
  noDevicesText: 'Пристроїв у Developer Mode не знайдено. Спершу знайдіть або додайте один.',
  launchBtn: 'Sideload і запуск',
  launchBtnBusy: 'Виконується sideload…',
  toastSuccess: 'Демо-додаток запущено.',
  toastFailure: (message: string): string => `Не вдалося запустити демо-додаток: ${message}`,
  errDeviceNotFound: 'Спершу виберіть пристрій.',
  errNoPasswordAvailable: 'Для цього пристрою немає пароля розробника.',
  errPackageFailed: (message: string): string => `Не вдалося спакувати демо-додаток: ${message}`,
  errSideloadFailed: 'Sideload не вдався.',
} as const;
