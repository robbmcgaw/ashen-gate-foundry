import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseAction, chooseSelfHeal, pickAttackTarget, planMovement, killChance, stabilizeTarget} from '../scripts/ai.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {normalizeSetup} from '../scripts/plan.mjs';
import {openGrid} from '../scripts/grid.mjs';
import {describe} from '../scripts/log.mjs';
import {creature, fakeWorld, setupFor, sword, bow, bite, claw, mend} from './fake-world.mjs';

const word = {...mend, key: 'hw', name: 'Healing Word', slot: 'bonus', leveled: true, avg: 5, range: 60};
const view = (list, extra = {}) => ({cellFt: 5, creatures: list, grid: openGrid(), lastTargets: new Map(), reachFor: () => new Map(), rescueHorizon: 2, ...extra});
const pvp = {target: 'nearest', stance: 'aggressive', spells: 'conserve', healBelow: 35, fleeAt: 0, prefer: 'any', attackDowned: 'nothing-else'};

test('Priority 5: a likely finishing blow beats the nearest target, and the Why says so', () => {
  const me = creature('m', 'Orc', 'a', {i: 0, j: 0}, {options: [{...bow, avg: 12, toHit: 20}]});
  const near = creature('n', 'Tank', 'b', {i: 0, j: 1}, {hp: 80, maxHp: 80, ac: 10});
  const low = creature('l', 'Squishy', 'b', {i: 0, j: 4}, {hp: 8, maxHp: 30, ac: 10});
  const c = chooseAction(me, view([me, near, low]), 'action');
  assert.equal(c.targetId, 'l');
  assert.match(c.why, /^Priority 5 \(attack or use the best offence, finishing blow\): Orc finishes Squishy \(8 HP\)/);
  const off = chooseAction(me, view([me, near, low], {ai: {finishLow: false}}), 'action');
  assert.equal(off.targetId, 'n', 'switch off: ordinary nearest-target choice');
  assert.doesNotMatch(off.why, /finishing/);
  assert.equal(killChance({...sword, avg: 3}, low), 0, 'average damage below its HP cannot finish');
});

test('Priority 5: the finishing blow picks the target with the most HP it can still drop (no overkill)', () => {
  const me = creature('m', 'Orc', 'a', {i: 0, j: 0}, {options: [{...sword, avg: 12, toHit: 20}]});
  const a = creature('a', 'A', 'b', {i: 0, j: 1}, {hp: 2, maxHp: 30, ac: 10});
  const b = creature('b', 'B', 'b', {i: 1, j: 1}, {hp: 11, maxHp: 30, ac: 10});
  assert.equal(pickAttackTarget(me, view([me, a, b]), [{...sword, avg: 12, toHit: 20}]).target.id, 'b');
});

test('Priority 5: a Multiattack leaves a dying target alone for the rest of its attacks', async () => {
  const beast = {key: 'multi', name: 'Multiattack', kind: 'multi', slot: 'action', melee: true, leveled: false, affordable: true, variants: [[{option: bite, count: 1}, {option: claw, count: 2}]]};
  const run = async rules => {
    const ghoul = creature('a1', 'Ghoul', 'a', {i: 0, j: 0}, {options: [beast], hp: 200, maxHp: 200, params: {...pvp, target: 'lowest-hp'}});
    const dying = creature('b1', 'Dying', 'b', {i: 0, j: 1}, {hp: 0, maxHp: 20, state: 'down', deathSaves: true, options: []});
    const stand = creature('b2', 'Standing', 'b', {i: 1, j: 1}, {hp: 500, maxHp: 500, ac: 30, options: []});
    const w = fakeWorld([ghoul, dying, stand]);
    const {events} = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1, ...rules}), speed: () => 'instant'}).run();
    return w.log.performs.filter(p => p[0] === 'a1').map(p => p[2]);
  };
  const on = await run({});
  assert.ok(on.filter(t => t === 'b1').length <= 1, `at most one attack on the dying target: ${on}`);
  assert.ok(on.includes('b2'));
  const off = await run({aiSkipDying: false, aiFinishLow: false});
  assert.ok(off.length >= 3);
});

test('Priority 5: with only a dying target left, the sequence stops after one attack with a note', async () => {
  const beast = {key: 'multi', name: 'Multiattack', kind: 'multi', slot: 'action', melee: true, leveled: false, affordable: true, variants: [[{option: bite, count: 1}, {option: claw, count: 2}]]};
  const ghoul = creature('a1', 'Ghoul', 'a', {i: 0, j: 0}, {options: [beast], hp: 200, maxHp: 200, speedFt: 0});
  const dying = creature('b1', 'Dying', 'b', {i: 0, j: 1}, {hp: 0, maxHp: 20, state: 'down', deathSaves: true, options: []});
  const far = creature('b2', 'Far', 'b', {i: 0, j: 40}, {hp: 50, maxHp: 50, options: []});
  const w = fakeWorld([ghoul, dying, far]);
  const {events} = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  assert.equal(w.log.performs.filter(p => p[0] === 'a1' && p[2] === 'b1').length, 1);
  assert.ok(events.some(e => e.kind === 'note' && /Priority 5/.test(e.text) && /dying target/.test(e.text)));
});

test('Priority 4: with no heal, an adjacent dying ally is stabilized with the action; a heal or the switch changes that', () => {
  const me = creature('m', 'Guard', 'a', {i: 0, j: 0}, {options: [sword]});
  const dying = creature('d', 'Velwin', 'a', {i: 0, j: 1}, {hp: 0, maxHp: 20, state: 'down', deathSaves: true, death: {failure: 2, success: 0}, options: []});
  const foe = creature('f', 'Foe', 'b', {i: 1, j: 0}, {hp: 100, maxHp: 100});
  const c = chooseAction(me, view([me, dying, foe]), 'action');
  assert.equal(c.option.kind, 'stabilize'); assert.equal(c.targetId, 'd'); assert.equal(c.priority, 4);
  assert.match(c.why, /^Priority 4 \(stabilize a dying ally\): Guard has no heal, so it uses its action to stabilize Velwin .*2 failed saves.*DC 10/);
  assert.equal(chooseAction(me, view([me, dying, foe], {ai: {stabilize: false}}), 'action').priority, 5);
  assert.equal(stabilizeTarget({...me, options: [sword, word]}, view([me, dying, foe])), null, 'has a heal: it heals instead');
  assert.equal(stabilizeTarget({...me, params: {...me.params, healBelow: 0}}, view([me, dying, foe])), null);
  const stable = {...dying, state: 'stable'};
  assert.equal(stabilizeTarget(me, view([me, stable, foe])), null, 'already stable');
});

test('Priority 4: a creature walks to a dying ally to stabilize it and the check is performed', async () => {
  const guard = creature('a1', 'Guard', 'a', {i: 0, j: 0}, {options: [sword], hp: 30, maxHp: 30});
  const dying = creature('a2', 'Velwin', 'a', {i: 0, j: 4}, {hp: 0, maxHp: 20, state: 'down', deathSaves: true, options: []});
  const foe = creature('b1', 'Foe', 'b', {i: 0, j: 30}, {hp: 100, maxHp: 100, options: []});
  const w = fakeWorld([guard, dying, foe]);
  const {events} = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  assert.ok(w.log.moves.some(m => m[0] === 'a1'), 'moved');
  assert.ok(w.log.performs.some(p => p[0] === 'a1' && p[1] === 'stabilize' && p[2] === 'a2'));
  const ev = events.find(e => e.kind === 'stabilize');
  assert.ok(ev && ev.success);
  assert.match(describe(ev).text, /Guard tries to stabilize Velwin: Wisdom \(Medicine\) 12 vs DC 10, success, now stable/);
});

test('Priority 1: at or below the flee threshold a creature heals itself first, then flees only if still low', async () => {
  const mk = hp => creature('a1', 'Cleric', 'a', {i: 0, j: 0}, {hp, maxHp: 20, options: [{...word, slot: 'bonus', avg: 15}], params: {...pvp, fleeAt: 30}});
  const foe = () => creature('b1', 'Foe', 'b', {i: 0, j: 1}, {hp: 500, maxHp: 500, options: []});
  const run = async (c, rules = {}) => {
    const w = fakeWorld([c, foe()]);
    const {events} = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1, ...rules}), speed: () => 'instant'}).run();
    return {w, events};
  };
  const a = await run(mk(4));
  assert.ok(a.w.log.performs.some(p => p[0] === 'a1' && p[1] === 'hw' && p[2] === 'a1'));
  assert.ok(!a.events.some(e => e.kind === 'fled'), 'healed above the threshold, so it stays');
  assert.ok(a.events.some(e => e.kind === 'heal' && /^Priority 1 \(survive: heal itself before fleeing\)/.test(e.why)));
  const b = await run(mk(4), {aiSelfHealFlee: false});
  assert.ok(b.events.some(e => e.kind === 'fled'), 'switch off: flees at once');
  assert.ok(!b.w.log.performs.some(p => p[1] === 'hw'));
  const weak = creature('a1', 'Cleric', 'a', {i: 0, j: 0}, {hp: 2, maxHp: 20, options: [{...word, avg: 1}], params: {...pvp, fleeAt: 30}});
  const c = await run(weak);
  assert.ok(c.events.some(e => e.kind === 'fled'), 'still low after the heal: flees');
  assert.equal(chooseSelfHeal(mk(4), view([mk(4)]), 'action'), null, 'no action-slot heal');
});

test('Priority 3 and 5 healer positioning: a ranged healer ends its move out of melee when the heal still reaches', () => {
  const grid = openGrid();
  const mkMap = me => {
    const m = new Map();
    for (let j = 0; j <= 4; j++) m.set(`0,${j}`, {cell: {i: 0, j}, cost: j * 5, prev: j ? `0,${j - 1}` : null});
    return m;
  };
  const healer = creature('m', 'Cleric', 'a', {i: 0, j: 0}, {options: [word], speedFt: 30});
  const hurt = creature('h', 'Hurt', 'a', {i: 0, j: 6}, {hp: 3, maxHp: 20, options: []});
  const foe = creature('f', 'Foe', 'b', {i: 0, j: 1}, {hp: 100, maxHp: 100});
  const v = view([healer, hurt, foe], {reachFor: mkMap, grid});
  const p = planMovement(healer, v);
  assert.match(p.why, /healer positioning/);
  assert.equal(p.kind, 'move', 'the enemy is adjacent, so it steps to a cell away from it from which the heal still reaches');
  assert.ok(p.path.at(-1).j >= 3);
  const calm = planMovement(healer, view([healer, hurt, {...foe, cell: {i: 0, j: 30}}], {reachFor: mkMap, grid}));
  assert.equal(calm.kind, 'stay'); assert.match(calm.why, /no enemy is next to it/);
  const off = planMovement(healer, {...v, ai: {healerSafe: false}});
  assert.doesNotMatch(off.why, /healer positioning/);
});

test('the five switches default on, normalize, and show in the Setup rules', () => {
  const d = normalizeSetup({}, []).rules;
  for (const k of ['aiSkipDying', 'aiFinishLow', 'aiStabilize', 'aiSelfHealFlee', 'aiHealerSafe']) assert.equal(d[k], true, k);
  const off = normalizeSetup({rules: {aiSkipDying: false, aiHealerSafe: false}}, []).rules;
  assert.equal(off.aiSkipDying, false); assert.equal(off.aiHealerSafe, false); assert.equal(off.aiStabilize, true);
});
