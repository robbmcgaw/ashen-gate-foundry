/**
 * api.things (0.52.0, contract ag-codex-things/1). GM calls read and write full records; a player reads only the published copies the GM
 * revealed to them (what Foundry's page ownership lets this client hold). Every guard lives here, not in the window.
 * 0.53.0: players also need the separate Things switch (`thingsForPlayers()`, default on when the dep is absent); the GM is never affected. Adding an item that
 * is already a Thing is refused with a clear message and the existing Thing's id (error.existingId / error.existing).
 * deps: {isGM(), playerAccessEnabled(), thingsForPlayers?(), things?: {readAll(), writeAll(list), readViews(), resolveItem(uuid) -> Item|null, playerIds?(), user?(), canOpen?(uuid), open?(uuid)}}
 */
import {clone} from './model.mjs';
import {THINGS_CONTRACT, THING_STATES, normalizeThing, normalizeThingAudience, newThing, publishable, publishableOthers, hasUnpublishedChanges, itemDescriptionLore, exportThings, importThings,
  loreForSave, duplicateItemMessage, UNTITLED_THING} from './things.mjs';

export function createThingsApi(deps) {
  const gm = () => deps.isGM() === true;
  const requireGM = () => { if (!gm()) throw new Error('Only the GM can do that.'); };
  const thingsOn = () => (deps.thingsForPlayers ? deps.thingsForPlayers() === true : true);
  const requireAccess = () => {
    if (gm()) return;
    if (!deps.playerAccessEnabled()) throw new Error('The Codex is hidden from players. Ask your GM to enable Player Access.');
    if (!thingsOn()) throw new Error('Things are hidden from players. Ask your GM to enable Players can see Things in GM Setup.');
  };
  const svc = () => { if (!deps.things) throw new Error('Things are unavailable.'); return deps.things; };
  const all = () => svc().readAll();
  const find = (list, ref) => list.find(t => t.id === ref || t.key === ref);
  const findGM = ref => {
    const list = all(), thing = find(list, ref);
    if (!thing) throw new Error('No Thing found with that reference.');
    return {list, thing};
  };
  /** The error for an item that is already a Thing: a clear message plus the existing Thing's id. */
  const duplicateError = existing => Object.assign(new Error(duplicateItemMessage(existing.name)), {code: 'duplicate-item', existingId: existing.id, existing: {id: existing.id, name: existing.name}});
  const thingForItem = (list, uuid, exceptId = '') => (uuid ? list.find(t => t.itemUuid === uuid && t.id !== exceptId) ?? null : null);
  /** The snapshot players get now. The item description is read from the item here, because the pure model has no Foundry. */
  const snapshot = async t => {
    let itemDescription = '';
    if (t.state === 'revealed' && t.show.itemDescription && t.itemUuid) { try { const item = await svc().resolveItem(t.itemUuid); if (item) itemDescription = itemDescriptionLore(item); } catch { itemDescription = ''; } }
    return publishable(t, {itemDescription});
  };
  /** 0.54.0: the label and teaser the players outside a chosen audience see, refreshed whenever the Thing is published (null when the option is off). */
  const refreshOthers = (t, opts) => { const o = publishableOthers(t, opts); if (o) t.othersPublished = o; else delete t.othersPublished; };
  const gmOut = t => ({...clone(t), unpublished: hasUnpublishedChanges(t)});
  const views = () => (deps.things ? svc().readViews() : []);

  const api = {
    contract: THINGS_CONTRACT,
    STATES: [...THING_STATES],
    /** GM: every Thing as a full record (plus `unpublished`). A player: the same as mine(). */
    list() { if (!gm()) return api.mine(); return all().map(gmOut); },
    /** GM: one Thing by THING id or key (null if unknown). A player: one of their own views by key. */
    get(ref) {
      if (!gm()) return api.mine().find(v => v.key === ref) ?? null;
      const t = find(all(), ref);
      return t ? gmOut(t) : null;
    },
    /** Can this user read Things right now? The GM always; a player needs Player Access and the Things switch. Never throws. */
    playersCanSee() { return gm() || (deps.playerAccessEnabled() === true && thingsOn()); },
    /** GM: the Thing that already wraps this item (uuid) as {id, name}, or null. */
    existingForItem(uuid) { requireGM(); const t = thingForItem(all(), uuid); return t ? {id: t.id, name: t.name} : null; },
    /**
     * The Things this user may read: [{key, name, ...only the fields the GM showed (img, group, lore, itemDescription, itemUuid)}]; an Unidentified Thing is
     * {key, unidentified: true, name: label, teaser?}. Never ids, drafts, state or audience. Rejects for a player while Player Access or Things is off.
     */
    mine() { requireAccess(); return clone(views()); },
    /** Saves privately. State, audience, key and the published copy of an existing Thing are kept. A new one starts Hidden, for everyone. */
    async save(data) {
      requireGM();
      const list = all(), old = data?.id ? list.find(t => t.id === data.id) : null;
      let t = normalizeThing(data);
      if (!t.name && !old && !t.itemUuid) throw new Error('A Thing needs a name.');
      if (!t.name) t.name = old?.name || UNTITLED_THING;
      // Only a new link is checked: a 0.52.0 Duplicate may already share an item, and saving such a Thing must keep working.
      const twin = t.itemUuid && t.itemUuid !== old?.itemUuid ? thingForItem(list, t.itemUuid, old?.id ?? '') : null;
      if (twin) throw duplicateError(twin);
      t.lore = loreForSave(t.lore);
      if (old) t = {...t, id: old.id, key: old.key, state: old.state, audience: old.audience, published: old.published,
        ...(old.companionKey ? {companionKey: old.companionKey, othersPublished: old.othersPublished} : {})};   // 0.54.0: play state, kept like the audience
      else t = newThing(t, list.map(x => x.id));
      await svc().writeAll([...list.filter(x => x.id !== t.id), t]);
      return gmOut(t);
    },
    async remove(ref) {
      requireGM();
      const {list, thing} = findGM(ref);
      await svc().writeAll(list.filter(t => t.id !== thing.id));
      return {removed: thing.id};
    },
    /**
     * A Hidden copy under a new name: the same image, group, lore, label, teaser and "what they see" choices, but NOT the item link (an item can be in the Codex
     * only once), so the copy is a lore card. Nothing is published.
     */
    async duplicate(ref) {
      requireGM();
      const {list, thing} = findGM(ref);
      const copy = newThing({...thing, itemUuid: '', name: `${thing.name} (copy)`}, list.map(x => x.id));
      await svc().writeAll([...list, copy]);
      return gmOut(copy);
    },
    /** 'revealed' publishes the saved content now; 'unidentified' publishes only the label and teaser; 'hidden' withdraws it at once. Applies at once. */
    async setState(ref, state) {
      requireGM();
      if (!THING_STATES.includes(state)) throw new Error(`Unknown state "${state}"; use ${THING_STATES.join(' or ')}.`);
      const {list, thing} = findGM(ref);
      thing.state = state;
      if (state !== 'hidden') { thing.published = await snapshot(thing); refreshOthers(thing); }
      await svc().writeAll(list);
      return gmOut(thing);
    },
    /**
     * {mode: 'everyone' | 'selected', userIds?, othersUnidentified?}: 'selected' with one id is a single player. Enforced by page ownership. Applies at once.
     * 0.54.0: `othersUnidentified` (boolean, only has an effect with 'selected', default off): the players who are not chosen read one unidentified card (the Thing's
     * label and teaser) instead of nothing, on its own page with its own opaque key. Never the real name, image, group, lore or item.
     */
    async setAudience(ref, {mode, userIds, othersUnidentified} = {}) {
      requireGM();
      const {list, thing} = findGM(ref);
      if (mode !== undefined && mode !== 'everyone' && mode !== 'selected') throw new Error('Unknown audience; use everyone or selected.');
      if (userIds !== undefined && !Array.isArray(userIds)) throw new TypeError('userIds must be a list of player user ids.');
      const known = deps.things?.playerIds ? new Set(deps.things.playerIds()) : null;
      const unknown = known ? (userIds ?? []).filter(u => !known.has(u) && !thing.audience.userIds.includes(u)) : [];
      if (unknown.length) throw new Error(`Not a player in this world: ${unknown.join(', ')}.`);
      if (othersUnidentified !== undefined && typeof othersUnidentified !== 'boolean') throw new TypeError('othersUnidentified must be true or false.');
      thing.audience = normalizeThingAudience({mode: mode ?? thing.audience.mode, userIds: userIds ?? thing.audience.userIds, othersUnidentified: othersUnidentified ?? thing.audience.othersUnidentified});
      // Turning it on publishes only the label and teaser that players already see (or, when the Thing is not yet Unidentified, the saved ones); off removes the companion.
      if (thing.audience.othersUnidentified === true) {
        thing.companionKey = normalizeThing(thing).companionKey;
        refreshOthers(thing, {from: thing.state === 'unidentified' && thing.published?.unidentified ? thing.published : null});
      } else { delete thing.companionKey; delete thing.othersPublished; }
      await svc().writeAll(list);
      return gmOut(thing);
    },
    /** Shows players the saved content of a Revealed Thing. */
    async publish(ref) {
      requireGM();
      const {list, thing} = findGM(ref);
      if (thing.state === 'hidden') throw new Error(`${thing.name} is hidden. Reveal it first.`);
      thing.published = await snapshot(thing);
      refreshOthers(thing);
      await svc().writeAll(list);
      return gmOut(thing);
    },
    hasUnpublishedChanges(ref) { requireGM(); return hasUnpublishedChanges(findGM(ref).thing); },
    /** Publish for every Revealed Thing with saved edits, in one write. */
    async publishAll() {
      requireGM();
      const list = all(), todo = list.filter(hasUnpublishedChanges);
      for (const t of todo) { t.published = await snapshot(t); refreshOthers(t); }
      if (todo.length) await svc().writeAll(list);
      return {published: todo.length, ids: todo.map(t => t.id)};
    },
    /**
     * Adds a Thing for an Item by uuid (world Item, an item on an Actor, or a compendium Item). opts: {name?, img?, group?, lore?, useDescription?}.
     * Name and image default from the item. Starts Hidden. Resolves the GM record. An item that is already a Thing is refused: the error carries the message and
     * `existingId`.
     */
    async addFromItem(uuid, opts = {}) {
      requireGM();
      const item = await svc().resolveItem(uuid);
      if (!item || item.documentName !== 'Item') throw new Error("That item no longer exists or you can't see it.");
      const taken = thingForItem(all(), item.uuid);
      if (taken) throw duplicateError(taken);
      const lore = opts.lore !== undefined ? String(opts.lore) : opts.useDescription === true ? itemDescriptionLore(item) : '';
      return api.save({name: opts.name || item.name, img: opts.img || item.img || '', group: opts.group ?? '', lore, itemUuid: item.uuid});
    },
    /** GM: the item's description as lore text, secrets removed (nothing is saved). */
    async itemDescription(uuid) {
      requireGM();
      const item = await svc().resolveItem(uuid);
      if (!item) throw new Error("That item no longer exists or you can't see it.");
      return itemDescriptionLore(item);
    },
    /** Can this user open the item behind a view (by key)? false for a missing, deleted or forbidden item; the lore card works either way. */
    canOpenItem(ref) {
      requireAccess();
      const uuid = gm() ? find(all(), ref)?.itemUuid : views().find(v => v.key === ref)?.itemUuid;
      return !!uuid && deps.things?.canOpen?.(uuid) === true;
    },
    async openItem(ref) {
      requireAccess();
      const uuid = gm() ? find(all(), ref)?.itemUuid : views().find(v => v.key === ref)?.itemUuid;
      if (!uuid || deps.things?.canOpen?.(uuid) !== true) throw new Error("You can't open that item.");
      return svc().open(uuid);
    },
    /** GM: the Things as an export block (see README); play state is not exported. */
    exportThings() { requireGM(); return exportThings(all()); },
    /** GM: imports an export block. Existing ids are skipped; new ones arrive Hidden, for everyone, unpublished. */
    async importThings(records) {
      requireGM();
      const list = all(), r = importThings(records, list);
      if (r.created.length) await svc().writeAll([...list, ...r.created]);
      return {created: r.created.map(t => t.id), skipped: r.skipped};
    }
  };
  return Object.freeze(api);
}
