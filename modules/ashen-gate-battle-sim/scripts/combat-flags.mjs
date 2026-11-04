/**
 * Combat features the sim understands beyond attacks and saves: reactions that change an attack (Shield, Absorb Elements,
 * Parry), survive-at-1-HP (Relentless Endurance), Sneak Attack, an extra action (Action Surge) and bonus-action movement
 * (Cunning Action). Pure: plain objects in, plain data out, no Foundry globals. Not a shared file (Battle Sim only); the
 * content validator imports the problem checks, so the flag shapes below are checked the same way in the data and at run time.
 *
 * Two ways to read a feature, in this order:
 *   1. The public flag under `flags.ashen-gate-battle-sim` (a plain property read, never getFlag), for pack creatures and for any
 *      player-character item the GM flags by hand. A present but invalid flag is ignored and reported ("Needs data"); the content
 *      validator treats it as fatal. Shapes follow DATA_CONTRACT_DRAFT.md (reaction, onDefeat) and add three small ones.
 *   2. dnd5e's own structure on the item, for imported player characters that carry no flags: the item's system.identifier
 *      together with the activity type, activation, uses and ActiveEffects. A name or identifier alone is never enough, and a
 *      feature whose structure does not say what it does (a Parry with no AC effect) is not read at all: it needs the flag.
 *
 * Flags:
 *   reaction     {trigger: "attackHitSelf", attackKind?: "any|melee|ranged", effect: {kind: "acBonus", value: 1-10}
 *                 | {kind: "reduceDamage", formula} | {kind: "halveDamage"}, note?}
 *                 acBonus and reduceDamage come from the draft; halveDamage (resistance to the triggering attack) is a proposed
 *                 addition for Absorb Elements. Draft kinds redirectAttack, moveSelf and text validate but are not simulated.
 *   onDefeat     {trigger: "wouldReachZero", kind: "surviveAt", setHp: 1, maxDamage?: 1-100}. Without maxDamage the 2024 rule for
 *                 Relentless Endurance applies: it fails only against damage that kills outright (the damage left after 0 HP is
 *                 at least the hit point maximum). Spent through the item's own uses. Kind "burst" validates but is not simulated.
 *   sneakAttack  {activity?: "<id of the item's damage activity>"}: once a turn, extra damage from that activity on a hit with a
 *                 finesse or ranged weapon, with advantage or with an ally of the attacker within 5 ft of the target.
 *   extraAction  {count: 1}: spends the item's uses to take one more action (Action Surge).
 *   bonusMove    {dash?: bool, disengage?: bool, hide?: bool}: Dash or Disengage as a bonus action (Cunning Action). Hide is accepted
 *                 and not simulated.
 */
export const NS = 'ashen-gate-battle-sim';
export const FEATURE_KEYS = Object.freeze(['reaction', 'onDefeat', 'sneakAttack', 'extraAction', 'bonusMove']);

const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
const closed = (o, keys, at, out) => { for (const k of Object.keys(o)) if (!keys.includes(k)) out.push(`${at}: unknown key "${k}"`); };
const whole = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

/** Plain-property read of one of the five flags (the module may not be active, so never getFlag). */
export const flagOf = (item, key) => item?.flags?.[NS]?.[key];

const REACTION_KINDS = ['acBonus', 'reduceDamage', 'halveDamage', 'redirectAttack', 'moveSelf', 'text'];
export const SIMULATED_REACTION_KINDS = Object.freeze(['acBonus', 'reduceDamage', 'halveDamage']);
export function reactionProblems(f) {
  const out = [], at = 'reaction';
  if (!isObj(f)) return [`${at} must be an object`];
  closed(f, ['trigger', 'range', 'attackKind', 'effect', 'note'], at, out);
  if (f.trigger !== 'attackHitSelf') out.push(`${at}.trigger must be "attackHitSelf" (the only trigger the sim reads)`);
  if (f.attackKind !== undefined && !['any', 'melee', 'ranged'].includes(f.attackKind)) out.push(`${at}.attackKind must be any, melee or ranged`);
  if (f.range !== undefined && !(whole(f.range, 5, 60) && f.range % 5 === 0)) out.push(`${at}.range must be a multiple of 5 from 5 to 60`);
  if (f.note !== undefined && !(typeof f.note === 'string' && f.note.length <= 80)) out.push(`${at}.note must be text of at most 80 characters`);
  const e = f.effect;
  if (!isObj(e)) { out.push(`${at}.effect must be an object`); return out; }
  if (!REACTION_KINDS.includes(e.kind)) { out.push(`${at}.effect.kind must be one of ${REACTION_KINDS.join(', ')}`); return out; }
  closed(e, ['kind', 'value', 'formula', 'feet', 'provokes', 'activity'], `${at}.effect`, out);
  if (e.kind === 'acBonus' && !whole(e.value, 1, 10)) out.push(`${at}.effect.value must be a whole number from 1 to 10`);
  if (e.kind === 'reduceDamage' && !(typeof e.formula === 'string' && /^[0-9dD+\-*() @a-z.]+$/.test(e.formula) && e.formula.trim())) out.push(`${at}.effect.formula must be a dice formula`);
  return out;
}
export function onDefeatProblems(f) {
  const out = [], at = 'onDefeat';
  if (!isObj(f)) return [`${at} must be an object`];
  closed(f, ['trigger', 'kind', 'setHp', 'maxDamage', 'radius', 'activity'], at, out);
  if (f.kind === 'burst') { if (f.trigger !== 'reachesZero') out.push(`${at}.trigger must be "reachesZero" for a burst`); return out; }
  if (f.kind !== 'surviveAt') return [...out, `${at}.kind must be "surviveAt" or "burst"`];
  if (f.trigger !== 'wouldReachZero') out.push(`${at}.trigger must be "wouldReachZero" for surviveAt`);
  if (f.setHp !== 1) out.push(`${at}.setHp must be 1`);
  if (f.maxDamage !== undefined && !whole(f.maxDamage, 1, 100)) out.push(`${at}.maxDamage must be a whole number from 1 to 100`);
  return out;
}
export function sneakAttackProblems(f) {
  const out = [];
  if (!isObj(f)) return ['sneakAttack must be an object'];
  closed(f, ['activity'], 'sneakAttack', out);
  if (f.activity !== undefined && !(typeof f.activity === 'string' && f.activity)) out.push('sneakAttack.activity must be the id of a damage activity on the item');
  return out;
}
export function extraActionProblems(f) {
  const out = [];
  if (!isObj(f)) return ['extraAction must be an object'];
  closed(f, ['count'], 'extraAction', out);
  if (f.count !== 1) out.push('extraAction.count must be 1');
  return out;
}
export function bonusMoveProblems(f) {
  const out = [];
  if (!isObj(f)) return ['bonusMove must be an object'];
  closed(f, ['dash', 'disengage', 'hide'], 'bonusMove', out);
  for (const k of ['dash', 'disengage', 'hide']) if (f[k] !== undefined && typeof f[k] !== 'boolean') out.push(`bonusMove.${k} must be true or false`);
  if (!['dash', 'disengage', 'hide'].some(k => f[k] === true)) out.push('bonusMove must turn on at least one of dash, disengage, hide');
  return out;
}
const CHECKS = {reaction: reactionProblems, onDefeat: onDefeatProblems, sneakAttack: sneakAttackProblems, extraAction: extraActionProblems, bonusMove: bonusMoveProblems};
/** Problems (strings) with any of the five flags on an item-like object. Empty when valid or absent. Read-only. */
export function featureProblems(item) {
  const out = [];
  for (const k of FEATURE_KEYS) { const f = flagOf(item, k); if (f !== undefined) out.push(...CHECKS[k](f)); }
  return out;
}
/** Problems that need the item's activities and effects: sneakAttack.activity must be a damage activity of the item. */
export function featureReferenceProblems(item) {
  const f = flagOf(item, 'sneakAttack');
  if (!isObj(f) || f.activity === undefined) return [];
  const acts = activitiesOf(item);
  const a = acts.find(x => (x._id ?? x.id) === f.activity || x.key === f.activity);
  return a && a.type === 'damage' ? [] : [`sneakAttack.activity names "${f.activity}", which is not a damage activity on this item`];
}

/** Activities of an item-like object as an array: a Collection/Map of documents, an array, or the pack record's object keyed by id. */
export function activitiesOf(item) {
  const a = item?.system?.activities;
  if (!a) return [];
  if (a.values) return [...a.values()];
  if (Array.isArray(a)) return a;
  return Object.entries(a).map(([k, v]) => ({...v, key: k}));
}
const effectsOf = item => { const e = item?.effects; return e?.values ? [...e.values()] : Array.isArray(e) ? e : []; };
const changesOf = e => { const c = e?.system?.changes ?? e?.changes ?? []; return c?.values ? [...c.values()] : Array.isArray(c) ? c : []; };
const slugOf = item => String(item?.system?.identifier || '').toLowerCase();

/**
 * dnd5e's own structure, read for imported player characters. Each reader returns the feature or null; none of them looks at the
 * name, and an identifier alone is never enough (the structure must agree).
 */
export const STRUCTURE = Object.freeze({
  /** A reaction activity with a linked effect adding to Armor Class (Shield): +AC against the attack that triggered it. */
  reactionFromEffects(item) {
    const reacts = activitiesOf(item).filter(a => a.activation?.type === 'reaction');
    if (!reacts.length) return null;
    const effs = effectsOf(item);
    for (const e of effs) for (const c of changesOf(e)) {
      if (c.key === 'system.attributes.ac.bonus' && Number(c.value) >= 1 && Number(c.value) <= 10) return {trigger: 'attackHitSelf', attackKind: 'any', effect: {kind: 'acBonus', value: Number(c.value)}, activityId: reacts[0]._id ?? reacts[0].id};
      if (/^system\.traits\.dr\.value$/.test(c.key) && String(c.value ?? '').trim()) return {trigger: 'attackHitSelf', attackKind: 'any', effect: {kind: 'halveDamage', types: String(c.value).split(/[,\s]+/).filter(Boolean)}, activityId: reacts[0]._id ?? reacts[0].id};
    }
    return null;
  },
  /** dnd5e's identifier relentless-endurance together with limited uses: survive at 1 HP once per rest. */
  surviveFromUses(item) {
    if (slugOf(item) !== 'relentless-endurance') return null;
    const u = item.system?.uses;
    return u && Number(u.max) > 0 ? {trigger: 'wouldReachZero', kind: 'surviveAt', setHp: 1} : null;
  },
  /** Identifier sneak-attack together with a damage activity: its damage is the extra damage. */
  sneakFromDamage(item) {
    if (slugOf(item) !== 'sneak-attack') return null;
    const a = activitiesOf(item).find(x => x.type === 'damage');
    return a ? {activity: a._id ?? a.id} : null;
  },
  /** Identifier action-surge together with a limited-use activity. */
  surgeFromUses(item) {
    if (slugOf(item) !== 'action-surge') return null;
    const u = item.system?.uses;
    return u && Number(u.max) > 0 && activitiesOf(item).length ? {count: 1} : null;
  },
  /** Identifier cunning-action together with an activity that takes a bonus action: Dash and Disengage. */
  bonusMoveFromActivation(item) {
    if (slugOf(item) !== 'cunning-action') return null;
    return activitiesOf(item).some(a => a.activation?.type === 'bonus') ? {dash: true, disengage: true} : null;
  }
});

/**
 * The combat features of an actor's items. Returns
 * {reactions: [{item, ...reaction, source}], survive: {item, maxDamage, source} | null, sneak: {item, activity, source} | null,
 *  surge: {item, source} | null, bonusMove: {dash, disengage, hide, item, source} | null, problems: [{feature, problem}]}
 * An invalid flag goes to `problems` and the feature is not read at all (never repaired).
 */
export function readFeatures(items) {
  const out = {reactions: [], survive: null, sneak: null, surge: null, bonusMove: null, problems: []};
  for (const item of items ?? []) {
    const bad = [...featureProblems(item), ...featureReferenceProblems(item)];
    for (const p of bad) out.problems.push({feature: item.name, problem: p});
    const ok = k => flagOf(item, k) !== undefined && !(CHECKS[k](flagOf(item, k)).length) && !(k === 'sneakAttack' && featureReferenceProblems(item).length);
    const pick = (key, structured) => ok(key) ? {...flagOf(item, key), source: 'flag'} : flagOf(item, key) === undefined ? ((r) => (r ? {...r, source: 'data'} : null))(structured(item)) : null;
    const r = pick('reaction', STRUCTURE.reactionFromEffects);
    if (r && SIMULATED_REACTION_KINDS.includes(r.effect.kind)) out.reactions.push({item, ...r, activityId: r.activityId ?? activitiesOf(item).find(a => a.activation?.type === 'reaction')?._id ?? activitiesOf(item).find(a => a.activation?.type === 'reaction')?.id});
    const d = pick('onDefeat', STRUCTURE.surviveFromUses);
    if (d && d.kind === 'surviveAt' && !out.survive) out.survive = {item, maxDamage: d.maxDamage ?? null, source: d.source};
    const s = pick('sneakAttack', STRUCTURE.sneakFromDamage);
    if (s && !out.sneak) out.sneak = {item, activity: s.activity ?? (activitiesOf(item).find(a => a.type === 'damage')?._id ?? activitiesOf(item).find(a => a.type === 'damage')?.id), source: s.source};
    const x = pick('extraAction', STRUCTURE.surgeFromUses);
    if (x && !out.surge) out.surge = {item, activityId: activitiesOf(item)[0]?._id ?? activitiesOf(item)[0]?.id, source: x.source};
    const b = pick('bonusMove', STRUCTURE.bonusMoveFromActivation);
    if (b && !out.bonusMove) out.bonusMove = {dash: b.dash === true, disengage: b.disengage === true, hide: b.hide === true, item, source: b.source};
  }
  return out;
}

/* ---------- Pure decisions ---------- */

/**
 * Whether a reaction is used against a hit. `hit` is {total, ac, nat20, damage (expected or rolled), hp (current incl. temp)}.
 * acBonus: only when it turns a hit into a miss (never against a natural 20). halveDamage and reduceDamage (`reduction`):
 * when they save at least a quarter of the target's current hit points or keep it from dropping to 0. Returns {use, why}.
 */
export function decideReaction({effect, total, ac, nat20, damage = 0, hp, reduction = 0, typeCovered = true}) {
  if (effect.kind === 'acBonus') {
    if (nat20) return {use: false, why: 'a natural 20 hits whatever the Armor Class'};
    if (!(total >= ac)) return {use: false, why: 'the attack already missed'};
    return total < ac + effect.value ? {use: true, why: `+${effect.value} AC turns the ${total} into a miss against AC ${ac + effect.value}`} : {use: false, why: `${total} still hits AC ${ac + effect.value}`};
  }
  const saved = effect.kind === 'halveDamage' ? (typeCovered ? Math.floor(damage / 2) : 0) : Math.min(damage, reduction);
  if (!(saved > 0)) return {use: false, why: 'it would save nothing'};
  if (saved >= hp * 0.25 || damage - saved < hp && damage >= hp) return {use: true, why: `it saves ${saved} of ${damage} damage against ${hp} HP`};
  return {use: false, why: `saving ${saved} of ${damage} damage is not worth the reaction at ${hp} HP`};
}

/** Does the Relentless-style survive effect apply to this damage? `after0` is the damage left after the target reaches 0 HP. */
export function surviveApplies({amount, hp, max, maxDamage = null}) {
  if (!(amount >= hp) || !(hp > 0)) return {applies: false, why: ''};
  if (maxDamage !== null) return amount <= maxDamage ? {applies: true, why: `${amount} damage is within its limit of ${maxDamage}`} : {applies: false, why: `${amount} damage is over its limit of ${maxDamage}`};
  const left = amount - hp;
  return left >= max ? {applies: false, why: `${left} damage is left after 0 HP, at least its maximum of ${max}, so it is killed outright`} : {applies: true, why: `${left} damage is left after 0 HP, less than its maximum of ${max}, so it is not killed outright`};
}

/** Sneak Attack condition (2024): advantage on the roll, or an ally of the attacker within 5 ft of the target who is not incapacitated; never with disadvantage. */
export function sneakApplies({advantage, disadvantage, allyAdjacent, weaponOk, used}) {
  if (used) return {applies: false, why: 'already used this turn'};
  if (!weaponOk) return {applies: false, why: 'the weapon is not finesse or ranged'};
  if (disadvantage) return {applies: false, why: 'the attack has disadvantage'};
  if (advantage) return {applies: true, why: 'the attack has advantage'};
  if (allyAdjacent) return {applies: true, why: 'an ally is within 5 ft of the target'};
  return {applies: false, why: 'no advantage and no ally within 5 ft of the target'};
}
