import test from 'node:test';
import assert from 'node:assert/strict';
import {mkScene, atk, mkEffect} from './fx-world.mjs';
import {validSaveEnds, saveEndsProblems} from '../scripts/effects.mjs';
import {chooseAction, pickAttackTarget, threatTo, breakChance} from '../scripts/ai.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {describe} from '../scripts/log.mjs';
import {openGrid} from '../scripts/grid.mjs';
import {creature, fakeWorld, setupFor, sword, mend} from './fake-world.mjs';

const good = [{effect: 'blind', ability: 'wis', dc: 14, timing: 'turnEnd'}];

test('validSaveEnds: the public contract, read-only', () => {
  assert.equal(validSaveEnds(good), true);
  assert.equal(validSaveEnds(undefined), true, 'absent is fine');
  for (const bad of [[], [{effect: '', ability: 'wis', dc: 14, timing: 'turnEnd'}], [{effect: 'x', ability: 'luck', dc: 14, timing: 'turnEnd'}], [{effect: 'x', ability: 'wis', dc: '14', timing: 'turnEnd'}], [{effect: 'x', ability: 'wis', dc: 14, timing: 'turnStart'}], [good[0], good[0]]]) assert.equal(validSaveEnds(bad), false, JSON.stringify(bad));
  const item = {flags: {'ashen-gate-battle-sim': {saveEnds: [{effect: 'nope', ability: 'wis', dc: 14, timing: 'turnEnd'}]}}, effects: [{_id: 'blind'}]};
  assert.match(saveEndsProblems(item)[0], /names an effect the Item does not have/);
  assert.deepEqual(saveEndsProblems({flags: {'ashen-gate-battle-sim': {saveEnds: good}}, effects: [{_id: 'blind'}]}), []);
});

test('save ends: the effect carries the DC, and at the end of its own turn the creature saves; success ends it, failure keeps it, paralyzed fails without a roll', async () => {
  const mk = (over = {}) => mkScene({saveEndsFlag: good, linkOnSave: false, saveTotal: 5, extraEffects: {blind: mkEffect({name: 'Blinded', statuses: ['blinded']})}, ...over});
  const s = mk();
  const first = await s.world.perform('att', atk('i2', 's1', 'save'), 'vic');
  assert.deepEqual(first.entries[0].effects[0].saveEnds, {ability: 'wis', dc: 14});
  s.victim.rollSavingThrow = async c => { s.calls.push(['repeat', c.ability, c.target]); return [{total: 9}]; };
  const fail = await s.world.expire('turnEnd', 'vic', 1);
  assert.equal(fail.length, 1); assert.equal(fail[0].ended, false); assert.deepEqual([fail[0].saveEnd.ability, fail[0].saveEnd.dc, fail[0].saveEnd.success], ['wis', 14, false]);
  assert.equal(s.victim.effects.length, 1);
  s.victim.rollSavingThrow = async () => [{total: 16}];
  const ok = await s.world.expire('turnEnd', 'vic', 2);
  assert.equal(ok[0].saveEnd.success, true); assert.match(ok[0].why, /passed its saving throw/); assert.equal(s.victim.effects.length, 0);
  const bad = mkScene({extraEffects: {blind: mkEffect({name: 'Blinded', statuses: ['blinded']})}, saveEndsFlag: [{effect: 'blind', ability: 'str', dc: 14, timing: 'turnEnd'}], linkOnSave: false, targetStatuses: []});
  await bad.world.perform('att', atk('i2', 's1', 'save'), 'vic');
  bad.victim.statuses.add('paralyzed');
  bad.victim.rollSavingThrow = async () => { throw new Error('should not roll'); };
  const a = await bad.world.expire('turnEnd', 'vic', 3);
  assert.equal(a[0].saveEnd.auto, 'paralyzed'); assert.equal(a[0].ended, false);
});

test('invalid saveEnds data is ignored and reported, never repaired', async () => {
  const s = mkScene({saveEndsFlag: [{effect: 'blind', ability: 'wis', dc: 14, timing: 'turnStart'}], linkOnSave: false});
  const r = await s.world.perform('att', atk('i2', 's1', 'save'), 'vic');
  assert.equal(r.entries[0].effects[0].saveEnds, null); assert.match(r.entries[0].effects[0].saveEndsProblem, /timing/);
  assert.match(describe({kind: 'effect', actor: {name: 'a'}, target: {name: 'b'}, applied: true, name: 'Blinded', statuses: ['blinded'], saveEndsProblem: 'saveEnds[0].timing must be "turnEnd"'}).text, /saveEnds data is not valid/);
});

test('the engine logs save-ends rolls with a Why and ends the effect', async () => {
  const a = creature('a1', 'Wolf', 'a', {i: 0, j: 0}, {hp: 100, maxHp: 100});
  const b = creature('b1', 'Elk', 'b', {i: 0, j: 1}, {hp: 500, maxHp: 500, ac: 5});
  const w = fakeWorld([a, b]);
  w.expire = async (event, id) => event === 'turnEnd' && id === 'b1' ? [{targetId: 'b1', targetName: 'Elk', name: 'Frightened', statuses: ['frightened'], saveEnd: {ability: 'wis', dc: 14, total: 17, success: true}, why: 'it passed its saving throw'}] : [];
  const { events } = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  const s = events.find(e => e.kind === 'effectSave');
  assert.match(describe(s).text, /Elk repeats the WIS save to end Frightened: 17 vs DC 14, success, it ends/);
  assert.match(describe(s).why, /Save ends/);
  assert.ok(events.some(e => e.kind === 'effectEnd'));
});

test('concentration: damage forces a Constitution save at DC 10 or half the damage; failure ends it and the effects its spell applied; 0 HP ends it without a roll', async () => {
  const s = mkScene({concentrating: {total: 6}});
  const r = await s.world.perform('att', atk('i1', 'a1'), 'vic');
  const c = r.concentration.find(x => x.targetId === 'vic');
  assert.ok(c, 'a check was made'); assert.equal(c.dc, 10); assert.equal(c.broken, true);
  assert.ok(s.calls.some(x => x[0] === 'endConcentration'));
  const keep = mkScene({concentrating: {total: 18}});
  const k = await keep.world.perform('att', atk('i1', 'a1'), 'vic');
  assert.equal(k.concentration[0].broken, false); assert.ok(!keep.calls.some(x => x[0] === 'endConcentration'));
  assert.match(describe({kind: 'concentration', actor: {name: 'Mage'}, ...k.concentration[0]}).text, /Mage makes a Constitution save to keep concentrating: 18 vs DC 10 \(4 damage\), success/);
});

test('breaking concentration removes the effects its spell applied on others', async () => {
  const s = mkScene({spellConcentration: true, linkOnSave: false, saveTotal: 5});
  const out = await s.world.perform('att', atk('i2', 's1', 'save'), 'vic');
  assert.equal(out.entries[0].effects[0].concentration, true);
  assert.equal(s.victim.effects.length, 1);
  // now the attacker concentrates and is hit
  s.attacker.statuses.add('concentrating');
  s.attacker.rollConcentration = async () => [{total: 3}];
  s.attacker.endConcentration = async () => { s.attacker.statuses.delete('concentrating'); };
  s.victim.items = new Map([['v1', {id: 'v1', name: 'Bite', type: 'feat', system: {activities: new Map([['b1', {id: 'b1', type: 'attack', activation: {type: 'action'}, effects: [], async use() { return {ok: true}; }, async rollAttack() { return [{total: 30, options: {}}]; }, async rollDamage() { return [{total: 8, options: {type: 'slashing'}}]; }}]])}, effects: {get: () => null}}]]);
  const hit = await s.world.perform('vic', atk('v1', 'b1'), 'att');
  const c = hit.concentration[0];
  assert.equal(c.broken, true); assert.equal(c.dc, 10);
  assert.deepEqual(c.ended.map(x => x.name), ['Blinded']);
  assert.equal(s.victim.effects.length, 0, 'the spell effect it had applied is gone');
});

const grid = openGrid();
const view = (list, extra = {}) => ({cellFt: 5, creatures: list, grid, lastTargets: new Map(), reachFor: () => new Map(), rescueHorizon: 2, ...extra});

test('Priority 5: a concentrating enemy is chosen when breaking it is worth it; the switch turns it off; a much better target is not given up', () => {
  const me = creature('m', 'Archer', 'a', {i: 0, j: 0}, {options: [{key: 'bow', name: 'Bow', kind: 'attack', slot: 'action', melee: false, range: 80, leveled: false, toHit: 6, avg: 14, affordable: true}], params: {target: 'nearest', stance: 'aggressive', spells: 'conserve', healBelow: 35, fleeAt: 0, prefer: 'any', attackDowned: 'nothing-else'}});
  const near = creature('n', 'Brute', 'b', {i: 0, j: 1}, {hp: 80, maxHp: 80, ac: 12});
  const mage = creature('c', 'Mage', 'b', {i: 0, j: 4}, {hp: 40, maxHp: 40, ac: 12, concentrating: true, saves: {con: 0}});
  const pick = pickAttackTarget(me, view([me, near, mage]), me.options);
  assert.equal(pick.target.id, 'c'); assert.match(pick.why, /goes for Mage, who is concentrating/);
  const c = chooseAction(me, view([me, near, mage]), 'action');
  assert.match(c.why, /^Priority 5 \(attack or use the best offence, break concentration\)/);
  assert.equal(pickAttackTarget(me, view([me, near, mage], {ai: {breakConcentration: false}}), me.options).target.id, 'n');
  const tough = {...mage, ac: 30};
  assert.equal(pickAttackTarget(me, view([me, near, tough]), me.options).target.id, 'n', 'hard to hit: not worth it');
  assert.equal(breakChance({saves: {con: 0}}, 14), 0.45); assert.equal(breakChance({saves: {con: 12}}, 14), 0.05);
});

test('Priority 2: no action rescue into a certain re-down; a bonus-action heal is still allowed; the switch turns it off', () => {
  const cure = {...mend, key: 'cw', name: 'Cure Wounds', slot: 'action', leveled: true, avg: 6, range: 5};
  const word = {...mend, key: 'hw', name: 'Healing Word', slot: 'bonus', leveled: true, avg: 6, range: 60};
  const me = creature('m', 'Cleric', 'a', {i: 0, j: 1}, {options: [cure, word, sword]});
  const down = creature('d', 'Velwin', 'a', {i: 0, j: 2}, {hp: 0, maxHp: 30, state: 'down', deathSaves: true, options: []});
  const ogre = creature('o', 'Ogre', 'b', {i: 0, j: 0}, {hp: 100, maxHp: 100, options: [{...sword, avg: 20, toHit: 12}]});
  const v = extra => view([me, down, ogre], extra);
  assert.ok(threatTo(down, v()) >= 12);
  const act = chooseAction({...me, options: [cure, sword]}, v(), 'action');
  assert.notEqual(act?.priority, 2);
  assert.match(act.why, /Priority 2 \(rescue a downed ally\) skipped for Velwin: enemies in reach are expected to deal [\d.]+ to them this round, at least twice the 6\.0 HP Cure Wounds would restore/);
  assert.equal(chooseAction({...me, options: [cure, sword]}, v({ai: {rescueSafe: false}}), 'action').priority, 2);
  assert.equal(chooseAction({...me, options: [word, sword]}, v(), 'bonus').priority, 2, 'bonus action: always allowed');
  const weak = creature('o', 'Rat', 'b', {i: 0, j: 0}, {hp: 4, maxHp: 4, options: [{...sword, avg: 1, toHit: 0}]});
  assert.equal(chooseAction({...me, options: [cure, sword]}, view([me, down, weak]), 'action').priority, 2, 'a weak threat: rescue');
});
