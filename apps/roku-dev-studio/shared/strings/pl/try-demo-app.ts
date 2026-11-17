/**
 * Polish (pl) translation of the "Try Demo App" modal strings.
 * Sibling of ../try-demo-app.ts — same `tryDemoApp` shape, keys, order, and function
 * signatures. Only literal display text is translated.
 */
export const tryDemoApp = {
  modalTitle: 'Wypróbuj Roku Dev Studio Showcase',
  explainer:
    'Poznaj wszystko, co potrafi Roku Dev Studio, bez własnej aplikacji. Ta dołączona aplikacja ćwiczy Zdalne sterowanie, App Connector (prawdziwe dwukierunkowe wywołania funkcji), ruch Network Inspector, wyniki Console Monitor oraz sterowanie przez MCP/agentów AI.',
  postLaunchHeading: 'Po uruchomieniu zwróć uwagę na:',
  // Inline `<strong>`/`<code>` markup, inserted as raw HTML by the modal (not escaped) —
  // same convention as shared/strings/network-inspector.ts's hint functions.
  postLaunchTips: [
    '<strong>Zdalne sterowanie:</strong> poruszaj się po liście Home i odtwórz prawdziwy strumień wideo.',
    '<strong>App Connector:</strong> połącz się na porcie <code>49200</code> i wywołaj <code>PlayContentById</code>, <code>SetProxy</code>, <code>TriggerConsoleFinding</code> oraz 11 innych funkcji.',
    '<strong>Network Inspector:</strong> wywołaj <code>PingHealthCheck</code>, <code>SubmitTelemetryEvent</code> lub <code>SimulateNetworkError</code> z App Connector, aby wygenerować ruch na żywo.',
    '<strong>Console Monitor:</strong> wywołaj <code>TriggerConsoleFinding</code> z App Connector, aby zobaczyć prawdziwe wyniki BrightScript.',
    '<strong>MCP / agent AI:</strong> z klienta połączonego przez MCP wywołaj narzędzie <code>app_function</code> dla <code>SearchCatalog</code> lub <code>PlayContentById</code>.',
  ],
  // Two demo apps — the BrightScript Showcase and the TypeScript (RSG 2.0) Showcase TS. Equal cards,
  // one-line descriptions, no badges; the OS gate reason stays on one line (owner decisions 7 + 9).
  appPickerLabel: 'Aplikacja demo',
  appBrsTitle: 'Showcase',
  appBrsDesc: 'Demo BrightScript.',
  appBrsReq: 'Dowolne Roku w Trybie programisty',
  appTsTitle: 'Showcase TS',
  appTsDesc: 'TypeScript · panel szczegółów RSG 2.0 · TS Debugger',
  appTsReq: 'Roku OS 16 lub nowszy',
  appTsBlocked: (version: string): string => `Wymaga Roku OS 16 · urządzenie ma ${version}`,
  appTsBlockedTitle: (version: string): string => `Showcase TS wymaga Roku OS 16 lub nowszego. To urządzenie ma ${version}.`,
  postLaunchTipsTs: [
    '<strong>Dev App:</strong> plakietka <code>RSG 2.0</code> oznacza aplikację TypeScript; włącz Automatyczne połączenie → <strong>TS</strong>, aby podłączać debugger przy każdym uruchomieniu.',
    '<strong>App Connector:</strong> wszystko powyższe plus <code>TriggerTsCrash</code>, <code>AllocateHeap</code> i <code>GetTsState</code>.',
    '<strong>Porty → TypeScript Debugger:</strong> oblicz <code>showcase.state()</code>, wstrzymaj, aby zobaczyć ramki <code>.tsx</code>, ustaw punkt przerwania w <code>src/components/showcase-shelf.tsx:98</code>.',
    '<strong>Console Monitor:</strong> po <code>TriggerTsCrash</code> awaria trafia do TypeScript/Hermes z SHA mapy źródeł; <code>decode_stack_trace</code> mapuje ramki na wiersze <code>.tsx</code>.',
  ],
  settingsLink: 'Wyłącz to w Ustawieniach',
  settingsLinkAria: 'Otwórz Ustawienia, aby wyłączyć przycisk Wypróbuj Aplikację Demo',
  deviceSelectLabel: 'Urządzenie',
  deviceSelectPlaceholder: 'Wybierz urządzenie',
  noDevicesText: 'Nie znaleziono urządzeń w Trybie programisty. Najpierw wykryj lub dodaj urządzenie.',
  launchBtn: 'Wgraj i uruchom',
  launchBtnBusy: 'Wgrywanie…',
  toastSuccess: 'Aplikacja demo uruchomiona.',
  toastFailure: (message: string): string => `Nie udało się uruchomić aplikacji demo: ${message}`,
  errDeviceNotFound: 'Najpierw wybierz urządzenie.',
  errNoPasswordAvailable: 'Brak hasła programisty dla tego urządzenia.',
  errPackageFailed: (message: string): string => `Nie udało się spakować aplikacji demo: ${message}`,
  errSideloadFailed: 'Wgrywanie nie powiodło się.',
} as const;
