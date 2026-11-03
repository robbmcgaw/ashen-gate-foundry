/**
 * api.things (0.52.0, contract ag-codex-things/1). GM calls read and write full records; a player reads only the published copies the GM
 * revealed to them (what Foundry's page ownership lets this client hold). Every guard lives here, not in the window.
 * 0.53.0: players also need the separate Things switch (`thingsForPlayers()`, default on when the dep is absent); the GM is never affected. Adding an item that
 * is already a Thing is refused with a clear message and the existing Thing's id (error.existingId / error.existing).
 * 0.55.0: GM-only tabs and folders (readLayout/writeLayout, things-layout.mjs), `show(id, {mode, userIds})` (Show to players, through deps.showTargets), and rich formatting kept in cards.
 * deps: {isGM(), playerAccessEnabled(), thingsForPlayers?(), showTargets?: {sendThing(thing, {mode, userIds})}, things?: {readAll(), writeAll(list), readLayout?(), writeLayout?(layout), readViews(), resolveItem(uuid) -> Item|null, playerIds?(), user?(), canOpen?(uuid), open?(uuid)}}
 */
import {clone} from './model.mjs';
import {THINGS_CONTRACT, THING_STATES, normalizeThing, normalizeThingAudience, newThing, publishable, publishableOthers, hasUnpublishedChanges, itemDescriptionLore, exportThings, importThings,
  loreForSave, duplicateItemMessage, UNTITLED_THING} from './things.mjs';
import * as L from './things-layout.mjs';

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
  // ---------- 0.55.0: the layout (tabs and folders) ----------
  const layoutOf = () => L.normalizeLayout(deps.things?.readLayout ? deps.things.readLayout() : null);
  const needLayout = () => { if (!deps.things?.writeLayout) throw new Error('Folders and tabs are unavailable.'); };
  const PLACE = ['tab', 'folderPath', 'sortKey'];
  /** Keeps a published copy's placement (its own tab and folder names, nothing else) in step with the layout. Content is never touched. */
  const syncPlace = (t, p) => {
    if (!t.published || t.published.unidentified || t.state !== 'revealed') return;
    for (const k of PLACE) delete t.published[k];
    if (t.show.group && p) {
      if (p.tab) t.published.tab = p.tab;
      if (p.folderPath.length) t.published.folderPath = [...p.folderPath];
      t.published.sortKey = p.sortKey;
    }
  };
  /** Writes a changed layout and Thing list together; players' copies follow at once (placement only). */
  const commit = async (layout, list) => {
    needLayout();
    const places = L.placements(layout, list);
    for (const t of list) syncPlace(t, places.get(t.id));
    await svc().writeLayout(layout);
    await svc().writeAll(list);
  };
  const stripPlace = (t, layout) => {
    const p = L.placementOf(layout, t);
    if (t.folderId && !p.folderId) delete t.folderId;
    if (t.tabId && !p.tabId) delete t.tabId;
    if (p.folderId) t.tabId = p.tabId || undefined;
    if (!t.tabId) delete t.tabId;
    return t;
  };
  /** The snapshot players get now. The item description is read from the item here, because the pure model has no Foundry. */
  const snapshot = async (t, places = null) => {
    let itemDescription = '';
    if (t.state === 'revealed' && t.show.itemDescription && t.itemUuid) { try { const item = await svc().resolveItem(t.itemUuid); if (item) itemDescription = itemDescriptionLore(item); } catch { itemDescription = ''; } }
    const map = places ?? L.placements(layoutOf(), all());
    return publishable(t, {itemDescription, place: map.get(t.id) ?? null, at: Date.now()});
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
      const now = Date.now();
      if (old) {
        t = {...t, id: old.id, key: old.key, state: old.state, audience: old.audience, published: old.published,
          ...(old.companionKey ? {companionKey: old.companionKey, othersPublished: old.othersPublished} : {})};   // 0.54.0: play state, kept like the audience
        // 0.55.0: where it sits is changed by Move to…, never by a stale draft; when it was added and its group migration are kept.
        for (const k of ['folderId', 'tabId', 'order', 'addedAt', 'organized']) { if (old[k] !== undefined) t[k] = old[k]; else delete t[k]; }
        t.updatedAt = now;
      } else {
        t = newThing(stripPlace(t, layoutOf()), list.map(x => x.id), now);
      }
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
      const copy = newThing({...thing, itemUuid: '', name: `${thing.name} (copy)`, addedAt: 0, order: 0}, list.map(x => x.id));
      await svc().writeAll([...list, copy]);
      return gmOut(copy);
    },
    /** 'revealed' publishes the saved content now; 'unidentified' publishes only the label and teaser; 'hidden' withdraws it at once. Applies at once. */
    async setState(ref, state) {
      requireGM();
      if (!THING_STATES.includes(state)) throw new Error(`Unknown state "${state}"; use ${THING_STATES.join(' or ')}.`);
      const {list, thing} = findGM(ref);
      thing.state = state;
      if (state !== 'hidden') { thing.published = await snapshot(thing, L.placements(layoutOf(), list)); refreshOthers(thing); }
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
      thing.published = await snapshot(thing, L.placements(layoutOf(), list));
      refreshOthers(thing);
      await svc().writeAll(list);
      return gmOut(thing);
    },
    hasUnpublishedChanges(ref) { requireGM(); return hasUnpublishedChanges(findGM(ref).thing); },
    /** Publish for every Revealed Thing with saved edits, in one write. */
    async publishAll() {
      requireGM();
      const list = all(), todo = list.filter(hasUnpublishedChanges);
      const places = L.placements(layoutOf(), list);
      for (const t of todo) { t.published = await snapshot(t, places); refreshOthers(t); }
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
      return api.save({name: opts.name || item.name, img: opts.img || item.img || '', group: opts.group ?? '', lore, itemUuid: item.uuid, folderId: opts.folderId, tabId: opts.tabId});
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
    exportThings() { requireGM(); return exportThings(all(), layoutOf()); },
    /** GM: the optional `things_layout` block of an export (tabs in order, every folder by names), or null. */
    exportLayout() { requireGM(); return L.exportLayoutBlock(layoutOf()); },
    /**
     * GM: imports an export block. Existing ids are skipped; new ones arrive Hidden, for everyone, unpublished. 0.55.0: a record's optional `folder` (names) and `tab` (name)
     * put it in that place, and the optional `things_layout` block (second argument) makes missing tabs and folders; files without them import exactly as before.
     */
    async importThings(records, layoutBlock = null) {
      requireGM();
      const list = all(), r = importThings(records, list);
      let lay = layoutOf();
      const before = JSON.stringify(lay), canLayout = !!deps.things?.writeLayout;
      if (canLayout && layoutBlock) lay = L.importLayoutBlock(lay, layoutBlock);
      if (canLayout) {
        const recs = new Map((Array.isArray(records) ? records : []).filter(x => x && typeof x === 'object').map(x => [x.id, x]));
        for (const t of r.created) {
          const rec = recs.get(t.id);
          if (!rec || (!rec.tab && !(Array.isArray(rec.folder) && rec.folder.length))) continue;
          const at = L.ensurePath(lay, typeof rec.tab === 'string' ? rec.tab : '', Array.isArray(rec.folder) ? rec.folder : []);
          lay = at.layout;
          if (at.folderId) t.folderId = at.folderId;
          if (at.tabId) t.tabId = at.tabId;
        }
      }
      const now = Date.now();
      for (const t of r.created) { t.addedAt = now; t.updatedAt = now; }
      if (canLayout && (JSON.stringify(lay) !== before || r.created.length)) await commit(lay, [...list, ...r.created]);
      else if (r.created.length) await svc().writeAll([...list, ...r.created]);
      return {created: r.created.map(t => t.id), skipped: r.skipped};
    },

    // ---------- 0.55.0: tabs and folders (GM only; the layout is never sent to players) ----------
    /** GM: {tabs: [{id, name}], folders: [{id, name, parentId, tabId}]}. */
    layout() { requireGM(); return clone(layoutOf()); },
    /** GM: adds a tab (up to 6 besides All). Resolves {id, name}. */
    async addTab(name) { requireGM(); const r = L.addTab(layoutOf(), name); await commit(r.layout, all()); return clone(r.tab); },
    async renameTab(id, name) { requireGM(); await commit(L.renameTab(layoutOf(), id, name), all()); return clone(layoutOf().tabs); },
    async moveTab(id, index) { requireGM(); await commit(L.moveTab(layoutOf(), id, Number(index) || 0), all()); return clone(layoutOf().tabs); },
    /** GM: deletes a tab. Its Things and folders move to All. Resolves {name, moved}. */
    async removeTab(id) { requireGM(); const r = L.removeTab(layoutOf(), all(), id); await commit(r.layout, r.things); return {name: r.name, moved: r.moved}; },
    /**
     * GM: the "Manage tabs…" dialog in one call. rows: [{id?, name, remove?}] in the order wanted; a row without an id is a new tab; `remove` deletes the tab and moves its
     * Things to All. Everything is checked before anything is saved. Resolves {tabs, removed: [{name, moved}]}.
     */
    async saveTabs(rows) {
      requireGM();
      if (!Array.isArray(rows)) throw new TypeError('rows must be a list of tabs.');
      let lay = layoutOf(), list = all();
      const removed = [], order = [];
      for (const r of rows.filter(x => x?.id && x.remove === true)) { const o = L.removeTab(lay, list, r.id); lay = o.layout; list = o.things; removed.push({name: o.name, moved: o.moved}); }
      for (const r of rows.filter(x => x && x.remove !== true)) {
        if (r.id) { if (!L.tabOf(lay, r.id)) throw new Error('No tab found.'); if (L.tabOf(lay, r.id).name !== String(r.name ?? '').trim()) lay = L.renameTab(lay, r.id, r.name); order.push(r.id); }
        else { const o = L.addTab(lay, r.name); lay = o.layout; order.push(o.tab.id); }
      }
      const rank = new Map(order.map((id, i) => [id, i]));
      lay = L.normalizeLayout({...lay, tabs: [...lay.tabs].sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99))});
      await commit(lay, list);
      return {tabs: clone(lay.tabs), removed};
    },
    /** GM: a new folder at the top of a tab (tabId '' = All) or inside parentId (up to 3 levels). Resolves the folder. */
    async addFolder({name, parentId = '', tabId = ''} = {}) { requireGM(); const r = L.addFolder(layoutOf(), {name, parentId, tabId}); await commit(r.layout, all()); return clone(r.folder); },
    async renameFolder(id, name) { requireGM(); await commit(L.renameFolder(layoutOf(), id, name), all()); return clone(L.folderOf(layoutOf(), id)); },
    /** GM: moves a folder with everything in it. Refused into itself or its own folders, and past 3 levels. */
    async moveFolder(id, {parentId = '', tabId = ''} = {}) { requireGM(); const r = L.moveFolder(layoutOf(), all(), id, {parentId, tabId}); await commit(r.layout, r.things); return clone(L.folderOf(layoutOf(), id)); },
    /** GM: one step up (-1) or down (+1) among its sibling folders. */
    async shiftFolder(id, dir) { requireGM(); await commit(L.shiftFolder(layoutOf(), id, dir < 0 ? -1 : 1), all()); return clone(layoutOf().folders); },
    /** GM: deletes a folder; its Things and folders move up one level. Resolves {name, moved: {things, folders}}. */
    async removeFolder(id) { requireGM(); const r = L.removeFolder(layoutOf(), all(), id); await commit(r.layout, r.things); return {name: r.name, moved: r.moved}; },
    /** GM: puts Things (ids) in a folder, or at the top of a tab, or (folderId '' and tabId '') with no tab. Resolves {moved}. */
    async moveThings(ids, {folderId = '', tabId = ''} = {}) {
      requireGM();
      if (!Array.isArray(ids) || !ids.length) throw new TypeError('ids must be a list of Thing ids.');
      const list = all(), known = new Set(list.map(t => t.id));
      const missing = ids.filter(i => !known.has(i));
      if (missing.length) throw new Error('No Thing found with that reference.');
      const r = L.moveThings(layoutOf(), list, ids, {folderId, tabId});
      await commit(layoutOf(), r.things);
      return {moved: r.moved};
    },
    /** GM: one step up (-1) or down (+1) among the Things in the same folder (GM order). */
    async shiftThing(id, dir) { requireGM(); await commit(layoutOf(), L.shiftThing(layoutOf(), all(), id, dir < 0 ? -1 : 1)); return {id}; },
    /** GM: what "Organize existing groups…" would do: {things, folders, names}. Nothing is changed. */
    planGroups() { requireGM(); return L.planGroups(layoutOf(), all()); },
    /** GM: turns each remaining group label into a top-level folder of that name. The group field is kept; running it again changes nothing. Resolves {moved}. */
    async organizeGroups() {
      requireGM();
      const r = L.applyGroups(layoutOf(), all());
      if (!r.moved && !r.things.some((t, i) => t.organized !== all()[i]?.organized)) return {moved: 0};
      await commit(r.layout, r.things);
      return {moved: r.moved};
    },

    // ---------- 0.55.0: Show to players ----------
    /**
     * GM: opens this Thing in the Codex window of other connected users, like Show to Players for a place. mode 'everyone' (default): everyone who may see it;
     * 'selected': only `userIds` (one player is a list of one). Players outside the Thing's audience, offline players and players whose Things switch is off are
     * not sent to and are reported. A Hidden Thing is refused unless `reveal: true` (the window asks first): it then becomes Revealed and is published.
     * Resolves {id, sent, recipients, offline, outside, blocked, skipped, revealed}.
     */
    async show(ref, {mode = 'everyone', userIds = [], reveal = false} = {}) {
      requireGM();
      if (mode !== 'everyone' && mode !== 'selected') throw new Error('Unknown audience; use everyone or selected.');
      if (userIds !== undefined && !Array.isArray(userIds)) throw new TypeError('userIds must be a list of player user ids.');
      if (!deps.showTargets) throw new Error('Show to Players is unavailable.');
      const {list, thing} = findGM(ref);
      const known = deps.things?.playerIds ? new Set(deps.things.playerIds()) : null;
      const unknown = mode === 'selected' && known ? (userIds ?? []).filter(u => !known.has(u)) : [];
      if (unknown.length) throw new Error(`Not a player in this world: ${unknown.join(', ')}.`);
      let revealed = false;
      if (thing.state === 'hidden') {
        if (reveal !== true) throw Object.assign(new Error(`${thing.name} is hidden. Reveal it before showing it.`), {code: 'hidden'});
        thing.state = 'revealed'; thing.published = await snapshot(thing, L.placements(layoutOf(), list)); refreshOthers(thing);
        await svc().writeAll(list); revealed = true;
      } else if (!thing.published) {
        thing.published = await snapshot(thing, L.placements(layoutOf(), list)); refreshOthers(thing);
        await svc().writeAll(list);
      }
      const r = deps.showTargets.sendThing(thing, {mode, userIds});
      return {id: thing.id, ...r, revealed};
    }
  };
  return Object.freeze(api);
}
