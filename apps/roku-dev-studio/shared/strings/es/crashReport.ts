/**
 * Latin American Spanish (neutral) translation of the Crash Report strings.
 * Sibling of ../crashReport.ts — same `crashReport` shape, keys, order, and function signatures.
 */
export const crashReport = {
  title: 'Roku Dev Studio encontró un error',
  description: 'Descripción',
  errorSection: 'Rastreo de pila',
  environmentSection: 'Entorno',
  stepsToReproduce: 'Pasos para reproducir',
  stepsToReproducePlaceholder: 'Agregue los pasos aquí',
  reportOnGithub: 'Reportar en GitHub',
  copyCrashInfo: 'Copiar información del fallo',
  copyAsMarkdown: 'Copiar como Markdown',
  moreCopyOptions: 'Más opciones de copia',
  appVersionLabel: 'Versión de la app',
  platformLabel: 'SO / Plataforma',
  windowLabel: 'Ventana',
  issueTitle: (errorType: string, message: string): string => `[Crash] ${errorType}: ${message}`
} as const;
