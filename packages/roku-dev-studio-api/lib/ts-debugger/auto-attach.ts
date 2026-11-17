/**
 * Auto Connect → TS, shared by both hosts of {@link TsDebugSessionController} (Electron main and the RDS Relay
 * server): after an RSG 2.0 app is installed or launched with `inspect`, wait for the Hermes inspector on 9999
 * to answer and attach. One waiter per device; a live session (the console's cue path or the user got there
 * first) ends it early. The BrightScript analog is `notifyDebuggerReattach`.
 */
import type { TsDebugSessionController } from './ts-debug-session-controller';

export interface AutoAttachOptions {
  serial?: string;
  /**
   * One "is the inspector answering?" check, called every 500 ms. Resolve `{ running: false }` to keep
   * waiting; reject to give up (e.g. the device's transport cannot be resolved at all).
   */
  probe: (ip: string) => Promise<{ running: boolean }>;
  log: (msg: string) => void;
  timeoutMs?: number;
}

const waiters = new Map<string, Promise<void>>();

export function attachTsDebuggerWhenUp(
  controller: Pick<TsDebugSessionController, 'status' | 'attach'>,
  ip: string,
  opts: AutoAttachOptions
): Promise<void> {
  const running = waiters.get(ip);
  if (running) return running;
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const p = (async () => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const st = controller.status(ip).state;
      if (st === 'attached' || st === 'paused' || st === 'connecting') return;
      let up: boolean;
      try {
        up = (await opts.probe(ip)).running;
      } catch (e) {
        opts.log(`[ts-debugger] auto-attach ${ip}: ${e instanceof Error ? e.message : String(e)}`);
        return;
      }
      if (up) {
        const r = await controller.attach(ip, opts.serial);
        opts.log(`[ts-debugger] auto-attach ${ip} → ${r.state}${r.error ? ` (${r.error})` : ''}`);
        return;
      }
      await new Promise((res) => setTimeout(res, 500));
    }
    opts.log(`[ts-debugger] auto-attach ${ip}: inspector did not answer within ${timeoutMs} ms`);
  })().finally(() => waiters.delete(ip));
  waiters.set(ip, p);
  return p;
}
