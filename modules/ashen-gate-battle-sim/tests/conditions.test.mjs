import test from 'node:test';
import assert from 'node:assert/strict';
import {mkScene, atk} from './fx-world.mjs';
import {attackMods, autoFailSave} from '../scripts/effects.mjs';
import {expectedDamage, evaluate} from '../scripts/ai.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {openGrid} from '../scripts/grid.mjs';
import {creature, fakeWorld, setupFor, sword} from './fake-world.mjs';

const cfg = calls => calls.find(c => c[0] === 'rollAttack')[1];
const dmg = calls => calls.find(c => c[0] === 'rollDamage')[1];

test('2024 matrix: advantage against, disadvantage on own attacks, prone by distance, grappler exception, frightened line of sight', () => {
  const m = (a, t, o = {}) => attackMods({attacker: {id: 'a', statuses: [], conds: [], ...a}, target: {id: 't', statuses: [], conds: [], ...t}, distFt: 5, ...o});
  for (const s of ['blinded', 'restrained', 'paralyzed', 'stunned', 'unconscious', 'petrified']) assert.equal(m({}, {statuses: [s]}).adv, true, s);
  for (const s of ['blinded', 'poisoned', 'restrained', 'prone']) assert.equal(m({statuses: [s]}, {}).dis, true, s);
  assert.equal(m({}, {statuses: ['prone']}).adv, true, 'prone target, within 5 ft');
  assert.equal(m({}, {statuses: ['prone']}, {distFt: 30, ranged: true}).dis, true, 'prone target, ranged');
  assert.equal(m({}, {statuses: ['prone']}, {distFt: 10}).dis, true, 'prone target out of melee reach');
  assert.equal(m({statuses: ['poisoned']}, {statuses: ['blinded']}).flat, true, 'both cancel');
  assert.equal(m({statuses: ['grappled'], conds: [{status: 'grappled', sourceId: 'x'}]}, {}).dis, true, 'grappled, target is not the grappler');
  assert.equal(m({statuses: ['grappled'], conds: [{status: 'grappled', sourceId: 't'}]}, {}).dis, false, 'attacking its grappler');
  const f = {statuses: ['frightened'], conds: [{status: 'frightened', sourceId: 'x'}]};
  assert.equal(m(f, {}, {sees: () => true}).dis, true); assert.equal(m(f, {}, {sees: () => false}).dis, false);
  assert.equal(m({}, {statuses: ['paralyzed']}).autoCrit, true); assert.equal(m({}, {statuses: ['paralyzed']}, {distFt: 10}).autoCrit, false);
  assert.equal(m({}, {statuses: ['stunned']}).autoCrit, false, 'only paralyzed and unconscious');
  assert.equal(autoFailSave({statuses: ['stunned']}, 'str'), 'stunned'); assert.equal(autoFailSave({statuses: ['restrained']}, 'dex'), null, 'dnd5e gives restrained its own Dex disadvantage');
});

test('the attack roll gets advantage or disadvantage from the conditions, and a hit within 5 ft on a paralyzed target is critical', async () => {
  const para = mkScene({targetStatuses: ['paralyzed']});
  const r = await para.world.perform('att', atk('i1', 'a1'), 'vic');
  assert.deepEqual(cfg(para.calls).rolls, [{options: {advantage: true}}]);
  assert.equal(r.details.crit, true); assert.equal(r.details.autoCrit, true); assert.equal(dmg(para.calls).isCritical, true); assert.equal(r.details.roll, 'advantage');
  const poisoned = mkScene({attackerStatuses: ['poisoned']});
  await poisoned.world.perform('att', atk('i1', 'a1'), 'vic');
  assert.deepEqual(cfg(poisoned.calls).rolls, [{options: {disadvantage: true}}]);
  const both = mkScene({attackerStatuses: ['poisoned'], targetStatuses: ['blinded']});
  await both.world.perform('att', atk('i1', 'a1'), 'vic');
  assert.equal(cfg(both.calls).rolls, undefined, 'advantage and disadvantage cancel');
  const far = mkScene({targetStatuses: ['paralyzed'], gapCells: 3});
  const f = await far.world.perform('att', atk('i1', 'a1'), 'vic');
  assert.equal(f.details.crit, false, 'not within 5 ft');
  const miss = mkScene({targetStatuses: ['paralyzed'], attackTotal: 1});
  assert.equal((await miss.world.perform('att', atk('i1', 'a1'), 'vic')).details.hit, false);
});

test('paralyzed, stunned, unconscious and petrified creatures fail Strength and Dexterity saves automatically, without a roll', async () => {
  const s = mkScene({targetStatuses: ['paralyzed'], saveTotal: 30});
  const r = await s.world.perform('att', atk('i2', 's1', 'save'), 'vic');
  assert.equal(r.entries[0].details.success, false); assert.equal(r.entries[0].details.auto, 'paralyzed');
  assert.ok(!s.calls.some(c => c[0] === 'save'), 'no roll was made');
  const rider = mkScene({targetStatuses: ['stunned'], riderSaveTotal: 30});
  const a = await rider.world.perform('att', atk('i3', 'a3'), 'vic');
  assert.equal(a.riders[0].success, false); assert.equal(a.riders[0].auto, 'stunned');
});

test('the AI counts advantage, disadvantage and automatic failure in its odds', () => {
  const me = creature('m', 'Wolf', 'a', {i: 0, j: 0}, {options: [{...sword, toHit: 4, avg: 10}]});
  const tgt = creature('t', 'Elk', 'b', {i: 0, j: 1}, {ac: 14});
  const v = c => ({cellFt: 5, creatures: [me, c], grid: openGrid(), lastTargets: new Map(), reachFor: () => new Map()});
  const base = expectedDamage(sword, tgt, {me, view: v(tgt)}).ev;
  const para = {...tgt, statuses: ['paralyzed']};
  assert.ok(expectedDamage(sword, para, {me, view: v(para)}).ev > base);
  assert.match(expectedDamage(sword, para, {me, view: v(para)}).why, /with advantage/);
  const sick = {...me, statuses: ['poisoned']};
  assert.match(expectedDamage(sword, tgt, {me: sick, view: v(tgt)}).why, /with disadvantage/);
  const dex = {key: 's', kind: 'save', avg: 10, saveDc: 15, saveAbility: 'dex', onSave: 'half'};
  assert.match(expectedDamage(dex, para, {me, view: v(para)}).why, /automatic failure \(paralyzed\)/);
});

test('a prone creature with speed stands up first, spending half its speed; at Speed 0 it stays down', async () => {
  const a = creature('a1', 'Wolf', 'a', {i: 0, j: 0}, {statuses: ['prone'], speedFt: 30});
  const b = creature('b1', 'Elk', 'b', {i: 0, j: 10}, {hp: 500, maxHp: 500});
  const w = fakeWorld([a, b]);
  w.standUp = async id => { w.log.stood = (w.log.stood ?? 0) + 1; };
  const { events } = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  assert.ok(events.some(e => e.kind === 'note' && /stands up from prone, which costs 15 ft of its 30 ft/.test(e.text)));
  assert.equal(w.log.stood, 1);
  const c = creature('a1', 'Held', 'a', {i: 0, j: 0}, {statuses: ['prone', 'grappled'], speedFt: 0});
  const w2 = fakeWorld([c, creature('b1', 'Elk', 'b', {i: 0, j: 10}, {hp: 500, maxHp: 500})]);
  w2.standUp = async () => { w2.log.stood = 1; };
  await createEngine({world: w2, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  assert.equal(w2.log.stood, undefined);
});
