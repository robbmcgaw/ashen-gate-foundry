/* ---- 0.2.0 Target visibility: the pure rules (no Foundry globals). ----
   The GM chooses how much of a target a player's panel may show (three levels) and whether the first hit on a target reveals its AC. Players' panels are
   built from a sanitized view of each target: `buildTargetView` is the only place raw target facts become display facts, and it simply leaves out whatever the
   viewer may not see, so a hidden number never reaches the renderer (hiding it in the markup would not be enough). GM detail (defenses, save modifiers,
   legendary actions and resistances, concentration) exists only in the object built for a GM viewer. */

export const VISIBILITY = Object.freeze({HIT: 'hit', HEALTH: 'health', FULL: 'full'});
export const VISIBILITY_LEVELS = Object.freeze([
  {value: VISIBILITY.HIT, label: 'Hit or miss only', hint: 'Players see whether an attack hit or missed, and nothing else about the target.'},
  {value: VISIBILITY.HEALTH, label: 'Health and conditions', hint: 'Players also see how hurt a target is (Unhurt, Hurt, Bloodied) and its conditions.'},
  {value: VISIBILITY.FULL, label: 'Everything', hint: 'Players also see target AC, exact hit points, hit chance and damage defenses.'}
]);
export const DEFAULT_VISIBILITY = VISIBILITY.HIT;
/** A stored value to a known level; anything else is the default (the most private). */
export const normalizeLevel = v => (VISIBILITY_LEVELS.some(l => l.value === v) ? v : DEFAULT_VISIBILITY);

/**
 * What a viewer may see of one target.
 * @param {{gm?: boolean, level?: string, revealed?: boolean}} p `revealed`: this target's AC was revealed by a hit (the auto-reveal option).
 */
export function rights({gm = false, level = DEFAULT_VISIBILITY, revealed = false} = {}) {
  const lv = normalizeLevel(level), full = lv === VISIBILITY.FULL;
  const ac = gm === true || full || revealed === true;
  return {gm: gm === true, ac, chance: ac, hpn: gm === true || full, hps: gm === true || lv !== VISIBILITY.HIT, cond: gm === true || lv !== VISIBILITY.HIT, res: gm === true || full};
}

export const healthState = (value, max) => {
  const v = Number(value), m = Number(max);
  if (!Number.isFinite(v) || !Number.isFinite(m) || m <= 0) return '';
  return v >= m ? 'Unhurt' : v * 2 <= m ? 'Bloodied' : 'Hurt';
};
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * The target as a viewer may see it. `raw` is {key, name, sub, range, cover, ac, hp: {value, max, temp}, conditions: [{label, tone}], defenses, gm: {...}}.
 * Only allowed values are copied; the GM-only block is built for a GM viewer and is null for everyone else.
 */
export function buildTargetView(raw, viewer = {}) {
  const r = rights(viewer);
  const t = raw ?? {};
  const out = {key: String(t.key ?? ''), name: String(t.name ?? ''), sub: String(t.sub ?? ''), range: String(t.range ?? ''), cover: String(t.cover ?? ''),
    ac: r.ac ? num(t.ac) : null, acHidden: !r.ac, health: null, hp: null, conditions: [], conditionsHidden: !r.cond, defenses: null, afterDefenses: null, gm: null};
  if (r.hpn && t.hp) out.hp = {value: num(t.hp.value), max: num(t.hp.max), temp: num(t.hp.temp) ?? 0};
  if (r.hps && t.hp) out.health = healthState(t.hp.value, t.hp.max) || null;
  if (r.cond) out.conditions = (t.conditions ?? []).map(c => ({label: String(c.label ?? ''), tone: String(c.tone ?? '')})).filter(c => c.label);
  if (r.res && t.defenses) out.defenses = cleanDefenses(t.defenses);
  if (r.res && t.afterDefenses) out.afterDefenses = {total: num(t.afterDefenses.total)};
  if (r.gm) out.gm = buildGmDetail(t.gm, t.defenses, t.afterDefenses);
  return Object.freeze(out);
}
const list = a => (Array.isArray(a) ? a.map(String).filter(Boolean) : []);
const cleanDefenses = d => ({resist: list(d.resist), immune: list(d.immune), vulnerable: list(d.vulnerable), conditionImmune: list(d.conditionImmune)});
/** The GM-only block. Built only for a GM viewer (buildTargetView); a missing source gives an empty field, never an error. */
function buildGmDetail(gm, defenses, after) {
  const g = gm ?? {};
  return {defenses: cleanDefenses(defenses ?? {}), saves: g.saves && typeof g.saves === 'object' ? {...g.saves} : {}, legendaryActions: g.legendaryActions ?? null, legendaryResistances: g.legendaryResistances ?? null,
    concentration: g.concentration ?? null, afterDefenses: after && typeof after === 'object' ? {total: num(after.total), byType: Array.isArray(after.byType) ? after.byType.map(x => ({type: String(x.type ?? ''), value: num(x.value)})) : []} : null};
}

/** The reason chips of a roll mode, with target-condition reasons made generic when the viewer may not see conditions. `reasons`: [{label, who}]. */
export function reasonChips(reasons, viewer = {}, level = DEFAULT_VISIBILITY) {
  const cond = rights({gm: viewer.gm, level}).cond;
  const seen = new Set(), out = [];
  for (const r of reasons ?? []) {
    const text = r.who === 'target' && !cond ? 'From a target condition' : String(r.label ?? '');
    if (!text || seen.has(text)) continue;
    seen.add(text); out.push(text);
  }
  return out;
}

/* ---------- auto reveal ---------- */
export const REVEAL_FLAG = 'revealedAc';
/** A token uuid as a flag key (flag paths split on dots). */
export const revealKey = uuid => String(uuid ?? '').replace(/\./g, '~');
/** Keys revealed on a combat document (a plain object of booleans). */
export function revealedKeys(combatFlags) {
  const o = combatFlags && typeof combatFlags === 'object' ? combatFlags : {};
  return new Set(Object.entries(o).filter(([, v]) => v === true).map(([k]) => k));
}
/** Whether this target's AC is revealed to players. `hitNow`: the viewer's own current attack hit it. */
export const isRevealed = ({autoReveal, revealed, key, hitNow = false}) => autoReveal === true && (hitNow === true || (revealed instanceof Set && revealed.has(revealKey(key))));

/**
 * The GM client's check of a player's request to reveal a target's AC after a hit. Returns the key to reveal; throws when the request is not backed by a hit
 * the requester made on that target. `deps.getMessage(id)` finds the attack message. Only the AC *flag* is written, never a value.
 */
export async function verifyReveal(msg, user, deps) {
  const id = typeof msg?.messageId === 'string' ? msg.messageId : '';
  const target = typeof msg?.targetUuid === 'string' ? msg.targetUuid : '';
  if (!id || !target) throw Error('Malformed request.');
  const message = await deps.getMessage(id);
  if (!message) throw Error('The attack message was not found.');
  if ((message.author?.id ?? message.user?.id) !== user?.id) throw Error('That attack was not rolled by the requester.');
  const t = [...(message.system?.targets ?? [])].find(x => x?.token === target);
  if (!t) throw Error('That creature was not a target of the attack.');
  const roll = message.rolls?.[0];
  const ac = num(t.ac), total = num(roll?.total);
  const hit = roll?.isCritical === true || (roll?.isFumble !== true && ac !== null && total !== null && total >= ac);
  if (!hit) throw Error('The attack did not hit that creature.');
  return revealKey(target);
}
