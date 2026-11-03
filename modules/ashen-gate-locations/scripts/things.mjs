/**
 * Codex > Things (0.52.0): pure model. No Foundry globals, no storage, no UI.
 * A Thing is a Codex entry that wraps any item (a world Item, an item held by an Actor, a compendium Item) or stands alone as a lore card.
 * The GM's record (`THING-*` id, draft content, state, audience, `published` snapshot) lives in the GM Data Journal's `things` flag.
 * Players only ever read `thingView()`: the published snapshot under an opaque `key`, delivered by a Journal page whose ownership Foundry enforces.
 */
import {PIN_KEY, text, line, bool, safePath, safeUuid, esc, newPinKey, clone} from './model.mjs';
import {sanitizeRich, stripSecretBlocks} from './rich-html.mjs';
import {TAB_ID, FOLDER_ID, NAME_MAX, MAX_DEPTH, placementOf} from './things-layout.mjs';

export const THINGS_CONTRACT = 'ag-codex-things/1';
export const THING_ID = /^THING-[A-Z0-9]{4,24}$/;
export const THING_STATES = Object.freeze(['hidden', 'unidentified', 'revealed']);
export const THING_STATE_LABELS = Object.freeze({hidden: 'Hidden', unidentified: 'Unidentified', revealed: 'Revealed'});
/** World default for an Unidentified Thing's label (GM Setup), used when the Thing has no label of its own. */
export const DEFAULT_UNIDENTIFIED_THING_LABEL = 'Unknown thing';
/** What players see of a Revealed Thing, field by field. `link` is the Open Item button and is stored as `showLink` (0.52.0 data). The name is always shown. */
export const THING_SHOW_FIELDS = Object.freeze(['img', 'group', 'lore', 'itemDescription']);
export const THING_SHOW_DEFAULTS = Object.freeze({img: true, group: true, lore: true, itemDescription: false});
export const UNIDENTIFIED_THING_IMG = 'icons/svg/mystery-man.svg';
export const THING_SCHEMA = 'ag-codex-thing/1';
export const DEFAULT_THING_IMG = 'icons/svg/item-bag.svg';
export const UNTITLED_THING = 'Untitled thing';
const PLAYER_ID = /^[A-Za-z0-9]{1,64}$/;
const LORE_MAX = 60000;

/** Who may see a Thing: everyone, or the listed player user ids (one player is a list of one). */
export function normalizeThingAudience(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const mode = r.mode === 'selected' ? 'selected' : 'everyone';
  const userIds = [...new Set((Array.isArray(r.userIds) ? r.userIds : []).filter(u => PLAYER_ID.test(u ?? '')))].slice(0, 100);
  const out = {mode, userIds};
  // 0.54.0, GM-only: with 'selected', everyone else sees an unidentified companion card instead of nothing (as Locations' `othersUnidentified`).
  // Written only while on, so every Thing saved before 0.54.0 reads exactly as it did.
  if (mode === 'selected' && r.othersUnidentified === true) out.othersUnidentified = true;
  return out;
}

// ---------- lore text ----------
// 0.55.0: one rich sanitizer for lore, teasers and item descriptions (rich-html.mjs). It keeps the formatting an item description carries (headings, tables,
// styled blocks, links, images, text alignment) and still removes scripts, event handlers, secret blocks and unknown markup.
export {stripSecretBlocks};
/** Lore as the editor should show it: plain text (no tags) becomes paragraphs, HTML is sanitized. Display only: nothing is saved until the GM saves. */
export const loreForEditor = lore => sanitizeLore(lore);
/** Lore as stored by Save Changes: HTML is sanitized (secret blocks, scripts, event handlers removed); plain text without tags is kept as typed. */
export const loreForSave = lore => { const src = text(lore, LORE_MAX); return src.includes('<') ? sanitizeLore(src) : src; };
/**
 * Lore the player's client may draw. Plain text becomes paragraphs; HTML keeps formatting tags and safe attributes (see rich-html.mjs).
 * Applied when the GM publishes and again when a card is drawn.
 */
export const sanitizeLore = input => sanitizeRich(input, {max: LORE_MAX});
/** An item's description as a starting point for lore: GM-only secret blocks removed, then sanitized. */
export function itemDescriptionLore(item) {
  const html = item?.system?.description?.value ?? item?.system?.description ?? '';
  return sanitizeLore(typeof html === 'string' ? html : '');
}

// ---------- records ----------
const PENDING = Symbol('item description resolved at publish');
/** 0.55.0: where a published Thing sits for players (tab name, folder names, an opaque order key) and when it was last published. Kept out of "unpublished changes": placement follows the GM's layout by itself. */
const PLACE_KEYS = ['tab', 'folderPath', 'sortKey', 'at'];
function placeBits(raw) {
  const o = {};
  if (typeof raw.tab === 'string' && line(raw.tab, NAME_MAX)) o.tab = line(raw.tab, NAME_MAX);
  if (Array.isArray(raw.folderPath)) { const p = raw.folderPath.map(x => line(x, NAME_MAX)).filter(Boolean).slice(0, MAX_DEPTH); if (p.length) o.folderPath = p; }
  if (typeof raw.sortKey === 'string' && /^[0-9.]{1,60}$/.test(raw.sortKey)) o.sortKey = raw.sortKey;
  if (Number.isFinite(raw.at) && raw.at > 0) o.at = Math.floor(raw.at);
  return o;
}
/** 0.54.0: the unidentified copy for the players outside a chosen audience: only the label and teaser, nothing of the real Thing. */
function normalizeOthers(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {label: line(raw.label, 80), teaser: text(raw.teaser, 2000)};
}
/** Two snapshots show players the same thing. The item description text is not compared (it is read from the item when published). */
function sameContent(a, b) {
  if (!a || !b) return false;
  const flat = p => JSON.stringify(Object.keys(p).filter(k => !PLACE_KEYS.includes(k)).sort().map(k => [k, k === 'itemDescription' ? 1 : p[k]]));
  return flat(a) === flat(b);
}
/**
 * A stored snapshot. Keys are kept exactly as published: a field the GM did not show is absent (never blanked). 0.52.0 snapshots (name, img,
 * group, lore and maybe itemUuid) read unchanged. An unidentified snapshot holds only the label and teaser.
 */
function normalizePublished(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.unidentified === true) return {unidentified: true, label: line(raw.label, 80), teaser: text(raw.teaser, 2000)};
  const out = {name: line(raw.name, 120) || UNTITLED_THING};
  if ('img' in raw) out.img = safePath(raw.img);
  if ('group' in raw) out.group = line(raw.group, 60);
  if ('lore' in raw) out.lore = sanitizeLore(raw.lore);
  if ('itemDescription' in raw) out.itemDescription = sanitizeLore(raw.itemDescription);
  const uuid = safeUuid(raw.itemUuid);
  if (uuid) out.itemUuid = uuid;
  return Object.assign(out, placeBits(raw));
}
/** What players see of a Revealed Thing: one switch per field. Missing means the 0.52.0 behaviour (image, group and lore shown, item description not). */
export function normalizeThingShow(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const f of THING_SHOW_FIELDS) out[f] = bool(r[f], THING_SHOW_DEFAULTS[f]);
  return out;
}
/** One stored/imported record as a complete Thing. Unknown fields are dropped. */
export function normalizeThing(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const key = PIN_KEY.test(r.key ?? '') ? r.key : '';
  const audience = normalizeThingAudience(r.audience), others = audience.othersUnidentified === true;
  return {
    id: THING_ID.test(r.id ?? '') ? r.id : '',
    key,
    name: line(r.name, 120), img: safePath(r.img), group: line(r.group, 60), lore: text(r.lore, LORE_MAX),
    itemUuid: safeUuid(r.itemUuid), showLink: bool(r.showLink, true), show: normalizeThingShow(r.show),
    unidentifiedLabel: line(r.unidentifiedLabel, 80), teaser: text(r.teaser, 2000),
    state: THING_STATES.includes(r.state) ? r.state : 'hidden',
    audience,
    published: normalizePublished(r.published),
    // 0.55.0, GM-only: where the Thing sits (folder, tab, GM order) and when it was added and last saved. Written only when set, so older records read unchanged.
    ...(FOLDER_ID.test(r.folderId ?? '') ? {folderId: r.folderId} : {}), ...(TAB_ID.test(r.tabId ?? '') ? {tabId: r.tabId} : {}),
    ...(Number.isFinite(r.order) && r.order !== 0 ? {order: Math.max(-1e6, Math.min(1e6, Math.floor(r.order)))} : {}),
    ...(Number.isFinite(r.addedAt) && r.addedAt > 0 ? {addedAt: Math.floor(r.addedAt)} : {}), ...(Number.isFinite(r.updatedAt) && r.updatedAt > 0 ? {updatedAt: Math.floor(r.updatedAt)} : {}),
    ...(r.organized === true ? {organized: true} : {}),
    // 0.54.0, GM-only play state of "Everyone else sees it as unidentified": the opaque key of the companion page (never the Thing's key) and the
    // label and teaser published for it. Present only while the option is on; a Thing without it is byte-for-byte what 0.53.0 stored.
    ...(others ? {companionKey: PIN_KEY.test(r.companionKey ?? '') && r.companionKey !== key ? r.companionKey : newPinKey(), othersPublished: normalizeOthers(r.othersPublished)} : {})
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
export const newThing = (data = {}, taken = [], now = Date.now()) => normalizeThing({...data, id: newThingId(taken), key: newPinKey(), state: 'hidden', audience: undefined, published: null, addedAt: data.addedAt || now, updatedAt: now});

/**
 * What players would see after Publish for the Thing's current state. Revealed: the name, plus only the fields the GM chose to show (a field not shown is
 * absent). The item description is read from the item at publish time: pass it as `itemDescription` (a string; '' when the item cannot be read); without it a
 * placeholder stands in, which is enough to compare. Unidentified: the label and teaser only. Hidden: null.
 */
export function publishable(raw, {itemDescription = PENDING, place = null, at = 0} = {}) {
  const t = normalizeThing(raw);
  if (t.state === 'hidden') return null;
  if (t.state === 'unidentified') return {unidentified: true, label: t.unidentifiedLabel, teaser: t.teaser};
  const out = {name: t.name || UNTITLED_THING};
  if (t.show.img) out.img = t.img;
  if (t.show.group) out.group = t.group;
  if (t.show.lore) out.lore = sanitizeLore(t.lore);
  if (t.show.itemDescription && t.itemUuid) out.itemDescription = itemDescription === PENDING ? '' : sanitizeLore(itemDescription);
  if (t.showLink && t.itemUuid) out.itemUuid = t.itemUuid;
  // 0.55.0: this Thing's own tab and folder names (only while "Folder" is shown), never the layout.
  if (place && t.show.group) Object.assign(out, placeBits({tab: place.tab, folderPath: place.folderPath, sortKey: place.sortKey}));
  if (at) out.at = Math.floor(at);
  return out;
}
/**
 * 0.54.0: what the players OUTSIDE a chosen audience would see after Publish: {label, teaser} (the Thing's own unidentified label and teaser), or null when the
 * option is off or the Thing is Hidden. Never the name, image, group, lore or item. `from` lets a caller use the already published label and teaser instead of the saved draft.
 */
export function publishableOthers(raw, {from = null} = {}) {
  const t = normalizeThing(raw);
  if (t.state === 'hidden' || t.audience.mode !== 'selected' || t.audience.othersUnidentified !== true) return null;
  return {label: line(from?.label ?? t.unidentifiedLabel, 80), teaser: text(from?.teaser ?? t.teaser, 2000)};
}
/** Saved edits players do not see yet (only meaningful for a Thing that is not Hidden). */
export function hasUnpublishedChanges(raw) {
  const t = normalizeThing(raw);
  if (t.state === 'hidden') return false;
  if (!sameContent(publishable(t), t.published)) return true;
  const want = publishableOthers(t);
  return !!want && JSON.stringify(want) !== JSON.stringify(t.othersPublished);
}
/** 0.54.0: does this Thing have a companion (an unidentified card for the players NOT in its chosen audience)? Chosen players, the option on, not Hidden, and published for them. */
export const companionActive = t => !!t && t.audience?.mode === 'selected' && t.audience.othersUnidentified === true && t.state !== 'hidden'
  && !!t.othersPublished && PIN_KEY.test(t.companionKey ?? '');
export const inThingAudience = (t, userId) => t.audience?.mode !== 'selected' || (t.audience.userIds ?? []).includes(userId);

/**
 * The player-safe view: the published snapshot and the opaque key, nothing else. No LOC/THING id, no draft lore, no state, no audience. Only the fields
 * the GM showed are present. An Unidentified Thing gives {key, unidentified: true, name: label, teaser?}: no real name, image, group, lore or item link.
 * null while the Thing is Hidden or has never been published. `label` is the world default for an Unidentified Thing without its own label.
 */
export function thingView(raw, {label = ''} = {}) {
  const t = normalizeThing(raw);
  if (t.state === 'hidden' || !t.published || !t.key) return null;
  const p = t.published;
  if (t.state === 'unidentified') {
    if (!p.unidentified) return null;
    const view = {key: t.key, unidentified: true, name: p.label || line(label, 80) || DEFAULT_UNIDENTIFIED_THING_LABEL};
    if (p.teaser) view.teaser = p.teaser;
    return view;
  }
  if (p.unidentified) return null;
  const view = {key: t.key, name: p.name};
  for (const k of ['img', 'group', 'lore', 'itemDescription', 'itemUuid', ...PLACE_KEYS]) if (k in p) view[k] = k === 'lore' || k === 'itemDescription' ? sanitizeLore(p[k]) : p[k];
  return view;
}
/**
 * 0.54.0: the player-safe view of a Thing's companion, the one card the players outside the audience read: {key: <companion key>, unidentified: true, name: label, teaser?}.
 * Only the opaque companion key, the label (the Thing's own, else the world default) and the teaser: never the real name, key, id, image, group, lore, item or uuid.
 */
export function companionView(raw, {label = ''} = {}) {
  const t = normalizeThing(raw);
  if (!companionActive(t)) return null;
  const view = {key: t.companionKey, unidentified: true, name: t.othersPublished.label || line(label, 80) || DEFAULT_UNIDENTIFIED_THING_LABEL};
  if (t.othersPublished.teaser) view.teaser = t.othersPublished.teaser;
  return view;
}
/** Defence for a client: whatever a page flag says, a player holds only these fields (and only those present). */
export function cleanView(v) {
  if (!v || typeof v !== 'object' || !PIN_KEY.test(v.key ?? '')) return null;
  if (v.unidentified === true) {
    const out = {key: v.key, unidentified: true, name: line(v.name, 80) || DEFAULT_UNIDENTIFIED_THING_LABEL};
    if (text(v.teaser, 2000)) out.teaser = text(v.teaser, 2000);
    return out;
  }
  const out = {key: v.key, name: line(v.name, 120) || UNTITLED_THING};
  if ('img' in v) out.img = safePath(v.img);
  if ('group' in v) out.group = line(v.group, 60);
  if ('lore' in v) out.lore = sanitizeLore(v.lore);
  if ('itemDescription' in v) out.itemDescription = sanitizeLore(v.itemDescription);
  if ('itemUuid' in v) { const u = safeUuid(v.itemUuid); if (u) out.itemUuid = u; }
  return Object.assign(out, placeBits(v));
}
/** The Journal page body for a view (readable in Foundry's own journal too). */
export function viewHtml(view) {
  if (!view) return '';
  if (view.unidentified) return `<h2>${esc(view.name)}</h2>${view.teaser ? sanitizeLore(view.teaser) : ''}`;
  return `<h2>${esc(view.name)}</h2>${view.lore || ''}${view.itemDescription ? `<h3>Item</h3>${view.itemDescription}` : ''}`;
}

/** Why an item cannot become a second Thing. */
export const duplicateItemMessage = name => `That item is already in the Codex as "${name}". Open that Thing to edit it.`;

/**
 * Adds an item to the Codex through `things` (api.things) and tells the GM what happened. An item that is already a Thing is refused with the reason, and
 * `open(existingId)` shows that Thing. Used by the item sheet's "Add to Codex" menu. Resolves {added: record} | {existing: {id, name}}; other errors are thrown.
 * io: {notify: {info(text), warn(text)}, open(id)}
 */
export async function addItemWithNotice(things, uuid, {notify, open} = {}) {
  try {
    const added = await things.addFromItem(uuid);
    notify?.info?.(`Added ${added.name} to the Codex. It is hidden until you reveal it on the Things tab.`);
    return {added};
  } catch (err) {
    if (!err?.existingId) throw err;
    notify?.warn?.(err.message);
    try { await open?.(err.existingId); } catch { /* the message already says which Thing */ }
    return {existing: err.existing ?? {id: err.existingId, name: ''}};
  }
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
/**
 * The GM content of each Thing for a backup. Play state (audience, published copy, key) is not exported; `state` is informational.
 * 0.53.0 adds the optional keys `show`, `unidentifiedLabel` and `teaser` to the same `ag-codex-thing/1` records: older readers ignore them, and files
 * from 0.52.0 (without them) import with the 0.52.0 behaviour.
 */
export const exportThings = (list, layout = null) => list.map(raw => {
  const t = normalizeThing(raw);
  // 0.55.0: optional `folder` (names, top down) and `tab` (name) when the Thing has a place; older readers ignore them.
  const p = layout ? placementOf(layout, t) : null;
  return {schema: THING_SCHEMA, id: t.id, name: t.name, img: t.img, group: t.group, lore: t.lore, itemUuid: t.itemUuid, showLink: t.showLink, show: {...t.show},
    unidentifiedLabel: t.unidentifiedLabel, teaser: t.teaser, state: t.state, ...(p?.folderPath.length ? {folder: p.folderPath} : {}), ...(p?.tab ? {tab: p.tab} : {})};
});
/**
 * Things from an export. Ids already in the world are skipped (user edits win). New ones arrive Hidden, for everyone, with nothing
 * published and a fresh key. An item link is kept as written (uuids belong to the world they came from).
 */
export function importThings(records, existing = []) {
  const taken = new Set(existing.map(t => t.id));
  const items = new Map(existing.filter(t => t.itemUuid).map(t => [t.itemUuid, t.name]));
  const created = [], skipped = [];
  for (const [i, rec] of (Array.isArray(records) ? records : []).entries()) {
    if (!rec || typeof rec !== 'object') { skipped.push({id: `things[${i}]`, reason: 'Not a Thing record.'}); continue; }
    if (!THING_ID.test(rec.id ?? '')) { skipped.push({id: String(rec.id ?? `things[${i}]`), reason: 'The id must look like THING-NAME.'}); continue; }
    if (taken.has(rec.id)) { skipped.push({id: rec.id, reason: 'Already in the Codex.'}); continue; }
    const uuid = safeUuid(rec.itemUuid);
    if (uuid && items.has(uuid)) { skipped.push({id: rec.id, reason: duplicateItemMessage(items.get(uuid))}); continue; }
    taken.add(rec.id); if (uuid) items.set(uuid, line(rec.name, 120));
    created.push(normalizeThing({...clone(rec), key: newPinKey(), state: 'hidden', audience: undefined, published: null}));
  }
  return {created, skipped};
}
