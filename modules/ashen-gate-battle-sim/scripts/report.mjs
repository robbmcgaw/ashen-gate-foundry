/** Builds the post-combat report from the event log (so it is the same at every speed). Pure. */
import {skipLabel} from './skips.mjs';
import {describe} from './log.mjs';
import {OBJECTIVES} from './objectives.mjs';

const blank = c => ({id: c.id, name: c.name, side: c.side, dealt: 0, taken: 0, hits: 0, misses: 0, crits: 0, savesForced: 0, savesFailed: 0, healGiven: 0, healReceived: 0, kills: 0, state: 'up', hp: null, maxHp: null, fellRound: null});

export function buildReport(events) {
  const start = events.find(e => e.kind === 'start');
  const end = events.find(e => e.kind === 'end');
  const report_stopped = Boolean(end?.stopped);
  const errored = Boolean(end?.error) && !end?.winner;
  if (!start) return null;
  const by = new Map(start.creatures.map(c => [c.id, {...blank(c), maxHp: c.maxHp, hp: c.hp}]));
  const row = p => p && by.get(p.id);
  const timeline = new Map();
  const note = (round, text) => { if (!timeline.has(round)) timeline.set(round, {round, notes: [], hp: null}); timeline.get(round).notes.push(text); };
  let firstFall = null, skipped = 0;
  const writes = [];
  const fx = new Map();
  const tally = name => { if (!fx.has(name)) fx.set(name, {name, applied: 0, blocked: 0, ended: 0}); return fx.get(name); };
  const skippedRows = new Map();
  const objText = new Map(), objRounds = new Map();
  const needsMulti = start.creatures.filter(c => c.multi?.length).map(c => ({creature: c.name, problems: c.multi}));
  const hpDelta = ev => (ev.targetHp ? Math.max(0, ev.targetHp.before - ev.targetHp.after) : 0);
  for (const ev of events) {
    const a = row(ev.actor), t = row(ev.target);
    if (ev.kind === 'attack') {
      if (a) { if (ev.crit) { a.crits++; a.hits++; } else if (ev.hit) a.hits++; else a.misses++; }
      if (ev.hit) { if (a) a.dealt += hpDelta(ev); if (t) t.taken += hpDelta(ev); }
    } else if (ev.kind === 'save' || ev.kind === 'damage') {
      if (ev.kind === 'save') { if (a) a.savesForced++; if (t && !ev.success) t.savesFailed++; }
      if (a) a.dealt += hpDelta(ev); if (t) t.taken += hpDelta(ev);
    } else if (ev.kind === 'heal') {
      const amt = ev.targetHp ? Math.max(0, ev.targetHp.after - ev.targetHp.before) : 0;
      if (a) a.healGiven += amt; if (t) t.healReceived += amt;
    } else if (ev.kind === 'downed') {
      const v = row(ev.actor); if (v) { v.state = ev.state; v.fellRound ??= ev.round; }
      if (ev.by) { const k = row(ev.by); if (k) k.kills++; }
      if (!firstFall) firstFall = {name: ev.actor.name, round: ev.round};
      note(ev.round, describe(ev).text);
    } else if (ev.kind === 'fled') {
      const v = row(ev.actor); if (v) { v.state = 'fled'; v.fellRound = ev.round; }
      note(ev.round, describe(ev).text);
    } else if (ev.kind === 'effect') { if (ev.applied) tally(ev.name).applied++; else tally(ev.name).blocked++; }
    else if (ev.kind === 'effectEnd') tally(ev.name).ended++;
    else if (ev.kind === 'objective') {
      if (ev.phase === 'start') objText.set(ev.side, ev.text);
      else { if (!objRounds.has(ev.round)) objRounds.set(ev.round, {round: ev.round, final: ev.phase === 'final', items: []}); objRounds.get(ev.round).items.push({side: ev.side, name: ev.sideName, text: ev.text}); }
    }
    else if (ev.kind === 'write') writes.push(ev);
    else if (ev.kind === 'skipped') {
      skipped++;
      const row = skippedRows.get(ev.reason) ?? {reason: ev.reason, kind: ev.skipKind ?? 'unsupported', count: 0, creatures: new Set()};
      row.count++; row.creatures.add(ev.actor?.name ?? ''); skippedRows.set(ev.reason, row);
    }
    else if (ev.kind === 'roundEnd') {
      if (!timeline.has(ev.round)) timeline.set(ev.round, {round: ev.round, notes: [], hp: null});
      timeline.get(ev.round).hp = ev.hp.map(h => ({name: by.get(h.id)?.name ?? '', hp: h.hp, state: h.state}));
      for (const h of ev.hp) { const r = by.get(h.id); if (r) { r.hp = h.hp; if (h.state) r.state = h.state; } }
    }
  }
  const rounds = Math.max(0, ...events.map(e => e.round ?? 0));
  const sides = start.sides.map(s => ({...s, creatures: [...by.values()].filter(c => c.side === s.key)}));
  const winner = end?.winner ?? null;
  for (const s of sides) {
    s.dealt = s.creatures.reduce((n, c) => n + c.dealt, 0); s.taken = s.creatures.reduce((n, c) => n + c.taken, 0);
    s.standing = s.creatures.filter(c => c.state === 'up').length;
    s.kills = s.creatures.reduce((n, c) => n + c.kills, 0);
    for (const c of s.creatures) c.survived = c.fellRound ? Math.max(0, c.fellRound - 1) : rounds;
    s.survived = s.standing ? rounds : Math.max(0, ...s.creatures.map(c => c.survived));
    const fell = s.creatures.filter(c => c.fellRound).sort((a, b) => a.fellRound - b.fellRound)[0];
    s.firstFall = fell ? {name: fell.name, round: fell.fellRound} : null;
    const top = [...s.creatures].sort((a, b) => b.dealt - a.dealt || b.kills - a.kills)[0];
    s.mvp = top && top.dealt > 0 ? {name: top.name, dealt: top.dealt} : null;
    // The side's objective, when it is not the default: what it was, and whether it was achieved (text, never colour alone).
    const ob = start.setup?.sides?.find(x => x.key === s.key)?.objective;
    s.objective = ob && ob.kind !== 'defeat' ? {label: OBJECTIVES[ob.kind] ?? ob.kind, text: objText.get(s.key) ?? '', result: end?.objective?.side === s.key ? (end.objective.result === 'won' ? 'Achieved' : 'Failed') : 'Not achieved'} : null;
    // A text status for the banner (never colour alone).
    s.status = errored ? 'Stopped by a problem' : winner === s.key ? 'Winner' : s.standing === 0 ? (s.creatures.length && s.creatures.every(c => c.state === 'fled') ? 'Fled' : 'Defeated') : (report_stopped ? 'Stopped' : 'Draw');
  }
  sides.sort((a, b) => (b.key === winner) - (a.key === winner));
  const objectiveRounds = [...objRounds.values()].sort((x, y) => x.round - y.round);
  return {objectiveRounds, winner: end?.winner ?? null, winnerName: end?.winnerName ?? null, reason: end?.reason ?? 'The run did not finish.', stopped: Boolean(end?.stopped), errored, rounds, firstFall, skipped, needsMulti, effects: [...fx.values()], skippedTable: [...skippedRows.values()].map(r => ({reason: r.reason, kind: r.kind, label: skipLabel(r.kind), count: r.count, creatures: [...r.creatures].filter(Boolean).sort()})).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)), writes: writes.map(w => ({verdict: w.verdict, text: w.text, actor: w.actor, count: w.count})), sides, timeline: [...timeline.values()].sort((x, y) => x.round - y.round)};
}

/** Short plain text for the GM-only chat summary and for copying. */
export function summaryText(report) {
  if (!report) return 'No report yet.';
  const lines = [`${report.winnerName ? `${report.winnerName} wins` : report.errored ? 'Stopped by a problem' : report.stopped ? 'Stopped' : 'Draw'} after ${report.rounds} round${report.rounds === 1 ? '' : 's'}. ${report.reason}`];
  if (report.firstFall) lines.push(`First to fall: ${report.firstFall.name} (round ${report.firstFall.round}).`);
  for (const s of report.sides) {
    lines.push('', `${s.name} (${s.status ?? ''}): ${s.standing} of ${s.creatures.length} standing, ${s.dealt} damage dealt, ${s.taken} taken, ${s.kills ?? 0} kills, survived ${s.survived ?? 0} rounds.${s.firstFall ? ` First to fall: ${s.firstFall.name} (round ${s.firstFall.round}).` : ''}${s.mvp ? (report.errored ? ` Most damage before the run stopped: ${s.mvp.name} (${s.mvp.dealt}); no MVP was decided.` : ` MVP: ${s.mvp.name} (${s.mvp.dealt} damage).`) : ''}`);
    for (const c of s.creatures) lines.push(`  ${c.name}: ${c.hp ?? '?'}/${c.maxHp ?? '?'} HP, ${c.dealt} dealt, ${c.taken} taken, ${c.hits} hits, ${c.misses} misses, ${c.crits} crits, ${c.healGiven} healed, ${c.kills} kills, ${c.state === 'up' ? 'standing' : c.state}.`);
  }
  for (const s of report.sides) if (s.objective) lines.push('', `Objective, ${s.name}: ${s.objective.label}. ${s.objective.text} ${s.objective.result}.`);
  if (report.objectiveRounds?.length) {
    lines.push('', 'Objective progress:');
    for (const r of report.objectiveRounds) for (const it of r.items) lines.push(`  ${r.final ? `When the fight ended (round ${r.round})` : `Round ${r.round}`}, ${it.name}: ${it.text}`);
  }
  if (report.effects?.length) lines.push('', 'Conditions and effects: ' + report.effects.map(e => `${e.name} applied ${e.applied}${e.blocked ? `, did not apply ${e.blocked}` : ''}${e.ended ? `, ended ${e.ended}` : ''}`).join('; ') + '.');
  if (report.needsMulti?.length) lines.push('', `Needs Multiattack data: ${report.needsMulti.map(n => n.creature).join(', ')}`);
  if (report.skippedTable?.length) {
    lines.push('', `Skipped actions (${report.skipped}):`);
    for (const r of report.skippedTable) lines.push(`  [${r.label}] ${r.reason} ${r.count} time${r.count === 1 ? '' : 's'}: ${r.creatures.join(', ')}`);
  } else if (report.skipped) lines.push(`${report.skipped} action${report.skipped === 1 ? ' was' : 's were'} skipped (see the running report).`);
  if (report.writes?.length) {
    lines.push('', `Writes to real actors (${report.writes.length}):`);
    for (const w of report.writes) lines.push(`  ${w.verdict === 'allowed' ? 'Allowed' : 'Blocked'}: ${w.text}`);
  }
  return lines.join('\n');
}
