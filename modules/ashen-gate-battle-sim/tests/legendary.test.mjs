import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseLegendary, chooseAction} from '../scripts/ai.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {buildOption} from '../scripts/foundry-world.mjs';
import {describeOption} from '../scripts/report-text.mjs';
import {describe} from '../scripts/log.mjs';
import {normalizeSetup} from '../scripts/plan.mjs';
import {openGrid} from '../scripts/grid.mjs';
import {creature, fakeWorld, setupFor, sword} from './fake-world.mjs';

const glaive = {...sword, key: 'glaive', name: 'Glaive Strike', slot: 'legendary', cost: 1, avg: 8, toHit: 10};
const sweep = {...sword, key: 'sweep', name: 'Sweep', slot: 'legendary', cost: 2, avg: 14, toHit: 10};
const bigSword = {...sword, key: 'big', name: 'Greatblade', avg: 20, toHit: 10};
const view = (list, extra = {}) => ({cellFt: 5, creatures: list, grid: openGrid(), lastTargets: new Map(), reachFor: () => new Map(), ...extra});
const boss = (o = {}) => creature('boss', 'Gral', 'b', o.cell ?? {i: 0, j: 1}, {hp: 200, maxHp: 200, options: [bigSword, glaive, sweep], legendary: {max: 3, value: 3}, ...o});
const hero = (o = {}) => creature('h', 'Bran', 'a', o.cell ?? {i: 0, j: 0}, {hp: 100, maxHp: 100, ac: 12, ...o});

test('data: a structured legendary activity becomes a legendary option with its cost; other legendary kinds stay skipped', () => {
  const act = (type, value) => ({id: 'a', type, activation: {type: 'legendary', value}, actionType: 'mwak', labels: {modifier: '+7'}, damage: {parts: [{custom: {enabled: true, formula: '2d8'}}]}, range: {value: 5, units: 'ft'}, getRollData: () => ({})});
  globalThis.Roll = class { constructor(f) { this.f = f; } evaluateSync({maximize}) { return {total: maximize ? 16 : 2}; } };
  const item = {id: 'i', name: 'Glaive Strike', type: 'feat', system: {}};
  const o = buildOption({getRollData: () => ({})}, item, act('attack', 2)).option;
  assert.equal(o.slot, 'legendary'); assert.equal(o.cost, 2);
  assert.equal(buildOption({getRollData: () => ({})}, item, act('attack', undefined)).option.cost, 1);
  assert.match(buildOption({getRollData: () => ({})}, item, act('utility', 1)).skip, /Utility activities/);
  assert.match(describeOption(o), /legendary action, cost 2/);
});

test('the AI uses a legendary option only within its points and only when worth the Setup percentage of a normal action', () => {
  const me = boss();
  const v = view([me, hero()]);
  const pick = chooseLegendary(me, v, {minPct: 30});
  assert.ok(pick && pick.option.slot === 'legendary');
  assert.equal(pick.legendary.max, 3);
  assert.match(pick.why, /^Legendary action \(\d of 3 points left after this\): /);
  assert.equal(chooseLegendary(me, v, {minPct: 95}), null, 'a normal action is worth much more than either option');
  assert.ok(chooseLegendary(me, v, {minPct: 95, leftover: true}), 'leftover points are used at the end of the round');
  assert.equal(chooseLegendary({...me, legendary: {max: 3, value: 0}}, v, {minPct: 0}), null, 'no points, no action');
  const one = chooseLegendary({...me, legendary: {max: 3, value: 1}}, v, {minPct: 0});
  assert.equal(one.option.key, 'glaive', 'the 2-point option does not fit in 1 point');
  const two = chooseLegendary({...me, legendary: {max: 3, value: 2}}, v, {minPct: 0});
  assert.equal(two.option.key, 'sweep', 'the best option that fits');
  assert.equal(chooseAction(me, v, 'action').option.key, 'big', 'legendary options never leak into the normal action');
});

const run = async (list, rules = {}, opts = {}) => { const w = fakeWorld(list, {rolls: Array(200).fill(15), ...opts}); const r = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 2, ...rules}, {surprised: opts.surprised ?? []}), speed: () => 'instant'}).run(); return {...r, w}; };
const legendaryUses = (w, id = 'boss') => w.log.performs.filter(p => p[0] === id && ['glaive', 'sweep'].includes(p[1]));

test('legendary actions come after an enemy turn: not after the creature\'s own turn, one option per window, points refill at its own turn', async () => {
  const b = boss({cell: {i: 0, j: 1}}), p1 = hero({id: 'h1'}), p2 = creature('h2', 'Mira', 'a', {i: 1, j: 1}, {hp: 100, maxHp: 100, ac: 12});
  const { w, events } = await run([b, p1, p2], {legendaryMinPct: 0});
  assert.ok(legendaryUses(w).length >= 2, 'used in more than one window');
  const timeline = w.log.performs.map(p => `${p[0]}:${p[1]}`);
  // turn order is by id: boss, h, h2. The boss acts, then h and h2 each act, with a legendary window after each of their turns.
  assert.ok(timeline.indexOf('boss:big') < timeline.indexOf('boss:glaive') || timeline.indexOf('boss:big') < timeline.indexOf('boss:sweep'), 'its own normal action first, then legendary actions after others');
  assert.ok(events.every(e => !(e.legendary && e.actor.id === 'boss' && events[events.indexOf(e) - 1]?.kind === 'turn' && events[events.indexOf(e) - 1].actor.id === 'boss')), 'never straight after its own turn start');
  const lines = events.filter(e => e.legendary).map(e => describe(e).text);
  assert.ok(lines.length && lines.every(t => /^Legendary action \(\d of 3 points left\): Gral /.test(t)));
  assert.ok(events.filter(e => e.legendary).every(e => e.why.includes('Legendary action') ));
  // per window one option: after one enemy turn there is never more than one legendary use by the same creature in a row
  const seq = events.filter(e => e.kind === 'turn' || e.legendary).map(e => (e.kind === 'turn' ? `T${e.actor.id}` : 'L'));
  assert.ok(!seq.join(',').includes('L,L'), 'one at a time after a given turn');
  // points: 3 per round, spent 1 (glaive) or 2 (sweep) at a time; the boss's own turn refills them
  const used = [];
  let count = 0;
  for (const e of events) { if (e.kind === 'turn' && e.actor.id === 'boss') { used.push(count); count = 0; } if (e.legendary) count += e.legendary.cost; }
  assert.ok(used.every(n => n <= 3), `never more than 3 points between its turns: ${used}`);
});

test('no legendary action when the creature is incapacitated or down; surprise does not restrict them (it is only disadvantage on initiative)', async () => {
  const stunned = boss({statuses: ['stunned']});
  assert.equal(legendaryUses((await run([stunned, hero({id: 'h1'})], {legendaryMinPct: 0})).w).length, 0);
  const downed = boss({hp: 0, state: 'down'});
  assert.equal(legendaryUses((await run([downed, hero({id: 'h1'}), creature('x', 'X', 'b', {i: 5, j: 5}, {hp: 100, maxHp: 100})], {legendaryMinPct: 0})).w).length, 0);
  // Surprise (the per-side Surprised setting) only affects initiative: a legendary creature may still act after an enemy's turn.
  const first = creature('a0', 'Scout', 'a', {i: 0, j: 0}, {hp: 100, maxHp: 100, ac: 12});
  const b = boss({cell: {i: 0, j: 1}});
  const { events } = await run([first, b], {legendaryMinPct: 0, roundCap: 1}, {surprised: ['b']});
  assert.ok(events.some(e => e.legendary), 'a surprised legendary creature still uses legendary actions');
});

test('a window opens after every other creature\'s turn, allies included, and never after the creature\'s own; one option per window', async () => {
  const scout = creature('a0', 'Scout', 'a', {i: 0, j: 0}, {hp: 100, maxHp: 100, ac: 12, options: []});
  const b = boss({id: 'b1'});
  const cultist = creature('c9', 'Cultist', 'b', {i: 3, j: 3}, {hp: 100, maxHp: 100, options: []});
  const { events } = await run([scout, b, cultist], {legendaryMinPct: 0, roundCap: 1});
  const turnIdx = id => events.findIndex(e => e.kind === 'turn' && e.actor.id === id);
  const uses = events.map((e, i) => ({e, i})).filter(x => x.e.legendary);
  assert.equal(uses.length, 2, 'one after the scout (enemy) and one after the cultist (ally); none after its own turn');
  assert.ok(uses[0].i > turnIdx('a0') && uses[0].i < turnIdx('b1'), 'after the scout\'s turn');
  assert.ok(uses[1].i > turnIdx('c9'), 'after the ally\'s turn');
  assert.ok(uses.every(x => x.e.actor.id === 'b1'));
  assert.ok(!events.slice(turnIdx('b1'), turnIdx('c9')).some(e => e.legendary), 'never between its own turn and the next creature\'s turn');
});

test('the percentage still gates a window, and the last window of the round uses leftovers', async () => {
  const scout = creature('a0', 'Scout', 'a', {i: 0, j: 0}, {hp: 100, maxHp: 100, ac: 12, options: []});
  const b = boss({id: 'b1'});
  const cultist = creature('c9', 'Cultist', 'b', {i: 3, j: 3}, {hp: 100, maxHp: 100, options: []});
  const { events } = await run([scout, b, cultist], {legendaryMinPct: 100, roundCap: 1});
  const cult = events.findIndex(e => e.kind === 'turn' && e.actor.id === 'c9');
  const uses = events.map((e, i) => ({e, i})).filter(x => x.e.legendary);
  assert.equal(uses.length, 1, 'refused after the scout (worth under 100%), used in the last window of the round');
  assert.ok(uses[0].i > cult);
});

test('the Setup percentage is validated and the legendary rule defaults to 50', () => {
  assert.equal(normalizeSetup({}, []).rules.legendaryMinPct, 50);
  assert.equal(normalizeSetup({rules: {legendaryMinPct: 200}}, []).rules.legendaryMinPct, 100);
  assert.equal(normalizeSetup({rules: {legendaryMinPct: 0}}, []).rules.legendaryMinPct, 0);
});
