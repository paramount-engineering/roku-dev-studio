/** Romanian (ro) translation of the crash/exception report modal strings. Sibling of ../crashReport.ts — same
 *  `crashReport` shape, keys, order and function signatures; only literal display text is translated. */
export const crashReport = {
  title: 'Roku Dev Studio a întâmpinat o eroare',
  description: 'Descriere',
  errorSection: 'Urma stivei',
  environmentSection: 'Mediu',
  stepsToReproduce: 'Pași de reproducere',
  stepsToReproducePlaceholder: 'Adaugă pașii aici',
  reportOnGithub: 'Raportează pe GitHub',
  copyCrashInfo: 'Copiază informațiile despre eroare',
  copyAsMarkdown: 'Copiază ca Markdown',
  moreCopyOptions: 'Mai multe opțiuni de copiere',
  appVersionLabel: 'Versiune aplicație',
  platformLabel: 'SO / Platformă',
  windowLabel: 'Fereastră',
  issueTitle: (errorType: string, message: string): string => `[Crash] ${errorType}: ${message}`
} as const;
