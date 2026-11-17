/** Romanian (ro) translation of the "Try Demo App" strings. Sibling of ../try-demo-app.ts — same
 *  `tryDemoApp` shape, keys, order and function signatures; only literal display text is translated. */
export const tryDemoApp = {
  modalTitle: 'Încearcă Roku Dev Studio Showcase',
  explainer:
    'Explorează tot ce poate face Roku Dev Studio, fără a avea nevoie de o aplicație proprie. Această aplicație inclusă exersează Telecomanda, App Connector (apeluri de funcții reale, bidirecționale), traficul Network Inspector, constatările Console Monitor și controlul prin MCP/agenți AI.',
  postLaunchHeading: 'După ce se lansează, iată unde să te uiți:',
  // Inline `<strong>`/`<code>` markup, inserted as raw HTML by the modal (not escaped) —
  // same convention as shared/strings/network-inspector.ts's hint functions.
  postLaunchTips: [
    '<strong>Telecomandă:</strong> navighează prin lista Home și redă un flux video real.',
    '<strong>App Connector:</strong> conectează-te pe portul <code>49200</code> și apelează <code>PlayContentById</code>, <code>SetProxy</code>, <code>TriggerConsoleFinding</code> și încă 11 funcții.',
    '<strong>Network Inspector:</strong> apelează <code>PingHealthCheck</code>, <code>SubmitTelemetryEvent</code> sau <code>SimulateNetworkError</code> din App Connector pentru a genera trafic live.',
    '<strong>Console Monitor:</strong> apelează <code>TriggerConsoleFinding</code> din App Connector pentru a scoate la iveală constatări BrightScript reale.',
    '<strong>MCP / agent AI:</strong> dintr-un client conectat prin MCP, apelează instrumentul <code>app_function</code> pentru <code>SearchCatalog</code> sau <code>PlayContentById</code>.',
  ],
  // Two demo apps — the BrightScript Showcase and the TypeScript (RSG 2.0) Showcase TS. Equal cards,
  // one-line descriptions, no badges; the OS gate reason stays on one line (owner decisions 7 + 9).
  appPickerLabel: 'Aplicație demo',
  appBrsTitle: 'Showcase',
  appBrsDesc: 'Demo-ul BrightScript.',
  appBrsReq: 'Orice Roku în Developer Mode',
  appTsTitle: 'Showcase TS',
  appTsDesc: 'TypeScript · panou de detalii RSG 2.0 · Depanator TS',
  appTsReq: 'Roku OS 16 sau mai nou',
  appTsBlocked: (version: string): string => `Necesită Roku OS 16 · dispozitivul rulează ${version}`,
  appTsBlockedTitle: (version: string): string => `Showcase TS necesită Roku OS 16 sau mai nou. Acest dispozitiv rulează ${version}.`,
  postLaunchTipsTs: [
    '<strong>Dev App:</strong> eticheta <code>RSG 2.0</code> marchează aplicația TypeScript; pornește Conectare automată → <strong>TS</strong> pentru a atașa depanatorul la fiecare lansare.',
    '<strong>App Connector:</strong> toate cele de mai sus, plus <code>TriggerTsCrash</code>, <code>AllocateHeap</code> și <code>GetTsState</code>.',
    '<strong>Porturi → Depanator TypeScript:</strong> evaluează <code>showcase.state()</code>, pune în pauză pentru a vedea cadrele <code>.tsx</code>, setează un punct de întrerupere la <code>src/components/showcase-shelf.tsx:98</code>.',
    '<strong>Console Monitor:</strong> după <code>TriggerTsCrash</code>, blocarea apare sub TypeScript/Hermes cu SHA-ul source map-ului ei; <code>decode_stack_trace</code> mapează cadrele la linii <code>.tsx</code>.',
  ],
  settingsLink: 'Dezactivează asta din Setări',
  settingsLinkAria: 'Deschide Setările pentru a dezactiva butonul Try Demo App',
  deviceSelectLabel: 'Dispozitiv',
  deviceSelectPlaceholder: 'Selectează un dispozitiv',
  noDevicesText: 'Nu s-a găsit niciun dispozitiv în Developer Mode. Descoperă sau adaugă unul mai întâi.',
  launchBtn: 'Încarcă și lansează',
  launchBtnBusy: 'Se încarcă…',
  toastSuccess: 'Aplicația demo a fost lansată.',
  toastFailure: (message: string): string => `Nu s-a putut lansa aplicația demo: ${message}`,
  errDeviceNotFound: 'Selectează mai întâi un dispozitiv.',
  errNoPasswordAvailable: 'Nicio parolă de dezvoltator disponibilă pentru acest dispozitiv.',
  errPackageFailed: (message: string): string => `Nu s-a putut împacheta aplicația demo: ${message}`,
  errSideloadFailed: 'Încărcarea a eșuat.',
} as const;
