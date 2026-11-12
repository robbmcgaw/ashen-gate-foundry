/**
 * F1: results waiting at login (Robb Q5). A player who was away when results were released gets ONE "Downtime results" window listing
 * them the next time they log in; a result already seen (in that window, or in its live pop-up) is not shown again.
 *
 * "Seen" is kept per player, not per browser (item 4): a list of request ids on the player's own User document
 * (`flags.ashen-gate-downtime.seenResults`, written only by that user), so a new computer does not show old results again. 0.6.0 kept it in
 * this browser's local storage; each browser's list is copied into the user flag once (a re-runnable merge, marked done in that browser).
 * A result released before 0.6.0 has no release time and counts as seen. Pure apart from the user and storage passed in.
 */
import {MODULE_ID} from './constants.mjs';

export const SEEN_KEPT = 500;
export const seenKey = (worldId, userId) => `${MODULE_ID}.seen-results.${worldId || 'world'}.${userId || 'user'}`;

/** 0.6.0's store, kept to read the old list once. storage: something with getItem/setItem (localStorage). Every read and write is guarded: blocked storage reads as "nothing seen yet". */
export function createSeenStore({storage, key}) {
  const read = () => {
    try { const v = JSON.parse(storage?.getItem?.(key) ?? '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; }
  };
  return {
    has: id => read().includes(id),
    list: read,
    /** Marks request ids as seen. Keeps the newest SEEN_KEPT. */
    add(ids) {
      const next = [...new Set([...read(), ...[].concat(ids ?? []).filter(x => typeof x === 'string' && x)])].slice(-SEEN_KEPT);
      try { storage?.setItem?.(key, JSON.stringify(next)); } catch { /* private window or blocked storage: shown again next time */ }
      return next.length;
    },
  };
}

export const SEEN_FLAG = 'seenResults';
const ids = list => [].concat(list ?? []).filter(x => typeof x === 'string' && x);

/**
 * Seen results per player: the list lives on the User document (user.getFlag / user.setFlag, the player's own user only). Ids added on this
 * client count at once, before the flag write comes back. legacy: {storage, key} of the 0.6.0 local list, merged in once by migrate().
 * A failed write is logged, never thrown: at worst the result is shown again.
 */
export function createUserSeenStore({user, legacy = null, warn = (...a) => console.warn(...a)}) {
  let local = [];
  let chain = Promise.resolve();
  const stored = () => { try { const v = user?.getFlag?.(MODULE_ID, SEEN_FLAG); return Array.isArray(v) ? ids(v) : null; } catch { return null; } };
  const read = () => [...new Set([...(stored() ?? []), ...local])].slice(-SEEN_KEPT);
  const write = next => {
    chain = chain.then(() => user?.setFlag?.(MODULE_ID, SEEN_FLAG, next)).catch(err => warn(`${MODULE_ID} | could not save which results were seen`, err));
    return chain;
  };
  const markerKey = legacy?.key ? `${legacy.key}.moved` : null;
  return {
    has: id => read().includes(id),
    list: read,
    add(list) {
      const next = [...new Set([...read(), ...ids(list)])].slice(-SEEN_KEPT);
      local = next;
      void write(next);
      return next.length;
    },
    /**
     * Once per browser: copies 0.6.0's local list into the user flag (merged, never replacing what other computers saved), then marks this
     * browser as done. Safe to run again: a marked browser, or one with nothing new, writes nothing. Resolves true when it wrote.
     */
    async migrate() {
      let done = false;
      try { done = Boolean(markerKey && legacy.storage?.getItem?.(markerKey)); } catch { done = false; }
      if (!legacy || done) return false;
      const old = createSeenStore(legacy).list(), have = new Set(stored() ?? []);
      const fresh = old.filter(id => !have.has(id));
      if (fresh.length) { local = [...new Set([...local, ...fresh])]; await write(read()); }
      try { legacy.storage?.setItem?.(markerKey, '1'); } catch { /* blocked storage: the merge runs again next time, harmlessly */ }
      return fresh.length > 0;
    },
    /** Resolves when every write so far has finished (tests, and before the login window reads the list). */
    settled: () => chain,
  };
}

/**
 * The released results to show at login: the viewer's own (model.results is already only theirs), with a release time, not seen.
 * Nothing for the GM, or a player without access.
 */
export function waitingResults({model, seen, allowed = true}) {
  if (!allowed || model?.role !== 'player') return [];
  const have = new Set(seen?.list?.() ?? []);
  return (model.results ?? []).filter(r => r.resultReady && Number.isFinite(r.releasedAt) && !have.has(r.id)).sort((a, b) => a.releasedAt - b.releasedAt || a.id.localeCompare(b.id));
}
