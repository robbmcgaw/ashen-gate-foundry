/**
 * The full report as plain text for pasting or saving: header, Setup snapshot, roster (what the engine read and skipped),
 * results, and the whole running log with every "Why". One string, nothing truncated. Pure.
 */
import {skipLabel} from './skips.mjs';
import {describe} from './log.mjs';
import {summaryText} from './report.mjs';
import {OBJECTIVES} from './objectives.mjs';
import {DISPOSITION_LABELS, DEATH_LABELS, TARGETS, STANCES, SPELLS, PREFER, DOWNED} from './plan.mjs';

const yn = v => (v ? 'on' : 'off');
const num = n => (Number.isFinite(Number(n)) ? Math.round(Number(n) * 100) / 100 : n);

/** One line describing an action the engine can use. */
export function describeOption(o) {
  if (o.kind === 'multi') return `Multiattack (${o.variants.map(v => v.map(c => `${c.count} x ${c.option.name}`).join(' + ')).join(' | ')})`;
  const bits = [o.kind, o.slot === 'bonus' ? 'bonus action' : o.slot === 'legendary' ? `legendary action, cost ${o.cost ?? 1}` : 'action'];
  if (o.kind === 'attack') bits.push(`${o.melee ? 'melee' : 'ranged'}, ${o.toHit >= 0 ? '+' : ''}${o.toHit} to hit${o.estimated ? ' (estimated)' : ''}`);
  if (o.kind === 'save') bits.push(`${String(o.saveAbility).toUpperCase()} save DC ${o.saveDc}, ${o.onSave === 'half' ? 'half on a success' : 'nothing on a success'}`);
  if (o.area) bits.push(`area: ${o.area.size} ft ${o.area.shape}, ${o.area.origin === 'self' ? 'from the creature' : `within ${o.range} ft`}`);
  else if (o.kind !== 'multi') bits.push(o.melee ? `reach ${o.reach ?? 5} ft` : `range ${o.range} ft`);
  bits.push(`average ${o.kind === 'heal' ? 'healing' : 'damage'} ${num(o.avg)}`);
  if (o.leveled) bits.push('uses a spell slot');
  if (o.affordable === false) bits.push('NOT AVAILABLE (no uses or slots left)');
  return `${o.name}: ${bits.join('; ')}`;
}

function header(meta = {}) {
  const lines = ['BATTLE SIM FULL REPORT', ''];
  lines.push(`Date: ${meta.date ?? 'unknown'}`, `Scene: ${meta.sceneName ?? 'unknown'}`, `Foundry: ${meta.foundry ?? 'unknown'}   dnd5e: ${meta.dnd5e ?? 'unknown'}`);
  lines.push(`Modules: ${Object.entries(meta.modules ?? {}).map(([k, v]) => `${k} ${v}`).join(', ') || 'none listed'}`);
  return lines;
}

function setupSnapshot(start) {
  const s = start.setup;
  if (!s) return ['(No Setup snapshot was stored for this run.)'];
  const r = s.rules ?? {};
  const out = ['SETUP', '', `Speed: ${start.speed ?? 'unknown'}`];
  out.push('Rules:');
  out.push(`  Start at full HP and resources: ${yn(r.fullStart)}`, `  Fled creatures count as defeated: ${yn(r.fledDefeated)}`, `  Round limit: ${r.roundCap}`);
  out.push(`  Sim chat cards: ${yn(r.chatCards)}`, `  Pan to the active creature: ${yn(r.pan)}`, `  Health bars on the test copy: ${yn(r.showBars)}`, `  Spend Legendary Resistance on failed saves: ${yn(r.legendaryResistance)}`);
  out.push(`  Legendary actions: use when worth at least ${r.legendaryMinPct}% of a normal action`, `  Rescue look-ahead: ${r.rescueHorizon} rounds`);
  const on = x => (x === false ? 'off' : 'on');
  out.push(`  AI priorities: self-heal before fleeing ${on(r.aiSelfHealFlee)}, finish low enemy ${on(r.aiFinishLow)}, skip dying targets ${on(r.aiSkipDying)}, stabilize ${on(r.aiStabilize)}, healer stays safe ${on(r.aiHealerSafe)}, count applied conditions ${on(r.aiValueEffects)}, no rescue into a certain re-down ${on(r.aiRescueSafe)}, go for concentrating enemies ${on(r.aiBreakConcentration)}, use helpful effects ${on(r.aiUseEffects)}, defensive reactions ${on(r.aiUseReactions)}, count Sneak Attack ${on(r.aiValueSneak)}, extra action ${on(r.aiUseExtraAction)}, bonus Dash and Disengage ${on(r.aiUseBonusMove)}`);
  out.push(`  Avoid hitting allies with area effects: ${yn(r.avoidFriendlyFire)} (ally weight ${r.allyWeight}, margin ${r.allyMargin}%), never use an area that could drop a nearly-dead ally: ${yn(r.neverDropAlly)}, allow areas to hit downed allies: ${yn(r.allowDownedAllyHits)}`, `  Allow other modules' flag writes on real actors: ${yn(r.allowFlagWrites)}`);
  out.push('Token dispositions:');
  for (const [k, label] of Object.entries(DISPOSITION_LABELS)) out.push(`  ${label}: ${s.sides?.find(x => x.key === s.dispositions?.[k])?.name ?? 'Sits out'}`);
  out.push('Sides:');
  for (const side of s.sides ?? []) {
    const p = side.params ?? {};
    out.push(`  ${side.name}: death saves - ${DEATH_LABELS[side.deathSaves ?? 'auto']}; surprised: ${yn(side.surprised)}; objective: ${OBJECTIVES[side.objective?.kind ?? 'defeat']}${side.objective?.kind && side.objective.kind !== 'defeat' ? ` (AI weighting ${side.objective.ai === false ? 'off' : 'on'})` : ''}`);
    out.push(`    targets: ${TARGETS[p.target] ?? p.target}; stance: ${STANCES[p.stance] ?? p.stance}; ${PREFER[p.prefer] ?? p.prefer}; spells: ${SPELLS[p.spells] ?? p.spells}; heal below ${p.healBelow}%; flee at ${p.fleeAt}%; downed enemies: ${DOWNED[p.attackDowned] ?? p.attackDowned}`);
  }
  const overrides = Object.entries(s.assignments ?? {});
  out.push('Per-creature choices:');
  if (!overrides.length) out.push('  none');
  const nameOf = id => start.creatures?.find(c => c.id === id)?.name ?? 'a creature that was not in the fight';
  for (const [id, a] of overrides) {
    const side = a.side === 'out' ? 'sits out' : a.side ? s.sides?.find(x => x.key === a.side)?.name : 'follows its disposition';
    out.push(`  ${nameOf(id)}: ${side}${a.override ? `; parameter overrides ${JSON.stringify(a.override)}` : ''}`);
  }
  return out;
}

function roster(start) {
  const out = ['ROSTER (what the engine read)', ''];
  const sideName = k => start.sides?.find(s => s.key === k)?.name ?? k;
  for (const c of start.creatures ?? []) {
    out.push(`${c.name} - ${sideName(c.side)} - HP ${c.hp}/${c.maxHp}, AC ${c.ac}${c.speedFt ? `, speed ${c.speedFt} ft` : ''}${c.deathSaves === undefined ? '' : `, ${c.deathSaves ? 'makes death saves' : 'dies at 0 HP'}`}`);
    if (!c.options) { out.push('  (no action list stored)'); continue; }
    out.push(c.options.length ? '  Usable:' : '  Usable: none');
    for (const o of c.options) out.push(`    ${describeOption(o)}`);
    if (c.multi?.length) { out.push('  NEEDS MULTIATTACK DATA:'); for (const m of c.multi) out.push(`    ${m.feature}: ${m.problem}`); }
    if (c.skipped?.length) { out.push('  Skipped:'); for (const k of c.skipped) out.push(`    ${k.name} [${skipLabel(k.kind)}]: ${k.reason}`); }
  }
  return out;
}

function results(report) {
  if (!report) return ['RESULTS', '', '(no report)'];
  return ['RESULTS', '', ...summaryText(report).split('\n')];
}

/** The whole running log. Round and turn headers, then each event with its Why indented under it. */
export function fullLog(events) {
  const out = ['FULL RUNNING LOG', ''];
  const start = events.find(e => e.kind === 'start');
  const name = id => start?.creatures?.find(c => c.id === id)?.name ?? id;
  let pendingTurn = null;
  for (const ev of events) {
    if (ev.kind === 'plan') { out.push(`    Why: ${ev.text}`); continue; }
    if (ev.kind === 'roundEnd') { out.push(`  End of round ${ev.round}: ${ev.hp.map(h => `${name(h.id)} ${h.hp} (${h.state})`).join(', ')}`); continue; }
    if (ev.kind === 'write') continue;
    const d = describe(ev);
    if (!d.text) continue;
    if (d.tone === 'round') { out.push('', `=== ${d.text} ===`); continue; }
    if (d.tone === 'turn') { pendingTurn = ev; out.push('', `-- ${d.text} --`); continue; }
    out.push(`  ${d.text}`);
    if (d.why) out.push(`    Why: ${d.why}`);
  }
  void pendingTurn;
  return out;
}

export function fullReportText({events = [], report = null, truncated = false} = {}) {
  const start = events.find(e => e.kind === 'start') ?? {};
  const parts = [header(start.meta), [''], setupSnapshot(start), [''], roster(start), [''], results(report), [''],
    truncated ? ['(The stored log is shorter than the run: only the most recent events were kept.)', ''] : [], fullLog(events)];
  return parts.flat().join('\n');
}
