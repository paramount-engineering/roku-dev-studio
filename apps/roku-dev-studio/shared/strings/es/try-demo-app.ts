/**
 * Latin American Spanish (neutral) translation of the "Try Demo App" strings.
 * Sibling of ../try-demo-app.ts — same `tryDemoApp` shape, keys, order, and function signatures.
 */
export const tryDemoApp = {
  modalTitle: 'Pruebe el Showcase de Roku Dev Studio',
  explainer:
    'Explore todo lo que Roku Dev Studio puede hacer, sin necesidad de una app propia. Esta app incluida ejercita el Control remoto, App Connector (llamadas de función bidireccionales reales), el tráfico del Network Inspector, los hallazgos del Console Monitor y el control por MCP/agentes de IA.',
  postLaunchHeading: 'Una vez que se inicie, aquí es donde debe mirar:',
  // Inline `<strong>`/`<code>` markup, inserted as raw HTML by the modal (not escaped) —
  // same convention as shared/strings/network-inspector.ts's hint functions.
  postLaunchTips: [
    '<strong>Control remoto:</strong> recorra la lista de Inicio y reproduzca una transmisión de video real.',
    '<strong>App Connector:</strong> conéctese en el puerto <code>49200</code> y llame a <code>PlayContentById</code>, <code>SetProxy</code>, <code>TriggerConsoleFinding</code> y 11 funciones más.',
    '<strong>Network Inspector:</strong> llame a <code>PingHealthCheck</code>, <code>SubmitTelemetryEvent</code> o <code>SimulateNetworkError</code> desde App Connector para generar tráfico en vivo.',
    '<strong>Console Monitor:</strong> llame a <code>TriggerConsoleFinding</code> desde App Connector para mostrar hallazgos reales de BrightScript.',
    '<strong>MCP / agente de IA:</strong> desde un cliente conectado por MCP, llame a la herramienta <code>app_function</code> con <code>SearchCatalog</code> o <code>PlayContentById</code>.',
  ],
  // Two demo apps — the BrightScript Showcase and the TypeScript (RSG 2.0) Showcase TS. Equal cards,
  // one-line descriptions, no badges; the OS gate reason stays on one line (owner decisions 7 + 9).
  appPickerLabel: 'App de demostración',
  appBrsTitle: 'Showcase',
  appBrsDesc: 'La demostración en BrightScript.',
  appBrsReq: 'Cualquier Roku en Modo de desarrollador',
  appTsTitle: 'Showcase TS',
  appTsDesc: 'TypeScript · Panel de detalle RSG 2.0 · Depurador de TS',
  appTsReq: 'Roku OS 16 o posterior',
  appTsBlocked: (version: string): string => `Requiere Roku OS 16 · el dispositivo tiene ${version}`,
  appTsBlockedTitle: (version: string): string => `Showcase TS requiere Roku OS 16 o posterior. Este dispositivo tiene ${version}.`,
  postLaunchTipsTs: [
    '<strong>Dev App:</strong> el chip <code>RSG 2.0</code> marca la app de TypeScript; active Conexión automática → <strong>TS</strong> para conectar el depurador en cada inicio.',
    '<strong>App Connector:</strong> todo lo anterior más <code>TriggerTsCrash</code>, <code>AllocateHeap</code> y <code>GetTsState</code>.',
    '<strong>Puertos → Depurador de TypeScript:</strong> evalúe <code>showcase.state()</code>, pause para ver marcos <code>.tsx</code>, ponga un punto de interrupción en <code>src/components/showcase-shelf.tsx:98</code>.',
    '<strong>Console Monitor:</strong> tras <code>TriggerTsCrash</code>, el fallo aparece bajo TypeScript/Hermes con el SHA de su source map; <code>decode_stack_trace</code> asigna los marcos a líneas <code>.tsx</code>.',
  ],
  settingsLink: 'Desactivar esto en Configuración',
  settingsLinkAria: 'Abrir Configuración para desactivar el botón Try Demo App',
  deviceSelectLabel: 'Dispositivo',
  deviceSelectPlaceholder: 'Seleccione un dispositivo',
  noDevicesText: 'No se encontraron dispositivos en Modo de desarrollador. Primero descubra o agregue uno.',
  launchBtn: 'Sideload e iniciar',
  launchBtnBusy: 'Haciendo sideload…',
  toastSuccess: 'App de demostración iniciada.',
  toastFailure: (message: string): string => `No se pudo iniciar la app de demostración: ${message}`,
  errDeviceNotFound: 'Seleccione un dispositivo primero.',
  errNoPasswordAvailable: 'No hay contraseña de desarrollador disponible para este dispositivo.',
  errPackageFailed: (message: string): string => `No se pudo empaquetar la app de demostración: ${message}`,
  errSideloadFailed: 'El sideload falló.',
} as const;
