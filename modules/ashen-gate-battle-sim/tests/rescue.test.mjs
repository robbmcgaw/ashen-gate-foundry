import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseAction, damagePerRound, PRIORITIES} from '../scripts/ai.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {normalizeParams, normalizeSetup, DEFAULT_PARAMS} from '../scripts/plan.mjs';
import {openGrid} from '../scripts/grid.mjs';
import {creature, fakeWorld, setupFor, sword, mend} from './fake-world.mjs';

const word = {...mend, key: 'hw', name: 'Healing Word', slot: 'bonus', leveled: true, avg: 5, range: 60};
const cure = {...mend, key: 'cw', name: 'Cure Wounds', slot: 'action', leveled: true, avg: 9, range: 5};
const bolt = {key: 'bolt', name: 'Fire Bolt', kind: 'damage', slot: 'action', melee: false, range: 120, leveled: false, avg: 6, affordable: true};
const slam = {key: 'slam', name: 'Guiding Bolt', kind: 'damage', slot: 'action', melee: false, range: 120, leveled: true, avg: 20, affordable: true};
const view = (list, extra = {}) => ({cellFt: 5, creatures: list, grid: openGrid(), lastTargets: new Map(), reachFor: () => new Map(), rescueHorizon: 2, ...extra});
const foe = (o = {}) => creature('f', 'Foe', 'b', o.cell ?? {i: 0, j: 3}, {hp: 100, maxHp: 100, ...o});
const downed = (o = {}) => creature('d', 'Velwin', 'a', o.cell ?? {i: 0, j: 2}, {hp: 0, maxHp: 20, state: 'down', deathSaves: true, options: [sword], ...o});

test('the priority list is explicit and shows in the Why text', () => {
  assert.deepEqual(PRIORITIES, ['Survive: heal itself before fleeing', 'Rescue a downed ally', 'Heal an ally below the threshold', 'Stabilize a dying ally', 'Attack or use the best offence']);
  const me = creature('m', 'Cleric', 'a', {i: 0, j: 0}, {options: [word, sword]});
  const rescue = chooseAction(me, view([me, downed(), foe()]), 'bonus');
  assert.equal(rescue.priority, 2);
  assert.match(rescue.why, /^Priority 2 \(rescue a downed ally\): Cleric rescues Velwin \(0 HP, dying\) with Healing Word as a bonus action, keeping the action free\./);
  const attack = chooseAction(me, view([me, foe({cell: {i: 0, j: 1}})]), 'action');
  assert.equal(attack.priority, 5); assert.match(attack.why, /^Priority 5 \(attack or use the best offence\)/);
  const hurt = creature('h', 'Hurt', 'a', {i: 0, j: 1}, {hp: 3, maxHp: 20, options: []});
  const heal = chooseAction(me, view([me, hurt, foe()]), 'bonus');
  assert.equal(heal.priority, 3); assert.match(heal.why, /^Priority 3 \(heal an ally below the threshold\)/);
});

test('a bonus-action heal is always taken for a downed ally in range; out of range or dead or heals off, it is not', () => {
  const me = creature('m', 'Cleric', 'a', {i: 0, j: 0}, {options: [word, sword]});
  assert.equal(chooseAction(me, view([me, downed(), foe()]), 'bonus').targetId, 'd');
  assert.equal(chooseAction(me, view([me, downed({cell: {i: 0, j: 20}}), foe()]), 'bonus'), null, 'more than 60 ft away');
  assert.equal(chooseAction(me, view([me, downed({state: 'dead'}), foe()]), 'bonus'), null);
  assert.equal(chooseAction({...me, params: {...me.params, healBelow: 0}}, view([me, downed(), foe()]), 'bonus'), null, 'heals off in Setup');
  assert.equal(chooseAction(me, view([me, downed({state: 'stable'}), foe()]), 'bonus').priority, 2, 'stable allies are rescued too');
});

test('an action heal on a downed ally beats an attack when its value, counting the ally damage per round, is higher', () => {
  const me = creature('m', 'Cleric', 'a', {i: 0, j: 1}, {options: [cure, {...bolt, avg: 10}]});
  const strong = downed({options: [{...sword, avg: 12, toHit: 10}]});
  const v = view([me, strong, foe({ac: 10})]);
  assert.ok(damagePerRound(strong, v) > 5);
  const pick = chooseAction(me, v, 'action');
  assert.equal(pick.priority, 2); assert.match(pick.why, /restores \d+\.\d plus \d+\.\d damage per round x 2 rounds/);
  const weak = downed({options: []});
  assert.equal(chooseAction(me, view([me, weak, foe({ac: 10})]), 'action').priority, 5, 'a weak ally is not worth the action');
  assert.equal(chooseAction(me, view([me, strong, foe({ac: 10})], {rescueHorizon: 0}), 'action').priority, 5, 'horizon 0 values only the heal');
});

test('bonus then action: the rescue goes first and the action stays free; a leveled bonus spell limits the action to non-leveled options', async () => {
  const cleric = creature('a1', 'Cleric', 'a', {i: 0, j: 0}, {hp: 30, maxHp: 30, options: [word, slam, bolt]});
  const friend = creature('a2', 'Velwin', 'a', {i: 0, j: 2}, {hp: 0, maxHp: 20, state: 'down', deathSaves: true, options: [sword]});
  const enemy = creature('b1', 'Foe', 'b', {i: 0, j: 5}, {hp: 500, maxHp: 500, ac: 5});
  const w = fakeWorld([cleric, friend, enemy]);
  w.perform = async (id, opt, targetId) => { w.log.performs.push([id, opt.key, targetId]); const t = w.log.cs?.get?.(targetId); return {ok: true, type: opt.kind === 'heal' ? 'heal' : 'damage', details: {amount: 5, damage: 6, damageTypes: []}, targetHp: {before: 0, after: 5}}; };
  const { events } = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  const mine = w.log.performs.filter(p => p[0] === 'a1').map(p => p[1]);
  assert.equal(mine[0], 'hw', 'bonus rescue first');
  assert.equal(mine[1], 'bolt', 'then the action, restricted to the cantrip because Healing Word is a level 1 spell');
  assert.ok(!mine.includes('slam'));
  assert.ok(events.some(e => e.kind === 'heal' && /Priority 2 \(rescue a downed ally\)/.test(e.why)));
});

test('a non-spell bonus action does not restrict the action', async () => {
  const second = {...word, key: 'sw', name: 'Second Wind', leveled: false};
  const hero = creature('a1', 'Hero', 'a', {i: 0, j: 0}, {hp: 30, maxHp: 30, options: [second, slam]});
  const friend = creature('a2', 'Velwin', 'a', {i: 0, j: 2}, {hp: 0, maxHp: 20, state: 'down', deathSaves: true, options: []});
  const enemy = creature('b1', 'Foe', 'b', {i: 0, j: 5}, {hp: 500, maxHp: 500, ac: 5});
  const w = fakeWorld([hero, friend, enemy]);
  w.perform = async (id, opt, targetId) => { w.log.performs.push([id, opt.key, targetId]); return {ok: true, type: opt.kind === 'heal' ? 'heal' : 'damage', details: {amount: 5, damage: 6, damageTypes: []}, targetHp: {before: 0, after: 5}}; };
  await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  assert.deepEqual(w.log.performs.filter(p => p[0] === 'a1').map(p => p[1]), ['sw', 'slam']);
});

test('the other order too: a leveled spell as the action leaves no leveled bonus spell', async () => {
  const hero = creature('a1', 'Hero', 'a', {i: 0, j: 0}, {hp: 30, maxHp: 30, params: {target: 'nearest', stance: 'aggressive', spells: 'nova', healBelow: 35, fleeAt: 0, prefer: 'any', attackDowned: 'nothing-else'}, options: [slam, {...word, name: 'Healing Word', avg: 5}]});
  const hurt = creature('a2', 'Hurt', 'a', {i: 0, j: 2}, {hp: 3, maxHp: 20, options: []});
  const enemy = creature('b1', 'Foe', 'b', {i: 0, j: 5}, {hp: 500, maxHp: 500, ac: 5});
  const w = fakeWorld([hero, hurt, enemy]);
  w.perform = async (id, opt, targetId) => { w.log.performs.push([id, opt.key, targetId]); return {ok: true, type: opt.kind === 'heal' ? 'heal' : 'damage', details: {amount: 5, damage: 6, damageTypes: []}, targetHp: {before: 3, after: 8}}; };
  await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  const keys = w.log.performs.filter(p => p[0] === 'a1').map(p => p[1]);
  assert.ok(keys.includes('slam') && !keys.includes('hw'), `a leveled action blocks a leveled bonus spell: ${keys}`);
});

test('attacking downed creatures: Never, Only when nothing else is in reach (default), Always', () => {
  const mk = mode => creature('m', 'Ghoul', 'b', {i: 0, j: 1}, {options: [sword], params: {...DEFAULT_PARAMS, attackDowned: mode}});
  const up = creature('u', 'Up', 'a', {i: 0, j: 0}, {hp: 100, maxHp: 100, ac: 30});
  const dying = creature('d', 'Dying', 'a', {i: 1, j: 1}, {hp: 0, maxHp: 20, state: 'down', ac: 5});
  const far = creature('u', 'Up', 'a', {i: 0, j: 30}, {hp: 100, maxHp: 100});
  const near = list => view(list);
  assert.equal(chooseAction(mk('never'), near([mk('never'), far, dying]), 'action'), null, 'never: nothing else in reach, so no action');
  assert.equal(chooseAction(mk('nothing-else'), near([mk('nothing-else'), far, dying]), 'action').targetId, 'd', 'only target in reach is the dying one');
  assert.equal(chooseAction(mk('nothing-else'), near([mk('nothing-else'), up, dying]), 'action').targetId, 'u', 'a standing enemy in reach comes first');
  assert.match(chooseAction(mk('nothing-else'), near([mk('nothing-else'), far, dying]), 'action').why, /\(dying at 0 HP\)/);
  const always = mk('always');
  assert.equal(chooseAction({...always, params: {...always.params, target: 'lowest-hp'}}, near([always, up, dying]), 'action').targetId, 'd', 'always: a downed creature is an ordinary target');
  assert.equal(chooseAction(mk('never'), near([mk('never'), up, dying]), 'action').targetId, 'u');
});

test('the downed-enemy parameter and the look-ahead rule are validated and default sensibly', () => {
  assert.equal(normalizeParams({}).attackDowned, 'nothing-else');
  assert.equal(normalizeParams({attackDowned: 'x'}).attackDowned, 'nothing-else');
  assert.equal(normalizeParams({attackDowned: 'always'}).attackDowned, 'always');
  assert.equal(normalizeSetup({}, []).rules.rescueHorizon, 2);
  assert.equal(normalizeSetup({rules: {rescueHorizon: 99}}, []).rules.rescueHorizon, 6);
  assert.equal(normalizeSetup({rules: {rescueHorizon: 0}}, []).rules.rescueHorizon, 0);
});
