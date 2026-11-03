/**
 * `api.codex` since Manager 0.104.0: a thin, DEPRECATED forwarder to Codex's People (`game.modules.get('ashen-gate-locations').api.people`,
 * contract ag-codex-people/1). The NPC Codex moved to Codex > People; Quest Log and the Character Hub still call `api.codex` until their own
 * updates, so every method Manager's `api.codex` ever exposed keeps its name and forwards to the People method of the same name.
 *
 * Rules:
 *  - Codex is feature-detected on every call (active module, `api.people` an object, the method a function). Nothing is cached.
 *  - Nothing here ever throws or rejects. When Codex is missing, off or too old a call returns {ok: false, message}. Predicates
 *    (`playerAccessEnabled`, `canUndoReveal`) return false instead, so `if (api.codex.playerAccessEnabled())` stays correct.
 *    An error from People itself (for example a player calling a GM method) comes back as {ok: false, message} too.
 *  - Manager stores nothing for this and never reads or writes `flags.ashen-gate-manager.codex`.
 */
export const PEOPLE_MOVED = 'NPC Codex moved to Codex > People: enable Ashen Gate | Codex.';
export const PEOPLE_OLD = 'NPC Codex moved to Codex > People: update Ashen Gate | Codex.';
const CODEX_ID = 'ashen-gate-locations';

/** Every method the forwarder exposes, in documentation order. `kind` is how it answers when Codex is unavailable. */
export const FORWARDED = Object.freeze([
  ['list', 'value'], ['get', 'value'], ['characters', 'value'],
  ['setReveal', 'value'], ['setDetails', 'value'], ['setRevealMany', 'value'], ['revealTo', 'value'],
  ['undoReveal', 'value'], ['canUndoReveal', 'predicate'], ['openRevealTo', 'open'],
  ['previewAs', 'value'], ['exportAll', 'value'], ['backupLayer', 'value'],
  ['forPlayer', 'value'], ['playerAccessEnabled', 'predicate'], ['openPlayerView', 'open'], ['mount', 'value'],
  ['deityLinks', 'value'], ['openDeity', 'open']
].map(row => Object.freeze(row)));

export function createCodexForwarder({game = globalThis.game, notify = message => { try { globalThis.ui?.notifications?.warn?.(message); } catch { /* a notice is optional */ } }} = {}) {
  const fail = message => ({ok: false, message});
  /** {people} when Codex is active and publishes api.people, else {message}. */
  const find = () => {
    const mod = game?.modules?.get?.(CODEX_ID);
    if (!mod?.active) return {message: PEOPLE_MOVED};
    const people = mod.api?.people;
    return people && typeof people === 'object' ? {people} : {message: PEOPLE_OLD};
  };
  const make = (name, kind) => (...args) => {
    const {people, message} = find();
    if (!people || typeof people[name] !== 'function') {
      const text = message ?? PEOPLE_OLD;
      if (kind === 'predicate') return false;
      if (kind === 'open') notify(text);
      return fail(text);
    }
    try {
      const out = people[name](...args);
      if (out && typeof out.then === 'function') return out.catch(error => fail(error?.message ?? String(error)));
      return out;
    } catch (error) {
      if (kind === 'predicate') return false;
      return fail(error?.message ?? String(error));
    }
  };
  return Object.freeze(Object.fromEntries(FORWARDED.map(([name, kind]) => [name, make(name, kind)])));
}

/** The People API itself when Codex offers it (for Manager's own read-only uses: Browse, the backup, reference links); null otherwise. */
export function peopleApi(game = globalThis.game) {
  const mod = game?.modules?.get?.(CODEX_ID);
  const people = mod?.active ? mod.api?.people : null;
  return people && typeof people === 'object' ? people : null;
}
