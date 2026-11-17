/**
 * Shared DOM / coercion helpers for the action script builder.
 */

import { raleArgsToParamStrings } from './rale-command-param-ui.js';
import { OPS_NEED_VALUE } from './action-script-if-client.js';
import { S } from '@shared/strings/index.js';
import { setSafeHTML, escapeHtml } from '../../modules/utils/dom.js';

// Canonical HTML escaper lives in modules/utils/dom; re-exported here so existing action-script
// imports keep working without a second implementation.
export { escapeHtml } from '../../modules/utils/dom.js';

export function escapeAttr(s) {
  return String(s).replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/**
 * Compare-value boxes (Wait + If): the operator lives inside the box. When it needs no value
 * (hasAnyValue / hasNoValue) the box collapses to just the operator.
 * @param {HTMLElement | null} root
 */
export function syncValueBoxes(root) {
  if (!root) return;
  root.querySelectorAll('.builder-value-box').forEach((box) => {
    const op = box.querySelector('select.builder-value-op');
    if (op) box.classList.toggle('builder-value-box--no-value', !OPS_NEED_VALUE.has(op.value));
  });
}

/**
 * @param {string} [text]
 * @returns {unknown[]}
 */
export function parseRalePathFromTextarea(text) {
  const t = text != null ? String(text).trim() : '';
  if (!t) return [];
  try {
    const p = JSON.parse(t);
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}

/**
 * Coerce if-step compare field text to JSON-friendly scalars (matches collect semantics).
 * @param {string} raw
 */
export function coerceIfConditionValueFromText(raw) {
  const trimmed = raw.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed !== '' && !Number.isNaN(Number(trimmed)) && String(Number(trimmed)) === trimmed) {
    return Number(trimmed);
  }
  return trimmed;
}

/**
 * @param {unknown} val
 * @returns {string}
 */
export function conditionValueToInputString(val) {
  if (val == null) return '';
  return typeof val === 'string' ? val : JSON.stringify(val);
}

/**
 * @param {unknown} pathVal
 * @returns {string}
 */
export function stringifyPathForTextarea(pathVal) {
  try {
    return JSON.stringify(pathVal != null ? pathVal : [], null, 2);
  } catch {
    return '[]';
  }
}

/**
 * After RALE param UI render, apply saved args (registry select cascade only if those controls exist).
 * @param {HTMLElement} container
 * @param {string} command
 * @param {Record<string, unknown>} args
 */
export function applyRaleArgsToBuilderParams(container, command, args) {
  const strings = raleArgsToParamStrings(command, args);
  const els = Array.from(container.querySelectorAll('[data-param-index]')) as HTMLElement[];
  els.sort(
    (a, b) =>
      Number(a.dataset.paramIndex || 0) -
      Number(b.dataset.paramIndex || 0)
  );

  function setSelectValue(sel: HTMLSelectElement, val: string) {
    if (!val) return;
    if ([...sel.options].some((o) => o.value === val)) {
      sel.value = val;
      return;
    }
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = val;
    sel.appendChild(opt);
    sel.value = val;
  }

  if (command === 'removeRegistryField' || command === 'editRegistryField') {
    const sec = container.querySelector('select.rale-registry-section');
    const keySel = container.querySelector('select.rale-registry-key');
    if (sec instanceof HTMLSelectElement && keySel instanceof HTMLSelectElement) {
      if (strings[0]) setSelectValue(sec, strings[0]);
      sec.dispatchEvent(new Event('change'));
      if (strings[1]) setSelectValue(keySel, strings[1]);
      for (let i = 2; i < strings.length; i++) {
        const el = els.find((e) => Number(e.dataset.paramIndex) === i);
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.value = strings[i];
      }
      return;
    }
  }

  els.forEach((el, i) => {
    if (i >= strings.length) return;
    const val = strings[i];
    if (val == null || val === '') return;
    if (el instanceof HTMLSelectElement) setSelectValue(el, val);
    else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.value = val;
  });
}

// =============================================================================
// If step — one condition row. The step holds either one `condition` or `conditions[]` + `match`
// (all | any); the Builder renders one `.builder-if-condition` block per condition, each scoped so
// every lookup below is `rowEl.querySelector`, never the whole step-fields container.
// =============================================================================

/** Option markup the row template needs; computed once per render by the caller (avoids importing the registry here). */
export type IfConditionRowOptions = { stateOptions: string; opOptions: string; activeAppAttrOptions: string; appUiAttrOptions: string };

/**
 * Compare-value box: ONE control — operator select | text input | Match Case toggle (Shortcuts
 * style). The checkbox collect / populate code reads stays a real `<input type="checkbox">`, visually
 * hidden inside the toggle. Lit "Aa" = letter case must match (unchecked); dim = case-insensitive.
 * Used by the If condition rows and the Wait step's RALE panel.
 */
export function renderValueBoxHtml(opCls: string, opOptions: string, ciCls: string, valueCls: string, placeholder: string): string {
  return `
    <div class="builder-value-box">
      <select class="${opCls} builder-value-op action-scripts-select" aria-label="${escapeAttr(S.actionScripts.labelOperator)}">${opOptions}</select>
      <input type="text" class="${valueCls} action-scripts-select" placeholder="${escapeAttr(placeholder)}">
      <label class="builder-ci-toggle" title="${escapeAttr(S.actionScripts.caseSensitiveTip)}">
        <input type="checkbox" class="${ciCls} builder-ci-toggle-input" aria-label="${escapeAttr(S.actionScripts.caseInsensitive)}">
        <span class="builder-ci-toggle-glyph" aria-hidden="true">Aa</span>
      </label>
    </div>`;
}

/** Number input with a unit suffix inside the same bordered box (so the label can drop "(ms)"). */
export function renderUnitBoxHtml(inputHtml: string, unit: string): string {
  return `<div class="builder-value-box builder-unit-box">${inputHtml}<span class="builder-unit" aria-hidden="true">${escapeHtml(unit)}</span></div>`;
}

export function renderIfConditionRowHtml(opts: IfConditionRowOptions): string {
  return `
    <div class="builder-if-item" tabindex="0">
    <div class="builder-if-condition">
      <div class="builder-if-index-col">
        <button type="button" class="builder-if-move-up" title="${escapeAttr(S.actionScripts.moveConditionUp)}" aria-label="${escapeAttr(S.actionScripts.moveConditionUp)}" tabindex="-1"><span class="icon icon-xs"><svg><use href="#icon-chevron-up"/></svg></span></button>
        <span class="builder-if-condition-index"></span>
        <button type="button" class="builder-if-move-down" title="${escapeAttr(S.actionScripts.moveConditionDown)}" aria-label="${escapeAttr(S.actionScripts.moveConditionDown)}" tabindex="-1"><span class="icon icon-xs"><svg><use href="#icon-chevron-down"/></svg></span></button>
      </div>
      <div class="builder-if-condition-body">
      <div class="builder-field-group builder-if-grid-slot-condition">
        <label>${S.actionScripts.labelSource}</label>
        <select class="builder-field-if-source action-scripts-select">
          <option value="media-player">${S.actionScripts.sourceMediaPlayer}</option>
          <option value="active-app">${S.actionScripts.sourceActiveApp}</option>
          <option value="rale-node-field">${S.actionScripts.sourceRaleNodeField}</option>
          <option value="app-ui-node">${S.actionScripts.sourceAppUiNode}</option>
          <option value="variables">${S.actionScripts.sourceVariables}</option>
        </select>
      </div>
      <div class="builder-field-group builder-if-grid-slot-mp-state builder-if-panel">
        <label>${S.actionScripts.labelState}</label>
        <select class="builder-field-if-state action-scripts-select">
          <option value="">${S.actionScripts.optionSelectState}</option>
          ${opts.stateOptions}
        </select>
      </div>
      <div class="builder-if-rale-panel builder-if-panel" style="display:none">
        <div class="builder-wait-rale-inner">
          <div class="builder-wait-rale-row-main">
            <div class="builder-field-group builder-wait-rale-path-col">
              <label>${S.actionScripts.labelPathJsonArray}</label>
              <textarea class="builder-field-if-rale-path action-scripts-select" rows="2" spellcheck="false">[]</textarea>
            </div>
            <div class="builder-field-group">
              <label>${S.actionScripts.labelNodeId}</label>
              <input type="text" class="builder-field-if-rale-node-id action-scripts-select" placeholder="${S.actionScripts.labelNodeId}">
            </div>
            <div class="builder-field-group">
              <label>${S.actionScripts.labelFieldName}</label>
              <input type="text" class="builder-field-if-rale-field action-scripts-select" placeholder="${S.actionScripts.placeholderFieldInFieldList}">
            </div>
          </div>
          <div class="builder-field-group builder-if-rale-value-cell">
            <label>${S.actionScripts.labelValue}</label>
            ${renderValueBoxHtml('builder-field-if-rale-operator', opts.opOptions, 'builder-field-if-rale-caseInsensitive', 'builder-field-if-rale-value', S.actionScripts.placeholderCompareValue)}
          </div>
        </div>
      </div>
      <div class="builder-if-active-app-panel builder-if-panel" style="display:none">
        <div class="builder-field-group builder-if-grid-slot-attr">
          <label>${S.actionScripts.labelAttribute}</label>
          <select class="builder-field-if-active-app-attribute action-scripts-select">
            ${opts.activeAppAttrOptions}
          </select>
        </div>
        <div class="builder-field-group builder-if-active-app-value-cell">
          <label>${S.actionScripts.labelValue}</label>
          ${renderValueBoxHtml('builder-field-if-active-app-operator', opts.opOptions, 'builder-field-if-active-app-caseInsensitive', 'builder-field-if-active-app-value', S.actionScripts.placeholderActiveAppValue)}
        </div>
      </div>
      <div class="builder-if-appui-panel builder-if-panel" style="display:none">
        <div class="builder-field-group builder-if-grid-slot-attr">
          <label>${S.actionScripts.labelNodeName}</label>
          <input type="text" class="builder-field-if-appui-node action-scripts-select" placeholder="${escapeAttr(S.actionScripts.placeholderNodeName)}">
        </div>
        <div class="builder-field-group">
          <label>${S.actionScripts.labelNodeType}</label>
          <input type="text" class="builder-field-if-appui-type action-scripts-select" placeholder="${escapeAttr(S.actionScripts.placeholderNodeType)}">
        </div>
        <div class="builder-field-group">
          <label>${S.actionScripts.labelAttribute}</label>
          <select class="builder-field-if-appui-attribute action-scripts-select">
            ${opts.appUiAttrOptions}
          </select>
        </div>
        <div class="builder-field-group builder-if-appui-value-cell">
          <label>${S.actionScripts.labelValue}</label>
          ${renderValueBoxHtml('builder-field-if-appui-operator', opts.opOptions, 'builder-field-if-appui-caseInsensitive', 'builder-field-if-appui-value', S.actionScripts.placeholderCompareValue)}
        </div>
      </div>
      <div class="builder-if-vars-panel builder-if-panel" style="display:none">
        <div class="builder-field-group builder-if-grid-slot-attr">
          <label>${S.actionScripts.labelVariablePath}</label>
          <input type="text" class="builder-field-if-variablePath action-scripts-select" placeholder="${S.actionScripts.placeholderVariablePathExample}">
        </div>
        <div class="builder-field-group builder-if-vars-value-cell">
          <label>${S.actionScripts.labelValue}</label>
          ${renderValueBoxHtml('builder-field-if-vars-operator', opts.opOptions, 'builder-field-if-vars-caseInsensitive', 'builder-field-if-vars-value', S.actionScripts.placeholderCompareValue)}
        </div>
      </div>
      </div>
    </div>
      <div class="builder-if-row-actions">
        <button type="button" class="builder-if-remove-btn" title="${escapeAttr(S.actionScripts.removeCondition)}" aria-label="${escapeAttr(S.actionScripts.removeCondition)}"><span class="icon icon-xs"><svg><use href="#icon-trash"/></svg></span></button>
        <button type="button" class="builder-if-insert-btn" title="${escapeAttr(S.actionScripts.addCondition)}" aria-label="${escapeAttr(S.actionScripts.addCondition)}"><span class="icon icon-xs"><svg><use href="#icon-plus"/></svg></span></button>
      </div>
    </div>`;
}

/** The Match Case toggle's tooltip says what the current state means and what a click does. */
export function syncCaseToggleTitles(rowEl) {
  rowEl.querySelectorAll('.builder-ci-toggle-input').forEach((input) => {
    const label = input.closest('.builder-ci-toggle');
    if (label) label.title = input.checked ? S.actionScripts.caseInsensitiveTip : S.actionScripts.caseSensitiveTip;
  });
}

/** Show the panel for the row's selected source; collapse value boxes whose operator needs no value. */
export function toggleIfPanels(rowEl) {
  const src = rowEl.querySelector('.builder-field-if-source')?.value;
  const show = (sel, on) => {
    const el = rowEl.querySelector(sel);
    // Clear inline display when visible so CSS can use flex + gap on compare rows (block would drop gap).
    if (el) el.style.display = on ? '' : 'none';
  };
  // The condition block's column layout follows the source (CSS keys off this attribute).
  rowEl.dataset.source = src || 'media-player';
  show('.builder-if-grid-slot-mp-state', src === 'media-player');
  show('.builder-if-active-app-panel', src === 'active-app');
  show('.builder-if-rale-panel', src === 'rale-node-field');
  show('.builder-if-appui-panel', src === 'app-ui-node');
  show('.builder-if-vars-panel', src === 'variables');
  syncValueBoxes(rowEl);
}

function wireIfConditionRow(rowEl) {
  rowEl.querySelector('.builder-field-if-source')?.addEventListener('change', () => toggleIfPanels(rowEl));
  rowEl.querySelectorAll('select.builder-value-op').forEach((sel) => {
    sel.addEventListener('change', () => syncValueBoxes(rowEl));
  });
  rowEl.querySelectorAll('.builder-ci-toggle-input').forEach((input) => {
    input.addEventListener('change', () => syncCaseToggleTitles(rowEl));
  });
  syncCaseToggleTitles(rowEl);
  toggleIfPanels(rowEl);
}

/** Number the rows and hide the remove button while only one condition is left. */
export function syncIfConditionRowChrome(listEl) {
  const rows = listEl.querySelectorAll('.builder-if-item');
  rows.forEach((row, i) => {
    const idx = row.querySelector('.builder-if-condition-index');
    if (idx) {
      idx.textContent = String(i + 1);
      idx.title = S.actionScripts.ifConditionN(i + 1);
    }
    const rm = row.querySelector('.builder-if-remove-btn');
    if (rm) rm.hidden = rows.length <= 1;
    const up = row.querySelector('.builder-if-move-up');
    const down = row.querySelector('.builder-if-move-down');
    if (up) up.disabled = i === 0;
    if (down) down.disabled = i === rows.length - 1;
  });
  // Adding, removing or moving a condition changes what the step help describes ("All are true ·
  // 3 conditions", one section per source). The help modal reads the rows when opened, but the help
  // button's tooltip only re-syncs on a `change` from the form — so raise one for structural edits too.
  listEl.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Move a condition item one slot; keeps focus on the arrow so repeated clicks keep moving it. */
function moveIfConditionRow(listEl, row: HTMLElement, dir: -1 | 1): void {
  const sibling = dir < 0 ? row.previousElementSibling : row.nextElementSibling;
  if (!sibling) return;
  if (dir < 0) sibling.before(row);
  else sibling.after(row);
  syncIfConditionRowChrome(listEl);
  const btn = row.querySelector(dir < 0 ? '.builder-if-move-up' : '.builder-if-move-down') as HTMLButtonElement | null;
  // A moved node loses focus; put it back (or onto the other arrow once this one hits the end).
  const target = btn && !btn.disabled ? btn : (row.querySelector(dir < 0 ? '.builder-if-move-down' : '.builder-if-move-up') as HTMLButtonElement | null);
  target?.focus();
  row.scrollIntoView({ block: 'nearest' });
}

/** Add a wired condition row — after `afterRow` when given (the row's own "+"), else at the end — and return it. */
export function addIfConditionRow(listEl, opts: IfConditionRowOptions, afterRow?: HTMLElement | null) {
  const wrap = document.createElement('div');
  setSafeHTML(wrap, renderIfConditionRowHtml(opts));
  const row = wrap.firstElementChild as HTMLElement;
  if (afterRow && afterRow.parentElement === listEl) afterRow.after(row);
  else listEl.appendChild(row);
  wireIfConditionRow(row);
  row.querySelector('.builder-if-remove-btn')?.addEventListener('click', () => {
    if (listEl.querySelectorAll('.builder-if-item').length <= 1) return;
    row.remove();
    syncIfConditionRowChrome(listEl);
  });
  row.querySelector('.builder-if-insert-btn')?.addEventListener('click', () => {
    const added = addIfConditionRow(listEl, opts, row);
    added.scrollIntoView({ block: 'nearest' });
  });
  row.querySelector('.builder-if-move-up')?.addEventListener('click', () => moveIfConditionRow(listEl, row, -1));
  row.querySelector('.builder-if-move-down')?.addEventListener('click', () => moveIfConditionRow(listEl, row, 1));
  syncIfConditionRowChrome(listEl);
  return row;
}

/** Fill one row from a condition object (editing an existing step). */
export function populateIfConditionRow(rowEl, cond) {
  const c = (cond && typeof cond === 'object' ? cond : {}) as Record<string, any>;
  const srcEl = rowEl.querySelector('.builder-field-if-source');
  if (srcEl) srcEl.value = c.source || 'media-player';
  if (c.source === 'media-player' || !c.source) {
    const st = rowEl.querySelector('.builder-field-if-state');
    if (st && c.state) st.value = c.state;
  }
  if (c.source === 'rale-node-field') {
    const pathTa = rowEl.querySelector('.builder-field-if-rale-path');
    const nodeId = rowEl.querySelector('.builder-field-if-rale-node-id');
    const fieldIn = rowEl.querySelector('.builder-field-if-rale-field');
    const operatorSel = rowEl.querySelector('.builder-field-if-rale-operator');
    const valueIn = rowEl.querySelector('.builder-field-if-rale-value');
    const caseCb = rowEl.querySelector('.builder-field-if-rale-caseInsensitive');
    if (pathTa) pathTa.value = stringifyPathForTextarea(c.path);
    if (nodeId && c.id != null) nodeId.value = String(c.id);
    if (fieldIn && c.field != null) fieldIn.value = String(c.field);
    if (operatorSel && c.operator) operatorSel.value = c.operator;
    if (valueIn && c.value != null) valueIn.value = conditionValueToInputString(c.value);
    if (caseCb) caseCb.checked = !!c.caseInsensitive;
  }
  if (c.source === 'variables') {
    const vp = rowEl.querySelector('.builder-field-if-variablePath');
    const operatorSel = rowEl.querySelector('.builder-field-if-vars-operator');
    const valueIn = rowEl.querySelector('.builder-field-if-vars-value');
    const caseCb = rowEl.querySelector('.builder-field-if-vars-caseInsensitive');
    if (vp && c.variablePath != null) vp.value = String(c.variablePath);
    if (operatorSel && c.operator) operatorSel.value = c.operator;
    if (valueIn && c.value != null) valueIn.value = conditionValueToInputString(c.value);
    if (caseCb) caseCb.checked = !!c.caseInsensitive;
  }
  if (c.source === 'active-app') {
    const attrSel = rowEl.querySelector('.builder-field-if-active-app-attribute');
    const operatorSel = rowEl.querySelector('.builder-field-if-active-app-operator');
    const valueIn = rowEl.querySelector('.builder-field-if-active-app-value');
    const caseCb = rowEl.querySelector('.builder-field-if-active-app-caseInsensitive');
    if (attrSel && c.attribute != null) attrSel.value = String(c.attribute);
    if (operatorSel && c.operator) operatorSel.value = c.operator;
    if (valueIn && c.value != null) valueIn.value = conditionValueToInputString(c.value);
    if (caseCb) caseCb.checked = !!c.caseInsensitive;
  }
  if (c.source === 'app-ui-node') {
    const nodeIn = rowEl.querySelector('.builder-field-if-appui-node');
    const typeIn = rowEl.querySelector('.builder-field-if-appui-type');
    const attrSel = rowEl.querySelector('.builder-field-if-appui-attribute');
    const operatorSel = rowEl.querySelector('.builder-field-if-appui-operator');
    const valueIn = rowEl.querySelector('.builder-field-if-appui-value');
    const caseCb = rowEl.querySelector('.builder-field-if-appui-caseInsensitive');
    if (nodeIn && c.node != null) nodeIn.value = String(c.node);
    if (typeIn && c.type != null) typeIn.value = String(c.type);
    if (attrSel && c.attribute != null) attrSel.value = String(c.attribute);
    if (operatorSel && c.operator) operatorSel.value = c.operator;
    if (valueIn && c.value != null) valueIn.value = conditionValueToInputString(c.value);
    if (caseCb) caseCb.checked = !!c.caseInsensitive;
  }
  syncCaseToggleTitles(rowEl);
  toggleIfPanels(rowEl);
}

/** Read one row back into a condition object. */
export function collectIfConditionRow(rowEl): Record<string, unknown> {
  const srcEl = rowEl.querySelector('.builder-field-if-source');
  const src = srcEl ? srcEl.value : 'media-player';
  const cond: Record<string, unknown> = { source: src };
  const compare = (operatorSel, valueIn, caseCb) => {
    if (operatorSel) cond.operator = operatorSel.value;
    const op = operatorSel ? operatorSel.value : '';
    if (valueIn && OPS_NEED_VALUE.has(op)) cond.value = coerceIfConditionValueFromText(valueIn.value);
    if (caseCb && OPS_NEED_VALUE.has(op)) cond.caseInsensitive = !!caseCb.checked;
  };
  if (src === 'media-player') {
    const st = rowEl.querySelector('.builder-field-if-state');
    if (st && st.value) cond.state = st.value;
  } else if (src === 'rale-node-field') {
    cond.path = parseRalePathFromTextarea(rowEl.querySelector('.builder-field-if-rale-path')?.value);
    const nodeId = rowEl.querySelector('.builder-field-if-rale-node-id');
    const fieldIn = rowEl.querySelector('.builder-field-if-rale-field');
    if (nodeId) cond.id = nodeId.value.trim();
    if (fieldIn) cond.field = fieldIn.value.trim();
    compare(
      rowEl.querySelector('.builder-field-if-rale-operator'),
      rowEl.querySelector('.builder-field-if-rale-value'),
      rowEl.querySelector('.builder-field-if-rale-caseInsensitive')
    );
  } else if (src === 'active-app') {
    const attrSel = rowEl.querySelector('.builder-field-if-active-app-attribute');
    if (attrSel) cond.attribute = attrSel.value;
    compare(
      rowEl.querySelector('.builder-field-if-active-app-operator'),
      rowEl.querySelector('.builder-field-if-active-app-value'),
      rowEl.querySelector('.builder-field-if-active-app-caseInsensitive')
    );
  } else if (src === 'app-ui-node') {
    const nodeIn = rowEl.querySelector('.builder-field-if-appui-node');
    const typeIn = rowEl.querySelector('.builder-field-if-appui-type');
    const attrSel = rowEl.querySelector('.builder-field-if-appui-attribute');
    if (nodeIn && nodeIn.value.trim()) cond.node = nodeIn.value.trim();
    if (typeIn && typeIn.value.trim()) cond.type = typeIn.value.trim();
    if (attrSel) cond.attribute = attrSel.value;
    compare(
      rowEl.querySelector('.builder-field-if-appui-operator'),
      rowEl.querySelector('.builder-field-if-appui-value'),
      rowEl.querySelector('.builder-field-if-appui-caseInsensitive')
    );
  } else if (src === 'variables') {
    const vp = rowEl.querySelector('.builder-field-if-variablePath');
    if (vp) cond.variablePath = vp.value.trim();
    compare(
      rowEl.querySelector('.builder-field-if-vars-operator'),
      rowEl.querySelector('.builder-field-if-vars-value'),
      rowEl.querySelector('.builder-field-if-vars-caseInsensitive')
    );
  }
  return cond;
}
