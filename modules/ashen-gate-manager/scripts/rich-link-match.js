/**
 * Rich-text link comparison (Manager 0.106.1), shared by Sync (sync.js) and the import planner (core.js).
 * The package carries [[AGREF:ID|Label]] markers and <td data-ag-ref="relation">Name</td> cells; the world holds the
 * @UUID[...]{label} (or @AGRef[ID]{label}) links an import turned them into, and the stored baseline holds that linked text.
 * The pair is equal when the text between the markers is identical and every link points at the document that has the
 * marker's id (known from this world's documents). A link to anything else is a real change.
 * A ref cell (only checked when `cellIds` = Map relation -> Set of target ids is given, from the record's typed refs) matches a
 * link to one of those targets with the cell's label, or the plain label when the target could not be linked.
 */
const MARKER_RE = /\[\[AGREF:([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+)(?:\|([^\]\r\n]{1,160}))?\]\]/g;
// 0.68.0: an import may also write @AGRef[<id>]{label} (Actors, handout journals); its id is the marker's id directly.
const LINK_RE = /@UUID\[([^\]]+)\]\{([^}]*)\}|@AGRef\[([^\]]+)\]\{([^}]*)\}/y;
const CELL_RE = /<([a-z][a-z0-9]*)\b[^>]*\bdata-ag-ref="([A-Za-z0-9_]+)"[^>]*>([^<@]{1,500}?)(?=<\/\1>)/g;
const linkLabel = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/[{}\[\]]/g, '');
const sameLabel = (a, b) => a === b || htmlForm(a) === htmlForm(b);
const stripBraces = text => String(text).replace(/[{}\[\]]/g, '');

/**
 * 0.71.5: Foundry stores the same HTML with its quotes written another way (a package's `&#x27;` comes back as `'`). Text that differs only
 * in how an apostrophe or quote is written is the same text. Rich text only; never writes.
 */
export const quoteForm = text => String(text).replace(/&#x0*27;|&#0*39;|&apos;/gi, "'").replace(/&#x0*22;|&#0*34;|&quot;/gi, '"');
/**
 * The text as a browser stores it: every entity decoded the way the HTML parser does and written back out (`&middot;` and `·`, `&#x27;`
 * and `'` read the same). Foundry cleans a document's HTML this way when it is saved, so the world holds the cleaned form. Without a DOM
 * (the Node test suite) it falls back to the quote form alone. Parsing into a template is inert: nothing runs.
 */
export function htmlForm(text) {
  const doc = globalThis.document;
  if (typeof text !== 'string' || !doc?.createElement) return quoteForm(text);
  try { const t = doc.createElement('template'); t.innerHTML = text; return t.innerHTML; } catch { return quoteForm(text); }
}
export const hasLinkable = (text, cellIds) => typeof text === 'string' && (text.includes('[[AGREF:') || (Boolean(cellIds) && text.includes('data-ag-ref')));

export function richTextMatches(live, incoming, idOfUuid = new Map(), cellIds = null) {
  if (typeof live !== 'string' || typeof incoming !== 'string' || !hasLinkable(incoming, cellIds)) return false;
  const tokens = [];
  for (const m of incoming.matchAll(MARKER_RE)) tokens.push({at: m.index, end: m.index + m[0].length, id: m[1], label: m[2]});
  if (cellIds) for (const m of incoming.matchAll(CELL_RE)) {
    const at = m.index + m[0].length - m[3].length;
    tokens.push({at, end: m.index + m[0].length, relation: m[2], label: m[3].trim(), inner: m[3]});
  }
  tokens.sort((x, y) => x.at - y.at);
  let pos = 0, last = 0;
  for (const t of tokens) {
    if (t.at < last) return false;
    const lit = incoming.slice(last, t.at);
    if (live.slice(pos, pos + lit.length) !== lit) return false;
    pos += lit.length; last = t.end;
    LINK_RE.lastIndex = pos;
    const link = LINK_RE.exec(live);
    if (t.relation !== undefined) {
      if (!link) { if (live.slice(pos, pos + t.inner.length) !== t.inner) return false; pos += t.inner.length; continue; }
      const linkedId = link[3] ?? idOfUuid.get(link[1]), shown = link[3] ? link[4] : link[2];
      if (!cellIds.get(t.relation)?.has(linkedId)) return false;
      if (!sameLabel(shown, linkLabel(t.label)) && !sameLabel(shown, stripBraces(t.label))) return false;
      pos = LINK_RE.lastIndex; continue;
    }
    if (!link) return false;
    const linkedId = link[3] ?? idOfUuid.get(link[1]), shown = link[3] ? link[4] : link[2];
    if (linkedId !== t.id) return false;
    if (t.label && t.label !== t.id && !sameLabel(shown, linkLabel(t.label))) return false;
    pos = LINK_RE.lastIndex;
  }
  return live.slice(pos) === incoming.slice(last);
}
