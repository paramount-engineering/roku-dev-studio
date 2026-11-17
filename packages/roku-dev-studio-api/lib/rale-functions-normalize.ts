/**
 * Normalize RALE getExternalControlFunctions response.
 * Renderer uses the same logic via preload (`rokuNormalize`); keep behavior in sync with this file only.
 */

'use strict';

const EMPTY_PARAMS: unknown[] = [];

/**
 * Normalized App Connector Function entry.
 *
 * Channels may optionally include a `description` per function in the
 * `GetExternalControlFunctions` payload; we preserve it here so every
 * downstream consumer (Inspector hint, Builder, MCP `list_app_connector_functions`,
 * bridge state push) can show or forward it. `description` is optional and
 * absent when the channel didn't declare one.
 *
 * @param {unknown} raw
 * @returns {Array<{ name: string, params: unknown[], description?: string }>}
 */
function normalizeRaleFunctions(raw: unknown): Array<{
  name: string;
  params: unknown[];
  description?: string;
}> {
  if (!raw || !Array.isArray(raw)) return [];
  return raw.map((f: unknown) => {
    if (typeof f === 'string') {
      return { name: f, params: EMPTY_PARAMS };
    }
    if (f && typeof f === 'object') {
      const o = f as Record<string, unknown>;
      const name = o.name ?? o.functionName ?? 'unknown';
      const params = Array.isArray(o.params)
        ? o.params
        : Array.isArray(o.parameters)
          ? o.parameters
          : EMPTY_PARAMS;
      const entry: { name: string; params: unknown[]; description?: string } = {
        name: String(name),
        params
      };
      const description = typeof o.description === 'string' ? o.description.trim() : '';
      if (description) entry.description = description;
      return entry;
    }
    return { name: 'unknown', params: EMPTY_PARAMS };
  });
}

/**
 * Interpret raleCommand / one-shot result for getExternalControlFunctions.
 * @param {{ success?: boolean, data?: unknown, error?: string }} raleResult
 * @returns {{ ok: true, functions: Array<{ name: string, params: unknown[], description?: string }>, raw?: unknown } | { ok: false, error: string, raw?: unknown }}
 */
function parseGetExternalControlFunctionsResponse(raleResult: unknown): {
  ok: true;
  functions: Array<{ name: string; params: unknown[]; description?: string }>;
  raw?: unknown;
} | { ok: false; error: string; raw?: unknown } {
  const rr = raleResult as { success?: boolean; data?: unknown; error?: string } | null | undefined;
  if (!rr || rr.success === false) {
    return { ok: false, error: (rr && rr.error) || 'RALE command failed' };
  }
  let d: unknown = rr.data;
  if (d == null) {
    return { ok: false, error: 'Empty response from getExternalControlFunctions' };
  }
  if (typeof d === 'string') {
    try {
      d = JSON.parse(d) as unknown;
    } catch {
      return { ok: false, error: 'Response was not valid JSON', raw: rr.data };
    }
  }
  if (!d || typeof d !== 'object') {
    return { ok: false, error: 'Unexpected response shape', raw: d };
  }
  const obj = d as Record<string, unknown>;
  if (obj.success === false) {
    return {
      ok: false,
      error:
        'Channel returned success:false — implement GetExternalControlFunctions in your scene (see Dev Studio App Connector docs).',
      raw: d
    };
  }
  let funcs: unknown = null;
  if (Array.isArray(obj.functions)) {
    funcs = obj.functions;
  } else if (obj.response && typeof obj.response === 'object' && Array.isArray((obj.response as Record<string, unknown>).functions)) {
    funcs = (obj.response as Record<string, unknown>).functions;
  }
  if (funcs) {
    return { ok: true, functions: normalizeRaleFunctions(funcs), raw: d };
  }
  return { ok: false, error: 'No functions array in response', raw: d };
}

/** What `positionalizeFunctionParams` worked out about an App Function call — callers decide how strict to be. */
export interface PositionalizedFunctionParams {
  /** The channel's declaration, when the name exists. */
  fn: { name: string; params: unknown[]; description?: string } | undefined;
  /** How `functionParams` arrived: a positional array, a named object, nothing, or something else. */
  form: 'array' | 'object' | 'empty' | 'invalid';
  /** The positional array Roku's `ExecuteFunction(name, params)` reads (`params[0]`, `params[1]`, …). */
  params: unknown[];
  /** Declared parameter names, in order. */
  declared: string[];
  /** Declared names the named-object form did not supply (their slots are `undefined`). */
  missing: string[];
  /** `params.length` differs from the declaration. */
  countMismatch: boolean;
}

/**
 * Resolve an `appFunction` call's `functionParams` to the positional array the channel reads — an array passes
 * through, a named object is reordered by the function's declared parameter names, nothing becomes `[]`. The one
 * conversion for the Builder/Executor engine, the `rds` CLI runner and the MCP `app_function` tool, so a script
 * behaves the same on every surface; each caller applies its own policy to `missing` / `countMismatch` / `form`.
 */
function positionalizeFunctionParams(
  fns: ReadonlyArray<{ name?: unknown; params?: unknown }> | null | undefined,
  functionName: string,
  raw: unknown
): PositionalizedFunctionParams {
  const fn = (Array.isArray(fns) ? fns : []).find((f) => f && f.name === functionName) as
    | { name: string; params: unknown[]; description?: string }
    | undefined;
  const declaredEntries = fn && Array.isArray(fn.params) ? fn.params : [];
  const declared = declaredEntries.map((p) => (p && typeof p === 'object' && typeof (p as { name?: unknown }).name === 'string' ? (p as { name: string }).name : ''));
  let form: PositionalizedFunctionParams['form'];
  let params: unknown[];
  let missing: string[] = [];
  if (Array.isArray(raw)) {
    form = 'array';
    params = raw;
  } else if (raw == null) {
    form = 'empty';
    params = [];
  } else if (typeof raw === 'object') {
    form = 'object';
    const named = raw as Record<string, unknown>;
    params = declared.map((name) => (name ? named[name] : undefined));
    missing = declared.filter((name) => name && named[name] === undefined);
  } else {
    form = 'invalid';
    params = [];
  }
  return { fn, form, params, declared, missing, countMismatch: !!fn && params.length !== declared.length };
}

module.exports = { normalizeRaleFunctions, parseGetExternalControlFunctionsResponse, positionalizeFunctionParams };
