/**
 * Art export (0.102.0): one GM-only JSON file (`ag-art-export/0.1`) of the portrait and token art the GM linked or set on the
 * world documents Manager imported, so the content pack (and a fresh world) can learn it. READ-ONLY: nothing here writes a document,
 * a flag or a setting. Format: docs/world-backup.md.
 *
 * Why the edits file (`ag-world-edits/0.1`) never carried art: "art is always yours" (art-fields.js). world-edits.js skips every art
 * path when it looks for edits (`if (isArtPath(path)) continue`) and writes each unedited field from the import baseline
 * (`flag.managedFields`), which is stamped with the PACKAGE's art, not the GM's. So the record shows the stock image whatever the
 * world holds. That file's shape is unchanged; this separate file carries the live art.
 *
 * A row exists only when the GM changed something against the record's own stored default (the baseline, or, with no baseline for
 * that field, anything that is not blank or a placeholder icon). An icon Manager picked itself (smart icons) is not the GM's art.
 * Scene tokens are never read, only the Actor's PROTOTYPE token. Player characters are never read.
 */
import {MODULE_ID, isPlainObject, baselineFields} from './core.js';
import {isPlaceholderIcon, managerAssignedIcon} from './smart-icons.js';
import {cleanPath} from './assets.js';

export const ART_SCHEMA = 'ag-art-export/0.1';
export const ART_FILE = 'art.json';
const COLLECTIONS = [['Actor', 'actors'], ['Item', 'items'], ['JournalEntry', 'journal']];
const PC_ACTOR_TYPES = new Set(['character', 'group']);
const asList = c => [...(c?.contents ?? c ?? [])];
const own = (o, k) => Object.prototype.hasOwnProperty.call(o ?? {}, k);
const SECRET_QUERY = /^(key|token|secret|sig|signature|auth|password|apikey|api_key|access_token|x-.*)$/i;

/** A path as stored, trimmed. Forge asset URLs and `%20` are kept; only a secret-looking query parameter is dropped. */
export function normalisePath(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  const q = text.indexOf('?');
  if (q < 0) return text;
  const hash = text.indexOf('#', q);
  const kept = text.slice(q + 1, hash < 0 ? undefined : hash).split('&').filter(p => p && !SECRET_QUERY.test(p.split('=')[0]));
  return text.slice(0, q) + (kept.length ? `?${kept.join('&')}` : '') + (hash < 0 ? '' : text.slice(hash));
}
const samePath = (a, b) => cleanPath(a) === cleanPath(b);
const num = (v, fallback) => Number.isFinite(Number(v)) && v !== null && v !== '' && v !== undefined ? Number(v) : fallback;
const sameNum = (a, b) => Math.abs(a - b) < 1e-9;

/** True when the live path is the GM's own art: differs from the stored default and was not picked by Manager. */
function pathChanged(live, base, hasBase) {
  const l = normalisePath(live);
  if (hasBase) return !samePath(l, base ?? '');
  return Boolean(l) && !isPlaceholderIcon(l);
}

function ringOf(raw) {
  const r = raw?.ring ?? {};
  return {enabled: Boolean(r.enabled), colors: {ring: r.colors?.ring ?? null, background: r.colors?.background ?? null},
    subject: {scale: num(r.subject?.scale, null), texture: r.subject?.texture ? normalisePath(r.subject.texture) : null}, effects: num(r.effects, null)};
}

function rowFor(doc, base, sourceId) {
  const kind = doc.documentName, raw = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const flags = raw.flags?.[MODULE_ID] ?? doc.flags?.[MODULE_ID] ?? {};
  const changed = [];
  const img = normalisePath(raw.img);
  const imgChanged = pathChanged(img, base.img, own(base, 'img')) && !managerAssignedIcon(raw.img, flags);
  if (imgChanged) changed.push('img');
  let token;
  if (kind === 'Actor') {
    const t = raw.prototypeToken ?? {}, tex = t.texture ?? {};
    const live = {src: normalisePath(tex.src), width: num(t.width, 1), height: num(t.height, 1), scale: num(tex.scaleX, 1)};
    const want = {width: num(base['prototypeToken.width'], 1), height: num(base['prototypeToken.height'], 1), scale: num(base['prototypeToken.texture.scaleX'], 1)};
    const diff = [];
    if (pathChanged(live.src, base['prototypeToken.texture.src'], own(base, 'prototypeToken.texture.src'))) diff.push('token.src');
    if (!sameNum(live.width, want.width)) diff.push('token.width');
    if (!sameNum(live.height, want.height)) diff.push('token.height');
    if (!sameNum(live.scale, want.scale)) diff.push('token.scale');
    const ring = ringOf(t);
    const baseRing = {enabled: Boolean(base['prototypeToken.ring.enabled']), 'colors.ring': base['prototypeToken.ring.colors.ring'], 'colors.background': base['prototypeToken.ring.colors.background'],
      'subject.scale': base['prototypeToken.ring.subject.scale'], 'subject.texture': base['prototypeToken.ring.subject.texture'], effects: base['prototypeToken.ring.effects']};
    const liveRing = {'colors.ring': ring.colors.ring, 'colors.background': ring.colors.background, 'subject.scale': ring.subject.scale, 'subject.texture': ring.subject.texture, effects: ring.effects};
    // A ring that is off and was off is not art. A ring that is on is compared only against the fields the record itself stores.
    const ringChanged = ring.enabled !== baseRing.enabled
      || (ring.enabled && Object.entries(liveRing).some(([k, v]) => baseRing[k] !== undefined && JSON.stringify(v) !== JSON.stringify(baseRing[k])));
    if (ringChanged) diff.push('token.ring');
    if (diff.length) {
      changed.push(...diff);
      token = {src: live.src, ...(ringChanged ? {ring} : {}), width: live.width, height: live.height, scale: live.scale};
    }
  }
  if (!changed.length) return null;
  return {id: sourceId, document_type: kind, name: doc.name, img, ...(token ? {token} : {}), prototype: true, changed};
}

/**
 * Builds the file for the world. GM-only (rejected here, not only hidden). Rows are sorted by id then document type; there is no
 * timestamp, so running it twice on an unchanged world gives the same text. Returns the file object.
 */
export function buildArtExport(game) {
  if (!game?.user?.isGM) throw new Error('Only the GM can export art.');
  const rows = [];
  for (const [kind, collection] of COLLECTIONS) {
    for (const doc of asList(game[collection])) {
      const flag = doc.getFlag?.(MODULE_ID, 'source') ?? doc.flags?.[MODULE_ID]?.source;
      if (!flag?.sourceId) continue;
      if (kind === 'Actor' && PC_ACTOR_TYPES.has(doc.type)) continue;
      const base = isPlainObject(flag.managedFields) ? baselineFields(flag.managedFields) : {};
      const row = rowFor(doc, base, flag.sourceId);
      if (row) rows.push(row);
    }
  }
  const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  rows.sort((a, b) => cmp(a.id, b.id) || cmp(a.document_type, b.document_type));
  return {schema: ART_SCHEMA, world: game.world?.id ?? null, rows};
}
