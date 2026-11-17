/**
 * Guard for the TypeScript debugger's CDP transport (packages/roku-dev-studio-api/lib/ts-debugger/hermes-cdp-client.ts) against a
 * fake Hermes inspector: `/json/list` discovery with a wrong host in the URL (must be rewritten to the
 * dialed IP), request/response matching, `Runtime.evaluate` by value + thrown values, console and
 * exception events (0-based CDP positions → 1-based), `Debugger.paused` frames resolved through
 * `scriptParsed`, and an abnormal close (another client took the port → 1006 at our end).
 *
 *   cd apps/roku-dev-studio && npm run verify:ts-debugger-client
 */
import * as http from 'http';
import * as net from 'net';
import { AddressInfo } from 'net';
import { WebSocketServer, type WebSocket } from 'ws';
import { HermesCdpClient, fetchHermesTargets, remoteObjectText, rewriteDebuggerUrl } from 'roku-dev-studio-api/lib/ts-debugger/hermes-cdp-client';
import { summarizeAllocProfile, summarizeCpuProfile } from 'roku-dev-studio-api/lib/ts-debugger/hermes-perf';

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    console.error(`❌ ${msg}`);
    process.exit(1);
  }
}

async function main(): Promise<void> {
  // ---- pure helpers
  assert(rewriteDebuggerUrl('ws://10.9.9.9:12345/inspector/debug?device=abc&page=1', '192.168.1.5') === 'ws://192.168.1.5:9999/inspector/debug?device=abc&page=1', 'rewriteDebuggerUrl host+port');
  assert(remoteObjectText({ type: 'number', value: 2 }) === '2', 'remoteObjectText number');
  assert(remoteObjectText({ type: 'object', description: 'Object', preview: {} }) === 'Object', 'remoteObjectText description');
  assert(remoteObjectText({ type: 'undefined' }) === 'undefined', 'remoteObjectText undefined');
  assert(remoteObjectText({ type: 'string', value: 'hi' }) === 'hi', 'remoteObjectText string');

  // ---- fake inspector
  const sockets: WebSocket[] = [];
  let pauseOnExceptions = '';
  const server = http.createServer((req, res) => {
    if (req.url === '/json/list') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify([{ id: 'page-1', title: 'Roku Hermes Bridgeless', webSocketDebuggerUrl: `ws://10.0.0.99:${port}/inspector/debug?device=dev1&page=1` }]));
      return;
    }
    res.statusCode = 404;
    res.end();
  });
  const wss = new WebSocketServer({ server, path: '/inspector/debug' });
  wss.on('connection', (ws) => {
    sockets.push(ws);
    const send = (o: unknown): void => ws.send(JSON.stringify(o));
    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw)) as { id: number; method: string; params?: { expression?: string } };
      switch (msg.method) {
        case 'Runtime.enable':
          send({ id: msg.id, result: {} });
          send({ method: 'Runtime.consoleAPICalled', params: { type: 'log', args: [{ type: 'string', value: 'hello' }, { type: 'number', value: 7 }], timestamp: 1 } });
          return;
        case 'Debugger.enable':
          send({ id: msg.id, result: { debuggerId: 'x' } });
          send({ method: 'Debugger.scriptParsed', params: { scriptId: '7', url: '/source/compiled/index.js', sourceMapURL: 'index.js.map' } });
          return;
        case 'Debugger.setPauseOnExceptions':
          pauseOnExceptions = String((msg.params as { state?: string } | undefined)?.state ?? '');
          send({ id: msg.id, result: {} });
          return;
        case 'Runtime.evaluate':
          if (msg.params?.expression === '1+1') send({ id: msg.id, result: { result: { type: 'number', value: 2 } } });
          else if (msg.params?.expression === 'boom')
            send({ id: msg.id, result: { result: { type: 'object' }, exceptionDetails: { text: 'Uncaught', exception: { description: 'ReferenceError: boom is not defined' } } } });
          else send({ id: msg.id, error: { code: -32601, message: 'Unsupported method' } });
          return;
        case 'Debugger.pause':
          send({ id: msg.id, result: {} });
          send({ method: 'Debugger.paused', params: { reason: 'other', callFrames: [{ functionName: 'updateAnchorNodePropBool', location: { scriptId: '7', lineNumber: 2393, columnNumber: 10 } }] } });
          return;
        case 'Debugger.stepOver':
          send({ id: msg.id, result: {} });
          // step lands on an uncaught throw: a pause whose `data` is the exception
          send({ method: 'Debugger.paused', params: { reason: 'exception', data: { className: 'TypeError', description: "TypeError: Cannot read property 'host' of null\n    at onSelect (/source/compiled/index.js:2994:30)" }, callFrames: [{ functionName: 'onSelect', location: { scriptId: '7', lineNumber: 2993, columnNumber: 29 } }] } });
          return;
        case 'Debugger.resume':
          send({ id: msg.id, result: {} });
          send({ method: 'Debugger.resumed', params: {} });
          return;
        case 'Runtime.getHeapUsage':
          send({ id: msg.id, result: { usedSize: 353992, totalSize: 1048576 } });
          return;
        // ── Device Performance feed (Hermes accepts these without Profiler.enable / HeapProfiler.enable) ──
        case 'Profiler.setSamplingInterval':
        case 'Profiler.start':
        case 'HeapProfiler.collectGarbage':
        case 'HeapProfiler.startSampling':
          send({ id: msg.id, result: {} });
          return;
        case 'Profiler.stop':
          // Shape as the SS4K returned it: [root] idle samples, one JS frame, one native frame, plus a bare
          // `(root)` node (empty url) — also idle; 1000 µs deltas.
          send({ id: msg.id, result: { profile: {
            startTime: 0, endTime: 6000,
            nodes: [
              { id: 1, callFrame: { functionName: '[root]', url: '[root]', lineNumber: 0, columnNumber: 0 }, children: [2, 3] },
              { id: 2, callFrame: { functionName: 'updateAnchorNodePropInt', url: '/source/compiled/index.js', lineNumber: 2493, columnNumber: 32 } },
              { id: 3, callFrame: { functionName: 'arrayPrototypePop', url: '[native]', lineNumber: 0, columnNumber: 0 } },
              { id: 4, callFrame: { functionName: '(root)', url: '', lineNumber: -1, columnNumber: -1 } }
            ],
            samples: [1, 1, 2, 3, 2, 4],
            // first delta = hours-long offset from startTime, as Hermes reports it; must be replaced by the median
            timeDeltas: [16543391000, 1000, 1000, 1000, 1000, 1000]
          } } });
          return;
        case 'HeapProfiler.stopSampling':
          send({ id: msg.id, result: { profile: { head: {
            callFrame: { functionName: '(root)', url: '', lineNumber: -1, columnNumber: -1 }, selfSize: 0,
            children: [
              { callFrame: { functionName: 'completeUpdates', url: '/source/compiled/index.js', lineNumber: 780, columnNumber: 5 }, selfSize: 80, children: [
                { callFrame: { functionName: 'readSignal', url: '/source/compiled/index.js', lineNumber: 527, columnNumber: 3 }, selfSize: 64 }
              ] },
              { callFrame: { functionName: 'completeUpdates', url: '/source/compiled/index.js', lineNumber: 780, columnNumber: 5 }, selfSize: 16 }
            ]
          }, samples: [{ size: 80, nodeId: 2, ordinal: 1 }, { size: 64, nodeId: 3, ordinal: 2 }, { size: 16, nodeId: 4, ordinal: 3 }] } } });
          return;
        default:
          send({ id: msg.id, error: { code: -32601, message: `Unsupported method ${msg.method}` } });
      }
    });
    // one uncaught exception shortly after attach
    setTimeout(() => send({ method: 'Runtime.exceptionThrown', params: { timestamp: 2, exceptionDetails: { text: 'Uncaught', exception: { description: "TypeError: Cannot read property 'host' of null\n    at deepPropertyAccess (/source/compiled/index.js:5079:11)" }, stackTrace: { callFrames: [{ functionName: 'deepPropertyAccess', url: '/source/compiled/index.js', lineNumber: 5078, columnNumber: 10 }] } } } }), 20);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const port = (server.address() as AddressInfo).port;

  const targets = await fetchHermesTargets('127.0.0.1', 1000, port);
  assert(targets && targets.length === 1 && targets[0]!.title === 'Roku Hermes Bridgeless', '/json/list discovery');
  assert((await fetchHermesTargets('127.0.0.1', 300, port + 1)) === null, 'closed port → null (no TS app running)');

  const client = new HermesCdpClient();
  const consoleLines: string[] = [];
  const exceptions: Array<{ description: string; frames: Array<{ line: number; column: number }> }> = [];
  const paused: Array<{ functionName: string; url: string; line: number; column: number }> = [];
  let resumed = 0;
  let closed: { code: number } | null = null;
  client.on('console', (e) => consoleLines.push(`${e.type}:${e.text}`));
  client.on('exception', (e) => exceptions.push(e));
  client.on('paused', (p) => paused.push(...p.callFrames));
  client.on('resumed', () => { resumed++; });
  client.on('closed', (c) => { closed = c; });

  const target = await client.connect('127.0.0.1', { port, timeoutMs: 2000 });
  assert(target.title === 'Roku Hermes Bridgeless' && client.connected, 'connect: dialed the rewritten URL and enabled Runtime');
  assert(consoleLines.includes('log:hello 7'), `console event flattened (${consoleLines.join('|')})`);

  // An RCE device has no address: `/json/list` and the CDP socket both go through a supplied connection
  // (the host/port here are deliberately unreachable).
  const tunneled = new HermesCdpClient();
  const t2 = await tunneled.connect('XY0200WN2DN4', { port: 1, timeoutMs: 2000, createConnection: () => net.connect(port, '127.0.0.1') });
  assert(t2.title === 'Roku Hermes Bridgeless' && tunneled.connected && (await tunneled.evaluate('1+1')).text === '2', 'createConnection: discovery and the socket use the supplied transport');
  await new Promise((r) => setTimeout(r, 40));
  tunneled.close();
  assert((await fetchHermesTargets('XY0200WN2DN4', 300, 1, () => net.connect(port + 1, '127.0.0.1'))) === null, 'createConnection: refused tunnel → null');

  const two = await client.evaluate('1+1');
  assert(two.text === '2' && two.value === 2 && !two.error, 'evaluate by value');
  const boom = await client.evaluate('boom');
  assert(boom.error === 'ReferenceError: boom is not defined', 'evaluate: thrown value surfaces as error');
  let unsupported = '';
  await client.send('Profiler.enable').catch((e: Error) => { unsupported = e.message; });
  assert(/Unsupported method/.test(unsupported) && /-32601/.test(unsupported), 'CDP error → rejected with message + code');

  await client.pause();
  await new Promise((r) => setTimeout(r, 30));
  assert(paused.length === 1 && paused[0]!.line === 2394 && paused[0]!.column === 11 && paused[0]!.url === '/source/compiled/index.js' && paused[0]!.functionName === 'updateAnchorNodePropBool', `paused frame resolved via scriptParsed, 1-based (${JSON.stringify(paused)})`);
  assert(client.compiledScriptUrl() === '/source/compiled/index.js', 'compiledScriptUrl: the one /source/compiled/ script from scriptParsed (breakpoint URL for .js and .hbc builds)');
  await client.resume();
  await new Promise((r) => setTimeout(r, 30));
  assert(resumed === 1, 'resumed event');
  assert(pauseOnExceptions === '', `connect leaves pause-on-exceptions alone — the Debugger domain is enabled lazily (${pauseOnExceptions})`);
  await client.stepOver();
  await new Promise((r) => setTimeout(r, 30));
  assert(paused.length === 2 && paused[1]!.functionName === 'onSelect' && paused[1]!.line === 2994, 'pause on exception carries frames');
  assert(exceptions.some((e) => e.description.startsWith('TypeError') && e.frames[0]?.line === 2994), 'pause on exception is recorded as an error with frames');
  const heap = await client.heapUsage();
  assert(heap.usedSize === 353992 && heap.totalSize === 1048576, 'heap usage');

  // Device Performance feed: profiler windows, allocation sampling.
  await client.profileStart(1000);
  const prof = await client.profileStop();
  assert(prof && prof.nodes.length === 4 && prof.samples?.length === 6, 'profiler window round-trips the .cpuprofile');
  const cpu = summarizeCpuProfile(prof!, (url, line) => (url.endsWith('index.js') && line === 2494 ? 'dom.tsx:412' : null));
  assert(cpu.windowMs === 6 && cpu.samples === 6 && cpu.busyPct === 50 && cpu.nativePct === 16.7 && cpu.hostPct === 0, `cpu shares ([root] and bare (root) both idle) (${JSON.stringify(cpu)})`);
  assert(cpu.functions[0]!.name === 'updateAnchorNodePropInt' && cpu.functions[0]!.selfMs === 2 && cpu.functions[0]!.location === 'dom.tsx:412', `top function source-mapped (${JSON.stringify(cpu.functions[0])})`);
  assert(cpu.functions.length === 2 && cpu.functions[1]!.location === '[native]' && cpu.functions.every((f) => f.name !== '[root]' && f.name !== '(root)'), `native kept, [root] and bare (root) dropped (${JSON.stringify(cpu.functions)})`);
  await client.allocSampleStart(1024);
  const ap = await client.allocSampleStop();
  const alloc = summarizeAllocProfile(ap!);
  assert(alloc.allocatedBytes === 160 && alloc.samples === 3 && alloc.functions[0]!.name === 'completeUpdates' && alloc.functions[0]!.bytes === 96 && alloc.functions[0]!.location === 'index.js:781', `allocation summary folds the same frame (${JSON.stringify(alloc.functions)})`);
  await client.collectGarbage();
  await new Promise((r) => setTimeout(r, 40));
  const pushed = exceptions.find((e) => e.frames[0]?.line === 5079);
  assert(pushed && pushed.frames[0]!.column === 11, 'exception event with 1-based frames');

  // Another client takes the single-client port: the server drops us abnormally → our side sees 1006.
  sockets[0]!.terminate();
  await new Promise((r) => setTimeout(r, 60));
  assert(closed !== null && (closed as { code: number }).code === 1006 && !client.connected, `abnormal close reported (${JSON.stringify(closed)})`);
  let rejected = '';
  await client.send('Runtime.enable').catch((e: Error) => { rejected = e.message; });
  assert(/not open/i.test(rejected), 'send after close rejects');

  wss.close();
  server.close();
  console.log('✅ verify:ts-debugger-client — discovery, host rewrite, evaluate, console/exception/paused events, perf feed (profiler, sampling), 1006 close all behave.');
}

main().catch((e) => {
  console.error('❌', e);
  process.exit(1);
});
