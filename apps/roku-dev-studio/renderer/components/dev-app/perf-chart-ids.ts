/** The Device Performance charts a device tab can show, and their display labels — one list for the
 *  card grid, the layout editor, the chart-info / export buttons and the Action Script step. */
import { S } from '@shared/strings/index.js';

export type PerfChartId = 'objects' | 'cpu' | 'memory' | 'fps' | 'sgnodes' | 'registry' | 'rendezvous' | 'beacons';

/** Default grid order (two per row) = picker order: CPU · Memory / Objects · SceneGraph Nodes /
 *  Rendezvous · Frame Rate / Registry · App Beacons. A saved per-device layout replaces it. */
export const PERF_CHART_IDS: readonly PerfChartId[] = [
  'cpu', 'memory', 'objects', 'sgnodes', 'rendezvous', 'fps', 'registry', 'beacons'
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
    default: return S.app.appBeacons;
  }
}
