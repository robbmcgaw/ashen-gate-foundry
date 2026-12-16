/**
 * Codex > People (0.54.0): Foundry glue for scripts/people.mjs, a port of General Manager's NPC Codex service.
 * GM writes go to the NPC Actor's own flag (flags.ashen-gate-locations.people). Players never read Actor flags for People:
 * they ask the active GM through a Foundry query (point to point, V13+), and the GM's client returns only the player projection
 * for that user's characters. Nothing hidden is sent. The NPC records (the Actors' Manager source definitions) are read as data;
 * Manager's own code is never called.
 */
import {PEOPLE_FLAG, MANAGER_CODEX_FLAG, isNpcDefinition, normalizeState, setReveal, setDetails, gmEntry, playerPeople,
  buildPeopleExport, buildPeopleBlock, buildPeopleBackupLayer, planRevealsImport, linkKind, isLinkId, knowsRule, resolvePlayerLinks, DEITY_TIPS,
  applyReveals, undoReveals, presetKeys, checkRevealKeys, revealMessage, displayName} from './people.mjs';

export const PEOPLE_QUERY = 'ashen-gate-locations.peopleForPlayer';
/** Where the imported NPC records live: General Manager's `source` flag on the Actor (data only). */
export const SOURCE_MODULE = 'ashen-gate-manager';
const RENOWN = 'ashen-gate-factions';
/** Renown's player view names a discovered faction whose name is not revealed 'Unknown faction' (core.mjs UNKNOWN_FACTION; 'Unknown Organization' is its older wording); the Codex shows Unknown. */
const RENOWN_MASKED = new Set(['Unknown faction', 'Unknown Organization']);
/** 0.41.1: where a player's own client reads the records it can see, by link kind (owning module, API, filter). */
const PLAYER_SOURCES = [
  {kind: 'location', module: 'ashen-gate-locations', fn: 'listLocations'},
  {kind: 'quest', module: 'ashen-gate-quest-manager', fn: 'listVisible'},
  {kind: 'renown', module: RENOWN, fn: 'getFactions', ok: f => !RENOWN_MASKED.has(f.name)}
];
const CLAIM_KINDS = new Set(PLAYER_SOURCES.map(p => p.kind));
const MAX_CLAIMS = 5000;

/** The id of the user who sent a CONFIG.queries call: the User document Foundry passes, else a plain id (older or test callers). */
export function querySenderId(options) {
  const id = options?.user?.id ?? options?.userId ?? options?.from;
  return typeof id === 'string' && id ? id : undefined;
}

/**
 * A flag read that works for any scope, active or not: Foundry's getFlag throws for the scope of a module that is not active, so the raw flags object is read
 * first. Falls back to getFlag (mocks, older cores). Never throws.
 */
export function rawFlag(doc, scope, key) {
  try { const v = doc?.flags?.[scope]?.[key]; if (v !== undefined) return v; } catch { /* try getFlag */ }
  try { return doc?.getFlag?.(scope, key); } catch { return undefined; }
}
const isPlain = v => !!v && typeof v === 'object' && !Array.isArray(v);
/**
 * 0.61.2: the value for a setFlag that REPLACES the stored People state `old` with `next`. Foundry merges plain objects on update, so a key
 * the stored object had and `next` lacks (a reverted edit, or an edit typed back to the pack text) would survive. Each such key is written
 * as Foundry's `-=key: null` deletion; arrays and values are taken as they are. Equal to `next` when nothing is missing. Never mutates.
 */
export function replaceDelta(old, next) {
  if (!isPlain(old) || !isPlain(next)) return next;
  const out = {};
  for (const [k, v] of Object.entries(next)) out[k] = isPlain(v) && isPlain(old[k]) ? replaceDelta(old[k], v) : v;
  for (const k of Object.keys(old)) if (!(k in next) && !k.startsWith('-=')) out[`-=${k}`] = null;
  return out;
}
/**
 * deps: {game, moduleId (this module: owns the People flag), access?(user) -> boolean (may that user read People? Player Access, the People switch and Test players;
 * default true), sourceModuleId? (where the NPC records are; default General Manager)}
 */
export function createPeopleService({game, moduleId, access = () => true, sourceModuleId = SOURCE_MODULE}) {
  const isGM = () => Boolean(game.user?.isGM);
  const requireGM = () => { if (!isGM()) throw new Error('Only a GM can see or change the full People list.'); };
  const actors = () => game.actors?.contents ?? [];
  const defOf = a => rawFlag(a, sourceModuleId, 'source')?.definition;
  const npcOf = a => ({def: defOf(a), state: rawFlag(a, moduleId, PEOPLE_FLAG) ?? null,
    uuid: a.uuid, img: a.img, name: a.name, actor: a});
  const archived = a => Boolean(rawFlag(a, sourceModuleId, 'lifecycle')?.archived);
  const npcs = () => actors().filter(a => isNpcDefinition(defOf(a)) && !archived(a)).map(npcOf);
  const find = id => {
    const hits = npcs().filter(n => n.def.id === id);
    if (!hits.length) throw new Error('That person is not in this world. Import the NPC record first.');
    if (hits.length > 1) throw new Error('Two Actors carry this NPC record. Fix the duplicate in General Manager first.');
    return hits[0];
  };
  /** Player characters a GM can reveal to: character Actors with a player owner. owners = those players' names;
   * present = an owner is connected right now. GM view only. */
  const characters = () => {
    const users = [...(game.users?.values?.() ?? game.users?.contents ?? [])].filter(u => u && !u.isGM);
    return actors().filter(a => a.type === 'character' && a.hasPlayerOwner).map(a => {
      const own = users.filter(u => { try { return a.testUserPermission?.(u, 'OWNER'); } catch { return false; } });
      return {id: a.id, name: a.name, owners: own.map(u => u.name).filter(Boolean), present: own.some(u => u.active)};
    }).sort((a, b) => a.name.localeCompare(b.name));
  };
  const actorIdsFor = user => {
    if (!user) return [];
    const owned = actors().filter(a => a.type === 'character' && a.testUserPermission?.(user, 'OWNER')).map(a => a.id);
    return [...new Set([...owned, ...(user.character?.id ? [user.character.id] : [])])];
  };
  const ids = list => Array.isArray(list) ? list : [];
  const partner = mid => game.modules?.get(mid)?.active ? game.modules.get(mid).api ?? null : null;
  /** GM view only (list/get): partner names by feature detection through their public APIs; any failure falls back to the id.
   * Never used for a player payload (0.41.1): on the GM's client these APIs return GM data. */
  const nameResolver = ({listLocations = false} = {}) => {
    const api = partner;
    // Faster People: one call builds the resolver for one list()/get() pass, and each source list (NPC Actors, deities, quests, factions, locations) is read
    // once, on first use, instead of once per link (the whole-list pass reads locations in one call; a single get() keeps the per-link lookup, which is cheaper for a few links). A source that throws answers null for every link of its kind, as the per-link try/catch did.
    const memo = read => { let state = 0, value; return () => { if (!state) { try { value = read(); state = 1; } catch (e) { state = 2; value = e; } } if (state === 2) throw value; return value; }; };
    const npcList = memo(() => npcs());
    const deities = memo(() => api(RENOWN)?.getDeities?.() ?? []);
    const quests = memo(() => api('ashen-gate-quest-manager')?.listQuests?.() ?? []);
    const factions = memo(() => api(RENOWN)?.getFactions?.() ?? []);
    const locations = memo(() => { const l = api('ashen-gate-locations'); return listLocations && typeof l?.listLocations === 'function' ? l.listLocations({archived: 'include'}) : null; });
    return id => {
      try {
        const kind = linkKind(id);
        if (kind === 'npc') { const n = npcList().find(x => x.def.id === id); return n ? displayName(n) : null; }
        if (kind === 'deity') return deities().find(d => d.id === id)?.name ?? null;
        if (kind === 'location') {
          const list = locations();
          return list ? list.find(l => l.id === id || l.pinKey === id)?.name ?? null : api('ashen-gate-locations')?.getLocation?.(id)?.name ?? null;
        }
        if (kind === 'quest') return quests().find(q => q.id === id)?.name ?? null;
        // Renown deities always have DEITY- ids (kind 'deity', above), so only factions are looked up here.
        return factions().find(f => f.id === id)?.name ?? null;
      } catch { return null; }
    };
  };
  /**
   * 0.40.0, GM side: the deities these characters have discovered, by Renown's own player filter (api.getPantheon(actor)
   * returns only deities discovered by the party or that character). [] = party level: deities every player character
   * knows. Renown missing, hidden or failing = none known, so a player never gets a deity's id or name from the Codex.
   */
  const deityNamer = (actorIds = []) => {
    const r = partner(RENOWN);
    if (typeof r?.getPantheon !== 'function') return () => null;
    const known = id => { try { return new Map((r.getPantheon(id) ?? []).map(d => [d.id, d.name])); } catch { return new Map(); } };
    let names;
    if (actorIds.length) {
      names = new Map();
      for (const id of actorIds) for (const [k, v] of known(id)) names.set(k, v);
    } else {
      const all = characters().map(c => known(c.id));
      names = all.length ? new Map([...all[0]].filter(([k]) => all.every(m => m.has(k)))) : new Map();
    }
    return id => names.get(id) ?? null;
  };
  /**
   * 0.41.1, GM side: what a player owning these characters may know of a linked record, for playerEntry's linkFor.
   * NPC: Manager's own Codex discovery rule. Deity: Renown's per-character getPantheon (deityNamer).
   * Location, quest, faction: the GM's client cannot run those modules' player filters for another user, so only ids the
   * player's own client claimed (from its own player-filtered APIs) come back, with no name; that client names them.
   * Claims never name NPCs or deities, and never add a name: a forged claim learns nothing but that the link exists.
   */
  const playerLinker = (actorIds = [], claimed = new Set()) => {
    const deityName = deityNamer(actorIds), all = npcs();
    return (id, kind) => {
      if (kind === 'deity') return deityName(id);
      if (kind === 'npc') {
        const n = all.find(x => x.def.id === id);
        return n && knowsRule(normalizeState(n.state, n.def).discovery, actorIds) ? displayName(n) : null;
      }
      return CLAIM_KINDS.has(kind) && claimed.has(id) ? true : null;
    };
  };
  const claimsOf = data => new Set((Array.isArray(data?.known) ? data.known : []).slice(0, MAX_CLAIMS)
    .filter(id => isLinkId(id) && CLAIM_KINDS.has(linkKind(id))));
  /** 0.41.1, player client: id -> name of the linked records this client can see, by each owning module's own player API.
   * Missing, hidden or failing modules add nothing. */
  const knownLinkNames = () => {
    const names = new Map();
    for (const src of PLAYER_SOURCES) {
      try {
        const api = partner(src.module);
        if (typeof api?.[src.fn] !== 'function') continue;
        for (const r of api[src.fn]() ?? []) {
          if (isLinkId(r?.id) && linkKind(r.id) === src.kind && typeof r.name === 'string' && r.name && (!src.ok || src.ok(r))) names.set(r.id, r.name);
        }
      } catch { /* not known */ }
    }
    return names;
  };
  /** One level of undo per NPC for the last bulk reveal, kept in memory on the GM's client (never saved with the world). */
  const undoStack = new Map();
  /** Resolve characters given as Actor ids or exact names to player-character ids. Anything else is refused. */
  const resolveCharacters = list => {
    const known = characters(), out = [];
    for (const raw of Array.isArray(list) ? list : []) {
      const want = String(raw ?? '').trim();
      const byId = known.find(c => c.id === want);
      const byName = known.filter(c => c.name.toLowerCase() === want.toLowerCase());
      if (byId) out.push(byId);
      else if (byName.length === 1) out.push(byName[0]);
      else throw new Error(byName.length > 1 ? `More than one character is named "${want}". Use the Actor id.` : `"${want}" is not a player character.`);
    }
    return [...new Map(out.map(c => [c.id, c])).values()];
  };
  /** Keys with something to show now, for presets: discovery always; a field only when the record or Codex has content. */
  const revealableKeys = n => ['discovery', ...gmEntry(n, {}).fields.filter(f => !f.empty).map(f => f.key)];
  const bulk = async (id, {keys, mode, characterIds = [], names = []}) => {
    const n = find(id);
    const out = applyReveals(normalizeState(n.state, n.def), {keys, mode, actorIds: characterIds});
    if (out.changed.length) {
      await write(n, out.state);
      undoStack.set(id, {before: out.before, after: out.after, mode, names});
    }
    return {id, name: displayName(n), keys: out.keys, changed: out.changed, mode, names,
      message: revealMessage({count: out.keys.length, mode, names, already: out.keys.length - out.changed.length}),
      canUndo: undoStack.has(id)};
  };
  // 0.61.2: setFlag merges objects, so a revert (an edit key removed) is written as a `-=key` deletion; see replaceDelta.
  const write = async (npc, state) => {
    await npc.actor.setFlag(moduleId, PEOPLE_FLAG, replaceDelta(rawFlag(npc.actor, moduleId, PEOPLE_FLAG), state)); return state;
  };
  // Player Access and the People switch (a Test player, ag-test-players/1, counts as both ON) are decided by main.mjs and handed in as `access`; a failure means no.
  const accessOn = (user = game.user) => { try { return access(user) === true; } catch { return false; } };

  const service = {
    characters: () => { requireGM(); return characters(); },
    list: () => { requireGM(); const chars = characters(), nameOf = nameResolver({listLocations: true});
      return npcs().map(n => gmEntry(n, {nameOf, characters: chars})).sort((a, b) => a.name.localeCompare(b.name)); },
    get: id => { requireGM(); return gmEntry(find(id), {nameOf: nameResolver(), characters: characters()}); },
    async setReveal(id, key, opts) { requireGM(); const n = find(id); return write(n, setReveal(normalizeState(n.state, n.def), key, opts)); },
    /**
     * 0.67.0, GM only: set several fields to one audience in a single write. fields: reveal keys ('discovery' = name and
     * portrait, plus the Codex fields) or preset: 'basics' | 'everything'. mode: 'hidden' | 'party' | 'actors' (characters:
     * Actor ids or exact names, ADDED to what each field already shows). All checked before anything is saved.
     */
    async setRevealMany(id, {fields, preset, mode, characters: who} = {}) {
      requireGM(); const n = find(id);
      if (fields && preset) throw new Error('Give fields or a preset, not both.');
      const keys = preset ? presetKeys(preset).filter(k => revealableKeys(n).includes(k)) : checkRevealKeys(fields);
      const chosen = mode === 'actors' ? resolveCharacters(who) : [];
      return bulk(id, {keys, mode, characterIds: chosen.map(c => c.id), names: chosen.map(c => c.name)});
    },
    /**
     * 0.67.0, GM only, macro friendly: reveal part of an NPC to the party or to named characters.
     * revealTo('NPC-...', {party: true, preset: 'basics'}) or revealTo(id, {characters: ['Aldric'], fields: ['role', 'wants']}).
     */
    async revealTo(id, {party = false, characters: who, fields, preset} = {}) {
      requireGM();
      const picked = Array.isArray(who) && who.length > 0;
      if (party && picked) throw new Error('Reveal to the party or to characters, not both.');
      if (!party && !picked) throw new Error('Choose the party or at least one character.');
      if (!fields && !preset) throw new Error('Choose fields or a preset.');
      return service.setRevealMany(id, {fields, preset, mode: party ? 'party' : 'actors', characters: who});
    },
    /**
     * 0.55.0, GM only: the player accounts a "Show to players" reaches. party: every player account; characters (Actor ids or exact names): the accounts that
     * own those characters. The characters are checked here, so a bad name stops the show before anything is revealed.
     */
    showAudience({party = false, characters: who} = {}) {
      requireGM();
      const users = [...(game.users?.values?.() ?? game.users?.contents ?? [])].filter(u => u && !u.isGM);
      if (party) return {userIds: users.map(u => u.id), characterIds: []};
      const chosen = resolveCharacters(who).map(c => c.id);
      return {characterIds: chosen, userIds: users.filter(u => actorIdsFor(u).some(id => chosen.includes(id))).map(u => u.id)};
    },
    /** True while the last bulk reveal on this NPC can still be undone. */
    canUndoReveal: id => { requireGM(); return undoStack.has(id); },
    async undoReveal(id) {
      requireGM(); const n = find(id), last = undoStack.get(id);
      if (!last) throw new Error('There is no reveal to undo for this person.');
      const out = undoReveals(normalizeState(n.state, n.def), last);
      await write(n, out.state); undoStack.delete(id);
      return {id, name: displayName(n), keys: out.keys, message: `Undid the last reveal on ${displayName(n)}.`};
    },
    /**
     * GM only. patch: {learned, notes, links, status, edits}. 0.96.0: `status` is alive | deceased | unknown; `edits` is
     * {field: text | null} over the pack record (null = revert to pack text). Edits live in the Codex flag, never in the stored
     * record, so a Sync cannot overwrite them. Nothing is written when anything in the patch is refused.
     */
    async setDetails(id, patch) {
      requireGM(); const n = find(id);
      const {state, rejected} = setDetails(normalizeState(n.state, n.def), patch, n);
      await write(n, state); return {state, rejected};
    },
    /** GM only: put one edited field back to the pack text. */
    async revertEdit(id, field) { return service.setDetails(id, {edits: {[field]: null}}); },
    /** GM only: the People layer as a world backup can write it (see buildPeopleBackupLayer). */
    backupLayer: () => { requireGM(); return buildPeopleBackupLayer(npcs(), characters()); },
    /** GM preview: exactly what a player owning these characters would get ([] = party-level only). */
    previewAs: (actorIds = []) => { requireGM(); return playerPeople(npcs(), actorIds, {linkFor: playerLinker(ids(actorIds))}); },
    /** Runs on the GM's client for a query from userId. Re-checks everything; never trusts the payload. */
    forUser(userId, data = {}) {
      requireGM();
      const user = game.users?.get?.(userId);
      if (!user) throw new Error('Unknown user.');
      if (!user.isGM && !accessOn(user)) throw new Error('People are not shared with players. Ask your GM.');
      const owned = user.isGM ? [] : actorIdsFor(user);
      return playerPeople(npcs(), owned, {linkFor: playerLinker(owned, claimsOf(data))});
    },
    /** Any client. A GM gets the party-level view; a player asks the active GM. */
    async forPlayer() {
      if (isGM()) return service.previewAs([]);
      if (!accessOn()) throw new Error('People are not shared with players. Ask your GM.');
      const gm = game.users?.activeGM;
      if (!gm) throw new Error('People need a GM to be connected.');
      if (typeof gm.query !== 'function') throw new Error('People need Foundry V13 or later.');
      const names = knownLinkNames();
      const result = await gm.query(PEOPLE_QUERY, {known: [...names.keys()]}, {timeout: 10000});
      if (!result?.ok) throw new Error(result?.message ?? 'The GM could not send the people list.');
      return resolvePlayerLinks(result.entries, names);
    },
    /**
     * CONFIG.queries handler (registered on every client; only a GM answers). 0.94.0: Foundry V14 calls it as
     * handler(queryData, {timeout, user}) with `user` the requesting User document (client/documents/collections/users.mjs
     * #handleUserQuery); it sets no `userId`. The sender is read from options.user.id, then options.userId / options.from.
     */
    async handleQuery(data, options) {
      try { return {ok: true, entries: service.forUser(querySenderId(options), data)}; }
      catch (error) { return {ok: false, message: error.message}; }
    },
    exportAll: () => { requireGM(); return buildPeopleExport(npcs()); },
    /** GM only: the `people` block of the Codex export package (saved state per NPC id, no Actor data). null when nothing is saved yet. */
    exportBlock: () => { requireGM(); const block = buildPeopleBlock(npcs(), characters()); return Object.keys(block.reveals).length ? block : null; },
    /**
     * GM only: the `people` block of an imported package. Never touches campaign state that exists: only an NPC in this world that has NO saved People state yet
     * is filled in (so importing a file twice, or an old file, cannot overwrite what the GM has done since). Returns {applied, skippedExisting, missing, errors}.
     */
    async importBlock(block) {
      requireGM();
      const plan = planRevealsImport(block, npcs().map(n => n.def.id));
      if (plan.errors.length) return {applied: 0, skippedExisting: 0, missing: [], errors: plan.errors};
      let applied = 0, skippedExisting = 0; const errors = [];
      for (const {id, state} of plan.apply) {
        const n = find(id);
        if (n.state && typeof n.state === 'object') { skippedExisting++; continue; }
        try { await write(n, state); applied++; } catch (e) { errors.push(`${displayName(n)}: ${e.message}`); }
      }
      return {applied, skippedExisting, missing: plan.missing, errors};
    },
    planImport: file => { requireGM(); return planRevealsImport(file, npcs().map(n => n.def.id)); },
    /**
     * GM only, re-runnable, non-destructive: for each NPC Actor that has Manager's saved NPC Codex state (flags.ashen-gate-manager.codex) and NO People state yet, copies it to
     * flags.ashen-gate-locations.people. Never deletes or changes Manager's flags, never replaces People state that exists, and a second run copies nothing.
     * `dryRun: true` writes nothing and reports what would be copied. Returns {scanned, copied, skippedExisting, noManagerState, errors: [string], names: [string]}.
     */
    async copyFromManager({dryRun = false} = {}) {
      requireGM();
      const out = {scanned: 0, copied: 0, skippedExisting: 0, noManagerState: 0, errors: [], names: []};
      for (const a of actors()) {
        const def = defOf(a);
        if (!isNpcDefinition(def)) continue;
        out.scanned++;
        const have = rawFlag(a, moduleId, PEOPLE_FLAG), theirs = rawFlag(a, sourceModuleId, MANAGER_CODEX_FLAG);
        if (have && typeof have === 'object') { out.skippedExisting++; continue; }
        if (!theirs || typeof theirs !== 'object' || Array.isArray(theirs)) { out.noManagerState++; continue; }
        try {
          if (!dryRun) await a.setFlag(moduleId, PEOPLE_FLAG, normalizeState(structuredClone(theirs), def));
          out.copied++; out.names.push(a.name);
        } catch (e) { out.errors.push(`${a.name}: ${e.message}`); }
      }
      return out;
    },
    /** GM only: how many NPC Actors the copy above would fill in right now (for the GM Setup button). */
    copyPending: () => { requireGM(); return service.copyFromManager({dryRun: true}).then(r => r.copied); },
    async applyImport(plan) {
      requireGM(); let done = 0; const errors = [];
      for (const {id, state} of plan.apply) {
        try { await write(find(id), state); done++; } catch (e) { errors.push(`${(n => n ? displayName(n) : 'An NPC')(npcs().find(x => x.def.id === id))}: ${e.message}`); }
      }
      return {done, errors};
    },
    playerAccessEnabled: () => accessOn(),
    /** Can this user read People right now (GM always)? Never throws. */
    playersCanSee: () => isGM() || accessOn(),
    /**
     * 0.40.0, any client: how this client shows a deity link, as a function link -> {open, title, unknown?}.
     * Feature-detects Renown's api.open and asks Renown's own getDeities (a player gets only deities they discovered).
     * Never throws: anything missing becomes plain text with a tooltip.
     */
    deityLinks() {
      const r = partner(RENOWN);
      if (typeof r?.open !== 'function' || typeof r?.getDeities !== 'function') return () => ({open: false, title: DEITY_TIPS.noRenown});
      let ids;
      try { ids = new Set((r.getDeities() ?? []).map(d => d?.id)); }
      catch { return () => ({open: false, title: isGM() ? DEITY_TIPS.noRenown : DEITY_TIPS.hidden}); }
      return link => ids.has(link?.id) ? {open: true, title: 'Open in the Renown Pantheon'}
        : isGM() ? {open: false, title: DEITY_TIPS.missing} : {open: false, unknown: true, title: DEITY_TIPS.unknown};
    },
    /** Opens Renown's Pantheon on a deity. A player opens it as one of their characters that knows the deity. */
    openDeity(deityId) {
      const r = partner(RENOWN);
      if (typeof r?.open !== 'function') throw new Error('Renown is not active, so this deity cannot be opened.');
      if (!isGM() && !new Set((r.getDeities?.() ?? []).map(d => d?.id)).has(deityId)) throw new Error('You have not discovered this deity yet.');
      let actorId = null;
      if (!isGM()) {
        const mine = actorIdsFor(game.user);
        actorId = mine.find(id => { try { return (r.getPantheon?.(id) ?? []).some(d => d.id === deityId); } catch { return false; } }) ?? mine[0] ?? null;
      }
      return r.open({deityId, ...(actorId ? {actorId} : {}), tab: 'pantheon'});
    }
  };
  return service;
}
