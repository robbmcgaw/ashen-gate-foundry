/**
 * Team objectives. Pure: plain data in, plain data out, no Foundry globals. Each side has one objective, chosen in Setup:
 *   defeat        Defeat the other side (the default; the fight is decided exactly as it always was).
 *   protect       Protect a creature: the side loses the moment it drops to 0 HP, and wins by surviving N rounds.
 *   rescue        Rescue and escape: a captive starts restrained, a rescuer frees it with an action, then the captive
 *                 plus a required number of the side's creatures must reach the exit.
 *   assassinate   Bring down a chosen creature of another side: the side wins the moment it is down.
 *   holdout       Hold out N rounds (the other side wins by clearing this side first).
 *   holdpoint     Keep a creature of the side inside a marked area at the end of each of N rounds in a row.
 *   breakthrough  Get a set number of the side's creatures to the exit.
 * Exits and points are marker tokens; "within the radius" uses the sim's own distance (gapFt: whole cells between the two
 * footprints, so a creature next to the marker is 5 ft away and one on it is 0).
 * Anything that ends the fight the usual way (one side left standing) still ends it; an objective only adds to that.
 */
import {gapFt, pathTo, key as cellKey} from './grid.mjs';

export const OBJECTIVES = Object.freeze({
  defeat: 'Defeat the other side',
  protect: 'Protect a creature',
  rescue: 'Rescue and escape',
  assassinate: 'Assassinate a target',
  holdout: 'Hold out',
  holdpoint: 'Hold the point',
  breakthrough: 'Break through and escape'
});
/** Which inputs each objective uses in Setup. */
export const OBJECTIVE_FIELDS = Object.freeze({
  defeat: [], protect: ['target', 'rounds'], rescue: ['target', 'marker', 'radius', 'count'], assassinate: ['target'],
  holdout: ['rounds'], holdpoint: ['marker', 'radius', 'rounds'], breakthrough: ['marker', 'radius', 'count']
});
export const DEFAULT_RADIUS = Object.freeze({rescue: 10, breakthrough: 10, holdpoint: 15});
export const MARKER_WORD = Object.freeze({rescue: 'exit', breakthrough: 'exit', holdpoint: 'point'});
export const AI_SWITCH_HINT = Object.freeze({
  defeat: '', protect: 'Guards screen the creature, healers look after it first, and enemies favour it as a target.',
  rescue: 'The nearest ally frees the captive, then the side heads for the exit and stays there.',
  assassinate: 'This side favours the target when choosing who to attack and move toward.',
  holdout: 'Creatures hold their positions instead of advancing, and let the enemy come.',
  holdpoint: 'Creatures head for the point and stay inside it.',
  breakthrough: 'Creatures head for the exit and stay there.'
});

const clampInt = (v, lo, hi, fb) => { const n = Math.round(Number(v)); return Number.isFinite(n) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, n)) : fb; };

export const defaultObjective = () => ({kind: 'defeat', targetId: '', markerId: '', radius: 10, rounds: 5, count: 1, ai: true});

/**
 * A complete, valid objective from partial or saved data. With tokenIds, a creature or marker that is no longer on the scene
 * is cleared (so Setup asks for it again) instead of being kept.
 */
export function normalizeObjective(raw = {}, tokenIds = null) {
  const kind = raw?.kind in OBJECTIVES ? raw.kind : 'defeat';
  const known = id => (typeof id === 'string' && id && (!tokenIds || tokenIds.includes(id)) ? id : '');
  return {
    kind, targetId: known(raw?.targetId), markerId: known(raw?.markerId),
    radius: clampInt(raw?.radius, 0, 120, DEFAULT_RADIUS[kind] ?? 10), rounds: clampInt(raw?.rounds, 1, 200, 5),
    count: clampInt(raw?.count, 0, 50, 1), ai: raw?.ai !== false
  };
}
/** The same objective with another kind: the radius goes back to that kind's default. */
export const withKind = (o, kind) => normalizeObjective({...o, kind, radius: DEFAULT_RADIUS[kind] ?? o?.radius});

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One plain sentence for an objective. names: id -> name. */
export function describeObjective(o, names = new Map()) {
  const who = names.get(o.targetId) ?? 'the chosen creature', at = names.get(o.markerId) ?? 'the marker';
  switch (o.kind) {
    case 'protect': return `Protect ${who}. The side loses the moment ${who} drops to 0 HP, and wins by surviving ${plural(o.rounds, 'round')} or by beating the other side.`;
    case 'rescue': return `Free ${who}, then get ${who}${o.count ? ` and ${plural(o.count, 'more creature')} of the side` : ''} to the exit at ${at} (within ${o.radius} ft).`;
    case 'assassinate': return `Bring down ${who}. The side wins the moment ${who} is down.`;
    case 'holdout': return `Hold out for ${plural(o.rounds, 'round')}. The other side wins by clearing this side first.`;
    case 'holdpoint': return `Keep a creature within ${o.radius} ft of ${at} at the end of each of ${plural(o.rounds, 'round')} in a row.`;
    case 'breakthrough': return `Get ${plural(o.count, 'creature')} of the side to the exit at ${at} (within ${o.radius} ft).`;
    default: return 'Defeat the other side.';
  }
}

// ---------- Setup validation ----------

/**
 * Problems with the objectives of a setup, each {side, text} in plain words that say what to change. Nothing is guessed:
 * a missing creature or marker is a problem, not a default. tokens: [{id, name, side}] where side is the side key the token
 * fights for or '' when it sits out.
 */
export function objectiveProblems(setup, tokens = []) {
  const out = [];
  const byId = new Map(tokens.map(t => [t.id, t]));
  const cap = setup.rules?.roundCap ?? 30;
  for (const s of setup.sides) {
    const o = s.objective;
    if (!o || o.kind === 'defeat') continue;
    const add = text => out.push({side: s.key, text: `${s.name}: ${text}`});
    const label = OBJECTIVES[o.kind];
    const mine = tokens.filter(t => t.side === s.key);
    const fields = OBJECTIVE_FIELDS[o.kind];
    const target = byId.get(o.targetId);
    if (fields.includes('target')) {
      if (!o.targetId || !target) add(`${label} needs a creature. Choose one in Setup → Sides.`);
      else if (o.kind === 'assassinate' ? (!target.side || target.side === s.key) : target.side !== s.key) add(o.kind === 'assassinate' ? `${target.name} must fight for another side to be the target. Choose a creature on a different side.` : `${target.name} must fight for ${s.name}. Choose a creature on this side, or change its side on the Creatures tab.`);
    }
    if (fields.includes('marker')) {
      const word = MARKER_WORD[o.kind], marker = byId.get(o.markerId);
      if (!o.markerId || !marker) add(`${label} needs a marker token for the ${word}. Put a token on the scene to mark it, set it to Sits out on the Creatures tab, and choose it here.`);
      else if (marker.side) add(`${marker.name} is fighting, so it cannot mark the ${word}. Set it to Sits out on the Creatures tab, or choose another token.`);
      else if (marker.id === o.targetId) add(`${marker.name} cannot be both the creature and the ${word}.`);
    }
    if (fields.includes('rounds') && o.rounds > cap) add(`${label} counts ${plural(o.rounds, 'round')}, but the round limit is ${cap}, so the fight would end in a draw first. Raise the round limit in Setup → Rules or lower the rounds.`);
    if (fields.includes('count')) {
      const others = mine.length - (o.kind === 'rescue' && target?.side === s.key ? 1 : 0);
      if (o.kind === 'breakthrough' && o.count < 1) add('Break through and escape needs at least 1 creature to reach the exit.');
      else if (o.count > others) add(`${label} needs ${plural(o.count, 'creature')}${o.kind === 'rescue' ? ' besides the captive' : ''} at the exit, but ${s.name} has ${others}.`);
    }
  }
  return out;
}

// ---------- the rules ----------

export const newMemory = () => ({freed: new Set(), streaks: {}, counted: {}});
const isDown = c => c?.state === 'down' || c?.state === 'stable' || c?.state === 'dead';
const near = (c, marker, radius, cellFt) => Boolean(c && marker) && gapFt(c, marker, cellFt) <= radius;
const stateWord = c => ({up: 'standing', down: 'down at 0 HP', stable: 'stable at 0 HP', dead: 'dead', fled: 'fled'}[c?.state] ?? 'missing');

/**
 * Has any side's objective been settled? Pure apart from the memory (the hold-the-point streak, counted once per round).
 * roundEnd is true when `round` has just finished; the immediate objectives are checked either way.
 * Returns {winner, reason, objective: {side, kind, result: 'won'|'lost'}} or null. With more than two sides a lost objective
 * leaves no single winner. If two objectives settle at once the first side in order is used.
 */
export function checkObjectives({sides, creatures, markers = [], cellFt = 5, round = 0, roundEnd = false, memory = newMemory()}) {
  for (const s of sides) {
    const o = s.objective;
    if (!o || o.kind === 'defeat') continue;
    const mine = creatures.filter(c => c.side === s.key), up = mine.filter(c => c.state === 'up');
    const target = creatures.find(c => c.id === o.targetId), marker = markers.find(m => m.id === o.markerId);
    const win = reason => verdict(sides, s, 'won', `${s.name} achieved its objective (${OBJECTIVES[o.kind].toLowerCase()}): ${reason}`, o);
    const lose = reason => verdict(sides, s, 'lost', reason, o);
    switch (o.kind) {
      case 'protect':
        if (target && isDown(target)) return lose(`${target.name} dropped to 0 HP, so ${s.name} loses its objective to protect ${target.name}.`);
        if (roundEnd && target && round >= o.rounds) return win(`${target.name} survived ${plural(o.rounds, 'round')}.`);
        break;
      case 'assassinate':
        if (target && isDown(target)) return win(`${target.name} is down.`);
        break;
      case 'holdout':
        if (roundEnd && round >= o.rounds && up.length) return win(`it held out for ${plural(o.rounds, 'round')}.`);
        break;
      case 'holdpoint':
        if (roundEnd && marker && memory.counted[s.key] !== round) {
          memory.counted[s.key] = round;
          memory.streaks[s.key] = up.some(c => near(c, marker, o.radius, cellFt)) ? (memory.streaks[s.key] ?? 0) + 1 : 0;
          if (memory.streaks[s.key] >= o.rounds) return win(`a creature was inside the area at the end of ${plural(o.rounds, 'round')} in a row.`);
        }
        break;
      case 'breakthrough': {
        const there = up.filter(c => near(c, marker, o.radius, cellFt));
        if (marker && there.length >= o.count) return win(`${plural(there.length, 'creature')} reached the exit.`);
        break;
      }
      case 'rescue': {
        if (!marker || !target || target.side !== s.key || !memory.freed.has(target.id) || target.state !== 'up' || !near(target, marker, o.radius, cellFt)) break;
        const others = up.filter(c => c.id !== target.id && near(c, marker, o.radius, cellFt));
        if (others.length >= o.count) return win(`${target.name} was freed and reached the exit${o.count ? ` with ${plural(others.length, 'other creature')}` : ''}.`);
        break;
      }
      default: break;
    }
  }
  return null;
}
function verdict(sides, side, result, reason, o) {
  const others = sides.filter(s => s.key !== side.key);
  const winner = result === 'won' ? side.key : others.length === 1 ? others[0].key : null;
  return {winner, reason, objective: {side: side.key, kind: o.kind, result}};
}

/** Where each non-default objective stands, for the per-round report: [{side, name, text}]. */
export function progressItems({sides, creatures, markers = [], cellFt = 5, round = 0, memory = newMemory()}) {
  const out = [];
  for (const s of sides) {
    const o = s.objective;
    if (!o || o.kind === 'defeat') continue;
    const up = creatures.filter(c => c.side === s.key && c.state === 'up');
    const target = creatures.find(c => c.id === o.targetId), marker = markers.find(m => m.id === o.markerId);
    const at = c => near(c, marker, o.radius, cellFt);
    let text;
    switch (o.kind) {
      case 'protect': text = `${target?.name ?? 'The creature'} is ${stateWord(target)}. Round ${round} of ${o.rounds}.`; break;
      case 'assassinate': text = `${target?.name ?? 'The target'} is ${stateWord(target)}.`; break;
      case 'holdout': text = `Round ${round} of ${o.rounds}; ${plural(up.length, 'creature')} standing.`; break;
      case 'holdpoint': text = `${plural(up.filter(at).length, 'creature')} inside the area now; ${memory.streaks[s.key] ?? 0} of ${o.rounds} rounds in a row.`; break;
      case 'breakthrough': text = `${up.filter(at).length} of ${o.count} needed creatures at the exit.`; break;
      case 'rescue': text = `${target?.name ?? 'The captive'} is ${memory.freed.has(o.targetId) ? 'free' : 'still held'}${target && at(target) ? ' and at the exit' : ''}; ${up.filter(c => c.id !== o.targetId && at(c)).length} of ${o.count} other creatures at the exit.`; break;
      default: text = '';
    }
    out.push({side: s.key, name: s.name, text});
  }
  return out;
}

// ---------- AI weighting (each function is a no-op unless the side's objective is on and its switch is on) ----------

/** The side's objective when its AI switch is on, else null. view.objectives = {sides: {key: objective}, markers, freed}. */
export function aiObjective(sideKey, view) {
  const o = view?.objectives?.sides?.[sideKey];
  return o && o.kind !== 'defeat' && o.ai !== false ? o : null;
}
const standing = (view, side) => view.creatures.filter(c => c.side === side && c.state === 'up');
const markerOf = (o, view) => view.objectives?.markers?.find(m => m.id === o.markerId) ?? null;

/** Enemies this creature should favour as a target: its own side's assassination target, and any protected creature of another side. */
export function focusTargets(me, view) {
  const out = [];
  const mine = aiObjective(me.side, view);
  if (mine?.kind === 'assassinate') { const t = view.creatures.find(c => c.id === mine.targetId); if (t && t.side !== me.side && t.state === 'up') out.push(t); }
  for (const [side, o] of Object.entries(view.objectives?.sides ?? {})) {
    if (side === me.side || o.kind !== 'protect' || o.ai === false) continue;
    const t = view.creatures.find(c => c.id === o.targetId);
    if (t && t.side === side && t.state === 'up' && !out.some(x => x.id === t.id)) out.push(t);
  }
  return out;
}
/** The creature of this creature's side that healers look after first (the protected one), or ''. */
export function favouredAllyId(me, view) {
  const o = aiObjective(me.side, view);
  return o?.kind === 'protect' && o.targetId !== me.id ? o.targetId : '';
}
/** True when the side is holding out and its creatures should wait for the enemy rather than advance. */
export const holdingOut = (me, view) => aiObjective(me.side, view)?.kind === 'holdout';

/** The captive this creature should free, or null. Only the nearest ally (by distance, then id) goes. */
export function freeTarget(me, view) {
  const o = aiObjective(me.side, view);
  if (o?.kind !== 'rescue' || view.objectives.freed?.has(o.targetId)) return null;
  const cap = view.creatures.find(c => c.id === o.targetId);
  if (!cap || cap.side !== me.side || cap.state !== 'up' || cap.id === me.id) return null;
  const pick = standing(view, me.side).filter(c => c.id !== cap.id).sort((a, b) => gapFt(a, cap, view.cellFt) - gapFt(b, cap, view.cellFt) || String(a.id).localeCompare(String(b.id)))[0];
  return pick?.id === me.id ? cap : null;
}

const LEASH_FT = 10;
/** A guard of a protected creature moves to the reachable cell within 10 ft of it that is closest to the enemy nearest to it. */
export function guardPlan(me, view) {
  const o = aiObjective(me.side, view);
  if (o?.kind !== 'protect' || me.params?.stance === 'hold' || !(me.speedFt > 0)) return null;
  const t = view.creatures.find(c => c.id === o.targetId);
  if (!t || t.id === me.id || t.side !== me.side || t.state !== 'up') return null;
  const foes = view.creatures.filter(c => c.side !== me.side && c.state === 'up');
  if (!foes.length) return null;
  const threat = [...foes].sort((a, b) => gapFt(a, t, view.cellFt) - gapFt(b, t, view.cellFt) || String(a.id).localeCompare(String(b.id)))[0];
  const map = view.reachFor(me, me.speedFt);
  const cells = [...map.entries()].filter(([, n]) => !n.passOnly).map(([k, n]) => ({k, n, toT: gapFt({...me, cell: n.cell}, t, view.cellFt), toFoe: gapFt({...me, cell: n.cell}, threat, view.cellFt)}));
  const guarding = cells.filter(c => c.toT <= LEASH_FT).sort((a, b) => a.toFoe - b.toFoe || a.n.cost - b.n.cost || (a.k < b.k ? -1 : 1));
  const label = `Objective (protect ${t.name})`;
  if (guarding.length) {
    const best = guarding[0];
    if (!best.n.prev) return {kind: 'stay', target: null, why: `${label}: ${me.name} is already screening ${t.name} from ${threat.name}`};
    return {kind: 'move', path: pathTo(map, best.n.cell), dash: false, ft: best.n.cost, why: `${label}: ${me.name} moves ${best.n.cost} ft to stand within ${LEASH_FT} ft of ${t.name} on the side of ${threat.name}`};
  }
  const closest = cells.filter(c => c.n.prev).sort((a, b) => a.toT - b.toT || a.n.cost - b.n.cost || (a.k < b.k ? -1 : 1))[0];
  if (!closest || closest.toT >= gapFt(me, t, view.cellFt)) return null;
  return {kind: 'move', path: pathTo(map, closest.n.cell), dash: false, ft: closest.n.cost, why: `${label}: ${me.name} moves ${closest.n.cost} ft toward ${t.name}`};
}

/**
 * Heading for the exit or the point. Used by Rescue (once the captive is free), Break through and Hold the point. A creature
 * already inside the radius stays. Otherwise it follows the shortest path (searched up to four turns of movement; beyond that
 * it steps to the reachable cell nearest the marker) and ends on a cell it can stand on. No Dash.
 */
export function exitPlan(me, view) {
  const o = aiObjective(me.side, view);
  if (!o || !['rescue', 'breakthrough', 'holdpoint'].includes(o.kind) || me.params?.stance === 'hold') return null;
  if (o.kind === 'rescue' && !view.objectives.freed?.has(o.targetId)) return null;
  const marker = markerOf(o, view);
  if (!marker) return null;
  const word = MARKER_WORD[o.kind], label = `Objective (${OBJECTIVES[o.kind].toLowerCase()})`;
  const dist = cell => gapFt({...me, cell}, marker, view.cellFt);
  if (dist(me.cell) <= o.radius) return {kind: 'stay', target: null, why: `${label}: ${me.name} is within ${o.radius} ft of the ${word} and stays`};
  if (!(me.speedFt > 0)) return null;
  const steps = Math.floor(me.speedFt / view.cellFt);
  const far = view.reachFor(me, me.speedFt * 4);
  const goals = [...far.entries()].filter(([, n]) => !n.passOnly && n.prev && dist(n.cell) <= o.radius).sort((a, b) => a[1].cost - b[1].cost || (a[0] < b[0] ? -1 : 1));
  let path = [];
  if (goals.length) {
    path = pathTo(far, goals[0][1].cell).slice(0, steps);
    while (path.length && far.get(cellKey(path.at(-1)))?.passOnly) path.pop();
  } else {
    const near1 = view.reachFor(me, me.speedFt);
    const best = [...near1.entries()].filter(([, n]) => !n.passOnly && n.prev).sort((a, b) => dist(a[1].cell) - dist(b[1].cell) || a[1].cost - b[1].cost || (a[0] < b[0] ? -1 : 1))[0];
    if (best && dist(best[1].cell) < dist(me.cell)) path = pathTo(near1, best[1].cell);
  }
  if (!path.length) return null;
  return {kind: 'move', path, dash: false, ft: path.length * view.cellFt, why: `${label}: ${me.name} moves ${path.length * view.cellFt} ft toward the ${word}`};
}
