/**
 * 0.44.3: does another Ashen Gate module hold a record? Asked only through that module's public, GM-readable API
 * (feature-detected; never its settings or documents). Used by the post-apply link pass so a link to an existing
 * Locations, Renown, Quest Log, Headquarters or Merchants record is not reported missing.
 */
import {ownerModuleFor} from './contract.js';
import {shopIds} from './shop-handoff.js';

const idsOf = list => (Array.isArray(list) ? list : []).map(r => r?.id).filter(id => typeof id === 'string');
const tryList = fn => { try { return fn() ?? []; } catch { return []; } };

/** Ids a module's API reports, or null when it offers no way to list them. */
const READERS = {
  'ashen-gate-locations': api => typeof api.listLocations === 'function'
    ? [...idsOf(tryList(() => api.listLocations())), ...idsOf(typeof api.listRoutes === 'function' ? tryList(() => api.listRoutes()) : [])] : null,
  'ashen-gate-factions': api => {
    if (typeof api.getFactions !== 'function') return null;
    const defs = [...tryList(() => api.getFactions()), ...(typeof api.getDeities === 'function' ? tryList(() => api.getDeities()) : [])];
    // A faction or deity also carries its Renown track ids (RENOWN-).
    return defs.flatMap(d => [d?.id, d?.renown_track?.id, d?.individual_track?.id]).filter(id => typeof id === 'string');
  },
  'ashen-gate-quest-manager': api => typeof api.listQuests === 'function'
    ? [...idsOf(tryList(() => api.listQuests())), ...idsOf(typeof api.assignments?.list === 'function' ? tryList(() => api.assignments.list()) : [])] : null,
  // Facilities and decorations (Headquarters 0.21.0+) both live in the FAC- id family.
  'ashen-gate-headquarters': api => typeof api.getState === 'function' ? idsOf(tryList(() => { const s = api.getState(); return [...(s?.catalog ?? []), ...(s?.decor_catalog ?? [])]; })) : null,
  'ashen-gate-merchants': api => { const ids = shopIds(typeof api.shops?.importShops === 'function' ? api.shops : null); return ids ? [...ids] : null; },
  // Utilities' older shops api (up to 0.48.1): the fallback holder of SHOP- records (see contract.js).
  'ashen-gate-utilities': api => { const ids = shopIds(typeof api.shops?.importShops === 'function' ? api.shops : null); return ids ? [...ids] : null; }
};

/**
 * Returns lookup(id): null when no other module owns the id (Manager's own or unowned), otherwise
 * {owner, active, exists}. `exists` is true only when the active module's API lists the record. Each module is read once.
 */
export function moduleRecordLookup(game) {
  const cache = new Map();
  const holdings = owner => {
    if (!cache.has(owner.moduleId)) {
      // The owner first; a record kind that moved between modules also names the module that held it before (fallbackModuleIds).
      let held = {active: false, ids: null};
      for (const moduleId of [owner.moduleId, ...(owner.fallbackModuleIds ?? [])]) {
        const mod = game?.modules?.get?.(moduleId);
        const active = Boolean(mod?.active);
        const reader = READERS[moduleId];
        const ids = active && mod.api && reader ? reader(mod.api) : null;
        if (active && !held.active) held = {active, ids: null};
        if (ids) { held = {active, ids: new Set(ids)}; break; }
      }
      cache.set(owner.moduleId, held);
    }
    return cache.get(owner.moduleId);
  };
  return id => {
    const owner = ownerModuleFor(id);
    if (!owner) return null;
    const {active, ids} = holdings(owner);
    return {owner, active, exists: Boolean(ids?.has(id))};
  };
}
