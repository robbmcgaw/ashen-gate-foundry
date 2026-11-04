/**
 * Foundry side of reading what the Party Fund saved inside Ashen Gate | Utilities (rules in legacy-core.mjs). Read-only on the
 * Utilities side: its settings and stash history are never changed or deleted. Everything is copied under this module's id, matched
 * by permanent id, so this can run again at any time without duplicating or overwriting. The purse itself needs no copy: it is the
 * coins of the party stash character, which stays where it is.
 *
 * Settings of an inactive module are not registered, so a saved value is read from the world settings storage.
 */
import {ID, LEGACY_ID, FUND_LOG_CAP} from './core.mjs';
import {planSettings, planLog, importSummary} from './legacy-core.mjs';

export const IMPORT_SETTING = 'legacyImport';
export const LOG_SETTING = 'fundLog';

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

/** What would be copied right now: {plan, writes, summary, nothing}. Reads only. */
export function previewLegacyImport(g = globalThis.game) {
  const saved = legacySetting('stashHistory', g).value;
  const plan = planLog({legacyLog: Array.isArray(saved) ? saved : [], ownLog: ownLogOf(g)});
  const writes = planSettings({legacy: key => legacySetting(key, g), own: key => ownSetting(key, g)});
  return {plan, writes, summary: importSummary(plan, writes), nothing: plan.nothing && !writes.length};
}
/** GM only. Copies what is missing and returns the preview that was applied. Safe to run again. Settings first, then the log. */
export async function runLegacyImport(g = globalThis.game) {
  if (g?.user?.isGM !== true) throw Error('GM only.');
  const result = previewLegacyImport(g);
  for (const w of result.writes) await g.settings.set(ID, w.key, w.value);
  if (result.plan.log.length) {
    const merged = [...ownLogOf(g), ...result.plan.log].sort((a, b) => (Number(a.realTime) || 0) - (Number(b.realTime) || 0)).slice(-FUND_LOG_CAP);
    await g.settings.set(ID, LOG_SETTING, merged);
  }
  return result;
}
/** The first run, once per world; later runs are the GM's choice (the Log tab's Utilities data). */
export async function firstLegacyImport(g = globalThis.game) {
  if (g?.user?.isGM !== true) return null;
  if (g.settings.get(ID, IMPORT_SETTING)?.done === true) return null;
  const result = await runLegacyImport(g);
  await g.settings.set(ID, IMPORT_SETTING, {done: true, at: Date.now(), summary: result.summary});
  return result;
}
export const hasLegacyData = (g = globalThis.game) => legacySetting('stashHistory', g).found || legacySetting('purseVoteRequired', g).found;
/**
 * Is Utilities still running its own Party Fund (0.48.x registers `exchangeFeePercent`; 0.49.0 and later do not)? Two modules serving
 * the same purse would double every coin move, so while this is true the Party Fund stays quiet and tells the GM to update Utilities.
 */
export function legacyFundLive(g = globalThis.game) {
  try {
    if (g?.modules?.get?.(LEGACY_ID)?.active !== true) return false;
    if (g.settings?.settings?.has?.(`${LEGACY_ID}.exchangeFeePercent`) !== true) return false;
    const features = legacySetting('features', g).value;
    return !(features && typeof features === 'object' && features.stashFund === false);
  } catch { return false; }
}
