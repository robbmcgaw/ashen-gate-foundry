/**
 * Conditions and effects: the 2024 consequences of a status on rolls, the immunity filter, and how an activity's effect links
 * and a duration are read. Pure; the Foundry side (creating and removing ActiveEffects) is in foundry-world.mjs.
 *
 * Consequences follow the 2024 condition rules. dnd5e 6.0.6 does not automate them (it gives Disadvantage on a restrained
 * creature's Dexterity saves and speed 0 for some conditions, nothing else), so the sim passes advantage and disadvantage to
 * the rolls itself. Both sources set together cancel, as in the rules, so a rule dnd5e also applies is never counted twice.
 */
export const INCAPACITATING = Object.freeze(['incapacitated', 'paralyzed', 'stunned', 'unconscious', 'petrified']);
/** Conditions that make Strength and Dexterity saving throws fail automatically. */
export const AUTO_FAIL_STR_DEX = Object.freeze(['paralyzed', 'stunned', 'unconscious', 'petrified']);
/** Conditions that give attackers Advantage against the creature. */
export const ADVANTAGE_AGAINST = Object.freeze(['blinded', 'restrained', 'paralyzed', 'stunned', 'unconscious', 'petrified']);
/** Conditions that give the creature Disadvantage on its own attack rolls. */
export const DISADVANTAGE_OWN = Object.freeze(['blinded', 'poisoned', 'restrained', 'prone']);
/** Conditions that reduce Speed to 0 (dnd5e does this itself through prepared data; listed here for the AI and reports). */
export const SPEED_ZERO = Object.freeze(['grappled', 'paralyzed', 'petrified', 'restrained', 'unconscious']);

const has = (c, s) => (c?.statuses ?? []).includes(s);
const condsOf = (c, s) => (c?.conds ?? []).filter(x => x.status === s);

/**
 * Advantage, Disadvantage and automatic critical hits for one attack roll. `attacker` and `target` are snapshots with
 * .id .statuses .conds [{status, sourceId}]; `distFt` is the gap between them; `sees(sourceId)` says whether the attacker can
 * see the source of its Frightened condition (line of sight). Returns the reasons so reports can show them.
 */
export function attackMods({attacker, target, distFt, ranged = false, sees = () => true}) {
  const advantage = [], disadvantage = [];
  for (const s of DISADVANTAGE_OWN) if (has(attacker, s)) disadvantage.push(`attacker is ${s}`);
  for (const f of condsOf(attacker, 'frightened')) if (f.sourceId && sees(f.sourceId)) { disadvantage.push('attacker is frightened and sees the source'); break; }
  const grapplers = condsOf(attacker, 'grappled');
  if (grapplers.length && !grapplers.some(g => g.sourceId === target?.id)) disadvantage.push('attacker is grappled and the target is not its grappler');
  if (has(attacker, 'invisible')) advantage.push('attacker is invisible');
  for (const s of ADVANTAGE_AGAINST) if (has(target, s)) advantage.push(`target is ${s}`);
  if (has(target, 'prone')) { if (distFt <= 5 && !ranged) advantage.push('target is prone and within 5 ft'); else disadvantage.push('target is prone and not within melee reach'); }
  if (has(target, 'invisible')) disadvantage.push('target is invisible');
  const autoCrit = distFt <= 5 && (has(target, 'paralyzed') || has(target, 'unconscious'));
  return {advantage, disadvantage, autoCrit, adv: advantage.length > 0 && disadvantage.length === 0, dis: disadvantage.length > 0 && advantage.length === 0, flat: advantage.length > 0 && disadvantage.length > 0};
}

/** Does this creature fail a saving throw with the ability automatically? */
export function autoFailSave(c, ability) {
  return (ability === 'str' || ability === 'dex') && AUTO_FAIL_STR_DEX.find(s => has(c, s)) || null;
}

/** Statuses of an effect that the target is not immune to. `immune` is the target's condition immunities (traits.ci). */
export function applicableStatuses(statuses, immune) {
  const set = new Set(immune ?? []);
  return { applies: statuses.filter(s => !set.has(s)), blocked: statuses.filter(s => set.has(s)) };
}

/** Condition immunities from an actor's data: system.traits.ci.value as a Set, array or object. Never throws. */
export function conditionImmunities(actor) {
  const v = actor?.system?.traits?.ci?.value;
  if (!v) return [];
  if (v instanceof Set || Array.isArray(v)) return [...v];
  if (typeof v === 'object') return Object.keys(v).filter(k => v[k]);
  return [];
}

const PSEUDO = new Set(['sourceStart', 'sourceEnd', 'targetStart', 'targetEnd']);
const UNIT_ROUNDS = {rounds: 1, round: 1, minutes: 10, minute: 10, hours: 600, hour: 600, days: 14400, day: 14400, seconds: 1 / 6, turns: 1};
/**
 * When an effect ends, as the sim understands dnd5e's duration data: {edge: 'sourceStart'|'sourceEnd'|'targetStart'|'targetEnd',
 * rounds: n} or null for no end. The core expiries turnStart and turnEnd belong to the effect's bearer (the target).
 */
export function expiryOf(duration = {}) {
  const x = duration.expiry;
  if (PSEUDO.has(x)) return {edge: x, rounds: null};
  if (x === 'turnStart') return {edge: 'targetStart', rounds: null};
  if (x === 'turnEnd') return {edge: 'targetEnd', rounds: null};
  const v = Number(duration.value), f = UNIT_ROUNDS[duration.units];
  if (Number.isFinite(v) && v > 0 && f) return {edge: null, rounds: Math.max(1, Math.round(v * f))};
  return null;
}

/**
 * The effect links of an activity: [{id, onSave}] from its `effects` field. onSave false (an entry for a save activity)
 * means the effect applies only on a failed save; any other value applies on every outcome of the roll.
 */
export function effectLinks(activity) {
  const list = activity?.applicableEffects ?? activity?.effects;
  const arr = list?.values ? [...list.values()] : Array.isArray(list) ? list : [];
  return arr.map(e => ({id: e._id ?? e.id, onSave: e.onSave, link: e})).filter(e => e.id);
}

/** The escape check of a grapple or restraint: a numeric DC on a check activity of the same item (no activation). */
export function escapeInfo(item) {
  const acts = item?.system?.activities;
  const list = acts?.values ? [...acts.values()] : [];
  for (const a of list) {
    if (a.type !== 'check') continue;
    const dc = Number(a.check?.dc?.formula);
    if (!Number.isFinite(dc) || dc <= 0) continue;
    if (a.activation?.type) continue;
    const assoc = a.check?.associated;
    const skills = assoc?.values ? [...assoc.values()] : Array.isArray(assoc) ? assoc : [];
    return {dc, ability: a.check?.ability || 'str', skills: skills.length ? skills : ['ath', 'acr']};
  }
  return null;
}

/** Statuses that need an escape action to leave. */
export const ESCAPABLE = Object.freeze(['grappled', 'restrained']);

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const flagValue = x => (Array.isArray(x) ? x : x?.getFlag?.('ashen-gate-battle-sim', 'saveEnds') ?? x?.flags?.['ashen-gate-battle-sim']?.saveEnds);

/**
 * Problems with the save-ends data on an Item (public contract `flags.ashen-gate-battle-sim.saveEnds`): a list of strings, empty
 * when the data is valid or absent. Accepts the Item or the flag value. When the Item has effects, each entry must name one of them.
 * Read-only; it never repairs anything.
 */
export function saveEndsProblems(itemOrFlag) {
  const flag = flagValue(itemOrFlag);
  if (flag === undefined || flag === null) return [];
  if (!Array.isArray(flag) || !flag.length) return ['saveEnds must be a non-empty list'];
  const effs = itemOrFlag?.effects, known = effs && (effs.values || Array.isArray(effs)) ? new Set((effs.values ? [...effs.values()] : Array.isArray(effs) ? effs : []).map(e => e._id ?? e.id)) : null;
  const out = [];
  flag.forEach((e, i) => {
    const at = `saveEnds[${i}]`;
    if (!e || typeof e !== 'object') { out.push(`${at} must be an object`); return; }
    if (typeof e.effect !== 'string' || !e.effect) out.push(`${at}.effect must be the _id of an effect on the Item`);
    else if (known && !known.has(e.effect)) out.push(`${at}.effect names an effect the Item does not have`);
    if (!ABILITIES.includes(e.ability)) out.push(`${at}.ability must be one of ${ABILITIES.join(', ')}`);
    if (!(typeof e.dc === 'number' && Number.isFinite(e.dc) && e.dc >= 1 && e.dc <= 40)) out.push(`${at}.dc must be a number from 1 to 40`);
    if (e.timing !== 'turnEnd') out.push(`${at}.timing must be "turnEnd"`);
  });
  const ids = flag.map(e => e?.effect).filter(Boolean);
  if (new Set(ids).size !== ids.length) out.push('saveEnds names the same effect twice');
  return out;
}
export const validSaveEnds = itemOrFlag => saveEndsProblems(itemOrFlag).length === 0;
/** The valid save-ends entry for an effect id on an Item, or null (invalid data is never used). */
export function saveEndsFor(item, effectId) {
  if (!validSaveEnds(item)) return null;
  const f = flagValue(item);
  return f?.find(e => e.effect === effectId) ?? null;
}
