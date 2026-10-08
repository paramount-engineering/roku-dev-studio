/**
 * Tool Requests sanitizer (design section 6). Everything an agent writes into a tool request ends up
 * in a PUBLIC GitHub issue, so this is the gate between the MCP bridge and the on-disk queue: it runs
 * before storage, again on every user edit, on import, and over stored records when the Settings
 * window lists them (`recheckStoredRequest` → `sanitizer_flags`).
 *
 * Order per text field: normalize (NFKC, strip every invisible/format/control code point, collapse
 * whitespace) → length limit (`invalid_field`: reject, never truncate — the agent must shorten) →
 * pattern rejection (`rejected_sensitive`: URLs/hostnames, IPs, MACs, emails, long hex/base64/
 * identifier tokens, file paths/names, code-like text incl. markup tags) → known-context check (names
 * RDS knows belong to this session). Pattern checks run over several evasion variants of the text
 * (all whitespace removed, spaces around `.`/`:`/`/`/`@`/`-` removed, " dot " / `[.]` restored,
 * percent-decoded twice) so "example . com" or "evil%252Ecom" cannot slip through.
 *
 * `<placeholder>` tokens are the agent's redaction tool and pass through untouched (the issue builder
 * escapes them so they render literally).
 *
 * Errors name the field and the reason (section 6 style) and never echo a matched known-context
 * value — agents cannot read the known-context list, even through error messages.
 */
import {
  TOOL_REQUEST_NAME_PATTERN,
  TOOL_REQUEST_CATEGORIES,
  TOOL_REQUEST_EFFICIENCY_IMPACTS,
  TOOL_REQUEST_IMPACTS,
  TOOL_REQUEST_INPUT_TYPES,
  TOOL_REQUEST_LIMITS,
  type SanitizeFailure,
  type ToolRequestCategory,
  type ToolRequestEfficiencyImpact,
  type ToolRequestFields,
  type ToolRequestImpact,
  type ToolRequestInputType,
  type ToolRequestProposedInput,
  type ToolRequestRecord
} from '../../shared/tool-requests-types';

export type SanitizeContext = { knownContext: ReadonlyArray<string>; knownToolNames: ReadonlyArray<string> };

type SanitizeOk = { ok: true; fields: ToolRequestFields; reported_model: string | null };
type SanitizeFail = { ok: false; error: SanitizeFailure };

/** `v` when it is one of `allowed`, else `fallback` — the one enum narrowing for stored and fetched data. */
export const oneOf = <T extends string, F>(v: unknown, allowed: ReadonlyArray<T>, fallback: F): T | F =>
  typeof v === 'string' && (allowed as ReadonlyArray<string>).includes(v) ? (v as T) : fallback;

/** The one plain-object guard every tool-requests module uses (store, service, ipc). */
export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

// ─── Normalization ──────────────────────────────────────────────────────────────────────────────

/**
 * Default-ignorable and invisible code points, by Unicode category rather than by list: controls
 * (Cc — ordinary whitespace excluded, the collapse below handles it), format characters (Cf: soft
 * hyphen, zero-width chars, bidi controls, word joiners, BOM, TAG characters), private use (Co),
 * unassigned (Cn), plus the combining grapheme joiner and every variation selector.
 */
const STRIP_RE = /(?!\s)[\p{Cc}\p{Cf}\p{Co}\p{Cn}͏︀-️\u{E0100}-\u{E01EF}]/gu;

/** NFKC (fullwidth `．` → `.`, ligatures, compatibility forms), drop invisible/control characters,
 *  collapse every whitespace run (incl. newlines) to one space, trim. */
export function normalizeText(raw: string): string {
  return raw.normalize('NFKC').replace(STRIP_RE, '').replace(/\s+/g, ' ').trim();
}

const PLACEHOLDER_RE = /<[a-zA-Z_][a-zA-Z0-9_ -]{0,30}>/g;
/** MCP tool names are snake_case; also the shape of `proposed_name` / `proposed_inputs[].name`. */
export const TOOL_NAME_RE = new RegExp(TOOL_REQUEST_NAME_PATTERN);

// ─── Sensitive-pattern detection ────────────────────────────────────────────────────────────────

type Sensitive = { what: string; hint: string };

/** Any `scheme://` (http, hxxp, rtmp, rtsp, s3, ecp, file, …) or `www.`. */
const URL_SCHEME_RE = /\b[a-z][a-z0-9+.-]{1,15}\s*:\s*\/\s*\/|\bwww\s*\./i;
/** `//host.tld/path` with no scheme. */
const PROTOCOL_RELATIVE_RE = /(?:^|[\s("'])\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+/i;
/** Original TLD list — safe on every evasion variant (none of these is a common English word). The
 *  lookahead excludes `Co-located`-style sentence collisions that survive whitespace removal. */
const SAFE_TLDS = 'com|net|org|io|dev|tv|app|info|biz|xyz|edu|gov|cloud|ai|local|lan|uk';
/** ccTLDs / gTLDs that double as English words or abbreviations (`in`, `it`, `me`, `live`, …): checked
 *  on the text as written only, where "e.g. in the task" keeps its space and cannot read as `e.g.in`. */
const WORDY_TLDS = 'co|us|de|fr|jp|ca|au|in|br|me|tech|live|video|stream|link|site|online|ly|gl|to|cc|eu|es|it|nl|se|no|ch|ru|cn|kr|mx|ar|pl|ro|pt|ua|int|mil';
const hostnameRe = (tlds: string): RegExp => new RegExp(`(?:^|[^A-Za-z0-9.-])(?:[a-z0-9-]+\\.)+(?:${tlds})(?![A-Za-z0-9-])`, 'i');
const HOSTNAME_RE = hostnameRe(SAFE_TLDS);
const HOSTNAME_EXT_RE = hostnameRe(`${SAFE_TLDS}|${WORDY_TLDS}`);
/** Three or more dotted labels of ≥ 2 chars ending in an alphabetic label read as a hostname whatever
 *  the TLD (api.partner.example). Single-char labels break the chain, so `e.g.the` / `1.2.3.beta` pass.
 *  Checked on the text as written only (plus " dot " restored): the space-joining variants would turn
 *  "the parent. etc. in" or "open. closed. pending." into one dotted "name". */
const MULTI_LABEL_HOST_RE = /(?:^|[^A-Za-z0-9.-])[a-z0-9-]{2,}(?:\.[a-z0-9-]{2,})+\.[a-z]{2,}(?![A-Za-z0-9-])/i;
const IPV4_RE = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/;
/** `aa:bb:cc:dd:ee:ff` (also `-`, `.`, space separated) and Cisco `aabb.ccdd.eeff`. */
const MAC_RE = /\b(?:[0-9a-f]{2}[\s:.-]){5}[0-9a-f]{2}\b|\b[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}\b/i;
/** Bare 12 hex (`001122334455`): text as written only — squashed prose joins into hex runs ("…H00AE123456fa…");
 *  hyphen context excluded so a UUID's last group is named by UUID_RE instead. */
const BARE_MAC_RE = /(?<![0-9a-f-])[0-9a-f]{12}(?![0-9a-f-])/i;
const EMAIL_RE = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[a-z]{2,}/iu;
const LONG_HEX_RE = /\b[0-9a-f]{16,}\b/i;
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const BASE64_RUN_RE = /[A-Za-z0-9+/]{20,}={0,2}/g;
const POSIX_PATH_RE = /(?:^|[\s("'])~?\/{1,2}(?:[\w.-]+\/)*[\w.-]+/;
const WINDOWS_PATH_RE = /\b[A-Za-z]:\\[^\s]+|\\\\[\w.-]+\\/;
const ROKU_VOLUME_RE = /\b(?:pkg|tmp|cachefs|common|libpkg|ext\d):\//i;
const PROJECT_FILE_RE =
  /\b[\w-]+(?:\.[\w-]+)*\.(?:brs|xml|json|zip|png|jpe?g|js|ts|md|pkg|bs|m3u8|mpd|vtt|srt|mp4|mkv|gif|webp|svg|css|html|ya?ml|csv|txt|plist|py|sh)\b/i;
const RELATIVE_PATH_RE = /\b[\w.-]+\/[\w.-]+\/[\w.-]+\b/g;
/** `end sub` / `end function`; `end if|for|while` closing a block (followed by end or punctuation, so
 *  "in the end if it fails" is prose); a declaration/call `function name(` / `sub name(` /
 *  `function(`; SceneGraph/BrightScript idioms. */
const CODE_KEYWORD_RE =
  /\b(?:end\s+(?:sub|function)|end\s+(?:if|for|while)\s*(?:$|[.,;:!?)])|(?:function|sub)(?:\s+[A-Za-z_]\w*)?\(|m\.(?:top|global)\b|observeField|callFunc|createObject|roSGNode)/i;
/** Markup left after placeholder removal: `<img`, `</summary>`, `<!--`, `<?xml`. */
const TAG_LIKE_RE = /<\/?[a-zA-Z!?]/;
/** Digits followed by a token count or data size ("12k tokens", "40 KB", "2 MB"). */
const DIGITS_WITH_UNITS_RE = /\d[\d,.]*\s*(?:[kmg]\s*)?(?:tokens?|tok|kib|mib|gib|kb|mb|gb|bytes?|b)\b/i;

const URL_HINT: Sensitive = { what: 'a URL or hostname', hint: 'Describe it generically (use <endpoint> or <host>).' };
const IP_HINT: Sensitive = { what: 'an IP address', hint: 'Use <host> instead.' };
const MAC_HINT: Sensitive = { what: 'a MAC address', hint: 'Remove it.' };
const EMAIL_HINT: Sensitive = { what: 'an email address', hint: 'Remove it.' };
const ID_HINT: Sensitive = { what: 'a long hex or base64-like string (possible token or id)', hint: 'Use <id> instead.' };
const PATH_HINT: Sensitive = { what: 'a file path or file name', hint: 'Describe it generically (use <file>).' };
const CODE_HINT: Sensitive = { what: 'code-like text (backticks, braces, markup tags, or function/sub keywords)', hint: 'Describe the capability in plain words.' };
const KNOWN_HINT: Sensitive = { what: 'a name from the current session (an app, device, serial, or host)', hint: 'Replace it with a placeholder such as <app> or <host>.' };
const UNITS_HINT: Sensitive = { what: 'a token count or data size', hint: 'Describe the saving qualitatively.' };

function percentDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text.replace(/%([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  }
}

/**
 * The text plus its evasion variants: `defanged` = `[.]`/`(dot)`/" dot " restored to `.`; `joined` =
 * spaces around `.`/`:`/`/`/`@`/`-` removed (a dot joins only when lowercase/digit follows, so "the
 * app. Co-located" stays a sentence); `all` = those two, the whitespace-removed form, and each of
 * them percent-decoded once and twice.
 */
function evasionVariants(text: string): { all: string[]; defanged: string; joined: string } {
  const defanged = text.replace(/\s*(?:\[\.\]|\(\.\)|\[dot\]|\(dot\))\s*|\s+dot\s+/gi, '.');
  const joined = defanged.replace(/\s*\.\s*(?=[a-z0-9])/g, '.').replace(/\s*([:/@-])\s*/g, '$1');
  const base = [defanged, defanged.replace(/\s+/g, ''), joined];
  const out = new Set<string>(base);
  for (const v of base) {
    if (!v.includes('%')) continue;
    const once = percentDecode(v);
    out.add(once);
    if (once.includes('%')) out.add(percentDecode(once));
  }
  return { all: [...out], defanged, joined };
}

/** "deadbeef deadbeef deadbeef" → one run, so a long hex id split by spaces still trips LONG_HEX_RE;
 *  prose only joins when every piece is ≥ 4 hex-only chars ("dead feed added" → 13, under the limit). */
const joinHexWords = (text: string): string => text.replace(/\b[0-9a-f]{4,}(?:\s+[0-9a-f]{4,}\b)+/gi, (m) => m.replace(/\s+/g, ''));

function looksBase64(text: string): boolean {
  for (const run of text.match(BASE64_RUN_RE) ?? []) {
    const body = run.replace(/=+$/, '');
    if (body.length < 20) continue;
    if (run.endsWith('=')) return true;
    const digits = (body.match(/\d/g) ?? []).length;
    if (digits >= 2 && /[A-Z]/.test(body) && /[a-z]/.test(body)) return true;
  }
  return false;
}

/** Any ≥ 20-char run of [A-Za-z0-9+/_-] mixing digits and letters: API keys, base64url, serial-ish ids. */
function looksLikeIdentifierToken(text: string): boolean {
  return text.split(/[^A-Za-z0-9+/_-]+/).some((tok) => tok.length >= 20 && /\d/.test(tok) && /[A-Za-z]/.test(tok));
}

function looksIpv6(text: string): boolean {
  for (const c of text.match(/[0-9a-f:]{2,}/gi) ?? []) {
    const colons = (c.match(/:/g) ?? []).length;
    if (colons < 2 || !/[0-9a-f]/i.test(c)) continue;
    if (!c.split(':').every((g) => g.length <= 4)) continue;
    // "12:30:45" is a time; 3+ colons, a hex letter or "::" is an address.
    if (colons >= 3 || /[a-f]/i.test(c) || c.includes('::')) return true;
  }
  return false;
}

/** Three slash-separated segments where one looks like a code identifier (camelCase, digit, `_`, `-`,
 *  `.`): components/screens/HomeScreen. Word triples (network/debugger/console, Home/Back/Play) pass. */
function looksLikeRelativePath(text: string): boolean {
  for (const m of text.match(RELATIVE_PATH_RE) ?? []) {
    if (m.split('/').some((seg) => /[a-z][A-Z]|[0-9_.-]/.test(seg))) return true;
  }
  return false;
}

/** First sensitive pattern found in `text` (placeholders already removed), or null. */
export function findSensitivePattern(text: string): Sensitive | null {
  const { all, defanged, joined } = evasionVariants(text);
  for (const v of all) {
    if (URL_SCHEME_RE.test(v) || PROTOCOL_RELATIVE_RE.test(v) || HOSTNAME_RE.test(v)) return URL_HINT;
    if (MAC_RE.test(v)) return MAC_HINT;
    if (IPV4_RE.test(v) || looksIpv6(v)) return IP_HINT;
    if (EMAIL_RE.test(v)) return EMAIL_HINT;
  }
  if (HOSTNAME_EXT_RE.test(defanged) || MULTI_LABEL_HOST_RE.test(defanged)) return URL_HINT;
  if (BARE_MAC_RE.test(text)) return MAC_HINT;
  const hexJoined = joinHexWords(text);
  if (LONG_HEX_RE.test(hexJoined) || UUID_RE.test(hexJoined) || looksBase64(text) || looksLikeIdentifierToken(text)) return ID_HINT;
  if (
    POSIX_PATH_RE.test(text) ||
    WINDOWS_PATH_RE.test(text) ||
    ROKU_VOLUME_RE.test(text) ||
    ROKU_VOLUME_RE.test(joined) ||
    PROJECT_FILE_RE.test(text) ||
    looksLikeRelativePath(text)
  ) {
    return PATH_HINT;
  }
  if (/[`{}]/.test(text) || CODE_KEYWORD_RE.test(text) || TAG_LIKE_RE.test(text)) return CODE_HINT;
  return null;
}

const squash = (s: string): string => s.toLowerCase().replace(/[\s_-]+/g, '');
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Case-insensitive match against the session's known names. Multi-word entries ("Pluto TV", "Acme
 * Streaming Internal App") match as a substring, also with spacing/underscores/hyphens ignored on both
 * sides ("PlutoTV", "pluto_tv"). Entries shorter than 4 chars are ignored; single-word entries must
 * match a whole word, so a device called "Max" or a channel called "Plex" never rejects "maximum" or
 * "complex".
 */
export function matchesKnownContext(text: string, knownContext: ReadonlyArray<string>): boolean {
  const lower = text.toLowerCase();
  const squashed = squash(text);
  for (const raw of knownContext) {
    if (typeof raw !== 'string') continue;
    const entry = normalizeText(raw).toLowerCase();
    if (entry.length < 4) continue;
    if (/\s/.test(entry)) {
      if (lower.includes(entry) || squashed.includes(squash(entry))) return true;
    } else if (new RegExp(`(?:^|[^a-z0-9])${escapeRe(entry)}(?![a-z0-9])`).test(lower)) {
      return true;
    }
  }
  return false;
}

// ─── Field checks ───────────────────────────────────────────────────────────────────────────────

type Collector = { errors: SanitizeFailure[]; firstOnly: boolean; done: boolean };

function fail(c: Collector, code: SanitizeFailure['code'], field: string, reason: string): void {
  if (c.done) return;
  c.errors.push({ code, field, reason });
  if (c.firstOnly) c.done = true;
}

const sensitiveReason = (field: string, s: Sensitive): string => `${field} contains ${s.what}. ${s.hint}`;

/** Normalize + validate one free-text value. Returns the clean string, or null after recording the error. */
function checkText(
  c: Collector,
  field: string,
  value: unknown,
  limit: number,
  ctx: SanitizeContext,
  opts: { required: boolean; units?: boolean }
): string | null {
  if (value === undefined || value === null || value === '') {
    if (opts.required) fail(c, 'invalid_field', field, `${field} is required.`);
    return null;
  }
  if (typeof value !== 'string') {
    fail(c, 'invalid_field', field, `${field} must be a string.`);
    return null;
  }
  const text = normalizeText(value);
  if (!text) {
    if (opts.required) fail(c, 'invalid_field', field, `${field} is required.`);
    return null;
  }
  if (text.length > limit) {
    fail(c, 'invalid_field', field, `${field} is longer than ${limit} characters. Shorten it.`);
    return null;
  }
  const bare = text.replace(PLACEHOLDER_RE, 'X');
  const sensitive = findSensitivePattern(bare);
  if (sensitive) {
    fail(c, 'rejected_sensitive', field, sensitiveReason(field, sensitive));
    return null;
  }
  if (matchesKnownContext(bare, ctx.knownContext)) {
    fail(c, 'rejected_sensitive', field, sensitiveReason(field, KNOWN_HINT));
    return null;
  }
  if (opts.units && DIGITS_WITH_UNITS_RE.test(bare)) {
    fail(c, 'rejected_sensitive', field, sensitiveReason(field, UNITS_HINT));
    return null;
  }
  return text;
}

function checkEnum<T extends string>(c: Collector, field: string, value: unknown, allowed: ReadonlyArray<T>): T | null {
  if (typeof value === 'string' && (allowed as ReadonlyArray<string>).includes(value)) return value as T;
  fail(c, 'invalid_field', field, `${field} must be one of: ${allowed.join(', ')}.`);
  return null;
}

/** snake_case, within `limit`, and not an address/identifier in disguise (`ip_192_168_1_20`, `tok_deadbeef…`). */
function checkName(c: Collector, field: string, value: unknown, limit: number): string | null {
  if (typeof value !== 'string' || !normalizeText(value)) {
    fail(c, 'invalid_field', field, `${field} is required.`);
    return null;
  }
  const name = normalizeText(value);
  if (!TOOL_NAME_RE.test(name) || name.length > limit) {
    fail(c, 'invalid_field', field, `${field} must be snake_case (${TOOL_REQUEST_NAME_PATTERN}) and at most ${limit} characters.`);
    return null;
  }
  if (/[0-9a-f]{12,}/i.test(name) || /(?:\d+_){2,}\d+/.test(name)) {
    fail(c, 'rejected_sensitive', field, `${field} looks like it embeds an address or identifier. Use a generic name.`);
    return null;
  }
  return name;
}

function collect(input: Record<string, unknown>, ctx: SanitizeContext, firstOnly: boolean): { c: Collector; fields: ToolRequestFields; reported_model: string | null } {
  const c: Collector = { errors: [], firstOnly, done: false };
  const L = TOOL_REQUEST_LIMITS;

  const proposed_name = checkName(c, 'proposed_name', input.proposed_name, L.proposedName);
  if (proposed_name && matchesKnownContext(proposed_name, ctx.knownContext)) {
    fail(c, 'rejected_sensitive', 'proposed_name', sensitiveReason('proposed_name', KNOWN_HINT));
  }
  const summary = checkText(c, 'summary', input.summary, L.summary, ctx, { required: true });
  const problem = checkText(c, 'problem', input.problem, L.problem, ctx, { required: true });

  // Entries are published verbatim as "- <name>", so the shape check comes first and does not depend
  // on having a live tool list; the membership check applies whenever one is available.
  const existing_tools_considered: string[] = [];
  const tools = input.existing_tools_considered ?? [];
  if (!Array.isArray(tools)) {
    fail(c, 'invalid_field', 'existing_tools_considered', 'existing_tools_considered must be an array of tool names.');
  } else if (tools.length > L.existingToolsConsidered) {
    fail(c, 'invalid_field', 'existing_tools_considered', `existing_tools_considered may list at most ${L.existingToolsConsidered} tools.`);
  } else {
    for (const t of tools) {
      const name = typeof t === 'string' ? normalizeText(t) : '';
      if (!name || !TOOL_NAME_RE.test(name) || name.length > L.proposedName) {
        fail(c, 'invalid_field', 'existing_tools_considered', 'existing_tools_considered entries must be snake_case tool names. Use exact names from the tool list.');
        break;
      }
      if (ctx.knownToolNames.length && !ctx.knownToolNames.includes(name)) {
        fail(c, 'invalid_field', 'existing_tools_considered', 'existing_tools_considered includes an unknown tool name. Use exact names from the tool list.');
        break;
      }
      if (matchesKnownContext(name, ctx.knownContext)) {
        fail(c, 'rejected_sensitive', 'existing_tools_considered', sensitiveReason('existing_tools_considered', KNOWN_HINT));
        break;
      }
      if (!existing_tools_considered.includes(name)) existing_tools_considered.push(name);
    }
  }

  const why_insufficient = checkText(c, 'why_insufficient', input.why_insufficient, L.whyInsufficient, ctx, { required: true });
  const workaround_used = checkText(c, 'workaround_used', input.workaround_used, L.workaroundUsed, ctx, { required: false });

  const proposed_inputs: ToolRequestProposedInput[] = [];
  const inputs = input.proposed_inputs ?? [];
  if (!Array.isArray(inputs)) {
    fail(c, 'invalid_field', 'proposed_inputs', 'proposed_inputs must be an array.');
  } else if (inputs.length > L.proposedInputs) {
    fail(c, 'invalid_field', 'proposed_inputs', `proposed_inputs may have at most ${L.proposedInputs} entries.`);
  } else {
    inputs.forEach((entry, i) => {
      const f = `proposed_inputs[${i}]`;
      if (!isPlainObject(entry)) {
        fail(c, 'invalid_field', f, `${f} must be an object with name, type, required and description.`);
        return;
      }
      const name = checkName(c, `${f}.name`, entry.name, L.inputName);
      const type = checkEnum<ToolRequestInputType>(c, `${f}.type`, entry.type, TOOL_REQUEST_INPUT_TYPES);
      let required = false;
      if (entry.required !== undefined && entry.required !== null) {
        if (typeof entry.required !== 'boolean') fail(c, 'invalid_field', `${f}.required`, `${f}.required must be true or false.`);
        else required = entry.required;
      }
      const description = checkText(c, `${f}.description`, entry.description, L.inputDescription, ctx, { required: true });
      if (name && type && description) proposed_inputs.push({ name, type, required, description });
    });
  }

  const expected_output = checkText(c, 'expected_output', input.expected_output, L.expectedOutput, ctx, { required: true });
  const example_call = checkText(c, 'example_call', input.example_call, L.exampleCall, ctx, { required: true });
  const category = checkEnum<ToolRequestCategory>(c, 'category', input.category, TOOL_REQUEST_CATEGORIES);
  const impact = checkEnum<ToolRequestImpact>(c, 'impact', input.impact, TOOL_REQUEST_IMPACTS);
  const efficiency_impact =
    input.efficiency_impact === undefined || input.efficiency_impact === null
      ? 'none'
      : checkEnum<ToolRequestEfficiencyImpact>(c, 'efficiency_impact', input.efficiency_impact, TOOL_REQUEST_EFFICIENCY_IMPACTS);
  const efficiency_note = checkText(c, 'efficiency_note', input.efficiency_note, L.efficiencyNote, ctx, { required: false, units: true });

  const model = sanitizeReportedModel(input.reported_model, ctx);
  if (!model.ok) fail(c, model.error.code, model.error.field, model.error.reason);

  return {
    c,
    fields: {
      proposed_name: proposed_name ?? '',
      summary: summary ?? '',
      problem: problem ?? '',
      existing_tools_considered,
      why_insufficient: why_insufficient ?? '',
      workaround_used,
      proposed_inputs,
      expected_output: expected_output ?? '',
      example_call: example_call ?? '',
      category: category ?? 'other',
      impact: impact ?? 'nice_to_have',
      efficiency_impact: efficiency_impact ?? 'none',
      efficiency_note
    },
    reported_model: model.ok ? model.value : null
  };
}

// ─── Public API ─────────────────────────────────────────────────────────────────────────────────

/**
 * Validate + sanitize a raw `request_tool` input (or an edit/import payload). Returns the first
 * failure only — the agent fixes one field at a time and retries. Unknown keys are dropped.
 */
export function sanitizeToolRequestInput(input: Record<string, unknown>, ctx: SanitizeContext): SanitizeOk | SanitizeFail {
  if (!isPlainObject(input)) return { ok: false, error: { code: 'invalid_field', field: 'input', reason: 'input must be an object.' } };
  const { c, fields, reported_model } = collect(input, ctx, true);
  if (c.errors.length) return { ok: false, error: c.errors[0] };
  return { ok: true, fields, reported_model };
}

/** `add_tool_request_context` note: one line, same rules as every other text field. */
export function sanitizeContextNote(note: unknown, ctx: SanitizeContext): { ok: true; note: string } | { ok: false; error: SanitizeFailure } {
  const c: Collector = { errors: [], firstOnly: true, done: false };
  const text = checkText(c, 'note', note, TOOL_REQUEST_LIMITS.contextNote, ctx, { required: true });
  if (c.errors.length || text === null) return { ok: false, error: c.errors[0] };
  return { ok: true, note: text };
}

/** Optional self-reported model name: absent/empty → null, otherwise sanitized like other text. */
export function sanitizeReportedModel(value: unknown, ctx: SanitizeContext): { ok: true; value: string | null } | { ok: false; error: SanitizeFailure } {
  const c: Collector = { errors: [], firstOnly: true, done: false };
  const text = checkText(c, 'reported_model', value, TOOL_REQUEST_LIMITS.reportedModel, ctx, { required: false });
  if (c.errors.length) return { ok: false, error: c.errors[0] };
  return { ok: true, value: text };
}

/** The agent-authored fields of a stored record, as a sanitizer input. */
export function fieldsOfRecord(record: ToolRequestRecord): Record<string, unknown> {
  return {
    proposed_name: record.proposed_name,
    summary: record.summary,
    problem: record.problem,
    existing_tools_considered: record.existing_tools_considered,
    why_insufficient: record.why_insufficient,
    workaround_used: record.workaround_used,
    proposed_inputs: record.proposed_inputs,
    expected_output: record.expected_output,
    example_call: record.example_call,
    category: record.category,
    impact: record.impact,
    efficiency_impact: record.efficiency_impact,
    efficiency_note: record.efficiency_note,
    reported_model: record.reported_model
  };
}

/**
 * Re-run the (possibly stricter, post-update) sanitizer over a stored record and return EVERY
 * failing field, so the Settings window can flag them for the user to fix (section 13.3).
 */
export function recheckStoredRequest(record: ToolRequestRecord, ctx: SanitizeContext): Array<{ field: string; reason: string }> {
  const { c } = collect(fieldsOfRecord(record), ctx, false);
  const flags = c.errors.map(({ field, reason }) => ({ field, reason }));
  record.extra_context.forEach((entry, i) => {
    const r = sanitizeContextNote(entry.note, ctx);
    if (!r.ok) flags.push({ field: `extra_context[${i}].note`, reason: r.error.reason });
  });
  return flags;
}
