/**
 * 0.50.0: the places Travel offers. Pure; no Foundry globals.
 *  - playerPlaces(): what a player's picker lists, from the public Travel list entries and the player's OWN views. Three groups:
 *    Known places (revealed, real name), Heard of (unidentified, the label the player already sees) and Rumored (hidden, the GM's rumor label only).
 *    Each place carries an opaque `ref` (the list entry's key), never a LOC id for a list entry. Without a list (null) every revealed view is offered, by LOC id, as before.
 *  - listGroups(): the GM's checklist (Settings), grouped Known / Unidentified / Hidden, each by Region.
 */
export const PLAYER_GROUPS = Object.freeze([{id: 'known', label: 'Known places'}, {id: 'heard', label: 'Heard of'}, {id: 'rumor', label: 'Rumored'}]);
const byName = (a, b) => a.name.localeCompare(b.name);

/** places: publicState().travelPlaces (null = no list). views: the player's own views (readViews()). Returns [{id, label, places: [{ref, name}]}], empty groups left out. */
export function playerPlaces(places, views) {
  const out = {known: [], heard: [], rumor: []};
  if (!Array.isArray(places)) {
    // `key` (the view's pin key) lets the picker match a pending proposal after a reload (F4: publicState().proposalKey).
    for (const v of views) if (v?.id && v.state === 'revealed') out.known.push({ref: v.id, name: v.name, ...(v.key ? {key: v.key} : {})});
  } else {
    const byKey = new Map();
    for (const v of views) if (v?.key && !byKey.has(v.key)) byKey.set(v.key, v);
    for (const e of places) {
      if (e.rumor !== undefined) { out.rumor.push({ref: e.key, name: e.rumor}); continue; }
      const v = (e.views ?? []).map(k => byKey.get(k)).find(Boolean);
      if (v?.state === 'revealed') out.known.push({ref: e.key, name: v.name});
      else if (v?.state === 'unidentified') out.heard.push({ref: e.key, name: v.name});
    }
  }
  return PLAYER_GROUPS.map(g => ({...g, places: out[g.id].sort(byName)})).filter(g => g.places.length);
}

const STATE_GROUPS = Object.freeze([{state: 'revealed', label: 'Known'}, {state: 'unidentified', label: 'Unidentified'}, {state: 'hidden', label: 'Hidden'}]);
/**
 * records: the GM's Location records (not archived). entries: travelList().entries. query: search text.
 * Returns [{state, label, listed, total, regions: [{label, listed, total, ids, places: [{id, name, state, listed, rumor, visible}]}]}]. `visible` = matches the query.
 */
export function listGroups(records, entries, query = '') {
  const on = new Map(entries.map(e => [e.id, e])), q = String(query ?? '').trim().toLowerCase();
  const byId = new Map(records.map(r => [r.id, r]));
  const regionOf = r => {
    const seen = new Set([r.id]);
    for (let p = byId.get(r.parentLocationId); p && !seen.has(p.id); p = byId.get(p.parentLocationId)) { seen.add(p.id); if (p.isRegion) return p.name; }
    return String(r.region ?? '').trim() || 'No region';
  };
  return STATE_GROUPS.map(g => {
    const rows = records.filter(r => (r.state || 'revealed') === g.state).map(r => ({id: r.id, name: r.name, state: g.state, listed: on.has(r.id), rumor: on.get(r.id)?.rumor ?? '',
      visible: !q || [r.name, r.type, r.region].some(s => String(s ?? '').toLowerCase().includes(q)), region: regionOf(r)}));
    const regions = [...new Set(rows.map(r => r.region))].sort((a, b) => (a === 'No region') - (b === 'No region') || a.localeCompare(b)).map(label => {
      const places = rows.filter(r => r.region === label).sort(byName).map(({region, ...p}) => p);
      return {label, total: places.length, listed: places.filter(p => p.listed).length, ids: places.map(p => p.id), places};
    });
    return {...g, total: rows.length, listed: rows.filter(r => r.listed).length, regions};
  }).filter(g => g.total);
}
