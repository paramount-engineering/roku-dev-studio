/**
 * Ring buffers behind the Device Performance samplers: fixed-length arrays, newest sample last,
 * `null` for a slot the poll missed. Shared by the host sampler (device-metrics.ts) and the extra
 * cards (perf-extra-charts.ts) so both keep one resize / push semantics.
 */

/** Generic over `T` so the same machinery covers numeric rings and per-poll breakdown rings
 *  (`Array<ObjectCountRow[] | null>`). */
export function makeRing<T>(len: number): Array<T | null> {
  return Array.from({ length: len }, () => null);
}

/** Resize keeping the newest `min(old, new)` slots, right-aligned; new slots are null. */
export function resizeRingPreserve<T>(old: Array<T | null>, newLen: number): Array<T | null> {
  const next = makeRing<T>(newLen);
  const take = Math.min(old.length, newLen);
  const srcStart = old.length - take;
  const dstStart = newLen - take;
  for (let i = 0; i < take; i++) {
    next[dstStart + i] = old[srcStart + i];
  }
  return next;
}

export function pushRing<T>(ring: Array<T | null>, value: T | null): void {
  ring.shift();
  ring.push(value);
}

/**
 * Last non-null value in a ring, scanning from the end. Replaces the hot-path
 * `[...ring].reverse().find(...)` which copied the whole ring (up to 7200 slots) and
 * reversed it on every metrics frame, several times per frame.
 */
export function lastNonNull(ring: Array<number | null>): number | null {
  for (let i = ring.length - 1; i >= 0; i--) {
    const v = ring[i];
    if (v != null) return v;
  }
  return null;
}

/**
 * Max finite value across one or more rings (0 when there is none). Replaces
 * `Math.max(0, ...[...a,...b].filter(...))` which both allocated a merged+filtered array and
 * spread up to ~28k elements into a variadic call (a stack-overflow risk at large history).
 */
export function maxFiniteAcross(...rings: Array<Array<number | null>>): number {
  let max = 0;
  for (const ring of rings) {
    for (const v of ring) {
      if (v != null && Number.isFinite(v) && v > max) max = v;
    }
  }
  return max;
}
