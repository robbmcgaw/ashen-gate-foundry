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

test('exits: a held creature with a structured escape DC uses its action to escape when it has nothing to attack; text-only holds are reported', async () => {
  const { chooseAction } = await import('../scripts/ai.mjs');
  const me = creature('m', 'Held', 'a', {i: 0, j: 0}, {statuses: ['grappled'], speedFt: 0, escape: {dc: 16, ability: 'str', skills: ['ath', 'acr'], names: ['Grappled']}});
  const foe = creature('f', 'Foe', 'b', {i: 0, j: 9}, {});
  const v = {cellFt: 5, creatures: [me, foe], grid: openGrid(), lastTargets: new Map(), reachFor: () => new Map()};
  const c = chooseAction(me, v, 'action');
  assert.equal(c.option.kind, 'escape'); assert.match(c.why, /^Priority 5 .*escape instead\): Held is held \(Grappled\) and has nothing to attack.*ath or acr check against DC 16/);
  const near = {...v, creatures: [me, creature('f', 'Foe', 'b', {i: 0, j: 1}, {hp: 99, maxHp: 99})]};
  assert.equal(chooseAction(me, near, 'action').option.kind, 'attack', 'something to hit: it attacks');
  const noDc = {...me, escape: null};
  assert.equal(chooseAction(noDc, v, 'action'), null, 'no structured DC: no guess');
  const w = fakeWorld([{...me, side: 'a'}, creature('b1', 'Foe', 'b', {i: 0, j: 9}, {hp: 99, maxHp: 99, speedFt: 0})]);
  const { events } = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  const { describe } = await import('../scripts/log.mjs');
  assert.match(describe(events.find(e => e.kind === 'escape')).text, /Held tries to escape \(ath\): 17 vs DC 16, success, no longer Grappled/);
});

test('escape in the Foundry world: the better of Athletics and Acrobatics against the stored DC, freeing only on success', async () => {
  for (const [total, ok] of [[17, true], [9, false]]) {
    const s = mkScene({escapeDc: 16});
    await s.world.perform('att', atk('i3', 'a3'), 'vic');
    s.victim.system.skills = {ath: {total: 2}, acr: {total: 5}};
    s.victim.rollSkill = async (c) => { s.calls.push(['skill', c.skill]); return [{total}]; };
    const r = await s.world.perform('vic', {key: 'escape', kind: 'escape', name: 'Escape'}, 'vic');
    assert.equal(s.calls.find(c => c[0] === 'skill')[1], 'acr');
    assert.deepEqual([r.details.dc, r.details.success], [16, ok]);
    assert.equal(s.victim.effects.some(e => e.name === 'Grappled'), !ok);
  }
});

test('AI valuation: an option that applies prone is worth modestly more, chance-weighted and capped; never for an immune or already-prone target; off by the switch', () => {
  const knock = {...sword, key: 'k', name: 'Slam', avg: 8, toHit: 6, applies: [{statuses: ['prone']}]};
  const plain = {...sword, key: 'p', name: 'Stab', avg: 8, toHit: 6};
  const ally = creature('a2', 'Fighter', 'a', {i: 1, j: 0}, {options: [{...sword, avg: 12, toHit: 8}]});
  const me = creature('m', 'Brute', 'a', {i: 0, j: 0}, {options: [knock, plain]});
  const tgt = creature('t', 'Elk', 'b', {i: 0, j: 1}, {ac: 12, options: [sword]});
  const view = (t, extra = {}) => ({cellFt: 5, creatures: [me, ally, t], grid: openGrid(), lastTargets: new Map(), reachFor: () => new Map(), ...extra});
  const a = evaluate(me, knock, tgt, view(tgt)), b = evaluate(me, plain, tgt, view(tgt));
  assert.ok(a.ev > b.ev); assert.ok(a.ev <= b.ev * 1.5 + 0.5 + 1e-9, 'capped');
  assert.match(a.why, /plus [\d.]+ for prone on the target/);
  const imm = {...tgt, immune: ['prone']}, down = {...tgt, statuses: ['prone']};
  assert.equal(evaluate(me, knock, imm, view(imm)).ev, evaluate(me, plain, imm, view(imm)).ev);
  assert.equal(evaluate(me, knock, down, view(down)).ev, evaluate(me, plain, down, view(down)).ev);
  const off = view(tgt, {ai: {valueEffects: false}});
  assert.equal(evaluate(me, knock, tgt, off).ev, evaluate(me, plain, tgt, off).ev);
});
