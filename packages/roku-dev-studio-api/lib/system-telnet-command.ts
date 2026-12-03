/**
 * One port-8080 console command, headless: dial, wait for the banner, send, collect until the
 * prompt comes back, close. Used where no held console pool exists (the CLI runner, the api's
 * `ecp_query` op outside Dev Studio). Dev Studio's main process has its own pooled collector in
 * main/ipc/telnet-handlers.ts and only shares the two pure helpers — the console is single-client,
 * so a fresh socket next to a Ports window's held one would starve.
 */

import type { Socket } from 'net';

const { connectRokuSystemTelnet, writeRokuTelnetLine } = require('./roku-telnet');

/** The console ends every reply with a fresh `>` prompt; before any reply the buffer holds echo only. */
function systemTelnetReplyComplete(sinceCommand: string): boolean {
  const t = sinceCommand.trim();
  return t.length > 0 && /(^|\n)>\s*$/.test(t);
}

/** Drop the echoed command, the connect banner (`<serial> (<model> - <os>)`), `>` prompts and blank edges. */
function stripSystemTelnetReply(raw: string, command: string): string {
  const lines = raw.replace(/\r/g, '').split('\n');
  const out: string[] = [];
  for (let line of lines) {
    line = line.replace(/^>\s*/, '');
    if (line.trim() === '' && out.length === 0) continue;
    if (line.trim() === command.trim()) continue;
    if (out.length === 0 && /^\S+ \(.+ - [\d.]+\)$/.test(line.trim())) continue;
    out.push(line);
  }
  while (out.length && out[out.length - 1].trim() === '') out.pop();
  return out.join('\n');
}

/**
 * @returns the same shape as an ECP `query()` so callers can swap one for the other.
 */
async function runSystemTelnetCommand(
  ip: string,
  command: string,
  opts: { timeoutMs?: number } = {}
): Promise<{ success: boolean; data?: string; error?: string }> {
  const timeoutMs = opts.timeoutMs ?? 10000;
  const conn: { success: boolean; socket?: Socket; error?: string } = await connectRokuSystemTelnet(ip);
  if (!conn.success || !conn.socket) return { success: false, error: conn.error || 'Could not open the console (port 8080)' };
  const socket = conn.socket;
  let buf = '';
  return new Promise((resolve) => {
    let done = false;
    let sentAt = -1;
    const finish = (result: { success: boolean; data?: string; error?: string }) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(bannerTimer);
      try { socket.destroy(); } catch { /* ignore */ }
      resolve(result);
    };
    const send = () => {
      if (done || sentAt >= 0) return;
      sentAt = buf.length;
      const w = writeRokuTelnetLine(socket, command, { lineEnding: '\n' });
      if (!w.success) finish({ success: false, error: w.error });
    };
    // The banner ends with a prompt; a device that stays silent still gets the command after 800 ms.
    const bannerTimer = setTimeout(send, 800);
    const timer = setTimeout(() => finish({ success: true, data: sentAt >= 0 ? stripSystemTelnetReply(buf.slice(sentAt), command) : '' }), timeoutMs);
    socket.on('data', (d: Buffer) => {
      buf += d.toString('utf8');
      if (sentAt < 0) { if (/>\s*$/.test(buf)) { clearTimeout(bannerTimer); send(); } return; }
      if (systemTelnetReplyComplete(buf.slice(sentAt))) finish({ success: true, data: stripSystemTelnetReply(buf.slice(sentAt), command) });
    });
    socket.on('error', (e: Error) => finish({ success: false, error: e.message }));
    socket.on('close', () => finish(sentAt >= 0 ? { success: true, data: stripSystemTelnetReply(buf.slice(sentAt), command) } : { success: false, error: 'Console closed before the command was sent' }));
  });
}

module.exports = { runSystemTelnetCommand, systemTelnetReplyComplete, stripSystemTelnetReply };
