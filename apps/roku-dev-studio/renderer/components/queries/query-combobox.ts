/**
 * Query combobox — the Custom field doubles as a search over the ECP reference (shared/ecp-reference.ts).
 * Typing opens a dropdown of matching endpoints and 8080 commands; ↑/↓ pick one, Enter fills and runs it
 * (fill only when it carries a `{placeholder}`), Tab fills without running. Enter with no row picked runs
 * the typed text as before: a slash means ECP (POST for the catalog's POST prefixes, GET otherwise), no
 * slash means a port-8080 console command. The quick-access list below is never filtered; the row that
 * produced the current result is highlighted.
 */
import { S } from '@shared/strings/index.js';
import { ECP_REFERENCE, ECP_REFERENCE_URL, ecpMethodFor, placeholderRange, type EcpRefEntry } from '@shared/ecp-reference.js';
import { escapeHtml } from '../../modules/utils/index.js';
import { attachEscToClose } from '../../modules/utils/modal-backdrop-click.js';

export interface QueryRunners {
  query: (endpoint: string) => Promise<void>;
  post: (endpoint: string) => Promise<void>;
  telnet: (command: string) => Promise<void>;
}

const MAX_MATCHES = 8;

export function setupQueryCombobox(panel: HTMLElement, runners: QueryRunners): void {
  const combo = panel.querySelector<HTMLElement>('.query-combo');
  const input = panel.querySelector<HTMLInputElement>('.custom-query-input');
  const runBtn = panel.querySelector<HTMLButtonElement>('.run-custom-query-btn');
  const clearBtn = panel.querySelector<HTMLButtonElement>('.query-box-clear');
  const dropdown = panel.querySelector<HTMLElement>('.query-dropdown');
  const list = panel.querySelector<HTMLElement>('.query-list');
  if (!combo || !input || !runBtn || !clearBtn || !dropdown) return;

  let matches: EcpRefEntry[] = [];
  let active = -1;
  let running = false;
  let detachEsc: (() => void) | null = null;

  const quickTitle = (e: EcpRefEntry): string =>
    e.quick ? ((S.app as unknown as Record<string, string>)[e.quick] ?? '') : '';
  const desc = (e: EcpRefEntry): string => (S.queries.ecpRef as Record<string, string>)[e.id] ?? '';
  const norm = (s: string): string => s.trim().replace(/^\/+/, '').toLowerCase();

  function search(q: string): EcpRefEntry[] {
    const needle = norm(q);
    if (!needle) return [];
    // Rank: path start (the `query/` prefix is optional) > path or quick-access name contains > tag > description.
    // Ties: quick-access entries first, then GET before POST before 8080, then catalog order.
    const methodRank = (e: EcpRefEntry): number => (e.method === 'GET' ? 0 : e.method === 'POST' ? 1 : 2);
    return ECP_REFERENCE.map((e, i) => {
      const path = norm(e.path);
      let score = 0;
      if (path.startsWith(needle) || path.replace(/^query\//, '').startsWith(needle)) score = 4;
      else if (path.includes(needle) || quickTitle(e).toLowerCase().includes(needle)) score = 3;
      else if (e.tags?.some((t) => t.includes(needle))) score = 2;
      else if (desc(e).toLowerCase().includes(needle)) score = 1;
      return { e, score, i };
    })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || Number(!!b.e.quick) - Number(!!a.e.quick) || methodRank(a.e) - methodRank(b.e) || a.i - b.i)
      .slice(0, MAX_MATCHES)
      .map((x) => x.e);
  }

  /** Escaped text with the first case-insensitive occurrence of `q` wrapped in <mark>. */
  function hl(text: string, q: string): string {
    const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
    if (i < 0) return escapeHtml(text);
    return `${escapeHtml(text.slice(0, i))}<mark>${escapeHtml(text.slice(i, i + q.length))}</mark>${escapeHtml(text.slice(i + q.length))}`;
  }
  /** Path with `{placeholder}` segments chipped and the match highlighted in the literal parts. */
  function pathHtml(path: string, q: string): string {
    return path
      .split(/(\{[^}]*\})/)
      .map((seg) => (seg.startsWith('{') ? `<span class="ph">${escapeHtml(seg)}</span>` : hl(seg, q)))
      .join('');
  }

  function open(): void {
    if (!dropdown!.hidden) return;
    dropdown!.hidden = false;
    combo!.classList.add('is-open');
    input!.setAttribute('aria-expanded', 'true');
    detachEsc?.();
    detachEsc = attachEscToClose(close);
  }
  function close(): void {
    detachEsc?.();
    detachEsc = null;
    if (dropdown!.hidden) return;
    dropdown!.hidden = true;
    combo!.classList.remove('is-open');
    input!.setAttribute('aria-expanded', 'false');
    active = -1;
  }

  function render(q: string): void {
    const frag = document.createDocumentFragment();
    const head = document.createElement('div');
    head.className = 'query-dropdown-head';
    head.innerHTML = `${escapeHtml(S.queries.ecpReference)} <span class="n">${matches.length}</span>`;
    const src = document.createElement('button');
    src.type = 'button';
    src.className = 'query-dropdown-src';
    src.textContent = 'developer.roku.com';
    src.title = ECP_REFERENCE_URL;
    src.addEventListener('click', () => {
      void (window as unknown as { roku?: { openExternal?: (u: string) => Promise<unknown> } }).roku?.openExternal?.(ECP_REFERENCE_URL);
    });
    head.appendChild(src);
    frag.appendChild(head);

    matches.forEach((m, i) => {
      const row = document.createElement('div');
      row.className = `query-ref${i === active ? ' is-active' : ''}`;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', i === active ? 'true' : 'false');
      const kind = m.method === 'GET' ? 'is-get' : m.method === 'POST' ? 'is-post' : 'is-console';
      const title = quickTitle(m);
      row.innerHTML =
        `<span class="query-ref-method ${kind}">${m.method}</span>` +
        `<span class="query-ref-path">${pathHtml(m.path, q)}</span>` +
        `<span class="query-ref-desc">${title ? `<b>${hl(title, q)}</b> · ` : ''}${escapeHtml(desc(m))}</span>`;
      row.addEventListener('click', () => void choose(m, true));
      frag.appendChild(row);
    });

    const foot = document.createElement('div');
    foot.className = 'query-dropdown-foot';
    foot.innerHTML =
      `<span><kbd>↑</kbd><kbd>↓</kbd> ${escapeHtml(S.queries.hintMove)}</span>` +
      `<span><kbd>↵</kbd> ${escapeHtml(S.queries.hintFillRun)}</span>` +
      `<span><kbd>Tab</kbd> ${escapeHtml(S.queries.hintFillOnly)}</span>` +
      `<span><kbd>Esc</kbd> ${escapeHtml(S.queries.hintClose)}</span>`;
    frag.appendChild(foot);
    dropdown!.replaceChildren(frag);
  }

  function syncBox(): void {
    const has = input!.value.trim().length > 0;
    clearBtn!.hidden = !has;
    runBtn!.disabled = !has || running;
  }

  function refresh(): void {
    const q = input!.value.trim();
    matches = search(q);
    if (!matches.length) {
      close();
      dropdown!.replaceChildren();
      return;
    }
    if (active >= matches.length) active = -1;
    render(q);
    open();
  }

  /** Highlight the quick-access row that runs `text` (if any); clear the previous one. */
  function markSelected(text: string): void {
    if (!list) return;
    const t = norm(text);
    list.querySelectorAll('.query-row').forEach((r) => r.classList.remove('is-selected'));
    const hit = [...list.querySelectorAll<HTMLElement>('[data-query], [data-telnet-cmd], [data-post]')].find(
      (b) => norm(b.dataset.query ?? b.dataset.telnetCmd ?? b.dataset.post ?? '') === t
    );
    hit?.closest('.query-row')?.classList.add('is-selected');
  }

  async function runText(text: string): Promise<void> {
    const t = text.trim();
    if (!t || running) return;
    running = true;
    runBtn!.disabled = true;
    runBtn!.classList.add('is-running');
    close();
    markSelected(t);
    try {
      const method = ecpMethodFor(t);
      if (method === '8080') await runners.telnet(t);
      else {
        const path = t.startsWith('/') ? t : `/${t}`;
        if (method === 'POST') await runners.post(path);
        else await runners.query(path);
      }
    } finally {
      running = false;
      runBtn!.classList.remove('is-running');
      syncBox();
    }
  }

  /** Put an entry in the field. With a placeholder it is selected for typing; otherwise run when asked. */
  async function choose(entry: EcpRefEntry, run: boolean): Promise<void> {
    input!.value = entry.path;
    syncBox();
    close();
    const ph = placeholderRange(entry.path);
    if (ph || !run) {
      input!.focus();
      if (ph) input!.setSelectionRange(ph[0], ph[1]);
      else input!.setSelectionRange(entry.path.length, entry.path.length);
      return;
    }
    await runText(entry.path);
  }

  input.addEventListener('input', () => {
    active = -1;
    syncBox();
    refresh();
  });
  input.addEventListener('focus', () => {
    if (input.value.trim()) refresh();
  });
  // Tab-away / click elsewhere: close so the Escape layer doesn't outlive focus (it would otherwise
  // suppress the keyboard remote window-wide). The latch below keeps clicks inside the dropdown from blurring.
  input.addEventListener('blur', close);
  dropdown.addEventListener('mousedown', (e) => e.preventDefault());
  input.addEventListener('keydown', (e: KeyboardEvent) => {
    const isOpen = !dropdown.hidden;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!matches.length) return;
      e.preventDefault();
      const n = matches.length;
      active = e.key === 'ArrowDown' ? (active + 1) % n : (active - 1 + n) % n;
      render(input.value.trim());
      open();
      dropdown.querySelector('.query-ref.is-active')?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const picked = isOpen && active >= 0 ? matches[active] : undefined;
      if (picked) void choose(picked, true);
      else void runText(input.value);
    } else if (e.key === 'Tab' && isOpen && active >= 0) {
      e.preventDefault();
      void choose(matches[active]!, false);
    } else if (e.key === 'Escape' && !isOpen && input.value) {
      // Open dropdown → the shared Escape stack closes it; closed + text → clear (same as the find bars).
      e.stopPropagation();
      input.value = '';
      syncBox();
    }
  });
  clearBtn.addEventListener('click', () => {
    input.value = '';
    syncBox();
    close();
    input.focus();
  });
  runBtn.addEventListener('click', () => void runText(input.value));

  // Quick-access rows run through their own handlers (query-handlers / post-handlers / telnet-command-handler);
  // this only keeps the "current result" highlight in step with them.
  list?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-query], [data-telnet-cmd], [data-post]');
    if (b && list.contains(b)) markSelected(b.dataset.query ?? b.dataset.telnetCmd ?? b.dataset.post ?? '');
  });

  const onDocMouseDown = (e: MouseEvent): void => {
    if (!combo.isConnected) {
      document.removeEventListener('mousedown', onDocMouseDown);
      return;
    }
    if (e.target instanceof Node && !combo.contains(e.target)) close();
  };
  document.addEventListener('mousedown', onDocMouseDown);

  syncBox();
}
