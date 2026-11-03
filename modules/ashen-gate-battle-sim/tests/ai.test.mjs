import test from 'node:test';
import assert from 'node:assert/strict';
import {pickTarget, planMovement, chooseAction, expectedDamage, provokedAttacks, shouldFlee} from '../scripts/ai.mjs';
import {reachable, pathTo, openGrid, gapFt} from '../scripts/grid.mjs';
import {creature, sword, bow} from './fake-world.mjs';

function view(list, grid = openGrid()) {
  return {cellFt: 5, creatures: list, grid, lastTargets: new Map(), reachFor: (me, maxFt) => {
    const taken = new Map();
    for (const c of list) if (c.id !== me.id) taken.set(`${c.cell.i},${c.cell.j}`, c.side === me.side ? 'ally' : 'enemy');
    return reachable(me.cell, {maxFt, cellFt: 5}, {inBounds: grid.inBounds, blocked: grid.blocked, blockedBy: c => taken.get(`${c.i},${c.j}`) ?? null});
  }};
}
test('expected damage explains itself', () => {
  const ev = expectedDamage(sword, {ac: 14});
  assert.equal(Math.round(ev.ev * 100) / 100, 2.75);
  assert.match(ev.why, /55% to hit AC 14/);
});
test('target priorities: nearest, lowest HP, lowest AC; ties by distance then id', () => {
  const me = creature('m', 'Me', 'a', {i: 0, j: 0});
  const near = creature('n', 'Near', 'b', {i: 0, j: 2}, {hp: 9, ac: 15});
  const weak = creature('w', 'Weak', 'b', {i: 0, j: 6}, {hp: 2, ac: 15});
  const soft = creature('s', 'Soft', 'b', {i: 0, j: 8}, {hp: 9, ac: 8});
  const v = view([me, near, weak, soft]);
  const pick = t => pickTarget({...me, params: {...me.params, target: t}}, [near, weak, soft], v);
  assert.equal(pick('nearest').target.id, 'n');
  assert.equal(pick('lowest-hp').target.id, 'w');
  assert.equal(pick('lowest-ac').target.id, 's');
  assert.match(pick('lowest-hp').why, /Me targets Weak: lowest HP \(2 HP\)/);
});
test('movement: walks to the nearest cell in reach; Dashes when it cannot get there', () => {
  const me = creature('m', 'Me', 'a', {i: 5, j: 0});
  const foe = creature('f', 'Foe', 'b', {i: 5, j: 5});
  const p = planMovement(me, view([me, foe]));
  assert.equal(p.kind, 'move'); assert.equal(p.dash, false); assert.equal(p.path.length, 4);
  const far = creature('f2', 'Far', 'b', {i: 5, j: 15});
  const d = planMovement(me, view([me, far]));
  assert.equal(d.dash, true); assert.match(d.why, /Dash/);
  const adj = creature('f3', 'Adj', 'b', {i: 5, j: 1});
  assert.equal(planMovement(me, view([me, adj])).kind, 'stay');
});
test('walls are respected by the path search', () => {
  const g = openGrid({vWalls: new Set([3])});
  const me = creature('m', 'Me', 'a', {i: 5, j: 0}); const foe = creature('f', 'Foe', 'b', {i: 5, j: 8});
  const p = planMovement(me, view([me, foe], g));
  assert.equal(p.kind, 'move');
  assert.ok(p.path.every(c => c.j < 4), 'it cannot get through the wall within its speed');
});
test('spell policy: conserve keeps a leveled spell back unless it is much better', () => {
  const big = {key: 'ball', name: 'Fire Bolt 3', kind: 'damage', slot: 'action', melee: false, range: 120, leveled: true, avg: 28, affordable: true};
  const me = creature('m', 'Me', 'a', {i: 0, j: 0}, {options: [sword, big]});
  const foe = creature('f', 'Foe', 'b', {i: 0, j: 1}, {ac: 12});
  assert.equal(chooseAction(me, view([me, foe]), 'action').option.key, 'ball', 'much better, so used');
  const small = {...big, avg: 4};
  const me2 = {...me, options: [sword, small]};
  assert.equal(chooseAction(me2, view([me2, foe]), 'action').option.key, 'sword');
  const nova = {...me, options: [sword, {...big, avg: 4}], params: {...me.params, spells: 'nova'}};
  assert.ok(chooseAction(nova, view([nova, foe]), 'action'));
  const never = {...me, params: {...me.params, spells: 'never'}};
  assert.equal(chooseAction(never, view([never, foe]), 'action').option.key, 'sword');
});
test('prefer ranged picks the bow even when the sword does more', () => {
  const me = creature('m', 'Me', 'a', {i: 0, j: 0}, {options: [sword, bow], params: {target: 'nearest', stance: 'aggressive', spells: 'conserve', healBelow: 0, fleeAt: 0, prefer: 'ranged'}});
  const foe = creature('f', 'Foe', 'b', {i: 0, j: 1});
  assert.equal(chooseAction(me, view([me, foe]), 'action').option.key, 'bow');
});
test('flee threshold and opportunity attacks', () => {
  const me = creature('m', 'Me', 'a', {i: 0, j: 0}, {hp: 2, maxHp: 10, params: {target: 'nearest', stance: 'aggressive', spells: 'conserve', healBelow: 0, fleeAt: 25, prefer: 'any'}});
  const foe = creature('f', 'Foe', 'b', {i: 0, j: 1});
  assert.equal(shouldFlee(me, view([me, foe])), true);
  const mover = creature('x', 'Mover', 'a', {i: 0, j: 0});
  const out = provokedAttacks(mover, [{i: 0, j: -1}, {i: 0, j: -2}], view([mover, foe]));
  assert.deepEqual(out, [{step: 0, attackerId: 'f'}]);
  assert.deepEqual(provokedAttacks(mover, [{i: 0, j: -1}], view([mover, foe]), new Set(['f'])), []);
});
