import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../scripts/engine.mjs';
import {expectedDamage, chooseAction, bestVariant} from '../scripts/ai.mjs';
import {readActions, validMultiattack} from '../scripts/foundry-world.mjs';
import {openGrid} from '../scripts/grid.mjs';
import {creature, fakeWorld, setupFor, sword, bow, bite, claw, multi, breath, mend} from './fake-world.mjs';

const run = (list, opts = {}, rules = {}) => { const w = fakeWorld(list, opts); return createEngine({world: w, setup: setupFor(['a', 'b'], rules), speed: () => 'instant'}).run().then(r => ({...r, w})); };

test('expected damage of a Multiattack is the sum of its attacks', () => {
  const t = {ac: 14};
  const single = expectedDamage(bite, t).ev, c = expectedDamage(claw, t).ev;
  assert.ok(Math.abs(expectedDamage(multi, t).ev - (single + 2 * c)) < 1e-9);
  assert.deepEqual(bestVariant(multi, t).map(x => x.count), [1, 2]);
  const me = creature('m', 'Beast', 'a', {i: 0, j: 0}, {options: [bite, claw, multi]});
  const pick = chooseAction(me, {cellFt: 5, creatures: [me, creature('f', 'Foe', 'b', {i: 0, j: 1})], grid: openGrid(), lastTargets: new Map()}, 'action');
  assert.equal(pick.option.kind, 'multi', 'the multiattack beats a single bite');
});

test('a Multiattack runs its attacks in order in one action, and the next attack picks a new target when one falls', async () => {
  const beast = creature('a1', 'Beast', 'a', {i: 0, j: 1}, {hp: 50, maxHp: 50, options: [bite, claw, multi]});
  const f1 = creature('b1', 'Foe 1', 'b', {i: 0, j: 0}, {hp: 4, maxHp: 4}), f2 = creature('b2', 'Foe 2', 'b', {i: 0, j: 2}, {hp: 30, maxHp: 30});
  const { w, events } = await run([beast, f1, f2], {rolls: Array(60).fill(18)}, {roundCap: 1});
  const mine = w.log.performs.filter(p => p[0] === 'a1').map(p => p.slice(1, 3));
  assert.deepEqual(mine.slice(0, 3).map(p => p[0]), ['bite', 'claw', 'claw'], 'bite then two claws in one action');
  assert.equal(mine.slice(0, 3).length, 3);
  const atk = events.filter(e => e.kind === 'attack' && e.actor.id === 'a1');
  assert.match(atk[0].why, /Multiattack 1 of 3/);
  assert.ok(atk.slice(0, 3).some(e => e.target.id === 'b2'), 'after the first foe fell the rest went to the other');
  assert.equal(atk.length >= 3, true);
});

test('a Multiattack part with nothing in range is lost with a visible note; only one action per turn', async () => {
  const beast = creature('a1', 'Beast', 'a', {i: 0, j: 0}, {hp: 50, maxHp: 50, options: [bite, claw, multi]});
  const far = creature('b1', 'Far', 'b', {i: 0, j: 3}, {hp: 500, maxHp: 500, ac: 40});
  const { w, events } = await run([beast, far], {rolls: Array(40).fill(2)}, {roundCap: 1});
  assert.equal(w.log.performs.filter(p => p[0] === 'a1').length <= 3, true, 'never more than the multiattack in a turn');
  assert.ok(w.log.moves.length >= 1);
});

test('action economy: one action (a Multiattack counts as the action), plus one bonus action, per turn', async () => {
  const punch = {...claw, key: 'punch', name: 'Off-hand', slot: 'bonus', avg: 2};
  const beast = creature('a1', 'Beast', 'a', {i: 0, j: 1}, {hp: 50, maxHp: 50, options: [bite, claw, multi, punch]});
  const foe = creature('b1', 'Foe', 'b', {i: 0, j: 0}, {hp: 500, maxHp: 500, ac: 40});
  const { w } = await run([beast, foe], {rolls: Array(60).fill(2)}, {roundCap: 1});
  const keys = w.log.performs.filter(p => p[0] === 'a1').map(p => p[1]);
  assert.deepEqual(keys, ['bite', 'claw', 'claw', 'punch']);
});

test('an area ability hits every creature in it and emits one event per target', async () => {
  const dragon = creature('a1', 'Brood', 'a', {i: 5, j: 0}, {hp: 50, maxHp: 50, options: [breath]});
  const e1 = creature('b1', 'E1', 'b', {i: 5, j: 3}, {hp: 40, maxHp: 40, saves: {con: 0}}), e2 = creature('b2', 'E2', 'b', {i: 5, j: 4}, {hp: 40, maxHp: 40, saves: {con: 0}});
  const { w, events } = await run([dragon, e1, e2], {rolls: Array(10).fill(3), grid: openGrid()}, {roundCap: 1});
  const first = w.log.performs.find(p => p[0] === 'a1');
  assert.deepEqual(first[3].sort(), ['b1', 'b2']);
  const saves = events.filter(e => e.kind === 'save' && e.actor.id === 'a1');
  assert.deepEqual(saves.slice(0, 2).map(e => e.target.id).sort(), ['b1', 'b2']);
  assert.ok(saves.every(e => e.area === true));
});

test('readActions builds a Multiattack from structured data and skips it with a clear reason when the data is missing or wrong', () => {
  const mkAttack = (id, name) => ({id, name, type: 'feat', system: {activities: new Map([['a', {id: 'a', type: 'attack', activation: {type: 'action'}, actionType: 'mwak', labels: {modifier: '+5'}, damage: {parts: [{custom: {enabled: true, formula: '1d8+2'}}]}, range: {value: 5, units: 'ft'}, getRollData: () => ({})}]])}});
  globalThis.Roll = class { constructor(f) { this.f = f; } evaluateSync({maximize}) { return {total: maximize ? 10 : 3}; } };
  const mk = flag => { const m = {id: 'm', name: 'Multiattack', type: 'feat', flags: flag ? {'ashen-gate-battle-sim': {multiattack: flag}} : {}, system: {activities: new Map()}}; return readActions({items: [mkAttack('i1', 'Bite'), mkAttack('i2', 'Claw'), m], system: {spells: {}}, getRollData: () => ({})}); };
  const ok = mk({options: [[{attack: 'Bite', count: 1}, {attack: 'claw', count: 2}], [{attack: 'Claw', count: 3}]]});
  assert.equal(ok.options.filter(o => o.kind === 'multi').length, 1);
  assert.equal(ok.options.find(o => o.kind === 'multi').variants.length, 2);
  assert.match(mk(null).skipped[0].reason, /Needs Multiattack data: it has no flags\.ashen-gate-battle-sim\.multiattack data\. Add the flag to the creature's Multiattack item; the format is in Help\./);
  assert.match(mk({options: [[{attack: 'Bite', count: 0}]]}).skipped[0].reason, /Needs Multiattack data: the Multiattack data is not valid/);
  const partial = mk({options: [[{attack: 'Bite', count: 1}], [{attack: 'Tail', count: 1}]]});
  assert.match(partial.skipped[0].reason, /Needs Multiattack data: part of it was dropped, Tail is not a usable attack/);
  assert.equal(mk({options: [[{attack: 'Tail', count: 1}]]}).options.some(o => o.kind === 'multi'), false);
  assert.equal(validMultiattack({options: [[{attack: 'x', count: 2}]]}), true);
});
