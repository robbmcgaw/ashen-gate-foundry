/**
 * The Ashen Gate combat data contract (ag-combat-data/1): validators and readers for the public flags saveEnds and multiattack
 * (on Items), useHint and spellPrefs (on Items) and targeting (on the Actor). Pure and read-only: they report problems and never repair anything. Shared file: Battle Sim and Utilities carry
 * byte-identical copies (scripts/check.mjs compares them and fails if this file mentions a Foundry global).
 *
 * Multiattack data: the public flag `flags.ashen-gate-battle-sim.multiattack` on a Multiattack or Extra Attack feature.
 *   {"options": [ [entry, entry, ...], ... ]}   each inner list is one way to spend the action, in order
 *   entry = {"attack": "Bite", "count": 2}                        two Bite attacks
 *         | {"any": ["Greatsword", "Heavy Crossbow"], "count": 2}  two attacks, each either weapon, in any combination
 *         | {"any": "*", "count": 2}                              two attacks with any of the creature's own attacks
 * `attack` and `any` name other attack features on the same creature (case does not matter). count is 1 to 6.
 */
export const RULES_REVISION = 3;
/** Flag scope of the contract. Readers use item.flags[CONTRACT_NAMESPACE] directly where the module may not be active. */
export const CONTRACT_NAMESPACE = 'ashen-gate-battle-sim';
export const MAX_ENTRY_ALTERNATIVES = 32;
export const MAX_VARIANTS = 64;

const nameOk = n => typeof n === 'string' && n.trim().length > 0;
export function validEntry(c) {
  if (!c || !Number.isInteger(c.count) || c.count < 1 || c.count > 6) return false;
  if ('attack' in c) return nameOk(c.attack);
  return c.any === '*' || (Array.isArray(c.any) && c.any.length > 0 && c.any.every(nameOk));
}
export function validMultiattack(flag) {
  return Boolean(flag) && Array.isArray(flag.options) && flag.options.length > 0 && flag.options.every(seq => Array.isArray(seq) && seq.length > 0 && seq.every(validEntry));
}


const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const flagValue = x => (Array.isArray(x) ? x : x?.flags?.[CONTRACT_NAMESPACE]?.saveEnds);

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


/* ---------- useHint (on the Item that has limited uses or a recharge) ---------- */
/**
 * flags.ashen-gate-battle-sim.useHint: {priority: "spend" | "save", minTargets?: 1-6, hpBelowPct?: 1-100, roundAtLeast?: 1-20, note?: text up to 80}.
 * "save" holds the ability until every stated condition holds; "spend" (use it as soon as it is available) allows no conditions.
 * It only states intent: whether the ability is available always comes from the Item's own uses (dnd5e), never from this flag.
 */
export const USE_HINT_NOTE_MAX = 80;
const isObj = x => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const whole = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const closedKeys = (o, keys, at, out) => { for (const k of Object.keys(o)) if (!keys.includes(k)) out.push(`${at}: unknown key "${k}"`); };
const hasLimitedUses = item => { const m = String(item?.system?.uses?.max ?? '').trim(); return m !== '' && m !== '0'; };

/** Problems with the useHint flag on an Item (empty when valid or absent). The Item must have limited uses: a hint without them means nothing. */
export function useHintProblems(item) {
  const f = item?.flags?.[CONTRACT_NAMESPACE]?.useHint;
  if (f === undefined) return [];
  if (!isObj(f)) return ['useHint must be an object'];
  const out = [];
  closedKeys(f, ['priority', 'minTargets', 'hpBelowPct', 'roundAtLeast', 'note'], 'useHint', out);
  if (!['spend', 'save'].includes(f.priority)) out.push('useHint.priority must be "spend" or "save"');
  if (f.minTargets !== undefined && !whole(f.minTargets, 1, 6)) out.push('useHint.minTargets must be a whole number from 1 to 6');
  if (f.hpBelowPct !== undefined && !whole(f.hpBelowPct, 1, 100)) out.push('useHint.hpBelowPct must be a whole number from 1 to 100');
  if (f.roundAtLeast !== undefined && !whole(f.roundAtLeast, 1, 20)) out.push('useHint.roundAtLeast must be a whole number from 1 to 20');
  if (f.note !== undefined && !(typeof f.note === 'string' && f.note.trim() && f.note.length <= USE_HINT_NOTE_MAX)) out.push(`useHint.note must be text of 1 to ${USE_HINT_NOTE_MAX} characters`);
  if (f.priority === 'spend' && ['minTargets', 'hpBelowPct', 'roundAtLeast'].some(k => f[k] !== undefined)) out.push('useHint with priority "spend" cannot have conditions (nothing to hold for)');
  if (!hasLimitedUses(item)) out.push('useHint is on an Item with no limited uses (system.uses.max); a hint without a limited use means nothing');
  return out;
}
/** The valid useHint of an Item, or null (invalid data is never used). */
export const useHintFor = item => (item?.flags?.[CONTRACT_NAMESPACE]?.useHint !== undefined && useHintProblems(item).length === 0 ? item.flags[CONTRACT_NAMESPACE].useHint : null);
/**
 * Why a "save" ability is held back now, or null when it may be used. `hpPct` is the user's own HP percentage, `round` the combat round and
 * `targets` how many enemies the ability would hit (null when that does not apply, as for a single-target ability: minTargets is then ignored).
 */
export function useHintHold(hint, {hpPct = 100, round = 1, targets = null} = {}) {
  if (!hint || hint.priority !== 'save') return null;
  if (hint.roundAtLeast !== undefined && round < hint.roundAtLeast) return `waiting for round ${hint.roundAtLeast} (it is round ${round})`;
  if (hint.hpBelowPct !== undefined && hpPct > hint.hpBelowPct) return `waiting until its HP is at or below ${hint.hpBelowPct}% (it is at ${Math.round(hpPct)}%)`;
  if (hint.minTargets !== undefined && targets !== null && targets < hint.minTargets) return `waiting for ${hint.minTargets} or more targets (${targets} now)`;
  return null;
}
/** What the hint says in words: the note if there is one, else the stated conditions. */
export function useHintText(hint) {
  if (!hint) return '';
  if (hint.note) return hint.note;
  if (hint.priority !== 'save') return 'use when available';
  const c = [];
  if (hint.minTargets !== undefined) c.push(`${hint.minTargets}+ targets`);
  if (hint.hpBelowPct !== undefined) c.push(`HP at or below ${hint.hpBelowPct}%`);
  if (hint.roundAtLeast !== undefined) c.push(`round ${hint.roundAtLeast} or later`);
  return c.length ? `hold until ${c.join(', ')}` : 'hold';
}

/* ---------- targeting (on the Actor) ---------- */
/**
 * flags.ashen-gate-battle-sim.targeting on the Actor: {order: [selector, ...] (1 to 4), sticky?: bool (default false), avoidDowned?: bool (default true)}.
 * A selector is {by} or, for "class", {by: "class", any: [dnd5e class identifiers]}. The first selector that matches any legal target narrows the
 * choice to the targets it matches, the next breaks ties, and the last must be one that always has an answer. "Healer" is not a field on a player
 * character: it is {by: "class", any: ["cleric", "druid"]} in the creature's own list. "marked" and "lastAttacker" are answered by the module that
 * runs the rules (see markedBy below for "marked"); a module that cannot tell supplies no answer, and the selector is then skipped like any
 * selector nothing matches.
 */
export const TARGET_SELECTORS = Object.freeze(['nearest', 'lowestHp', 'lowestHpPct', 'lowestAc', 'highestAc', 'concentrating', 'class', 'notRestrained', 'marked', 'lastAttacker']);
const TOTAL_SELECTORS = Object.freeze(['nearest', 'lowestHp', 'lowestHpPct', 'lowestAc', 'highestAc']);
export const CLASS_IDENTIFIERS = Object.freeze(['artificer', 'barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin', 'ranger', 'rogue', 'sorcerer', 'warlock', 'wizard']);

/** Problems with a targeting flag value (empty when valid). */
export function targetingFlagProblems(f) {
  if (f === undefined) return [];
  if (!isObj(f)) return ['targeting must be an object'];
  const out = [];
  closedKeys(f, ['order', 'sticky', 'avoidDowned'], 'targeting', out);
  for (const k of ['sticky', 'avoidDowned']) if (f[k] !== undefined && typeof f[k] !== 'boolean') out.push(`targeting.${k} must be true or false`);
  if (!Array.isArray(f.order) || f.order.length < 1 || f.order.length > 4) { out.push('targeting.order must be a list of 1 to 4 selectors'); return out; }
  f.order.forEach((s, i) => {
    const at = `targeting.order[${i}]`;
    if (!isObj(s)) { out.push(`${at} must be an object`); return; }
    closedKeys(s, ['by', 'any'], at, out);
    if (!TARGET_SELECTORS.includes(s.by)) { out.push(`${at}.by must be one of ${TARGET_SELECTORS.join(', ')}`); return; }
    if (s.by === 'class') {
      if (!Array.isArray(s.any) || !s.any.length) out.push(`${at}.any must be a non-empty list of class identifiers`);
      else {
        for (const c of s.any) if (!CLASS_IDENTIFIERS.includes(c)) out.push(`${at}.any names "${c}", which is not a dnd5e class identifier (${CLASS_IDENTIFIERS.join(', ')})`);
        if (new Set(s.any).size !== s.any.length) out.push(`${at}.any names a class twice`);
      }
    } else if (s.any !== undefined) out.push(`${at}.any is only for "class"`);
  });
  const last = f.order[f.order.length - 1];
  if (isObj(last) && TARGET_SELECTORS.includes(last.by) && !TOTAL_SELECTORS.includes(last.by)) out.push(`targeting.order must end with one of ${TOTAL_SELECTORS.join(', ')} so there is always an answer`);
  return out;
}
/** Problems with the targeting flag on an Actor-like object (empty when valid or absent). */
export const targetingProblems = actor => targetingFlagProblems(actor?.flags?.[CONTRACT_NAMESPACE]?.targeting);
/** The valid targeting of an Actor, or null. */
export const targetingFor = actor => (actor?.flags?.[CONTRACT_NAMESPACE]?.targeting !== undefined && targetingProblems(actor).length === 0 ? actor.flags[CONTRACT_NAMESPACE].targeting : null);

const BEST = {
  nearest: {label: 'nearest', value: c => (Number.isFinite(c.distFt) ? c.distFt : Infinity)},
  lowestHp: {label: 'lowest HP', value: c => Number(c.hp)},
  lowestHpPct: {label: 'lowest HP%', value: c => (Number(c.maxHp) > 0 ? Number(c.hp) / Number(c.maxHp) : Infinity)},
  lowestAc: {label: 'lowest AC', value: c => (Number.isFinite(c.ac) ? c.ac : Infinity)},
  highestAc: {label: 'highest AC', value: c => (Number.isFinite(c.ac) ? -c.ac : Infinity)}
};
const MATCH = {
  concentrating: {label: 'concentrating', test: c => c.concentrating === true},
  notRestrained: {label: 'not restrained', test: c => c.restrained !== true},
  marked: {label: 'marked', test: c => c.marked === true},
  lastAttacker: {label: 'the one that last hit it', test: c => c.lastAttacker === true}
};
const downed = c => !(Number(c.hp) > 0);
/**
 * Picks among legal targets by a valid targeting flag. `candidates`: [{id, name, distFt, hp, maxHp, ac, concentrating, classes: [identifiers],
 * restrained, marked?, lastAttacker?}]. `previousId` is the target it had last (used only with sticky). Returns {pick, reason, ranked} where
 * ranked is the candidates in the order the rules would choose them; pick is null only when there are no candidates. Nothing is written.
 */
export function rankTargets(targeting, candidates, {previousId = null} = {}) {
  const all = Array.isArray(candidates) ? candidates.filter(Boolean) : [];
  if (!all.length) return {pick: null, reason: 'no legal target', ranked: []};
  const finish = (pool, trail) => {
    const key = c => [BEST.nearest.value(c), String(c.id)];
    const ranked = [...pool].sort((a, b) => key(a)[0] - key(b)[0] || key(a)[1].localeCompare(key(b)[1]));
    return {pick: ranked[0], trail, ranked};
  };
  let pool = all;
  const trail = [];
  if (targeting?.avoidDowned !== false) { const up = pool.filter(c => !downed(c)); if (up.length && up.length < pool.length) { pool = up; trail.push('skipping downed creatures'); } }
  if (targeting?.sticky === true && previousId !== null) { const prev = pool.find(c => c.id === previousId); if (prev) return {pick: prev, reason: 'keeps its previous target', ranked: [prev, ...pool.filter(c => c !== prev)]}; }
  const rest = [];
  for (const sel of targeting?.order ?? []) {
    if (pool.length < 2) break;
    const best = BEST[sel.by];
    if (best) {
      const vals = pool.map(best.value), top = Math.min(...vals);
      const next = pool.filter((c, i) => vals[i] === top);
      if (next.length < pool.length) { pool = next; rest.push(best.label); }
      continue;
    }
    const m = sel.by === 'class' ? {label: `${sel.any.join(' or ')}`, test: c => (c.classes ?? []).some(x => sel.any.includes(String(x).toLowerCase()))} : MATCH[sel.by];
    if (!m) continue;
    const next = pool.filter(m.test);
    if (next.length && next.length < pool.length) { pool = next; rest.push(m.label); }
  }
  const r = finish(pool, trail);
  const why = rest.length ? rest.join(', then ') : 'nearest';
  return {pick: r.pick, reason: why, ranked: r.ranked};
}

/* ---------- "marked": a target carrying an effect of this creature's concentration spell ---------- */
const listOf = c => (c && typeof c.values === 'function' ? [...c.values()] : Array.isArray(c) ? c : []);
const hasStatus = (e, id) => { const s = e?.statuses; return typeof s?.has === 'function' ? s.has(id) : Array.isArray(s) && s.includes(id); };
const within = (uuid, parent) => typeof uuid === 'string' && typeof parent === 'string' && parent !== '' && (uuid === parent || uuid.startsWith(`${parent}.`));
const dnd5eOf = e => (isObj(e?.flags?.dnd5e) ? e.flags.dnd5e : {});
const text = v => (typeof v === 'string' && v !== '' ? v : null);
/**
 * What a creature's own items and concentration are, as plain facts: {itemUuids: [uuid of each owned Item], concentration: [{uuid, itemUuid, dependents: [uuid]}]}
 * for each active effect with the "concentrating" status. dnd5e 6.0.6 keeps the Item a concentration effect is for in flags.dnd5e.item and, from older
 * data, the effects that depend on it in flags.dnd5e.dependents. Plain property reads only. `actor` is an Actor-like object.
 */
export function concentrationFacts(actor) {
  const items = listOf(actor?.items);
  const itemUuids = items.map(i => text(i?.uuid)).filter(Boolean);
  const concentration = listOf(actor?.effects).filter(e => e && e.disabled !== true && e.active !== false && hasStatus(e, 'concentrating')).map(e => {
    const f = dnd5eOf(e), ref = isObj(f.item) ? f.item : {};
    const own = items.find(i => i?.id !== undefined && i.id === ref.id);
    return {uuid: text(e.uuid), itemUuid: text(own?.uuid) ?? (itemUuids.includes(ref.uuid) ? ref.uuid : null), dependents: (Array.isArray(f.dependents) ? f.dependents : []).map(d => text(d?.uuid)).filter(Boolean)};
  });
  return {itemUuids, concentration};
}
/**
 * Is this effect (on some other creature) one of the caster's concentration effects' dependants? True when BOTH hold:
 *   1. its origin is an Item owned by the caster: system.origin.activity, system.origin.item or the effect's origin is that Item or one of its activities; and
 *   2. it is linked to a concentration effect of the caster, by any of dnd5e 6.0.6's links: flags.dnd5e.dependentOn or system.origin.effect names the
 *      concentration effect, the concentration effect lists it in flags.dnd5e.dependents, or it comes from the very Item the concentration is for.
 * A disabled effect never counts. Examples: Hex, Hunter's Mark, Faerie Fire.
 */
export function isMarkedBy(facts, effect) {
  if (!facts || !effect || effect.disabled === true || effect.active === false) return false;
  const so = isObj(effect.system?.origin) ? effect.system.origin : {};
  const origins = [so.activity, so.item, effect.origin];
  if (!facts.itemUuids.some(u => origins.some(o => within(o, u)))) return false;
  const links = [text(dnd5eOf(effect).dependentOn), text(so.effect)].filter(Boolean);
  const named = (link, uuid) => uuid !== null && (link === uuid || (link.startsWith('.') && uuid.endsWith(link)));
  return facts.concentration.some(c => links.some(l => named(l, c.uuid))
    || (text(effect.uuid) !== null && c.dependents.includes(effect.uuid))
    || (c.itemUuid !== null && origins.some(o => within(o, c.itemUuid))));
}
/** Is `target` (an Actor-like object) marked by `caster`: does it carry such an effect of the caster's concentration? Never throws on odd data. */
export function markedBy(caster, target) {
  try {
    const facts = concentrationFacts(caster);
    return facts.concentration.length > 0 && listOf(target?.effects).some(e => isMarkedBy(facts, e));
  } catch { return false; }
}

/* ---------- spellPrefs (on the caster's Spellcasting feat) ---------- */
/**
 * flags.ashen-gate-battle-sim.spellPrefs on the Actor's Spellcasting feat: {opener?: "control"|"attack"|"buff"|"summon",
 * prefer?: [{spell, when: "opener"|"anytime"|"belowHalf"|"afterRound1"}] (up to 8, in order), avoid?: [spell names],
 * keepConcentration?: bool (default true)}. Spells are named by the exact name of a spell Item on the same Actor. It is an ordering only:
 * spell lists, slots, uses and concentration stay dnd5e's, and a spell with no uses left is skipped by the usual availability check.
 */
export const SPELL_OPENERS = Object.freeze(['control', 'attack', 'buff', 'summon']);
export const SPELL_WHEN = Object.freeze(['opener', 'anytime', 'belowHalf', 'afterRound1']);
export const MAX_PREFER = 8;
/**
 * Which spellPrefs.opener category a spell option belongs to, from dnd5e's activity type: `type` is the activity type, `appliesCondition` whether a linked
 * effect applies a condition/status, `hasDamage` whether it deals damage, `affects` the activity's target type (target.affects.type).
 *   control: a save activity whose linked effect applies a condition (its damage, if any, is not the point)
 *   attack:  an attack or damage activity, or a save activity that deals damage and applies no condition
 *   buff:    a utility, enchant or heal activity (not one aimed at enemies)
 *   summon:  a summon activity
 * Anything else belongs to no category (null).
 */
export function spellOpenerCategory({type, appliesCondition = false, hasDamage = false, affects = ''} = {}) {
  if (type === 'attack' || type === 'damage') return 'attack';
  if (type === 'save') return appliesCondition ? 'control' : hasDamage ? 'attack' : null;
  if (type === 'utility' || type === 'enchant' || type === 'heal') return affects === 'enemy' ? null : 'buff';
  if (type === 'summon') return 'summon';
  return null;
}
const lower = s => String(s ?? '').trim().toLowerCase();
/** Is this the Actor's Spellcasting feat (the only place the flag may sit)? */
export const isSpellcastingFeat = item => item?.type !== 'spell' && (lower(item?.name) === 'spellcasting' || lower(item?.system?.identifier) === 'spellcasting');
/**
 * Problems with the spellPrefs flag on an Item (empty when valid or absent). `spellNames` are the names of the spell Items on the same Actor; when given, every
 * name in prefer and avoid must be one of them (case does not matter).
 */
export function spellPrefsProblems(item, {spellNames} = {}) {
  const f = item?.flags?.[CONTRACT_NAMESPACE]?.spellPrefs;
  if (f === undefined) return [];
  if (!isObj(f)) return ['spellPrefs must be an object'];
  const out = [];
  closedKeys(f, ['opener', 'prefer', 'avoid', 'keepConcentration'], 'spellPrefs', out);
  if (!isSpellcastingFeat(item)) out.push('spellPrefs belongs on the Actor\'s Spellcasting feat');
  if (f.opener !== undefined && !SPELL_OPENERS.includes(f.opener)) out.push(`spellPrefs.opener must be one of ${SPELL_OPENERS.join(', ')}`);
  if (f.keepConcentration !== undefined && typeof f.keepConcentration !== 'boolean') out.push('spellPrefs.keepConcentration must be true or false');
  const known = Array.isArray(spellNames) ? new Set(spellNames.map(lower)) : null;
  const named = (n, at) => {
    if (typeof n !== 'string' || !n.trim()) { out.push(`${at} must be the exact name of a spell Item on the Actor`); return false; }
    if (known && !known.has(lower(n))) out.push(`${at} names "${n}", which is not a spell Item on this Actor`);
    return true;
  };
  const prefer = [];
  if (f.prefer !== undefined) {
    if (!Array.isArray(f.prefer)) out.push('spellPrefs.prefer must be a list');
    else {
      if (f.prefer.length > MAX_PREFER) out.push(`spellPrefs.prefer has more than ${MAX_PREFER} entries`);
      f.prefer.forEach((p, i) => {
        const at = `spellPrefs.prefer[${i}]`;
        if (!isObj(p)) { out.push(`${at} must be an object`); return; }
        closedKeys(p, ['spell', 'when'], at, out);
        if (named(p.spell, `${at}.spell`)) prefer.push(lower(p.spell));
        if (!SPELL_WHEN.includes(p.when)) out.push(`${at}.when must be one of ${SPELL_WHEN.join(', ')}`);
      });
    }
  }
  if (f.avoid !== undefined) {
    if (!Array.isArray(f.avoid)) out.push('spellPrefs.avoid must be a list of spell names');
    else f.avoid.forEach((n, i) => { if (named(n, `spellPrefs.avoid[${i}]`) && prefer.includes(lower(n))) out.push(`spellPrefs names "${n}" in both prefer and avoid`); });
  }
  return out;
}
/** The valid spellPrefs of an Item, or null. */
export const spellPrefsFor = (item, opts) => (item?.flags?.[CONTRACT_NAMESPACE]?.spellPrefs !== undefined && spellPrefsProblems(item, opts).length === 0 ? item.flags[CONTRACT_NAMESPACE].spellPrefs : null);
const whenHolds = (when, {round, hpPct}) => (when === 'anytime' ? true : when === 'opener' ? round <= 1 : when === 'belowHalf' ? hpPct <= 50 : when === 'afterRound1' ? round >= 2 : false);
/**
 * What valid spellPrefs mean for a caster right now. `ctx`: {round, hpPct, concentrating}. Returns
 * {preferNow: [spell names in order, lower case], preferOpener: [the "opener" entries among them, only in round 1], avoid: Set (lower case),
 *  keepConcentration: bool, opener (as written), openerNow (the opener while it is round 1, else null), blocks(spell) -> reason | null} where spell is {name, concentration}: a spell to avoid, or a new concentration spell while it keeps its concentration.
 */
export function spellPrefsView(prefs, {round = 1, hpPct = 100, concentrating = false} = {}) {
  const avoid = new Set((prefs?.avoid ?? []).map(lower));
  const preferNow = (prefs?.prefer ?? []).filter(p => whenHolds(p.when, {round, hpPct})).map(p => lower(p.spell));
  const keep = prefs?.keepConcentration !== false && concentrating === true;
  return {
    preferNow, avoid, keepConcentration: keep, opener: prefs?.opener ?? null,
    preferOpener: (prefs?.prefer ?? []).filter(p => p.when === 'opener' && round <= 1).map(p => lower(p.spell)), openerNow: round <= 1 ? prefs?.opener ?? null : null,
    blocks: spell => (avoid.has(lower(spell?.name)) ? 'it is on its avoid list' : keep && spell?.concentration === true ? 'it is already concentrating and keeps that concentration' : null)
  };
}
