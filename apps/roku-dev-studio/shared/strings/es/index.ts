/**
 * Spanish (Latin American) catalog — same shape as the English base (`../index.ts`).
 * Composed from per-area sibling modules, mirroring the English composition exactly.
 * Registered as the 'es' locale in the parent index. See RUNTIME-LOCALE-SWITCHING.md.
 */
import { common } from './common.js';
import { sideloadRelay } from './sideload-relay.js';
import { settings } from './settings.js';
import { devApp } from './dev-app.js';
import { queries } from './queries.js';
import { modals } from './modals.js';
import { networkSessionViewer } from './network-session-viewer.js';
import { inspector } from './inspector.js';
import { networkInspector } from './network-inspector.js';
import { actionScripts } from './action-scripts.js';
import { consoleLog } from './console-log.js';
import { ui } from './ui.js';
import { app } from './app.js';
import { telnet } from './telnet.js';
import { fiddle } from './fiddle.js';
import { floatingRemote } from './floating-remote.js';
import { about } from './about.js';
import { deeplink } from './deeplink.js';
import { utils } from './utils.js';
import { logFileViewer } from './log-file-viewer.js';
import { menu } from './menu.js';
import { staticAnalysis } from './static-analysis.js';
// Placeholder: reuse the English Debugger strings until a Spanish translation exists.
import { debuggerStrings } from '../debugger.js';
// Placeholder: reuse the English "Try Demo App" strings until a Spanish translation exists.
import { tryDemoApp } from '../try-demo-app.js';
// Placeholder: reuse the English Crash Report strings until a translation exists.
import { crashReport } from '../crashReport.js';
// Placeholder: reuse the English Ports window strings until a translation exists.
import { portTerminal } from '../port-terminal.js';
import { toolRequests } from './tool-requests.js';
import { packager } from './packager.js';

export const es = {
  common,
  sideloadRelay,
  settings,
  devApp,
  queries,
  modals,
  networkSessionViewer,
  inspector,
  networkInspector,
  actionScripts,
  consoleLog,
  ui,
  app,
  telnet,
  fiddle,
  floatingRemote,
  about,
  deeplink,
  utils,
  logFileViewer,
  menu,
  debugger: debuggerStrings,
  staticAnalysis,
  tryDemoApp,
  crashReport,
  portTerminal,
  toolRequests,
  packager,
};
