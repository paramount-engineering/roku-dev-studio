/**
 * One Device Performance poll's worth of Hermes (RSG 2.0) data, produced in main by
 * `TsDebugSessionController.perfSample` from the device's single CDP session on port 9999 and plotted by the
 * JS Heap / JS CPU / JS Allocations cards. Shared so main, the preload bridge and the renderer agree on it.
 */

/** Who holds the device's inspector session: the Console/Ports TypeScript debugger, Device Performance, or both.
 *  The socket closes only when the last owner lets go. */
export type TsSessionOwner = 'debugger' | 'perf';

export interface TsPerfFunction {
  /** `name|url|line|column` — stable across polls so the renderer can aggregate over the history window. */
  key: string;
  name: string;
  /** `file.tsx:line` when the device's source map is known, else the compiled `index.js:line`, or `[native]`. */
  location: string;
  selfMs: number;
  samples: number;
}

export interface TsPerfAllocFunction {
  key: string;
  name: string;
  location: string;
  bytes: number;
}

/** Summary of the sampling CPU profile recorded since the previous poll. */
export interface TsPerfCpuWindow {
  windowMs: number;
  samples: number;
  /** Share of the window the JS thread was not idle (JS + native + host). */
  busyPct: number;
  nativePct: number;
  hostPct: number;
  functions: TsPerfFunction[];
}

/** Summary of the allocation sampling profile recorded since the previous poll. */
export interface TsPerfAllocWindow {
  allocatedBytes: number;
  samples: number;
  functions: TsPerfAllocFunction[];
}

export interface TsPerfSample {
  ip: string;
  at: number;
  heap: { used: number; total: number } | null;
  /** A garbage collection happened since the previous sample — forced from the card, or inferred from a drop. */
  gc: boolean;
  cpu: TsPerfCpuWindow | null;
  alloc: TsPerfAllocWindow | null;
}
