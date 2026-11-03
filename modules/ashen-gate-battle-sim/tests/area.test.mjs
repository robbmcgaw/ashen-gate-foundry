import test from 'node:test';
import assert from 'node:assert/strict';
import {covers, creaturesIn, placements} from '../scripts/area.mjs';
import {chooseAction, evaluate} from '../scripts/ai.mjs';
import {openGrid} from '../scripts/grid.mjs';
import {creature, breath} from './fake-world.mjs';

const cellsOf = (area, geo, n = 15) => { const out = []; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (covers(area, geo, {i, j})) out.push(`${i},${j}`); return out; };
const O = {i: 0, j: 0};

test('shapes on a 5 ft grid', () => {
  assert.equal(cellsOf({shape: 'sphere', size: 10, origin: 'point'}, {origin: O, aim: {i: 3, j: 3}, cellFt: 5}).length, 13, '10 ft radius circle of cell centres');
  assert.equal(cellsOf({shape: 'cube', size: 15, origin: 'point'}, {origin: O, aim: {i: 4, j: 4}, cellFt: 5}).length, 9);
  assert.equal(cellsOf({shape: 'cube', size: 10, origin: 'point'}, {origin: O, aim: {i: 4, j: 4}, cellFt: 5}).length, 4);
  const cone = cellsOf({shape: 'cone', size: 15, origin: 'self'}, {origin: O, aim: {i: 0, j: 5}, cellFt: 5});
  assert.ok(cone.includes('0,1') && cone.includes('0,3') && !cone.includes('0,4') && !cone.includes('0,0'));
  const wide = cellsOf({shape: 'cone', size: 20, origin: 'self'}, {origin: O, aim: {i: 0, j: 5}, cellFt: 5});
  assert.ok(wide.includes('1,3') && !wide.includes('3,3'), 'narrow cone, 53 degrees');
  const line = cellsOf({shape: 'line', size: 30, width: 5, origin: 'self'}, {origin: O, aim: {i: 0, j: 2}, cellFt: 5});
  assert.deepEqual(line.filter(c => c.startsWith('0,')).length, 6);
  assert.ok(!line.includes('1,3') && !line.includes('0,7'));
  const selfSphere = cellsOf({shape: 'sphere', size: 10, origin: 'self'}, {origin: {i: 2, j: 2}, aim: {i: 9, j: 9}, cellFt: 5});
  assert.ok(selfSphere.includes('2,2') && selfSphere.includes('4,2') && !selfSphere.includes('5,2'));
});

const view = (list, extra = {}) => ({cellFt: 5, creatures: list, grid: openGrid(), lastTargets: new Map(), reachFor: () => new Map(), ...extra});
const foe = (id, i, j, o = {}) => creature(id, id, 'b', {i, j}, {saves: {con: 0}, ...o});

test('creaturesIn finds everyone in a cone, never the caster, and honours walls', () => {
  const me = creature('m', 'Me', 'a', {i: 0, j: 0});
  const list = [me, foe('f1', 0, 2), foe('f2', 1, 3), foe('f3', 5, 5), foe('f4', 0, 9)];
  const ids = creaturesIn({shape: 'cone', size: 30, origin: 'self'}, {origin: {i: 0, j: 0}, aim: {i: 0, j: 4}, cellFt: 5}, list, me).map(c => c.id);
  assert.deepEqual(ids.sort(), ['f1', 'f2']);
  const blocked = creaturesIn({shape: 'cone', size: 30, origin: 'self'}, {origin: {i: 0, j: 0}, aim: {i: 0, j: 4}, cellFt: 5}, list, me, () => false);
  assert.equal(blocked.length, 0);
});

test('area option: best placement hits the most enemies; allies in it count against it unless the rule is off', () => {
  const me = creature('m', 'Me', 'a', {i: 5, j: 0}, {options: [breath]});
  const e1 = foe('e1', 5, 3, {hp: 40, maxHp: 40}), e2 = foe('e2', 5, 5, {hp: 40, maxHp: 40}), e3 = foe('e3', 4, 4, {hp: 40, maxHp: 40});
  const ally = creature('al', 'Ally', 'a', {i: 5, j: 2}, {saves: {con: 0}, hp: 40, maxHp: 40});
  const v = view([me, e1, e2, e3, ally]);
  assert.ok(placements(me, breath, v).length > 0);
  const free = evaluate(me, breath, e2, view([me, e1, e2, e3], {}));
  assert.deepEqual(free.placement.targets.map(t => t.id).sort(), ['e1', 'e2', 'e3']);
  const withAlly = evaluate(me, breath, e2, v);
  const ignore = evaluate(me, breath, e2, view([me, e1, e2, e3, ally], {avoidFriendlyFire: false}));
  assert.ok(ignore.ev > withAlly.ev, 'ignoring allies scores higher');
  assert.ok(ignore.placement.targets.some(t => t.id === 'al'), 'but the ally is still in the area');
  const choice = chooseAction(me, view([me, e1, e2, e3]), 'action');
  assert.deepEqual(choice.targetIds.sort(), ['e1', 'e2', 'e3']);
});

test('an area that would cost more than it gains is not used', () => {
  const me = creature('m', 'Me', 'a', {i: 5, j: 0}, {options: [breath]});
  const e1 = foe('e1', 5, 4, {hp: 40, maxHp: 40});
  const a1 = creature('a1', 'A1', 'a', {i: 5, j: 1}, {saves: {con: 0}, hp: 40, maxHp: 40}), a2 = creature('a2', 'A2', 'a', {i: 5, j: 2}, {saves: {con: 0}, hp: 40, maxHp: 40});
  assert.equal(evaluate(me, breath, e1, view([me, e1, a1, a2])), null);
  assert.ok(evaluate(me, breath, e1, view([me, e1, a1, a2], {avoidFriendlyFire: false})));
});
