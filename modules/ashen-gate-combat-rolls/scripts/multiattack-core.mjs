/* ---- 0.3.0 Multiattack: the pure rules (no Foundry globals). ----
   A Multiattack (or Extra Attack) feature may carry the public flag `flags.ashen-gate-battle-sim.multiattack` (contract ag-combat-data/1, validated by
   `validMultiattack` in ag-rules-contracts.mjs and expanded by `expandMultiattack` in ag-rules-multiattack.mjs; both files are shared byte-identical copies
   and are used as they are). The flag is read as a plain property, never with getFlag, so it works whether or not Battle Sim is active. An absent or invalid
   flag gives no Multiattack step at all: the feature behaves as it did before. This file holds the choice of option, the run of attacks, and what the
   sequence shows; the flow that calls Activity#use is in multiattack.mjs. */
import {validMultiattack, CONTRACT_NAMESPACE} from './ag-rules-contracts.mjs';
import {expandMultiattack} from './ag-rules-multiattack.mjs';

/** The flag exactly as stored, or undefined. A plain property read: nothing is called on the item. */
export const readFlag = item => item?.flags?.[CONTRACT_NAMESPACE]?.multiattack;

/**
 * The options the player can pick from, or null when there is no step (no flag, an invalid flag, or no attack of the flag exists on this creature).
 * `singles` are the creature's own attack features: {name, key, avg?}. An attack the flag names that the creature does not have drops that variant.
 */
export function multiattackOptions(item, singles) {
  const flag = readFlag(item);
  if (!validMultiattack(flag)) return null;
  const {variants, missing} = expandMultiattack(flag, singles ?? []);
  const seen = new Set(), options = [];
  for (const v of variants) {
    const label = v.map(c => `${c.option.name} x${c.count}`).join(', ');
    if (seen.has(label)) continue;
    seen.add(label);
    options.push({index: options.length, label, attacks: v.flatMap(c => Array.from({length: c.count}, () => ({name: c.option.name, key: c.option.key})))});
  }
  return options.length ? {options, missing} : null;
}

/* ---------- the run ---------- */
export const PHASE = Object.freeze({PICK: 'pick', BETWEEN: 'between', DONE: 'done'});
export function newRun({options, missing = [], activity = null, actor = null} = {}) {
  return {options, missing, activity, actor, chosen: options.length === 1 ? 0 : -1, phase: PHASE.PICK, attacks: [], cursor: 0, rollAll: false, pending: null, error: ''};
}
export const canStart = run => run.phase === PHASE.PICK && run.chosen >= 0 && run.chosen < run.options.length;
/** Starts the chosen option: one entry per attack, each with its own target (the default is given; the player can change it for each attack). */
export function startRun(run, defaultTarget = '') {
  if (!canStart(run)) return false;
  run.attacks = run.options[run.chosen].attacks.map((a, i) => ({n: i + 1, name: a.name, key: a.key, target: defaultTarget, status: 'pending', text: '', damage: 0, outcome: ''}));
  run.cursor = 0; run.phase = PHASE.BETWEEN; run.error = '';
  return true;
}
export const currentAttack = run => (run.phase === PHASE.BETWEEN ? run.attacks[run.cursor] ?? null : null);
export const remaining = run => run.attacks.filter(a => a.status === 'pending');
export function setTarget(run, n, target) { const a = run.attacks.find(x => x.n === n); if (!a || a.status !== 'pending') return false; a.target = String(target ?? ''); return true; }
function advance(run) {
  while (run.cursor < run.attacks.length && run.attacks[run.cursor].status !== 'pending') run.cursor++;
  if (run.cursor >= run.attacks.length) { run.phase = PHASE.DONE; run.rollAll = false; }
  return run.phase;
}
/** Records what the attack at the cursor did: {outcome: 'hit'|'miss'|'crit'|'fumble'|'unknown', total, damage}. */
export function finishCurrent(run, result = {}) {
  const a = run.attacks[run.cursor]; if (!a || a.status !== 'pending') return false;
  a.status = 'done'; a.outcome = result.outcome ?? 'unknown'; a.damage = Number(result.damage) || 0; a.total = result.total ?? null;
  a.text = resultText(a);
  run.pending = null; run.error = '';
  advance(run);
  return true;
}
export function skipCurrent(run) {
  const a = run.attacks[run.cursor]; if (!a || a.status !== 'pending') return false;
  a.status = 'skipped'; a.text = 'Skipped'; run.pending = null;
  advance(run);
  return true;
}
const HIT = new Set(['hit', 'crit', 'mixed']);
export const isHit = a => HIT.has(a.outcome);
export function resultText(a) {
  if (a.outcome === 'miss' || a.outcome === 'fumble') return `Miss${a.total != null ? ` · ${a.total}` : ''}`;
  if (isHit(a)) return `${a.outcome === 'crit' ? 'Critical hit' : 'Hit'}${a.damage ? ` · ${a.damage}` : ''}`;
  return a.total != null ? `Rolled ${a.total}` : 'Rolled';
}
/** "Multiattack done: 2 of 3 hit, 21 damage". */
export function summary(run) {
  const done = run.attacks.filter(a => a.status === 'done');
  const hits = done.filter(isHit).length, dmg = done.reduce((n, a) => n + a.damage, 0);
  return `${done.length ? `${hits} of ${done.length} hit` : 'No attacks rolled'}${dmg ? `, ${dmg} damage` : ''}`;
}
/** What the sequence list shows. */
export function sequence(run) {
  return run.attacks.map((a, i) => ({n: a.n, name: a.name, state: a.status === 'done' ? 'done' : a.status === 'skipped' ? 'skipped' : (run.phase === PHASE.BETWEEN && i === run.cursor ? 'current' : 'pending'), text: a.text, target: a.target}));
}
/** The footer of the between-attacks view: the primary button, its menu and the status line. */
export function footerForRun(run) {
  if (run.phase === PHASE.PICK) return {left: {action: 'agp-cancel', label: 'Cancel'}, primary: {action: 'agp-multi-start', label: 'Start Multiattack', disabled: !canStart(run)}, menu: []};
  if (run.phase === PHASE.DONE) return {left: {action: 'agp-keep', label: 'Keep open'}, primary: {action: 'agp-done', label: 'Done'}, menu: [{action: 'agp-keep', label: 'Keep open'}]};
  const a = currentAttack(run), left = remaining(run).length - 1;
  return {left: {action: 'agp-cancel', label: 'End Multiattack'}, primary: {action: 'agp-multi-roll', label: `Roll ${a?.name ?? 'attack'} (${run.cursor + 1} of ${run.attacks.length})`},
    menu: [...(left > 0 ? [{action: 'agp-multi-all', label: 'Roll all remaining attacks'}] : []), {action: 'agp-multi-skip', label: 'Skip this attack'}]};
}
