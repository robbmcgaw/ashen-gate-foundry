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

/** Short tag for when a maneuver is used, from the Item's first activity: 'Reaction', 'Bonus Action', 'Action', else 'on hit' (special, none or not set). */
export function activationTag(item) {
  const type = String(activitiesOf(item).find(a => a?.activation)?.activation?.type ?? '').toLowerCase();
  if (type === 'reaction') return 'Reaction';
  if (type === 'bonus') return 'Bonus Action';
  if (type === 'action') return 'Action';
  return 'on hit';
}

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

/** The reason shown (as text) when the list is disabled. */
export const NO_DICE_REASON = 'No Superiority Dice left. They come back after a rest.';

/**
 * What the prompt shows, or null when there is no prompt. Pure: the caller passes the facts.
 * @param {object} f {actor, owner (this user owns the actor), enabled (the setting), snoozed (Don't ask again this session)}
 * @returns {null|{options: {id, name, tag}[], reactions: string[], left: (number|null), max: (number|null), disabled: boolean, reason: string}}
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
      const tag = activationTag(m);
      if (tag === 'Reaction') reactions.push(maneuverName(m)); else options.push({id: m.id, name: maneuverName(m), tag});
    }
    if (!options.length) return null; // only reactions: they are used on the enemy's turn, nothing to offer on a hit
    options.sort((a, b) => a.name.localeCompare(b.name));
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
