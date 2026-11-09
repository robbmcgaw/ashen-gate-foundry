/**
 * 0.76.6: Battle Master maneuvers get their own "Maneuvers" group in the Features tab. Display only; nothing is stored.
 * A feature is a maneuver, in this order of preference (all dnd5e structured data):
 *   1. system.type.value 'class' with system.type.subtype 'maneuver' (CONFIG.DND5E.featureTypes.class.subtypes.maneuver);
 *   2. it was granted by an Item whose system.identifier is 'maneuver-options' (flags.dnd5e.advancementOrigin);
 *   3. its system.identifier starts 'maneuver-' (not 'maneuver-options' itself);
 *   4. last resort, only on a character with a Fighter class (class Item, identifier 'fighter'): a name starting 'Maneuver:'.
 * The group shows only when at least one maneuver is found, so there is never an empty subheader.
 */
export const MANEUVERS_KEY = 'maneuvers';
const OPTIONS_ID = 'maneuver-options';
const idOf = item => String(item?.system?.identifier ?? '').toLowerCase();
const hasFighter = actor => { try { return [...(actor?.items ?? [])].some(i => i?.type === 'class' && idOf(i) === 'fighter'); } catch { return false; } };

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

/**
 * Moves the maneuver rows out of `groups` ([{key, label, items, ...}], rows have an `id`) into one {key: 'maneuvers', label: 'Maneuvers'}
 * group placed right after the first group that held one. Row order is kept. No maneuver: the groups come back unchanged.
 */
export function withManeuvers(actor, groups) {
  try {
    if (!Array.isArray(groups)) return groups;
    const fighter = hasFighter(actor), found = [];
    let at = -1;
    const out = groups.map((g, gi) => {
      const items = Array.isArray(g?.items) ? g.items : [];
      const mine = items.filter(r => isManeuver(actor?.items?.get?.(r?.id), actor, fighter));
      if (!mine.length) return g;
      if (at < 0) at = gi;
      found.push(...mine);
      return {...g, items: items.filter(r => !mine.includes(r))};
    });
    if (!found.length) return groups;
    const rest = out.filter(g => g.items?.length), pos = out.slice(0, at + 1).filter(g => g.items?.length).length;
    rest.splice(pos, 0, {key: MANEUVERS_KEY, label: 'Maneuvers', items: found});
    return rest;
  } catch { return groups; }
}

/**
 * 0.79.0: the Battle Master's Superiority Dice for the Combat tab: {left, max, die, text} or null. Reads only.
 * The pool is the Item a maneuver's activity spends uses from (an itemUses consumption target), else an Item called Superiority Dice /
 * Combat Superiority; the die size is the Battle Master scale value (superiority-die). Same rules as Combat Rolls' attack panel.
 */
export function superiorityStatus(actor) {
  try {
    if (!actor || actor.type !== 'character' || !hasFighter(actor)) return null;
    const items = [...(actor.items ?? [])], found = items.filter(i => isManeuver(i, actor, true));
    let pool = null;
    for (const m of found) {
      for (const act of [...(m.system?.activities?.values?.() ?? Object.values(m.system?.activities ?? {}))]) {
        for (const t of [...(act?.consumption?.targets ?? [])]) {
          if (t?.type !== 'itemUses' || !t.target) continue;
          const it = actor.items?.get?.(t.target);
          if (it && it !== m) { pool = it; break; }
        }
        if (pool) break;
      }
      if (pool) break;
    }
    pool ??= items.find(i => /^(superiority-dice|combat-superiority)$/.test(idOf(i)) || /superiority dice/i.test(String(i?.name ?? ''))) ?? null;
    if (!pool && !found.length) return null;
    const u = pool?.system?.uses ?? {}, max = String(u.max ?? '') !== '' && Number.isFinite(Number(u.max)) ? Number(u.max) : null;
    const value = u.value !== null && u.value !== undefined && u.value !== '' && Number.isFinite(Number(u.value)) ? Number(u.value) : max !== null && Number.isFinite(Number(u.spent)) ? max - Number(u.spent) : null;
    const left = value === null ? null : Math.max(0, value);
    if (left === null && max === null) return null;
    const scale = actor.system?.scale ?? {}, entry = scale['battle-master']?.['superiority-die'] ?? scale.fighter?.['superiority-die'] ?? null;
    const rawDie = typeof entry === 'string' ? entry : entry?.die ?? (Number(entry?.faces) > 0 ? `d${Number(entry.faces)}` : '');
    const die = /^d\d+$/.test(String(rawDie)) ? String(rawDie) : '';
    const count = left === null ? `${max}` : max === null ? `${left}` : `${left} of ${max}`;
    return {left, max, die, text: `Superiority Dice ${count}${die ? ` · ${die}` : ''}`};
  } catch { return null; }
}
