// Battle Sim 0.6.0: team objectives, AI priority groups, and Surprised per side. All creatures and tokens are synthetic [TEST] data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {OBJECTIVES, normalizeObjective, withKind, objectiveProblems, checkObjectives, progressItems, newMemory, describeObjective, aiObjective, focusTargets, guardPlan, exitPlan, freeTarget, holdingOut, favouredAllyId} from '../scripts/objectives.mjs';
import {normalizeSetup, setupProblems, DEFAULT_RULES} from '../scripts/plan.mjs';
import {AI_GROUPS, groupDiffers, groupOfRule, groupFoldKey} from '../scripts/priorities.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {buildReport, summaryText} from '../scripts/report.mjs';
import {fullReportText} from '../scripts/report-text.mjs';
import {chooseAction, planMovement} from '../scripts/ai.mjs';
import {windowHtml, priorityGroupsHtml} from '../scripts/view.mjs';
import {describe} from '../scripts/log.mjs';
import {openGrid, gapFt, reachable} from '../scripts/grid.mjs';
import {startRun, runtime} from '../scripts/runner.mjs';
import {createFoundryWorld as createWorld} from '../scripts/foundry-world.mjs';
import {creature, fakeWorld, setupFor, sword, mend} from './fake-world.mjs';

const side = (key, objective, name = `Side ${key.toUpperCase()}`) => ({key, name, objective: normalizeObjective(objective)});
const sides2 = (a, b = {kind: 'defeat'}) => [side('a', a), side('b', b)];
const mk = (id, cell, o = {}) => ({id, name: id, cell, w: 1, h: 1, ...o});

// ---------- objective data ----------
test('normalizeObjective: defaults, clamps, per-kind radius defaults, stale ids cleared', () => {
  assert.deepEqual(normalizeObjective(), {kind: 'defeat', targetId: '', markerId: '', radius: 10, rounds: 5, count: 1, ai: true});
  assert.equal(normalizeObjective({kind: 'holdpoint'}).radius, 15);
  assert.equal(normalizeObjective({kind: 'breakthrough'}).radius, 10);
  assert.equal(normalizeObjective({kind: 'nonsense'}).kind, 'defeat');
  const o = normalizeObjective({kind: 'protect', rounds: 9999, radius: -4, count: 'x', ai: false, targetId: 't1', markerId: 'gone'}, ['t1']);
  assert.deepEqual([o.rounds, o.radius, o.count, o.ai, o.targetId, o.markerId], [200, 0, 1, false, 't1', '']);
  assert.equal(withKind({kind: 'rescue', radius: 40}, 'holdpoint').radius, 15, 'a new kind starts at its own default radius');
  assert.deepEqual(Object.keys(OBJECTIVES), ['defeat', 'protect', 'rescue', 'assassinate', 'holdout', 'holdpoint', 'breakthrough']);
});

test('normalizeSetup: every side has an objective (default defeat) and the AI switch on', () => {
  const s = normalizeSetup({}, []);
  assert.deepEqual(s.sides.map(x => x.objective.kind), ['defeat', 'defeat']);
  assert.ok(s.sides.every(x => x.objective.ai === true && x.surprised === false));
  const kept = normalizeSetup({sides: [{objective: {kind: 'protect', targetId: 'gone', rounds: 3}}, {}]}, ['t1']);
  assert.equal(kept.sides[0].objective.targetId, '', 'a creature that left the scene is cleared, not kept');
  assert.equal(kept.sides[0].objective.rounds, 3);
});

// ---------- setup validation: refused with plain messages, never guessed ----------
const T = (id, side) => ({id, name: id.toUpperCase(), side});
test('objectiveProblems: each objective names what is missing; nothing is guessed', () => {
  const setup = (o, rules = {}) => ({sides: [{key: 'a', name: 'Party', objective: normalizeObjective(o)}, {key: 'b', name: 'Ashen', objective: normalizeObjective()}], rules: {roundCap: 30, ...rules}});
  const toks = [T('p1', 'a'), T('p2', 'a'), T('e1', 'b'), T('x1', '')];
  const msgs = (o, t = toks, r) => objectiveProblems(setup(o, r), t).map(p => p.text);
  assert.deepEqual(msgs({kind: 'defeat'}), []);
  assert.match(msgs({kind: 'protect'})[0], /^Party: Protect a creature needs a creature\. Choose one in Setup → Sides\.$/);
  assert.match(msgs({kind: 'protect', targetId: 'e1'})[0], /E1 must fight for Party/);
  assert.deepEqual(msgs({kind: 'protect', targetId: 'p1', rounds: 5}), []);
  assert.match(msgs({kind: 'protect', targetId: 'p1', rounds: 40})[0], /round limit is 30/);
  assert.match(msgs({kind: 'assassinate', targetId: 'p1'})[0], /must fight for another side/);
  assert.deepEqual(msgs({kind: 'assassinate', targetId: 'e1'}), []);
  assert.match(msgs({kind: 'breakthrough'})[0], /needs a marker token for the exit/);
  assert.match(msgs({kind: 'breakthrough', markerId: 'p2'})[0], /is fighting, so it cannot mark the exit/);
  assert.match(msgs({kind: 'breakthrough', markerId: 'x1', count: 3})[0], /needs 3 creatures at the exit, but Party has 2/);
  assert.deepEqual(msgs({kind: 'breakthrough', markerId: 'x1', count: 2}), []);
  assert.match(msgs({kind: 'holdpoint', rounds: 2})[0], /needs a marker token for the point/);
  assert.match(msgs({kind: 'rescue', markerId: 'x1'})[0], /needs a creature/);
  assert.match(msgs({kind: 'rescue', targetId: 'p1', markerId: 'x1', count: 2})[0], /besides the captive.*has 1/);
  assert.deepEqual(msgs({kind: 'rescue', targetId: 'p1', markerId: 'x1', count: 1}), []);
  assert.deepEqual(msgs({kind: 'holdout', rounds: 3}), []);
});

test('setupProblems includes the objective messages, and startRun refuses with code setup', async () => {
  const setup = normalizeSetup({sides: [{objective: {kind: 'protect'}}, {}], dispositions: {friendly: 'a', hostile: 'b', neutral: '', secret: ''}}, ['t1', 't2']);
  const toks = [{id: 't1', name: 'Hero', disposition: 1}, {id: 't2', name: 'Imp', disposition: -1}];
  assert.match(setupProblems(setup, toks).join('\n'), /Side A: Protect a creature needs a creature/);
  const tokens = new Map(toks.map(t => [t.id, {...t, actorLink: false, actor: {}}]));
  const scene = {id: 'S', name: '[TEST] Arena', active: false, grid: {isSquare: true}, tokens, getFlag: (m, k) => (k === 'sim' ? {kind: 'copy'} : undefined), flags: {}};
  const err = await startRun({scene, setup, env: {game: {user: {isGM: true}, users: [], combats: []}}}).then(() => null, e => e);
  assert.equal(err?.code, 'setup'); assert.match(err.message, /needs a creature/);
  assert.equal(runtime.active, null);
});

// ---------- the rules ----------
const cre = (id, side, cell, o = {}) => creature(id, id, side, cell, o);
test('protect: the side loses the moment the creature is at 0 HP (down, stable or dead); wins by surviving N rounds', () => {
  const S = sides2({kind: 'protect', targetId: 'vip', rounds: 3});
  const base = [cre('vip', 'a', {i: 0, j: 0}), cre('g', 'a', {i: 0, j: 1}), cre('e', 'b', {i: 0, j: 5})];
  assert.equal(checkObjectives({sides: S, creatures: base}), null);
  for (const state of ['down', 'stable', 'dead']) {
    const hit = checkObjectives({sides: S, creatures: base.map(c => (c.id === 'vip' ? {...c, state, hp: 0} : c))});
    assert.equal(hit.winner, 'b'); assert.deepEqual(hit.objective, {side: 'a', kind: 'protect', result: 'lost'}); assert.match(hit.reason, /vip dropped to 0 HP, so Side A loses/);
  }
  assert.equal(checkObjectives({sides: S, creatures: base.map(c => (c.id === 'vip' ? {...c, state: 'fled'} : c))}), null, 'fleeing is not 0 HP');
  assert.equal(checkObjectives({sides: S, creatures: base, round: 2, roundEnd: true}), null);
  const won = checkObjectives({sides: S, creatures: base, round: 3, roundEnd: true});
  assert.deepEqual([won.winner, won.objective.result], ['a', 'won']); assert.match(won.reason, /survived 3 rounds/);
  assert.equal(checkObjectives({sides: S, creatures: base, round: 3}), null, 'survival is counted at the end of a round, not mid-round');
});

test('protect with more than two sides: a lost objective leaves no single winner', () => {
  const S = [side('a', {kind: 'protect', targetId: 'vip'}), side('b'), side('c')];
  const hit = checkObjectives({sides: S, creatures: [cre('vip', 'a', {i: 0, j: 0}, {state: 'down', hp: 0}), cre('e', 'b', {i: 0, j: 3}), cre('f', 'c', {i: 0, j: 4})]});
  assert.equal(hit.winner, null); assert.equal(hit.objective.result, 'lost');
});

test('assassinate: the side wins the moment the target is down', () => {
  const S = sides2({kind: 'assassinate', targetId: 'boss'});
  const list = [cre('h', 'a', {i: 0, j: 0}), cre('boss', 'b', {i: 0, j: 4}), cre('minion', 'b', {i: 0, j: 5})];
  assert.equal(checkObjectives({sides: S, creatures: list}), null);
  const hit = checkObjectives({sides: S, creatures: list.map(c => (c.id === 'boss' ? {...c, state: 'dead'} : c))});
  assert.deepEqual([hit.winner, hit.objective.result], ['a', 'won']); assert.match(hit.reason, /boss is down/);
});

test('hold out: wins when N rounds end with a creature standing; clearing the side is decided the usual way', () => {
  const S = sides2({kind: 'holdout', rounds: 2});
  const list = [cre('h', 'a', {i: 0, j: 0}), cre('e', 'b', {i: 0, j: 9})];
  assert.equal(checkObjectives({sides: S, creatures: list, round: 1, roundEnd: true}), null);
  assert.equal(checkObjectives({sides: S, creatures: list, round: 2, roundEnd: true}).winner, 'a');
  assert.equal(checkObjectives({sides: S, creatures: list.map(c => (c.id === 'h' ? {...c, state: 'dead'} : c)), round: 2, roundEnd: true}), null, 'a cleared side does not win by holding out');
});

test('hold the point: a creature inside at the end of each of N rounds IN A ROW; a miss restarts the count; counted once per round', () => {
  const S = sides2({kind: 'holdpoint', markerId: 'pt', rounds: 2, radius: 15});
  const pt = mk('pt', {i: 10, j: 10});
  const inside = cre('h', 'a', {i: 10, j: 13}), outside = cre('h', 'a', {i: 10, j: 14}), foe = cre('e', 'b', {i: 0, j: 0});
  const memory = newMemory();
  const at = (c, round) => checkObjectives({sides: S, creatures: [c, foe], markers: [pt], round, roundEnd: true, memory});
  assert.equal(at(inside, 1), null); assert.equal(memory.streaks.a, 1);
  assert.equal(at(inside, 1), null); assert.equal(memory.streaks.a, 1, 'asking again for the same round does not count twice');
  assert.equal(at(outside, 2), null); assert.equal(memory.streaks.a, 0, '4 cells = 20 ft is outside 15 ft');
  assert.equal(at(inside, 3), null);
  const hit = at(inside, 4);
  assert.deepEqual([hit.winner, hit.objective.kind], ['a', 'holdpoint']);
});

test('break through: N creatures within the exit radius, measured with the sim distance (a creature next to the marker is 5 ft away)', () => {
  const S = sides2({kind: 'breakthrough', markerId: 'x', count: 2, radius: 10});
  const x = mk('x', {i: 5, j: 5});
  const list = (j2) => [cre('h1', 'a', {i: 5, j: 7}), cre('h2', 'a', {i: 5, j: j2}), cre('e', 'b', {i: 0, j: 0})];
  assert.equal(gapFt(cre('n', 'a', {i: 5, j: 6}), x, 5), 5, 'next to the marker is 5 ft');
  assert.equal(gapFt(cre('n', 'a', {i: 5, j: 5}), x, 5), 0, 'on the marker is 0 ft');
  assert.equal(gapFt(list(8)[0], x, 5), 10);
  assert.equal(checkObjectives({sides: S, creatures: list(8), markers: [x]}), null, '3 cells (15 ft) is outside 10 ft');
  assert.equal(checkObjectives({sides: S, creatures: list(7), markers: [x]}).winner, 'a');
  assert.equal(checkObjectives({sides: S, creatures: list(7).map(c => (c.id === 'h2' ? {...c, state: 'down'} : c)), markers: [x]}), null, 'a downed creature does not count');
});

test('rescue: needs the captive freed, up, and at the exit with the required others', () => {
  const S = sides2({kind: 'rescue', targetId: 'cap', markerId: 'x', count: 1, radius: 10});
  const x = mk('x', {i: 5, j: 5});
  const list = [cre('cap', 'a', {i: 5, j: 5}), cre('h', 'a', {i: 5, j: 6}), cre('e', 'b', {i: 0, j: 0})];
  const memory = newMemory();
  assert.equal(checkObjectives({sides: S, creatures: list, markers: [x], memory}), null, 'not freed yet');
  memory.freed.add('cap');
  assert.equal(checkObjectives({sides: S, creatures: list.filter(c => c.id !== 'h'), markers: [x], memory}), null, 'the captive alone is not enough');
  const hit = checkObjectives({sides: S, creatures: list, markers: [x], memory});
  assert.deepEqual([hit.winner, hit.objective.kind], ['a', 'rescue']); assert.match(hit.reason, /cap was freed and reached the exit with 1 other creature/);
  assert.equal(checkObjectives({sides: S, creatures: list.map(c => (c.id === 'cap' ? {...c, state: 'down'} : c)), markers: [x], memory}), null);
});

test('progressItems and describeObjective read in plain words', () => {
  const S = sides2({kind: 'holdpoint', markerId: 'pt', rounds: 3});
  const memory = newMemory(); memory.streaks.a = 2;
  const items = progressItems({sides: S, creatures: [cre('h', 'a', {i: 0, j: 0})], markers: [mk('pt', {i: 0, j: 1})], round: 2, memory});
  assert.deepEqual(items, [{side: 'a', name: 'Side A', text: '1 creature inside the area now; 2 of 3 rounds in a row.'}]);
  assert.equal(describeObjective(normalizeObjective({kind: 'assassinate', targetId: 'z'}), new Map([['z', 'Warden']])), 'Bring down Warden. The side wins the moment Warden is down.');
});

// ---------- whole fights through the engine ----------
const runFight = async (list, objectives, {rules = {}, surprised = [], markers = null, sides = ['a', 'b'], rolls} = {}) => {
  const world = fakeWorld(list, {rolls: rolls ?? Array(300).fill(15), markers});
  const engine = createEngine({world, setup: setupFor(sides, {roundCap: 8, ...rules}, {objectives, surprised}), speed: () => 'instant', meta: {date: '2026-11-04', sceneName: '[TEST] Arena', foundry: '14', dnd5e: '6', modules: {}}});
  const res = await engine.run();
  return {...res, world, report: buildReport(res.events), end: res.events.find(e => e.kind === 'end')};
};
const dummy = (id, side, cell, o = {}) => cre(id, side, cell, {options: [], speedFt: 0, hp: 50, maxHp: 50, ...o});

test('engine, protect: the protected creature falls, the side loses, and the banner says why', async () => {
  const vip = cre('a1', 'a', {i: 0, j: 0}, {hp: 4, maxHp: 4, options: []});
  const killer = cre('b1', 'b', {i: 0, j: 1}, {options: [{...sword, avg: 9, toHit: 30}]});
  const {end, report} = await runFight([vip, killer, dummy('a2', 'a', {i: 9, j: 9})], {a: {kind: 'protect', targetId: 'a1', rounds: 5}});
  assert.equal(end.winner, 'b'); assert.deepEqual(end.objective, {side: 'a', kind: 'protect', result: 'lost'});
  assert.match(end.reason, /a1 dropped to 0 HP, so Side A loses its objective to protect a1/);
  assert.equal(report.sides.find(s => s.key === 'a').objective.result, 'Failed');
  assert.match(summaryText(report), /Objective, Side A: Protect a creature\. .* Failed\./);
});

test('engine, protect: surviving the rounds wins, and the report lists the progress for every round', async () => {
  const {end, report} = await runFight([dummy('a1', 'a', {i: 0, j: 0}), dummy('b1', 'b', {i: 0, j: 9})], {a: {kind: 'protect', targetId: 'a1', rounds: 2}});
  assert.equal(end.winner, 'a'); assert.match(end.reason, /achieved its objective \(protect a creature\): a1 survived 2 rounds/);
  assert.deepEqual(report.objectiveRounds.map(r => r.round), [1, 2]);
  assert.equal(report.objectiveRounds[0].items[0].text, 'a1 is standing. Round 1 of 2.');
  assert.equal(report.sides[0].objective.result, 'Achieved');
  const text = fullReportText({events: (await runFight([dummy('a1', 'a', {i: 0, j: 0}), dummy('b1', 'b', {i: 0, j: 9})], {a: {kind: 'protect', targetId: 'a1', rounds: 2}})).events, report});
  assert.match(text, /Objective progress:/); assert.match(text, /objective: Protect a creature \(AI weighting on\)/);
});

test('engine, assassinate: the side favours the target over a nearer enemy and wins the moment it is down', async () => {
  const fresh = () => [cre('a1', 'a', {i: 1, j: 1}, {options: [{...sword, avg: 20, toHit: 30}]}), dummy('b1', 'b', {i: 1, j: 2}, {hp: 10, maxHp: 10}), dummy('b2', 'b', {i: 0, j: 0}, {hp: 10, maxHp: 10})];
  const on = await runFight(fresh(), {a: {kind: 'assassinate', targetId: 'b2'}});
  assert.equal(on.end.winner, 'a'); assert.match(on.end.reason, /b2 is down/);
  assert.equal(on.world.log.performs[0][2], 'b2', 'attacked the target, not the nearer b1');
  assert.match(on.events.find(e => e.kind === 'plan').text, /objective: favoured target/);
  const off = await runFight(fresh(), {a: {kind: 'assassinate', targetId: 'b2', ai: false}});
  assert.equal(off.world.log.performs[0][2], 'b1', 'with the AI switch off the usual target rules apply');
});

test('engine, protect: enemies favour the protected creature as a target when both are in reach', async () => {
  const fresh = (otherId) => [dummy('a1', 'a', {i: 0, j: 0}, {hp: 200, maxHp: 200}), dummy(otherId, 'a', {i: 1, j: 1}, {hp: 20, maxHp: 20}), cre('b1', 'b', {i: 0, j: 1}, {options: [sword]})];
  const first = async (otherId, ai) => (await runFight(fresh(otherId), {a: {kind: 'protect', targetId: 'a1', rounds: 1, ai}})).world.log.performs[0][2];
  assert.equal(await first('a0', true), 'a1', 'switch on: the protected creature, although a0 sorts first');
  assert.equal(await first('a0', false), 'a0', 'switch off: the tie goes to the lower id');
});

test('engine, protect: healers heal the protected creature first', () => {
  const cleric = cre('c', 'a', {i: 0, j: 0}, {options: [mend], params: {target: 'nearest', stance: 'aggressive', spells: 'nova', healBelow: 50, fleeAt: 0, prefer: 'any'}});
  const vip = cre('vip', 'a', {i: 0, j: 2}, {hp: 5, maxHp: 10}), hurt = cre('z', 'a', {i: 0, j: 1}, {hp: 2, maxHp: 10});
  const foe = cre('e', 'b', {i: 0, j: 9});
  const view = (ai) => ({cellFt: 5, creatures: [cleric, vip, hurt, foe], grid: openGrid(), lastTargets: new Map(), reachFor: () => new Map(), objectives: {sides: {a: normalizeObjective({kind: 'protect', targetId: 'vip', ai}), b: normalizeObjective()}, markers: [], freed: new Set()}});
  assert.equal(chooseAction(cleric, view(true), 'bonus').targetId, 'vip');
  assert.equal(chooseAction(cleric, view(false), 'bonus').targetId, 'z', 'switch off: the most hurt ally');
  assert.equal(favouredAllyId(cleric, view(true)), 'vip'); assert.equal(favouredAllyId(vip, view(true)), '');
});

test('guards screen the protected creature: they stand within 10 ft of it, on the side of the nearest enemy', () => {
  const vip = cre('vip', 'a', {i: 5, j: 5}), guard = cre('g', 'a', {i: 5, j: 3}), foe = cre('e', 'b', {i: 5, j: 16});
  const grid = openGrid();
  const view = ai => ({cellFt: 5, creatures: [vip, guard, foe], grid, lastTargets: new Map(), objectives: {sides: {a: normalizeObjective({kind: 'protect', targetId: 'vip', ai}), b: normalizeObjective()}, markers: [], freed: new Set()},
    reachFor: (me, maxFt) => reachable(me.cell, {maxFt, cellFt: 5}, {inBounds: grid.inBounds, blocked: grid.blocked, blockedBy: () => null})});
  const plan = planMovement(guard, view(true));
  assert.equal(plan.kind, 'move'); assert.match(plan.why, /^Objective \(protect vip\)/);
  const end = plan.path.at(-1);
  assert.ok(gapFt({cell: end, w: 1, h: 1}, vip, 5) <= 10, 'stays within the leash');
  assert.ok(end.j > guard.cell.j, 'moved toward the enemy side');
  assert.notEqual(planMovement(guard, view(false)).why.slice(0, 9), 'Objective', 'switch off: ordinary movement');
  assert.equal(guardPlan(vip, view(true)), null, 'the protected creature itself is not a guard');
});

test('engine, rescue: the captive starts restrained, a rescuer spends an action to free it, then they reach the exit and win', async () => {
  const rescuer = cre('a1', 'a', {i: 5, j: 2}, {options: []});
  const captive = cre('a2', 'a', {i: 5, j: 6}, {options: []});
  const foe = dummy('b1', 'b', {i: 0, j: 15});
  const {world, end, events, report} = await runFight([rescuer, captive, foe], {a: {kind: 'rescue', targetId: 'a2', markerId: 'exit', radius: 10, count: 1}}, {markers: [{id: 'exit', name: 'Exit', cell: {i: 5, j: 12}}]});
  assert.deepEqual(world.log.starts[0].restrainedIds, ['a2']);
  const freeAt = world.log.performs.findIndex(p => p[1] === 'free');
  assert.ok(freeAt >= 0, 'a rescuer used the free action'); assert.equal(world.log.performs[freeAt][0], 'a1');
  assert.equal(events.filter(e => e.kind === 'free').length, 1);
  assert.match(describe(events.find(e => e.kind === 'free')).text, /a1 frees a2/);
  assert.equal(end.winner, 'a'); assert.equal(end.objective.kind, 'rescue');
  assert.match(end.reason, /a2 was freed and reached the exit with 1 other creature/);
  assert.ok(report.objectiveRounds.length >= 1);
  assert.ok(report.objectiveRounds.some(r => r.items.some(i => /is free/.test(i.text))));
});

test('rescue AI: only the nearest ally frees the captive; with the switch off nobody does', () => {
  const near = cre('n', 'a', {i: 5, j: 4}), far = cre('f', 'a', {i: 5, j: 0}), cap = cre('cap', 'a', {i: 5, j: 6}, {speedFt: 0});
  const view = ai => ({cellFt: 5, creatures: [near, far, cap, cre('e', 'b', {i: 0, j: 0})], objectives: {sides: {a: normalizeObjective({kind: 'rescue', targetId: 'cap', markerId: 'x', ai}), b: normalizeObjective()}, markers: [mk('x', {i: 5, j: 12})], freed: new Set()}});
  assert.equal(freeTarget(near, view(true))?.id, 'cap'); assert.equal(freeTarget(far, view(true)), null); assert.equal(freeTarget(cap, view(true)), null);
  assert.equal(freeTarget(near, view(false)), null);
  const choice = chooseAction({...near, cell: {i: 5, j: 5}}, {...view(true), cellFt: 5, grid: openGrid(), lastTargets: new Map()}, 'action');
  assert.equal(choice.option.kind, 'free'); assert.equal(choice.targetId, 'cap');
});

test('engine, break through: creatures head for the exit and the side wins when enough are within its radius', async () => {
  const list = [cre('a1', 'a', {i: 5, j: 0}, {options: []}), cre('a2', 'a', {i: 6, j: 0}, {options: []}), dummy('b1', 'b', {i: 0, j: 19})];
  const {end} = await runFight(list, {a: {kind: 'breakthrough', markerId: 'exit', radius: 10, count: 2}}, {markers: [{id: 'exit', name: 'Exit', cell: {i: 5, j: 15}}]});
  assert.equal(end.winner, 'a'); assert.match(end.reason, /2 creatures reached the exit/);
});

test('engine, break through: markers are places, not obstacles; the plan stops inside the radius', () => {
  const me = cre('h', 'a', {i: 5, j: 12}), x = mk('x', {i: 5, j: 15});
  const view = {cellFt: 5, creatures: [me, cre('e', 'b', {i: 0, j: 0})], grid: openGrid(), objectives: {sides: {a: normalizeObjective({kind: 'breakthrough', markerId: 'x', radius: 10}), b: normalizeObjective()}, markers: [x], freed: new Set()},
    reachFor: (m, maxFt) => reachable(m.cell, {maxFt, cellFt: 5}, {inBounds: openGrid().inBounds, blocked: () => false, blockedBy: () => null})};
  const plan = exitPlan(me, view);
  assert.equal(plan.kind, 'move', '3 cells (15 ft) from the marker is outside 10 ft');
  assert.equal(plan.path.length, 1, 'one step brings it inside, and it stops there');
  assert.ok(gapFt({cell: plan.path.at(-1), w: 1, h: 1}, view.objectives.markers[0], 5) <= 10);
  assert.equal(exitPlan({...me, cell: plan.path.at(-1)}, view).kind, 'stay');
});

test('engine, hold the point: wins after N rounds in a row, the report lists each round', async () => {
  const list = [cre('a1', 'a', {i: 5, j: 14}, {options: []}), dummy('b1', 'b', {i: 0, j: 0})];
  const {end, report} = await runFight(list, {a: {kind: 'holdpoint', markerId: 'pt', rounds: 2, radius: 15}}, {markers: [{id: 'pt', name: 'Altar', cell: {i: 5, j: 15}}]});
  assert.equal(end.winner, 'a'); assert.match(end.reason, /inside the area at the end of 2 rounds in a row/);
  assert.deepEqual(report.objectiveRounds.map(r => r.items[0].text), ['1 creature inside the area now; 1 of 2 rounds in a row.', '1 creature inside the area now; 2 of 2 rounds in a row.']);
});

test('engine, hold out: the holding side waits instead of advancing and wins after N rounds; the AI switch off lets it advance', async () => {
  const mkList = () => [cre('a1', 'a', {i: 5, j: 0}), cre('b1', 'b', {i: 5, j: 3}, {speedFt: 0, options: [sword]})];
  const on = await runFight(mkList(), {a: {kind: 'holdout', rounds: 2}});
  assert.equal(on.end.winner, 'a'); assert.match(on.end.reason, /held out for 2 rounds/);
  assert.ok(!on.world.log.moves.some(m => m[0] === 'a1'), 'did not advance');
  const off = await runFight(mkList(), {a: {kind: 'holdout', rounds: 2, ai: false}});
  assert.ok(off.world.log.moves.some(m => m[0] === 'a1'), 'switch off: advances as usual');
  assert.equal(holdingOut({side: 'a'}, {objectives: {sides: {a: normalizeObjective({kind: 'holdout'})}}}), true);
});

test('the default objective changes nothing: no objective events, ordinary end', async () => {
  const {events, end, report} = await runFight([cre('a1', 'a', {i: 0, j: 0}), dummy('b1', 'b', {i: 0, j: 1}, {hp: 5, maxHp: 5})], {});
  assert.ok(!events.some(e => e.kind === 'objective'));
  assert.equal(end.winner, 'a'); assert.equal(end.objective, null); assert.equal(report.sides[0].objective, null); assert.deepEqual(report.objectiveRounds, []);
  assert.equal(aiObjective('a', {objectives: {sides: {a: normalizeObjective()}}}), null);
  assert.deepEqual(focusTargets(cre('x', 'a', {i: 0, j: 0}), {creatures: [], objectives: {sides: {}}}), []);
});

// ---------- Setup UI ----------
const ctx = (over = {}) => ({version: '0.7.0', tab: 'setup', subtab: 'sides', speed: 'watch', draft: normalizeSetup({}, []), tokens: [], counts: {}, dispCounts: {}, dirty: false, running: false, selectedToken: null, run: {status: 'idle', round: 0, events: []}, report: null, scene: {id: 'S', name: '[TEST] Arena', sim: {kind: 'copy'}}, simScenes: [], blocked: '', runBlocked: '', ...over});
test('Setup → Sides: an objective picker and a Surprised checkbox for every side; problems appear on the side card', () => {
  const draft = normalizeSetup({sides: [{objective: {kind: 'rescue', targetId: 't1', markerId: ''}}, {surprised: true}]}, ['t1']);
  const tokens = [{id: 't1', name: 'Captive', side: 'a', hp: '5/5', ac: 10, disposition: 1, usable: [], skipped: []}, {id: 't2', name: 'Torch', side: '', hp: '1/1', ac: 10, disposition: 0, usable: [], skipped: []}];
  const html = windowHtml(ctx({draft, tokens, counts: {a: 1}, objectiveProblems: objectiveProblems(draft, tokens)}));
  assert.match(html, /data-bind="sideSurprised:a"/); assert.match(html, /data-bind="sideSurprised:b" checked/);
  assert.match(html, /data-bind="sideObj:a:kind"/); assert.match(html, /<option value="rescue" selected>Rescue and escape/);
  assert.match(html, /<option value="t2">Torch<\/option>/, 'a token that sits out can be the exit marker');
  assert.match(html, /Side A: Rescue and escape needs a marker token for the exit/);
  assert.match(html, /data-bind="sideObj:a:ai" checked/);
  assert.doesNotMatch(html, /data-bind="rule:ambush"/);
  const rules = windowHtml(ctx({subtab: 'rules'}));
  assert.doesNotMatch(rules, /Ambush/);
});

// ---------- priority groups ----------
test('priority groups: ordered 1 to 5, open only when a switch differs from its default, remembered keys', () => {
  assert.deepEqual(AI_GROUPS.map(g => `${g.n} ${g.title}`), ['1 Survive', '2 Rescue', '3 Heal', '4 Stabilize', '5 Attack']);
  const every = AI_GROUPS.flatMap(g => g.items.map(i => i.rule));
  for (const rule of every) assert.ok(rule in DEFAULT_RULES, `${rule} is a real rule`);
  assert.equal(new Set(every).size, every.length, 'each switch lives in exactly one group');
  assert.ok(AI_GROUPS.flatMap(g => g.items).filter(i => !i.number).every(i => DEFAULT_RULES[i.rule] === true));
  const open = rules => [...priorityGroupsHtml(rules).matchAll(/<details class="ag-fold" data-ag-fold-key="(bsim-priority-\d)"( open)?>/g)].map(m => [m[1], Boolean(m[2])]);
  assert.deepEqual(open(DEFAULT_RULES), [1, 2, 3, 4, 5].map(n => [`bsim-priority-${n}`, false]));
  assert.deepEqual(open({...DEFAULT_RULES, aiStabilize: false, aiSkipDying: false}).filter(x => x[1]).map(x => x[0]), ['bsim-priority-4', 'bsim-priority-5']);
  assert.deepEqual(open({...DEFAULT_RULES, rescueHorizon: 4}).filter(x => x[1]).map(x => x[0]), ['bsim-priority-2'], 'a changed number counts as different');
  assert.equal(groupOfRule('aiFinishLow').n, 5); assert.equal(groupOfRule('pan'), null);
  assert.equal(groupFoldKey({n: 3}), 'bsim-priority-3');
  assert.equal(groupDiffers(AI_GROUPS[0], {}, DEFAULT_RULES), false, 'a missing rule counts as its default');
  const html = priorityGroupsHtml(DEFAULT_RULES);
  assert.match(html, /Priority 5: Attack<\/span><span class="ag-fold__count">5 of 5 on/);
  assert.match(html, /<summary class="ag-fold__summary">/, 'native summary: keyboard operable');
});

// ---------- Surprised per side ----------
test('Surprised: any set of sides reaches the world as surprisedIds; none by default', async () => {
  const list = () => [cre('a1', 'a', {i: 0, j: 0}), cre('a2', 'a', {i: 0, j: 1}), cre('b1', 'b', {i: 5, j: 5}), cre('c1', 'c', {i: 9, j: 9})];
  for (const [surprised, want] of [[[], []], [['b'], ['b1']], [['a'], ['a1', 'a2']], [['a', 'c'], ['a1', 'a2', 'c1']], [['a', 'b', 'c'], ['a1', 'a2', 'b1', 'c1']]]) {
    const world = fakeWorld(list(), {rolls: Array(50).fill(12)});
    await createEngine({world, setup: setupFor(['a', 'b', 'c'], {roundCap: 1}, {surprised}), speed: () => 'instant'}).run();
    assert.deepEqual(world.log.starts[0].surprisedIds, want, surprised.join(',') || 'none');
  }
});

test('Surprised migration: the old Ambush rule maps to the same (second) side, re-runnable, never throws', () => {
  const old = {sides: [{name: 'Party'}, {name: 'Ashen'}, {name: 'Third'}], rules: {ambush: true, roundCap: 12}};
  const once = normalizeSetup(old, []);
  assert.deepEqual(once.sides.map(s => s.surprised), [false, true, false]);
  assert.ok(!('ambush' in once.rules));
  const twice = normalizeSetup(JSON.parse(JSON.stringify(once)), []);
  assert.deepEqual(twice, once, 'running it again changes nothing');
  assert.deepEqual(normalizeSetup({sides: [{}, {}], rules: {ambush: false}}, []).sides.map(s => s.surprised), [false, false]);
  assert.deepEqual(normalizeSetup({sides: [{surprised: true}, {surprised: false}], rules: {ambush: true}}, []).sides.map(s => s.surprised), [true, false], 'a saved per-side value wins over the old rule');
  for (const junk of [null, undefined, 5, 'x', [], {sides: 'x'}, {sides: [null, 3]}, {rules: null}, {sides: [{surprised: 'yes', objective: 7}, {objective: {kind: {}}}]}]) assert.doesNotThrow(() => normalizeSetup(junk ?? undefined, []));
  assert.deepEqual(normalizeSetup({sides: [{surprised: 'yes'}, {}]}, []).sides.map(s => s.surprised), [false, false], 'only a real boolean counts');
});

// ---------- the Foundry world (mocked tokens) ----------
test('world: markers are read from the scene and never block movement; the captive starts restrained; freeing removes it; surprised is toggled around initiative', async () => {
  const calls = [];
  const actor = id => ({id, system: {attributes: {hp: {value: 10, max: 10, temp: 0}, ac: {value: 12}, movement: {speeds: {walk: 30}}}, abilities: {}}, items: new Map(), effects: [], statuses: new Set(),
    async toggleStatusEffect(name, o) { calls.push([id, name, o.active]); }, async update() {}, async longRest() {}});
  const tok = (id, x, y, a) => ({id, name: id, x, y, width: 1, height: 1, actor: a ? actor(id) : null, actorId: id});
  const scene = {id: 'S', tokens: new Map([['cap', tok('cap', 0, 0, true)], ['foe', tok('foe', 500, 0, true)], ['exit', tok('exit', 300, 0, false)], ['rock', tok('rock', 400, 0, false)]]),
    grid: {distance: 5, getOffset: p => ({i: Math.floor(p.y / 100), j: Math.floor(p.x / 100)}), getTopLeftPoint: c => ({x: c.j * 100, y: c.i * 100}), getCenterPoint: c => ({x: c.j * 100 + 50, y: c.i * 100 + 50})}};
  const combat = {round: 1, combatants: [], combatant: null, async createEmbeddedDocuments() {}, async rollInitiative() { calls.push(['init']); }, async startCombat() {}, async delete() {}};
  const world = createWorld({scene, parts: [{tokenId: 'cap', side: 'a', params: {}}, {tokenId: 'foe', side: 'b', params: {}}], rules: {}, markerIds: ['exit'], env: {Combat: {create: async () => combat}, CONFIG: {DND5E: {healingTypes: {}}}}});
  assert.deepEqual(await world.markers(), [{id: 'exit', name: 'exit', cell: {i: 0, j: 3}, w: 1, h: 1}]);
  assert.deepEqual(await world.obstacles(), [{i: 0, j: 4}], 'the rock blocks, the exit marker does not');
  await world.start({fullStart: false, surprisedIds: ['foe'], restrainedIds: ['cap']});
  assert.deepEqual(calls, [['foe', 'surprised', true], ['init'], ['foe', 'surprised', false], ['cap', 'restrained', true]]);
  calls.length = 0;
  const res = await world.perform('foe', {kind: 'free', key: 'free', name: 'Free the captive'}, 'cap');
  assert.deepEqual([res.ok, res.type], [true, 'free']);
  assert.deepEqual(calls, [['cap', 'restrained', false]]);
  assert.equal((await world.perform('foe', {kind: 'free'}, 'nobody')).ok, false);
});
