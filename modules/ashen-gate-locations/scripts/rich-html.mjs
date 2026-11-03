/**
 * Codex rich text (0.55.0): the one place that decides which HTML a player's card may draw.
 *
 * Before 0.55.0 lore and item descriptions went through a sanitizer that kept 14 tags and removed EVERY attribute, so an item description lost its
 * tables, spans, styled blocks, links, images and heading levels as soon as it was copied into a Thing (and `@UUID[...]` / `[[/roll]]` enrichers
 * were never run). Now:
 *  - sanitizeRich() keeps a whitelist of formatting tags and a few safe attributes (class tokens, links, images, table spans, text-align), removes
 *    scripts, event handlers, other styles, GM-only secret blocks and anything unknown, and closes every tag it opens so a card can never swallow the
 *    markup after it;
 *  - enrichRich() / enrichIn() run Foundry's TextEditor.enrichHTML (secrets off) on the sanitized HTML on the viewer's own client when it exists, and fall
 *    back to the sanitized HTML when it does not.
 * No Foundry globals at import time; every function is safe to call in tests.
 */
import {esc, text} from './model.mjs';

const TAGS = new Set(['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'ins', 'mark', 'small', 'sub', 'sup', 'code', 'pre', 'kbd', 'abbr', 'cite', 'q',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'blockquote', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col', 'figure', 'figcaption',
  'span', 'div', 'section', 'aside', 'article', 'a', 'img']);
const VOID = new Set(['br', 'hr', 'img', 'col']);
const SECRET_CLASS = new Set(['secret', 'gm-only', 'gm-secret', 'gmonly']);
const BLOCKS = 'section|div|aside|article';
const DANGEROUS = /<(script|style|iframe|object|embed|template|noscript|svg|math|textarea|select|title|head|frameset|applet)\b[\s\S]*?<\/\1\s*>/gi;
const TAG_RE = /<!--[\s\S]*?-->|<\/?[a-zA-Z](?:[^>"']|"[^"]*"|'[^']*')*>/g;
const ATTR_RE = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

const NAMED = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', tab: '\t', newline: '\n', lpar: '(', rpar: ')', sol: '/', num: '#'};
/** An attribute value as the browser would read it: numeric and a few named entities decoded (so `&#106;avascript:` cannot hide a scheme). */
const decode = v => String(v ?? '').replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));?/gi, (m, hex, dec, name) => {
  if (hex || dec) { const n = hex ? parseInt(hex, 16) : Number(dec); try { return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''; } catch { return ''; } }
  return NAMED[String(name).toLowerCase()] ?? m;
});
const squash = v => v.replace(/[\u0000-\u0020\u007f-\u009f\u00ad\u200b-\u200f\u2028\u2029\u2060\ufeff]/g, '').toLowerCase();
/** A link or image address a player's client may follow: http(s) or a relative path. Never javascript:, data:, vbscript:, file: or a protocol-relative //host. '' when refused. */
export function safeUrl(value, {allowHash = true} = {}) {
  const v = decode(value).trim();
  if (!v || v.length > 2000 || /[<>"`]/.test(v)) return '';
  const s = squash(v);
  if (/^https?:\/\/[^/]/.test(s)) return v;
  if (/^[a-z][a-z0-9+.-]*:/.test(s) || s.startsWith('//') || s.startsWith('\\\\')) return '';
  if (!allowHash && s.startsWith('#')) return '';
  return v;
}

const classOf = v => {
  const out = [];
  for (const t of decode(v).split(/\s+/)) if (/^[A-Za-z][A-Za-z0-9_-]{0,40}$/.test(t) && !SECRET_CLASS.has(t.toLowerCase()) && out.length < 8 && !out.includes(t)) out.push(t);
  return out;
};
const isSecretOpen = tag => {
  const m = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*))/i.exec(tag);
  return !!m && decode(m[1] ?? m[2] ?? m[3] ?? '').split(/\s+/).some(t => SECRET_CLASS.has(t.toLowerCase()));
};
/**
 * Removes every GM-only block (a section, div, aside or article whose class is `secret` (Foundry's rich text editor writes `<section class="secret">`),
 * `gm-only`, `gm-secret` or `gmonly`), content included, nesting-safe. An unclosed block loses everything after it.
 */
export function stripSecretBlocks(html) {
  const src = String(html ?? '');
  if (!new RegExp(`<(?:${BLOCKS})\\b`, 'i').test(src)) return src;
  const tag = new RegExp(`<(\\/?)(?:${BLOCKS})\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, 'gi');
  let out = '', last = 0, depth = 0, m;
  while ((m = tag.exec(src))) {
    const closing = !!m[1];
    if (!depth) {
      if (!closing && isSecretOpen(m[0])) { out += src.slice(last, m.index); depth = 1; }
    } else {
      depth += closing ? -1 : 1;
      if (!depth) last = tag.lastIndex;
    }
  }
  return depth ? out : out + src.slice(last);
}

const digits = (v, max) => { const n = /^\d{1,3}$/.test(String(v).trim()) ? Number(v) : NaN; return Number.isInteger(n) && n >= 0 && n <= max ? String(n) : ''; };
const textAlign = v => { const m = /(?:^|;)\s*text-align\s*:\s*(left|right|center|justify)\s*(?:!important)?\s*(?:;|$)/i.exec(decode(v)); return m ? m[1].toLowerCase() : ''; };

/** The attributes a tag keeps, as a string starting with a space (or ''). */
function keepAttrs(name, raw) {
  const got = {};
  for (const m of raw.matchAll(ATTR_RE)) { const k = m[1].toLowerCase(); if (!(k in got)) got[k] = m[2] ?? m[3] ?? m[4] ?? ''; }
  const out = [];
  const add = (k, v) => { if (v !== '' && v !== undefined) out.push(` ${k}="${esc(v)}"`); };
  const cls = classOf(got.class ?? '');
  if (cls.length) add('class', cls.join(' '));
  const align = textAlign(got.style ?? '') || (['th', 'td', 'p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(name) && /^(left|right|center)$/i.test(got.align ?? '') ? got.align.toLowerCase() : '');
  if (align) add('style', `text-align: ${align}`);
  if (got.title) add('title', decode(got.title).slice(0, 200));
  switch (name) {
    case 'a': {
      const href = got.href !== undefined ? safeUrl(got.href) : '';
      if (href) { add('href', href); if (/^https?:/i.test(href)) { add('target', '_blank'); add('rel', 'noopener noreferrer'); } }
      // Foundry's own content links (`<a class="content-link" data-uuid="Item.x">`) keep working; Foundry checks the viewer's permission when one is clicked.
      for (const k of ['data-uuid', 'data-link', 'data-type', 'data-id', 'data-pack']) if (k in got && cls.includes('content-link')) {
        const v = decode(got[k]).trim();
        if (k === 'data-link') out.push(' data-link'); else if (/^[A-Za-z0-9._-]{1,300}$/.test(v)) add(k, v);
      }
      if (!out.some(a => a.startsWith(' href=') || a.startsWith(' data-uuid='))) return null;      // an anchor that goes nowhere is just its text
      break;
    }
    case 'img': {
      const src = got.src !== undefined ? safeUrl(got.src, {allowHash: false}) : '';
      if (!src) return null;
      add('src', src); add('alt', decode(got.alt ?? '').slice(0, 300)); if (got.alt === undefined || got.alt === '') out.push(' alt=""');
      add('width', digits(got.width ?? '', 999)); add('height', digits(got.height ?? '', 999)); out.push(' loading="lazy"');
      break;
    }
    case 'th': case 'td': add('colspan', digits(got.colspan ?? '', 50)); add('rowspan', digits(got.rowspan ?? '', 50));
      if (/^(row|col|rowgroup|colgroup)$/i.test(got.scope ?? '')) add('scope', got.scope.toLowerCase()); break;
    case 'col': case 'colgroup': add('span', digits(got.span ?? '', 50)); break;
    case 'ol': add('start', digits(got.start ?? '', 999)); break;
    default: break;
  }
  return out.join('');
}

/**
 * HTML a player's client may draw. Plain text (no tags) becomes paragraphs. HTML keeps the whitelisted tags with their safe attributes only;
 * everything else is removed (scripts and their content, event handlers, other styles, unknown tags, secret blocks). Every opened tag is closed.
 * Applied when the GM saves, when a Thing is published, when a view is read and again when a card is drawn.
 */
export function sanitizeRich(input, {max = 60000} = {}) {
  const src = stripSecretBlocks(text(input, max));
  if (!src.trim()) return '';
  if (!src.includes('<')) return src.trim().split(/\n{2,}/).map(p => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');
  const cleaned = src.replace(DANGEROUS, '');
  const stack = [];
  let out = '', last = 0, m;
  const plain = chunk => chunk.replace(/</g, '&lt;');
  TAG_RE.lastIndex = 0;
  while ((m = TAG_RE.exec(cleaned))) {
    out += plain(cleaned.slice(last, m.index)); last = TAG_RE.lastIndex;
    const t = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)([\s\S]*?)\/?>$/.exec(m[0]);
    if (!t) continue;                                                       // a comment
    const closing = !!t[1], name = t[2].toLowerCase();
    if (!TAGS.has(name)) continue;
    if (closing) {
      if (VOID.has(name)) continue;
      const at = stack.lastIndexOf(name);
      if (at < 0) continue;
      while (stack.length > at) out += `</${stack.pop()}>`;
      continue;
    }
    const attrs = keepAttrs(name, t[3]);
    if (attrs === null) continue;                                           // an image without a safe address
    out += `<${name}${attrs}>`;
    if (!VOID.has(name)) stack.push(name);
  }
  out += plain(cleaned.slice(last));
  while (stack.length) out += `</${stack.pop()}>`;
  return out.trim();
}

// ---------- enrichment (the viewer's own client) ----------
/** Foundry's text enricher, or null. V14 keeps it at foundry.applications.ux.TextEditor.implementation; older cores had a global TextEditor. */
export function textEditorOf(g = globalThis) {
  // 0.55.1: lazy, so the deprecated global is only touched when the namespaced class is missing (reading it logs a V14 deprecation warning).
  const ok = c => typeof c?.enrichHTML === 'function';
  const ns = g.foundry?.applications?.ux?.TextEditor;
  if (ok(ns?.implementation)) return ns.implementation;
  if (ok(ns)) return ns;
  try { const old = g.TextEditor; return ok(old) ? old : null; } catch { return null; }
}
/**
 * The sanitized HTML run through Foundry's enrichHTML with secrets off, so `@UUID[...]{label}` content links, `[[/roll]]` rolls and styled blocks render.
 * Without an enricher, or when it fails, the sanitized HTML is returned unchanged. Never throws.
 */
export async function enrichRich(html, {g = globalThis, relativeTo} = {}) {
  const safe = sanitizeRich(html);
  const te = textEditorOf(g);
  if (!safe || !te) return safe;
  try {
    const out = await te.enrichHTML(safe, {secrets: false, documents: true, links: true, rolls: true, embeds: false, async: true, ...(relativeTo ? {relativeTo} : {})});
    return typeof out === 'string' && out ? out : safe;
  } catch { return safe; }
}
/**
 * After a render: every `[data-rich]` element under root already holds the sanitized HTML (so a card reads fine at once); this re-sanitizes what it holds,
 * enriches it and swaps the result in. Resolves the number of elements changed. Never throws.
 */
export async function enrichIn(root, {g = globalThis} = {}) {
  let n = 0;
  try {
    for (const el of [...(root?.querySelectorAll?.('[data-rich]') ?? [])]) {
      if (el.dataset?.richDone === '1') continue;
      if (el.dataset) el.dataset.richDone = '1';
      const before = el.innerHTML, out = await enrichRich(before, {g});
      if (out !== before && el.isConnected !== false) { el.innerHTML = out; n++; }
    }
  } catch { /* the sanitized card stays */ }
  return n;
}
