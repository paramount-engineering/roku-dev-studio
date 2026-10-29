/**
 * Frame options for the child windows that draw the app's own title strip
 * (renderer/modules/utils/window-title-strip.ts): Ports, Static Channel Analysis, Fiddle, Log File Viewer,
 * Network Session Viewer, Action Scripts Viewer. Settings and About keep their native bars.
 *
 * The strip exists so the Privacy Mode button can sit in the FRAME next to the window controls (user
 * decision, 2026-10-29). macOS keeps the real traffic lights over the strip (hiddenInset, lights centred
 * in it); Windows/Linux keep native min/max/close through Chromium's title-bar overlay on the right, and
 * the strip's own content stays clear of it (see the .is-overlay-controls padding in design-tokens.css).
 */
import type { BrowserWindowConstructorOptions } from 'electron';

/** Strip height in CSS px — keep in sync with `--title-strip-height` in renderer/design-tokens.css. */
export const CHILD_TITLE_STRIP_HEIGHT = 38;
const TRAFFIC_LIGHT_HEIGHT = 14;

export function childWindowFrameOptions(): Pick<BrowserWindowConstructorOptions, 'titleBarStyle' | 'trafficLightPosition' | 'titleBarOverlay'> {
  if (process.platform === 'darwin') {
    return {
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 14, y: Math.round(CHILD_TITLE_STRIP_HEIGHT / 2 - TRAFFIC_LIGHT_HEIGHT / 2) }
    };
  }
  // Colours mirror --bg-primary / --text-secondary; main cannot read the stylesheet.
  return { titleBarStyle: 'hidden', titleBarOverlay: { color: '#0e0e14', symbolColor: '#9fa8bd', height: CHILD_TITLE_STRIP_HEIGHT } };
}
