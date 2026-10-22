/**
 * Regression check for main/sideload-relay/debug-endpoints.ts — the Roku the Sideload Relay
 * emulates toward the IDE's debugger (8081 protocol stub + 8085 status console).
 *
 * The VS Code BrightScript extension defaults to the binary debug protocol, and in that mode
 * roku-debug (0.24.5, DebugProtocolAdapter.findWaitForDebuggerPrompt) never dials 8081 on its own:
 * it reads 8085 and opens the control connection only after a line matching
 * `Waiting for debugger on <ipv4>:8081`. The relay used to rely on the tapped device's own copy of
 * that line reaching the IDE — a race it lost whenever the fan-out ended the session first, leaving
 * nothing on 8081 to FIN and the IDE stuck on "Launching…". Asserts: every run prints the line (to
 * clients already connected and to one that connects mid-run) with the control port in it; a
 * control client gets the 20-byte handshake and stays open; `endSession` before anything is running
 * (roku-debug's pre-launch Home press) is a no-op; a running session's end FINs the control client
 * and prints the telnet-mode app-exit beacon; an end that fires before the IDE has dialed is
 * remembered and applied to the first control client that does connect; the next run clears it.
 *
 * Runs outside Electron on ephemeral ports: `npm run verify:relay-debug-endpoints`.
 */
import assert from 'node:assert/strict';
import net from 'node:net';
import { DebugEndpoints } from '../main/sideload-relay/debug-endpoints';
import { DEBUG_CONTROL_PORT } from '../shared/sideload-relay/types';

/** roku-debug's trigger, with the port captured (its own regex hard-codes `:8081`). */
const WAIT_RE = /Waiting for debugger on \d+\.\d+\.\d+\.\d+:(\d+)/;

interface Client {
  sock: net.Socket;
  chunks: Buffer[];
  closed: boolean;
  onClose: Promise<void>;
  text: () => string;
}

function connect(port: number): Promise<Client> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, '127.0.0.1');
    const c: Client = {
      sock,
      chunks: [],
      closed: false,
      onClose: new Promise<void>((r) => sock.once('close', () => r())),
      text: () => Buffer.concat(c.chunks).toString('utf8')
    };
    sock.on('data', (b) => c.chunks.push(b));
    sock.on('close', () => (c.closed = true));
    sock.once('error', reject);
    sock.once('connect', () => resolve(c));
  });
}

const settle = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`timed out: ${what}`)), ms))
  ]);
}

async function main(): Promise<void> {
  assert.equal(DEBUG_CONTROL_PORT, 8081, 'roku-debug only reacts to a :8081 wait line');

  const ep = new DebugEndpoints({ control: 0, console: 0 });
  await ep.start();
  const ports = ep.getBoundPorts();
  assert.ok(ports.control > 0 && ports.console > 0, 'ephemeral ports bound');
  const clients: Client[] = [];
  const dial = async (port: number) => {
    const c = await connect(port);
    clients.push(c);
    return c;
  };

  // Idle: a console client sees the banner but no debugger invitation before a run.
  const ide = await dial(ports.console);
  await settle(50);
  assert.match(ide.text(), /Waiting for a sideload/);
  assert.doesNotMatch(ide.text(), WAIT_RE);

  // beginRun → the invitation, naming OUR control port.
  ep.beginRun('x.zip', 1, 1);
  await settle(50);
  const m = WAIT_RE.exec(ide.text());
  assert.ok(m, 'wait line printed on beginRun');
  assert.equal(Number(m[1]), ports.control, 'wait line names the control port');

  // A console client that connects mid-run gets it too (replay is per client).
  const late = await dial(ports.console);
  await settle(50);
  assert.match(late.text(), WAIT_RE, 'mid-run console client gets the wait line');

  // Control client: 20-byte handshake (magic + version 1.0.0), socket held open.
  const ctl = await dial(ports.control);
  await settle(50);
  const hs = Buffer.concat(ctl.chunks);
  assert.equal(hs.length, 20, 'handshake is magic + 3 LE uint32');
  assert.equal(hs.subarray(0, 8).toString('ascii'), 'bsdebug\0');
  assert.equal(hs.readUInt32LE(8), 1, 'major version 1');
  assert.equal(ctl.closed, false);

  // The pre-launch Home press roku-debug sends before anything runs must be ignored.
  assert.equal(ep.endSession('pre-launch Home'), false);
  await settle(50);
  assert.equal(ctl.closed, false, 'control client survives a pre-launch end');

  // Running session ends: control client FIN'd, telnet-mode beacon printed.
  ep.markAppRunning();
  assert.equal(ep.endSession('deploy complete'), true);
  await within(ctl.onClose, 1000, 'control client FIN on endSession');
  assert.match(ide.text(), /\[beacon\.report\] \|AppExitComplete/);
  assert.equal(ep.endSession('again'), false, 'second end is a no-op');

  // End fires before the IDE dialed 8081 → the first control client to arrive is ended.
  ep.endRun('done');
  ep.beginRun('y.zip', 1, 1);
  ep.markAppRunning();
  assert.equal(ep.endSession('deploy complete before the IDE dialed'), true);
  const ctl2 = await dial(ports.control);
  await within(ctl2.onClose, 1500, 'late control client FIN');
  assert.equal(Buffer.concat(ctl2.chunks).length, 20, 'late client still got the handshake first');

  // …and a fresh run does not inherit that pending end.
  ep.endRun('done');
  ep.beginRun('z.zip', 1, 1);
  ep.markAppRunning();
  const ctl3 = await dial(ports.control);
  await settle(700);
  assert.equal(ctl3.closed, false, 'new run: control client stays open');

  for (const c of clients) c.sock.destroy();
  await ep.stop();
  console.log('verify:relay-debug-endpoints OK');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
