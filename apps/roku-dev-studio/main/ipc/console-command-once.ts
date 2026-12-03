/**
 * One text-console command from main — the Packager's 8080 `genkey`, MCP `ecp_query` with a `telnet:`
 * endpoint — over any of the three held console pools (local TCP in telnet-handlers, relay HTTP + poll
 * in remote-handlers, RCE WebSocket in rce-handlers): connect (reusing a socket a Ports window holds —
 * the console is single-client) → wait out a fresh dial's banner → send → collect until the reply
 * reads complete → disconnect (a no-op while the window holds it). The pools differ only in transport,
 * so each hands its connect / send / tap / disconnect in here instead of copying this loop.
 */
const { systemTelnetReplyComplete, stripSystemTelnetReply } = require('roku-dev-studio-api');

export interface ConsoleOnce {
  connect: () => Promise<{ success: true; reused: boolean } | { success: false; error: string }>;
  send: (command: string) => Promise<{ success: boolean; error?: string }> | { success: boolean; error?: string };
  /** Subscribe to this console's text; returns the unsubscribe. */
  tap: (onData: (text: string) => void) => () => void;
  disconnect: () => Promise<unknown>;
}

export type ConsoleOnceResult = { success: boolean; data?: string; error?: string };

export async function runConsoleCommandOnce(
  c: ConsoleOnce,
  command: string,
  timeoutMs = 10000,
  isComplete: (sinceCommand: string) => boolean = systemTelnetReplyComplete
): Promise<ConsoleOnceResult> {
  const connected = await c.connect();
  if (!connected.success) return { success: false, error: connected.error };
  let buf = '';
  let sent = false;
  const reply = await new Promise<ConsoleOnceResult>((resolve) => {
    let done = false;
    const finish = (r: ConsoleOnceResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      untap();
      resolve(r);
    };
    const timer = setTimeout(() => finish({ success: true, data: stripSystemTelnetReply(buf, command) }), timeoutMs);
    const untap = c.tap((text) => {
      if (!sent) return;
      buf += text;
      if (isComplete(buf)) finish({ success: true, data: stripSystemTelnetReply(buf, command) });
    });
    // A fresh dial prints the banner first; give it a moment so it is not mistaken for the reply.
    setTimeout(async () => {
      sent = true;
      const w = await c.send(command);
      if (!w.success) finish({ success: false, error: w.error });
    }, connected.reused ? 0 : 1000);
  });
  await c.disconnect().catch(() => {});
  return reply;
}

/**
 * Main-side readers of one console stream kind (local, relay or RCE), keyed by connection id: the pool's data path
 * calls `emit`, and a `runConsoleCommandOnce` caller passes `tapFor(id)` as its `tap`. Windows still get the same
 * bytes over IPC; this is only for main's own one-shot consumers.
 */
export function createConsoleTaps(): { emit: (id: string, text: string) => void; tapFor: (id: string) => ConsoleOnce['tap'] } {
  const taps = new Set<(id: string, text: string) => void>();
  return {
    emit: (id, text) => {
      for (const t of taps) t(id, text);
    },
    tapFor: (id) => (onData) => {
      const t = (i: string, text: string) => { if (i === id) onData(text); };
      taps.add(t);
      return () => taps.delete(t);
    }
  };
}
