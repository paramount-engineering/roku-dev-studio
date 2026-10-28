import type { TelnetPanelElement } from '../../modules/telnet/telnet-console-panel.js';
import { isPanelConsoleAutoConnect } from '../../modules/utils/device-debugger-flag.js';

/** Don't hold an Install or Launch hostage to a console that won't answer. */
const CONNECT_WAIT_MS = 5000;

/**
 * Dev App "Auto Connect → Console/8085": before an Install or a Launch, open the Console connection
 * through the Console tab's own connect (so its status, buttons and scrollback follow), unless the
 * user unticked it for this device or it is connected already. Best-effort — the launch goes ahead
 * either way.
 */
export async function autoConnectConsoleBeforeLaunch(panel: HTMLElement): Promise<void> {
  if (!isPanelConsoleAutoConnect(panel)) return;
  const telnet = panel as unknown as TelnetPanelElement;
  if (telnet.isTelnetConnected?.() || !telnet.connectTelnet) return;
  try {
    await Promise.race([
      telnet.connectTelnet(),
      new Promise<void>((resolve) => setTimeout(resolve, CONNECT_WAIT_MS))
    ]);
  } catch {
    /* the Console tab shows its own error */
  }
}
