/** One pass over the world's Items for many permanent-id lookups: the same answer as `worldItemById`, without a scan per id. */
const ID_RE = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/;

/**
 * Returns `id => Item | null`: the single active world Item bound to that permanent id, null when there is none or several. Active means
 * not retired, superseded or archived, as in ag-item-drop.mjs. The Items are read on the first lookup and kept for this function's
 * lifetime only, so make one per list you draw (or per preview) and drop it with the list.
 */
export function worldItemLookup(items = () => globalThis.game?.items?.contents ?? []) {
  let byId = null;
  return itemId => {
    if (typeof itemId !== 'string' || !ID_RE.test(itemId)) return null;
    if (!byId) {
      byId = new Map();
      for (const doc of [...items()]) {
        const src = doc?.flags?.['ashen-gate-manager']?.source ?? null;
        if (typeof src?.sourceId !== 'string' || src.status === 'retired' || src.status === 'superseded') continue;
        if (doc.flags['ashen-gate-manager'].lifecycle?.archived === true) continue;
        const held = byId.get(src.sourceId);
        if (held) held.push(doc); else byId.set(src.sourceId, [doc]);
      }
    }
    const found = byId.get(itemId);
    return found?.length === 1 ? found[0] : null;
  };
}
