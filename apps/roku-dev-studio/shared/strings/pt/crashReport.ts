/** Crash Report strings — PT catalog. Mirrors ../crashReport.ts: same keys, order, nesting and function signatures. */
export const crashReport = {
  title: 'O Roku Dev Studio encontrou um erro',
  description: 'Descrição',
  errorSection: 'Stack trace',
  environmentSection: 'Ambiente',
  stepsToReproduce: 'Passos para reproduzir',
  stepsToReproducePlaceholder: 'Adicione os passos aqui',
  reportOnGithub: 'Reportar no GitHub',
  copyCrashInfo: 'Copiar informações da falha',
  copyAsMarkdown: 'Copiar como Markdown',
  moreCopyOptions: 'Mais opções de cópia',
  appVersionLabel: 'Versão do app',
  platformLabel: 'SO / Plataforma',
  windowLabel: 'Janela',
  issueTitle: (errorType: string, message: string): string => `[Crash] ${errorType}: ${message}`
} as const;
