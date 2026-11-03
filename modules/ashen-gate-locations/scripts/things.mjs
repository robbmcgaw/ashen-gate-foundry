/**
 * Codex > Things (0.52.0): pure model. No Foundry globals, no storage, no UI.
 * A Thing is a Codex entry that wraps any item (a world Item, an item held by an Actor, a compendium Item) or stands alone as a lore card.
 * The GM's record (`THING-*` id, draft content, state, audience, `published` snapshot) lives in the GM Data Journal's `things` flag.
 * Players only ever read `thingView()`: the published snapshot under an opaque `key`, delivered by a Journal page whose ownership Foundry enforces.
 */
import {PIN_KEY, text, line, bool, safePath, safeUuid, esc, newPinKey, clone} from './model.mjs';

export const THINGS_CONTRACT = 'ag-codex-things/1';
export const THING_ID = /^THING-[A-Z0-9]{4,24}$/;
export const THING_STATES = Object.freeze(['hidden', 'revealed']);
export const THING_STATE_LABELS = Object.freeze({hidden: 'Hidden', revealed: 'Revealed'});
export const THING_SCHEMA = 'ag-codex-thing/1';
export const DEFAULT_THING_IMG = 'icons/svg/item-bag.svg';
export const UNTITLED_THING = 'Untitled thing';
const PLAYER_ID = /^[A-Za-z0-9]{1,64}$/;

/** Who may see a Thing: everyone, or the listed player user ids (one player is a list of one). */
export function normalizeThingAudience(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const mode = r.mode === 'selected' ? 'selected' : 'everyone';
  const userIds = [...new Set((Array.isArray(r.userIds) ? r.userIds : []).filter(u => PLAYER_ID.test(u ?? '')))].slice(0, 100);
  return {mode, userIds};
}

// ---------- lore text ----------
const ALLOWED = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'ul', 'ol', 'li', 'h2', 'h3', 'h4', 'blockquote', 'hr']);
const VOID = new Set(['br', 'hr']);
/**
 * Lore the player's client may draw. Plain text becomes paragraphs; HTML keeps only a few formatting tags with every attribute removed
 * (no links, images, scripts, styles or event handlers). Applied when the GM publishes and again when a card is drawn.
 */
export function sanitizeLore(input) {
  const src = text(input, 20000);
  if (!src.trim()) return '';
  if (!src.includes('<')) {
    return src.trim().split(/\n{2,}/).map(p => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');
  }
  const cleaned = src.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe|object|embed|template)\b[\s\S]*?<\/\1\s*>/gi, '');
  return cleaned.split(/(<[^>]*>)/).map(token => {
    const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>$/.exec(token);
    if (m) {
      const name = m[2].toLowerCase();
      if (!ALLOWED.has(name)) return '';
      return VOID.has(name) ? (m[1] ? '' : `<${name}>`) : `<${m[1]}${name}>`;
    }
    return token.startsWith('<') && token.endsWith('>') ? '' : token.replace(/</g, '&lt;');
  }).join('').trim();
}
/** An item's description as a starting point for lore: GM-only secret blocks removed, then sanitized. */
export function itemDescriptionLore(item) {
  const html = item?.system?.description?.value ?? item?.system?.description ?? '';
  const noSecrets = String(typeof html === 'string' ? html : '').replace(/<section\b[^>]*\bclass="[^"]*\bsecret\b[^"]*"[^>]*>[\s\S]*?<\/section\s*>/gi, '');
  return sanitizeLore(noSecrets);
}

// ---------- records ----------
const sameContent = (a, b) => !!a && !!b && ['name', 'img', 'group', 'lore', 'itemUuid'].every(k => (a[k] ?? '') === (b[k] ?? ''));
function normalizePublished(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {name: line(raw.name, 120) || UNTITLED_THING, img: safePath(raw.img), group: line(raw.group, 60), lore: sanitizeLore(raw.lore), itemUuid: safeUuid(raw.itemUuid)};
}
/** One stored/imported record as a complete Thing. Unknown fields are dropped. */
export function normalizeThing(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    id: THING_ID.test(r.id ?? '') ? r.id : '',
    key: PIN_KEY.test(r.key ?? '') ? r.key : '',
    name: line(r.name, 120), img: safePath(r.img), group: line(r.group, 60), lore: text(r.lore, 20000),
    itemUuid: safeUuid(r.itemUuid), showLink: bool(r.showLink, true),
    state: THING_STATES.includes(r.state) ? r.state : 'hidden',
    audience: normalizeThingAudience(r.audience),
    published: normalizePublished(r.published)
  };
}
export function newThingId(taken = []) {
  const used = new Set(taken);
  for (let i = 0; i < 50; i++) {
    const id = `THING-${Array.from({length: 8}, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('')}`;
    if (!used.has(id)) return id;
  }
  throw new Error('Could not make a Thing id.');
}
export const newThing = (data = {}, taken = []) => normalizeThing({...data, id: newThingId(taken), key: newPinKey(), state: 'hidden', audience: undefined, published: null});

/** What players would see after Publish: the draft content (sanitized). The link is left out when the GM turned "Let players open the item" off. */
export function publishable(raw) {
  const t = normalizeThing(raw);
  return {name: t.name || UNTITLED_THING, img: t.img, group: t.group, lore: sanitizeLore(t.lore), itemUuid: t.showLink ? t.itemUuid : ''};
}
/** Saved edits players do not see yet (only meaningful for a Revealed Thing). */
export function hasUnpublishedChanges(raw) {
  const t = normalizeThing(raw);
  return t.state !== 'hidden' && !sameContent(publishable(t), t.published);
}
export const inThingAudience = (t, userId) => t.audience?.mode !== 'selected' || (t.audience.userIds ?? []).includes(userId);

/**
 * The player-safe view: the published snapshot and the opaque key, nothing else. No LOC/THING id, no draft lore, no state, no audience.
 * null while the Thing is Hidden or has never been published.
 */
export function thingView(raw) {
  const t = normalizeThing(raw);
  if (t.state !== 'revealed' || !t.published || !t.key) return null;
  const p = t.published;
  return {key: t.key, name: p.name, img: p.img, group: p.group, lore: sanitizeLore(p.lore), itemUuid: p.itemUuid};
}
/** Defence for a client: whatever a page flag says, a player holds only these fields. */
export function cleanView(v) {
  if (!v || typeof v !== 'object' || !PIN_KEY.test(v.key ?? '')) return null;
  return {key: v.key, name: line(v.name, 120) || UNTITLED_THING, img: safePath(v.img), group: line(v.group, 60), lore: sanitizeLore(v.lore), itemUuid: safeUuid(v.itemUuid)};
}
/** The Journal page body for a view (readable in Foundry's own journal too). */
export function viewHtml(view) {
  if (!view) return '';
  return `<h2>${esc(view.name)}</h2>${view.lore || ''}`;
}

// ---------- the Open Item gate ----------
/**
 * Can this user open the linked item in Foundry? Resolves the uuid safely on the live document: the GM always; a player only if
 * `testUserPermission(user, 'LIMITED')` is true (an index entry of a compendium falls back to the pack being visible).
 * A missing, deleted or forbidden item gives false, so the lore card stays readable without a button. Never throws.
 * deps: {fromUuidSync, packs}
 */
export function itemAccess(uuid, user, {fromUuidSync = globalThis.fromUuidSync, packs = globalThis.game?.packs} = {}) {
  if (!uuid || !user) return false;
  try {
    const doc = fromUuidSync?.(uuid);
    if (!doc) return false;
    if (user.isGM) return true;
    if (typeof doc.testUserPermission === 'function') return doc.testUserPermission(user, 'LIMITED') === true;
    const pack = /^Compendium\.([^.]+\.[^.]+)\./.exec(uuid);
    return !!(pack && packs?.get?.(pack[1])?.visible);
  } catch { return false; }
}

// ---------- GM list helpers ----------
export const groupLabel = g => g || 'Other things';
export function filterThings(list, {query = '', group = '', state = ''} = {}) {
  const q = String(query).trim().toLowerCase();
  return list.filter(t => (!q || [t.name, t.group].some(s => String(s ?? '').toLowerCase().includes(q)))
    && (!group || (group === '__none' ? !t.group : t.group === group)) && (!state || t.state === state));
}
/** [{key, label, items}] with named groups A-Z, then the ungrouped ones. Items sorted by name. */
export function groupThings(list, {allLabel = 'Things'} = {}) {
  const by = new Map();
  for (const t of [...list].sort((a, b) => String(a.name).localeCompare(String(b.name)))) {
    const k = t.group || '';
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(t);
  }
  const named = [...by.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b));
  const keys = by.has('') ? [...named, ''] : named;
  return keys.map(k => ({key: k, label: k || (named.length ? groupLabel('') : allLabel), items: by.get(k)}));
}
export const foldKey = group => { const slug = String(group || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); return group && slug ? `things:g-${slug}` : 'things:other'; };

// ---------- export / import ----------
/** The GM content of each Thing for a backup. Play state (audience, published copy, key) is not exported; `state` is informational. */
export const exportThings = list => list.map(raw => {
  const t = normalizeThing(raw);
  return {schema: THING_SCHEMA, id: t.id, name: t.name, img: t.img, group: t.group, lore: t.lore, itemUuid: t.itemUuid, showLink: t.showLink, state: t.state};
});
/**
 * Things from an export. Ids already in the world are skipped (user edits win). New ones arrive Hidden, for everyone, with nothing
 * published and a fresh key. An item link is kept as written (uuids belong to the world they came from).
 */
export function importThings(records, existing = []) {
  const taken = new Set(existing.map(t => t.id));
  const created = [], skipped = [];
  for (const [i, rec] of (Array.isArray(records) ? records : []).entries()) {
    if (!rec || typeof rec !== 'object') { skipped.push({id: `things[${i}]`, reason: 'Not a Thing record.'}); continue; }
    if (!THING_ID.test(rec.id ?? '')) { skipped.push({id: String(rec.id ?? `things[${i}]`), reason: 'The id must look like THING-NAME.'}); continue; }
    if (taken.has(rec.id)) { skipped.push({id: rec.id, reason: 'Already in the Codex.'}); continue; }
    taken.add(rec.id);
    created.push(normalizeThing({...clone(rec), key: newPinKey(), state: 'hidden', audience: undefined, published: null}));
  }
  return {created, skipped};
}
