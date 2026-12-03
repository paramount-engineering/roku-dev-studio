/**
 * ECP (External Control Protocol) reference catalog for the Query tab's combobox: the endpoints from
 * Roku's External Control API page plus the port-8080 debug-console commands from the debugging page.
 * DATA ONLY — the localizable one-line descriptions live in `S.queries.ecpRef[id]` (same split as the
 * BrightScript error catalog); the renderer joins the two when it searches.
 *
 * `{placeholder}` segments mark the part a user has to fill in (an app id, a key name, a choice such
 * as `{on|off}`); picking such an entry fills the field and selects the placeholder instead of running.
 * `quick` names the quick-access row (an `S.app` key) that already runs this endpoint, if any.
 *
 * Sources (read 2026-11-09):
 *   https://developer.roku.com/docs/developer-program/dev-tools/external-control-api.md
 *   https://developer.roku.com/docs/developer-program/debugging/debugging-channels.md
 */
export type EcpRefMethod = 'GET' | 'POST' | '8080';

export interface EcpRefEntry {
  /** Stable slug — the key into `S.queries.ecpRef`. */
  id: string;
  method: EcpRefMethod;
  /** ECP path (leading slash) or the bare 8080 console command, with `{placeholder}` segments. */
  path: string;
  /** `S.app` key of the quick-access row that runs this endpoint, when one exists. */
  quick?: string;
  /** Extra lower-case search words beyond the path and description. */
  tags?: string[];
}

export const ECP_REFERENCE_URL = 'https://developer.roku.com/docs/developer-program/dev-tools/external-control-api.md';

export const ECP_REFERENCE: readonly EcpRefEntry[] = [
  // ── GET /query/* ──
  { id: 'device-info', method: 'GET', path: '/query/device-info', quick: 'queryDeviceInfo', tags: ['model', 'version', 'serial', 'network'] },
  { id: 'apps', method: 'GET', path: '/query/apps', quick: 'queryAllApps', tags: ['channels', 'installed'] },
  { id: 'active-app', method: 'GET', path: '/query/active-app', quick: 'queryActiveApp', tags: ['foreground', 'screensaver'] },
  { id: 'media-player', method: 'GET', path: '/query/media-player', quick: 'queryMediaPlayer', tags: ['playback', 'video', 'position'] },
  { id: 'tv-channels', method: 'GET', path: '/query/tv-channels', tags: ['tuner'] },
  { id: 'tv-active-channel', method: 'GET', path: '/query/tv-active-channel', tags: ['tuner'] },
  { id: 'sgnodes-all', method: 'GET', path: '/query/sgnodes/all', quick: 'queryAllNodes', tags: ['scenegraph', 'nodes', 'leak'] },
  { id: 'sgnodes-roots', method: 'GET', path: '/query/sgnodes/roots', quick: 'queryRootNodes', tags: ['scenegraph', 'nodes', 'leak'] },
  { id: 'sgnodes-node', method: 'GET', path: '/query/sgnodes/nodes?node-id={nodeId}', tags: ['scenegraph', 'nodes'] },
  { id: 'app-ui', method: 'GET', path: '/query/app-ui', quick: 'queryAppUiTree', tags: ['scenegraph', 'tree', 'ui'] },
  { id: 'sgrendezvous', method: 'GET', path: '/query/sgrendezvous', quick: 'qsSgRendezvous', tags: ['rendezvous', 'threads', 'events'] },
  { id: 'fwbeacons', method: 'GET', path: '/query/fwbeacons', quick: 'qsFwBeacons', tags: ['beacons', 'lifecycle', 'events'] },
  { id: 'chanperf', method: 'GET', path: '/query/chanperf', quick: 'queryChannelPerf', tags: ['memory', 'cpu', 'performance'] },
  { id: 'chanperf-app', method: 'GET', path: '/query/chanperf/{appId}?duration-seconds={seconds}', tags: ['memory', 'cpu', 'performance'] },
  { id: 'graphics-frame-rate', method: 'GET', path: '/query/graphics-frame-rate', quick: 'queryFrameRate', tags: ['fps', 'performance'] },
  { id: 'r2d2-bitmaps', method: 'GET', path: '/query/r2d2-bitmaps', tags: ['texture', 'memory', 'images'] },
  { id: 'registry', method: 'GET', path: '/query/registry/{appId}', quick: 'queryRegistry', tags: ['storage', 'dev'] },
  { id: 'app-state', method: 'GET', path: '/query/app-state/{appId}', quick: 'queryAppState', tags: ['background', 'active', 'dev'] },
  { id: 'app-object-counts', method: 'GET', path: '/query/app-object-counts/{appId}', quick: 'queryObjectCounts', tags: ['memory', 'objects', 'leak', 'dev'] },
  // ── POST ──
  { id: 'keypress', method: 'POST', path: '/keypress/{key}', tags: ['remote', 'home', 'select', 'back', 'play', 'lit_'] },
  { id: 'keydown', method: 'POST', path: '/keydown/{key}', tags: ['remote', 'hold'] },
  { id: 'keyup', method: 'POST', path: '/keyup/{key}', tags: ['remote', 'release'] },
  { id: 'launch', method: 'POST', path: '/launch/{appId}?contentId={contentId}&mediaType={mediaType}', tags: ['deep link', 'open', 'dev'] },
  { id: 'input', method: 'POST', path: '/input?{name}={value}', tags: ['roinput', 'event', 'deep link'] },
  { id: 'exit-app', method: 'POST', path: '/exit-app/{appId}', tags: ['suspend', 'terminate', 'close', 'dev'] },
  { id: 'sgrendezvous-track', method: 'POST', path: '/sgrendezvous/track', tags: ['rendezvous', 'start'] },
  { id: 'sgrendezvous-untrack', method: 'POST', path: '/sgrendezvous/untrack', tags: ['rendezvous', 'stop'] },
  { id: 'fwbeacons-track', method: 'POST', path: '/fwbeacons/track/{appId}', tags: ['beacons', 'start', 'dev'] },
  { id: 'fwbeacons-untrack', method: 'POST', path: '/fwbeacons/untrack', tags: ['beacons', 'stop'] },
  // ── Port 8080 debug console ──
  { id: 'plugins', method: '8080', path: 'plugins', quick: 'queryPlugins', tags: ['apps', 'installed'] },
  { id: 'free', method: '8080', path: 'free', quick: 'queryMemory', tags: ['memory', 'ram'] },
  { id: 'brightscript-warnings', method: '8080', path: 'brightscript_warnings {count}', tags: ['console', 'warnings'] },
  { id: 'chanperf-repeat', method: '8080', path: 'chanperf -r {seconds}', tags: ['memory', 'cpu', 'performance', 'repeat'] },
  { id: 'logrendezvous', method: '8080', path: 'logrendezvous {on|off}', tags: ['rendezvous', 'console', 'threads'] },
  { id: 'loaded-textures', method: '8080', path: 'loaded_textures', tags: ['texture', 'images', 'memory'] },
  { id: 'r2d2-bitmaps-console', method: '8080', path: 'r2d2_bitmaps', tags: ['texture', 'images', 'memory'] },
  { id: 'remove-plugin', method: '8080', path: 'remove_plugin {appId}', tags: ['uninstall', 'delete', 'app'] },
  { id: 'sgnodes-id', method: '8080', path: 'sgnodes {nodeId}', tags: ['scenegraph', 'nodes'] },
  { id: 'sgperf', method: '8080', path: 'sgperf {start|clear|report|stop}', tags: ['scenegraph', 'performance', 'rendezvous'] },
  { id: 'sgversion', method: '8080', path: 'sgversion {force|default} {1.0|1.1}', tags: ['scenegraph', 'rsg_version', 'observer'] },
  { id: 'clear-launch-caches', method: '8080', path: 'clear_launch_caches', quick: 'queryClearLaunchCaches', tags: ['launch', 'cache', 'cold', 'performance'] },
  { id: 'bsprof-resume', method: '8080', path: 'bsprof-resume', quick: 'qsBsProfiler', tags: ['profiler', 'brightscript', 'bs_prof'] },
  { id: 'bsprof-status', method: '8080', path: 'bsprof-status', quick: 'qsBsProfiler', tags: ['profiler', 'brightscript', 'bs_prof'] },
  { id: 'bsprof-pause', method: '8080', path: 'bsprof-pause', quick: 'qsBsProfiler', tags: ['profiler', 'brightscript', 'bs_prof'] },
  { id: 'fps-display', method: '8080', path: 'fps_display {0|1}', tags: ['fps', 'overlay', 'memory'] }
];

const PLACEHOLDER = /\{[^}]*\}/;

/** First `{placeholder}` in a path as a [start, end) selection range, or null when the path is complete. */
export function placeholderRange(path: string): [number, number] | null {
  const m = PLACEHOLDER.exec(path);
  return m ? [m.index, m.index + m[0].length] : null;
}

/** The static part of a path before its first placeholder or query string, lower-cased, no leading slash. */
function staticPrefix(path: string): string {
  return path.replace(/^\/+/, '').split(/[{?]/)[0]!.toLowerCase();
}

/**
 * How typed text should run: no slash = a port-8080 console command (`free`, `sgnodes all`); a path
 * under one of the catalog's POST prefixes (`/keypress/…`, `/launch/…`, `/sgrendezvous/track`) = POST;
 * anything else = GET.
 */
export function ecpMethodFor(text: string): EcpRefMethod {
  const t = text.trim();
  if (!t.includes('/')) return '8080';
  const p = t.replace(/^\/+/, '').toLowerCase();
  for (const e of ECP_REFERENCE) {
    if (e.method === 'POST' && p.startsWith(staticPrefix(e.path))) return 'POST';
  }
  return 'GET';
}
