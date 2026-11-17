/**
 * Per-tool token-bucket rate limiter for the MCP bridge.
 *
 * A small bucket per (tool / endpoint) so a runaway agent loop can't saturate
 * a device, the LAN, or the bridge worker pool. Process-local; reset on every
 * Dev Studio launch.
 *
 * Defaults (per minute):
 *   - read-only ops:  60
 *   - destructive ops: 20
 *
 * Buckets refill linearly at `capacity / windowMs` tokens per ms.
 * `take()` returns `{ allowed, retryAfterMs }`. The retry hint is what
 * the bridge surfaces in `Retry-After` and `retryAfterMs` body fields.
 *
 * Why token bucket and not a fixed sliding window:
 *   - Bursty agents: a coding LLM frequently fires 3–5 quick reads to
 *     orient itself, then idles. A token bucket lets that burst land
 *     immediately as long as long-run throughput stays under the cap.
 *   - Deterministic recovery: the agent gets a precise `retryAfterMs`,
 *     not "wait until the window slides".
 */

import { classifyMcpRoute } from './mcp-route-class';

type Bucket = {
  /** Available tokens (fractional during refill). */
  tokens: number;
  /** Last time the bucket was refilled. */
  lastRefillAt: number;
  /** Capacity (max tokens) — captured per bucket for variable per-tool caps. */
  capacity: number;
  /** Window in ms over which one full bucket replenishes. */
  windowMs: number;
};

const buckets = new Map<string, Bucket>();

/**
 * Upper bound on distinct buckets. Keys are derived from the request path/op id, which
 * is caller-controlled — a looping agent hitting `/op/<garbage-N>` or arbitrary POST
 * paths would otherwise grow this map without bound. Legit traffic uses only a few dozen
 * keys, so 512 is comfortably above real usage while capping worst-case memory.
 */
const MAX_BUCKETS = 512;

/** Evict the least-recently-refilled bucket to keep the map bounded. */
function evictOldestBucket(): void {
  let oldestKey: string | undefined;
  let oldestAt = Infinity;
  for (const [k, v] of buckets) {
    if (v.lastRefillAt < oldestAt) {
      oldestAt = v.lastRefillAt;
      oldestKey = k;
    }
  }
  if (oldestKey !== undefined) buckets.delete(oldestKey);
}

export type RateDecision = { allowed: true } | { allowed: false; retryAfterMs: number };

/**
 * Try to take one token from the named bucket. The first call seeds the
 * bucket with its full capacity; subsequent calls refill at
 * `capacity / windowMs` tokens / ms.
 */
export function take(key: string, capacity: number, windowMs: number): RateDecision {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b) {
    if (buckets.size >= MAX_BUCKETS) evictOldestBucket();
    b = { tokens: capacity, lastRefillAt: now, capacity, windowMs };
    buckets.set(key, b);
  }
  // If the per-bucket settings changed (e.g. a new build adjusted defaults),
  // adopt the new settings on the next call. Tokens are reset to capacity
  // because the old bucket's accumulated balance no longer maps cleanly.
  if (b.capacity !== capacity || b.windowMs !== windowMs) {
    b.capacity = capacity;
    b.windowMs = windowMs;
    b.tokens = Math.min(b.tokens, capacity);
  }
  const elapsed = Math.max(0, now - b.lastRefillAt);
  const refillRate = b.capacity / b.windowMs; // tokens per ms
  b.tokens = Math.min(b.capacity, b.tokens + elapsed * refillRate);
  b.lastRefillAt = now;
  if (b.tokens >= 1) {
    b.tokens -= 1;
    return { allowed: true };
  }
  // 0 < tokens < 1 → time to next whole token = (1 - tokens) / refillRate.
  const retryAfterMs = Math.max(1, Math.ceil((1 - b.tokens) / refillRate));
  return { allowed: false, retryAfterMs };
}

export type RateBudget = {
  key: string;
  capacity: number;
  windowMs: number;
};

const READ_CAP = 60;
const DESTRUCTIVE_CAP = 20;
const WINDOW_MS = 60_000;

/**
 * Which bucket (if any) a request belongs to — derived from the shared route table in `mcp-route-class.ts`, the
 * same table the audit log classifies with, so the two can never disagree. Null = never rate-limited (in-memory
 * state GETs).
 */
export function rateBudgetForRequest(
  method: string,
  pathname: string,
  lookupOp: (id: string) => { destructive: boolean } | undefined
): RateBudget | null {
  const cls = classifyMcpRoute(method, pathname, lookupOp);
  if (!cls || !cls.rateKey) return null;
  return { key: cls.rateKey, capacity: cls.rateCap === 'destructive' ? DESTRUCTIVE_CAP : READ_CAP, windowMs: WINDOW_MS };
}
