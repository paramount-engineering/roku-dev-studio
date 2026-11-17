/** Crash Report strings — UK catalog. Mirrors ../crashReport.ts — same shape, keys, order and function signatures;
 *  only literal display text is translated. */
export const crashReport = {
  title: 'Roku Dev Studio зіткнувся з помилкою',
  description: 'Опис',
  errorSection: 'Трасування стека',
  environmentSection: 'Середовище',
  stepsToReproduce: 'Кроки для відтворення',
  stepsToReproducePlaceholder: 'Додайте кроки тут',
  reportOnGithub: 'Повідомити на GitHub',
  copyCrashInfo: 'Копіювати відомості про збій',
  copyAsMarkdown: 'Копіювати як Markdown',
  moreCopyOptions: 'Більше варіантів копіювання',
  appVersionLabel: 'Версія застосунку',
  platformLabel: 'ОС / Платформа',
  windowLabel: 'Вікно',
  issueTitle: (errorType: string, message: string): string => `[Crash] ${errorType}: ${message}`
} as const;
