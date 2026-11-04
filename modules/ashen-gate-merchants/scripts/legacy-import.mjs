/**
 * Foundry side of reading what Shops and Party Fund saved inside Ashen Gate | Utilities (see legacy-core.mjs for the rules).
 * Read-only on the Utilities side: its journal pages, settings and stash history are never changed or deleted. Everything is
 * copied under this module's id, matched by permanent id, so this can run again at any time without duplicating or overwriting.
 *
 * Settings of an inactive module are not registered, so a stored value is read from the world settings storage as well.
 */
import {ID, LEGACY_ID} from './core.mjs';
import {planSettings, readLegacyPages, planRecords, importSummary} from './legacy-core.mjs';
import {readAll, readServices, readMeta, writeShop, writeService, writeMeta, queueShops} from './shops.mjs';

export const IMPORT_SETTING = 'legacyImport';

/** {found, value} for a SAVED world setting `fullKey` ("module.key"); a registered default does not count as saved. */
export function savedSetting(fullKey, g = globalThis.game) {
  try {
    const store = g?.settings?.storage?.get?.('world');
    const doc = typeof store?.getSetting === 'function' ? store.getSetting(fullKey) : [...(store ?? [])].find(s => s?.key === fullKey);
    if (!doc) return {found: false, value: undefined};
    const raw = doc._source?.value;
    if (typeof raw === 'string') { try { return {found: true, value: JSON.parse(raw)}; } catch { /* a plain string value */ } }
    return {found: true, value: raw !== undefined ? raw : doc.value};
  } catch { return {found: false, value: undefined}; }
}
export const legacySetting = (key, g = globalThis.game) => savedSetting(`${LEGACY_ID}.${key}`, g);
export const ownSetting = (key, g = globalThis.game) => savedSetting(`${ID}.${key}`, g);

/** The Utilities GM Data journal for shops (found by its flag, never by name), or null. */
export const legacyShopsJournal = (g = globalThis.game) => [...(g?.journal ?? [])].find(j => j?.flags?.[LEGACY_ID]?.store === 'shops-gm') ?? null;

/**
 * Is the Utilities that still runs Shops active? Utilities 0.48.x registers `shopsEnabled`; 0.49.0 and later do not. Two modules
 * serving the same shops at once (two Token HUD buttons, two double-click handlers) is the one thing to avoid, so while this is
 * true Merchants stays quiet and tells the GM to update Utilities. A Utilities whose Shops feature is switched off does not count.
 */
export function legacyShopsLive(g = globalThis.game) {
  try {
    if (g?.modules?.get?.(LEGACY_ID)?.active !== true) return false;
    if (g.settings?.settings?.has?.(`${LEGACY_ID}.shopsEnabled`) !== true) return false;
    const features = legacySetting('features', g).value;
    return !(features && typeof features === 'object' && features.shops === false);
  } catch { return false; }
}

/** What would be copied right now: {plan, writes, summary}. Reads only. */
export function previewLegacyImport(g = globalThis.game) {
  const journal = legacyShopsJournal(g);
  const legacy = readLegacyPages([...(journal?.pages ?? [])]);
  const own = {shops: readAll().map(record => ({record})), services: readServices().map(record => ({record})), meta: readMeta()};
  const plan = planRecords({legacy, own});
  const writes = planSettings({legacy: key => legacySetting(key, g), own: key => ownSetting(key, g)});
  return {plan, writes, summary: importSummary(plan, writes), nothing: plan.nothing && !writes.length};
}

/**
 * GM only. Copies what is missing and returns the preview that was applied. Safe to run again. Settings first, then the shop records, so a stop half way leaves a state the next run completes.
 */
export async function runLegacyImport(g = globalThis.game) {
  if (g?.user?.isGM !== true) throw Error('GM only.');
  const result = previewLegacyImport(g);
  const {plan, writes} = result;
  for (const w of writes) await g.settings.set(ID, w.key, w.value);
  await queueShops(async () => {
    for (const x of plan.shops) await writeShop(x.record, {log: x.log});
    for (const x of plan.services) await writeService(x.record, {log: x.log});
    if (plan.meta.lists.length || plan.meta.retiredIds.length) {
      const meta = readMeta();
      await writeMeta({retiredIds: [...meta.retiredIds, ...plan.meta.retiredIds], lists: [...meta.lists, ...plan.meta.lists]});
    }
  });
  return result;
}

/** The first run, once per world: copies, then remembers that it ran. Later runs are the GM's choice (Maintenance). */
export async function firstLegacyImport(g = globalThis.game) {
  if (g?.user?.isGM !== true) return null;
  if (g.settings.get(ID, IMPORT_SETTING)?.done === true) return null;
  const result = await runLegacyImport(g);
  await g.settings.set(ID, IMPORT_SETTING, {done: true, at: Date.now(), summary: result.summary});
  return result;
}
export const hasLegacyData = (g = globalThis.game) => Boolean(legacyShopsJournal(g));
