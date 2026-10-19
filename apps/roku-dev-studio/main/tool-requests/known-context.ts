/**
 * Known-context provider for the Tool Requests sanitizer (design section 6, step 3): the names RDS
 * already knows belong to the current session — friendly device names, device serial numbers,
 * installed app titles (incl. the sideloaded channel's manifest title, via ECP /query/apps) and
 * hostnames seen by Network Inspector. Any of these in a request text is an app-specific leak no
 * regex can catch.
 *
 * `snapshot()` is synchronous (the sanitizer runs inline); `refresh()` re-queries app names for the
 * reachable devices, per-IP cached for `ttlMs` so a burst of requests does not hammer ECP, and
 * swallows every failure — a dead device must never block a tool request.
 */

export type KnownContextDeps = {
  /** Friendly device names from bridge state. */
  getDeviceNames(): string[];
  /** Device serial numbers from bridge state (agents see them in every list_devices result). */
  getDeviceSerials(): string[];
  /** Connected + reachable local devices. */
  getReachableDeviceIps(): string[];
  /** ECP /query/apps → app titles (incl. the dev channel's manifest title). */
  queryAppNames(ip: string): Promise<string[]>;
  /** Hostnames seen by Network Inspector. */
  getNetworkHosts(): string[];
};

const DEFAULT_TTL_MS = 60_000;
/** Same floor as the sanitizer's single-word match: a shorter name ("ABC", "TV") can never match. */
const MIN_ENTRY_LENGTH = 4;

/**
 * Names made only of platform/model words ("The Roku Channel", "Roku Ultra") or of common English /
 * room words that double as device or channel names ("Home", "Office", "Max", "Dev", "News") carry
 * nothing project-specific but would reject nearly every request that uses the word.
 * ponytail: flat word set; widen if real device/app names keep tripping the sanitizer.
 */
const GENERIC_WORDS = new Set([
  'the', 'roku', 'channel', 'tv', 'app', 'store', 'ultra', 'express', 'premiere', 'streaming', 'stick', '4k', 'plus', 'player', 'device',
  'home', 'office', 'den', 'lab', 'work', 'test', 'dev', 'main', 'max', 'live', 'play', 'free', 'news', 'music', 'kids', 'sports', 'movies',
  'history', 'lifetime', 'family', 'room', 'bedroom', 'kitchen', 'basement', 'garage', 'media', 'video', 'audio', 'radio', 'new', 'local',
  'one', 'go', 'now'
]);

const isGeneric = (name: string): boolean => name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).every((w) => GENERIC_WORDS.has(w));

export function createKnownContextProvider(deps: KnownContextDeps, opts?: { ttlMs?: number }): { snapshot(): string[]; refresh(): Promise<void> } {
  const ttlMs = opts?.ttlMs ?? DEFAULT_TTL_MS;
  const appNamesByIp = new Map<string, { at: number; names: string[] }>();

  const safeList = (fn: () => string[]): string[] => {
    try {
      return fn() ?? [];
    } catch {
      return [];
    }
  };

  return {
    snapshot(): string[] {
      const seen = new Set<string>();
      const out: string[] = [];
      const add = (raw: unknown): void => {
        if (typeof raw !== 'string') return;
        const name = raw.replace(/\s+/g, ' ').trim();
        const key = name.toLowerCase();
        if (name.length < MIN_ENTRY_LENGTH || seen.has(key) || isGeneric(name)) return;
        seen.add(key);
        out.push(name);
      };
      safeList(deps.getDeviceNames).forEach(add);
      // Serials go in verbatim: ≥ 4 chars, one token, so the sanitizer's whole-word match applies.
      safeList(deps.getDeviceSerials).forEach(add);
      for (const entry of appNamesByIp.values()) entry.names.forEach(add);
      safeList(deps.getNetworkHosts).forEach(add);
      return out;
    },

    async refresh(): Promise<void> {
      const nowMs = Date.now();
      const ips = safeList(deps.getReachableDeviceIps);
      await Promise.all(
        ips.map(async (ip) => {
          const cached = appNamesByIp.get(ip);
          if (cached && nowMs - cached.at < ttlMs) return;
          try {
            const names = await deps.queryAppNames(ip);
            appNamesByIp.set(ip, { at: nowMs, names: Array.isArray(names) ? names : [] });
          } catch {
            /* unreachable device: keep whatever we had */
          }
        })
      );
    }
  };
}
