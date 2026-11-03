import test from 'node:test';
import assert from 'node:assert/strict';
import {mkScene, atk, mkEffect} from './fx-world.mjs';
import {attackMods, autoFailSave, applicableStatuses, conditionImmunities, expiryOf, effectLinks} from '../scripts/effects.mjs';

test('a hit applies the linked effect to the target copy only: statuses, no transfer, sim-owned end, source recorded', async () => {
  const {world, calls, victim, attacker} = mkScene();
  const res = await world.perform('att', atk('i1', 'a1'), 'vic');
  assert.equal(res.effects.length, 1);
  assert.deepEqual([res.effects[0].applied, res.effects[0].name, res.effects[0].statuses], [true, 'Prone', ['prone']]);
  const made = calls.filter(c => c[0] === 'create');
  assert.equal(made.length, 1); assert.equal(made[0][1], 'vic');
  const d = made[0][3][0];
  assert.equal(d.transfer, false); assert.equal(d.disabled, false); assert.equal(d.origin, 'Item.i1.Activity.a1');
  assert.equal(d.flags['ashen-gate-battle-sim'].fx.sourceId, 'att');
  assert.equal(attacker.effects.length, 0);
  assert.ok(victim.statuses.has('prone'));
});

test('a miss applies nothing', async () => {
  const {world, calls} = mkScene({attackTotal: 3});
  const res = await world.perform('att', atk('i1', 'a1'), 'vic');
  assert.equal(res.details.hit, false); assert.deepEqual(res.effects, []);
  assert.ok(!calls.some(c => c[0] === 'create'));
});

test('a target immune to the condition gets no effect, with a reason; a partly immune effect keeps the other statuses', async () => {
  const a = mkScene({immune: ['prone']});
  const res = await a.world.perform('att', atk('i1', 'a1'), 'vic');
  assert.equal(res.effects[0].applied, false); assert.match(res.effects[0].reason, /vic is immune to prone/);
  assert.ok(!a.calls.some(c => c[0] === 'create'));
  const b = mkScene({immune: ['restrained'], extraEffects: {prone: mkEffect({name: 'Webbed', statuses: ['grappled', 'restrained']})}});
  const r2 = await b.world.perform('att', atk('i1', 'a1'), 'vic');
  assert.deepEqual(r2.effects[0].statuses, ['grappled']); assert.deepEqual(r2.effects[0].blocked, ['restrained']);
});

test('save activities: an onSave false link applies only on a failed save; an unmarked link applies either way', async () => {
  const fail = mkScene({saveTotal: 5, linkOnSave: false});
  const f = await fail.world.perform('att', atk('i2', 's1', 'save'), 'vic');
  assert.equal(f.entries[0].effects[0].applied, true);
  const pass = mkScene({saveTotal: 20, linkOnSave: false});
  const p = await pass.world.perform('att', atk('i2', 's1', 'save'), 'vic');
  assert.deepEqual(p.entries[0].effects, []);
  const either = mkScene({saveTotal: 20});
  assert.equal((await either.world.perform('att', atk('i2', 's1', 'save'), 'vic')).entries[0].effects[0].applied, true);
});

test('a rider save on the same item (no activation) applies its effect only when the target fails it', async () => {
  const fail = mkScene({riderSaveTotal: 3});
  const f = await fail.world.perform('att', atk('i3', 'a3'), 'vic');
  assert.equal(f.riders.length, 1); assert.equal(f.riders[0].success, false);
  assert.deepEqual(f.effects.map(e => e.name), ['Grappled', 'Prone']);
  const ok = mkScene({riderSaveTotal: 20});
  const o = await ok.world.perform('att', atk('i3', 'a3'), 'vic');
  assert.equal(o.riders[0].success, true); assert.deepEqual(o.effects.map(e => e.name), ['Grappled']);
});

test('one stack per source and status set: a second application replaces the first', async () => {
  const { world, calls, victim } = mkScene();
  await world.perform('att', atk('i1', 'a1'), 'vic');
  const again = await world.perform('att', atk('i1', 'a1'), 'vic');
  assert.equal(again.effects[0].refreshed, true);
  assert.equal(victim.effects.length, 1);
  assert.equal(calls.filter(c => c[0] === 'delete').length, 1);
});

test('the escape DC comes from a check activity on the same item; without one the log says it cannot be tried', async () => {
  const withDc = mkScene({escapeDc: 16});
  const a = await withDc.world.perform('att', atk('i3', 'a3'), 'vic');
  const fx = withDc.calls.find(c => c[0] === 'create')[3][0].flags['ashen-gate-battle-sim'].fx;
  assert.equal(fx.escape.dc, 16); assert.deepEqual(fx.escape.skills.sort(), ['acr', 'ath']);
  assert.equal(a.effects[0].escapeMissing, false);
  const none = mkScene();
  assert.equal((await none.world.perform('att', atk('i3', 'a3'), 'vic')).effects[0].escapeMissing, true);
});

test('effects end on the right turn edge, never on the edge they were applied on, and a grapple ends with its grappler', async () => {
  const { world, victim, attacker } = mkScene();
  await world.perform('att', atk('i2', 's1', 'save'), 'vic'); // Blinded, targetEnd
  assert.deepEqual(await world.expire('turnEnd', 'att', 1), [], 'the attacker\'s own turn end is not the target\'s');
  assert.deepEqual(await world.expire('turnStart', 'vic', 1), []);
  const ended = await world.expire('turnEnd', 'vic', 1);
  assert.equal(ended.length, 1); assert.match(ended[0].why, /end of its turn/);
  assert.equal(victim.effects.length, 0);
  const g = mkScene();
  await g.world.perform('att', atk('i3', 'a3'), 'vic');
  assert.deepEqual(await g.world.expire('turnStart', 'vic', 1), []);
  g.attacker.statuses.add('incapacitated');
  const r = await g.world.expire('turnStart', 'vic', 2);
  assert.match(r[0].why, /can no longer hold it/);
});

test('pure helpers: immunity filter, conditions from data, expiry mapping, links', () => {
  assert.deepEqual(applicableStatuses(['prone', 'grappled'], ['prone']), {applies: ['grappled'], blocked: ['prone']});
  assert.deepEqual(conditionImmunities({system: {traits: {ci: {value: new Set(['poisoned'])}}}}), ['poisoned']);
  assert.deepEqual(conditionImmunities({}), []);
  assert.deepEqual(expiryOf({expiry: 'targetEnd'}), {edge: 'targetEnd', rounds: null});
  assert.deepEqual(expiryOf({expiry: 'turnStart', value: 1, units: 'turns'}), {edge: 'targetStart', rounds: null});
  assert.deepEqual(expiryOf({value: 1, units: 'minutes'}), {edge: null, rounds: 10});
  assert.equal(expiryOf({value: null, units: 'seconds', expiry: null}), null);
  assert.deepEqual(effectLinks({effects: [{_id: 'x', onSave: false}]}).map(l => [l.id, l.onSave]), [['x', false]]);
  assert.equal(autoFailSave({statuses: ['paralyzed']}, 'dex'), 'paralyzed');
  assert.equal(autoFailSave({statuses: ['paralyzed']}, 'wis'), null);
});

import {createEngine} from '../scripts/engine.mjs';
import {buildReport, summaryText} from '../scripts/report.mjs';
import {describe} from '../scripts/log.mjs';
import {creature, fakeWorld, setupFor} from './fake-world.mjs';

test('the engine reports applied, refused and ended effects, expires at turn edges, and the report counts them', async () => {
  const a = creature('a1', 'Wolf', 'a', {i: 0, j: 0}, {hp: 100, maxHp: 100});
  const b = creature('b1', 'Elk', 'b', {i: 0, j: 1}, {hp: 500, maxHp: 500, ac: 5});
  const w = fakeWorld([a, b]);
  const base = w.perform;
  w.perform = async (...args) => { const r = await base(...args); if (args[0] === 'a1') r.effects = [{targetId: 'b1', name: 'Prone', statuses: ['prone'], applied: true, edge: 'targetEnd'}, {targetId: 'b1', name: 'Poisoned', applied: false, reason: 'Elk is immune to poisoned'}]; return r; };
  const seen = [];
  w.expire = async (event, id) => { seen.push([event, id]); return event === 'turnEnd' && id === 'b1' && seen.length < 8 ? [{targetId: 'b1', targetName: 'Elk', name: 'Prone', statuses: ['prone'], why: 'the end of its turn'}] : []; };
  const {events} = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  const eff = events.filter(e => e.kind === 'effect');
  assert.equal(eff.length, 2);
  assert.match(describe(eff[0]).text, /Elk is now Prone \(prone\), until the end of its next turn/);
  assert.match(describe(eff[1]).text, /Poisoned did not apply to Elk: Elk is immune to poisoned/);
  assert.ok(events.some(e => e.kind === 'effectEnd' && /no longer Prone/.test(describe(e).text)));
  assert.ok(seen.some(([e, id]) => e === 'turnStart' && id === 'a1') && seen.some(([e]) => e === 'turnEnd'));
  const rep = buildReport(events);
  assert.deepEqual(rep.effects.find(e => e.name === 'Prone'), {name: 'Prone', applied: 1, blocked: 0, ended: 1});
  assert.match(summaryText(rep), /Conditions and effects: Prone applied 1, ended 1; Poisoned applied 0, did not apply 1\./);
});

import {speedOf} from '../scripts/foundry-world.mjs';
import {planMovement} from '../scripts/ai.mjs';
import {openGrid} from '../scripts/grid.mjs';

test('speed comes from the prepared speeds: 0 stays 0, 30 is assumed only when nothing is set', () => {
  assert.deepEqual(speedOf({speeds: {walk: 0}}), {ft: 0, assumed: false});
  assert.deepEqual(speedOf({speeds: {walk: 0, fly: 40}}), {ft: 40, assumed: false});
  assert.deepEqual(speedOf({speeds: {walk: 25}}), {ft: 25, assumed: false});
  assert.deepEqual(speedOf({speeds: {walk: null, fly: ''}}), {ft: 30, assumed: true});
  assert.deepEqual(speedOf({walk: 40}), {ft: 30, assumed: true}, 'the deprecated movement.walk shim is not read');
  assert.deepEqual(speedOf(undefined), {ft: 30, assumed: true});
});

test('a creature with Speed 0 does not move and says why; the engine notes an assumed speed', async () => {
  const me = creature('m', 'Grappled', 'a', {i: 0, j: 0}, {speedFt: 0, statuses: ['grappled']});
  const foe = creature('f', 'Foe', 'b', {i: 0, j: 6}, {});
  const v = {cellFt: 5, creatures: [me, foe], grid: openGrid(), lastTargets: new Map(), reachFor: (c, ft) => new Map([['0,0', {cell: {i: 0, j: 0}, cost: 0, prev: null}], ...(ft > 0 ? [['0,1', {cell: {i: 0, j: 1}, cost: 5, prev: '0,0'}]] : [])])};
  const p = planMovement(me, v);
  assert.equal(p.kind, 'stay'); assert.match(p.why, /cannot move \(Speed 0: grappled\)/);
  const a = creature('a1', 'Wolf', 'a', {i: 0, j: 0}, {speedAssumed: true});
  const { events } = await createEngine({world: fakeWorld([a, creature('b1', 'Elk', 'b', {i: 0, j: 1}, {hp: 1, maxHp: 1})]), setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  assert.ok(events.some(e => e.kind === 'note' && /no walking or flying speed set, so the sim assumes 30 ft/.test(e.text)));
});

import {readActions} from '../scripts/foundry-world.mjs';
test('rider saves and the escape check are not listed as skipped actions; a check without a numeric DC is', () => {
  const { attacker } = mkScene({escapeDc: 16});
  const out = readActions(attacker);
  assert.ok(!out.skipped.some(s => /Only Action|Ability check/.test(s.reason)), JSON.stringify(out.skipped));
  const bad = mkScene({});
  bad.attacker.items.get('i3').system.activities.set('c9', {id: 'c9', type: 'check', activation: {type: ''}, check: {dc: {formula: '8 + @abilities.str.mod'}}});
  assert.ok(readActions(bad.attacker).skipped.some(s => /Ability check activities are not supported/.test(s.reason)));
});
