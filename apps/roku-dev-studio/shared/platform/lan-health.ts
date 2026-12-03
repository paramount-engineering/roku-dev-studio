/**
 * LAN health classifier: tells "this machine is blocking local network access for Roku Dev Studio"
 * apart from "that device is off".
 *
 * Evidence (2026-12-02, macOS): a host-level block fails every same-subnet request *instantly* with
 * EHOSTUNREACH — TCP to port 8060, UDP unicast and multicast alike, for every device at once — while
 * a powered-off Roku simply times out. Windows Defender Firewall mostly drops silently, so there the
 * only tell is several devices that answered moments ago all timing out together.
 *
 * Pure: callers pass the interface table and the clock, so main can feed it live and a verify script
 * can pin the rules. State machine lives in `main/lan-health.ts`.
 */

export type LanConfidence = 'certain' | 'likely';

export interface LanSample {
  ip: string;
  /** Last result for this host. */
  ok: boolean;
  /** Error code of the last failure (`EHOSTUNREACH`, `ETIMEDOUT`, …), null on success / unknown. */
  code: string | null;
  /** When the last result landed (ms). */
  at: number;
  /** When this host last answered (ms), null if never in this process. */
  lastOkAt: number | null;
  /** When the current run of failures began (ms), null after a success. */
  failingSince: number | null;
}

export interface LanVerdict {
  blocked: boolean;
  confidence: LanConfidence | null;
  /** The code that drove the verdict, for the log line and the agent payload. */
  code: string | null;
}

/** Instant refusals the kernel or a policy filter hands back; a dead device never produces these. */
export const LAN_HARD_CODES: ReadonlySet<string> = new Set(['EHOSTUNREACH', 'ENETUNREACH', 'EACCES', 'EPERM']);
export const LAN_TIMEOUT_CODES: ReadonlySet<string> = new Set(['ETIMEDOUT', 'ESOCKETTIMEDOUT']);

/** Samples older than this no longer count — a block that ends clears itself even with no new success. */
export const LAN_WINDOW_MS = 20_000;
/** "Answered moments ago": how recent a success must be for a later timeout to count as suspicious. */
export const LAN_RECENT_OK_MS = 120_000;
/** Distinct same-subnet hosts needed before the verdict flips. */
export const LAN_MIN_HOSTS = 2;
/**
 * A host counts only once it has kept failing this long (first to latest failure of the run). A Wi-Fi roam or
 * a wake from sleep refuses every request instantly for a second or two, exactly like a block — a block keeps
 * failing the next probes, a glitch does not (2026-12-03: blocked/restored toast pairs on a healthy LAN).
 */
export const LAN_CONFIRM_MS = 5_000;

type Iface = { family: string | number; internal: boolean; address: string; netmask?: string };

const toInt = (ip: string): number | null => {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return null;
  return ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0;
};

/** True when `ip` sits inside one of this machine's own IPv4 subnets (`os.networkInterfaces()` shape). */
export function isLocalSubnet(ip: string, interfaces: Record<string, Iface[] | undefined>): boolean {
  const target = toInt(ip);
  if (target == null) return false;
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if ((iface.family !== 'IPv4' && iface.family !== 4) || iface.internal || !iface.netmask) continue;
      const addr = toInt(iface.address);
      const mask = toInt(iface.netmask);
      if (addr == null || mask == null) continue;
      if (((addr & mask) >>> 0) === ((target & mask) >>> 0)) return true;
    }
  }
  return false;
}

/**
 * Verdict from the latest sample per same-subnet host:
 * - any success inside the window → not blocked;
 * - ≥ LAN_MIN_HOSTS hosts failing for ≥ LAN_CONFIRM_MS whose last failure is a hard code → blocked, certain;
 * - ≥ LAN_MIN_HOSTS such hosts that answered within LAN_RECENT_OK_MS and now time out → blocked, likely;
 * - otherwise not blocked (one unreachable device is just one unreachable device).
 */
export function classifyLan(samples: Iterable<LanSample>, now: number): LanVerdict {
  const recent = [...samples].filter((s) => now - s.at <= LAN_WINDOW_MS);
  if (recent.some((s) => s.ok)) return { blocked: false, confidence: null, code: null };
  const confirmed = recent.filter((s) => s.failingSince != null && s.at - s.failingSince >= LAN_CONFIRM_MS);
  const hard = confirmed.filter((s) => s.code != null && LAN_HARD_CODES.has(s.code));
  if (new Set(hard.map((s) => s.ip)).size >= LAN_MIN_HOSTS) return { blocked: true, confidence: 'certain', code: hard[0].code };
  const soft = confirmed.filter(
    (s) => s.code != null && LAN_TIMEOUT_CODES.has(s.code) && s.lastOkAt != null && s.at - s.lastOkAt <= LAN_RECENT_OK_MS
  );
  if (new Set(soft.map((s) => s.ip)).size >= LAN_MIN_HOSTS) return { blocked: true, confidence: 'likely', code: soft[0].code };
  return { blocked: false, confidence: null, code: null };
}

/** Normalise what callers have: a Node error code, or the API's plain-text timeout. */
export function lanErrorCode(code: unknown, message?: unknown): string | null {
  if (typeof code === 'string' && code) return code;
  if (typeof message === 'string' && /timed out/i.test(message)) return 'ETIMEDOUT';
  return null;
}
