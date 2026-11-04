/** Turns events into the readable lines of the running report. Pure. */
const types = t => (t?.length ? ` ${t.join(' and ')}` : '');

const edgeText = e => ({targetEnd: 'the end of its next turn', targetStart: 'the start of its next turn', sourceEnd: "the end of the attacker's next turn", sourceStart: "the start of the attacker's next turn"}[e] ?? e);

/** {text, why, kind, tone}: `why` is the collapsed "why the AI chose it" detail (may be ''). */
export function describe(ev) {
  const d = describeBase(ev);
  if (ev.legendary && d.text) d.text = `Legendary action (${ev.legendary.left} of ${ev.legendary.max} points left): ${d.text}`;
  return d;
}
function describeBase(ev) {
  const a = ev.actor?.name ?? '', t = ev.target?.name ?? '';
  // A creature already at 0 HP stays at 0: say so, rather than "0 -> 0 HP". The hit is a failed death save (two for a critical hit).
  const hp = !ev.targetHp ? '' : ev.targetHp.before === 0 && ev.targetHp.after === 0 && ev.kind !== 'heal' ? ` ${t} was already at 0 HP.` : ` ${t} ${ev.targetHp.before} -> ${ev.targetHp.after} HP.`;
  const opp = ev.opportunity ? 'makes an opportunity attack on' : 'attacks';
  switch (ev.kind) {
    case 'start': return {text: `Fight starts: ${ev.creatures.length} creatures on ${ev.sides.length} sides.`, why: '', tone: 'info'};
    case 'round': return {text: `Round ${ev.round}`, why: '', tone: 'round'};
    case 'turn': return {text: `${a}'s turn`, why: '', tone: 'turn'};
    case 'plan': return {text: '', why: ev.text, tone: 'hidden'};
    case 'move': return {text: `${a} moves ${ev.ft} ft${ev.dash ? ' (Dash)' : ''}${ev.completed === false ? `, but was stopped${ev.stopReason ? ` (${ev.stopReason})` : ''}` : ''}.`, why: ev.why, tone: 'move'};
    case 'attack': return {text: `${a} ${opp} ${t} with ${ev.option}${ev.roll === 'advantage' ? ' (advantage)' : ev.roll === 'disadvantage' ? ' (disadvantage)' : ''}: ${ev.total} vs AC ${ev.ac}, ${ev.autoCrit ? 'automatic critical hit' : ev.crit ? 'critical hit' : ev.turnedMissBy ? `hit, but ${ev.turnedMissBy.by}'s ${ev.turnedMissBy.name} reaction turns it into a miss` : ev.hit ? 'hit' : ev.fumble ? 'miss (natural 1)' : 'miss'}${ev.hit ? `, ${ev.damage}${types(ev.damageTypes)} damage` : ''}.${ev.sneak ? ` ${ev.sneak.name} adds extra damage (${ev.sneak.why}).` : ''}${ev.hit ? hp : ''}`, why: [ev.why, ev.reasons?.length ? `Roll adjustments: ${ev.reasons.join('; ')}` : ''].filter(Boolean).join('. '), tone: ev.hit ? 'hit' : 'miss'};
    case 'save': return {text: `${a} uses ${ev.option} on ${t}: ${ev.ability.toUpperCase()} save ${ev.auto ? `automatically failed (${ev.auto})` : `${ev.total} vs DC ${ev.dc}, ${ev.success ? 'success' : 'failure'}`}, ${ev.damage}${types(ev.damageTypes)} damage.${ev.legendary ? ` Legendary Resistance spent (${ev.legendary.left} left).` : ''}${hp}`, why: ev.why, tone: ev.success ? 'miss' : 'hit'};
    case 'damage': return {text: `${a} uses ${ev.option} on ${t}: ${ev.damage}${types(ev.damageTypes)} damage.${hp}`, why: ev.why, tone: 'hit'};
    case 'stabilize': return {text: `${a} tries to stabilize ${t}: Wisdom (Medicine) ${ev.total} vs DC ${ev.dc}, ${ev.success ? 'success, now stable' : 'failure'}.`, why: ev.why, tone: ev.success ? 'heal' : 'miss'};
    case 'free': return {text: `${a} frees ${t}, who is no longer restrained.`, why: ev.why, tone: 'heal'};
    case 'objective': return {text: ev.phase === 'start' ? `Objective, ${ev.sideName}: ${ev.text}` : `Objective, ${ev.sideName}${ev.phase === 'final' ? ' (when the fight ended)' : ` (end of round ${ev.round})`}: ${ev.text}`, why: '', tone: 'info'};
    case 'rider': return {text: `${t} must also save against ${ev.name}: ${ev.ability.toUpperCase()} save ${ev.auto ? `automatically failed (${ev.auto})` : `${ev.total} vs DC ${ev.dc}, ${ev.success ? 'success' : 'failure'}`}.${ev.legendary ? ` Legendary Resistance spent (${ev.legendary.left} left).` : ''}`, why: '', tone: ev.success ? 'miss' : 'hit'};
    case 'effect': return ev.applied
      ? {text: `${t} is now ${ev.name}${ev.statuses?.length ? ` (${ev.statuses.join(', ')})` : ''}${ev.refreshed ? ', renewed' : ''}${ev.edge ? `, until ${edgeText(ev.edge)}` : ev.rounds ? `, for ${ev.rounds} round${ev.rounds === 1 ? '' : 's'}` : ''}.${ev.blocked?.length ? ` Immune to ${ev.blocked.join(' and ')}.` : ''}${ev.saveEnds ? ` It repeats the ${ev.saveEnds.ability.toUpperCase()} save (DC ${ev.saveEnds.dc}) at the end of each of its turns.` : ''}${ev.saveEndsProblem ? ` The saveEnds data is not valid (${ev.saveEndsProblem}), so it is ignored.` : ''}${ev.escapeMissing ? ' It has no structured escape DC, so it cannot try to escape.' : ''}`, why: '', tone: 'info'}
      : {text: `${ev.name} did not apply to ${t}: ${ev.reason}.`, why: '', tone: 'warn'};
    case 'effectSave': return {text: `${a} repeats the ${ev.ability.toUpperCase()} save to end ${ev.name}: ${ev.auto ? `automatically failed (${ev.auto})` : `${ev.total} vs DC ${ev.dc}, ${ev.success ? 'success, it ends' : 'failure, it continues'}`}.${ev.legendary ? ` Legendary Resistance spent (${ev.legendary.left} left).` : ''}`, why: ev.why, tone: ev.success ? 'heal' : 'miss'};
    case 'concentration': return {text: ev.dropped
      ? `${a} drops to 0 HP and loses concentration${ev.ended?.length ? `; ${ev.ended.map(x => x.name).join(', ')} ends` : ''}.`
      : `${a} makes a Constitution save to keep concentrating: ${ev.total} vs DC ${ev.dc} (${ev.damage} damage), ${ev.broken ? `failure, concentration ends${ev.ended?.length ? `; ${ev.ended.map(x => `${x.name} on ${x.targetName}`).join(', ')} ends` : ''}` : 'success'}.`, why: '', tone: ev.broken ? 'hit' : 'miss'};
    case 'effectEnd': return {text: `${a} is no longer ${ev.name}${ev.statuses?.length ? ` (${ev.statuses.join(', ')})` : ''}: ${ev.why}.`, why: '', tone: 'info'};
    case 'escape': return {text: `${a} tries to escape (${ev.skill}): ${ev.total} vs DC ${ev.dc}, ${ev.success ? `success, no longer ${ev.freed.join(' or ')}` : 'failure'}.`, why: ev.why, tone: ev.success ? 'heal' : 'miss'};
    case 'heal': return {text: `${a} uses ${ev.option} on ${t}: ${ev.temp > 0 ? `${ev.amount > 0 ? `heals ${ev.amount} HP and gives ` : 'gives '}${ev.temp} temporary HP` : `heals ${ev.amount} HP`}.${ev.temp > 0 && !(ev.amount > 0) ? '' : hp}`, why: ev.why, tone: 'heal'};
    case 'downed': return {text: `${a} ${ev.state === 'dead' ? (ev.by ? 'is killed' : 'dies') : 'falls'}${ev.by ? ` by ${ev.by.name}` : ''}.`, why: '', tone: 'down'};
    case 'deathSave': return {text: `${a} makes a death saving throw: ${ev.total} (${{revived: 'natural 20, regains 1 HP', stable: 'stable', dead: 'dies'}[ev.outcome] ?? ev.outcome}). ${ev.successes} successes, ${ev.failures} failures.`, why: '', tone: 'info'};
    case 'fled': return {text: `${a} flees the fight.`, why: ev.why, tone: 'down'};
    case 'buff': return {text: `${a} uses ${ev.option}${ev.target && ev.target.name !== a ? ` on ${t}` : ' on themselves'}${ev.enchanted ? ` (${ev.enchanted})` : ''}.`, why: ev.why, tone: 'heal'};
    case 'surge': return {text: `${a} uses ${ev.option}: one more action this turn.`, why: ev.why, tone: 'heal'};
    case 'reaction': return {text: `${a} uses ${ev.option} as a reaction against ${ev.attacker?.name ?? 'the attack'}: ${ev.why}.`, why: '', tone: 'info'};
    case 'survive': return {text: ev.used ? `${a} stays on its feet at 1 HP with ${ev.option}: ${ev.why}.` : `${a} cannot use ${ev.option}: ${ev.why}.`, why: '', tone: ev.used ? 'heal' : 'info'};
    case 'skipped': return {text: `[${ev.skipKind === 'not-combat' ? 'not a combat action' : 'skipped'}] ${a}: ${ev.what}. ${ev.reason}`, why: '', tone: ev.skipKind === 'not-combat' ? 'info' : 'warn'};
    case 'problem': return {text: `Problem: ${ev.text}`, why: '', tone: 'warn'};
    case 'note': return {text: ev.text, why: '', tone: 'info'};
    case 'write': return {text: '', why: '', tone: 'hidden'};
    case 'roundEnd': return {text: '', why: '', tone: 'hidden'};
    case 'end': return {text: `${ev.winnerName ? `${ev.winnerName} wins` : ev.stopped ? 'Stopped' : ev.error ? 'Stopped by a problem' : 'Draw'}. ${ev.reason}`, why: '', tone: 'end'};
    default: return {text: '', why: '', tone: 'hidden'};
  }
}
export const visible = ev => describe(ev).tone !== 'hidden';
