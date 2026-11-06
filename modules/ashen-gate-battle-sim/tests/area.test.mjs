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

// 0.11.2: the placement search sets an area up once instead of per cell. The answers must be what the per-cell tests gave.
const refPt = (cell, cellFt) => ({x: cell.j * cellFt, y: cell.i * cellFt});
function refCovers(area, {origin, aim, cellFt = 5}, cell) {
  const size = area.size ?? 0, EPS = 1e-6, CONE_COS = Math.cos((53 / 2) * Math.PI / 180);
  const p = refPt(cell, cellFt), o = refPt(origin, cellFt), a = refPt(aim, cellFt);
  const center = area.origin === 'self' ? o : a;
  switch (area.shape) {
    case 'sphere': case 'radius': case 'cylinder': return Math.hypot(p.x - center.x, p.y - center.y) <= size + EPS;
    case 'cube': case 'square': {
      const n = Math.max(1, Math.round(size / cellFt));
      const range = (c, d) => (d === 0 ? [Math.round(c) - Math.floor((n - 1) / 2), Math.round(c) + Math.ceil((n - 1) / 2)] : d > 0 ? [Math.round(c) + 1, Math.round(c) + n] : [Math.round(c) - n, Math.round(c) - 1]);
      const [ci, cj] = area.origin === 'self' ? [origin, origin] : [aim, aim];
      const di = area.origin === 'self' ? Math.sign(aim.i - origin.i) : 0, dj = area.origin === 'self' ? Math.sign(aim.j - origin.j) : 0;
      const [i0, i1] = range(ci.i, di), [j0, j1] = range(cj.j, dj);
      return cell.i >= i0 && cell.i <= i1 && cell.j >= j0 && cell.j <= j1;
    }
    case 'cone': {
      const d = {x: a.x - o.x, y: a.y - o.y}, v = {x: p.x - o.x, y: p.y - o.y};
      const dl = Math.hypot(d.x, d.y), vl = Math.hypot(v.x, v.y);
      if (!dl || !vl || vl > size + EPS) return false;
      return (d.x * v.x + d.y * v.y) / (dl * vl) >= CONE_COS - EPS;
    }
    case 'line': {
      const d = {x: a.x - o.x, y: a.y - o.y}, v = {x: p.x - o.x, y: p.y - o.y};
      const dl = Math.hypot(d.x, d.y);
      if (!dl) return false;
      const t = (d.x * v.x + d.y * v.y) / dl, perp = Math.abs(d.x * v.y - d.y * v.x) / dl;
      return t > EPS && t <= size + EPS && perp <= (area.width || cellFt) / 2 + EPS;
    }
    default: return false;
  }
}

test('covers and creaturesIn give the same cells and creatures, in the same order, as the per-cell tests', () => {
  const areas = [
    {shape: 'sphere', size: 20, origin: 'point'}, {shape: 'radius', size: 15, origin: 'self'}, {shape: 'cylinder', size: 10, origin: 'point'},
    {shape: 'cube', size: 15, origin: 'self'}, {shape: 'square', size: 10, origin: 'point'}, {shape: 'cube', size: 5, origin: 'self'},
    {shape: 'cone', size: 30, width: 5, origin: 'self'}, {shape: 'line', size: 40, width: 10, origin: 'self'}, {shape: 'line', size: 40, origin: 'self'}, {shape: 'wedge', size: 10, origin: 'self'}
  ];
  const aims = [{i: 0, j: 0}, {i: 0, j: 4}, {i: -3, j: 2}, {i: 3, j: -3}, {i: 5, j: 5}];
  for (const area of areas) for (const aim of aims) for (const origin of [{i: 0, j: 0}, {i: 1.5, j: 0.5}]) for (const cellFt of [5, 10]) {
    const geo = {origin, aim, cellFt};
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) assert.equal(covers(area, geo, {i, j}), refCovers(area, geo, {i, j}), `${area.shape} ${i},${j}`);
  }
  // Large creatures: the first covered footprint cell is the one passed to the line-of-sight test, rows then columns.
  const me = creature('me', 'Me', 'a', {i: 0, j: 0});
  const crowd = [me, creature('big', 'Big', 'b', {i: 1, j: 2}, {w: 3, h: 2}), creature('s1', 'S1', 'b', {i: 0, j: 3}), creature('dead', 'D', 'b', {i: 0, j: 2}, {state: 'dead'}), creature('s2', 'S2', 'a', {i: -1, j: 2}), creature('far', 'F', 'b', {i: 9, j: 9})];
  for (const area of areas) for (const aim of aims) {
    const geo = {origin: {i: 0, j: 0}, aim, cellFt: 5}, seen = [], ref = [];
    const got = creaturesIn(area, geo, crowd, me, (from, cell) => { seen.push(`${from.i},${from.j}>${cell.i},${cell.j}`); return cell.j !== 3; });
    for (const c of crowd) {
      if (c.id === me.id || c.state === 'dead' || c.state === 'fled') continue;
      let hit = null;
      for (let di = 0; di < (c.h ?? 1) && !hit; di++) for (let dj = 0; dj < (c.w ?? 1) && !hit; dj++) if (refCovers(area, geo, {i: c.cell.i + di, j: c.cell.j + dj})) hit = {i: c.cell.i + di, j: c.cell.j + dj};
      if (hit) { const from = area.origin === 'self' ? geo.origin : geo.aim; ref.push(`${from.i},${from.j}>${hit.i},${hit.j}`); }
    }
    assert.deepEqual(seen, ref, `${area.shape} line-of-sight calls`);
    assert.ok(got.every(c => c.id !== 'dead'));
  }
});
