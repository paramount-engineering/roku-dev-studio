/**
 * Settings → RSG 2.0 switches the main window reads: "Show JavaScript Charts in Device Performance" (the Hermes cards,
 * components/dev-app/perf-ts-charts.ts + device-metrics.ts), "Enable TypeScript Debugger" (the Console TS pane,
 * the Ports window's 9999 tab, the Dev App card's TS knob) and "Link Project Folders" (the Dev App project line, the
 * Console TS source-map row). Each is read once and re-read on every Settings save; on (the default) until the first
 * read lands.
 */
import {
  RSG_JS_CHARTS_KEY,
  RSG_PROJECT_LINKING_KEY,
  RSG_TS_DEBUGGER_KEY,
  rsgJsChartsEnabledFrom,
  rsgProjectLinkingEnabledFrom,
  rsgTsDebuggerEnabledFrom
} from '@shared/platform/rsg-settings.js';
import { onAppSettingsChanged } from './app-settings-change-bus.js';

function cachedSwitch(key: string, read: (value: unknown) => boolean): { get: () => boolean; onChange: (fn: () => void) => () => void } {
  let enabled = true;
  let started = false;
  const listeners = new Set<() => void>();
  async function load(): Promise<void> {
    try {
      const res = (await window.roku.getSetting(key)) as { value?: unknown } | undefined;
      enabled = read(res?.value);
    } catch {
      enabled = true;
    }
    for (const fn of listeners) fn();
  }
  function start(): void {
    if (started) return;
    started = true;
    void load();
    onAppSettingsChanged(() => {
      void load();
    });
  }
  return {
    get: () => {
      start();
      return enabled;
    },
    onChange: (fn) => {
      listeners.add(fn);
      start();
      return () => {
        listeners.delete(fn);
      };
    }
  };
}

const jsCharts = cachedSwitch(RSG_JS_CHARTS_KEY, rsgJsChartsEnabledFrom);
const tsDebugger = cachedSwitch(RSG_TS_DEBUGGER_KEY, rsgTsDebuggerEnabledFrom);
const projectLinking = cachedSwitch(RSG_PROJECT_LINKING_KEY, rsgProjectLinkingEnabledFrom);

export const isRsgJsChartsEnabled = jsCharts.get;
export const onRsgJsChartsChanged = jsCharts.onChange;
export const isRsgTsDebuggerEnabled = tsDebugger.get;
export const onRsgTsDebuggerChanged = tsDebugger.onChange;
export const isRsgProjectLinkingEnabled = projectLinking.get;
export const onRsgProjectLinkingChanged = projectLinking.onChange;
