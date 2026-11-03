/**
 * api.things (0.52.0, contract ag-codex-things/1). GM calls read and write full records; a player reads only the published copies the GM
 * revealed to them (what Foundry's page ownership lets this client hold). Every guard lives here, not in the window.
 * deps: {isGM(), playerAccessEnabled(), things?: {readAll(), writeAll(list), readViews(), resolveItem(uuid) -> Item|null, playerIds?(), user?(), canOpen?(uuid), open?(uuid)}}
 */
import {clone} from './model.mjs';
import {THINGS_CONTRACT, THING_STATES, normalizeThing, normalizeThingAudience, newThing, publishable, hasUnpublishedChanges, itemDescriptionLore, exportThings, importThings,
  UNTITLED_THING} from './things.mjs';

export function createThingsApi(deps) {
  const gm = () => deps.isGM() === true;
  const requireGM = () => { if (!gm()) throw new Error('Only the GM can do that.'); };
  const requireAccess = () => { if (!gm() && !deps.playerAccessEnabled()) throw new Error('The Codex is hidden from players. Ask your GM to enable Player Access.'); };
  const svc = () => { if (!deps.things) throw new Error('Things are unavailable.'); return deps.things; };
  const all = () => svc().readAll();
  const find = (list, ref) => list.find(t => t.id === ref || t.key === ref);
  const findGM = ref => {
    const list = all(), thing = find(list, ref);
    if (!thing) throw new Error('No Thing found with that reference.');
    return {list, thing};
  };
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
    /** A player (or the GM, who gets every published copy): the revealed Things this user may read: [{key, name, img, group, lore, itemUuid}]. Never ids, drafts, state or audience. */
    mine() { requireAccess(); return clone(views()); },
    /** Saves privately. State, audience, key and the published copy of an existing Thing are kept. A new one starts Hidden, for everyone. */
    async save(data) {
      requireGM();
      const list = all(), old = data?.id ? list.find(t => t.id === data.id) : null;
      let t = normalizeThing(data);
      if (!t.name && !old && !t.itemUuid) throw new Error('A Thing needs a name.');
      if (!t.name) t.name = old?.name || UNTITLED_THING;
      if (old) t = {...t, id: old.id, key: old.key, state: old.state, audience: old.audience, published: old.published};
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
    /** A Hidden copy under a new name. Link, lore and group are kept; nothing is published. */
    async duplicate(ref) {
      requireGM();
      const {list, thing} = findGM(ref);
      const copy = newThing({...thing, name: `${thing.name} (copy)`}, list.map(x => x.id));
      await svc().writeAll([...list, copy]);
      return gmOut(copy);
    },
    /** 'revealed' publishes the saved content now; 'hidden' withdraws it at once. Applies at once. */
    async setState(ref, state) {
      requireGM();
      if (!THING_STATES.includes(state)) throw new Error(`Unknown state "${state}"; use ${THING_STATES.join(' or ')}.`);
      const {list, thing} = findGM(ref);
      thing.state = state;
      if (state === 'revealed') thing.published = publishable(thing);
      await svc().writeAll(list);
      return gmOut(thing);
    },
    /** {mode: 'everyone' | 'selected', userIds?}: 'selected' with one id is a single player. Enforced by page ownership. Applies at once. */
    async setAudience(ref, {mode, userIds} = {}) {
      requireGM();
      const {list, thing} = findGM(ref);
      if (mode !== undefined && mode !== 'everyone' && mode !== 'selected') throw new Error('Unknown audience; use everyone or selected.');
      if (userIds !== undefined && !Array.isArray(userIds)) throw new TypeError('userIds must be a list of player user ids.');
      const known = deps.things?.playerIds ? new Set(deps.things.playerIds()) : null;
      const unknown = known ? (userIds ?? []).filter(u => !known.has(u) && !thing.audience.userIds.includes(u)) : [];
      if (unknown.length) throw new Error(`Not a player in this world: ${unknown.join(', ')}.`);
      thing.audience = normalizeThingAudience({mode: mode ?? thing.audience.mode, userIds: userIds ?? thing.audience.userIds});
      await svc().writeAll(list);
      return gmOut(thing);
    },
    /** Shows players the saved content of a Revealed Thing. */
    async publish(ref) {
      requireGM();
      const {list, thing} = findGM(ref);
      if (thing.state === 'hidden') throw new Error(`${thing.name} is hidden. Reveal it first.`);
      thing.published = publishable(thing);
      await svc().writeAll(list);
      return gmOut(thing);
    },
    hasUnpublishedChanges(ref) { requireGM(); return hasUnpublishedChanges(findGM(ref).thing); },
    /** Publish for every Revealed Thing with saved edits, in one write. */
    async publishAll() {
      requireGM();
      const list = all(), todo = list.filter(hasUnpublishedChanges);
      for (const t of todo) t.published = publishable(t);
      if (todo.length) await svc().writeAll(list);
      return {published: todo.length, ids: todo.map(t => t.id)};
    },
    /**
     * Adds a Thing for an Item by uuid (world Item, an item on an Actor, or a compendium Item). opts: {name?, img?, group?, lore?, useDescription?}.
     * Name and image default from the item. Starts Hidden. Resolves the GM record.
     */
    async addFromItem(uuid, opts = {}) {
      requireGM();
      const item = await svc().resolveItem(uuid);
      if (!item || item.documentName !== 'Item') throw new Error("That item no longer exists or you can't see it.");
      const list = all(), taken = list.find(t => t.itemUuid === item.uuid);
      if (taken) throw new Error(`${item.name} is already in the Codex as ${taken.name}.`);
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
