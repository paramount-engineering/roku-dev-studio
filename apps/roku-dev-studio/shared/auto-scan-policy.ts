/**
 * Automatic sidebar scans — the policy half, pure and dependency-free so the main process (settings
 * sanitising), the renderer (triggers + toasts) and `scripts/verify-auto-scan-settings.ts` all share
 * one definition. Design: `.discussion-docs/sidebar-device-lifecycle-and-auto-scan.md` §C/§D/§F/§G.
 *
 * Stored under one grouped `app-settings.json` key so Settings saves/resets it as a unit. Absent key =
 * every trigger on, 30 min background threshold, toast on. Unknown fields are dropped; the dropdown
 * value snaps to its fixed option set so a hand-edited file can't produce a value the UI can't show.
 */

export const AUTO_SCAN_TRIGGERS_KEY = 'auto-scan-triggers';

/** Dropdown options for "After a Long Stay in the Background", in minutes; 0 = Off. */
export const AUTO_SCAN_BACKGROUND_OPTIONS = [0, 10, 15, 30, 60, 120, 180, 240, 300] as const;
export type AutoScanBackgroundMinutes = (typeof AUTO_SCAN_BACKGROUND_OPTIONS)[number];

export type AutoScanTriggers = {
  /** Master switch: off silences every trigger below (their values are kept). */
  enabled: boolean;
  onReachabilityFlip: boolean;
  onSystemResume: boolean;
  /** Minimum time hidden before a return to the foreground scans; 0 disables this trigger. */
  backgroundAfterMinutes: AutoScanBackgroundMinutes;
  onNetworkChange: boolean;
  onRemoteLocationOnline: boolean;
  /** Start toast naming the trigger + completion toast when the list changed. */
  toastOnRun: boolean;
  /** Passive mDNS: a Roku that announces itself lands in the sidebar without a scan (main/mdns-discovery.ts). */
  listenForAnnouncements: boolean;
};

export const AUTO_SCAN_TRIGGER_DEFAULTS: Readonly<AutoScanTriggers> = Object.freeze({
  enabled: true,
  onReachabilityFlip: true,
  onSystemResume: true,
  backgroundAfterMinutes: 30,
  onNetworkChange: true,
  onRemoteLocationOnline: true,
  toastOnRun: true,
  listenForAnnouncements: true
});

const SWITCH_KEYS = [
  'enabled',
  'onReachabilityFlip',
  'onSystemResume',
  'onNetworkChange',
  'onRemoteLocationOnline',
  'toastOnRun',
  'listenForAnnouncements'
] as const;

/** Merge a persisted (or posted) value over the defaults, dropping anything unexpected. */
export function sanitizeAutoScanTriggers(raw: unknown): AutoScanTriggers {
  const out: AutoScanTriggers = { ...AUTO_SCAN_TRIGGER_DEFAULTS };
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const o = raw as Record<string, unknown>;
  for (const key of SWITCH_KEYS) {
    if (typeof o[key] === 'boolean') out[key] = o[key] as boolean;
  }
  const minutes = o.backgroundAfterMinutes;
  if (typeof minutes === 'number' && (AUTO_SCAN_BACKGROUND_OPTIONS as readonly number[]).includes(minutes)) {
    out.backgroundAfterMinutes = minutes as AutoScanBackgroundMinutes;
  }
  return out;
}

export type AutoScanTrigger =
  | 'onReachabilityFlip'
  | 'onSystemResume'
  | 'returnFromBackground'
  | 'onNetworkChange'
  | 'onRemoteLocationOnline';

/** The one question trigger code asks. Consulted at fire time, so a settings change applies to the next event. */
export function shouldAutoScan(t: AutoScanTriggers, trigger: AutoScanTrigger): boolean {
  if (!t.enabled) return false;
  if (trigger === 'returnFromBackground') return t.backgroundAfterMinutes > 0;
  return t[trigger] === true;
}

/** The listener's one question: on, and not silenced by the master switch. */
export function shouldListenForAnnouncements(t: AutoScanTriggers): boolean {
  return t.enabled && t.listenForAnnouncements;
}

/** Why an automatic scan is running — travels with the request and becomes the start toast. */
export type AutoScanReason =
  | { kind: 'reachabilityFlip'; deviceKey: string; label: string; nowReachable: boolean }
  | { kind: 'systemResume' }
  | { kind: 'returnFromBackground'; hiddenMinutes: number }
  | { kind: 'networkChange' };

export type AutoScanBurstGroup = {
  kind: 'offline' | 'online' | 'systemResume' | 'returnFromBackground' | 'networkChange';
  count: number;
};

/**
 * Several triggers collapsed into one follow-up scan: one group per kind of event (a reachability
 * flip splits by direction), counted, in first-appearance order — so the toast can say "3 devices
 * went offline" rather than a bare "3 devices changed".
 */
export function groupAutoScanReasons(reasons: AutoScanReason[]): AutoScanBurstGroup[] {
  const groups: AutoScanBurstGroup[] = [];
  for (const r of reasons) {
    const kind: AutoScanBurstGroup['kind'] =
      r.kind === 'reachabilityFlip' ? (r.nowReachable ? 'online' : 'offline') : r.kind;
    const existing = groups.find((g) => g.kind === kind);
    if (existing) existing.count += 1;
    else groups.push({ kind, count: 1 });
  }
  return groups;
}
