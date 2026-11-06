// 0.11.2: the AI and area search were made faster without changing a single decision. These fights are fixed by a seeded
// d20, and the hash of each event log was taken from 0.11.0, so any change in what a creature chooses, or in what the log says, fails here.
// Mocked world: proves the engine's choices, not the live Foundry UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createEngine} from '../scripts/engine.mjs';
import {openGrid} from '../scripts/grid.mjs';
import {creature, fakeWorld, setupFor, sword, bow, claw, bite, breath, mend, multi} from './fake-world.mjs';

const rng = seed => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; };
const spear = {...sword, key: 'spear', name: 'Spear', avg: 6};
const sling = {...bow, key: 'sling', name: 'Sling', range: 30, avg: 3};
function fight(seed, {n = 6, hp = 30, options, gap = 12, obstacles = []} = {}) {
  const r = rng(seed), list = [];
  for (const side of ['a', 'b']) for (let k = 0; k < n; k++) {
    list.push(creature(`${side}${String(k).padStart(2, '0')}`, `${side}${k}`, side, {i: 2 + k * 2, j: side === 'a' ? 2 : 2 + gap}, {hp, maxHp: hp, ac: 12 + Math.floor(r() * 4), options, saves: {con: 2, dex: 1}, ...(k === 0 ? {w: 2, h: 2} : {})}));
  }
  return {list, rolls: Array.from({length: 3000}, () => 1 + Math.floor(r() * 20)), obstacles};
}
async function hashOf(spec, rules = {}) {
  const {list, rolls, obstacles} = spec;
  const {events, result} = await createEngine({world: fakeWorld(list, {rolls, grid: openGrid(), obstacles}), setup: setupFor(['a', 'b'], {roundCap: 12, ...rules}), speed: () => 'instant'}).run();
  return {hash: createHash('sha256').update(JSON.stringify([events, result])).digest('hex').slice(0, 16), events: events.length};
}

const CASES = [
  ['ranged and area options, closing from afar', () => fight(1, {options: [sword, bow, breath, mend, spear, sling], gap: 20}), '3ef30ab4fc5e5e9f'],
  ['melee and multiattack, close quarters', () => fight(2, {options: [sword, claw, bite, multi, spear], gap: 6}), 'ef4f2cbcd6f3c834'],
  ['mixed, with a wall of obstacles to path around', () => fight(3, {options: [sword, bite, multi, breath, bow], gap: 14, obstacles: Array.from({length: 9}, (_, k) => ({i: 3 + k, j: 9}))}), '92fae2da5bfe3baa'],
];
for (const [name, build, gold] of CASES) {
  test(`seeded fight, same log as 0.11.0: ${name}`, async () => {
    const got = await hashOf(build());
    assert.ok(got.events > 50, 'the fight ran');
    assert.equal(got.hash, gold);
  });
}
