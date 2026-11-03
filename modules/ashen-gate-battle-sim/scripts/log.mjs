/** Turns events into the readable lines of the running report. Pure. */
const types = t => (t?.length ? ` ${t.join(' and ')}` : '');

/** {text, why, kind, tone}: `why` is the collapsed "why the AI chose it" detail (may be ''). */
export function describe(ev) {
  const d = describeBase(ev);
  if (ev.legendary && d.text) d.text = `Legendary action (${ev.legendary.left} of ${ev.legendary.max} points left): ${d.text}`;
  return d;
}
function describeBase(ev) {
  const a = ev.actor?.name ?? '', t = ev.target?.name ?? '';
  const hp = ev.targetHp ? ` ${t} ${ev.targetHp.before} -> ${ev.targetHp.after} HP.` : '';
  const opp = ev.opportunity ? 'makes an opportunity attack on' : 'attacks';
  switch (ev.kind) {
    case 'start': return {text: `Fight starts: ${ev.creatures.length} creatures on ${ev.sides.length} sides.`, why: '', tone: 'info'};
    case 'round': return {text: `Round ${ev.round}`, why: '', tone: 'round'};
    case 'turn': return {text: `${a}'s turn`, why: '', tone: 'turn'};
    case 'plan': return {text: '', why: ev.text, tone: 'hidden'};
    case 'move': return {text: `${a} moves ${ev.ft} ft${ev.dash ? ' (Dash)' : ''}${ev.completed === false ? ', but was stopped' : ''}.`, why: ev.why, tone: 'move'};
    case 'attack': return {text: `${a} ${opp} ${t} with ${ev.option}: ${ev.total} vs AC ${ev.ac}, ${ev.crit ? 'critical hit' : ev.hit ? 'hit' : ev.fumble ? 'miss (natural 1)' : 'miss'}${ev.hit ? `, ${ev.damage}${types(ev.damageTypes)} damage` : ''}.${ev.hit ? hp : ''}`, why: ev.why, tone: ev.hit ? 'hit' : 'miss'};
    case 'save': return {text: `${a} uses ${ev.option} on ${t}: ${ev.ability.toUpperCase()} save ${ev.total} vs DC ${ev.dc}, ${ev.success ? 'success' : 'failure'}, ${ev.damage}${types(ev.damageTypes)} damage.${ev.legendary ? ` Legendary Resistance spent (${ev.legendary.left} left).` : ''}${hp}`, why: ev.why, tone: ev.success ? 'miss' : 'hit'};
    case 'damage': return {text: `${a} uses ${ev.option} on ${t}: ${ev.damage}${types(ev.damageTypes)} damage.${hp}`, why: ev.why, tone: 'hit'};
    case 'stabilize': return {text: `${a} tries to stabilize ${t}: Wisdom (Medicine) ${ev.total} vs DC ${ev.dc}, ${ev.success ? 'success, now stable' : 'failure'}.`, why: ev.why, tone: ev.success ? 'heal' : 'miss'};
    case 'heal': return {text: `${a} uses ${ev.option} on ${t}: heals ${ev.amount} HP.${hp}`, why: ev.why, tone: 'heal'};
    case 'downed': return {text: `${a} ${ev.state === 'dead' ? (ev.by ? 'is killed' : 'dies') : 'falls'}${ev.by ? ` by ${ev.by.name}` : ''}.`, why: '', tone: 'down'};
    case 'deathSave': return {text: `${a} makes a death saving throw: ${ev.total} (${{revived: 'natural 20, regains 1 HP', stable: 'stable', dead: 'dies'}[ev.outcome] ?? ev.outcome}). ${ev.successes} successes, ${ev.failures} failures.`, why: '', tone: 'info'};
    case 'fled': return {text: `${a} flees the fight.`, why: ev.why, tone: 'down'};
    case 'skipped': return {text: `[skipped] ${a}: ${ev.what}. ${ev.reason}`, why: '', tone: 'warn'};
    case 'note': return {text: ev.text, why: '', tone: 'info'};
    case 'write': return {text: '', why: '', tone: 'hidden'};
    case 'roundEnd': return {text: '', why: '', tone: 'hidden'};
    case 'end': return {text: `${ev.winnerName ? `${ev.winnerName} wins` : ev.stopped ? 'Stopped' : ev.error ? 'Run problem' : 'Draw'}. ${ev.reason}`, why: '', tone: 'end'};
    default: return {text: '', why: '', tone: 'hidden'};
  }
}
export const visible = ev => describe(ev).tone !== 'hidden';
