/**
 * Pure rules for reading what Shops saved while they were part of Ashen Gate | Utilities (up to 0.48.1).
 * No Foundry globals: the Foundry side (legacy-import.mjs) hands these the raw values it read and does the writing.
 *
 * The legacy data is only ever READ. Everything imported is a copy under this module's own id; each record, entry and list
 * is matched by its permanent id, so running the import again never duplicates and never overwrites a record this module
 * already has. Nothing in the Utilities namespace is changed or deleted.
 */
import {LEGACY_ID} from './core.mjs';

/** Settings copied once, only when Utilities saved a value and this module has not saved its own. [legacy key, own key]. */
export const SETTING_PAIRS = Object.freeze([
  ['playerAccessEnabled', 'playerAccessEnabled'],
  ['shopsEnabled', 'shopsEnabled'],
  // '' (never saved) follows the Party Fund's coin vote, so an unsaved shop vote is not copied: it keeps following that vote.
  ['shopPurseVote', 'shopPurseVote'],
  ['electrumEnabled', 'electrumEnabled']
]);

/**
 * Settings to write: [{key, value}]. `legacy(key)` and `own(key)` return {found, value} for what is SAVED (a registered default
 * is not saved). A legacy value is carried over only when it exists and this module has none of its own.
 */
export function planSettings({legacy, own}) {
  const writes = [];
  for (const [from, to] of SETTING_PAIRS) {
    const l = legacy(from);
    if (!l?.found || l.value === undefined || l.value === null) continue;
    if (own(to)?.found) continue;
    writes.push({key: to, value: l.value});
  }
  return writes;
}

const records = (pages, key) => (pages ?? []).map(p => ({record: p?.flags?.[LEGACY_ID]?.[key], log: Array.isArray(p?.flags?.[LEGACY_ID]?.log) ? p.flags[LEGACY_ID].log : []}))
  .filter(x => x.record && typeof x.record === 'object' && typeof x.record.id === 'string' && x.record.id);

/** What the Utilities GM Data journal held: {shops, services, meta} from its pages' flags. */
export function readLegacyPages(pages) {
  const list = [...(pages ?? [])];
  const meta = list.map(p => p?.flags?.[LEGACY_ID]?.meta).find(m => m && typeof m === 'object') ?? {};
  return {
    shops: records(list, 'shop'),
    services: records(list, 'service'),
    meta: {retiredIds: Array.isArray(meta.retiredIds) ? meta.retiredIds.filter(x => typeof x === 'string') : [], lists: Array.isArray(meta.lists) ? meta.lists.filter(l => l && typeof l === 'object' && typeof l.id === 'string') : []}
  };
}

/**
 * Plan the copy. `legacy` and `own` are readLegacyPages() results (own = what this module already holds), Returns only what is missing here: {shops, services, meta: {retiredIds, lists}, skipped}.
 */
export function planRecords({legacy, own}) {
  const haveShop = new Set(own.shops.map(x => x.record.id)), haveSvc = new Set(own.services.map(x => x.record.id));
  const haveList = new Set(own.meta.lists.map(l => l.id)), haveRetired = new Set(own.meta.retiredIds);
  const shops = legacy.shops.filter(x => !haveShop.has(x.record.id));
  const services = legacy.services.filter(x => !haveSvc.has(x.record.id));
  const lists = legacy.meta.lists.filter(l => !haveList.has(l.id));
  const retiredIds = legacy.meta.retiredIds.filter(id => !haveRetired.has(id));
  return {
    shops, services, meta: {retiredIds, lists},
    skipped: {shops: legacy.shops.length - shops.length, services: legacy.services.length - services.length, lists: legacy.meta.lists.length - lists.length},
    nothing: !shops.length && !services.length && !lists.length && !retiredIds.length
  };
}

/** One line for the GM: what was (or would be) copied. */
export function importSummary(plan, settings = []) {
  const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;
  const parts = [[plan.shops.length, 'shop', 'shops'], [plan.services.length, 'service', 'services'], [plan.meta.lists.length, 'merchant list', 'merchant lists'], [settings.length, 'setting', 'settings']]
    .filter(([count]) => count > 0).map(([count, one, many]) => n(count, one, many));
  return parts.join(', ') || 'nothing';
}
