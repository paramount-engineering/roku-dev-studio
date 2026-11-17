/**
 * Polish (pl) translation of the crash/exception report modal strings.
 * Sibling of ../crashReport.ts — same `crashReport` shape, keys, order, and function
 * signatures. Only literal display text is translated.
 */
export const crashReport = {
  title: 'Roku Dev Studio napotkało błąd',
  description: 'Opis',
  errorSection: 'Ślad stosu',
  environmentSection: 'Środowisko',
  stepsToReproduce: 'Kroki do odtworzenia',
  stepsToReproducePlaceholder: 'Dodaj kroki tutaj',
  reportOnGithub: 'Zgłoś na GitHub',
  copyCrashInfo: 'Kopiuj informacje o awarii',
  copyAsMarkdown: 'Kopiuj jako Markdown',
  moreCopyOptions: 'Więcej opcji kopiowania',
  appVersionLabel: 'Wersja aplikacji',
  platformLabel: 'System / platforma',
  windowLabel: 'Okno',
  issueTitle: (errorType: string, message: string): string => `[Crash] ${errorType}: ${message}`
} as const;
