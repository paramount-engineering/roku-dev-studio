import * as http from 'http';
import type { Cdp, CdpPage, CdpTargetInfo, Collected } from './types';

const SEND_TIMEOUT_MS = 30_000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function getJson<T>(port: number, pathname: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: pathname }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d: string) => (body += d));
      res.on('end', () => {
        try {
          resolve(JSON.parse(body) as T);
        } catch {
          reject(new Error(`GET ${pathname}: HTTP ${res.statusCode}, not JSON: ${body.slice(0, 200)}`));
        }
      });
    });
    req.on('error', (e) => reject(new Error(`GET 127.0.0.1:${port}${pathname}: ${e.message}`)));
    req.setTimeout(5_000, () => req.destroy(new Error('timed out after 5000 ms')));
  });
}

interface CdpMessage {
  id?: number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string; data?: string };
}
interface RemoteObject {
  type: string;
  value?: unknown;
  description?: string;
}
interface ExceptionDetails {
  text: string;
  url?: string;
  lineNumber: number;
  exception?: RemoteObject;
}
interface Pending {
  method: string;
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

const argText = (a: RemoteObject): string =>
  typeof a.value === 'string' ? a.value : a.value !== undefined ? JSON.stringify(a.value) : (a.description ?? a.type);

async function openPage(port: number, target: CdpTargetInfo): Promise<CdpPage> {
  const wsUrl = `ws://127.0.0.1:${port}${new URL(target.webSocketDebuggerUrl).pathname}`;
  const ws = new WebSocket(wsUrl);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true });
    ws.addEventListener('error', () => reject(new Error(`WebSocket connect failed: ${wsUrl}`)), { once: true });
  });

  let nextId = 0;
  const pending = new Map<number, Pending>();
  const listeners = new Map<string, (params: unknown) => void>();
  const collected: Collected = { exceptions: [], errors: [], dialogs: [] };
  let collecting = false;

  const settle = (id: number): Pending | undefined => {
    const p = pending.get(id);
    if (p) {
      pending.delete(id);
      clearTimeout(p.timer);
    }
    return p;
  };
  const failAll = (why: string) => {
    for (const id of [...pending.keys()]) {
      const p = settle(id);
      p?.reject(new Error(`${p.method}: ${why}`));
    }
  };

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data)) as CdpMessage;
    if (msg.id !== undefined) {
      const p = settle(msg.id);
      if (!p) return;
      if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}${msg.error.data ? ` (${msg.error.data})` : ''}`));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method) listeners.get(msg.method)?.(msg.params);
  });
  ws.addEventListener('close', () => failAll('WebSocket closed'));
  ws.addEventListener('error', () => failAll('WebSocket error'));

  const send = <T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      if (ws.readyState !== WebSocket.OPEN) return reject(new Error(`${method}: WebSocket not open (${target.url})`));
      const id = ++nextId;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`${method}: no response after ${SEND_TIMEOUT_MS} ms (renderer blocked? unhandled dialog?)`));
      }, SEND_TIMEOUT_MS);
      pending.set(id, { method, resolve: resolve as (v: unknown) => void, reject, timer });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const evaluate = async <T = unknown>(expression: string): Promise<T> => {
    const r = await send<{ result: RemoteObject; exceptionDetails?: ExceptionDetails }>('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value as T;
  };

  const click = async (selector: string): Promise<void> => {
    const { root } = await send<{ root: { nodeId: number } }>('DOM.getDocument', { depth: 0 });
    const { nodeId } = await send<{ nodeId: number }>('DOM.querySelector', { nodeId: root.nodeId, selector });
    if (!nodeId) throw new Error(`click: nothing matches selector ${selector} in ${target.url}`);
    await send('DOM.scrollIntoViewIfNeeded', { nodeId });
    // Wait for the target to stop moving before pressing: on a slow (emulated) guest the roundtrips between
    // reading the box and dispatching the events span a layout transition (e.g. the welcome grid re-centering
    // during the 0.36 s sidebar width tween), so press and release land on different elements and no `click`
    // fires — the C-01 "nothing matches .welcome-detail-close" flake on rds-win11, 2026-09-24 and 2026-12-04.
    // The sample window must outlast that tween: on rds-win11 the tiles sat still for ~300 ms after the class
    // flipped and then jumped, so two reads 150 ms apart agreed and the click still missed.
    const box = async () => (await send<{ model: { content: number[] } }>('DOM.getBoxModel', { nodeId })).model.content;
    let q = await box();
    for (let i = 0; i < 6; i++) {
      await sleep(450);
      const next = await box();
      const moved = next.some((v, k) => Math.abs(v - q[k]) > 0.5);
      q = next;
      if (!moved) break;
    }
    const x = (q[0] + q[2] + q[4] + q[6]) / 4;
    const y = (q[1] + q[3] + q[5] + q[7]) / 4;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };

  const waitFor = async (expression: string, timeoutMs: number, intervalMs = 250): Promise<boolean> => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const v = await evaluate<unknown>(expression);
      if (v === true || Date.now() >= deadline) return v === true;
      await sleep(intervalMs);
    }
  };

  const screenshotPng = async (): Promise<Buffer> =>
    Buffer.from((await send<{ data: string }>('Page.captureScreenshot', { format: 'png' })).data, 'base64');

  let screencasting = false;
  const startScreencast: CdpPage['startScreencast'] = async (onFrame, opts = {}) => {
    if (screencasting) return;
    screencasting = true;
    listeners.set('Page.screencastFrame', (p) => {
      const f = p as { data: string; metadata: { timestamp?: number }; sessionId: number };
      // Chromium stops streaming after the first unacknowledged frame.
      send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
      onFrame(Buffer.from(f.data, 'base64'), (f.metadata.timestamp ?? Date.now() / 1000) * 1000);
    });
    const maxWidth = opts.maxWidth ?? 1280;
    await send('Page.enable');
    await send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth, maxHeight: Math.round(maxWidth / 1.6), everyNthFrame: opts.everyNthFrame ?? 1 });
  };
  const stopScreencast = async (): Promise<void> => {
    if (!screencasting) return;
    screencasting = false;
    listeners.delete('Page.screencastFrame');
    await send('Page.stopScreencast');
  };

  const startCollecting = async (): Promise<void> => {
    if (collecting) return;
    collecting = true;
    listeners.set('Runtime.exceptionThrown', (p) => {
      const d = (p as { exceptionDetails: ExceptionDetails }).exceptionDetails;
      const where = d.url ? ` (${d.url}:${d.lineNumber + 1})` : '';
      collected.exceptions.push(`${d.exception?.description ?? d.text}${where}`);
    });
    listeners.set('Log.entryAdded', (p) => {
      const e = (p as { entry: { level: string; source: string; text: string; url?: string; lineNumber?: number } }).entry;
      if (e.level !== 'error') return;
      const where = e.url ? ` (${e.url}${e.lineNumber !== undefined ? `:${e.lineNumber}` : ''})` : '';
      collected.errors.push(`[${e.source}] ${e.text}${where}`);
    });
    listeners.set('Runtime.consoleAPICalled', (p) => {
      const c = p as { type: string; args: RemoteObject[] };
      if (c.type === 'error') collected.errors.push(`[console.error] ${c.args.map(argText).join(' ')}`);
    });
    listeners.set('Page.javascriptDialogOpening', (p) => {
      const d = p as { type: string; message: string };
      collected.dialogs.push(`[${d.type}] ${d.message}`);
      send('Page.handleJavaScriptDialog', { accept: true }).catch((e: Error) =>
        collected.errors.push(`[harness] Page.handleJavaScriptDialog failed: ${e.message}`),
      );
    });
    await Promise.all([send('Runtime.enable'), send('Log.enable'), send('Page.enable')]);
  };

  const close = async (): Promise<void> => {
    await stopScreencast().catch(() => {});
    await new Promise<void>((resolve) => {
      if (ws.readyState === WebSocket.CLOSED) return resolve();
      ws.addEventListener('close', () => resolve(), { once: true });
      ws.close();
    });
  };

  return { url: target.url, send, evaluate, click, waitFor, screenshotPng, startScreencast, stopScreencast, startCollecting, collected: () => collected, close };
}

export function createCdp(port: number): Cdp {
  const version = () => getJson<Record<string, string>>(port, '/json/version');
  const targets = () => getJson<CdpTargetInfo[]>(port, '/json');
  return {
    port,
    version,
    targets,
    async page(match) {
      const all = await targets();
      const pages = all.filter((t) => t.type === 'page');
      const t = pages.find((p) => match.test(p.url)) ?? pages.find((p) => match.test(p.title ?? ''));
      if (!t) {
        const list = all.map(({ type, title, url }) => ({ type, title, url }));
        throw new Error(`no page target matches ${match}; targets: ${JSON.stringify(list)}`);
      }
      return openPage(port, t);
    },
    async waitUntilUp(timeoutMs) {
      const deadline = Date.now() + timeoutMs;
      let lastError = 'no attempt';
      for (;;) {
        try {
          await version();
          return;
        } catch (e) {
          lastError = (e as Error).message;
        }
        if (Date.now() >= deadline) throw new Error(`CDP at 127.0.0.1:${port} not up after ${timeoutMs} ms: ${lastError}`);
        await sleep(500);
      }
    },
  };
}
