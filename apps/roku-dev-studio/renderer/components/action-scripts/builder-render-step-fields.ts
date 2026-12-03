/**
 * Renders per-step form fields in the action script builder (large template + listeners).
 */

import {
  DEVICE_PERFORMANCE_CHART_IDS,
  devicePerformanceChartLabel,
  QUERY_PRESETS,
  POST_PRESETS,
  KEYPRESS_GROUPS,
  MEDIA_PLAYER_STATES,
  ACTIVE_APP_IF_ATTRIBUTES,
  SYSTEM_TELNET_PRESETS,
  APP_UI_NODE_ATTRIBUTES
} from './action-registry.js';
import { listRaleCommandsForBuilder } from './rale-command-param-ui.js';
import { RALE_NODE_FIELD_OPERATORS } from './action-script-if-client.js';
import { setSafeHTML } from '../../modules/utils/dom.js';
import { renderParamInputs } from '../inspector/parameter-inputs.js';
import {
  escapeHtml,
  escapeAttr,
  syncValueBoxes,
  renderValueBoxHtml,
  renderUnitBoxHtml,
  addIfConditionRow
} from './builder-step-helpers.js';
import { S } from '@shared/strings/index.js';

/**
 * @param {object} ctx
 * @param {HTMLElement | null} ctx.builderStepFields
 * @param {HTMLElement | null} ctx.builderAddSection
 * @param {() => void} ctx.removeHoistedWaitRalePanel
 * @param {() => HTMLElement | null} ctx.queryWaitRalePanel
 * @param {(el: HTMLElement, preset: object | null) => void} ctx.refreshActionScriptRaleFields
 * @param {() => unknown[]} ctx.getRaleFunctions
 */
export function createRenderStepFields(ctx) {
  const {
    builderStepFields,
    builderAddSection,
    removeHoistedWaitRalePanel,
    queryWaitRalePanel,
    refreshActionScriptRaleFields,
    getRaleFunctions
  } = ctx;

  return function renderStepFields(type) {
    if (!builderStepFields) return;
    removeHoistedWaitRalePanel();
    builderStepFields.classList.remove(
      'builder-app-function-fields',
      'builder-rale-command-fields',
      'builder-wait-step-fields',
      'builder-if-step-fields'
    );
    if (builderAddSection) {
      builderAddSection.classList.remove(
        'builder-rale-layout',
        'builder-rale-no-assign',
        'builder-wait-layout',
        'builder-if-layout'
      );
    }

    const raleFunctions = getRaleFunctions();

    if (type === 'query') {
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group">
          <label>${S.actionScripts.labelQuery}</label>
          <select class="builder-query-preset action-scripts-select">
            ${['ecp', 'console'].map((g) =>
              `<optgroup label="${escapeAttr(g === 'console' ? S.actionScripts.queryGroupConsole : S.actionScripts.queryGroupEcp)}">${QUERY_PRESETS.filter((p) => p.group === g)
                .map((p) => `<option value="${escapeAttr(p.endpoint)}">${escapeHtml(p.label)}</option>`).join('')}</optgroup>`
            ).join('')}
            <option value="">${S.actionScripts.optionCustom}</option>
          </select>
        </div>
        <div class="builder-field-group builder-query-custom-row" style="display: none;">
          <label>${S.actionScripts.labelEndpoint}</label>
          <input type="text" class="builder-field-endpoint" placeholder="${S.actionScripts.placeholderQueryEndpoint}">
        </div>
      `
      );
      const presetSelect = builderStepFields.querySelector('.builder-query-preset');
      const customRow = builderStepFields.querySelector('.builder-query-custom-row');
      const endpointInput = builderStepFields.querySelector('.builder-field-endpoint');
      function toggleCustom() {
        const isCustom = presetSelect.value === '';
        if (customRow) customRow.style.display = isCustom ? 'flex' : 'none';
        if (endpointInput) endpointInput.value = isCustom ? endpointInput.value : presetSelect.value;
      }
      presetSelect.addEventListener('change', () => {
        if (presetSelect.value) endpointInput.value = presetSelect.value;
        toggleCustom();
      });
      toggleCustom();
      return;
    }
    if (type === 'systemTelnet') {
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group">
          <label>${S.actionScripts.labelSystemTelnetCommand}</label>
          <select class="builder-system-telnet-preset action-scripts-select">
            ${SYSTEM_TELNET_PRESETS.map(
              (p) =>
                `<option value="${escapeAttr(p.telnetCommand)}">${escapeHtml(p.label)}</option>`
            ).join('')}
          </select>
        </div>
      `
      );
      return;
    }
    if (type === 'keypress') {
      const optionFor = (k) => {
        const val = typeof k === 'string' ? k : k.value;
        const text = typeof k === 'string' ? k : k.label;
        return `<option value="${escapeAttr(val)}">${escapeHtml(text)}</option>`;
      };
      const keyOpts = KEYPRESS_GROUPS.map(
        (g) =>
          `<optgroup label="${escapeAttr(g.label)}">${g.keys.map(optionFor).join('')}</optgroup>`
      ).join('');
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group">
          <label>${S.actionScripts.labelKey}</label>
          <select class="builder-field-key builder-field-key-select action-scripts-select">
            <option value="">${S.actionScripts.optionSelectKey}</option>
            ${keyOpts}
          </select>
        </div>
      `
      );
      return;
    }
    if (type === 'inputText') {
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group">
          <label>${S.actionScripts.labelText}</label>
          <input type="text" class="builder-field-text" placeholder="${S.actionScripts.placeholderTextToSend}">
        </div>
      `
      );
      return;
    }
    if (type === 'launch') {
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group">
          <label>${S.actionScripts.labelAppId}</label>
          <input type="text" class="builder-field-appId" placeholder="12345">
        </div>
        <div class="builder-field-group">
          <label>${S.actionScripts.labelParamsOptional}</label>
          <input type="text" class="builder-field-params" placeholder="">
        </div>
      `
      );
      return;
    }
    if (type === 'sideload') {
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group">
          <label>${S.actionScripts.labelFilePath}</label>
          <div class="builder-file-path-row">
            <input type="text" class="builder-field-filePath" placeholder="${S.actionScripts.placeholderPastePathOrChoose}" title="${S.actionScripts.titleFilePathZip}">
            <button type="button" class="btn btn-secondary builder-choose-file-btn" title="${S.actionScripts.chooseFileTitle}" aria-label="${S.actionScripts.chooseFileAria}">
              <span class="builder-choose-file-btn__icon" aria-hidden="true"><svg width="18" height="18" aria-hidden="true"><use href="#icon-folder"/></svg></span>
              <span class="builder-choose-file-btn__text">${S.actionScripts.chooseFileBtn}</span>
            </button>
          </div>
        </div>
        <div class="builder-field-group">
          <label>${S.actionScripts.labelPassword}</label>
          <input type="password" class="builder-field-password" placeholder="${S.actionScripts.placeholderDevPassword}">
        </div>
      `
      );
      const chooseBtn = builderStepFields.querySelector('.builder-choose-file-btn');
      const filePathInput = builderStepFields.querySelector('.builder-field-filePath');
      if (chooseBtn && filePathInput && window.roku && window.roku.selectSideloadFile) {
        chooseBtn.addEventListener('click', async () => {
          const result = await window.roku.selectSideloadFile();
          if (result && result.success && result.filePath) filePathInput.value = result.filePath;
        });
      }
      return;
    }
    if (type === 'deleteSideload') {
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group">
          <label>${S.actionScripts.labelPassword}</label>
          <input type="password" class="builder-field-password" placeholder="${S.actionScripts.placeholderDevPassword}">
        </div>
      `
      );
      return;
    }
    if (type === 'appFunction') {
      builderStepFields.classList.add('builder-app-function-fields');
      const opts = raleFunctions.length
        ? raleFunctions
            .map((f) => {
              const name = (f && f.name) || S.actionScripts.optionUnknownFunction;
              return `<option value="${escapeAttr(name)}">${escapeHtml(name)}</option>`;
            })
            .join('')
        : `<option value="">${S.actionScripts.optionConnectAppConnectorFirst}</option>`;
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group builder-app-function-fn">
          <label>${S.actionScripts.labelFunction}</label>
          <select class="builder-field-functionName action-scripts-select">${opts}</select>
        </div>
        <div class="builder-app-function-params"></div>
        <div class="builder-field-group">
          <label>${S.actionScripts.labelSetVarOptional}</label>
          <input type="text" class="builder-field-assignToVar" placeholder="${S.actionScripts.placeholderVarExample}" autocomplete="off" spellcheck="false" title="${S.actionScripts.titleVarNameRules}">
        </div>
      `
      );
      const fnSelect = builderStepFields.querySelector('.builder-field-functionName');
      const paramsContainer = builderStepFields.querySelector('.builder-app-function-params');
      function renderAppFunctionParams() {
        const name = fnSelect && fnSelect.value;
        const fn = raleFunctions.find((f) => (f && f.name) === name);
        const params = fn && Array.isArray(fn.params) ? fn.params : [];
        if (!paramsContainer) return;
        if (params.length === 0) {
          setSafeHTML(
            paramsContainer,
            '<div class="builder-params-empty">' + (name ? S.actionScripts.noParameters : S.actionScripts.selectAFunction) + '</div>'
          );
          paramsContainer.className = 'builder-app-function-params';
          return;
        }
        const isComplexType = (t) => {
          if (!t) return false;
          const lower = String(t).toLowerCase();
          return ['roassociativearray', 'associativearray', 'roarray', 'array', 'rolist', 'list', 'object'].includes(
            lower
          );
        };
        const placeholderFor = (t) => {
          const lower = String(t).toLowerCase();
          if (['roassociativearray', 'associativearray', 'object'].includes(lower)) return '{}';
          if (['roarray', 'array', 'rolist', 'list'].includes(lower)) return '[]';
          if (['boolean', 'bool'].includes(lower)) return 'true | false';
          if (['integer', 'int', 'longinteger'].includes(lower)) return '0';
          if (['float', 'double'].includes(lower)) return '0.0';
          return '';
        };
        let html = '';
        params.forEach((param, index) => {
          const pName =
            param && typeof param === 'object' && param.name != null ? param.name : `param${index + 1}`;
          const pType =
            param && typeof param === 'object' && param.type != null ? param.type : 'Dynamic';
          const hint = S.actionScripts.paramTooltip(index + 1, params.length, String(pName), String(pType));
          const label = `${pName} (${pType})`;
          const placeholder = placeholderFor(pType);
          const isComplex = isComplexType(pType);
          const tag = isComplex ? 'textarea' : 'input';
          const inputAttrs = isComplex
            ? `class="builder-field-param action-scripts-select" data-param-index="${index}" data-param-type="${escapeAttr(pType)}" placeholder="${escapeAttr(placeholder)}" rows="2"`
            : `class="builder-field-param action-scripts-select" type="${['boolean', 'bool'].includes(String(pType).toLowerCase()) ? 'text' : ['integer', 'int', 'longinteger', 'float', 'double'].includes(String(pType).toLowerCase()) ? 'number' : 'text'}" data-param-index="${index}" data-param-type="${escapeAttr(pType)}" placeholder="${escapeAttr(placeholder)}"`;
          html += `
            <div class="builder-field-group builder-param-row">
              <label title="${escapeAttr(hint)}">${escapeHtml(label)}</label>
              <${tag} ${inputAttrs}></${tag}>
            </div>`;
        });
        setSafeHTML(paramsContainer, html);
        paramsContainer.className = 'builder-app-function-params';
      }
      if (fnSelect) {
        fnSelect.addEventListener('change', renderAppFunctionParams);
        renderAppFunctionParams();
      }
      return;
    }
    if (type === 'raleCommand') {
      if (builderAddSection) builderAddSection.classList.add('builder-rale-layout');
      builderStepFields.classList.add('builder-rale-command-fields');
      const cmdOpts = listRaleCommandsForBuilder()
        .map((o) => `<option value="${escapeAttr(o.value)}">${escapeHtml(o.label)}</option>`)
        .join('');
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group builder-rale-cmd-group">
          <label>${S.actionScripts.labelCommand}</label>
          <select class="builder-field-rale-command action-scripts-select">${cmdOpts}</select>
        </div>
        <div class="builder-field-group builder-rale-assign-group">
          <label>${S.actionScripts.labelSetVarOptional}</label>
          <input type="text" class="builder-field-assignToVar" placeholder="${S.actionScripts.placeholderVarExample}" autocomplete="off" spellcheck="false" title="${S.actionScripts.titleVarNameRules}">
        </div>
        <div class="builder-rale-params-block">
          <span class="builder-rale-params-heading">${S.actionScripts.labelParameters}</span>
          <div class="builder-rale-params-row">
            <div class="rale-params-container builder-rale-command-params"></div>
          </div>
        </div>
      `
      );
      const cmdEl = builderStepFields.querySelector('.builder-field-rale-command');
      if (cmdEl) {
        cmdEl.addEventListener('change', () => refreshActionScriptRaleFields(builderStepFields, null));
      }
      refreshActionScriptRaleFields(builderStepFields, null);
      return;
    }
    if (type === 'screenshot') {
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group">
          <label>${S.actionScripts.labelLabelOptional}</label>
          <input type="text" class="builder-field-label" placeholder="${S.actionScripts.placeholderScreenshotLabel}">
        </div>
        <div class="builder-field-group">
          <label>${S.actionScripts.labelWaitBefore}</label>
          ${renderUnitBoxHtml(`<input type="number" class="builder-field-screenshot-waitBeforeMs" value="100" placeholder="100" min="0">`, S.actionScripts.unitMs)}
        </div>
        <div class="builder-field-group">
          <label>${S.actionScripts.labelWaitAfter}</label>
          ${renderUnitBoxHtml(`<input type="number" class="builder-field-screenshot-waitAfterTriggerMs" value="" placeholder="${S.actionScripts.placeholderWaitAfterDefault}" min="0" title="${S.actionScripts.titleWaitAfter}">`, S.actionScripts.unitMs)}
        </div>
      `
      );
      return;
    }
    if (type === 'devicePerformance') {
      const chartOpts = [
        { value: '', label: S.actionScripts.optionChooseChart },
        ...DEVICE_PERFORMANCE_CHART_IDS.map((id) => ({ value: id, label: devicePerformanceChartLabel(id, id) }))
      ]
        .map(
          (o) =>
            `<option value="${escapeAttr(o.value)}">${escapeHtml(o.label)}</option>`
        )
        .join('');
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group">
          <label>${S.actionScripts.labelChart}</label>
          <select class="builder-field-device-performance-chart action-scripts-select" required>
            ${chartOpts}
          </select>
        </div>
        <div class="builder-field-group">
          <label>${S.actionScripts.labelLabelOptional}</label>
          <input type="text" class="builder-field-device-performance-label" placeholder="${S.actionScripts.placeholderPerfLabel}">
        </div>
      `
      );
      return;
    }
    if (type === 'wait') {
      const waitModeOptions =
        `<option value="delay">${S.actionScripts.waitModeFixedDelay}</option><option value="condition">${S.actionScripts.waitModeUntilCondition}</option>`;
      const stateOptions = MEDIA_PLAYER_STATES.map(
        (s) => `<option value="${escapeAttr(s.value)}">${escapeHtml(s.label)}</option>`
      ).join('');
      const opOptions = RALE_NODE_FIELD_OPERATORS.map(
        (op) => `<option value="${escapeAttr(op)}">${escapeHtml(op)}</option>`
      ).join('');
      const appUiAttrOptions = APP_UI_NODE_ATTRIBUTES.map(
        (a) => `<option value="${escapeAttr(a.value)}">${escapeHtml(a.label)}</option>`
      ).join('');
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group builder-wait-grid-slot-wait-mode">
          <label>${S.actionScripts.labelWaitType}</label>
          <select class="builder-field-wait-mode action-scripts-select">${waitModeOptions}</select>
        </div>
        <div class="builder-field-group builder-wait-delay-row builder-wait-grid-slot-delay">
          <label>${S.actionScripts.labelDelay}</label>
          ${renderUnitBoxHtml(`<input type="number" class="builder-field-wait-delayMs" value="2000" placeholder="2000" min="0">`, S.actionScripts.unitMs)}
        </div>
        <div class="builder-field-group builder-wait-condition-rows builder-wait-grid-slot-source" style="display: none;">
          <label>${S.actionScripts.labelSource}</label>
          <select class="builder-field-wait-source action-scripts-select" data-wait-prev-src="">
            <option value="media-player">${S.actionScripts.sourceMediaPlayer}</option>
            <option value="rale-node-field">${S.actionScripts.sourceRaleNodeField}</option>
            <option value="app-ui-node">${S.actionScripts.sourceAppUiNode}</option>
          </select>
        </div>
        <div class="builder-wait-mp-row builder-wait-condition-rows" style="display: none;">
          <div class="builder-wait-mp-inner">
            <div class="builder-field-group">
              <label>${S.actionScripts.labelState}</label>
              <select class="builder-field-wait-state action-scripts-select">
                <option value="">${S.actionScripts.optionSelectState}</option>
                ${stateOptions}
              </select>
            </div>
            <div class="builder-field-group">
              <label>${S.actionScripts.labelTimeout}</label>
              ${renderUnitBoxHtml(`<input type="number" class="builder-field-timeoutMs builder-wait-timeout--mp" value="300000" placeholder="300000" min="0">`, S.actionScripts.unitMs)}
            </div>
            <div class="builder-field-group">
              <label>${S.actionScripts.labelPollInterval}</label>
              ${renderUnitBoxHtml(`<input type="number" class="builder-field-pollIntervalMs builder-wait-poll--mp" value="2000" placeholder="2000" min="0">`, S.actionScripts.unitMs)}
            </div>
          </div>
        </div>
        <div class="builder-wait-rale-panel builder-wait-condition-rows" style="display: none;">
          <div class="builder-wait-rale-inner">
            <div class="builder-wait-rale-row-main">
              <div class="builder-field-group builder-wait-rale-path-col">
                <label>${S.actionScripts.labelPathJsonArray}</label>
                <textarea class="builder-field-wait-path action-scripts-select" rows="2" spellcheck="false">[]</textarea>
              </div>
              <div class="builder-field-group">
                <label>${S.actionScripts.labelNodeId}</label>
                <input type="text" class="builder-field-wait-node-id action-scripts-select" placeholder="${S.actionScripts.labelNodeId}">
              </div>
              <div class="builder-field-group">
                <label>${S.actionScripts.labelFieldName}</label>
                <input type="text" class="builder-field-wait-field action-scripts-select" placeholder="${S.actionScripts.placeholderFieldInFieldList}">
              </div>
            </div>
            <div class="builder-wait-rale-row-bottom">
              <div class="builder-field-group builder-wait-rale-value-cell">
                <label>${S.actionScripts.labelValue}</label>
                ${renderValueBoxHtml('builder-field-wait-operator', opOptions, 'builder-field-wait-caseInsensitive', 'builder-field-wait-value', S.actionScripts.placeholderCompareString)}
              </div>
              <div class="builder-field-group">
                <label>${S.actionScripts.labelTimeout}</label>
                ${renderUnitBoxHtml(`<input type="number" class="builder-field-timeoutMs builder-wait-timeout--rale" value="300000" placeholder="300000" min="0">`, S.actionScripts.unitMs)}
              </div>
              <div class="builder-field-group">
                <label>${S.actionScripts.labelPollInterval}</label>
                ${renderUnitBoxHtml(`<input type="number" class="builder-field-pollIntervalMs builder-wait-poll--rale" value="2000" placeholder="2000" min="0">`, S.actionScripts.unitMs)}
              </div>
            </div>
          </div>
        </div>
        <div class="builder-wait-appui-panel builder-wait-condition-rows" style="display: none;">
          <div class="builder-wait-rale-inner">
            <div class="builder-wait-rale-row-main">
              <div class="builder-field-group">
                <label>${S.actionScripts.labelNodeName}</label>
                <input type="text" class="builder-field-wait-appui-node action-scripts-select" placeholder="${escapeAttr(S.actionScripts.placeholderNodeName)}">
              </div>
              <div class="builder-field-group">
                <label>${S.actionScripts.labelNodeType}</label>
                <input type="text" class="builder-field-wait-appui-type action-scripts-select" placeholder="${escapeAttr(S.actionScripts.placeholderNodeType)}">
              </div>
              <div class="builder-field-group">
                <label>${S.actionScripts.labelAttribute}</label>
                <select class="builder-field-wait-appui-attribute action-scripts-select">${appUiAttrOptions}</select>
              </div>
            </div>
            <div class="builder-wait-rale-row-bottom">
              <div class="builder-field-group builder-wait-rale-value-cell">
                <label>${S.actionScripts.labelValue}</label>
                ${renderValueBoxHtml('builder-field-wait-appui-operator', opOptions, 'builder-field-wait-appui-caseInsensitive', 'builder-field-wait-appui-value', S.actionScripts.placeholderCompareString)}
              </div>
              <div class="builder-field-group">
                <label>${S.actionScripts.labelTimeout}</label>
                ${renderUnitBoxHtml(`<input type="number" class="builder-field-timeoutMs builder-wait-timeout--appui" value="300000" placeholder="300000" min="0">`, S.actionScripts.unitMs)}
              </div>
              <div class="builder-field-group">
                <label>${S.actionScripts.labelPollInterval}</label>
                ${renderUnitBoxHtml(`<input type="number" class="builder-field-pollIntervalMs builder-wait-poll--appui" value="2000" placeholder="2000" min="0">`, S.actionScripts.unitMs)}
              </div>
            </div>
          </div>
        </div>
      `
      );
      const waitMode = builderStepFields.querySelector('.builder-field-wait-mode');
      const delayRow = builderStepFields.querySelector('.builder-wait-delay-row');
      const conditionRows = builderStepFields.querySelectorAll('.builder-wait-condition-rows');
      const mpRow = builderStepFields.querySelector('.builder-wait-mp-row');
      const waitSource = builderStepFields.querySelector('.builder-field-wait-source');
      // Each source panel has its own Timeout / Poll inputs; switching source carries the values over.
      const TIMING_SUFFIX = { 'media-player': 'mp', 'rale-node-field': 'rale', 'app-ui-node': 'appui' };
      function copyWaitTiming(from, to) {
        for (const kind of ['timeout', 'poll']) {
          const a = builderStepFields.querySelector(`.builder-wait-${kind}--${from}`);
          const b = builderStepFields.querySelector(`.builder-wait-${kind}--${to}`);
          if (a && b) b.value = a.value;
        }
      }
      const appUiPanel = builderStepFields.querySelector('.builder-wait-appui-panel');
      function toggleWaitSource() {
        const src = waitSource && waitSource.value;
        const prev = waitSource && waitSource.dataset.waitPrevSrc;
        if (prev && src && prev !== src && TIMING_SUFFIX[prev] && TIMING_SUFFIX[src]) {
          copyWaitTiming(TIMING_SUFFIX[prev], TIMING_SUFFIX[src]);
        }
        if (waitSource) waitSource.dataset.waitPrevSrc = src || '';
        if (mpRow) mpRow.style.display = src === 'media-player' ? 'flex' : 'none';
        const ralePanel = queryWaitRalePanel();
        if (ralePanel) ralePanel.style.display = src === 'rale-node-field' ? 'flex' : 'none';
        if (appUiPanel) appUiPanel.style.display = src === 'app-ui-node' ? 'flex' : 'none';
        syncValueBoxes(builderStepFields);
      }
      function toggleWaitMode() {
        const isDelay = waitMode && waitMode.value === 'delay';
        if (delayRow) delayRow.style.display = isDelay ? 'flex' : 'none';
        conditionRows.forEach((r) => {
          r.style.display = isDelay ? 'none' : 'flex';
        });
        if (!isDelay) toggleWaitSource();
      }
      builderStepFields.querySelector('.builder-field-wait-operator')?.addEventListener('change', () => syncValueBoxes(builderStepFields));
      if (waitMode) waitMode.addEventListener('change', toggleWaitMode);
      if (waitSource) waitSource.addEventListener('change', toggleWaitSource);
      builderStepFields.classList.add('builder-wait-step-fields');
      if (builderAddSection) builderAddSection.classList.add('builder-wait-layout');
      toggleWaitMode();
      return;
    }
    if (type === 'if') {
      const stateOptions = MEDIA_PLAYER_STATES.map(
        (s) => `<option value="${escapeAttr(s.value)}">${escapeHtml(s.label)}</option>`
      ).join('');
      const opOptions = RALE_NODE_FIELD_OPERATORS.map(
        (op) => `<option value="${escapeAttr(op)}">${escapeHtml(op)}</option>`
      ).join('');
      const activeAppAttrOptions = ACTIVE_APP_IF_ATTRIBUTES.map(
        (a) => `<option value="${escapeAttr(a.value)}">${escapeHtml(a.label)}</option>`
      ).join('');
      const appUiAttrOptions = APP_UI_NODE_ATTRIBUTES.map(
        (a) => `<option value="${escapeAttr(a.value)}">${escapeHtml(a.label)}</option>`
      ).join('');
      // Header: "If [All are true | Any is true]" + Add Condition; then one block per condition.
      // The single-condition markup lives in builder-step-helpers.ts (`renderIfConditionRowHtml`) so
      // populate / collect operate per row — see builder-step-form.ts.
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group builder-if-match-row">
          <label>${S.actionScripts.ifMatchLabel}</label>
          <select class="builder-field-if-match action-scripts-select" aria-label="${escapeAttr(S.actionScripts.ifMatchLabel)}">
            <option value="all">${S.actionScripts.ifMatchAll}</option>
            <option value="any">${S.actionScripts.ifMatchAny}</option>
          </select>
        </div>
        <div class="builder-if-conditions"></div>
      `
      );
      const rowOpts = { stateOptions, opOptions, activeAppAttrOptions, appUiAttrOptions };
      const list = builderStepFields.querySelector('.builder-if-conditions');
      if (list) addIfConditionRow(list, rowOpts);
      // The form's populate path (editing a step with N conditions) rebuilds the rows with these options.
      (builderStepFields as HTMLElement & { _ifRowOpts?: typeof rowOpts })._ifRowOpts = rowOpts;
      builderStepFields.classList.add('builder-if-step-fields');
      if (builderAddSection) builderAddSection.classList.add('builder-if-layout');
      return;
    }
    if (type === 'post') {
      const postOpts = POST_PRESETS.map(
        (p) => `<option value="${escapeAttr(p.endpoint)}">${escapeHtml(p.label)}</option>`
      ).join('');
      setSafeHTML(
        builderStepFields,
        `
        <div class="builder-field-group">
          <label>${S.actionScripts.labelPost}</label>
          <select class="builder-field-endpoint builder-post-preset action-scripts-select">
            <option value="">${S.actionScripts.optionSelectPost}</option>
            ${postOpts}
          </select>
        </div>
      `
      );
      return;
    }
    setSafeHTML(builderStepFields, `<p>${S.actionScripts.noExtraFields}</p>`);
  };
}
