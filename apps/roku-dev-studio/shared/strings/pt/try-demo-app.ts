/** "Try Demo App" strings — PT catalog. Mirrors ../try-demo-app.ts: same keys, order, nesting and function signatures. */
export const tryDemoApp = {
  modalTitle: 'Experimente o Showcase do Roku Dev Studio',
  explainer:
    'Explore tudo o que o Roku Dev Studio pode fazer, sem precisar de um app seu. Este app incluído exercita o Controle remoto, o App Connector (chamadas de função reais nos dois sentidos), o tráfego do Network Inspector, as descobertas do Console Monitor e o controle por MCP/agentes de IA.',
  postLaunchHeading: 'Depois que ele iniciar, veja onde olhar:',
  // Inline `<strong>`/`<code>` markup, inserted as raw HTML by the modal (not escaped) —
  // same convention as shared/strings/network-inspector.ts's hint functions.
  postLaunchTips: [
    '<strong>Controle remoto:</strong> navegue pela lista inicial e reproduza um stream de vídeo real.',
    '<strong>App Connector:</strong> conecte na porta <code>49200</code> e chame <code>PlayContentById</code>, <code>SetProxy</code>, <code>TriggerConsoleFinding</code> e mais 11 funções.',
    '<strong>Network Inspector:</strong> chame <code>PingHealthCheck</code>, <code>SubmitTelemetryEvent</code> ou <code>SimulateNetworkError</code> pelo App Connector para gerar tráfego ao vivo.',
    '<strong>Console Monitor:</strong> chame <code>TriggerConsoleFinding</code> pelo App Connector para exibir descobertas reais de BrightScript.',
    '<strong>MCP / agente de IA:</strong> a partir de um cliente conectado via MCP, chame a ferramenta <code>app_function</code> com <code>SearchCatalog</code> ou <code>PlayContentById</code>.',
  ],
  // Two demo apps — the BrightScript Showcase and the TypeScript (RSG 2.0) Showcase TS. Equal cards,
  // one-line descriptions, no badges; the OS gate reason stays on one line (owner decisions 7 + 9).
  appPickerLabel: 'App de demonstração',
  appBrsTitle: 'Showcase',
  appBrsDesc: 'A demonstração em BrightScript.',
  appBrsReq: 'Qualquer Roku em modo de desenvolvedor',
  appTsTitle: 'Showcase TS',
  appTsDesc: 'TypeScript · Painel de detalhes RSG 2.0 · Depurador TS',
  appTsReq: 'Roku OS 16 ou posterior',
  appTsBlocked: (version: string): string => `Exige Roku OS 16 · o dispositivo usa ${version}`,
  appTsBlockedTitle: (version: string): string => `O Showcase TS exige Roku OS 16 ou posterior. Este dispositivo usa ${version}.`,
  postLaunchTipsTs: [
    '<strong>Dev App:</strong> o selo <code>RSG 2.0</code> marca o app TypeScript; ative Conexão automática → <strong>TS</strong> para anexar o depurador a cada inicialização.',
    '<strong>App Connector:</strong> tudo o que foi listado acima, mais <code>TriggerTsCrash</code>, <code>AllocateHeap</code> e <code>GetTsState</code>.',
    '<strong>Portas → Depurador TypeScript:</strong> avalie <code>showcase.state()</code>, pause para ver os quadros <code>.tsx</code>, defina um ponto de interrupção em <code>src/components/showcase-shelf.tsx:98</code>.',
    '<strong>Console Monitor:</strong> após <code>TriggerTsCrash</code>, a falha aparece em TypeScript/Hermes com o SHA do seu source map; <code>decode_stack_trace</code> mapeia os quadros para linhas <code>.tsx</code>.',
  ],
  settingsLink: 'Desative isto em Configurações',
  settingsLinkAria: 'Abrir Configurações para desativar o botão Try Demo App',
  deviceSelectLabel: 'Dispositivo',
  deviceSelectPlaceholder: 'Selecione um dispositivo',
  noDevicesText: 'Nenhum dispositivo em modo de desenvolvedor encontrado. Descubra ou adicione um primeiro.',
  launchBtn: 'Sideload e iniciar',
  launchBtnBusy: 'Fazendo sideload…',
  toastSuccess: 'App de demonstração iniciado.',
  toastFailure: (message: string): string => `Não foi possível iniciar o app de demonstração: ${message}`,
  errDeviceNotFound: 'Selecione um dispositivo primeiro.',
  errNoPasswordAvailable: 'Nenhuma senha de desenvolvedor disponível para este dispositivo.',
  errPackageFailed: (message: string): string => `Não foi possível empacotar o app de demonstração: ${message}`,
  errSideloadFailed: 'Falha no sideload.',
} as const;
