/**
 * The app-drawn title strip of a child window whose native title bar is hidden
 * (main/child-window-frame.ts): a draggable 38px bar holding the Privacy Mode button next to the window
 * controls and the window title centred, mirrored live from `document.title`. macOS: the real traffic
 * lights overlay the strip's left padding. Windows/Linux: the native min/max/close overlay sits on the
 * right; the strip pads for it.
 *
 * Mount once per window after the DOM exists; the window's own header stays below, untouched. The strip is
 * prepended to <body>: a flex-column body just gains a first child; a grid body needs one more `auto` row
 * (fiddle.css).
 */
import { applyI18n } from '@shared/strings/index.js';
import { wirePrivacyModeButtons } from './privacy-mode-button.js';

const EYE_OFF_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>';

export function mountWindowTitleStrip(turnOffPrivacy: () => unknown): HTMLElement {
  const strip = document.createElement('div');
  strip.className = `rds-title-strip ${/^Mac/i.test(navigator.platform) ? 'is-darwin' : 'is-overlay-controls'}`;
  // Fixed, trusted template (no runtime text inside).
  strip.innerHTML =
    '<button type="button" class="privacy-mode-btn" data-privacy-off title="Privacy Mode on — click to turn off" ' +
    'data-i18n-title="app.privacyModeOffTip" aria-label="Turn Off Privacy Mode" data-i18n-aria-label="app.privacyModeOffAria">' +
    EYE_OFF_SVG +
    '</button><span class="rds-title-strip-title"></span>';
  const titleEl = strip.querySelector('.rds-title-strip-title') as HTMLElement;
  const sync = (): void => {
    titleEl.textContent = document.title;
  };
  sync();
  // document.title writes land in <title>'s text node (or create the element) — watch <head>.
  new MutationObserver(sync).observe(document.head, { childList: true, characterData: true, subtree: true });
  document.body.prepend(strip);
  applyI18n(strip);
  wirePrivacyModeButtons(turnOffPrivacy);
  return strip;
}
