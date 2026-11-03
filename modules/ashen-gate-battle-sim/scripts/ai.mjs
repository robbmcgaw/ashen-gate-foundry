/**
 * Decision making. Pure: it reads a snapshot (view) and returns a choice plus a plain-words reason. dnd5e does the rolling.
 * Every creature, player character or monster, uses the same rules with its own parameters.
 * Creature: {id,name,side,cell,w,h,hp,maxHp,tempHp,ac,speedFt,state,saves,options,params}
 * Option: {key,name,kind:'attack'|'save'|'damage'|'heal',slot:'action'|'bonus',melee,reach,range,leveled,toHit,avg,saveDc,saveAbility,onSave}
 * view: {cellFt, creatures, grid:{sees}, reachFor(creature, maxFt), lastTargets:Map}
 */
import {gapFt, pathTo, key} from './grid.mjs';
import {placements} from './area.mjs';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const isUp = c => c.state === 'up';
export const enemiesOf = (me, view) => view.creatures.filter(c => c.side !== me.side && isUp(c));
export const alliesOf = (me, view) => view.creatures.filter(c => c.side === me.side && c.id !== me.id && c.state !== 'dead' && c.state !== 'fled');
const pctHp = c => (c.maxHp > 0 ? (c.hp / c.maxHp) * 100 : 100);

/** Expected damage of an option against a target, with the numbers that explain it. */
export function expectedDamage(opt, target) {
  if (opt.kind === 'multi') {
    let best = null;
    for (const v of opt.variants) {
      let ev = 0;
      const parts = [];
      for (const {option, count} of v) { ev += count * expectedDamage(option, target).ev; parts.push(`${count} x ${option.name}`); }
      if (!best || ev > best.ev) best = {ev, why: `Multiattack ${parts.join(' + ')}`};
    }
    return best ?? {ev: 0, why: ''};
  }
  const avg = opt.avg ?? 0;
  if (opt.kind === 'damage') return {ev: avg, why: `${avg.toFixed(1)} damage, no roll to hit`};
  if (opt.kind === 'attack') {
    const need = (target.ac ?? 10) - (opt.toHit ?? 0);
    const hit = clamp((21 - need) / 20, 0.05, 0.95);
    return {ev: hit * avg, why: `${Math.round(hit * 100)}% to hit AC ${target.ac} x ${avg.toFixed(1)} damage`};
  }
  if (opt.kind === 'save') {
    const mod = target.saves?.[opt.saveAbility] ?? 0;
    const fail = clamp((opt.saveDc - mod - 1) / 20, 0.05, 0.95);
    const half = opt.onSave === 'half' ? (1 - fail) * avg / 2 : 0;
    return {ev: fail * avg + half, why: `${Math.round(fail * 100)}% to fail DC ${opt.saveDc} x ${avg.toFixed(1)} damage`};
  }
  return {ev: 0, why: ''};
}
export const expectedHeal = (opt, target) => Math.min(opt.avg ?? 0, Math.max(0, target.maxHp - target.hp));

export function inRange(me, opt, target, view, at = me.cell) {
  if (opt.kind === 'multi') return opt.variants.flat().some(c => inRange(me, c.option, target, view, at));
  const from = {...me, cell: at};
  const gap = gapFt(from, target, view.cellFt);
  const reach = opt.melee ? (opt.reach ?? 5) : (opt.range ?? 5);
  if (gap > reach) return false;
  return opt.melee || view.grid.sees(at, target.cell);
}

const threatOf = (c, me) => Math.max(0, ...c.options.filter(o => o.kind !== 'heal').map(o => expectedDamage(o, me).ev));

/** Picks a target by the creature's priority. Returns {target, why} or null. */
export function pickTarget(me, pool, view) {
  if (!pool.length) return null;
  const near = c => gapFt(me, c, view.cellFt);
  const metric = {
    nearest: c => [near(c)], 'lowest-hp': c => [c.hp + (c.tempHp ?? 0), near(c)], 'lowest-ac': c => [c.ac, near(c)],
    'highest-threat': c => [-threatOf(c, me), near(c)], 'focus-fire': c => [near(c)]
  }[me.params.target] ?? (c => [near(c)]);
  let list = pool;
  let label = {nearest: 'nearest', 'lowest-hp': 'lowest HP', 'lowest-ac': 'lowest AC', 'highest-threat': 'most dangerous', 'focus-fire': 'nearest'}[me.params.target] ?? 'nearest';
  if (me.params.target === 'focus-fire') {
    const last = list.find(c => c.id === view.lastTargets?.get(me.id));
    if (last) return {target: last, why: `${me.name} keeps attacking ${last.name}`};
  }
  const sorted = [...list].sort((a, b) => {
    const ma = metric(a), mb = metric(b);
    for (let i = 0; i < ma.length; i++) if (ma[i] !== mb[i]) return ma[i] - mb[i];
    return near(a) - near(b) || String(a.id).localeCompare(String(b.id));
  });
  const t = sorted[0];
  const detail = me.params.target === 'lowest-hp' ? ` (${t.hp} HP)` : me.params.target === 'lowest-ac' ? ` (AC ${t.ac})` : me.params.target === 'nearest' || me.params.target === 'focus-fire' ? ` (${near(t)} ft away)` : '';
  return {target: t, why: `${me.name} targets ${t.name}: ${label}${detail}`};
}

const offensive = (me, slot) => me.options.filter(o => o.kind !== 'heal' && o.slot === slot && o.affordable !== false);
const healing = (me, slot) => me.options.filter(o => o.kind === 'heal' && o.slot === slot && o.affordable !== false);

/**
 * How an option fares against a target from a position: {ev, why, placement?} or null when it cannot be used there.
 * An area option is judged by its best placement that includes the target: enemies add expected damage and, unless the
 * Setup rule is off, allies in the area subtract it.
 */
export function evaluate(me, opt, target, view, at = me.cell) {
  if (opt.area) {
    const ff = view.friendlyFire ?? {avoid: view.avoidFriendlyFire !== false, weight: 1, margin: 20};
    const scoredP = placements(me, opt, view, at).map(p => {
      let gain = 0, cost = 0, foes = 0, friends = 0;
      for (const t of p.targets) {
        if (t.state !== 'up') continue;
        const e = expectedDamage(opt, t).ev;
        if (t.side === me.side) { cost += e; friends++; } else { gain += e; foes++; }
      }
      return {p, gain, cost, foes, friends, net: gain - (ff.avoid ? ff.weight * cost : 0)};
    });
    // Catching allies is allowed only when it beats the best placement that catches none by the Setup margin.
    const bestFree = Math.max(0, ...scoredP.filter(x => x.friends === 0).map(x => x.net));
    let best = null;
    for (const x of scoredP.filter(y => y.p.targets.some(t => t.id === target.id))) {
      if (x.net <= 0) continue;
      if (ff.avoid && x.friends > 0 && x.net < bestFree * (1 + ff.margin / 100)) continue;
      if (!best || x.net > best.ev) best = {ev: x.net, placement: x.p, why: `${x.foes} ${x.foes === 1 ? 'enemy' : 'enemies'}${x.friends ? ` and ${x.friends} ${x.friends === 1 ? 'ally' : 'allies'}` : ''} in the area, ${x.gain.toFixed(1)} expected on enemies${x.friends && ff.avoid ? ` minus ${(ff.weight * x.cost).toFixed(1)} for allies` : ''}`};
    }
    return best;
  }
  if (!inRange(me, opt, target, view, at)) return null;
  const e = expectedDamage(opt, target);
  return {ev: e.ev, why: e.why};
}

/** Options that can be used against the target from `at`, after the spell policy and melee/ranged preference. */
function scored(me, options, target, view, at) {
  let list = options.map(o => ({o, r: evaluate(me, o, target, view, at)})).filter(x => x.r);
  if (me.params.spells === 'never') list = list.filter(x => !x.o.leveled);
  if (me.params.spells === 'conserve') {
    const bestFree = Math.max(0, ...list.filter(x => !x.o.leveled).map(x => x.r.ev));
    list = list.filter(x => !x.o.leveled || x.r.ev > 1.5 * bestFree);
  }
  if (me.params.prefer !== 'any') {
    const want = list.filter(x => (me.params.prefer === 'melee') === Boolean(x.o.melee));
    if (want.length) list = want;
  }
  return list;
}
/** The variant of a Multiattack that does the most against this target: [{option, count}, ...]. */
export function bestVariant(opt, target) {
  let best = null;
  for (const v of opt.variants) {
    const ev = v.reduce((n, {option, count}) => n + count * expectedDamage(option, target).ev, 0);
    if (!best || ev > best.ev) best = {ev, v};
  }
  return best?.v ?? [];
}
export function bestOption(me, options, target, view, at) {
  const list = scored(me, options, target, view, at).sort((a, b) => b.r.ev - a.r.ev || a.o.name.localeCompare(b.o.name));
  const top = list[0];
  return top ? {option: top.o, ev: top.r.ev, why: top.r.why, placement: top.r.placement} : null;
}

export const shouldFlee = (me, view) => me.params.fleeAt > 0 && pctHp(me) <= me.params.fleeAt && enemiesOf(me, view).length > 0;

/**
 * Movement for the turn. Returns {kind:'stay'|'move', target?, path?, dash?, why}.
 * Stays when something is already in range or the stance is hold; otherwise goes to the nearest cell from which the
 * best option reaches the target, Dashing (movement doubled, no action) when that is the only way.
 */
export function planMovement(me, view) {
  const foes = enemiesOf(me, view);
  if (!foes.length) return {kind: 'stay', why: 'No enemies are left standing'};
  const picked = pickTarget(me, foes, view);
  const target = picked.target;
  const opts = offensive(me, 'action');
  if (!opts.length) return {kind: 'stay', target, why: `${me.name} has no supported attack, so it takes the Dodge action`};
  if (bestOption(me, opts, target, view)) return {kind: 'stay', target, why: `${picked.why}; already in range`};
  if (me.params.stance === 'hold') {
    return {kind: 'stay', target, why: `${me.name} holds position`};
  }
  const tryReach = (maxFt, dash) => {
    const map = view.reachFor(me, maxFt);
    let best = null;
    for (const [k, node] of map) {
      if (node.passOnly || !node.prev) continue;
      if (!bestOption(me, opts, target, view, node.cell)) continue;
      if (!best || node.cost < best.node.cost || (node.cost === best.node.cost && k < best.k)) best = {k, node, map};
    }
    if (best) return {kind: 'move', target, path: pathTo(best.map, best.node.cell), dash, ft: best.node.cost, why: `${picked.why}; moves ${best.node.cost} ft${dash ? ' (Dash)' : ''} into range`};
    return {map};
  };
  const normal = tryReach(me.speedFt, false);
  if (normal.kind) return normal;
  const dashed = tryReach(me.speedFt * 2, true);
  if (dashed.kind) return dashed;
  // Cannot reach this turn: run at the target as far as possible.
  const map = dashed.map;
  let closest = null;
  for (const node of map.values()) {
    if (node.passOnly || !node.prev) continue;
    const gap = gapFt({...me, cell: node.cell}, target, view.cellFt);
    if (!closest || gap < closest.gap || (gap === closest.gap && node.cost < closest.node.cost)) closest = {gap, node};
  }
  if (!closest) return {kind: 'stay', target, why: `${me.name} cannot find a way toward ${target.name}`};
  return {kind: 'move', target, path: pathTo(map, closest.node.cell), dash: true, ft: closest.node.cost, why: `${picked.why}; cannot reach this turn, so it Dashes toward it`};
}

/**
 * The action to take for a slot ('action' or 'bonus') from where the creature stands now.
 * Healing first when an ally (or itself) is at or below the heal threshold and the heal is worth at least the best attack.
 * Returns {option, targetId, ev, why} or null.
 */
export const PRIORITIES = Object.freeze(['Rescue a downed ally', 'Heal an ally below the threshold', 'Attack or use the best offence']);
const isDowned = c => c.state === 'down' || c.state === 'stable';

/** What a creature would do to the enemies in a round if it were back on its feet: its best option's expected damage. */
export function damagePerRound(c, view) {
  const foes = view.creatures.filter(f => f.side !== c.side && isUp(f));
  let best = 0;
  for (const o of c.options ?? []) {
    if (o.kind === 'heal' || o.affordable === false) continue;
    for (const f of foes) best = Math.max(best, expectedDamage(o, f).ev);
  }
  return best;
}

/**
 * The action to take for a slot ('action' or 'bonus') from where the creature stands now, in this order of priority:
 *   1. Rescue a downed ally (0 HP, not dead) with a heal that reaches them. A heal is worth what it restores plus the ally's
 *      own damage per round times the Setup look-ahead (default 2 rounds). A bonus-action heal is always taken: it costs no
 *      action. An action heal is taken when that value is at least the best attack.
 *   2. Heal an ally or itself below the heal threshold, when the heal is worth at least the best attack.
 *   3. Attack or use the best offence. Downed enemies are attacked per the 'attackDowned' parameter.
 * `restrict.noLeveled` removes leveled spells (a spell of level 1+ cast with one of action or bonus action leaves only
 * cantrips and non-spell options for the other). Returns {option, targetId, ev, priority, why} or null.
 */
export function chooseAction(me, view, slot, plannedTargetId = null, {noLeveled = false, maxCost} = {}) {
  const ok = o => (!noLeveled || !o.leveled) && (maxCost === undefined || (o.cost ?? 1) <= maxCost);
  const opts = offensive(me, slot).filter(ok);
  const upFoes = enemiesOf(me, view);
  const downedFoes = view.creatures.filter(c => c.side !== me.side && isDowned(c));
  const inReach = list => list.filter(f => opts.some(o => evaluate(me, o, f, view)));
  let attack = null;
  if (opts.length && (upFoes.length || downedFoes.length)) {
    let pool = inReach(upFoes);
    const mode = me.params.attackDowned ?? 'nothing-else';
    if (mode === 'always') pool = [...pool, ...inReach(downedFoes)];
    else if (mode !== 'never' && !pool.length) pool = inReach(downedFoes);
    const planned = pool.find(f => f.id === plannedTargetId);
    const pick = planned ? {target: planned, why: `${me.name} attacks ${planned.name}`} : pickTarget(me, pool, view);
    if (pick) {
      const best = bestOption(me, opts, pick.target, view);
      if (best) {
        attack = {option: best.option, targetId: pick.target.id, ev: best.ev, priority: 3, why: `Priority 3 (${PRIORITIES[2].toLowerCase()}): ${pick.why}${isDowned(pick.target) ? ` (${pick.target.state === 'stable' ? 'stable' : 'dying'} at 0 HP)` : ''}. ${best.option.name}: ${best.why} = ${best.ev.toFixed(1)} expected`};
        if (best.option.kind === 'multi') attack.variant = bestVariant(best.option, pick.target);
        if (best.placement) attack.targetIds = best.placement.targets.map(t => t.id);
      }
    }
  }
  let rescue = null, heal = null;
  if (me.params.healBelow > 0) {
    const heals = healing(me, slot).filter(ok);
    const horizon = Number(view.rescueHorizon ?? 2);
    const downed = alliesOf(me, view).filter(isDowned)
      .sort((a, b) => (a.state === 'down' ? 0 : 1) - (b.state === 'down' ? 0 : 1) || damagePerRound(b, view) - damagePerRound(a, view) || String(a.id).localeCompare(String(b.id)));
    for (const t of downed) {
      const dpr = damagePerRound(t, view);
      const best = heals.filter(o => inRange(me, o, t, view)).map(o => ({o, heal: expectedHeal(o, t)})).filter(x => x.heal > 0)
        .map(x => ({...x, value: x.heal + dpr * horizon})).sort((a, b) => b.value - a.value)[0];
      if (best) {
        rescue = {option: best.o, targetId: t.id, ev: best.value, priority: 1, why: `Priority 1 (${PRIORITIES[0].toLowerCase()}): ${me.name} rescues ${t.name} (0 HP, ${t.state === 'stable' ? 'stable' : 'dying'}) with ${best.o.name} as ${slot === 'bonus' ? 'a bonus action, keeping the action free' : 'its action'}. Worth ${best.value.toFixed(1)}: restores ${best.heal.toFixed(1)} plus ${dpr.toFixed(1)} damage per round x ${horizon} rounds back in the fight`};
        break;
      }
    }
    const hurt = [me, ...alliesOf(me, view)].filter(c => c.state === 'up' && pctHp(c) <= me.params.healBelow)
      .sort((a, b) => pctHp(a) - pctHp(b) || String(a.id).localeCompare(String(b.id)));
    for (const t of hurt) {
      const cands = heals.filter(o => inRange(me, o, t, view) || (t.id === me.id));
      const best = cands.map(o => ({o, ev: expectedHeal(o, t)})).sort((a, b) => b.ev - a.ev)[0];
      if (best && best.ev > 0) { heal = {option: best.o, targetId: t.id, ev: best.ev, priority: 2, why: `Priority 2 (${PRIORITIES[1].toLowerCase()}): ${me.name} heals ${t.name}, who is at ${Math.round(pctHp(t))}% (threshold ${me.params.healBelow}%): ${best.o.name} restores up to ${best.ev.toFixed(1)}`}; break; }
    }
  }
  if (rescue && (slot === 'bonus' || !attack || rescue.ev >= attack.ev)) return rescue;
  if (heal && (!attack || heal.ev >= attack.ev)) return heal;
  return attack;
}

/**
 * A legendary action for `me` at the end of another creature's turn, or null. It scores every structured legendary option
 * with the same rules as a normal action, within the points it has left, and uses the best only when it is worth at least
 * `minPct` percent of its best normal action. With `leftover` (the end of the round) any useful option is used, so points
 * are not wasted. At most one option; the engine asks again for the next creature.
 */
export function chooseLegendary(me, view, {minPct = 50, leftover = false} = {}) {
  const left = me.legendary?.value ?? 0;
  if (left < 1) return null;
  const choice = chooseAction(me, view, 'legendary', null, {maxCost: left});
  if (!choice || !(choice.ev > 0)) return null;
  const normal = chooseAction(me, view, 'action');
  const ref = normal ? normal.ev : 0;
  const worth = ref > 0 ? choice.ev / ref * 100 : 100;
  if (worth < minPct && !leftover) return null;
  const cost = choice.option.cost ?? 1;
  return {...choice, legendary: {cost, left: left - cost, max: me.legendary.max}, why: `Legendary action (${left - cost} of ${me.legendary.max} points left after this): ${choice.why}. Worth ${Math.round(worth)}% of a normal action (use at ${minPct}%${leftover ? ', or any use at the end of the round' : ''})`};
}

/** Opportunity attacks a path provokes: [{step, attackerId}] where step indexes the path cell that leaves reach. */
export function provokedAttacks(me, path, view, spentReactions = new Set()) {
  const out = [];
  for (const foe of enemiesOf(me, view)) {
    if (spentReactions.has(foe.id) || foe.statuses?.some?.(s => ['incapacitated', 'paralyzed', 'stunned', 'unconscious'].includes(s))) continue;
    const reach = Math.max(0, ...foe.options.filter(o => o.kind === 'attack' && o.melee && o.slot === 'action' && o.affordable !== false).map(o => o.reach ?? 5));
    if (!reach) continue;
    let prev = me.cell;
    for (let s = 0; s < path.length; s++) {
      const was = gapFt({...me, cell: prev}, foe, view.cellFt) <= reach;
      const now = gapFt({...me, cell: path[s]}, foe, view.cellFt) <= reach;
      if (was && !now) { out.push({step: s, attackerId: foe.id}); break; }
      prev = path[s];
    }
  }
  return out.sort((a, b) => a.step - b.step);
}
export const cellKey = key;
