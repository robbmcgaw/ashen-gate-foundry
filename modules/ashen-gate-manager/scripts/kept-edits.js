/**
 * Kept edits (0.108.1). With "Also update Actors from the package" an Actor field the GM changed is kept when the package has not
 * changed it since the last import. That used to be silent; these helpers name each kept field in readable words so the preview can
 * list it and offer "Use the package value". Pure; the Node suite covers it. Art paths never come through here (art is always yours).
 */
import {ITEM_FLAG_NAMESPACES, parseItemFlagPath} from './item-flags.js';
export const DISPOSITIONS = {'-2': 'Secret', '-1': 'Hostile', '0': 'Neutral', '1': 'Friendly'};
const NOT_OPT_IN = new Set(['system.details.biography.value']); // the GM's notes: listed as kept, never offered for replacement
const words = s => String(s).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[._]+/g, ' ').trim().toLowerCase();
const sentence = s => s.charAt(0).toUpperCase() + s.slice(1);

export function keptLabel(path) {
  const flag = parseItemFlagPath(path); // 0.108.2: "Battle Sim multiattack on Multiattack"
  if (flag) return `${ITEM_FLAG_NAMESPACES[flag.namespace]} ${words(flag.flagKey)} on ${flag.itemKey.replace(/^[^:]*:/, '').replace(/#(\d+)$/, ' #$1')}`;
  if (path === 'prototypeToken.disposition') return 'Token disposition';
  if (path === 'name') return 'Name';
  if (path === 'system.details.biography.value') return 'Biography';
  if (path.startsWith('prototypeToken.')) return sentence(`token ${words(path.slice('prototypeToken.'.length))}`);
  return sentence(words(path.replace(/^system\./, '')));
}
export function keptValue(path, value, fallback) {
  if (path === 'prototypeToken.disposition' && Object.prototype.hasOwnProperty.call(DISPOSITIONS, String(value))) return DISPOSITIONS[String(value)];
  return fallback(value);
}
export const canUsePackageValue = path => !NOT_OPT_IN.has(path);
/** One kept edit as the preview and the report carry it. */
export const keptEdit = (path, live, incoming, fallback, use = false) =>
  ({path, label: keptLabel(path), live: keptValue(path, live, fallback), package: keptValue(path, incoming, fallback), use, canUse: canUsePackageValue(path)});
/** "Token disposition is Neutral (the package says Hostile); …" for the edits that stay kept. */
export const keptSentence = edits => edits.map(e => `${e.label} is ${e.live} (the package says ${e.package})`).join('; ');

/** The opt-in choices as {recordId: [paths]} (GM only upstream); anything malformed is dropped. */
export function useMap(value) {
  const out = {};
  if (value && typeof value === 'object') for (const [id, paths] of Object.entries(value)) if (Array.isArray(paths)) out[id] = paths.filter(p => typeof p === 'string');
  return out;
}
/** Plan-level summary of the edits the GM chose to replace: {actors, fields: [{label, actors}]}. null when none. */
export function replacementSummary(rows) {
  const byLabel = new Map(); let actors = 0;
  for (const r of rows) {
    const used = (r.keptEdits ?? []).filter(e => e.use);
    if (!used.length) continue;
    actors++;
    for (const e of used) byLabel.set(e.label, (byLabel.get(e.label) ?? 0) + 1);
  }
  return actors ? {actors, fields: [...byLabel].map(([label, n]) => ({label, actors: n}))} : null;
}
export const replacementText = s => `${s.actors} Actor${s.actors === 1 ? '' : 's'} will have your edits replaced by the package value: ${s.fields.map(f => `${f.label} (${f.actors})`).join(', ')}.`;
