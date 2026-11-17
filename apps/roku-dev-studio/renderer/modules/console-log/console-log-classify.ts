/**
 * Log line severity / styling bucket (shared by Telnet console and log file viewer).
 */
export function classifyLogLine(text: string): string {
  if (/^─{4,} /.test(text)) return 'mark'; // Mark Log divider (telnet-console-panel)
  if (/error|exception/i.test(text)) return 'error';
  if (/warning|warn/i.test(text)) return 'warning';
  // Letter-bounded: `TriggerTsCrash` / `crashNonce=0` are not crashes; `EXIT_BRIGHTSCRIPT_CRASH` still is.
  if (/(?<![a-z])(?:crash(?:ed|es|ing)?|fatal)(?![a-z])/i.test(text)) return 'crash';
  if (/backtrace|stack:/i.test(text) || /^\s*#\d+/.test(text)) return 'backtrace';
  if (/info|\[debug\]/i.test(text)) return 'info';
  if (/debug/i.test(text)) return 'debug';
  return '';
}
