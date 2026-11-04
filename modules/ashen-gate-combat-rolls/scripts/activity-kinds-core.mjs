/* ---- 0.42.0 Which dnd5e activities the panel takes over, and the small summaries the panel and the history read from them (pure; no Foundry globals). ----
   dnd5e 6.0.6 rolls healing and damage of heal, save and damage activities with Activity#rollDamage (module/documents/activity/mixin.mjs), which builds a
   DamageRoll process config and calls `CONFIG.Dice.DamageRoll.build`; `dnd5e.preRollDamageV2` fires with `config.subject` = the activity. HealActivity#getDamageConfig
   (module/data/activity/heal-data.mjs) returns `rolls: []` when `healing.formula` is empty and sets `critical.allow: false`; SaveActivity and DamageActivity use the
   base `getDamageConfig` over `damage.parts`. An activity with nothing to roll (cast, utility, summon, enchant, forward, a save with no damage...) therefore reaches the
   hook with no rolls, or never reaches it, and is left to dnd5e. */

export const TAKEN_TYPES = Object.freeze(['attack', 'heal', 'save', 'damage']);
/** The kind of a rollable activity, or null. */
export function activityKind(activity) {
  const t = activity?.type;
  if (!TAKEN_TYPES.includes(t) || typeof activity.rollDamage !== 'function' || !activity.item) return null;
  return t;
}
/** A pre-roll damage config the panel may take over for a heal, save or damage activity: something is actually there to roll. */
export function rollableConfig(config) {
  const kind = activityKind(config?.subject);
  if (!kind || kind === 'attack') return false;
  return Array.isArray(config.rolls) && config.rolls.length > 0 && config.rolls.every(r => r && (Array.isArray(r.parts) || typeof r.formula === 'string'));
}

/** Words that change between damage and healing. */
export const KIND_WORDS = Object.freeze({
  damage: {noun: 'Damage', roll: 'Roll damage', done: 'DAMAGE ROLLED', critDone: 'CRITICAL HIT: DAMAGE ROLLED', icon: 'fa-droplet', title: 'Damage', posted: 'Posted to chat.'},
  heal: {noun: 'Healing', roll: 'Roll healing', done: 'HEALING ROLLED', critDone: 'HEALING ROLLED', icon: 'fa-heart-pulse', title: 'Healing', posted: 'Posted to chat.'}
});
export const wordsFor = kind => KIND_WORDS[kind === 'heal' ? 'heal' : 'damage'];

/** The save line of a save activity: the DC and the ability names dnd5e shows on its card, and what a successful save does. Null for anything else. */
export function saveInfo(activity, abilityLabel = x => x) {
  if (activity?.type !== 'save') return null;
  const dc = Number(activity.save?.dc?.value);
  const abilities = [...(activity.save?.ability ?? [])].map(a => abilityLabel(a)).filter(Boolean);
  if (!Number.isFinite(dc) && !abilities.length) return null;
  return {dc: Number.isFinite(dc) ? dc : null, abilities, onSave: ['half', 'none', 'full'].includes(activity.damage?.onSave) ? activity.damage.onSave : ''};
}
/** Target descriptors dnd5e puts on the message (`system.targets`); names only, never an AC. Works for the pre-roll message config (`data.system`) and a ChatMessage. */
export function targetNames(message) {
  const list = message?.data?.system?.targets ?? message?.system?.targets ?? [];
  return (Array.isArray(list) ? list : [...list]).map(t => String(t?.name ?? '').trim()).filter(Boolean);
}

/** One attack roll for the history: the d20 faces (kept or not) and the total. */
export function rollSummary(d20, total, label = '', kept = true) {
  return {label, dice: (d20?.results ?? []).map(r => ({v: r.value, kept: r.kept !== false})), total: Number.isFinite(total) ? total : null, kept};
}
/** The history outcome of an attack result (the same words as the panel's banner). */
export function entryOutcome(a) {
  if (!a) return 'unknown';
  if (a.isCritical) return 'crit';
  if (a.isFumble || a.d20?.natural === 1) return 'fumble';
  return ['hit', 'miss', 'mixed'].includes(a.hit?.overall) ? a.hit.overall : 'unknown';
}
/** The damage or healing part of a history entry from the posted rolls: `typeLabel(type)` names a type. */
export function effectSummary(results, kind, typeLabel = x => x) {
  const parts = (results ?? []).map(r => ({formula: String(r.formula ?? ''), total: Number(r.total) || 0, type: typeLabel(r.type) || ''}));
  return {kind: kind === 'heal' ? 'healing' : 'damage', total: parts.reduce((n, p) => n + p.total, 0), crit: (results ?? []).some(r => r.critical), parts};
}
