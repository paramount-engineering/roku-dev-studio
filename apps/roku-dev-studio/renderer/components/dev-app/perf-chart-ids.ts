/** The Device Performance charts a device tab can show, and their display labels — one list for the
 *  card grid, the layout editor, the chart-info / export buttons and the Action Script step. */
import { S } from '@shared/strings/index.js';

export type PerfChartId = 'objects' | 'cpu' | 'memory' | 'fps' | 'sgnodes' | 'registry' | 'rendezvous' | 'beacons' | 'jsheap' | 'jscpu' | 'jsalloc';

/** Hermes (RSG 2.0) charts: offered to every device in Configure, drawn only while an RSG 2.0 app is in front
 *  and the inspector on port 9999 answers (perf-ts-charts.ts). */
export const RSG_PERF_CHART_IDS: readonly PerfChartId[] = ['jsheap', 'jscpu', 'jsalloc'];
export function isRsgPerfChartId(id: string): id is 'jsheap' | 'jscpu' | 'jsalloc' {
  return (RSG_PERF_CHART_IDS as readonly string[]).includes(id);
}

/** Default grid order (two per row) = picker order: CPU · Memory / Objects · SceneGraph Nodes /
 *  Rendezvous · Frame Rate / Registry · App Beacons / JS Heap · JS CPU / JS Allocations. A saved per-device
 *  layout replaces it (the RSG 2.0 cards stay hidden on devices without an RSG 2.0 app in front). */
export const PERF_CHART_IDS: readonly PerfChartId[] = [
  'cpu', 'memory', 'objects', 'sgnodes', 'rendezvous', 'fps', 'registry', 'beacons', 'jsheap', 'jscpu', 'jsalloc'
];

export function isPerfChartId(v: unknown): v is PerfChartId {
  return typeof v === 'string' && (PERF_CHART_IDS as readonly string[]).includes(v);
}

export function perfChartLabel(id: PerfChartId): string {
  switch (id) {
    case 'objects': return S.app.brightScriptObjects;
    case 'cpu': return S.app.cpuUsage;
    case 'memory': return S.app.sectionMemoryUsage;
    case 'fps': return S.app.frameRate;
    case 'sgnodes': return S.app.sceneGraphNodes;
    case 'registry': return S.app.registryUsage;
    case 'rendezvous': return S.app.sgRendezvous;
    case 'jsheap': return S.app.jsHeap;
    case 'jscpu': return S.app.jsCpu;
    case 'jsalloc': return S.app.jsAllocations;
    default: return S.app.appBeacons;
  }
}
