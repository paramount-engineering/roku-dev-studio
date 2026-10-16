/**
 * Help for Action Scripts builder steps: uses **action type** plus **current sub-selections**
 * (presets, wait mode, if source, RALE command, key, legacy telnet preset, etc.).
 */

import {
  getSchema,
  QUERY_PRESETS,
  POST_PRESETS,
  SYSTEM_TELNET_PRESETS,
  KEYPRESS_GROUPS
} from './action-registry.js';
import { getRaleBuiltinDefForCommand } from './rale-command-param-ui.js';
import { escapeHtml, setSafeHTML } from '../../modules/utils/dom.js';
import {
  prepareModalOpenOrigin,
  playModalOpenMotion,
  closeModalWithOriginMotion
} from '../../modules/utils/modal-origin-motion.js';
import { attachBackdropClickToClose } from '../../modules/utils/modal-backdrop-click.js';
import { registerRetranslate } from '../../modules/ui/retranslate-registry.js';

// A single active registration: the OPEN step-help modal re-renders itself in the current
// locale on a live language change (its content is read-only, so a full rebuild is state-safe).
let unregisterHelpRetranslate: (() => void) | null = null;
import { S } from '@shared/strings/index.js';

export type ActionStepHelpContext = {
  actionType: string;
  /** e.g. wait:condition:rale-node-field, query:custom, raleCommand:getNodeById */
  variantKey: string;
  /** Shown after em dash in the modal title */
  subtitle: string;
};

/**
 * Subset of an App Connector function record we care about for the help modal:
 * just enough to look up a function by name and surface its channel-supplied
 * description. Matches both `AppConnectorFunction` (modules/app-connector) and
 * `ExternalControlFunctionMeta` (inspector-types).
 */
type AppFunctionLike = { name?: string; description?: string };

/** Resolver for the currently-loaded App Connector function list. */
export type GetAppFunctions = () => unknown[] | null | undefined;

function selValue(root: HTMLElement, selector: string): string {
  const el = root.querySelector(selector);
  if (el instanceof HTMLSelectElement) return el.value.trim();
  return '';
}

function keypressLabelForValue(keyVal: string): string {
  if (!keyVal) return '';
  for (const g of KEYPRESS_GROUPS) {
    for (const k of g.keys) {
      const val = typeof k === 'string' ? k : k.value;
      if (val === keyVal) return typeof k === 'string' ? k : k.label;
    }
  }
  return keyVal;
}

/**
 * Reads the builder step-fields DOM to determine the current sub-action (preset, mode, command, etc.).
 */
export function collectActionStepHelpContext(
  actionType: string,
  fieldsRoot: HTMLElement | null
): ActionStepHelpContext {
  const type = actionType && String(actionType).trim() ? String(actionType).trim() : 'query';
  const root = fieldsRoot;

  if (!root) {
    return { actionType: type, variantKey: type, subtitle: '' };
  }

  if (type === 'query') {
    const preset = selValue(root, '.builder-query-preset');
    if (preset === '') {
      return { actionType: type, variantKey: 'query:custom', subtitle: S.actionScripts.helpSubCustomEndpoint };
    }
    const meta = QUERY_PRESETS.find((p) => p.endpoint === preset);
    const subtitle = meta ? meta.label : preset;
    return { actionType: type, variantKey: `query:${preset}`, subtitle };
  }

  if (type === 'post') {
    const ep = selValue(root, '.builder-post-preset');
    if (!ep) {
      return { actionType: type, variantKey: 'post:__none__', subtitle: S.actionScripts.helpSubSelectPost };
    }
    const meta = POST_PRESETS.find((p) => p.endpoint === ep);
    return { actionType: type, variantKey: `post:${ep}`, subtitle: meta ? meta.label : ep };
  }

  if (type === 'wait') {
    const mode = selValue(root, '.builder-field-wait-mode') || 'delay';
    if (mode === 'delay') {
      return { actionType: type, variantKey: 'wait:delay', subtitle: S.actionScripts.helpSubFixedDelay };
    }
    const src = selValue(root, '.builder-field-wait-source') || 'media-player';
    const srcLabel =
      src === 'rale-node-field'
        ? S.actionScripts.sourceRaleNodeField
        : src === 'media-player'
          ? S.actionScripts.sourceMediaPlayer
          : src;
    return {
      actionType: type,
      variantKey: `wait:condition:${src}`,
      subtitle: S.actionScripts.helpUntilCondition(srcLabel)
    };
  }

  if (type === 'if') {
    const labels = ifSourceLabels();
    const sources = Array.from(root.querySelectorAll('.builder-if-item .builder-field-if-source')).map(
      (el) => (el as HTMLSelectElement).value || 'media-player'
    );
    if (sources.length > 1) {
      // Several conditions: the modal describes the whole step (how All / Any combine them), then
      // each distinct source once — not just whichever condition happens to be first.
      const match = selValue(root, '.builder-field-if-match') === 'any' ? 'any' : 'all';
      const unique = Array.from(new Set(sources));
      return {
        actionType: type,
        variantKey: `if:multi:${match}:${sources.length}:${unique.join(',')}`,
        subtitle: `${match === 'any' ? S.actionScripts.ifMatchAny : S.actionScripts.ifMatchAll} · ${S.actionScripts.helpSubIfConditions(sources.length)}`
      };
    }
    const src = sources[0] || selValue(root, '.builder-field-if-source') || 'media-player';
    return { actionType: type, variantKey: `if:${src}`, subtitle: labels[src] || src };
  }

  if (type === 'raleCommand') {
    const cmd = selValue(root, '.builder-field-rale-command');
    if (!cmd) {
      return { actionType: type, variantKey: 'raleCommand:__none__', subtitle: S.actionScripts.helpSubSelectCommand };
    }
    const def = getRaleBuiltinDefForCommand(cmd);
    return {
      actionType: type,
      variantKey: `raleCommand:${cmd}`,
      subtitle: def && def.label ? String(def.label) : cmd
    };
  }

  if (type === 'appFunction') {
    const fn = selValue(root, '.builder-field-functionName');
    if (!fn) {
      return { actionType: type, variantKey: 'appFunction:__none__', subtitle: S.actionScripts.selectAFunction };
    }
    return { actionType: type, variantKey: `appFunction:${fn}`, subtitle: fn };
  }

  if (type === 'keypress') {
    const key = selValue(root, '.builder-field-key-select');
    if (!key) {
      return { actionType: type, variantKey: 'keypress:__none__', subtitle: S.actionScripts.helpSubSelectKey };
    }
    return { actionType: type, variantKey: `keypress:${key}`, subtitle: keypressLabelForValue(key) };
  }

  if (type === 'systemTelnet') {
    const cmd = selValue(root, '.builder-system-telnet-preset');
    const meta = SYSTEM_TELNET_PRESETS.find((p) => p.telnetCommand === cmd);
    return {
      actionType: type,
      variantKey: cmd ? `systemTelnet:${cmd}` : 'systemTelnet:__none__',
      subtitle: meta ? meta.label : cmd || S.actionScripts.helpSubSelectCommandShort
    };
  }

  return { actionType: type, variantKey: type, subtitle: '' };
}

/**
 * Exact variant → body HTML (modal body only). Built as a FUNCTION (not a
 * module-level const) so each call reads `S.*` from the ACTIVE locale — a
 * captured const would freeze the startup locale and never update on a live
 * language switch.
 */
const variantHelpBodies = (): Record<string, string> => ({
  'query:custom': S.actionScripts.helpBodyQueryCustom,
  'query:telnet:plugins': S.actionScripts.helpBodyQueryTelnetPlugins,
  'query:telnet:free': S.actionScripts.helpBodyQueryTelnetFree,
  'post:__none__': S.actionScripts.helpBodyPostNone,
  'wait:delay': S.actionScripts.helpBodyWaitDelay,
  'wait:condition:media-player': S.actionScripts.helpBodyWaitMediaPlayer,
  'wait:condition:rale-node-field': S.actionScripts.helpBodyWaitRale,
  'if:media-player': S.actionScripts.helpBodyIfMediaPlayer,
  'if:active-app': S.actionScripts.helpBodyIfActiveApp,
  'if:rale-node-field': S.actionScripts.helpBodyIfRale,
  'if:variables': S.actionScripts.helpBodyIfVariables,
  'raleCommand:__none__': S.actionScripts.helpBodyRaleNone,
  'appFunction:__none__': S.actionScripts.helpBodyAppFunctionNone,
  'keypress:__none__': S.actionScripts.helpBodyKeypressNone,
  'systemTelnet:__none__': S.actionScripts.helpBodySystemTelnetNone,
  'systemTelnet:plugins': S.actionScripts.helpBodySystemTelnetPlugins,
  'systemTelnet:free': S.actionScripts.helpBodySystemTelnetFree
});

/**
 * Fallback body per top-level action type (when no variant match). A FUNCTION
 * for the same live-locale reason as `variantHelpBodies` above.
 */
const actionFallbackBodies = (): Record<string, string> => ({
  query: S.actionScripts.helpFallbackQuery,
  post: S.actionScripts.helpFallbackPost,
  keypress: S.actionScripts.helpFallbackKeypress,
  inputText: S.actionScripts.helpFallbackInputText,
  launch: S.actionScripts.helpFallbackLaunch,
  sideload: S.actionScripts.helpFallbackSideload,
  deleteSideload: S.actionScripts.helpFallbackDeleteSideload,
  appFunction: S.actionScripts.helpFallbackAppFunction,
  raleCommand: S.actionScripts.helpFallbackRaleCommand,
  devicePerformance: S.actionScripts.helpFallbackDevicePerformance,
  screenshot: S.actionScripts.helpFallbackScreenshot,
  wait: S.actionScripts.helpFallbackWait,
  if: S.actionScripts.helpFallbackIf,
  systemTelnet: S.actionScripts.helpFallbackSystemTelnet
});

function queryPresetBody(endpoint: string, label: string): string {
  return S.actionScripts.helpQueryPresetBody(escapeHtml(label), escapeHtml(endpoint));
}

function postPresetBody(label: string, endpoint: string): string {
  return S.actionScripts.helpPostPresetBody(escapeHtml(label), escapeHtml(endpoint));
}

function findAppFunctionDescription(
  appFunctions: unknown[] | null | undefined,
  fnName: string
): string {
  if (!Array.isArray(appFunctions)) return '';
  for (const f of appFunctions) {
    if (!f || typeof f !== 'object') continue;
    const meta = f as AppFunctionLike;
    if (meta.name === fnName && typeof meta.description === 'string') {
      const desc = meta.description.trim();
      if (desc) return desc;
    }
  }
  return '';
}

/** Display label per `if` / `wait` condition source (read live so a locale switch updates it). */
function ifSourceLabels(): Record<string, string> {
  return {
    'media-player': S.actionScripts.sourceMediaPlayer,
    'active-app': S.actionScripts.sourceActiveApp,
    'rale-node-field': S.actionScripts.sourceRaleNodeField,
    variables: S.actionScripts.sourceVariables
  };
}

function resolveBodyHtml(
  ctx: ActionStepHelpContext,
  getAppFunctions?: GetAppFunctions
): string {
  const { actionType, variantKey } = ctx;
  const variantBodies = variantHelpBodies();
  const fallbackBodies = actionFallbackBodies();

  if (variantBodies[variantKey]) {
    return variantBodies[variantKey];
  }

  if (actionType === 'if' && variantKey.startsWith('if:multi:')) {
    // `if:multi:<all|any>:<count>:<src,src,…>` — intro on how the conditions combine, then one section per
    // distinct source reusing that source's single-condition explanation.
    const [, , match, , srcList] = variantKey.split(':');
    const labels = ifSourceLabels();
    const sections = (srcList || '')
      .split(',')
      .filter(Boolean)
      .map((src) => `<h4 class="action-step-help-h4">${escapeHtml(labels[src] || src)}</h4>${variantBodies[`if:${src}`] || ''}`)
      .join('');
    return `${match === 'any' ? S.actionScripts.helpBodyIfMultiAny : S.actionScripts.helpBodyIfMultiAll}${sections}`;
  }

  if (actionType === 'query' && variantKey.startsWith('query:')) {
    const endpoint = variantKey.slice('query:'.length);
    const preset = QUERY_PRESETS.find((p) => p.endpoint === endpoint);
    if (preset) return queryPresetBody(preset.endpoint, preset.label);
  }

  if (actionType === 'post' && variantKey.startsWith('post:')) {
    const endpoint = variantKey.slice('post:'.length);
    const preset = POST_PRESETS.find((p) => p.endpoint === endpoint);
    if (preset) return postPresetBody(preset.label, preset.endpoint);
  }

  if (actionType === 'raleCommand' && variantKey.startsWith('raleCommand:')) {
    const cmd = variantKey.slice('raleCommand:'.length);
    const def = getRaleBuiltinDefForCommand(cmd);
    if (def && typeof def.description === 'string') {
      return `<p>${escapeHtml(def.description)}</p>`;
    }
  }

  if (actionType === 'appFunction' && variantKey.startsWith('appFunction:')) {
    const fn = variantKey.slice('appFunction:'.length);
    if (fn && fn !== '__none__') {
      const fns = typeof getAppFunctions === 'function' ? getAppFunctions() : null;
      const desc = findAppFunctionDescription(fns, fn);
      const descBlock = desc
        ? S.actionScripts.helpAppFunctionDescription(escapeHtml(desc))
        : '';
      return `
        ${fallbackBodies.appFunction}
        ${S.actionScripts.helpSelectedFunction(escapeHtml(fn))}
        ${descBlock}
        ${S.actionScripts.helpAppFunctionArgs}
      `;
    }
  }

  if (actionType === 'keypress' && variantKey.startsWith('keypress:')) {
    const key = variantKey.slice('keypress:'.length);
    if (key && key !== '__none__') {
      const nice = keypressLabelForValue(key);
      return `
        ${fallbackBodies.keypress}
        ${S.actionScripts.helpCurrentKey(escapeHtml(nice), escapeHtml(key))}
      `;
    }
  }

  if (fallbackBodies[actionType]) {
    return fallbackBodies[actionType];
  }

  const meta = getSchema(actionType);
  if (meta && typeof meta.description === 'string') {
    return `<p>${escapeHtml(meta.description)}</p>`;
  }
  return `<p>${escapeHtml(S.actionScripts.helpNoText(actionType))}</p>`;
}

function modalTitle(ctx: ActionStepHelpContext): string {
  if (ctx.actionType === 'systemTelnet') {
    const base = S.actionScripts.helpSystemTelnetTitle;
    return ctx.subtitle && ctx.subtitle !== S.actionScripts.helpSubSelectCommandShort ? `${base} · ${ctx.subtitle}` : base;
  }
  const meta = getSchema(ctx.actionType);
  const base = meta && typeof meta.label === 'string' ? meta.label : ctx.actionType;
  if (ctx.subtitle) return `${base} · ${ctx.subtitle}`;
  return base;
}

/**
 * Opens help for the current builder row: **action type** from `actionType` and **sub-selections** read from
 * `fieldsRoot` (the `.action-scripts-builder-step-fields` element). Pass `null` for fields when the DOM is not
 * available — falls back to type-only context.
 *
 * `getAppFunctions` (optional) lets the modal surface the channel-supplied
 * description for the currently-selected App Function. Pass the Builder's
 * cached function list (e.g. `() => raleFunctions`); descriptions are looked
 * up by `name`.
 */
export function openActionStepHelpModal(
  actionType: string,
  fieldsRoot: HTMLElement | null,
  opener?: HTMLElement | null,
  getAppFunctions?: GetAppFunctions
) {
  const ctx = collectActionStepHelpContext(actionType, fieldsRoot);
  const titleText = modalTitle(ctx);
  const bodyHtml = resolveBodyHtml(ctx, getAppFunctions);

  // Clear any prior registration before tearing down the previous overlay and building a new one.
  if (unregisterHelpRetranslate) { unregisterHelpRetranslate(); unregisterHelpRetranslate = null; }
  document.querySelectorAll('.action-scripts-step-help-overlay').forEach((el) => el.remove());

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay action-scripts-step-help-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'action-scripts-step-help-title');

  const close = () => {
    if (unregisterHelpRetranslate) { unregisterHelpRetranslate(); unregisterHelpRetranslate = null; }
    closeModalWithOriginMotion(overlay, () => {
      document.removeEventListener('keydown', onKeyDown);
      overlay.remove();
    });
  };

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') close();
  }

  setSafeHTML(
    overlay,
    `
    <div class="modal">
      <div class="modal-header">
        <span class="modal-title" id="action-scripts-step-help-title">
          <span class="icon icon-sm"><svg><use href="#icon-info"/></svg></span>
          ${escapeHtml(titleText)}
        </span>
        <button type="button" class="modal-close action-scripts-step-help-close" title="${S.common.close}" aria-label="${S.common.close}">
          <span class="icon icon-sm"><svg><use href="#icon-x"/></svg></span>
        </button>
      </div>
      <div class="modal-body">
        ${bodyHtml}
      </div>
    </div>
  `
  );

  prepareModalOpenOrigin(overlay, opener ?? null);
  document.body.appendChild(overlay);
  overlay.classList.add('active');
  overlay.classList.add('modal-motion-enabled');
  playModalOpenMotion(overlay);
  document.addEventListener('keydown', onKeyDown);

  const closeBtn = overlay.querySelector('.action-scripts-step-help-close');
  if (closeBtn instanceof HTMLElement) {
    closeBtn.addEventListener('click', close);
    // Take focus so keyboard input belongs to the modal, not the form field that opened it.
    closeBtn.focus({ preventScroll: true });
  }
  // Backdrop click-to-close, mousedown-gated so a text selection inside the
  // dialog body that ends on the backdrop doesn't dismiss the modal.
  attachBackdropClickToClose(overlay, close);

  // While open, re-render in the active locale on a live language switch. Re-invoking with the
  // same args rebuilds the (read-only) content fresh; the guard at the top clears this prior
  // registration so there's only ever one live handler.
  unregisterHelpRetranslate = registerRetranslate(() => {
    openActionStepHelpModal(actionType, fieldsRoot, opener, getAppFunctions);
  });
}
