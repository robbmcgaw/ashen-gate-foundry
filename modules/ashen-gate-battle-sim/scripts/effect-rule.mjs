/**
 * The generic effect rule: what a Utility or Enchant activity that carries ActiveEffects (a self or ally buff) is worth.
 * Pure: plain data in, plain data out (no Foundry globals). Numbers come only from what the effect data says; a change the
 * sim cannot read is ignored, and an effect with no readable change is reported as "cannot be valued", never guessed.
 * Not a shared file (Battle Sim only); the Foundry side reads the activity and the Item and passes plain objects here.
 *
 * dnd5e 6.0.6 keys read (checked against release-6.0.6 module/documents/active-effect.mjs SHIM_FIELDS):
 *   system.rolls.attack.{all|mwak|rwak|msak|rsak}.bonus  a formula added to attack rolls      (older: system.bonuses.<kind>.attack)
 *   system.rolls.damage.{all|mwak|rwak|msak|rsak}.bonus  a formula added to damage rolls      (older: system.bonuses.<kind>.damage)
 *   system.rolls.attack.<kind>.mode                      1 = advantage on attack rolls
 *   system.attributes.ac.bonus                           a number added to Armor Class
 *   system.magicalBonus (enchantment on a weapon)        a number added to attack and damage with that weapon
 * Statuses: invisible gives attack advantage (the 2024 rule the sim already applies).
 */
export const EFFECT_HORIZON = 3;
export const EXPECTED_HIT = 0.65;

const KINDS = ['all', 'mwak', 'rwak', 'msak', 'rsak'];
const ATTACK_KEY = /^system\.(?:rolls\.attack\.(all|mwak|rwak|msak|rsak)\.bonus|bonuses\.(mwak|rwak|msak|rsak)\.attack)$/;
const DAMAGE_KEY = /^system\.(?:rolls\.damage\.(all|mwak|rwak|msak|rsak)\.bonus|bonuses\.(mwak|rwak|msak|rsak)\.damage)$/;
const MODE_KEY = /^system\.rolls\.attack\.(all|mwak|rwak|msak|rsak)\.mode$/;
const isAdd = c => c.type === 'add' || c.mode === 2 || (c.type === undefined && c.mode === undefined);

/**
 * Reads the changes of the effects an activity links. `effects` is [{name, changes: [{key, type|mode, value}], statuses, duration}],
 * `avg(formula)` returns the average of a formula or null. Returns
 * {parts: {attack, damage, ac, advantage, magical}, understood: [text], ignored: [key], rounds}.
 * `attack` and `damage` are averages per attack; `rounds` is how long the effect lasts (null = not stated).
 */
export function readEffects(effects, avg, {expiryOf = () => null} = {}) {
  const parts = {attack: 0, damage: 0, ac: 0, advantage: false, magical: 0};
  const understood = [], ignored = [];
  let rounds = null;
  for (const e of effects ?? []) {
    for (const c of e.changes ?? []) {
      const key = String(c.key ?? '');
      let m;
      if (ATTACK_KEY.test(key) && isAdd(c)) { const a = avg(c.value); if (a === null) ignored.push(key); else { parts.attack += a; understood.push(`+${fmt(a)} to attack rolls`); } }
      else if (DAMAGE_KEY.test(key) && isAdd(c)) { const a = avg(c.value); if (a === null) ignored.push(key); else { parts.damage += a; understood.push(`+${fmt(a)} damage`); } }
      else if ((m = MODE_KEY.exec(key)) && Number(c.value) === 1) { parts.advantage = true; understood.push('advantage on attack rolls'); }
      else if (key === 'system.attributes.ac.bonus' && isAdd(c) && Number.isFinite(Number(c.value)) && Number(c.value) > 0) { parts.ac += Number(c.value); understood.push(`+${Number(c.value)} AC`); }
      else if (key === 'system.magicalBonus' && isAdd(c) && Number.isFinite(Number(c.value)) && Number(c.value) > 0) { parts.magical += Number(c.value); understood.push(`+${Number(c.value)} to attack and damage with the weapon`); }
      else ignored.push(key || '(no key)');
    }
    if ((e.statuses ?? []).includes('invisible')) { parts.advantage = true; understood.push('invisible (advantage on attacks)'); }
    const r = e.rounds ?? expiryOf(e.duration)?.rounds ?? (expiryOf(e.duration)?.edge ? 1 : null);
    if (r !== null && r !== undefined) rounds = rounds === null ? r : Math.max(rounds, r);
  }
  if (parts.magical) { parts.attack += parts.magical; parts.damage += parts.magical; }
  return {parts, understood: [...new Set(understood)], ignored: [...new Set(ignored)], rounds};
}
const fmt = n => (Number.isInteger(n) ? String(n) : n.toFixed(1));
export const hasValue = parts => Boolean(parts && (parts.attack > 0 || parts.damage > 0 || parts.ac > 0 || parts.advantage));

/**
 * What the buff is worth to its target, in expected damage, over min(duration, EFFECT_HORIZON) rounds.
 * `off` describes the target's offence: {avg (damage of its best attack), hit (chance to hit, 0 to 1), attacks (attacks a round), melee}.
 * `threat` is the damage enemies are expected to deal to the target in a round. Returns {value, why}.
 */
export function buffValue(parts, {off, threat = 0, rounds = null}) {
  const r = Math.max(1, Math.min(rounds ?? EFFECT_HORIZON, EFFECT_HORIZON));
  const n = off?.attacks ?? 0, h = off?.hit ?? EXPECTED_HIT, avg = off?.avg ?? 0;
  const bits = [];
  let v = 0;
  if (n > 0) {
    if (parts.damage > 0) { const x = parts.damage * n * h * r; v += x; bits.push(`+${fmt(parts.damage)} damage x ${n} attack${n === 1 ? '' : 's'} x ${Math.round(h * 100)}% to hit x ${r} round${r === 1 ? '' : 's'} = ${x.toFixed(1)}`); }
    if (parts.attack > 0) { const dh = Math.min(0.95, h + parts.attack / 20) - h; const x = dh * avg * n * r; v += x; bits.push(`+${fmt(parts.attack)} to hit raises the chance by ${Math.round(dh * 100)} points on ${avg.toFixed(1)} damage = ${x.toFixed(1)}`); }
    if (parts.advantage) { const dh = (1 - (1 - h) ** 2) - h; const x = dh * avg * n * r; v += x; bits.push(`advantage raises the chance by ${Math.round(dh * 100)} points on ${avg.toFixed(1)} damage = ${x.toFixed(1)}`); }
  }
  if (parts.ac > 0 && threat > 0) { const cut = Math.min(0.5, parts.ac * 0.05 / EXPECTED_HIT); const x = threat * cut * r; v += x; bits.push(`+${parts.ac} AC cuts the ${threat.toFixed(1)} damage expected against it by ${Math.round(cut * 100)}% over ${r} round${r === 1 ? '' : 's'} = ${x.toFixed(1)}`); }
  return {value: v, why: bits.join('; ')};
}
