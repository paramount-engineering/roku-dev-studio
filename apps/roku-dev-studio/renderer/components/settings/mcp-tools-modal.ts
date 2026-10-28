/**
 * "View MCP Tools" reference modal for Settings › MCP Server. Two panes: on the left every tool
 * `roku-dev-studio-mcp` exposes to AI agents, grouped by category with a read / mutating /
 * destructive dot; on the right the same tool reference the docs site renders for the selected
 * tool (docs/assets/mcp-tools.js's tool card, ported here — keep the two in step): description
 * points, "When to use", example call, input and response schemas, related tools, raw MCP
 * definition.
 *
 * Data: `@shared/mcp-tools-catalog` — generated from the MCP package's TOOLS array by
 * `npm run docs -w roku-dev-studio-mcp` (the same data as docs/mcp-tools.json). Nothing about a
 * tool is hand-maintained here; `npm run verify:mcp-tools` fails when the generated module, the
 * category-label map below, or the per-tool summaries lag tools.ts.
 *
 * Localization: the reference body is protocol-facing English on purpose — the exact text an
 * agent reads. Translated: the chrome (headings, badges, table headers), the category labels
 * (S.settings.mcpToolCategories) and the one-line summary per tool (S.settings.mcpToolDescriptions)
 * shown under the tool name.
 */
import { escapeHtml } from '../../modules/utils/dom.js';
import { attachBackdropClickToClose, attachEscToClose } from '../../modules/utils/modal-backdrop-click.js';
import { openModalOverlayActiveFromOpener, closeModalWithOriginMotion } from '../../modules/utils/modal-origin-motion.js';
import { S } from '@shared/strings/index.js';
import { MCP_TOOLS_CATALOG } from '@shared/mcp-tools-catalog.js';
import type { McpCatalogTool, McpJsonSchema } from '@shared/mcp-tools-catalog-types.js';

type CategoryKey = keyof typeof S.settings.mcpToolCategories;

/** Catalog category (English, exactly as tools.ts's TOOL_CATEGORY_GROUPS spells it) → translated label key. */
const CATEGORY_KEYS: Record<string, CategoryKey> = {
  'Device Connection & Discovery': 'discovery',
  'Remote Control & ECP': 'remote',
  Sideloading: 'sideload',
  'Telnet & Console': 'telnet',
  'App Connector & RALE': 'appConnector',
  Debugger: 'debugger',
  'Network Inspector': 'networkInspector',
  'Action Scripts': 'actionScripts',
  'Tool Requests': 'toolRequests'
};

const TOOLS = MCP_TOOLS_CATALOG.tools;
const TOOL_BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

/** Every tool name in the catalog, flat — the renderer's "live tool list" for the Tool Requests
 *  `Available` status (shared/tool-requests-status.ts `requestIssueStatus`). */
export const MCP_TOOL_NAMES: readonly string[] = TOOLS.map((t) => t.name);

function categoryLabel(category: string): string {
  const key = CATEGORY_KEYS[category];
  return key ? S.settings.mcpToolCategories[key] : category;
}

function summaryFor(name: string): string | undefined {
  return (S.settings.mcpToolDescriptions as Record<string, string>)[name];
}

// ── Reference rendering — a port of docs/assets/mcp-tools.js ─────────────────────────────────

/** Tool prose is plain text with light Markdown (`code`, **bold**): escape first, then promote
 *  just those two markers. Not a Markdown parser by design. */
function inlineMarkdown(s: string): string {
  return escapeHtml(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

function hasType(t: McpJsonSchema['type'], name: string): boolean {
  return t === name || (Array.isArray(t) && t.includes(name));
}

function describeType(schema?: McpJsonSchema): string {
  if (!schema) return '—';
  if (schema.enum) return schema.enum.map((v) => JSON.stringify(v)).join(' | ');
  const t = Array.isArray(schema.type) ? schema.type.join(' | ') : schema.type;
  if (t === 'array') return `array<${schema.items ? describeType(schema.items) : 'any'}>`;
  return t || 'any';
}

interface SchemaRow {
  path: string;
  depth: number;
  type: string;
  enumValues: unknown[] | null;
  required: boolean;
  oneOf: string[] | null;
  description: string;
}

const MAX_SCHEMA_DEPTH = 6;

/** Flattens `properties` into dotted-path rows (`result.data.compileErrors`, `breakpoints[].filePath`). */
function collectSchemaRows(schema: McpJsonSchema | null | undefined, prefix: string, depth: number, out: SchemaRow[]): void {
  if (!schema || typeof schema !== 'object' || depth > MAX_SCHEMA_DEPTH) return;
  const props = schema.properties;
  if (!props) return;
  const required = schema.required ?? [];
  // `oneOf: [{required:[a]},{required:[b]}]` = exactly one of a/b (sideload's filePath vs contentBase64).
  const oneOfGroup = (schema.oneOf ?? []).flatMap((b) => b.required ?? []);
  for (const [key, p] of Object.entries(props)) {
    const path = prefix + key;
    out.push({
      path,
      depth,
      type: describeType(p),
      enumValues: Array.isArray(p.enum) ? p.enum : null,
      required: required.includes(key),
      oneOf: oneOfGroup.includes(key) ? oneOfGroup : null,
      description: p.description ?? ''
    });
    if (hasType(p.type, 'object') && p.properties) collectSchemaRows(p, `${path}.`, depth + 1, out);
    else if (hasType(p.type, 'array') && p.items && hasType(p.items.type, 'object') && p.items.properties) {
      collectSchemaRows(p.items, `${path}[].`, depth + 1, out);
    }
  }
}

function requiredCell(row: SchemaRow): string {
  const t = S.settings;
  if (row.required) {
    return `<span class="mcp-tools-req is-yes" title="${escapeHtml(t.mcpToolsColRequired)}" aria-label="${escapeHtml(t.mcpToolsColRequired)}">&#10003;</span>`;
  }
  if (row.oneOf) {
    const label = t.mcpToolsRequiredOneOf(row.oneOf.join(', '));
    return `<span class="mcp-tools-req is-one" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">&#10003;<sup>1</sup></span>`;
  }
  return `<span class="mcp-tools-req is-no" title="${escapeHtml(t.mcpToolsOptional)}" aria-label="${escapeHtml(t.mcpToolsOptional)}">&#8211;</span>`;
}

function schemaTable(schema: McpJsonSchema | null | undefined, emptyMessage: string): string {
  const rows: SchemaRow[] = [];
  collectSchemaRows(schema, '', 0, rows);
  if (rows.length === 0) return `<p class="mcp-tools-note">${inlineMarkdown(emptyMessage)}</p>`;
  const t = S.settings;
  const body = rows
    .map((row) => {
      const indent = row.depth > 0 ? ` style="padding-left:${12 + row.depth * 16}px"` : '';
      const type = row.enumValues
        ? row.enumValues.map((v) => `<code>${escapeHtml(JSON.stringify(v))}</code>`).join(' | ')
        : escapeHtml(row.type);
      return `<tr><td${indent}><code>${escapeHtml(row.path)}</code></td><td>${type}</td><td>${requiredCell(row)}</td><td>${inlineMarkdown(row.description)}</td></tr>`;
    })
    .join('');
  return (
    `<table><thead><tr><th>${escapeHtml(t.mcpToolsColField)}</th><th>${escapeHtml(t.mcpToolsColType)}</th>` +
    `<th>${escapeHtml(t.mcpToolsColRequired)}</th><th>${escapeHtml(t.mcpToolsColDescription)}</th></tr></thead>` +
    `<tbody>${body}</tbody></table>`
  );
}

type Risk = 'read' | 'write' | 'destructive';

function riskOf(tool: McpCatalogTool): Risk {
  if (tool.annotations?.destructiveHint) return 'destructive';
  return tool.annotations?.readOnlyHint ? 'read' : 'write';
}

function riskLabel(risk: Risk): string {
  const t = S.settings;
  return risk === 'read' ? t.mcpToolsBadgeReadOnly : risk === 'destructive' ? t.mcpToolsBadgeDestructive : t.mcpToolsBadgeMutating;
}

function badgesHtml(tool: McpCatalogTool): string {
  const a = tool.annotations;
  if (!a) return '';
  const t = S.settings;
  const out = [
    a.readOnlyHint
      ? `<span class="mcp-tools-badge is-cyan">${escapeHtml(t.mcpToolsBadgeReadOnly)}</span>`
      : `<span class="mcp-tools-badge is-amber">${escapeHtml(t.mcpToolsBadgeMutating)}</span>`
  ];
  if (a.destructiveHint) out.push(`<span class="mcp-tools-badge is-red">${escapeHtml(t.mcpToolsBadgeDestructive)}</span>`);
  if (a.idempotentHint) out.push(`<span class="mcp-tools-badge is-purple">${escapeHtml(t.mcpToolsBadgeIdempotent)}</span>`);
  return out.join(' ');
}

/** Points that read as guidance go under "When to use"; the rest stay as the description. Same
 *  leading-word heuristic as the docs page — the source text is unchanged, only its heading. */
const WHEN_TO_USE_RE = /^(Use |Prefer |Call |Only |Do (not|NOT)\b|Don['’]t |Avoid |Never |Always |Start with|Requires |Idempotent)/i;

function splitDescription(description: string | string[]): { description: string[]; whenToUse: string[] } {
  const points = Array.isArray(description) ? description : [description || ''];
  const when: string[] = [];
  const rest: string[] = [];
  for (const p of points) (WHEN_TO_USE_RE.test(p) ? when : rest).push(p);
  return { description: rest, whenToUse: when };
}

const pointsHtml = (points: string[]): string =>
  `<ul class="mcp-tools-points">${points.map((p) => `<li>${inlineMarkdown(p)}</li>`).join('')}</ul>`;

/** Every other tool this one's description names — derived from the prose, so a wrong link is impossible. */
function relatedTools(tool: McpCatalogTool): string[] {
  const text = (Array.isArray(tool.description) ? tool.description.join(' ') : tool.description).toLowerCase();
  return MCP_TOOL_NAMES.filter((n) => n !== tool.name && new RegExp(`(^|[^a-z0-9_])${n}($|[^a-z0-9_])`).test(text));
}

/** The generator guarantees every tool a schema-valid example (`{}` only for parameterless tools). */
const exampleCall = (tool: McpCatalogTool): string => `${tool.name}(${JSON.stringify(tool.example ?? {}, null, 2)})`;

/** The tool exactly as the MCP server declares it. `outputSchema` is docs-only (never on the wire). */
function mcpDefinition(tool: McpCatalogTool): string {
  return JSON.stringify(
    {
      name: tool.name,
      title: tool.title ?? undefined,
      description: tool.description,
      inputSchema: tool.inputSchema,
      outputSchema: tool.outputSchema ?? undefined,
      annotations: tool.annotations ?? undefined
    },
    null,
    2
  );
}

const ICON_COPY =
  '<svg class="icon-copy" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
const ICON_CHECK =
  '<svg class="icon-check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

/** Icon-only copy button; `.is-copied` swaps the glyph for a check for a moment after a click.
 *  Shared with the Manual Setup modal, which reuses the same classes and click handling. */
export function copyButton(label: string, payload: string): string {
  return `<button type="button" class="mcp-tools-icon-btn mcp-tools-copy" data-copy="${escapeHtml(payload)}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${ICON_COPY}${ICON_CHECK}</button>`;
}

function detailHtml(tool: McpCatalogTool): string {
  const t = S.settings;
  const parts = splitDescription(tool.description);
  const related = relatedTools(tool);
  const example = exampleCall(tool);
  const definition = mcpDefinition(tool);
  // Unlike the docs card, no `tool.title` line: the localized summary below already names the tool in
  // words, and the English-only title made the header wrap to two lines on long names.
  const summary = summaryFor(tool.name);
  return `
    <div class="mcp-tools-detail-header">
      <div class="mcp-tools-detail-head">
        <code class="mcp-tools-detail-name">${escapeHtml(tool.name)}</code>${copyButton(t.mcpToolsCopyName, tool.name)}
        <span class="mcp-tools-badges">${badgesHtml(tool)}</span>
      </div>
      ${summary ? `<p class="mcp-tools-detail-summary">${escapeHtml(summary)}</p>` : ''}
    </div>
    <div class="mcp-tools-detail-body">
    ${parts.description.length ? pointsHtml(parts.description) : ''}
    ${parts.whenToUse.length ? `<h4>${escapeHtml(t.mcpToolsWhenToUse)}</h4>${pointsHtml(parts.whenToUse)}` : ''}
    <h4>${escapeHtml(t.mcpToolsExample)}</h4>
    <div class="mcp-tools-example"><pre><code>${escapeHtml(example)}</code></pre>${copyButton(t.mcpToolsCopyExample, example)}</div>
    <h4>${escapeHtml(t.mcpToolsInput)}</h4>
    ${schemaTable(tool.inputSchema, t.mcpToolsNoParams)}
    <h4>${escapeHtml(t.mcpToolsResponse)}</h4>
    ${tool.outputSchema ? schemaTable(tool.outputSchema, t.mcpToolsPermissiveResponse) : `<p class="mcp-tools-note">${escapeHtml(t.mcpToolsNoResponseSchema)}</p>`}
    ${
      related.length
        ? `<h4>${escapeHtml(t.mcpToolsRelated)}</h4><p class="mcp-tools-related">${related
            .map((n) => `<button type="button" class="mcp-tools-link" data-tool="${escapeHtml(n)}"><code>${escapeHtml(n)}</code></button>`)
            .join('')}</p>`
        : ''
    }
    <details class="mcp-tools-raw"><summary>${escapeHtml(t.mcpToolsDefinition)}${copyButton(t.mcpToolsCopyDefinition, definition)}</summary><pre><code>${escapeHtml(definition)}</code></pre></details>
    </div>`;
}

function navHtml(): string {
  return MCP_TOOLS_CATALOG.categories
    .map((category) => {
      const tools = TOOLS.filter((tool) => tool.category === category);
      if (tools.length === 0) return '';
      const items = tools
        .map((tool) => {
          const risk = riskOf(tool);
          return `<button type="button" class="mcp-tools-nav-item" data-tool="${escapeHtml(tool.name)}"><code>${escapeHtml(tool.name)}</code><span class="mcp-tools-dot is-${risk}" title="${escapeHtml(riskLabel(risk))}"></span></button>`;
        })
        .join('');
      return `<div class="mcp-tools-nav-group"><div class="mcp-tools-nav-title">${escapeHtml(categoryLabel(category))} · ${tools.length}</div>${items}</div>`;
    })
    .join('');
}

/** Open the "View MCP Tools" reference modal. */
export function openMcpToolsModal(opener?: HTMLElement | null): void {
  const t = S.settings;
  const overlay = document.createElement('div');
  overlay.className = 'mcp-tools-overlay';
  overlay.innerHTML = `
    <div class="mcp-tools-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(t.mcpToolsModalAria)}">
      <div class="mcp-tools-header">
        <div class="mcp-tools-header-text">
          <h3>${escapeHtml(t.mcpToolsModalTitle)}</h3>
          <span class="mcp-tools-meta">${escapeHtml(t.mcpToolsSummary(TOOLS.length, MCP_TOOLS_CATALOG.categories.length))}</span>
        </div>
        <button type="button" class="modal-close mcp-tools-close" title="${escapeHtml(S.common.close)}" aria-label="${escapeHtml(S.common.close)}"><span aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></button>
      </div>
      <div class="mcp-tools-body">
        <nav class="mcp-tools-nav" aria-label="${escapeHtml(t.mcpToolsModalTitle)}">${navHtml()}</nav>
        <div class="mcp-tools-detail"></div>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  const nav = overlay.querySelector<HTMLElement>('.mcp-tools-nav')!;
  const detail = overlay.querySelector<HTMLElement>('.mcp-tools-detail')!;

  const select = (name: string, revealInNav = false): void => {
    const tool = TOOL_BY_NAME.get(name);
    if (!tool) return;
    let active: HTMLElement | null = null;
    nav.querySelectorAll<HTMLElement>('.mcp-tools-nav-item').forEach((el) => {
      const on = el.dataset.tool === name;
      el.classList.toggle('is-active', on);
      if (on) {
        el.setAttribute('aria-current', 'true');
        active = el;
      } else el.removeAttribute('aria-current');
    });
    detail.innerHTML = detailHtml(tool); // fresh body → its scroll position starts at the top
    // Scroll the list itself (never scrollIntoView — it walks every ancestor, modal included).
    if (revealInNav && active) {
      const el: HTMLElement = active;
      const above = el.offsetTop < nav.scrollTop;
      const below = el.offsetTop + el.offsetHeight > nav.scrollTop + nav.clientHeight;
      if (above || below) nav.scrollTop = el.offsetTop - nav.clientHeight / 2;
    }
  };

  nav.addEventListener('click', (e) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>('.mcp-tools-nav-item');
    if (item?.dataset.tool) select(item.dataset.tool);
  });
  detail.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const copyBtn = target.closest<HTMLElement>('.mcp-tools-copy');
    if (copyBtn) {
      // Inside <summary> too: stop the event so copying doesn't toggle the disclosure.
      e.preventDefault();
      e.stopPropagation();
      void navigator.clipboard?.writeText(copyBtn.dataset.copy ?? '').then(() => {
        copyBtn.classList.add('is-copied');
        setTimeout(() => copyBtn.classList.remove('is-copied'), 1200);
      });
      return;
    }
    const link = target.closest<HTMLElement>('.mcp-tools-link');
    if (link?.dataset.tool) select(link.dataset.tool, true);
  });

  if (TOOLS.length) select(TOOLS[0]!.name);
  openModalOverlayActiveFromOpener(overlay, opener ?? null);

  const close = (): void => {
    closeModalWithOriginMotion(overlay, () => {
      overlay.remove();
      detachEsc();
    });
  };
  // On the shared Escape stack, so Escape closes only this layer and never reaches the
  // Settings-level handler that closes the whole window.
  const detachEsc = attachEscToClose(close);
  attachBackdropClickToClose(overlay, close);
  overlay.querySelector('.mcp-tools-close')?.addEventListener('click', close);
}
