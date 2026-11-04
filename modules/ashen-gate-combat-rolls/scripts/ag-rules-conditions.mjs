/**
 * Conditions and effects: the 2024 consequences of a status on rolls, the immunity filter, and how an activity's effect links
 * and a duration are read. Pure: plain data in, plain data out, no Foundry or dnd5e globals. Shared file: Battle Sim and
 * Utilities carry byte-identical copies (scripts/check.mjs compares them and fails if this file mentions a Foundry global).
 * The Foundry side (creating and removing ActiveEffects) is in each module's own glue.
 *
 * Consequences follow the 2024 condition rules. dnd5e 6.0.6 does not automate them (it gives Disadvantage on a restrained
 * creature's Dexterity saves and speed 0 for some conditions, nothing else), so the sim passes advantage and disadvantage to
 * the rolls itself. Both sources set together cancel, as in the rules, so a rule dnd5e also applies is never counted twice.
 */
import {CONTRACT_NAMESPACE, saveEndsFor, saveEndsProblems} from './ag-rules-contracts.mjs';

export const RULES_REVISION = 1;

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

/**
 * Which of the sim's own effects is due to end, and why. `fx` is the effect's record (edge, rounds, round, actingId, sourceId,
 * sourceName, statuses, saveEnds); `event` is 'turnStart' or 'turnEnd' for the creature `actorId` (round is the current round),
 * or 'roundStart' for effects counted in rounds; `bearerId` is the creature carrying the effect and `bearerState` its state
 * ('up' when it can act). `sourceState` is {state, incapacitated} for the creature that applied it, or null when it is gone.
 * An effect never ends on the turn edge it was applied on. A grapple also ends when its grappler is down, dead or
 * incapacitated. Returns {why} when the effect ends, {save: {ability, dc}} when the bearer must roll its save-ends save at the
 * end of its turn, or null when nothing is due.
 */
export function effectDue({fx, event, actorId, bearerId, round, bearerState, sourceState = null}) {
  if (!fx) return null;
  if (event === 'turnStart' || event === 'turnEnd') {
    const start = event === 'turnStart';
    let why = null;
    if (fx.edge === (start ? 'targetStart' : 'targetEnd') && bearerId === actorId) why = start ? 'the start of its turn' : 'the end of its turn';
    else if (fx.edge === (start ? 'sourceStart' : 'sourceEnd') && fx.sourceId === actorId) why = `${start ? 'the start' : 'the end'} of ${fx.sourceName}'s turn`;
    if (why && !start && fx.actingId === actorId && fx.round === round) why = null;
    if (!why && !start && bearerId === actorId && fx.saveEnds && bearerState === 'up' && !(fx.actingId === actorId && fx.round === round)) return {save: {ability: fx.saveEnds.ability, dc: fx.saveEnds.dc}};
    if (!why && start && (fx.statuses ?? []).includes('grappled')) {
      if (sourceState && (sourceState.state !== 'up' || sourceState.incapacitated)) why = `${fx.sourceName} can no longer hold it`;
    }
    return why ? {why} : null;
  }
  if (event === 'roundStart' && fx.rounds && round - fx.round >= fx.rounds) return {why: 'its duration ran out'};
  return null;
}

/**
 * Which of an activity's linked effects apply to a target, and what each needs. `links` are the activity's effect links with the
 * Item's effect already looked up by the caller: [{id, onSave, found, name, statuses}] (found false when the Item has no such
 * effect). `failed` is true or false for a saving throw, null for an attack: a link with onSave false applies only when failed
 * is not false, so it leaves no entry at all otherwise. `immune` are the target's condition immunities, `sourceId` the creature
 * applying the effect (one stack per source and status set: the returned `key`), `targetName` the target's name for reasons,
 * and `item` the Item carrying the effects, read for its name, its escape check and its save-ends data.
 * Returns one entry per remaining link, in order:
 *   not applied: {effectId, apply: false, name, reason} (plus `statuses` when the target is immune to all of them)
 *   applied:     {effectId, apply: true, name, statuses, applies, blocked, key, escape, escapeMissing, saveEnds, saveEndsProblem}
 * where `saveEnds` is the valid save-ends entry for the effect or null and `saveEndsProblem` says why present data was ignored.
 */
export function planEffectApplication({links, failed, immune, sourceId, targetName, item}) {
  const plan = [];
  for (const l of links ?? []) {
    if (l.onSave === false && failed === false) continue;
    if (!l.found) { plan.push({effectId: l.id, apply: false, name: 'Linked effect', reason: `${item.name} links an effect it does not have, so nothing was applied.`}); continue; }
    const name = l.name, statuses = [...(l.statuses ?? [])];
    const {applies, blocked} = applicableStatuses(statuses, immune);
    if (statuses.length && !applies.length) { plan.push({effectId: l.id, apply: false, name, statuses, reason: `${targetName} is immune to ${blocked.join(' and ')}`}); continue; }
    const key = `${sourceId}|${(applies.length ? applies : [name]).join(',')}`;
    const escape = applies.some(s => ESCAPABLE.includes(s)) ? escapeInfo(item) : null;
    const saveEnds = saveEndsFor(item, l.id);
    const saveEndsProblem = !saveEnds && item.getFlag?.(CONTRACT_NAMESPACE, 'saveEnds') !== undefined && saveEndsProblems(item).length ? saveEndsProblems(item)[0] : null;
    plan.push({effectId: l.id, apply: true, name, statuses, applies, blocked, key, escape, escapeMissing: applies.some(s => ESCAPABLE.includes(s)) && !escape, saveEnds, saveEndsProblem});
  }
  return plan;
}

/**
 * The result of a saving throw against a DC. `auto` is truthy when the creature fails automatically (a condition such as
 * paralyzed on a Strength or Dexterity save). `lrLeft` is the Legendary Resistance uses the creature has left (null or 0 for
 * none) and `lrAllowed` whether the sim's rules let it use them (default true). A failed save spends one use and counts as a
 * success. Returns {success, spendLegendary, legendary: {left} | null} where `left` is the uses remaining after the spend.
 */
export function saveOutcome({total, dc, auto = null, lrLeft = null, lrAllowed = true}) {
  let success = !auto && total >= dc, legendary = null, spendLegendary = false;
  if (!success && lrAllowed !== false && lrLeft > 0) { spendLegendary = true; success = true; legendary = {left: lrLeft - 1}; }
  return {success, spendLegendary, legendary};
}

/**
 * The 2024 death-save consequences of damage, for a creature that makes death saves. `amount` is the damage actually dealt,
 * `hp0` and `temp0` its hit points and temporary hit points before, `now` its hit points after, `max` its hit point maximum,
 * `failures` its death save failures so far and `crit` whether the hit was a critical hit. Damage that drops a creature to 0 HP
 * and leaves at least its maximum over kills it outright; damage at 0 HP is one failed death save (two for a critical hit),
 * and damage of at least the maximum kills. Returns {failures, changed}; failures never pass 3.
 */
export function deathDamageOutcome({amount, hp0, temp0 = 0, now, max, failures = 0, crit = false}) {
  if (!(amount > 0)) return {failures, changed: false};
  let next = failures;
  if (hp0 > 0 && now === 0) { if (amount - temp0 - hp0 >= max) next = 3; }
  else if (hp0 === 0 && now === 0) next = amount >= max ? 3 : Math.min(3, failures + (crit ? 2 : 1));
  return {failures: next, changed: next !== failures};
}
