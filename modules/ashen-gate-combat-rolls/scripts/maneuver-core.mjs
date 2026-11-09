/* ---- 0.9.0 Maneuver prompt: the pure rules (no Foundry globals). ----
   A Fighter with maneuvers is asked "Use a maneuver?" in the attack panel after a hit. This file decides who is asked, which maneuvers are listed and whether
   Superiority Dice remain. It only reads the actor; nothing is written and nothing is spent here (the panel uses a maneuver through dnd5e when the player clicks).
   A maneuver is recognised by the same rule order the Character Hub uses (a small copy, so Combat Rolls stays standalone):
     1. system.type.value 'class' with system.type.subtype 'maneuver';
     2. granted by an Item whose system.identifier is 'maneuver-options' (flags.dnd5e.advancementOrigin);
     3. system.identifier starts 'maneuver-' (not 'maneuver-options' itself);
     4. last resort, only on a Fighter: a name starting 'Maneuver:'. */

const OPTIONS_ID = 'maneuver-options';
const idOf = item => String(item?.system?.identifier ?? '').toLowerCase();
const all = coll => { try { return [...(coll ?? [])]; } catch { return []; } };

/** The character has a Fighter class Item (identifier 'fighter'). */
export const isFighter = actor => all(actor?.items).some(i => i?.type === 'class' && idOf(i) === 'fighter');

/** True when the feature Item is a maneuver. `fighter` enables the name fallback; `actor` resolves the granting Item. */
export function isManeuver(item, actor, fighter = false) {
  try {
    if (!item || item.type !== 'feat') return false;
    if (idOf(item) === OPTIONS_ID) return false; // the granting feature is not itself a maneuver, even though dnd5e types it class/maneuver
    const t = item.system?.type;
    if (t?.value === 'class' && t?.subtype === 'maneuver') return true;
    const origin = item.flags?.dnd5e?.advancementOrigin, granter = origin ? actor?.items?.get?.(String(origin).split('.')[0]) : null;
    if (granter && granter !== item && idOf(granter) === OPTIONS_ID) return true;
    const id = idOf(item);
    if (id.startsWith('maneuver-') && id !== OPTIONS_ID) return true;
    return fighter && /^maneuver:\s/i.test(String(item.name ?? ''));
  } catch { return false; }
}

const activitiesOf = item => { try { const a = item?.system?.activities; return a ? (typeof a.contents !== 'undefined' ? [...a.contents] : [...a]) : []; } catch { return []; } };

/** What the Item's own first activity says about its cost: 'Reaction', 'Bonus Action', 'Action' or '' (special, none or not set). */
export function activationTag(item) {
  const type = String(activitiesOf(item).find(a => a?.activation)?.activation?.type ?? '').toLowerCase();
  if (type === 'reaction') return 'Reaction';
  if (type === 'bonus') return 'Bonus Action';
  if (type === 'action') return 'Action';
  return '';
}

/* ---- 0.9.2 Timing of each maneuver (2024 Battle Master). The prompt appears after a hit, so every non-reaction maneuver is listed as a memory aid, but each says
   when it is really used. dnd5e's activation gives only the action cost (most dice are "special"), so the timing is a small explicit table keyed by name (case and
   punctuation ignored). An unknown maneuver (homebrew, renamed) gets the neutral tag 'Maneuver', never a guessed 'On hit'. 'On hit' is listed first; the rest are the
   "Also available" group. */
export const TIMING = Object.freeze({
  hit: 'On hit', before: 'Before the hit', instead: 'Instead of an attack', move: 'When you move', check: 'On a check', bonus: 'Bonus Action', reaction: 'Reaction', other: 'Maneuver'
});
const T = TIMING;
/** 2024: Disarming, Distracting, Goading, Grappling, Maneuvering, Menacing, Pushing, Sweeping and Trip are used as a hit lands; Precision is declared after the d20 but
 *  before the result is known; Lunging (reach) and Feinting (Bonus Action, Advantage) are declared before the attack roll; Commander's Strike replaces one attack. */
export const MANEUVER_TIMING = Object.freeze({
  'Ambush': T.check, 'Bait and Switch': T.move, "Commander's Strike": T.instead, 'Commanding Presence': T.check, 'Disarming Attack': T.hit,
  'Distracting Strike': T.hit, 'Evasive Footwork': T.move, 'Feinting Attack': T.before, 'Goading Attack': T.hit, 'Grappling Strike': T.hit,
  'Lunging Attack': T.before, 'Maneuvering Attack': T.hit, 'Menacing Attack': T.hit, 'Parry': T.reaction, 'Precision Attack': T.before,
  'Pushing Attack': T.hit, 'Rally': T.bonus, 'Riposte': T.reaction, 'Sweeping Attack': T.hit, 'Tactical Assessment': T.check, 'Trip Attack': T.hit
});
const key = n => String(n ?? '').toLowerCase().replace(/^maneuver:\s*/, '').replace(/[^a-z0-9]/g, '');
const TABLE = new Map(Object.entries(MANEUVER_TIMING).map(([n, t]) => [key(n), t]));

/** The timing tag for a maneuver name: from the table, else 'Maneuver'. */
export const timingOf = name => TABLE.get(key(name)) ?? T.other;

/** The action cost shown beside the timing: the Item's own activation ('Bonus Action' or 'Action'), else the 2024 Bonus Actions the Item may not state. */
const BONUS_ONLY = new Set(['feintingattack', 'grapplingstrike', 'rally']);
export function costOf(item, name) {
  const own = activationTag(item);
  if (own === 'Bonus Action' || own === 'Action') return own;
  return BONUS_ONLY.has(key(name)) ? 'Bonus Action' : '';
}

/** 'hit' is listed first; everything else is 'also'. */
export const groupOf = tag => (tag === T.hit ? 'hit' : 'also');
const ORDER = [T.hit, T.before, T.instead, T.bonus, T.move, T.check, T.other];

/** "Maneuver: Trip Attack" is listed as "Trip Attack". */
export const maneuverName = item => String(item?.name ?? '').replace(/^maneuver:\s*/i, '').trim() || 'Maneuver';

/**
 * The Superiority Dice pool: the Item a maneuver's activity consumes uses from (a consumption target of type itemUses that names another Item), else an Item
 * called Superiority Dice / Combat Superiority. {item, left, max}; `left` is null when it cannot be told (then nothing is disabled, dnd5e judges at use).
 */
export function superiorityPool(actor, maneuvers = []) {
  let pool = null;
  for (const m of maneuvers) {
    for (const act of activitiesOf(m)) {
      for (const t of all(act?.consumption?.targets)) {
        if (t?.type !== 'itemUses' || !t.target) continue;
        const it = actor?.items?.get?.(t.target);
        if (it && it !== m) { pool = it; break; }
      }
      if (pool) break;
    }
    if (pool) break;
  }
  if (!pool) pool = all(actor?.items).find(i => /^(superiority-dice|combat-superiority)$/.test(idOf(i)) || /superiority dice/i.test(String(i?.name ?? ''))) ?? null;
  if (!pool) return {item: null, left: null, max: null};
  const u = pool.system?.uses ?? {}, max = Number(u.max), spent = Number(u.spent);
  const value = Number.isFinite(Number(u.value)) && u.value !== null && u.value !== '' ? Number(u.value) : (Number.isFinite(max) && Number.isFinite(spent) ? max - spent : null);
  return {item: pool, left: value === null ? null : Math.max(0, value), max: Number.isFinite(max) && String(u.max ?? '') !== '' ? max : null};
}

/** The Superiority Die size from the Battle Master scale value ("d8"), or '' when the class has none set up. */
export function superiorityDie(actor) {
  try {
    const scale = actor?.system?.scale ?? {}, entry = scale['battle-master']?.['superiority-die'] ?? scale.fighter?.['superiority-die'] ?? null;
    const die = typeof entry === 'string' ? entry : entry?.die ?? (Number(entry?.faces) > 0 ? `d${Number(entry.faces)}` : '');
    return /^d\d+$/.test(String(die)) ? String(die) : '';
  } catch { return ''; }
}
/**
 * 0.10.0: the standing count for the attack panel: a Fighter character with maneuvers (or a Superiority Dice Item). {left, max, die, text} or null.
 * text: "Superiority Dice 3 of 4 · d8"; unknown parts are left out. Reads only.
 */
export function superiorityStatus(actor) {
  try {
    if (!actor || actor.type !== 'character' || !isFighter(actor)) return null;
    const found = all(actor.items).filter(i => isManeuver(i, actor, true));
    const {item, left, max} = superiorityPool(actor, found);
    if (!item && !found.length) return null;
    if (left === null && max === null) return null;
    const die = superiorityDie(actor), count = left === null ? `${max}` : max === null ? `${left}` : `${left} of ${max}`;
    return {left, max, die, text: `Superiority Dice ${count}${die ? ` · ${die}` : ''}`};
  } catch { return null; }
}

/** The reason shown (as text) when the list is disabled. */
export const NO_DICE_REASON = 'No Superiority Dice left. They come back after a rest.';

/**
 * What the prompt shows, or null when there is no prompt. Pure: the caller passes the facts.
 * @param {object} f {actor, owner (this user owns the actor), enabled (the setting), snoozed (Don't ask again this session)}
 * @returns {null|{options: {id, name, tag, cost, group}[], reactions: string[], left: (number|null), max: (number|null), disabled: boolean, reason: string}}
 */
export function maneuverOffer({actor, owner = false, enabled = true, snoozed = false} = {}) {
  try {
    if (!enabled || snoozed || owner !== true) return null;
    if (!actor || actor.type !== 'character') return null; // an NPC never gets it
    if (!isFighter(actor)) return null;
    const found = all(actor.items).filter(i => isManeuver(i, actor, true));
    if (!found.length) return null;
    const options = [], reactions = [];
    for (const m of found) {
      const name = maneuverName(m), tag = timingOf(name);
      if (tag === T.reaction || (tag === T.other && activationTag(m) === 'Reaction')) { // a known name's table timing wins: dnd5e marks Precision Attack's activation as a reaction
        reactions.push(name); continue; }
      const cost = costOf(m, name);
      options.push({id: m.id, name, tag, cost: cost === tag ? '' : cost, group: groupOf(tag)});
    }
    if (!options.length) return null; // only reactions: they are used on the enemy's turn, nothing to offer on a hit
    options.sort((a, b) => ORDER.indexOf(a.tag) - ORDER.indexOf(b.tag) || a.name.localeCompare(b.name)); // On hit first, then the Also available group by timing
    const {left, max} = superiorityPool(actor, found);
    const disabled = left === 0;
    return {options, reactions: reactions.sort((a, b) => a.localeCompare(b)), left, max, disabled, reason: disabled ? NO_DICE_REASON : ''};
  } catch { return null; }
}

/** Dice line for the prompt header: "3 of 4 Superiority Dice left", "3 Superiority Dice left", or '' when unknown. */
export function diceLine(offer) {
  if (!offer || offer.left === null) return '';
  const n = offer.left;
  return offer.max !== null ? `${n} of ${offer.max} Superiority ${offer.max === 1 ? 'Die' : 'Dice'} left` : `${n} Superiority ${n === 1 ? 'Die' : 'Dice'} left`;
}

/** The attack hit (some target was hit). A miss, an unknown result and an attack with no damage get no prompt. */
export const hitOverall = overall => overall === 'hit' || overall === 'mixed';
