/* ---- 0.5.2 Pending rolls: the pure rules (no Foundry globals). ----
   A panel is "pending" while closing it would throw away something the player still has to do: an attack that hit and has no damage yet, a damage or
   healing roll set up but not rolled, a save spell whose damage is not rolled, a reroll bar or an effect offer that is still open. The panel
   (attack-panel.mjs) gathers these facts from its session and asks here; nothing here reads the world. */

export const PENDING = Object.freeze({HIT: 'hit', DAMAGE: 'damage', SAVE: 'save', REROLL: 'reroll', EFFECTS: 'effects'});
const DAMAGE_REASONS = new Set([PENDING.HIT, PENDING.DAMAGE, PENDING.SAVE]);

/**
 * Why closing now would lose something, as a list of PENDING values (empty: nothing is pending). The most important reason comes first.
 * @param {object} f {kind, step, hasDamage, overall, canRollDamage, damageRolled, rerollOpen, effectsOpen}
 */
export function pendingReasons(f) {
  const out = [];
  if (!f || f.kind === 'multi') return out;
  const {kind, step} = f;
  if (step === 'rolling' || step === 'closed') return out;
  if ((kind === 'attack' || kind === 'damage') && step === 'damage' && !f.damageRolled) out.push(PENDING.DAMAGE);
  else if (kind === 'attack' && step === 'result' && f.hasDamage === true && f.overall !== 'miss' && !f.damageRolled) out.push(PENDING.HIT);
  else if (kind === 'cast' && step === 'done' && f.canRollDamage === true) out.push(PENDING.SAVE);
  if ((step === 'result' || step === 'rolled') && f.rerollOpen === true) out.push(PENDING.REROLL);
  if ((step === 'result' || step === 'rolled') && f.effectsOpen === true) out.push(PENDING.EFFECTS);
  return out;
}

/** The words of the confirmation for a list of reasons: a title, the sentence, and the two button labels (keep is the default button). */
export function closeCopy(reasons, {healing = false} = {}) {
  const list = reasons ?? [];
  const word = healing ? 'healing' : 'damage';
  const first = list[0];
  if (DAMAGE_REASONS.has(first)) {
    const why = first === PENDING.HIT ? `The attack hit, but the ${word} has not been rolled yet.`
      : first === PENDING.SAVE ? `The ${word} of this spell has not been rolled yet.` : `The ${word} roll is set up but has not been rolled.`;
    return {title: `Close without rolling ${word}?`, body: `${why}\nYou can bring this roll back with Reopen last roll in the Combat Rolls history.`, keep: 'Keep rolling', close: 'Close without rolling'};
  }
  if (first === PENDING.REROLL) return {title: 'Close without rerolling?', body: 'The reroll offer is still open.\nYou can bring this roll back with Reopen last roll in the Combat Rolls history.', keep: 'Keep rolling', close: 'Close without rerolling'};
  return {title: 'Close without asking the GM?', body: 'An effect from this attack has not been offered to the GM yet.\nYou can bring this roll back with Reopen last roll in the Combat Rolls history.', keep: 'Keep open', close: 'Close anyway'};
}

/** Which of the facts a closed roll can be reopened from: it has something to show (an attack, a damage result, a finished cast) or something still to do. */
export function reopenable(f) {
  if (!f || f.kind === 'multi') return false;
  if (pendingReasons(f).length) return true;
  return f.hasAttack === true || f.damageRolled === true || (f.kind === 'cast' && f.step === 'done');
}
