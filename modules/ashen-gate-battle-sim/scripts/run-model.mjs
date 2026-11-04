/**
 * The Run screen's one view-model. Pure: the app's context in, plain data out. The three renderers (Initiative ladder, Two armies,
 * Table map in run-view.mjs) only lay this data out, so every view shows the same facts.
 */
import {describe} from './log.mjs';
import {OBJECTIVES} from './objectives.mjs';
import {SPEEDS, VIEWS, DEFAULT_VIEW, normalizeSpeed} from './constants.mjs';

export const statusLabel = s => ({idle: 'Ready', running: 'Running', paused: 'Paused', finished: 'Finished'}[s] ?? 'Ready');

/** Healthy above half, Bloodied at half or less, Critical at a quarter or less. */
export function hpBand(hp, max) { const f = max > 0 ? hp / max : 0; return f <= 0.25 ? 'critical' : f <= 0.5 ? 'bloodied' : 'healthy'; }
const BAND_WORD = {healthy: 'Healthy', bloodied: 'Bloodied', critical: 'Critical'};
const OUT_WORD = {dead: 'Dead', down: 'Down', stable: 'Stable', fled: 'Fled'};
const CRESTS = ['shield', 'sword', 'crown', 'flame'];
const SIDE_KEYS = ['a', 'b', 'c', 'd'];

/** Standing, damage dealt and team hit points per side, from the latest snapshot and the per-creature stats. Pure. */
export function sideScores({sides = [], combatants = [], stats = null} = {}) {
  return sides.map(s => {
    const mine = combatants.filter(x => x.side === s.key);
    const get = x => stats?.get?.(x.id);
    return {key: s.key, name: s.name, total: mine.length, standing: mine.filter(x => x.state === 'up').length,
      hp: mine.reduce((n, x) => n + (x.state === 'up' ? Math.max(0, x.hp ?? 0) : 0), 0), max: mine.reduce((n, x) => n + Math.max(0, x.maxHp ?? 0), 0),
      dealt: mine.reduce((n, x) => n + (get(x)?.dealt ?? 0), 0)};
  });
}

/** What an objective row shows: the label, the latest progress text from the report events, and a state (icon and word). */
export function objectiveRows({sides = [], events = [], finished = false} = {}) {
  const end = events.find(e => e.kind === 'end');
  return sides.filter(s => s.objective && s.objective.kind !== 'defeat').map(s => {
    const mine = events.filter(e => e.kind === 'objective' && e.side === s.key);
    const last = mine.filter(e => e.phase !== 'start').at(-1) ?? mine[0];
    const mark = end?.objective?.side === s.key ? (end.objective.result === 'won' ? ['met', 'Achieved'] : ['failed', 'Failed']) : null;
    const [state, word] = mark ?? (finished ? ['na', 'Not achieved'] : ['prog', 'In progress']);
    return {key: s.key, name: s.name, label: OBJECTIVES[s.objective.kind] ?? s.objective.kind, text: last?.text ?? '', state, word};
  });
}

/** Events that count as "the last action": something a creature did, not a heading or a note. */
const ACTION_KINDS = new Set(['move', 'attack', 'save', 'damage', 'heal', 'stabilize', 'free', 'buff', 'surge', 'escape', 'reaction', 'survive', 'deathSave', 'fled']);

export const initialsOf = name => { const w = String(name ?? '').replace(/^\[[^\]]*\]\s*/, '').split(/\s+/).filter(Boolean); return ((w.length > 1 ? w[0][0] + w[1][0] : (w[0] ?? '').slice(0, 2)) || '?').toUpperCase(); };
const round1 = n => Math.round(n * 100) / 100;

/** Who has had a turn in the current round: the actors of the turn events after the latest round event. */
export function playedThisRound(events = []) {
  const played = new Set();
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    if (ev.kind === 'round') break;
    if (ev.kind === 'turn' && ev.actor?.id) played.add(ev.actor.id);
  }
  return played;
}

/** The latest action line, and the latest plan for the creature now acting. */
export function latest(events = [], activeId = null) {
  let last = null, plan = '';
  for (let i = events.length - 1; i >= 0 && (!last || (activeId && !plan)); i--) {
    const ev = events[i];
    if (!last && ACTION_KINDS.has(ev.kind)) { const d = describe(ev); if (d.text) last = {text: d.text, tone: d.tone}; }
    if (activeId && !plan && ev.kind === 'plan' && ev.actor?.id === activeId) plan = ev.text ?? '';
    if (activeId && ev.kind === 'turn' && ev.actor?.id === activeId && !plan) plan = '';
    if (ev.kind === 'round' && last) break;
  }
  return {last, plan};
}

/** Recent readable lines, newest first (no headings, no hidden events). */
export function recentLines(events = [], n = 6) {
  const out = [];
  for (let i = events.length - 1; i >= 0 && out.length < n; i--) {
    const d = describe(events[i]);
    if (!d.text || d.tone === 'hidden' || d.tone === 'round' || d.tone === 'turn') continue;
    out.push({text: d.text, tone: d.tone});
  }
  return out;
}

export function cardOf(c, {activeId, played, statusInfo, sideName, crest}) {
  const max = Math.max(0, c.maxHp ?? 0), hp = Math.max(0, c.hp ?? 0);
  const out = c.state !== 'up';
  const band = out ? 'critical' : hpBand(hp, max);
  const active = c.id === activeId && !out;
  const conds = (c.statuses ?? []).filter(id => id !== 'concentrating').map(id => statusInfo(id)).filter(Boolean);
  const chips = [];
  if (active) chips.push({kind: 'act', text: 'Acting'});
  if (OUT_WORD[c.state]) chips.push({kind: 'down', text: OUT_WORD[c.state]});
  if ((c.statuses ?? []).includes('concentrating')) chips.push({kind: 'conc', text: 'Concentrating'});
  for (const i of conds) chips.push({kind: 'cond', text: i.name});
  const turnWord = OUT_WORD[c.state] ?? (active ? 'Acting' : played.has(c.id) ? 'Acted' : 'Waiting');
  return {
    id: c.id, name: c.name, side: c.side, sideName, crest, img: c.img ?? '', initial: initialsOf(c.name),
    hp, maxHp: max, tempHp: c.tempHp ?? 0, pct: max ? Math.min(100, Math.round(hp / max * 100)) : 0, band, bandWord: out ? OUT_WORD[c.state] : BAND_WORD[band],
    ac: c.ac ?? null, initiative: c.initiative === null || c.initiative === undefined ? null : round1(c.initiative),
    state: c.state, out, active, played: played.has(c.id), turnWord, chips,
    death: c.state === 'down' && c.death ? `Death saves: ${c.death.success} of 3 successes, ${c.death.failure} of 3 failures` : ''
  };
}

/**
 * c: {run, draft, combatants, activeId, statusInfo, stats, speed, view, logOpen}.
 * Returns the facts every view shows: header, now-acting strip, sides with their cards, initiative order, objectives, log state.
 */
export function runModel(c) {
  const run = c.run ?? {status: 'idle', round: 0, events: []};
  const events = run.events ?? [];
  const sides = c.draft?.sides ?? [];
  const statusInfo = c.statusInfo ?? (() => null);
  const finished = run.status === 'finished';
  const live = run.status === 'running' || run.status === 'paused';
  const played = playedThisRound(events);
  const activeId = finished ? null : (c.activeId ?? null);
  const combatants = c.combatants ?? [];
  const crestOf = key => CRESTS[Math.max(0, SIDE_KEYS.indexOf(key))] ?? 'shield';
  const nameOf = key => sides.find(s => s.key === key)?.name ?? key;
  const all = combatants.map(x => cardOf(x, {activeId, played, statusInfo, sideName: nameOf(x.side), crest: crestOf(x.side)}));
  const scores = sideScores({sides, combatants, stats: c.stats});
  const groups = sides.map((s, i) => {
    const sc = scores[i];
    return {key: s.key, name: s.name, crest: crestOf(s.key), total: sc.total, standing: sc.standing, hp: sc.hp, maxHp: sc.max, dealt: sc.dealt,
      pct: sc.max ? Math.min(100, Math.round(sc.hp / sc.max * 100)) : 0, out: sc.total > 0 && sc.standing === 0, cards: all.filter(k => k.side === s.key)};
  }).filter(g => g.cards.length);
  const ladder = [...all].sort((a, b) => (b.initiative ?? -Infinity) - (a.initiative ?? -Infinity) || a.name.localeCompare(b.name));
  const active = all.find(k => k.id === activeId) ?? null;
  const {last, plan} = latest(events, activeId);
  const view = VIEWS.includes(c.view) ? c.view : DEFAULT_VIEW;
  return {
    view, speed: SPEEDS.includes(c.speed) ? c.speed : normalizeSpeed(c.speed),
    status: run.status, statusWord: statusLabel(run.status), live, paused: run.status === 'paused', finished,
    round: run.round ?? 0, cap: c.draft?.rules?.roundCap ?? 30,
    turn: active ? {id: active.id, name: active.name, sideName: active.sideName, side: active.side} : null,
    active, plan: active ? plan : '', last,
    sides: groups, ladder, empty: all.length === 0,
    recent: recentLines(events),
    objectives: objectiveRows({sides, events, finished}),
    log: {open: c.logOpen !== false, count: events.length}
  };
}
