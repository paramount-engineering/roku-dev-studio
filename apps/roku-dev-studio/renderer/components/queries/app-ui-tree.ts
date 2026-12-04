/**
 * Results → Tree modal (query-tree-modal.ts): any XML result as an indented, foldable node tree — one
 * row per element with tag, attributes and inline text. An ECP `/query/app-ui` document (the rendered
 * SceneGraph tree, BrightScript and TypeScript apps alike) also shows `extends`, `name` (the SceneGraph
 * id) and a focused badge, and dims invisible nodes. Rows reuse the console fold-group classes so the
 * modal's delegated twisty handler (`attachFoldToggle`) works unchanged.
 *
 * The DOM-free parser the Action Scripts and MCP use lives in roku-dev-studio-api/lib/app-ui-tree.ts;
 * this view has DOMParser, so it reads the XML directly.
 */

import { S } from '@shared/strings/index.js';

/** app-ui attributes rendered specially (or not at all) rather than as `key=value`. */
const SPECIAL = new Set(['name', 'extends', 'children', 'focused', 'visible']);

/**
 * Render `xml` into `container` (replacing its contents) as a foldable tree, starting at the document
 * element — so an `<app-ui>` result shows the same `app-ui` › `topscreen` › `screen` levels as the Results
 * pane and the Graph tab (and the depth numbering `query_app_ui` / Action Script conditions use). An
 * `<app-ui>` document also gets the SceneGraph decorations. False when `xml` does not parse.
 */
export function renderXmlTree(container: HTMLElement, xml: string): boolean {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror') || !doc.documentElement) return false;
  const tree = document.createElement('div');
  tree.className = 'structured-body aui-tree';
  tree.appendChild(renderEl(doc.documentElement, doc.documentElement.tagName === 'app-ui'));
  container.replaceChildren(tree);
  return true;
}

function span(cls: string, text: string): HTMLSpanElement {
  const el = document.createElement('span');
  el.className = cls;
  el.textContent = text;
  return el;
}

function twisty(): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'telnet-fold-twisty';
  b.tabIndex = -1;
  b.setAttribute('aria-expanded', 'true');
  b.setAttribute('aria-label', S.consoleLog.collapse);
  return b;
}

function attrSpan(attr: Attr): HTMLSpanElement {
  const a = document.createElement('span');
  a.className = 'aui-attr';
  a.appendChild(span('telnet-hl-xml-attr-name', attr.name));
  a.appendChild(span('telnet-hl-xml-punct', '='));
  a.appendChild(span('telnet-hl-xml-attr-value', attr.value));
  return a;
}

/** One row (`.aui-node`): twisty/leaf · tag · [app-ui: extends, name] · {n} · [app-ui: focused] · attrs · children or inline text. */
function renderEl(el: Element, appUi: boolean): HTMLElement {
  const kids = Array.from(el.children);
  const group = document.createElement('div');
  group.className = 'aui-node' + (kids.length ? ' telnet-fold-group' : '');
  if (appUi && el.getAttribute('visible') === 'false') group.classList.add('aui-hidden');
  group.appendChild(kids.length ? twisty() : span('aui-leaf', ''));
  group.appendChild(span('telnet-hl-xml-tagname', el.tagName));
  if (appUi) {
    const ext = el.getAttribute('extends');
    if (ext) group.appendChild(span('aui-extends', `: ${ext}`));
    const name = el.getAttribute('name');
    if (name) group.appendChild(span('aui-name', name));
  }
  if (kids.length) group.appendChild(span('aui-count', `{${kids.length}}`));
  if (appUi && el.getAttribute('focused') === 'true') group.appendChild(span('aui-badge', S.queries.nodeFocused));
  for (const attr of Array.from(el.attributes)) {
    if (appUi && SPECIAL.has(attr.name) && attr.name !== 'visible') continue;
    group.appendChild(document.createTextNode(' ')); // `.aui-attr` has no left margin; the tag and `{n}` have no right one
    group.appendChild(attrSpan(attr));
  }
  if (kids.length) {
    // Collapsed summary ("… n children") + the fold body; the fold CSS swaps between them.
    const summary = span('telnet-fold-summary', '');
    summary.setAttribute('aria-hidden', 'true');
    summary.appendChild(span('telnet-fold-summary-ellipsis', '…'));
    summary.appendChild(document.createTextNode(S.queries.nodeChildren(kids.length)));
    group.appendChild(summary);
    const body = document.createElement('div');
    body.className = 'telnet-fold-body aui-children';
    for (const k of kids) body.appendChild(renderEl(k, appUi));
    group.appendChild(body);
  } else {
    const text = (el.textContent ?? '').trim();
    if (text) {
      group.appendChild(span('telnet-hl-xml-punct aui-colon', ':'));
      group.appendChild(span('telnet-hl-xml-text', text));
    }
  }
  return group;
}
