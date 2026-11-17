/**
 * One `/query/active-app` poller per device panel. Everything that needs the foreground app —
 * Device Performance (pause/resume + the object-counts app id), the Dev App tab's Launch button,
 * the Floating Remote footer, screenshot gating, the device health check — reads through here, so
 * the device answers one request per cadence instead of one per consumer. Results are published on
 * the panel as the existing `dev-app-active-polled` event (on change, plus a 30 s heartbeat), so
 * listeners did not have to move.
 */
import type { DevAppApi, DevicePanelRoot } from './dev-app-types.js';
import { QUERY_ENDPOINTS } from '../../modules/utils/constants.js';

/** `name` is the foreground app's display name (the `<app>` text), what the dev slot currently holds when `active`. */
export type ActiveAppReading = { ok: boolean; xml: string | null; active: boolean; appId: string | null; name: string | null; at: number };
const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXmlText = (s: string): string => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => XML_ENTITIES[e]).trim();

const HEARTBEAT_MS = 30_000;

export class ActiveAppPoller {
  private readonly subs = new Set<{ maxStalenessMs: number }>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<ActiveAppReading> | null = null;
  private lastDispatchAt = 0;
  private lastDispatchedActive: boolean | null = null;
  private lastDispatchedAppId: string | null = null;
  private lastDispatchedName: string | null = null;
  last: ActiveAppReading | null = null;

  constructor(private readonly panel: DevicePanelRoot, private readonly api: DevAppApi) {}

  /** Keep the device polled at least this often while the subscription lives. Returns the unsubscribe. */
  subscribe(maxStalenessMs: number): () => void {
    const sub = { maxStalenessMs: Math.max(500, maxStalenessMs) };
    this.subs.add(sub);
    this.schedule();
    return () => {
      this.subs.delete(sub);
      this.schedule();
    };
  }

  /** Latest reading, polling first when the cached one is older than `maxAgeMs` (0 = always poll). */
  read(maxAgeMs: number): Promise<ActiveAppReading> {
    if (this.last && Date.now() - this.last.at < maxAgeMs) return Promise.resolve(this.last);
    return this.poll();
  }

  private poll(): Promise<ActiveAppReading> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = (async (): Promise<ActiveAppReading> => {
      let reading: ActiveAppReading;
      try {
        const res = await this.api.query(QUERY_ENDPOINTS.ACTIVE_APP);
        const xml = res.success && typeof res.data === 'string' ? res.data : null;
        const appId = xml?.match(/<app[^>]*\bid="([^"]+)"/i)?.[1] ?? null;
        const nameRaw = xml?.match(/<app\b[^>]*>([^<]*)<\/app>/i)?.[1];
        const name = nameRaw ? decodeXmlText(nameRaw) || null : null;
        reading = { ok: xml != null, xml, active: appId === 'dev', appId, name, at: Date.now() };
      } catch {
        reading = { ok: false, xml: null, active: false, appId: null, name: null, at: Date.now() };
      }
      this.last = reading;
      this.publish(reading);
      return reading;
    })().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  /** Failed reads always publish (`ok: false`, listeners ignore them); good reads publish on change
   *  or after the heartbeat interval, so per-tick polling does not re-run every listener each time. */
  private publish(r: ActiveAppReading): void {
    const now = Date.now();
    if (r.ok && r.active === this.lastDispatchedActive && r.appId === this.lastDispatchedAppId && r.name === this.lastDispatchedName && now - this.lastDispatchAt < HEARTBEAT_MS) return;
    if (r.ok) {
      this.lastDispatchedActive = r.active;
      this.lastDispatchedAppId = r.appId;
      this.lastDispatchedName = r.name;
      this.lastDispatchAt = now;
    }
    this.panel.dispatchEvent(new CustomEvent('dev-app-active-polled', { detail: { active: r.active, ok: r.ok, appId: r.appId, name: r.name } }));
  }

  private interval(): number | null {
    let min: number | null = null;
    for (const s of this.subs) min = min == null ? s.maxStalenessMs : Math.min(min, s.maxStalenessMs);
    return min;
  }

  private schedule(): void {
    if (this.timer != null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const every = this.interval();
    if (every == null) return;
    const tick = (): void => {
      this.timer = null;
      const every2 = this.interval();
      if (every2 == null) return;
      // A consumer that already read recently (the metrics tick) keeps the cache fresh; poll only when stale.
      const age = this.last ? Date.now() - this.last.at : Infinity;
      const run = age >= every2 ? this.poll() : Promise.resolve(null);
      void run.finally(() => {
        if (this.interval() != null && this.timer == null) this.timer = setTimeout(tick, every2);
      });
    };
    this.timer = setTimeout(tick, every);
  }
}

const pollers = new WeakMap<DevicePanelRoot, ActiveAppPoller>();

export function activeAppPollerFor(panel: DevicePanelRoot, api: DevAppApi): ActiveAppPoller {
  let p = pollers.get(panel);
  if (!p) {
    p = new ActiveAppPoller(panel, api);
    pollers.set(panel, p);
  }
  return p;
}

/** For callers that only have the panel (the device health check): poll now if a poller exists. */
export function requestActiveAppNow(panel: DevicePanelRoot): Promise<ActiveAppReading> | null {
  const p = pollers.get(panel);
  return p ? p.read(0) : null;
}
