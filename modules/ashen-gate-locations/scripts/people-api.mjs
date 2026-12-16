/**
 * api.people (0.54.0, contract ag-codex-people/1): the NPC Codex of General Manager, living in Codex. Method names and shapes follow Manager's `api.codex`
 * (list, get, characters, setReveal, setDetails, setRevealMany, revealTo, undoReveal, canUndoReveal, openRevealTo, previewAs, exportAll, forPlayer,
 * playerAccessEnabled, openPlayerView, mount), so a caller can switch over by changing the object it reads.
 * Every GM call is checked here (and again in the service); a player reads only what the GM revealed to their characters, through forPlayer().
 * deps: {isGM(), people: the service (people-service.mjs), openPlayerView?(id), openRevealTo?(id)}
 */
import {PEOPLE_CONTRACT, REVEAL_KEYS, REVEAL_PRESETS, REVEAL_FIELDS, GM_FIELDS, STATUS_VALUES} from './people.mjs';
import {renderPlayerPeopleHtml} from './people-render.mjs';
import {uiState} from './ag-html.mjs';
import {bindTree, openKey} from './things-tree-ui.mjs';

export function createPeopleApi(deps) {
  const svc = () => { if (!deps.people) throw new Error('People are unavailable.'); return deps.people; };
  const requireGM = () => { if (deps.isGM() !== true) throw new Error('Only the GM can do that.'); };
  const gm = fn => (...args) => { requireGM(); return fn(svc(), ...args); };
  const api = {
    contract: PEOPLE_CONTRACT,
    REVEAL_KEYS: [...REVEAL_KEYS], REVEAL_FIELDS: [...REVEAL_FIELDS], GM_ONLY_FIELDS: [...GM_FIELDS], STATUS_VALUES: [...STATUS_VALUES],
    PRESETS: Object.fromEntries(Object.entries(REVEAL_PRESETS).map(([k, v]) => [k, {label: v.label, keys: [...v.keys]}])),
    // ---- GM ----
    list: gm(s => s.list()),
    get: gm((s, id) => s.get(id)),
    characters: gm(s => s.characters()),
    setReveal: gm((s, id, key, opts) => s.setReveal(id, key, opts)),
    setDetails: gm((s, id, patch) => s.setDetails(id, patch)),
    revertEdit: gm((s, id, field) => s.revertEdit(id, field)),
    setRevealMany: gm((s, id, opts) => s.setRevealMany(id, opts)),
    revealTo: gm((s, id, opts) => s.revealTo(id, opts)),
    undoReveal: gm((s, id) => s.undoReveal(id)),
    canUndoReveal: gm((s, id) => s.canUndoReveal(id)),
    previewAs: gm((s, actorIds) => s.previewAs(actorIds)),
    exportAll: gm(s => s.exportAll()),
    backupLayer: gm(s => s.backupLayer()),
    exportBlock: gm(s => s.exportBlock()),
    importBlock: gm((s, block) => s.importBlock(block)),
    planImport: gm((s, file) => s.planImport(file)),
    applyImport: gm((s, plan) => s.applyImport(plan)),
    /** GM: copies Manager's NPC Codex state to People for every NPC that has none yet. Never changes Manager's flags; safe to run again. See README. */
    copyFromManager: gm((s, opts) => s.copyFromManager(opts)),
    copyPending: gm(s => s.copyPending()),
    /**
     * GM (0.55.0): Show to players for a person. Reveals the basics (the `basics` preset: never a GM-only field) to the whole party (`party: true`) or to the
     * chosen characters (`characters`: Actor ids or exact names), then opens the person in the Codex window of each connected player who owns one of those
     * characters (or of every connected player for the party) and has People turned on. Offline players see it next time they open the Codex.
     * Resolves {id, name, revealed: [keys changed], sent, recipients, offline, outside, blocked, skipped}.
     */
    async show(id, {party = false, characters: who} = {}) {
      requireGM();
      const picked = Array.isArray(who) && who.length > 0;
      if (party && picked) throw new Error('Show to the party or to characters, not both.');
      if (!party && !picked) throw new Error('Choose the party or at least one character.');
      if (!deps.showTargets) throw new Error('Show to Players is unavailable.');
      const aud = svc().showAudience({party, characters: who});
      const entry = svc().get(id);
      const reveal = await svc().revealTo(id, {party, characters: who, preset: 'basics'});
      return {id, name: entry.name, revealed: [...reveal.changed], ...deps.showTargets.sendPerson(id, aud.userIds)};
    },
    openRevealTo(id) { requireGM(); return deps.openRevealTo ? deps.openRevealTo(id) : null; },
    // ---- any client ----
    /** Can this user read People now? The GM always; a player needs Player Access, Players can see People (or to be a Test player). Never throws. */
    playersCanSee() { try { return svc().playersCanSee(); } catch { return false; } },
    /** Parity with Manager's api.codex: the same answer as playersCanSee() for a player; for the GM, whether players can read People. */
    playerAccessEnabled() { try { return svc().playerAccessEnabled(); } catch { return false; } },
    /** The people revealed to this user: [{id, name, img, group, fields: [{key, label, value | links, onlyYou}]}]. A GM gets the party-level view; a player asks the active GM. Rejects while People are off for players. */
    forPlayer() { return svc().forPlayer(); },
    /** Alias of forPlayer() (the name Things and Places use). */
    mine() { return svc().forPlayer(); },
    /** Opens the Codex on the People tab, at this person when given (a player only sees a card the GM revealed to them). */
    openPlayerView(id) { return deps.openPlayerView ? deps.openPlayerView(typeof id === 'string' ? id : null) : null; },
    deityLinks() { return svc().deityLinks(); },
    openDeity(id) { return svc().openDeity(id); },
    /** Draws the read-only list into an element (e.g. a Character Hub tab). Resolves a refresh function. */
    async mount(element) {
      let unbind = null;   // 0.63.0: the folders are the shared tree (same as the Codex window)
      const draw = async () => {
        let entries = [], message = '';
        try { entries = await svc().forPlayer(); } catch (e) { message = e.message; }
        const state = uiState('ashen-gate-locations');
        element.innerHTML = renderPlayerPeopleHtml(entries, {message, deityLink: svc().deityLinks(), isOpen: id => state.get(openKey(id), true) !== false});
        try { unbind?.(); unbind = bindTree(element, {state}); } catch { /* the folders stay as drawn */ }
        element.querySelectorAll?.('[data-people-deity]').forEach(el => el.addEventListener('click', e => { e.preventDefault(); try { svc().openDeity(el.dataset.peopleDeity); } catch (err) { globalThis.ui?.notifications?.warn?.(err.message); } }));
      };
      await draw();
      return draw;
    }
  };
  return Object.freeze(api);
}
