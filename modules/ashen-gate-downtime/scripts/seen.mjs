/**
 * F1: results waiting at login (Robb Q5). A player who was away when results were released gets ONE "Downtime results" window listing
 * them the next time they log in; a result already seen (in that window, or in its live pop-up) is not shown again.
 *
 * "Seen" is kept per user, in this browser only (local storage under the module id and the world id): no world write, so nothing new is
 * stored for the GM to migrate. A result released before 0.6.0 has no release time and counts as seen. Pure apart from the storage passed in.
 */
import {MODULE_ID} from './constants.mjs';

export const SEEN_KEPT = 500;
export const seenKey = (worldId, userId) => `${MODULE_ID}.seen-results.${worldId || 'world'}.${userId || 'user'}`;

/** storage: something with getItem/setItem (localStorage). Every read and write is guarded: blocked storage reads as "nothing seen yet". */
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

/**
 * The released results to show at login: the viewer's own (model.results is already only theirs), with a release time, not seen.
 * Nothing for the GM, or a player without access.
 */
export function waitingResults({model, seen, allowed = true}) {
  if (!allowed || model?.role !== 'player') return [];
  const have = new Set(seen?.list?.() ?? []);
  return (model.results ?? []).filter(r => r.resultReady && Number.isFinite(r.releasedAt) && !have.has(r.id)).sort((a, b) => a.releasedAt - b.releasedAt || a.id.localeCompare(b.id));
}
