/**
 * Privacy Mode masking for FREE TEXT.
 *
 * Privacy Mode is a `privacy-mode` class on each window's `<body>` (the main process puts it on every
 * window, present and future — `main/privacy-broadcast.ts`) plus blur rules in `design-tokens.css` for
 * the masking classes. A render site that owns a dedicated element for a device IP / serial / MAC / path
 * just gives that element one of the masked classes (`device-ip`, `device-serial`, `privacy-sensitive`, …).
 *
 * Text that arrives as a stream — console lines, tool output, hints built from templates — has no such
 * element, so it goes through these helpers, which wrap every IPv4 address, MAC address, 12-character Roku
 * serial number and user file path in `<span class="privacy-sensitive">`. The spans are always emitted
 * (one regex pass per text node, bounded by what is mounted), so toggling Privacy Mode is pure CSS and
 * nothing has to re-render. Find/highlight code walks text nodes, so the extra spans are transparent to it.
 */

export const PRIVACY_SENSITIVE_CLASS = 'privacy-sensitive';

const SENSITIVE_RE = new RegExp(
  [
    // IPv4 with real octets (0–255), so a firmware version like 16.0.4.852 is left alone; the port after
    // an address is not identity and stays legible
    String.raw`\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b`,
    // MAC address
    String.raw`\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b`,
    // Roku serial: exactly 12 upper-case alphanumerics with at least one digit and one letter
    String.raw`\b(?=[A-Z0-9]{12}\b)(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{12}\b`,
    // File paths that name the user or the machine: macOS/Linux home + temp roots, Windows drive paths.
    // `pkg:/` channel paths and bare `/components/...` are channel content, not identity — not matched.
    String.raw`(?:\/(?:Users|home|private|Volumes|var|tmp|mnt)\/|[A-Za-z]:\\)[^\s"'<>|)\]]*`
  ].join('|'),
  'g'
);

export type SensitiveTextPart = { sensitive: boolean; value: string };

/** Split `text` into plain and sensitive runs. A string with nothing sensitive comes back as one plain part. */
export function splitSensitiveText(text: string): SensitiveTextPart[] {
  const out: SensitiveTextPart[] = [];
  if (!text) return out;
  SENSITIVE_RE.lastIndex = 0;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = SENSITIVE_RE.exec(text)) !== null) {
    if (m.index > last) out.push({ sensitive: false, value: text.slice(last, m.index) });
    out.push({ sensitive: true, value: m[0] });
    last = m.index + m[0].length;
    if (m[0].length === 0) SENSITIVE_RE.lastIndex++;
  }
  if (last < text.length) out.push({ sensitive: false, value: text.slice(last) });
  return out;
}

/** Append `text` to `parent` as text nodes, with sensitive runs wrapped in masked spans. */
export function appendMaskedText(parent: Node, text: string): void {
  for (const part of splitSensitiveText(text)) {
    if (!part.sensitive) {
      parent.appendChild(document.createTextNode(part.value));
    } else {
      const span = document.createElement('span');
      span.className = PRIVACY_SENSITIVE_CLASS;
      span.textContent = part.value;
      parent.appendChild(span);
    }
  }
}

/**
 * Wrap sensitive runs inside every text node under `root` (for content that was just set via
 * `innerHTML` / `textContent`). Idempotent: text already inside a masked span is skipped.
 */
export function maskSensitiveTextNodes(root: Element | null | undefined): void {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits: Text[] = [];
  let n: Node | null;
  while ((n = walker.nextNode())) {
    if (!(n instanceof Text)) continue;
    if (n.parentElement?.closest(`.${PRIVACY_SENSITIVE_CLASS}`)) continue;
    SENSITIVE_RE.lastIndex = 0;
    if (SENSITIVE_RE.test(n.nodeValue || '')) hits.push(n);
  }
  for (const textNode of hits) {
    const parent = textNode.parentNode;
    if (!parent) continue;
    const frag = document.createDocumentFragment();
    appendMaskedText(frag, textNode.nodeValue || '');
    parent.replaceChild(frag, textNode);
  }
}
