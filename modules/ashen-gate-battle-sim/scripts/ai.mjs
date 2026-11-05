/**
 * Decision making. Pure: it reads a snapshot (view) and returns a choice plus a plain-words reason. dnd5e does the rolling.
 * Every creature, player character or monster, uses the same rules with its own parameters.
 * Creature: {id,name,side,cell,w,h,hp,maxHp,tempHp,ac,speedFt,state,saves,options,params}
 * Option: {key,name,kind:'attack'|'save'|'damage'|'heal',slot:'action'|'bonus',melee,reach,range,leveled,toHit,avg,saveDc,saveAbility,onSave}
 * view: {cellFt, creatures, grid:{sees}, reachFor(creature, maxFt), lastTargets:Map, lastDamagedBy:Map, round}
 */
import {gapFt, pathTo, key} from './grid.mjs';
import {placements} from './area.mjs';
import {attackMods, autoFailSave} from './ag-rules-conditions.mjs';
import {useHintHold, rankTargets, spellPrefsView} from './ag-rules-contracts.mjs';
import {buffValue, EXPECTED_HIT} from './effect-rule.mjs';
import {focusTargets, favouredAllyId, holdingOut, freeTarget, guardPlan, exitPlan} from './objectives.mjs';

/** An option that deals damage or applies conditions to an enemy (not a heal, not a buff). */
const isOffence = o => o.kind !== 'heal' && o.kind !== 'buff' && o.kind !== 'surge';
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const isUp = c => c.state === 'up';
export const enemiesOf = (me, view) => view.creatures.filter(c => c.side !== me.side && isUp(c));
export const alliesOf = (me, view) => view.creatures.filter(c => c.side === me.side && c.id !== me.id && c.state !== 'dead' && c.state !== 'fled');
const pctHp = c => (c.maxHp > 0 ? (c.hp / c.maxHp) * 100 : 100);

/**
 * Scores every variant of a Multiattack against a target. With a position (ctx.me, ctx.view, ctx.at) a part whose attack
 * cannot reach the target from there is worth 0, because the sim loses it ("no target in range"); so a variant is chosen by
 * what it can actually do from where the creature will stand. Without a position every part counts (threat estimates).
 * Ties go to the variant that loses fewer parts, then to the first listed. Returns {best, all, note}.
 */
function scoreVariants(opt, target, ctx) {
  const placed = Boolean(ctx?.me && ctx.view?.grid?.sees && ctx.view.cellFt);
  const rows = opt.variants.map(variant => {
    let ev = 0, lost = 0;
    const parts = [];
    for (const {option, count} of variant) {
      parts.push(`${count} x ${option.name}`);
      if (placed && !inRange(ctx.me, option, target, ctx.view, ctx.at ?? ctx.me.cell)) { lost += count; continue; }
      ev += count * expectedDamage(option, target, ctx).ev;
    }
    return {variant, ev, lost, parts};
  });
  let best = null;
  for (const r of rows) if (!best || r.ev > best.ev + 1e-9 || (Math.abs(r.ev - best.ev) <= 1e-9 && r.lost < best.lost)) best = r;
  let note = '';
  if (placed && best) {
    const raw = rows.reduce((m, r) => { const full = r.variant.reduce((n, {option, count}) => n + count * expectedDamage(option, target, ctx).ev, 0); return full > m.full ? {full, r} : m; }, {full: -1, r: null});
    if (raw.r && raw.r !== best && raw.full > best.ev + 1e-9) note = ` (the better Multiattack ${raw.r.parts.join(' + ')} cannot reach ${target.name} from here)`;
  }
  return {best, all: rows, note};
}

/** Expected damage of an option against a target, with the numbers that explain it. */
export function expectedDamage(opt, target, ctx = null) {
  if (opt.kind === 'multi') {
    const v = scoreVariants(opt, target, ctx);
    return v.best ? {ev: v.best.ev, why: `Multiattack ${v.best.parts.join(' + ')}${v.note}`} : {ev: 0, why: ''};
  }
  const avg = opt.avg ?? 0;
  if (opt.kind === 'damage') return withEffects({ev: avg, why: `${avg.toFixed(1)} damage, no roll to hit`}, opt, target, ctx, 1);
  if (opt.kind === 'attack') {
    const need = (target.ac ?? 10) - (opt.toHit ?? 0);
    let hit = clamp((21 - need) / 20, 0.05, 0.95), note = '';
    const m = ctx?.me ? attackMods({attacker: ctx.me, target, distFt: gapFt({...ctx.me, cell: ctx.at ?? ctx.me.cell}, target, ctx.view?.cellFt ?? 5), ranged: !opt.melee, sees: id => { const s = ctx.view?.creatures?.find(c => c.id === id); return s ? (ctx.view.grid?.sees?.(ctx.at ?? ctx.me.cell, s.cell) ?? true) : false; }}) : null;
    if (m?.adv) { hit = 1 - (1 - hit) ** 2; note = ' with advantage'; } else if (m?.dis) { hit = hit ** 2; note = ' with disadvantage'; }
    let extra = 0, rider = '';
    // Sneak Attack (Setup switch): once a turn, on a finesse or ranged weapon, with advantage or an ally next to the target.
    if (ctx?.me?.sneak && ctx.view?.ai?.valueSneak !== false && opt.itemType === 'weapon' && (!opt.melee || opt.finesse) && !m?.dis) {
      const at = ctx.at ?? ctx.me.cell;
      const ally = ctx.view.creatures.some(c => c.id !== ctx.me.id && c.id !== target.id && c.side === ctx.me.side && c.state === 'up' && gapFt(c, target, ctx.view.cellFt ?? 5) <= 5);
      if (m?.adv || ally) { extra = hit * ctx.me.sneak.avg; rider = `, plus ${extra.toFixed(1)} for Sneak Attack (${ctx.me.sneak.avg.toFixed(1)} x ${Math.round(hit * 100)}%, ${m?.adv ? 'advantage' : 'an ally is next to the target'})`; }
    }
    return withEffects({ev: hit * avg + extra, why: `${Math.round(hit * 100)}%${note} to hit AC ${target.ac} x ${avg.toFixed(1)} damage${rider}`}, opt, target, ctx, hit);
  }
  if (opt.kind === 'save') {
    const mod = target.saves?.[opt.saveAbility] ?? 0;
    const auto = autoFailSave(target, opt.saveAbility);
    const fail = auto ? 1 : clamp((opt.saveDc - mod - 1) / 20, 0.05, 0.95);
    const half = opt.onSave === 'half' ? (1 - fail) * avg / 2 : 0;
    return withEffects({ev: fail * avg + half, why: `${auto ? `automatic failure (${auto})` : `${Math.round(fail * 100)}% to fail DC ${opt.saveDc}`} x ${avg.toFixed(1)} damage`}, opt, target, ctx, fail);
  }
  return {ev: 0, why: ''};
}

/** Condition value (modest, behind the Setup switch): what applying the option's effects is worth, chance-weighted, capped at half the damage. */
const GIVES_ADVANTAGE = ['prone', 'restrained', 'blinded', 'paralyzed', 'stunned', 'petrified'];
const WEAKENS_ATTACKS = ['prone', 'restrained', 'blinded', 'poisoned', 'frightened'];
function withEffects(r, opt, target, ctx, chance) {
  if (!ctx?.me || ctx.view?.ai?.valueEffects === false || !opt.applies?.length) return r;
  const gone = new Set([...(target.immune ?? []), ...(target.statuses ?? [])]);
  const allies = ctx.view.creatures.filter(c => c.side === ctx.me.side && c.id !== ctx.me.id && c.state === 'up');
  let bonus = 0; const parts = [];
  for (const a of opt.applies) {
    const own = opt.kind === 'save' ? (a.onSave === false ? chance : 1) : chance;
    for (const s of a.statuses) {
      if (gone.has(s)) continue;
      let v = 0;
      if (GIVES_ADVANTAGE.includes(s)) v += 0.25 * allies.reduce((n, c) => n + Math.max(0, ...c.options.filter(o => isOffence(o) && (s !== 'prone' || o.melee)).map(o => expectedDamage(o, target).ev), 0), 0);
      if (WEAKENS_ATTACKS.includes(s)) v += 0.2 * Math.max(0, ...target.options.filter(o => isOffence(o)).map(o => expectedDamage(o, ctx.me).ev), 0);
      if (v > 0) { bonus += v * own; parts.push(s); }
    }
  }
  if (!(bonus > 0)) return r;
  const capped = Math.min(bonus, r.ev * 0.5 + 0.5);
  return {ev: r.ev + capped, why: `${r.why}, plus ${capped.toFixed(1)} for ${parts.join(' and ')} on the target`};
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

const threatOf = (c, me) => Math.max(0, ...c.options.filter(o => isOffence(o)).map(o => expectedDamage(o, me).ev));

/** Picks a target by the creature's priority. Returns {target, why} or null. */
export function pickTarget(me, pool, view) {
  if (!pool.length) return null;
  // Creature data (public flag targeting, ag-combat-data/1) decides when it is present and valid; Setup's target priority is the fallback.
  if (me.targeting) {
    // marked: the target carries an effect of this creature's concentration spell (world: markedBy); lastAttacker: the creature that last damaged this one (engine: lastDamagedBy).
    const lastHit = view.lastDamagedBy?.get(me.id) ?? null;
    const r = rankTargets(me.targeting, pool.map(c => ({id: c.id, name: c.name, distFt: gapFt(me, c, view.cellFt), hp: c.hp, maxHp: c.maxHp, ac: c.ac, concentrating: c.concentrating === true, classes: c.classes ?? [], restrained: (c.statuses ?? []).includes('restrained'),
      marked: (c.markedBy ?? []).includes(me.id), lastAttacker: lastHit !== null && c.id === lastHit})), {previousId: view.lastTargets?.get(me.id) ?? null});
    const t = r.pick && pool.find(c => c.id === r.pick.id);
    if (t) return {target: t, why: `${me.name} targets ${t.name}: ${r.reason} (its targeting data)`};
  }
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

const offensive = (me, slot) => me.options.filter(o => isOffence(o) && o.slot === slot && o.affordable !== false);
const healing = (me, slot) => me.options.filter(o => o.kind === 'heal' && o.slot === slot && o.affordable !== false);

/**
 * Allies in an area that the option could put out (0.7.2, Setup → Rules "Never use an area that could drop a nearly-dead ally").
 * Judged on a failed save at the option's average damage (the average itself when there is no save): an ally standing with
 * that many HP or fewer could go to 0. Resistance, half damage on a save and temporary HP are not counted, which keeps the
 * rule conservative. An ally already at 0 HP and dying ("down") counts too (a hit adds a death-save failure) unless
 * `ff.allowDowned`; a stable ally and the dead are not counted. Returns [{ally, why}], empty when the option is safe.
 */
export function allyBlockers(me, opt, targets, ff = {}) {
  if (!opt.area || !(opt.kind === 'save' || opt.kind === 'damage') || !((opt.avg ?? 0) > 0)) return [];
  const out = [];
  for (const t of targets) {
    if (t.side !== me.side || t.id === me.id) continue;
    if (t.state === 'up' && (t.hp ?? 0) <= opt.avg) out.push({ally: t, why: `${t.name} (${t.hp} HP)`});
    else if (t.state === 'down' && !ff.allowDowned) out.push({ally: t, why: `${t.name} (0 HP, dying)`});
  }
  return out;
}

/**
 * How an option fares against a target from a position: {ev, why, placement?} or null when it cannot be used there.
 * An area option is judged by its best placement that includes the target: enemies add expected damage and, unless the
 * Setup rule is off, allies in the area subtract it.
 */
export function evaluate(me, opt, target, view, at = me.cell) {
  if (opt.area) {
    const ff = view.friendlyFire ?? {avoid: view.avoidFriendlyFire !== false, weight: 1, margin: 20};
    const scoredP = placements(me, opt, view, at).filter(p => ff.neverDrop === false || !allyBlockers(me, opt, p.targets, ff).length).map(p => {
      let gain = 0, cost = 0, foes = 0, friends = 0;
      for (const t of p.targets) {
        if (t.state !== 'up') continue;
        const e = expectedDamage(opt, t, null).ev;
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
  const e = expectedDamage(opt, target, {me, view, at});
  return {ev: e.ev, why: e.why};
}

/**
 * Options that can be used against the target from `at`, after the spell policy and melee/ranged preference. Creature data narrows it further
 * when present (public flags, ag-combat-data/1): spellPrefs (avoid list, no new concentration spell while keeping one, a preferred spell
 * that holds now wins over the rest, but never past the Setup rule "Never use leveled spells") and useHint (a "save" ability is held
 * until its conditions hold). `held` collects a plain-words reason for each ability held back, so the report can say so.
 */
function scored(me, options, target, view, at, held = []) {
  let list = options.map(o => ({o, r: evaluate(me, o, target, view, at)})).filter(x => x.r);
  const prefs = me.spellPrefs ? spellPrefsView(me.spellPrefs, {round: view.round ?? 1, hpPct: pctHp(me), concentrating: me.concentrating === true}) : null;
  if (prefs) list = list.filter(x => !prefs.blocks({name: x.o.name, concentration: x.o.concentration === true}));
  if (me.params.spells === 'never') list = list.filter(x => !x.o.leveled);
  const preferred = prefs ? prefs.preferNow.map(n => list.filter(x => String(x.o.name).trim().toLowerCase() === n)).find(m => m.length) ?? null : null;
  if (me.params.spells === 'conserve' && !preferred) {
    const bestFree = Math.max(0, ...list.filter(x => !x.o.leveled).map(x => x.r.ev));
    list = list.filter(x => !x.o.leveled || x.r.ev > 1.5 * bestFree);
  }
  list = list.filter(x => {
    if (!x.o.hint) return true;
    const foes = x.r.placement ? x.r.placement.targets.filter(t => t.side !== me.side && t.state === 'up').length : null;
    const why = useHintHold(x.o.hint, {hpPct: pctHp(me), round: view.round ?? 1, targets: foes});
    if (why) held.push(`${x.o.name} (${why})`);
    return !why;
  });
  // spellPrefs.opener, round 1 only: a spell option of that category wins among the usable ones, unless a prefer entry with when "opener" is usable (that decides). It comes after
  // the avoid list, "Never use leveled spells", Conserve and the useHint holds, so none of them is overridden.
  if (prefs?.openerNow && !list.some(x => prefs.preferOpener.includes(String(x.o.name).trim().toLowerCase()))) {
    const match = list.filter(x => x.o.opener === prefs.openerNow);
    if (match.length) list = match;
  }
  if (preferred) { const keep = preferred.filter(x => list.includes(x)); if (keep.length) list = keep; }
  if (me.params.prefer !== 'any') {
    const want = list.filter(x => (me.params.prefer === 'melee') === Boolean(x.o.melee));
    if (want.length) list = want;
  }
  return list;
}
/**
 * The variant of a Multiattack that does the most against this target: [{option, count}, ...]. Given the creature, the view
 * and the cell it will attack from, parts that cannot reach the target from there do not count, so the variant is one that
 * can actually be used.
 */
export function bestVariant(opt, target, ctx = null) {
  return scoreVariants(opt, target, ctx).best?.variant ?? [];
}
export function bestOption(me, options, target, view, at) {
  const held = [];
  const list = scored(me, options, target, view, at, held).sort((a, b) => b.r.ev - a.r.ev || a.o.name.localeCompare(b.o.name));
  const top = list[0];
  return top ? {option: top.o, ev: top.r.ev, why: top.r.why, placement: top.r.placement, held} : null;
}

export const shouldFlee = (me, view) => me.params.fleeAt > 0 && pctHp(me) <= me.params.fleeAt && enemiesOf(me, view).length > 0;

/**
 * Movement for the turn. Returns {kind:'stay'|'move', target?, path?, dash?, why}.
 * Stays when something is already in range or the stance is hold; otherwise goes to the nearest cell from which the
 * best option reaches the target, Dashing (movement doubled, no action) when that is the only way.
 */
/**
 * A healer with a ranged heal and someone to heal stays out of melee: it uses a cell from which the heal reaches the ally
 * and that is not next to an enemy, if there is one it can reach. Returns a movement plan or null.
 */
export function healerPosition(me, view) {
  if (!aiOn(view, 'healerSafe') || !(me.params.healBelow > 0)) return null;
  const heal = me.options.filter(o => o.kind === 'heal' && !o.melee && (o.range ?? 5) > 5 && o.affordable !== false).sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0))[0];
  if (!heal) return null;
  const allies = alliesOf(me, view);
  const fav = favouredAllyId(me, view), favFirst = (a, b) => (b.id === fav) - (a.id === fav);
  const need = [...allies.filter(isDowned)].sort(favFirst)[0] ?? allies.filter(c => c.state === 'up' && pctHp(c) <= me.params.healBelow).sort((a, b) => favFirst(a, b) || pctHp(a) - pctHp(b))[0];
  if (!need) return null;
  const rank = isDowned(need) ? 2 : 3;
  const foes = enemiesOf(me, view);
  const exposed = cell => foes.some(e => gapFt({...me, cell}, e, view.cellFt) <= 5);
  const map = view.reachFor(me, me.speedFt);
  const cells = [...map.values()].filter(n => !n.passOnly && inRange(me, heal, need, view, n.cell));
  if (!cells.length) return null;
  const here = cells.find(n => !n.prev);
  const safe = cells.filter(n => !exposed(n.cell)).sort((a, b) => a.cost - b.cost)[0];
  const label = `Priority ${rank} (${PRIORITIES[rank - 1].toLowerCase()}, healer positioning)`;
  if (here && (!exposed(here.cell))) return {kind: 'stay', target: need, why: `${label}: ${me.name} stays where ${heal.name} reaches ${need.name} and no enemy is next to it`};
  const pick = safe ?? (here ? null : cells.sort((a, b) => a.cost - b.cost)[0]);
  if (!pick) return {kind: 'stay', target: need, why: `${label}: ${me.name} is next to an enemy but has no safer cell from which ${heal.name} reaches ${need.name}, so it stays`};
  return {kind: 'move', target: need, path: pathTo(map, pick.cell), dash: false, ft: pick.cost, why: `${label}: ${me.name} moves ${pick.cost} ft to a cell from which ${heal.name} reaches ${need.name}${safe ? ' and no enemy is next to it' : ', the only way to reach them'}`};
}

/** Margin by which moving must improve a Multiattack's expected damage before the creature leaves a position it can already use. */
export const MULTI_MOVE_GAIN = 1.2;
/**
 * Movement rule for a Multiattack (v0.6.1): among the cells reachable with normal movement, take the nearest (cheapest) one where the
 * best Multiattack variant is worth at least MULTI_MOVE_GAIN times what it is worth from here. Returns a move plan or null.
 */
function betterMultiCell(me, opts, target, view, here, picked) {
  const map = view.reachFor(me, me.speedFt);
  let best = null;
  for (const [k, node] of map) {
    if (node.passOnly || !node.prev) continue;
    const b = bestOption(me, opts, target, view, node.cell);
    if (!b || b.option.kind !== 'multi' || !(b.ev >= here.ev * MULTI_MOVE_GAIN - 1e-9)) continue;
    if (!best || node.cost < best.node.cost || (node.cost === best.node.cost && (b.ev > best.b.ev + 1e-9 || (Math.abs(b.ev - best.b.ev) <= 1e-9 && k < best.k)))) best = {k, node, b};
  }
  if (!best) return null;
  return {kind: 'move', target, path: pathTo(map, best.node.cell), dash: false, ft: best.node.cost, why: `${picked.why}; moves ${best.node.cost} ft so the best Multiattack can be used: ${best.b.why} = ${best.b.ev.toFixed(1)} expected there, against ${here.ev.toFixed(1)} from where it stands (${here.why})`};
}

export function planMovement(me, view) {
  const foes = enemiesOf(me, view);
  if (!foes.length) return {kind: 'stay', why: 'No enemies are left standing'};
  const stab = stabilizeTarget(me, view);
  if (stab) {
    const label = `Priority 4 (${PRIORITIES[3].toLowerCase()})`;
    if (gapFt(me, stab, view.cellFt) <= 5) return {kind: 'stay', target: stab, why: `${label}: ${me.name} is next to ${stab.name} and will stabilize them`};
    const map = view.reachFor(me, me.speedFt);
    const next = !(me.speedFt > 0) ? null : [...map.values()].filter(n => !n.passOnly && n.prev && gapFt({...me, cell: n.cell}, stab, view.cellFt) <= 5).sort((a, b) => a.cost - b.cost)[0];
    if (next) return {kind: 'move', target: stab, path: pathTo(map, next.cell), dash: false, ft: next.cost, why: `${label}: ${me.name} has no heal, so it moves ${next.cost} ft to ${stab.name} to stabilize them`};
  }
  const rooted = !(me.speedFt > 0);
  const healer = rooted ? null : healerPosition(me, view);
  if (healer) return healer;
  const opts = offensive(me, 'action');
  // Team objectives (each behind its Setup switch): freeing a captive, heading for the exit or point, screening a protected creature.
  if (!rooted) {
    const cap = freeTarget(me, view);
    if (cap) {
      const label = 'Objective (rescue and escape)';
      if (gapFt(me, cap, view.cellFt) <= 5) return {kind: 'stay', target: cap, why: `${label}: ${me.name} is next to ${cap.name} and will free them`};
      const map = view.reachFor(me, me.speedFt);
      const next = [...map.values()].filter(n => !n.passOnly && n.prev && gapFt({...me, cell: n.cell}, cap, view.cellFt) <= 5).sort((a, b) => a.cost - b.cost)[0];
      if (next) return {kind: 'move', target: cap, path: pathTo(map, next.cell), dash: false, ft: next.cost, why: `${label}: ${me.name} moves ${next.cost} ft to ${cap.name} to free them`};
    }
    const exit = exitPlan(me, view);
    if (exit) return exit;
    if (!foes.some(f => bestOption(me, opts, f, view))) { const guard = guardPlan(me, view); if (guard) return guard; }
  }
  // Favoured targets (an assassination target, a protected enemy) are chosen when in reach, or when nothing else is.
  let pool = foes, favoured = false;
  const focus = focusTargets(me, view);
  if (focus.length && opts.length) {
    const reach = f => Boolean(bestOption(me, opts, f, view));
    if (focus.some(reach) || !foes.some(reach)) { pool = focus; favoured = true; }
  }
  const picked = pickTarget(me, pool, view);
  if (favoured) picked.why += ' (objective: favoured target)';
  const target = picked.target;
  if (rooted && !bestOption(me, offensive(me, 'action'), target, view)) return {kind: 'stay', target, why: `${me.name} cannot move (Speed 0${me.statuses?.length ? `: ${me.statuses.join(', ')}` : ''}), and nothing is in reach`};
  if (!opts.length) return {kind: 'stay', target, why: `${me.name} has no supported attack, so it takes the Dodge action`};
  const here = bestOption(me, opts, target, view);
  if (here) {
    // A Multiattack whose best variant needs reach the creature does not have from here (a melee variant with the target at
    // 15 ft) is worth moving for: step to the nearest cell from which a clearly better variant can be used. Never when it
    // holds position, is holding out, or is rooted; unchanged when the best variant already reaches.
    const up = here.option.kind === 'multi' && !rooted && me.params.stance !== 'hold' && !holdingOut(me, view) ? betterMultiCell(me, opts, target, view, here, picked) : null;
    return up ?? {kind: 'stay', target, why: `${picked.why}; already in range`};
  }
  if (rooted) return {kind: 'stay', target, why: `${me.name} cannot move (Speed 0), and nothing is in reach`};
  if (me.params.stance === 'hold' || holdingOut(me, view)) {
    return {kind: 'stay', target, why: me.params.stance === 'hold' ? `${me.name} holds position` : `Objective (hold out): ${me.name} holds position and lets the enemy come`};
  }
  const tryReach = (maxFt, dash) => {
    const map = view.reachFor(me, maxFt);
    // The nearest cell (cheapest, then the lowest key) from which something reaches the target. Cells are tried in that order, so
    // the first that works is the answer and the dearer ones are never scored.
    const cells = [];
    for (const [k, node] of map) if (!node.passOnly && node.prev) cells.push([k, node]);
    cells.sort((a, b) => a[1].cost - b[1].cost || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    let best = null;
    for (const [k, node] of cells) {
      if (!bestOption(me, opts, target, view, node.cell)) continue;
      best = {k, node, map};
      break;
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
export const PRIORITIES = Object.freeze(['Survive: heal itself before fleeing', 'Rescue a downed ally', 'Heal an ally below the threshold', 'Stabilize a dying ally', 'Attack or use the best offence']);
const isDowned = c => c.state === 'down' || c.state === 'stable';
/** The AI switches from Setup (all default on). */
const aiOn = (view, key) => view.ai?.[key] !== false;
const hpOf = c => (c.hp ?? 0) + (c.tempHp ?? 0);
const ESCAPE = Object.freeze({key: 'escape', name: 'Escape', kind: 'escape', slot: 'action', melee: true, reach: 5, range: 5, leveled: false, affordable: true});
const FREE = Object.freeze({key: 'free', name: 'Free the captive', kind: 'free', slot: 'action', melee: true, reach: 5, range: 5, leveled: false, affordable: true});
const STABILIZE = Object.freeze({key: 'stabilize', name: 'Stabilize', kind: 'stabilize', slot: 'action', melee: true, reach: 5, range: 5, leveled: false, affordable: true});

/** Expected damage the enemies that can reach a creature this round would deal to it (each enemy's best option). */
export function threatTo(t, view) {
  let sum = 0;
  for (const e of view.creatures.filter(c => c.side !== t.side && isUp(c))) {
    const gap = gapFt(e, t, view.cellFt);
    let best = 0;
    for (const o of e.options ?? []) {
      if (!isOffence(o) || o.affordable === false) continue;
      const reach = o.kind === 'multi' ? 5 : o.melee ? (o.reach ?? 5) : (o.range ?? 5);
      if (gap <= reach + (o.melee || o.kind === 'multi' ? (e.speedFt ?? 30) : 0)) best = Math.max(best, expectedDamage(o, t).ev);
    }
    sum += best;
  }
  return sum;
}

/** What a creature would do to the enemies in a round if it were back on its feet: its best option's expected damage. */
export function damagePerRound(c, view) {
  const foes = view.creatures.filter(f => f.side !== c.side && isUp(f));
  let best = 0;
  for (const o of c.options ?? []) {
    if (!isOffence(o) || o.affordable === false) continue;
    for (const f of foes) best = Math.max(best, expectedDamage(o, f).ev);
  }
  return best;
}

/** Chance that one use of the option drops the target (0 when its average damage cannot). Used for finishing blows. */
export function killChance(opt, target) {
  const hp = hpOf(target);
  if (hp <= 0) return 0;
  if (opt.kind === 'multi') return Math.min(1, expectedDamage(opt, target).ev / hp);
  if (opt.area || (opt.avg ?? 0) < hp) return 0;
  if (opt.kind === 'damage') return 1;
  if (opt.kind === 'attack') return Math.min(0.95, Math.max(0.05, (21 - ((target.ac ?? 10) - (opt.toHit ?? 0))) / 20));
  if (opt.kind === 'save') return Math.min(0.95, Math.max(0.05, ((opt.saveDc ?? 10) - (target.saves?.[opt.saveAbility] ?? 0) - 1) / 20));
  return 0;
}

/**
 * The enemies an attack may be aimed at: standing enemies in reach; downed ones per the 'attackDowned' parameter (Never,
 * only when nothing else is in reach, Always). `excludeDowned` keeps dying targets out (used for the rest of a Multiattack).
 */
export function targetPool(me, view, opts, {excludeDowned = false} = {}) {
  const inReach = list => list.filter(f => opts.some(o => evaluate(me, o, f, view)));
  const downedFoes = view.creatures.filter(c => c.side !== me.side && isDowned(c));
  let pool = inReach(enemiesOf(me, view));
  const mode = me.params.attackDowned ?? 'nothing-else';
  if (excludeDowned) return pool;
  if (mode === 'always') pool = [...pool, ...inReach(downedFoes)];
  else if (mode !== 'never' && !pool.length) pool = inReach(downedFoes);
  return pool;
}

/**
 * Picks the target for an attack. With the finishing-blow switch on, an enemy the best option is likely to drop (50% or
 * better) is chosen over the rest, and among those the one with the most HP it can still drop, so little damage is wasted.
 * Otherwise the planned target if in reach, else the creature's own target priority. Returns {target, why, finishing}.
 */
export function pickAttackTarget(me, view, opts, plannedTargetId = null, poolOpts = {}) {
  const all = targetPool(me, view, opts, poolOpts);
  if (!all.length) return null;
  // Objective weighting: favoured targets in reach (an assassination target, a protected enemy) come first.
  const focus = focusTargets(me, view), fav = all.filter(f => focus.some(x => x.id === f.id));
  const pick = pickFrom(me, view, opts, plannedTargetId, fav.length ? fav : all);
  if (pick && fav.length) pick.why += ' (objective: favoured target)';
  return pick;
}
function pickFrom(me, view, opts, plannedTargetId, pool) {
  if (aiOn(view, 'finishLow') && pool.length > 1) {
    const fin = pool.map(f => ({f, k: (() => { const b = bestOption(me, opts, f, view); return b ? killChance(b.option, f) : 0; })()})).filter(x => x.k >= 0.5 && x.f.state === 'up');
    if (fin.length) {
      fin.sort((x, y) => hpOf(y.f) - hpOf(x.f) || gapFt(me, x.f, view.cellFt) - gapFt(me, y.f, view.cellFt) || String(x.f.id).localeCompare(String(y.f.id)));
      const t = fin[0];
      const others = pool.filter(f => f.id !== t.f.id && f.state === 'up').sort((x, y) => hpOf(x) - hpOf(y))[0];
      return {target: t.f, finishing: true, why: `${me.name} finishes ${t.f.name} (${hpOf(t.f)} HP): ${Math.round(t.k * 100)}% to drop it${others ? `, rather than ${others.name} (${hpOf(others)} HP), to waste less damage` : ''}`};
    }
  }
  const planned = pool.find(f => f.id === plannedTargetId);
  // The planned target (chosen when the turn was planned) may have fallen, or may be out of reach of this part of a Multiattack:
  // the Why says so, instead of naming the old target and then attacking another.
  const gone = !planned && plannedTargetId ? view.creatures.find(c => c.id === plannedTargetId) : null;
  const base = planned ? {target: planned, why: `${me.name} attacks ${planned.name}`} : pickTarget(me, pool, view);
  if (gone) base.why = `${gone.name} is ${gone.state === 'up' ? 'out of reach of this attack' : gone.state === 'dead' ? 'dead' : gone.state === 'fled' ? 'gone' : 'down'}, so ${base.why}`;
  return breakConcentrationPick(me, view, opts, pool, base) ?? base;
}

/** Chance that a hit of `damage` makes a concentrating target fail its Constitution save (DC 10 or half the damage). */
export function breakChance(target, damage) {
  const dc = Math.max(10, Math.floor(damage / 2));
  return clamp((dc - (target.saves?.con ?? 0) - 1) / 20, 0.05, 0.95);
}
/**
 * Priority 5, break concentration (Setup switch): a concentrating enemy is worth a modest extra, its chance to fail the save
 * times half the damage of the best option, so it is chosen over the usual target only when that extra makes it the better
 * target. Returns {target, why, concentration: true} or null.
 */
function breakConcentrationPick(me, view, opts, pool, base) {
  if (!aiOn(view, 'breakConcentration')) return null;
  const score = (t, extra) => { const b = bestOption(me, opts, t, view); if (!b) return null; const avg = b.option.kind === 'multi' ? b.ev : (b.option.avg ?? 0); return {ev: b.ev, total: b.ev + (extra ? breakChance(t, avg) * 0.5 * avg : 0), avg}; };
  const baseScore = score(base.target, base.target.concentrating && base.target.state === 'up');
  let best = null;
  for (const t of pool) {
    if (!t.concentrating || t.state !== 'up' || t.id === base.target.id) continue;
    const s = score(t, true);
    if (s && (!baseScore || s.total > baseScore.total) && (!best || s.total > best.s.total)) best = {t, s};
  }
  if (!best) return null;
  return {target: best.t, concentration: true, why: `${me.name} goes for ${best.t.name}, who is concentrating: ${Math.round(breakChance(best.t, best.s.avg) * 100)}% to break it with a hit of about ${best.s.avg.toFixed(0)} damage, worth a modest extra over ${base.target.name}`};
}


/**
 * The generic effect rule (Setup switch, on): a Utility or Enchant option whose effects help a creature, valued from the data of
 * its effects (see effect-rule.mjs). Candidates are the creature itself and allies in range (an enchantment goes on the target's
 * best weapon). The best is returned when it is worth at least the best attack in the same slot, or, for a bonus action, at least 1.
 * Returns {option, targetId, ev, priority: 5, why} or null.
 */
/** May a leveled spell win as the opener? Not past "Never use leveled spells"; under Conserve only when it is worth over 1.5 times the best free option. */
const openerAllows = (me, o, ev, freeEv) => !(o.leveled && me.params.spells === 'never') && !(o.leveled && me.params.spells === 'conserve' && !(ev > 1.5 * freeEv));
export function chooseBuff(me, view, slot, attack, {noLeveled = false, opener = false} = {}) {
  if (!aiOn(view, 'useEffects')) return null;
  const prefs = me.spellPrefs ? spellPrefsView(me.spellPrefs, {round: view.round ?? 1, hpPct: pctHp(me), concentrating: me.concentrating === true}) : null;
  const foes = enemiesOf(me, view);
  if (!foes.length) return null;
  const avgAc = foes.reduce((n, f) => n + (f.ac ?? 10), 0) / foes.length;
  const offOf = c => {
    let best = null;
    for (const o of (c.options ?? []).filter(x => isOffence(x) && x.slot === 'action' && x.affordable !== false)) {
      let avg, n = 1, hit = EXPECTED_HIT;
      if (o.kind === 'multi') { const v = bestVariant(o, foes[0]); n = v.reduce((k, x) => k + x.count, 0) || 1; const u = v[0]?.option ?? o; avg = u.avg ?? 0; hit = u.kind === 'attack' ? clamp((21 - (avgAc - (u.toHit ?? 0))) / 20, 0.05, 0.95) : EXPECTED_HIT; }
      else if (o.kind === 'attack') { avg = o.avg ?? 0; hit = clamp((21 - (avgAc - (o.toHit ?? 0))) / 20, 0.05, 0.95); }
      else continue;
      if (!best || avg * hit * n > best.avg * best.hit * best.attacks) best = {avg, hit, attacks: n, melee: Boolean(o.melee), itemId: o.itemId, itemType: o.itemType};
    }
    return best ?? {avg: 0, hit: EXPECTED_HIT, attacks: 0};
  };
  let best = null;
  for (const o of (me.options ?? []).filter(x => x.kind === 'buff' && x.slot === slot && x.affordable !== false && (!noLeveled || !x.leveled))) {
    if (o.buff.concentration && me.concentrating) continue;
    if (prefs?.avoid.has(String(o.name).trim().toLowerCase())) continue;
    const cands = [me, ...(o.selfOnly ? [] : alliesOf(me, view).filter(a => a.state === 'up' && inRange(me, o, a, view)))];
    for (const t of cands) {
      if ((t.fx ?? []).some(f => f.sourceId === me.id && o.buff.effectNames.includes(f.name))) continue;
      const off = offOf(t);
      if (o.buff.mode === 'enchant' && !(off.itemType === 'weapon' && off.itemId)) continue;
      const bv = buffValue(o.buff.parts, {off, threat: threatTo(t, view), rounds: o.buff.rounds});
      const who = t.id === me.id ? 'itself' : t.name;
      if (!(bv.value > 0)) continue;
      // spellPrefs.opener "buff", round 1: a buff spell wins over the attack (and over other buffs), but never past "Never use leveled spells" or, for a leveled one, Conserve.
      const freeEv = attack && !attack.option.leveled ? attack.ev : 0;
      const opens = opener && o.opener === 'buff' && openerAllows(me, o, bv.value, freeEv);
      if (!best || (opens && !best.opens) || (opens === best.opens && bv.value > best.ev + 1e-9)) best = {opens, option: o, targetId: t.id, ev: bv.value, priority: 5, enchantItemId: o.buff.mode === 'enchant' ? off.itemId : undefined, why: `Priority 5 (${PRIORITIES[4].toLowerCase()}, use a helpful effect): ${me.name} uses ${o.name} on ${who}. ${o.buff.understood.join(', ')}: ${bv.why}. Worth ${bv.value.toFixed(1)} expected${opens ? ', and it opens with a buff (its spell data)' : attack ? `, against ${attack.ev.toFixed(1)} for ${attack.option.name}` : ''}${o.buff.ignored.length ? `. Not counted: ${o.buff.ignored.join(', ')}` : ''}`};
    }
  }
  if (!best) return null;
  if (best.opens ? best.ev < 0.01 : attack ? best.ev < attack.ev : best.ev < (slot === 'bonus' ? 1 : 0.01)) return null;
  return best;
}

/** A heal the creature can use on itself in this slot, for healing before it flees. */
export function chooseSelfHeal(me, view, slot, {noLeveled = false} = {}) {
  const best = me.options.filter(o => o.kind === 'heal' && o.slot === slot && o.affordable !== false && (!noLeveled || !o.leveled))
    .map(o => ({o, ev: expectedHeal(o, me)})).filter(x => x.ev > 0).sort((a, b) => b.ev - a.ev)[0];
  if (!best) return null;
  return {option: best.o, targetId: me.id, ev: best.ev, priority: 1, why: `Priority 1 (${PRIORITIES[0].toLowerCase()}): ${me.name} is at ${Math.round(pctHp(me))}%, at or below its flee threshold (${me.params.fleeAt}%), so it uses ${best.o.name} on itself (up to ${best.ev.toFixed(1)}) before deciding whether to flee`};
}

/** A dying ally next to the creature that it can stabilize (no heal of any kind is available), or null. */
export function stabilizeTarget(me, view) {
  if (!aiOn(view, 'stabilize') || !(me.params.healBelow > 0)) return null;
  if (me.options.some(o => o.kind === 'heal' && o.affordable !== false)) return null;
  const dying = alliesOf(me, view).filter(c => c.state === 'down')
    .sort((a, b) => (b.death?.failure ?? 0) - (a.death?.failure ?? 0) || String(a.id).localeCompare(String(b.id)));
  return dying[0] ?? null;
}

/**
 * The action to take for a slot ('action' or 'bonus') from where the creature stands now, in this order of priority:
 *   1. Survive: handled by the engine before fleeing (chooseSelfHeal).
 *   2. Rescue a downed ally (0 HP, not dead) with a heal that reaches them. A heal is worth what it restores plus the ally's
 *      own damage per round times the Setup look-ahead (default 2 rounds). A bonus-action heal is always taken: it costs no
 *      action. An action heal is taken when that value is at least the best attack.
 *   3. Heal an ally or itself below the heal threshold, when the heal is worth at least the best attack.
 *   4. Stabilize an adjacent dying ally with the action (Wisdom (Medicine), DC 10) when the creature has no heal at all.
 *   5. Attack or use the best offence. A likely finishing blow is preferred; downed enemies per 'attackDowned'.
 * `restrict.noLeveled` removes leveled spells (a spell of level 1+ cast with one of action or bonus action leaves only
 * cantrips and non-spell options for the other). Returns {option, targetId, ev, priority, why} or null.
 */
export function chooseAction(me, view, slot, plannedTargetId = null, {noLeveled = false, maxCost} = {}) {
  const ok = o => (!noLeveled || !o.leveled) && (maxCost === undefined || (o.cost ?? 1) <= maxCost);
  const opts = offensive(me, slot).filter(ok);
  let attack = null;
  if (opts.length) {
    const pick = pickAttackTarget(me, view, opts, plannedTargetId);
    if (pick) {
      const best = bestOption(me, opts, pick.target, view);
      if (best) {
        attack = {option: best.option, targetId: pick.target.id, ev: best.ev, priority: 5, why: `Priority 5 (${PRIORITIES[4].toLowerCase()}${pick.finishing ? ', finishing blow' : pick.concentration ? ', break concentration' : ''}): ${pick.why}${isDowned(pick.target) ? ` (${pick.target.state === 'stable' ? 'stable' : 'dying'} at 0 HP)` : ''}. ${best.option.name}: ${best.why} = ${best.ev.toFixed(1)} expected`};
        if (best.held.length) attack.why += `. Held: ${best.held.join('; ')}`;
        if (best.option.kind === 'multi') attack.variant = bestVariant(best.option, pick.target, {me, view, at: me.cell});
        if (best.placement) attack.targetIds = best.placement.targets.map(t => t.id);
        // 0.7.2: say which area option the "never drop a nearly-dead ally" rule took out, when it would otherwise have won.
        const ff = view.friendlyFire ?? {};
        if (ff.neverDrop !== false) {
          const notes = [];
          for (const o of opts.filter(x => x.area && x !== best.option)) {
            const free = evaluate(me, o, pick.target, {...view, friendlyFire: {...ff, neverDrop: false}});
            if (!free?.placement || !(free.ev > attack.ev)) continue;
            const hit = allyBlockers(me, o, free.placement.targets, ff);
            if (hit.length) notes.push(`${me.name} skips ${o.name}: it could drop ${hit.map(h => h.why).join(' and ')}`);
          }
          if (notes.length) attack.why += `. ${notes.join('. ')}`;
        }
      }
    }
  }
  // A prefer entry with when "opener" that picked the attack decides the opener; otherwise an opener of "buff" lets a buff spell win in round 1.
  const prefs0 = me.spellPrefs ? spellPrefsView(me.spellPrefs, {round: view.round ?? 1, hpPct: pctHp(me), concentrating: me.concentrating === true}) : null;
  const decided = Boolean(attack && prefs0?.preferOpener.includes(String(attack.option.name).trim().toLowerCase()));
  const openBuff = prefs0?.openerNow === 'buff' && !decided;
  const buff = chooseBuff(me, view, slot, attack, {noLeveled, opener: openBuff});
  if (buff) attack = buff;
  let rescue = null, heal = null, rescueSkipped = null;
  if (me.params.healBelow > 0) {
    const heals = healing(me, slot).filter(ok);
    const horizon = Number(view.rescueHorizon ?? 2);
    const fav = favouredAllyId(me, view);
    const downed = alliesOf(me, view).filter(isDowned)
      .sort((a, b) => (b.id === fav) - (a.id === fav) || (a.state === 'down' ? 0 : 1) - (b.state === 'down' ? 0 : 1) || damagePerRound(b, view) - damagePerRound(a, view) || String(a.id).localeCompare(String(b.id)));
    for (const t of downed) {
      const dpr = damagePerRound(t, view);
      const best = heals.filter(o => inRange(me, o, t, view)).map(o => ({o, heal: expectedHeal(o, t)})).filter(x => x.heal > 0)
        .map(x => ({...x, value: x.heal + dpr * horizon})).sort((a, b) => b.value - a.value)[0];
      // Priority 2, safety (Setup switch): no rescue into a certain re-down, unless it is a bonus action (the action stays free).
      if (best && aiOn(view, 'rescueSafe') && slot !== 'bonus' && best.o.slot !== 'bonus') {
        const threat = threatTo(t, view);
        if (threat >= 2 * best.heal) { rescueSkipped = `Priority 2 (${PRIORITIES[1].toLowerCase()}) skipped for ${t.name}: enemies in reach are expected to deal ${threat.toFixed(1)} to them this round, at least twice the ${best.heal.toFixed(1)} HP ${best.o.name} would restore, so they would go down again`; continue; }
      }
      if (best) {
        rescue = {option: best.o, targetId: t.id, ev: best.value, priority: 2, why: `Priority 2 (${PRIORITIES[1].toLowerCase()}): ${me.name} rescues ${t.name} (0 HP, ${t.state === 'stable' ? 'stable' : 'dying'}) with ${best.o.name} as ${slot === 'bonus' ? 'a bonus action, keeping the action free' : 'its action'}. Worth ${best.value.toFixed(1)}: restores ${best.heal.toFixed(1)} plus ${dpr.toFixed(1)} damage per round x ${horizon} rounds back in the fight`};
        break;
      }
    }
    const hurt = [me, ...alliesOf(me, view)].filter(c => c.state === 'up' && pctHp(c) <= me.params.healBelow)
      .sort((a, b) => (b.id === fav) - (a.id === fav) || pctHp(a) - pctHp(b) || String(a.id).localeCompare(String(b.id)));
    for (const t of hurt) {
      const cands = heals.filter(o => inRange(me, o, t, view) || (t.id === me.id));
      const best = cands.map(o => ({o, ev: expectedHeal(o, t)})).sort((a, b) => b.ev - a.ev)[0];
      if (best && best.ev > 0) { heal = {option: best.o, targetId: t.id, ev: best.ev, priority: 3, why: `Priority 3 (${PRIORITIES[2].toLowerCase()}): ${me.name} heals ${t.name}, who is at ${Math.round(pctHp(t))}% (threshold ${me.params.healBelow}%): ${best.o.name} restores up to ${best.ev.toFixed(1)}`}; break; }
    }
  }
  if (rescue && (slot === 'bonus' || !attack || rescue.ev >= attack.ev)) return rescue;
  // A heal spell is a "buff" opener too, once someone is hurt enough for the usual heal rule to pick it.
  const healOpens = Boolean(heal && openBuff && heal.option.opener === 'buff' && openerAllows(me, heal.option, heal.ev, attack && !attack.option.leveled ? attack.ev : 0));
  if (heal && (!attack || healOpens || heal.ev >= attack.ev)) return heal;
  if (slot === 'action') {
    const cap = freeTarget(me, view);
    if (cap && gapFt(me, cap, view.cellFt) <= 5) {
      return {option: FREE, targetId: cap.id, ev: 0, priority: 2, why: `Objective (rescue and escape): ${me.name} uses its action to free ${cap.name}, who is held, so that the side can head for the exit`};
    }
  }
  if (slot === 'action') {
    const t = stabilizeTarget(me, view);
    if (t && gapFt(me, t, view.cellFt) <= 5) {
      return {option: STABILIZE, targetId: t.id, ev: 0, priority: 4, why: `Priority 4 (${PRIORITIES[3].toLowerCase()}): ${me.name} has no heal, so it uses its action to stabilize ${t.name} (0 HP, dying, ${t.death?.failure ?? 0} failed saves) with a Wisdom (Medicine) check against DC 10`};
    }
  }
  if (!attack && slot === 'action' && me.escape) {
    return {option: ESCAPE, targetId: me.id, ev: 0, priority: 5, why: `Priority 5 (${PRIORITIES[4].toLowerCase()}, escape instead): ${me.name} is held (${me.escape.names.join(', ')}) and has nothing to attack, so it uses its action to escape with a ${me.escape.skills.join(' or ')} check against DC ${me.escape.dc}`};
  }
  if (attack && rescueSkipped) attack.why += `. ${rescueSkipped}`;
  return attack;
}

/**
 * Why an ability with a "save" useHint was held back this turn, as one line, or null (nothing was held). The engine says it in the log when the
 * creature found nothing else to do with the slot, so a held recharge is never mistaken for a forgotten one.
 */
export function holdNote(me, view, slot) {
  const opts = offensive(me, slot).filter(o => o.hint);
  if (!opts.length) return null;
  const target = targetPool(me, view, opts)[0];
  if (!target) return null;
  const held = [];
  scored(me, opts, target, view, me.cell, held);
  return held.length ? `${me.name} holds back: ${[...new Set(held)].join('; ')}` : null;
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
    if (spentReactions.has(foe.id) || foe.statuses?.some?.(s => ['incapacitated', 'paralyzed', 'stunned', 'unconscious', 'petrified'].includes(s))) continue;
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
