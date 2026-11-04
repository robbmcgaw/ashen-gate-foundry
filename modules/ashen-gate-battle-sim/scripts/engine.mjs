/**
 * The run loop. It talks to the world only through the `world` object (Foundry in play, a fake in tests), keeps the
 * event log, and never throws: an exception ends that run with an error event.
 *
 * world: {
 *   creatures() -> Creature[] (fresh snapshots, with .side .params .options .skipped), obstacles() -> cell[],
 *   grid {cellFt,inBounds,blocked,sees}, start({surprisedIds, restrainedIds, fullStart}) -> {round,id}, nextTurn() -> {round,id}, end(),
 *   move(id, cells) -> {completed}, perform(id, option, targetId, {opportunity}) -> result, deathSave(id) -> result,
 *   markOut(id, why), focus(id), sleep(ms), markers?() -> [{id,name,cell,w,h}] (optional: the exit and point tokens of objectives)
 * }
 */
import {chooseAction, chooseLegendary, chooseSelfHeal, pickAttackTarget, targetPool, planMovement, provokedAttacks, shouldFlee, enemiesOf, bestOption, inRange, holdNote} from './ai.mjs';
import {normalizeSpeed} from './constants.mjs';
import {reachable, key as cellKey, footprint} from './grid.mjs';
import {checkObjectives, progressItems, describeObjective, newMemory} from './objectives.mjs';

const STOP = Symbol('stop');
const LOSE_TURN = ['incapacitated', 'paralyzed', 'stunned', 'unconscious', 'petrified'];
/** Pause after each action, in ms. 1x animates and pans; 3x and 10x divide the wait (no animation); Instant never waits. */
export const DELAYS = Object.freeze({'1x': 700, '3x': Math.round(700 / 3), '10x': 70, instant: 0});

/** Who has won? Pure. creatures carry .side and .state ('up'|'down'|'dead'|'fled'). */
export function outcome(creatures, {fledDefeated = true} = {}) {
  const sides = [...new Set(creatures.map(c => c.side))];
  const up = sides.filter(s => creatures.some(c => c.side === s && c.state === 'up'));
  if (up.length > 1) return null;
  if (up.length === 0) return {winner: null, reason: 'Every creature has fallen or fled.'};
  const others = creatures.filter(c => c.side !== up[0]);
  if (!fledDefeated && others.some(c => c.state === 'fled')) return {winner: null, reason: 'Only fled creatures remain on the other side, so the fight is a draw.'};
  return {winner: up[0], reason: 'Every creature on the other sides has fallen or fled.'};
}

export function createEngine({world, setup, speed = () => '1x', onEvent = () => {}, onState = () => {}, onSnapshot = () => {}, beforeCleanup = null, meta = null}) {
  const events = [];
  const state = {status: 'idle', round: 0, activeId: null, result: null};
  const ctl = {paused: false, stopped: false, waiters: []};
  const release = () => { const w = ctl.waiters.splice(0); w.forEach(r => r()); };
  const rules = setup.rules;
  let round = 0, names = new Map(), sideNames = new Map(setup.sides.map(s => [s.key, s.name]));
  const unusable = new Set(), lastTargets = new Map(), reactions = new Set();
  /** victim id -> the id of the creature that last damaged it (another creature, damage above 0); the targeting selector "lastAttacker" reads it. */
  const lastDamagedBy = new Map();
  const memory = newMemory();
  const objSides = setup.sides.map(s => ({...s, objective: s.objective ?? {kind: 'defeat'}}));
  const hasObjectives = objSides.some(s => s.objective.kind !== 'defeat');

  const emit = ev => { const e = {n: events.length + 1, round, ...ev}; events.push(e); onEvent(e); return e; };
  const setState = patch => { Object.assign(state, patch); onState({...state}); };
  const who = c => ({id: c.id, name: c.name, side: c.side});

  async function gate() {
    if (ctl.stopped) throw STOP;
    if (!ctl.paused) return;
    setState({status: 'paused'});
    await new Promise(r => ctl.waiters.push(r));
    if (ctl.stopped) throw STOP;
    setState({status: 'running'});
  }
  const pause = () => { if (state.status === 'running') ctl.paused = true; };
  const resume = () => { ctl.paused = false; release(); };
  const step = () => { if (!ctl.paused) { ctl.paused = true; return; } ctl.waiters.shift()?.(); };
  const stop = () => { ctl.stopped = true; release(); };

  async function snapshot() {
    const list = await world.creatures();
    for (const c of list) { names.set(c.id, c.name); c.options = c.options.filter(o => !unusable.has(`${c.id}:${o.key}`)); }
    return list;
  }
  async function view() {
    const creatures = await snapshot();
    const obstacles = await world.obstacles();
    const grid = world.grid;
    const reachFor = (me, maxFt) => {
      const taken = new Map();
      for (const c of creatures) if (c.id !== me.id && (c.state === 'up' || c.state === 'down')) for (const f of footprint(c.cell, c.w, c.h)) taken.set(cellKey(f), c.side === me.side ? 'ally' : 'enemy');
      for (const o of obstacles) taken.set(cellKey(o), 'enemy');
      return reachable(me.cell, {w: me.w, h: me.h, maxFt, cellFt: grid.cellFt}, {inBounds: grid.inBounds, blocked: grid.blocked, blockedBy: c => taken.get(cellKey(c)) ?? null});
    };
    const markers = hasObjectives ? (await world.markers?.() ?? []) : [];
    return {cellFt: grid.cellFt, creatures, grid, reachFor, lastTargets, lastDamagedBy, round, objectives: {sides: Object.fromEntries(objSides.map(s => [s.key, s.objective])), markers, freed: memory.freed}, rescueHorizon: Number(rules.rescueHorizon ?? 2), legendaryMinPct: Number(rules.legendaryMinPct ?? 50),
      ai: {skipDying: rules.aiSkipDying !== false, finishLow: rules.aiFinishLow !== false, stabilize: rules.aiStabilize !== false, selfHealFlee: rules.aiSelfHealFlee !== false, healerSafe: rules.aiHealerSafe !== false, valueEffects: rules.aiValueEffects !== false, breakConcentration: rules.aiBreakConcentration !== false, rescueSafe: rules.aiRescueSafe !== false, useEffects: rules.aiUseEffects !== false, valueSneak: rules.aiValueSneak !== false, extraAction: rules.aiUseExtraAction !== false, bonusMove: rules.aiUseBonusMove !== false}, friendlyFire: {avoid: rules.avoidFriendlyFire !== false, weight: Number(rules.allyWeight ?? 1), margin: Number(rules.allyMargin ?? 20), neverDrop: rules.neverDropAlly !== false, allowDowned: rules.allowDownedAllyHits === true}};
  }
  const find = (v, id) => v.creatures.find(c => c.id === id);
  const nameMap = (creatures, markers) => new Map([...creatures, ...markers].map(x => [x.id, x.name]));
  /** Has an objective settled the fight just now (a creature down, the exit reached)? Null when none has, or when no side has one. */
  async function objectiveNow(snap, roundEnd = false) {
    if (!hasObjectives) return null;
    const markers = await world.markers?.() ?? [];
    return checkObjectives({sides: objSides, creatures: snap, markers, cellFt: world.grid.cellFt, round, roundEnd, memory});
  }
  /** The fight is over when an objective is settled or one side is left standing. */
  async function over() {
    const snap = await snapshot();
    return (await objectiveNow(snap)) ?? outcome(snap, rules);
  }
  /** Where each objective stands, as one 'objective' event per side. */
  async function reportProgress(snap, phase) {
    if (!hasObjectives) return;
    const markers = await world.markers?.() ?? [];
    for (const it of progressItems({sides: objSides, creatures: snap, markers, cellFt: world.grid.cellFt, round, memory})) emit({kind: 'objective', phase, side: it.side, sideName: it.name, text: it.text});
  }
  let quick = 0;
  const pace = async () => {
    const ms = DELAYS[normalizeSpeed(speed())] ?? 0;
    if (ms) { quick = 0; await world.sleep(ms); return; }
    // Instant never waits, but it gives the window a turn every few actions so Stop, Pause and Step still land.
    if (++quick % 4 === 0) await new Promise(r => setTimeout(r, 0));
  };

  async function act(me, choice, view0, {opportunity = false} = {}) {
    if (choice.option.kind === 'multi') return actMulti(me, choice);
    await gate();
    if (rules.pan && normalizeSpeed(speed()) === '1x') await world.focus(me.id);
    const res = await world.perform(me.id, choice.option, choice.targetId, {opportunity, targetIds: choice.targetIds, enchantItemId: choice.enchantItemId, reactions});
    if (!res?.ok) {
      unusable.add(`${me.id}:${choice.option.key}`);
      emit({kind: 'skipped', actor: who(me), what: choice.option.name, reason: res?.reason ?? 'It could not be used.', skipKind: 'unsupported'});
      return;
    }
    if (choice.option.kind === 'free') memory.freed.add(choice.targetId);
    const entries = res.entries ?? [{targetId: choice.targetId, details: res.details, targetHp: res.targetHp, effects: res.effects}];
    const fresh = await view();
    onSnapshot({creatures: fresh.creatures, activeId: me.id, round});
    entries.forEach((en, i) => {
      const target = find(view0, en.targetId), after = find(fresh, en.targetId);
      emit({kind: res.type, actor: who(me), target: target ? who(target) : null, option: choice.option.name, opportunity, legendary: choice.legendary ?? null, why: i === 0 ? choice.why : '', ...en.details, targetHp: en.targetHp, area: entries.length > 1});
      lastTargets.set(me.id, choice.targetId);
      if (target && target.id !== me.id && Number(en.details?.damage) > 0) lastDamagedBy.set(target.id, me.id);
      if (target && target.state === 'up' && after && after.state !== 'up') emit({kind: 'downed', actor: who(after), by: who(me), state: after.state});
      for (const c of (res.concentration ?? []).filter(x => x.targetId === en.targetId)) emit({kind: 'concentration', actor: target ? who(target) : null, ...c});
      if (i === 0) for (const r of res.riders ?? []) emit({kind: 'rider', actor: who(me), target: target ? who(target) : null, ...r});
      for (const fx of en.effects ?? []) emit({kind: 'effect', actor: who(me), target: target ? who(target) : null, option: choice.option.name, ...fx});
    });
    for (const rx of res.reactions ?? []) {
      const who1 = find(fresh, rx.actorId);
      emit({kind: 'reaction', actor: who1 ? who(who1) : null, attacker: who(me), option: rx.name, effectKind: rx.kind, why: rx.why});
      for (const fx of rx.effects ?? []) emit({kind: 'effect', actor: who1 ? who(who1) : null, target: who1 ? who(who1) : null, option: rx.name, ...fx});
    }
    for (const sv of res.survives ?? []) { const t1 = find(fresh, sv.targetId); emit({kind: 'survive', actor: t1 ? who(t1) : null, option: sv.name, used: sv.used, why: sv.why}); }
    await pace();
  }

  /**
   * A Multiattack: its attacks one after another, each choosing its own target from what is in range at that moment. With
   * the Setup switch on, the rest of it is not spent on dying targets: standing enemies first, and a downed one gets at most
   * one attack of the sequence.
   */
  async function actMulti(me, choice) {
    const total = choice.variant.reduce((n, c) => n + c.count, 0);
    let n = 0, downedHits = 0;
    for (const {option, count} of choice.variant) {
      for (let k = 0; k < count; k++) {
        n++;
        const v = await view(), m = find(v, me.id);
        if (!m || m.state !== 'up') return;
        const skip = v.ai.skipDying && (n > 1 || downedHits > 0);
        const pick = pickAttackTarget(m, v, [option], choice.targetId, {excludeDowned: skip});
        if (!pick) {
          const dying = skip && targetPool(m, v, [option]).length > 0;
          emit({kind: 'note', actor: who(m), text: dying
            ? `Priority 5 (attack or use the best offence): ${m.name} does not spend the rest of the Multiattack on a dying target, so it stops.`
            : `${m.name} has no target in range for ${option.name}, so the rest of that part of the Multiattack is lost.`});
          if (dying) return;
          break;
        }
        if (pick.target.state !== 'up') downedHits++;
        await act(m, {option, targetId: pick.target.id, ev: 0, why: `Multiattack ${n} of ${total}. ${pick.why}`}, v);
        if (await over()) return;
      }
    }
  }

  async function doMove(me, plan, v, used = new Set()) {
    const path = plan.path;
    let prov = provokedAttacks(me, path, v, reactions);
    // Cunning Action style Disengage (Setup switch): a bonus action so that leaving reach provokes nothing.
    if (prov.length && v.ai.bonusMove && me.bonusMove?.disengage && !used.has('bonus') && me.speedFt > 0) {
      used.add('bonus');
      emit({kind: 'note', actor: who(me), text: `Bonus action: ${me.name} Disengages (Cunning Action style), so leaving reach provokes ${prov.length === 1 ? 'one opportunity attack' : `${prov.length} opportunity attacks`} no more. Why: moving away from ${[...new Set(prov.map(p => find(v, p.attackerId)?.name))].join(', ')} would have provoked.`});
      prov = [];
    }
    let cursor = 0, done = true, stopReason = '';
    const from = me.cell;
    if (rules.pan && normalizeSpeed(speed()) === '1x') await world.focus(me.id);
    for (const p of [...prov, {step: path.length}]) {
      await gate();
      const seg = path.slice(cursor, p.step);
      if (seg.length) { const r = await world.move(me.id, seg); if (!r?.completed) { done = false; cursor += Math.min(seg.length, Math.max(0, r?.reached ?? 0)); stopReason = r?.reason ?? ''; break; } }
      cursor = p.step;
      if (p.attackerId) {
        const fresh = await view();
        const atk = find(fresh, p.attackerId), mover = find(fresh, me.id);
        if (atk && mover && atk.state === 'up' && mover.state === 'up') {
          const opts = atk.options.filter(o => o.kind === 'attack' && o.melee && o.slot === 'action');
          const best = bestOption(atk, opts, mover, {...fresh, grid: world.grid}, atk.cell);
          if (best) { reactions.add(atk.id); await act(atk, {option: best.option, targetId: me.id, ev: best.ev, why: `${atk.name} uses its reaction for an opportunity attack as ${me.name} leaves its reach`}, fresh, {opportunity: true}); }
        }
        if (find(await view(), me.id)?.state !== 'up') return {done: false, fell: true};
      }
    }
    emit({kind: 'move', actor: who(me), ft: (done ? path.length : cursor) * world.grid.cellFt, dash: plan.dash, why: plan.why, completed: done, ...(stopReason ? {stopReason} : {}), from, to: path[Math.max(0, (done ? path.length : cursor) - 1)] ?? from});
    await pace();
    return {done, fell: false};
  }

  /**
   * Legendary actions, at the end of another creature's turn. Only creatures that are up and not incapacitated may use them;
   * each uses at most one option per window. A window opens after every other creature's turn, allies included, never
   * after the creature's own. Leftover points are used in the last window of the round rather than wasted.
   */
  async function legendaryWindow(actedId, lastOfRound) {
    const v0 = await view();
    for (const c of v0.creatures) {
      if (c.id === actedId || c.state !== 'up' || !(c.legendary?.value > 0) || c.statuses?.some(s => LOSE_TURN.includes(s))) continue;
      const v = await view(), me = find(v, c.id);
      if (!me || me.state !== 'up' || !(me.legendary?.value > 0)) continue;
      const choice = chooseLegendary(me, v, {minPct: v.legendaryMinPct, leftover: lastOfRound});
      if (choice) await act(me, choice, v);
    }
  }

  /** Ends effects whose time has come and reports each. */
  async function expireFx(event, id) {
    if (!world.expire) return;
    const ended = await world.expire(event, id, round);
    if (!ended.length) return;
    const snap = await snapshot();
    for (const e of ended) {
      if (e.saveEnd) emit({kind: 'effectSave', actor: {id: e.targetId, name: e.targetName, side: snap.find(c => c.id === e.targetId)?.side}, name: e.name, ...e.saveEnd, why: `Save ends: at the end of each of its turns ${e.targetName} repeats the ${e.saveEnd.ability.toUpperCase()} save against DC ${e.saveEnd.dc} (set on the Item by saveEnds)`});
      if (e.ended === false) continue;
      emit({kind: 'effectEnd', actor: {id: e.targetId, name: e.targetName, side: snap.find(c => c.id === e.targetId)?.side}, name: e.name, statuses: e.statuses, why: e.why});
    }
  }

  async function takeTurn(id) {
    await expireFx('turnStart', id);
    const r = await takeTurnInner(id);
    await expireFx('turnEnd', id);
    return r;
  }

  async function takeTurnInner(id) {
    let v = await view();
    let me = find(v, id);
    if (!me || me.state === 'dead' || me.state === 'fled') return false;
    if (me.legendary?.value < me.legendary?.max) await world.refillLegendary?.(id);
    setState({activeId: id});
    onSnapshot({creatures: v.creatures, activeId: id, round});
    emit({kind: 'turn', actor: who(me)});
    if (me.state === 'down' || me.state === 'stable') {
      // Stable creatures stay at 0 HP without rolling; dying ones roll a death save.
      if (me.state === 'down' && me.deathSaves) {
        await gate();
        const r = await world.deathSave(id);
        emit({kind: 'deathSave', actor: who(me), ...r});
        if (r.outcome === 'dead') emit({kind: 'downed', actor: who(me), by: null, state: 'dead'});
        await pace();
      } else emit({kind: 'note', actor: who(me), text: `${me.name} is unconscious${me.state === 'stable' ? ' and stable' : ''}, so no turn.`});
      return true;
    }
    if (me.statuses?.some(s => LOSE_TURN.includes(s))) { emit({kind: 'note', actor: who(me), text: `${me.name} is ${me.statuses.find(s => LOSE_TURN.includes(s))} and loses the turn.`}); return true; }
    reactions.delete(id);
    world.beginTurn?.(id);
    // Priority 1, survive: a creature at or below its flee threshold first uses any heal on itself, then decides whether to flee.
    const used = new Set();
    let leveledCast = false;
    if (v.ai.selfHealFlee && shouldFlee(me, v)) {
      for (const slot of ['bonus', 'action']) {
        v = await view(); me = find(v, id);
        if (!me || me.state !== 'up' || !shouldFlee(me, v)) break;
        const c = chooseSelfHeal(me, v, slot, {noLeveled: leveledCast});
        if (c) { await act(me, c, v); used.add(slot); if (c.option.leveled) leveledCast = true; }
      }
      v = await view(); me = find(v, id);
      if (!me || me.state !== 'up') return true;
    }
    if (shouldFlee(me, v)) {
      await gate();
      emit({kind: 'fled', actor: who(me), why: `${me.name} flees: HP is at or below ${me.params.fleeAt}%`});
      await world.markOut(id, 'fled');
      await pace();
      return true;
    }
    // A prone creature with speed stands up first, which costs half its speed (2024 rules); at Speed 0 it cannot.
    let planMe = me;
    if (me.statuses?.includes('prone') && me.speedFt > 0 && world.standUp) {
      await gate();
      await world.standUp(id);
      emit({kind: 'note', actor: who(me), text: `${me.name} stands up from prone, which costs ${Math.floor(me.speedFt / 2)} ft of its ${me.speedFt} ft of movement.`});
      v = await view(); planMe = {...find(v, id), speedFt: Math.floor(me.speedFt / 2)};
    }
    const plan = planMovement(planMe, v);
    emit({kind: 'plan', actor: who(me), text: plan.why});
    let dashed = false;
    if (plan.kind === 'move' && plan.path?.length) {
      // Cunning Action style Dash (Setup switch): the Dash costs the bonus action, so the action stays free.
      const bonusDash = Boolean(plan.dash) && v.ai.bonusMove && me.bonusMove?.dash;
      if (bonusDash) { used.add('bonus'); emit({kind: 'note', actor: who(me), text: `Bonus action: ${me.name} Dashes (Cunning Action style) to get into range, keeping its action for an attack. Why: the target cannot be reached with normal movement.`}); }
      const r = await doMove(me, plan, v, used);
      if (r.fell) return true;
      dashed = Boolean(plan.dash) && !bonusDash;
    }
    // A rescue with a bonus action (a Healing Word style heal on a downed ally) goes first, keeping the action free.
    let order = ['action', 'bonus'];
    {
      v = await view(); me = find(v, id);
      if (!me || me.state !== 'up') return true;
      if (chooseAction(me, v, 'bonus', plan.target?.id)?.priority === 2) order = ['bonus', 'action'];
    }
    // 2024 rule: a spell of level 1 or higher cast with one of the action or the bonus action leaves only cantrips (and
    // non-spell options) for the other.
    let tookAttack = false;
    for (const slot of order) {
      if (slot === 'action' && dashed) continue;
      if (used.has(slot)) continue;
      v = await view(); me = find(v, id);
      if (!me || me.state !== 'up') return true;
      const choice = chooseAction(me, v, slot, plan.target?.id, {noLeveled: leveledCast});
      if (choice) { await act(me, choice, v); if (choice.option.leveled) leveledCast = true; if (slot === 'action') tookAttack = choice.option.kind !== 'buff' && choice.option.kind !== 'heal'; }
      else { const held = holdNote(me, v, slot); if (held) emit({kind: 'plan', actor: who(me), text: held}); }
      if (await over()) return true;
    }
    // Action Surge style extra action (Setup switch): after an attack action, spend the feature's use for one more action, only when
    // that action has something worth doing.
    v = await view(); me = find(v, id);
    const surge = me && me.state === 'up' && v.ai.extraAction && tookAttack && !dashed ? me.options.find(o => o.kind === 'surge' && o.affordable !== false) : null;
    if (surge) {
      const extra = chooseAction(me, v, 'action', plan.target?.id, {noLeveled: leveledCast});
      if (extra && extra.ev > 0 && extra.option.kind !== 'buff' && extra.option.kind !== 'heal') {
        await act(me, {option: surge, targetId: me.id, ev: 0, why: `${me.name} spends ${surge.name} for a second action: its best use is ${extra.option.name} on ${find(v, extra.targetId)?.name ?? 'a target'}, worth ${extra.ev.toFixed(1)} expected. Why now: it attacked this turn and the feature recovers on a rest`}, v);
        if (!unusable.has(`${me.id}:${surge.key}`)) {
          v = await view(); me = find(v, id);
          if (me && me.state === 'up') { const again = chooseAction(me, v, 'action', plan.target?.id, {noLeveled: leveledCast}); if (again) await act(me, again, v); }
          if (await over()) return true;
        }
      }
    }
    return true;
  }

  async function run() {
    setState({status: 'running', round: 0, activeId: null, result: null});
    let ended = null;
    try {
      const v0 = await view();
      const sides = setup.sides.map(s => ({key: s.key, name: s.name}));
      onSnapshot({creatures: v0.creatures, activeId: null, round: 0});
      emit({kind: 'start', sides, rules, speed: speed(), meta,
        setup: {sides: setup.sides, dispositions: setup.dispositions, assignments: setup.assignments, rules: setup.rules},
        creatures: v0.creatures.map(c => ({...who(c), hp: c.hp, maxHp: c.maxHp, ac: c.ac, speedFt: c.speedFt, deathSaves: c.deathSaves,
          options: c.options.map(o => ({key: o.key, name: o.name, kind: o.kind, slot: o.slot, melee: o.melee, reach: o.reach, range: o.range, avg: o.avg, toHit: o.toHit, estimated: o.estimated, saveAbility: o.saveAbility, saveDc: o.saveDc, onSave: o.onSave, area: o.area, leveled: o.leveled, affordable: o.affordable,
            variants: o.variants?.map(v => v.map(x => ({count: x.count, option: {name: x.option.name}})))})),
          skipped: c.skipped ?? [], multi: c.multi ?? []}))});
      for (const c of v0.creatures) if (c.speedAssumed) emit({kind: 'note', actor: who(c), text: `${c.name} has no walking or flying speed set, so the sim assumes 30 ft. Set its speed on the record if that is wrong.`});
      for (const c of v0.creatures) for (const s of c.skipped ?? []) emit({kind: 'skipped', actor: who(c), what: s.name, reason: s.reason, skipKind: s.kind ?? 'unsupported'});
      await gate();
      // Surprised is chosen per side (none, one or several). dnd5e's Surprised condition gives disadvantage on the initiative roll
      // and is removed once initiative is rolled; nobody's turn is skipped.
      const surprisedSides = new Set(setup.sides.filter(s => s.surprised === true).map(s => s.key));
      const surprised = v0.creatures.filter(c => surprisedSides.has(c.side)).map(c => c.id);
      // A rescue captive starts restrained; the condition is removed only when a rescuer frees it.
      const restrained = objSides.filter(s => s.objective.kind === 'rescue' && s.objective.targetId).map(s => s.objective.targetId).filter(id => v0.creatures.some(c => c.id === id));
      let cur = await world.start({surprisedIds: surprised, restrainedIds: restrained, fullStart: rules.fullStart});
      round = cur.round; setState({round});
      for (const text of cur.notes ?? []) emit({kind: 'note', text});
      emit({kind: 'round', round});
      if (hasObjectives) {
        const names = nameMap(v0.creatures, v0.objectives.markers);
        for (const s of objSides) if (s.objective.kind !== 'defeat') emit({kind: 'objective', phase: 'start', side: s.key, sideName: s.name, text: describeObjective(s.objective, names)});
      }
      ended = await over();
      while (!ended) {
        await takeTurn(cur.id);
        ended = await over();
        if (ended) break;
        await legendaryWindow(cur.id, Boolean(world.isLastTurn?.()));
        ended = await over();
        if (ended) break;
        const next = await world.nextTurn();
        if (next.round !== round) {
          const snap = await snapshot();
          onSnapshot({creatures: snap, activeId: null, round});
          emit({kind: 'roundEnd', round, hp: snap.map(c => ({id: c.id, hp: c.hp, state: c.state}))});
          reactions.clear();
          ended = await objectiveNow(snap, true);
          await reportProgress(snap, 'round');
          if (ended) break;
          if (next.round > rules.roundCap) { ended = {winner: null, reason: `The ${rules.roundCap}-round limit was reached.`, capped: true}; break; }
          round = next.round; setState({round});
          emit({kind: 'round', round});
          await expireFx('roundStart', null);
        }
        cur = next;
      }
    } catch (err) {
      if (err === STOP) ended = {winner: null, reason: 'You stopped the simulation.', stopped: true};
      else { console.error('ashen-gate-battle-sim | run failed', err); ended = {winner: null, reason: `The run stopped because of a problem: ${err?.message ?? err}`, error: true}; }
    }
    try {
      const final = await snapshot();
      onSnapshot({creatures: final, activeId: null, round});
      const roundEnd = {kind: 'roundEnd', round, hp: final.map(c => ({id: c.id, hp: c.hp, state: c.state}))};
      if (!events.some(e => e.kind === 'roundEnd' && e.round === round)) emit(roundEnd);
      if (hasObjectives && !events.some(e => e.kind === 'objective' && e.phase === 'round' && e.round === round)) await reportProgress(final, 'final');
      emit({kind: 'end', winner: ended.winner, winnerName: ended.winner ? sideNames.get(ended.winner) : null, reason: ended.reason, stopped: Boolean(ended.stopped), error: Boolean(ended.error), capped: Boolean(ended.capped), objective: ended.objective ?? null});
    } catch (err) { console.error('ashen-gate-battle-sim | final events failed', err); }
    // The report is saved before any cleanup that could fail or hang; cleanup errors never stop the run from finishing.
    try { await beforeCleanup?.(events); } catch (err) { console.error('ashen-gate-battle-sim | could not save the report', err); }
    try { await world.end(); } catch (err) { console.error('ashen-gate-battle-sim | cleanup failed', err); }
    ctl.stopped = false; ctl.paused = false;
    setState({status: 'finished', activeId: null, result: ended});
    return {events, result: ended};
  }

  const note = text => emit({kind: 'note', text});
  const problem = text => emit({kind: 'problem', text});
  return {run, pause, resume, step, stop, note, problem, record: ev => emit(ev), state, events};
}
