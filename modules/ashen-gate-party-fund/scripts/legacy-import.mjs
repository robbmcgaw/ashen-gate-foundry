/**
 * Foundry side of adopting what Ashen Gate | Utilities saved for the purse and the stash (rules in legacy-core.mjs). Read-only on the
 * Utilities side: its settings and stash history are never changed or deleted. Everything is copied under this module's id, matched
 * by permanent id, so this can run again at any time without duplicating or overwriting. The purse and the stash themselves need
 * no copy: they are the coins and items of the stash character, which stays exactly where it is (no Actor is written).
 *
 * Settings of an inactive module are not registered, so a saved value is read from the world settings storage.
 */
import {ID, LEGACY_ID, FUND_LOG_CAP} from './core.mjs';
import {STASH_HISTORY_CAP} from './stash-core.mjs';
import {planSettings, planLog, planStashHistory, importSummary} from './legacy-core.mjs';

export const IMPORT_SETTING = 'legacyImport';
/** Set once the stash has been adopted from Utilities (the first run); later copies are the GM's choice. */
export const ADOPT_SETTING = 'stashAdoption';
export const LOG_SETTING = 'fundLog';
export const STASH_LOG_SETTING = 'stashHistory';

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
const ownLogOf = g => { try { const v = g.settings.get(ID, LOG_SETTING); return Array.isArray(v) ? v : []; } catch { return []; } };

const ownStashOf = g => { try { const v = g.settings.get(ID, STASH_LOG_SETTING); return Array.isArray(v) ? v : []; } catch { return []; } };
const utilitiesActive = g => { try { return g?.modules?.get?.(LEGACY_ID)?.active === true; } catch { return false; } };
const stashFeatureOff = g => { const f = legacySetting('features', g).value; return Boolean(f) && typeof f === 'object' && f.stashFund === false; };

/** What would be copied right now: {plan, stash, writes, summary, nothing}. Reads only. `first` is the one-time adoption (electrum is refreshed from Utilities while it is active). */
export function previewLegacyImport(g = globalThis.game, {first = false} = {}) {
  const saved = legacySetting('stashHistory', g).value, legacyLog = Array.isArray(saved) ? saved : [];
  const plan = planLog({legacyLog, ownLog: ownLogOf(g)});
  const stash = planStashHistory({legacyLog, ownHistory: ownStashOf(g)});
  const writes = planSettings({legacy: key => legacySetting(key, g), own: key => ownSetting(key, g), refreshElectrum: first && utilitiesActive(g), stashOff: stashFeatureOff(g)});
  return {plan, stash, writes, summary: importSummary(plan, writes, stash), nothing: plan.nothing && stash.nothing && !writes.length};
}
/** GM only. Copies what is missing and returns the preview that was applied. Safe to run again. Settings first, then the coin log, then the stash history. */
export async function runLegacyImport(g = globalThis.game, {first = false} = {}) {
  if (g?.user?.isGM !== true) throw Error('GM only.');
  const result = previewLegacyImport(g, {first});
  for (const w of result.writes) await g.settings.set(ID, w.key, w.value);
  const byTime = (a, b) => (Number(a.realTime) || 0) - (Number(b.realTime) || 0);
  if (result.plan.log.length) await g.settings.set(ID, LOG_SETTING, [...ownLogOf(g), ...result.plan.log].sort(byTime).slice(-FUND_LOG_CAP));
  if (result.stash.history.length) await g.settings.set(ID, STASH_LOG_SETTING, [...ownStashOf(g), ...result.stash.history].sort(byTime).slice(-STASH_HISTORY_CAP));
  return result;
}
/**
 * The first run, once per world (until the stash is adopted): copies what Utilities saved. Later runs are the GM's choice (the Purse tab's
 * Utilities data). Idempotent and re-runnable: only what is missing is added, so a world that ran the purse-only copy of an earlier
 * Party Fund adopts the stash now without repeating it.
 */
export async function firstLegacyImport(g = globalThis.game) {
  if (g?.user?.isGM !== true) return null;
  if (g.settings.get(ID, ADOPT_SETTING)?.done === true) return null;
  const result = await runLegacyImport(g, {first: true});
  const mark = {done: true, at: Date.now(), summary: result.summary};
  await g.settings.set(ID, ADOPT_SETTING, mark);
  if (g.settings.get(ID, IMPORT_SETTING)?.done !== true) await g.settings.set(ID, IMPORT_SETTING, mark);
  return result;
}
export const hasLegacyData = (g = globalThis.game) => ['stashHistory', 'purseVoteRequired', 'stashEnabled', 'stashVoteRequired'].some(key => legacySetting(key, g).found);
/**
 * Is Utilities still running its own stash (0.50.x and earlier register `stashEnabled`; the version that handed the stash to this
 * module does not)? Two modules serving the same stash would move every item twice (two sheet-drop hooks, two Dock entries), so
 * while this is true the Party Fund stays quiet and tells the GM to update Utilities. A Utilities whose stash feature the GM switched
 * off serves nothing, so it does not count.
 */
export function legacyFundLive(g = globalThis.game) {
  try {
    if (g?.modules?.get?.(LEGACY_ID)?.active !== true) return false;
    if (g.settings?.settings?.has?.(`${LEGACY_ID}.stashEnabled`) !== true) return false;
    return !stashFeatureOff(g);
  } catch { return false; }
}
