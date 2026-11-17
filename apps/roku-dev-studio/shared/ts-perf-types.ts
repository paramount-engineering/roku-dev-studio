/**
 * Renderer-side alias for the Device Performance (RSG 2.0 / Hermes) perf types, which live with their producer in
 * `roku-dev-studio-api/lib/ts-debugger/ts-perf-types.ts`. Type-only: the renderer build erases this module, so no
 * bare package specifier ever reaches the browser.
 */
export type * from 'roku-dev-studio-api/lib/ts-debugger/ts-perf-types';
