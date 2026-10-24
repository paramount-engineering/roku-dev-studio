/** Clock-time formatting that follows the OS 12-/24-hour preference. Chromium formats by locale
 *  alone (en-US → "01:05:09 PM" even with macOS's 24-Hour Time on); main reads the real preference
 *  (`systemHourCycle`) and it rides along on `getAppInfo`. Until that resolves, the locale default
 *  applies. */
let hourCycle: 'h12' | 'h23' | undefined;

void window.roku?.getAppInfo?.()
  .then((info: { hourCycle?: 'h12' | 'h23' | null } | undefined) => {
    hourCycle = info?.hourCycle ?? undefined;
  })
  .catch(() => {});

/** `HH:MM:SS` (or `hh:MM:SS AM/PM` when the system clock is 12-hour). */
export function formatClockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle });
}
