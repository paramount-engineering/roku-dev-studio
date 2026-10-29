/**
 * Privacy Mode state → EVERY window, present and future.
 *
 * Privacy Mode is a `privacy-mode` class on each window's <body>; the blur rules live in
 * renderer/design-tokens.css, which every window links. Two paths keep the class right:
 *
 *   1. `broadcastPrivacyModeToAllWindows` — on every change (File → Privacy Mode, the in-app toggle
 *      `SetPrivacyMode`, a Settings-window Save) it sends `IPC.PrivacyModeChanged` to each window for the
 *      renderers that also do data-level masking (Fiddle's <option> IPs, the Traffic Rules title) AND sets
 *      the body class directly, so a window with no listener (Ports, Static Analysis, Log Viewer, About)
 *      masks in lockstep too.
 *   2. `registerPrivacyModeForNewWindows` — a window opened while Privacy Mode is on gets the class as soon
 *      as it finishes loading. Before this, the Ports window showed the device IP in clear because it missed
 *      the broadcast that happened before it existed.
 *
 * Setting the class from main (`executeJavaScript`) is deliberate: it needs no preload or renderer code per
 * window, so a new window is covered by linking design-tokens.css and nothing else.
 */

import type { App, WebContents } from 'electron';
import { IPC } from '../shared/ipc/channels';

const { BrowserWindow } = require('electron') as typeof import('electron');

function setPrivacyBodyClass(wc: WebContents, enabled: boolean): void {
  if (wc.isDestroyed()) return;
  wc.executeJavaScript(`document.body && document.body.classList.toggle('privacy-mode', ${enabled ? 'true' : 'false'})`)
    .catch(() => { /* window is navigating or gone */ });
}

export function broadcastPrivacyModeToAllWindows(enabled: boolean): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
      win.webContents.send(IPC.PrivacyModeChanged, !!enabled);
      setPrivacyBodyClass(win.webContents, !!enabled);
    }
  }
}

/** Call once at startup; `isEnabled` reads the live app state. */
export function registerPrivacyModeForNewWindows(app: App, isEnabled: () => boolean): void {
  app.on('browser-window-created', (_event, win) => {
    win.webContents.on('did-finish-load', () => {
      if (isEnabled()) setPrivacyBodyClass(win.webContents, true);
    });
  });
}
