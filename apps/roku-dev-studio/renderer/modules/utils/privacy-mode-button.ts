/**
 * The Privacy Mode button (`.privacy-mode-btn[data-privacy-off]`, see design-tokens.css) is only visible
 * while <body> carries `privacy-mode`; clicking it turns Privacy Mode off for the whole app. Every window
 * calls this once with its own preload's `setPrivacyMode(false)` — main flips the state, updates the menu
 * and broadcasts, so each window's body class (and therefore each button) follows in lockstep.
 */
export function wirePrivacyModeButtons(turnOff: () => unknown): void {
  document.querySelectorAll<HTMLElement>('[data-privacy-off]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void turnOff();
    });
  });
}
