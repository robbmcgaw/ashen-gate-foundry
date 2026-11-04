// 0.10.0: useHint, targeting (with the healer rule) and spellPrefs. Synthetic [TEST] creatures; mocked Foundry shapes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {pickTarget, chooseAction, holdNote} from '../scripts/ai.mjs';
import {readActions, readCreatureData} from '../scripts/foundry-world.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {openGrid} from '../scripts/grid.mjs';
import {creature, fakeWorld, setupFor, sword, breath} from './fake-world.mjs';

const NS = 'ashen-gate-battle-sim';
const view = (list, extra = {}) => ({cellFt: 5, creatures: list, grid: openGrid(), lastTargets: new Map(), reachFor: () => new Map(), round: 1, ...extra});

// ---------- useHint ----------
const cloud = hint => ({...breath, name: 'Choking Cloud', ...(hint ? {hint} : {})});
test('useHint save: an affordable recharge ability is held until its conditions hold, and the reason is in the Why', () => {
  const me = creature('m', 'Spitter', 'a', {i: 0, j: 0}, {options: [sword, cloud({priority: 'save', roundAtLeast: 2})]});
  const foe = creature('f', 'Foe', 'b', {i: 0, j: 1}, {hp: 40, maxHp: 40});
  const r1 = chooseAction(me, view([me, foe], {round: 1}), 'action');
  assert.equal(r1.option.name, 'Shortsword');
  assert.match(r1.why, /Held: Choking Cloud \(waiting for round 2 \(it is round 1\)\)/);
  const r2 = chooseAction(me, view([me, foe], {round: 2}), 'action');
  assert.equal(r2.option.name, 'Choking Cloud');
  assert.doesNotMatch(r2.why, /Held:/);
});
test('useHint save: without the flag behaviour is unchanged, and priority spend never holds', () => {
  const plain = creature('m', 'Spitter', 'a', {i: 0, j: 0}, {options: [sword, cloud(undefined)]});
  const spend = creature('m', 'Spitter', 'a', {i: 0, j: 0}, {options: [sword, cloud({priority: 'spend'})]});
  const foe = creature('f', 'Foe', 'b', {i: 0, j: 1}, {hp: 40, maxHp: 40});
  const a = chooseAction(plain, view([plain, foe]), 'action'), b = chooseAction(spend, view([spend, foe]), 'action');
  assert.equal(a.option.name, 'Choking Cloud'); assert.equal(b.option.name, 'Choking Cloud');
});
test('useHint save: minTargets counts the enemies in the best placement; own HP percentage gates hpBelowPct', () => {
  const hint = {priority: 'save', minTargets: 2};
  const me = creature('m', 'Spitter', 'a', {i: 0, j: 0}, {options: [cloud(hint)]});
  const f1 = creature('f1', 'One', 'b', {i: 0, j: 1}, {hp: 40, maxHp: 40}), f2 = creature('f2', 'Two', 'b', {i: 0, j: 2}, {hp: 40, maxHp: 40});
  assert.equal(chooseAction(me, view([me, f1]), 'action'), null, 'one enemy in the sphere: held');
  assert.equal(chooseAction(me, view([me, f1, f2]), 'action').option.name, 'Choking Cloud', 'two in the sphere: used');
  const low = creature('m', 'Spitter', 'a', {i: 0, j: 0}, {hp: 30, maxHp: 100, options: [cloud({priority: 'save', hpBelowPct: 50})]});
  const hi = {...low, hp: 90};
  assert.ok(chooseAction(low, view([low, f1]), 'action'));
  assert.equal(chooseAction(hi, view([hi, f1]), 'action'), null);
});
test('useHint save: when a slot finds nothing to use because of a hold, the log says the creature held back', async () => {
  const held = {...cloud({priority: 'save', roundAtLeast: 3}), slot: 'bonus'};
  const a = creature('a1', 'Spitter', 'a', {i: 0, j: 0}, {hp: 100, maxHp: 100, options: [sword, held]});
  const b = creature('b1', 'Elk', 'b', {i: 0, j: 1}, {hp: 500, maxHp: 500, ac: 5, options: []});
  assert.match(holdNote(a, view([a, b]), 'bonus'), /Spitter holds back: Choking Cloud \(waiting for round 3/);
  assert.equal(holdNote(a, view([a, b], {round: 3}), 'bonus'), null);
  assert.equal(holdNote({...a, options: [sword]}, view([a, b]), 'bonus'), null);
  const w = fakeWorld([a, b]);
  const {events} = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  assert.ok(events.some(e => e.kind === 'plan' && /Spitter holds back: Choking Cloud/.test(e.text)), 'the held ability is in the log');
  assert.ok(!w.log.performs.some(p => p[1] === 'breath'), 'the held ability was not used');
});

// ---------- targeting and the healer rule ----------
test('targeting: the healer rule goes for the cleric first, then the nearest; no cleric falls through', () => {
  const targeting = {order: [{by: 'class', any: ['cleric', 'druid']}, {by: 'nearest'}]};
  const me = creature('m', 'Hunter', 'a', {i: 0, j: 0}, {targeting});
  const fighter = creature('f', 'Fighter', 'b', {i: 0, j: 1}, {classes: ['fighter']});
  const cleric = creature('c', 'Cleric', 'b', {i: 0, j: 4}, {classes: ['cleric']});
  const v = view([me, fighter, cleric]);
  const p = pickTarget(me, [fighter, cleric], v);
  assert.equal(p.target.id, 'c'); assert.match(p.why, /Hunter targets Cleric: cleric or druid \(its targeting data\)/);
  assert.equal(pickTarget(me, [fighter], v).target.id, 'f');
  // Setup's own priority is the fallback when the creature has no valid targeting
  const plain = {...me, targeting: null, params: {...me.params, target: 'nearest'}};
  assert.equal(pickTarget(plain, [fighter, cleric], v).target.id, 'f');
});
test('targeting: concentrating, lowest HP percentage, sticky and avoidDowned through the sim pool', () => {
  const me = creature('m', 'Hunter', 'a', {i: 0, j: 0}, {targeting: {order: [{by: 'concentrating'}, {by: 'lowestHpPct'}, {by: 'nearest'}], avoidDowned: true}});
  const a = creature('a', 'A', 'b', {i: 0, j: 1}, {hp: 5, maxHp: 10}), b = creature('b', 'B', 'b', {i: 0, j: 2}, {hp: 9, maxHp: 10, concentrating: true}), d = creature('d', 'D', 'b', {i: 0, j: 3}, {hp: 0, maxHp: 10, state: 'down'});
  assert.equal(pickTarget(me, [a, b, d], view([me, a, b, d])).target.id, 'b');
  assert.equal(pickTarget(me, [a, d], view([me, a, d])).target.id, 'a', 'the downed one is skipped while another is legal');
  const sticky = {...me, targeting: {order: [{by: 'nearest'}], sticky: true}};
  const v = view([sticky, a, b]); v.lastTargets.set('m', 'b');
  assert.equal(pickTarget(sticky, [a, b], v).target.id, 'b');
});

// ---------- spellPrefs ----------
const spell = (name, over = {}) => ({...breath, key: name, name, leveled: true, kind: 'save', avg: 6, area: undefined, range: 60, ...over});
test('spellPrefs: avoid removes a spell, a preferred spell that holds now wins past the conserve policy, "never" still wins', () => {
  const hold = spell('Hold Person', {avg: 0}), ray = spell('Ray of Enfeeblement', {avg: 4}), zone = spell('Zone of Truth', {avg: 30}), bolt = {...sword, name: 'Dagger', avg: 3};
  const prefs = {opener: 'control', prefer: [{spell: 'Hold Person', when: 'opener'}], avoid: ['Zone of Truth']};
  const foe = creature('f', 'Foe', 'b', {i: 0, j: 1}, {hp: 40, maxHp: 40});
  const mk = (over = {}) => creature('m', 'Caster', 'a', {i: 0, j: 0}, {options: [hold, ray, zone, bolt], spellPrefs: prefs, ...over});
  assert.equal(chooseAction(mk(), view([mk(), foe], {round: 1}), 'action').option.name, 'Hold Person');
  const later = chooseAction(mk(), view([mk(), foe], {round: 2}), 'action');
  assert.notEqual(later.option.name, 'Hold Person');
  assert.notEqual(later.option.name, 'Zone of Truth', 'avoided even though it would score highest');
  const never = mk({params: {target: 'nearest', stance: 'aggressive', spells: 'never', healBelow: 35, fleeAt: 0, prefer: 'any'}});
  assert.equal(chooseAction(never, view([never, foe], {round: 1}), 'action').option.name, 'Dagger', 'the Setup rule never to use leveled spells is stronger');
  const none = creature('m', 'Caster', 'a', {i: 0, j: 0}, {options: [hold, ray, zone, bolt]});
  assert.equal(chooseAction(none, view([none, foe], {round: 1}), 'action').option.name, 'Zone of Truth', 'without the flag nothing is avoided and the conserve policy is unchanged');
});
test('spellPrefs: keepConcentration stops a new concentration spell while concentrating; false allows it; a spent spell is skipped by availability', () => {
  const conc = spell('Hold Person', {avg: 9, concentration: true}), other = spell('Ray of Enfeeblement', {avg: 2}), foe = creature('f', 'Foe', 'b', {i: 0, j: 1}, {hp: 40, maxHp: 40});
  const prefs = {prefer: [{spell: 'Hold Person', when: 'anytime'}]};
  const mk = (p, over = {}) => creature('m', 'Caster', 'a', {i: 0, j: 0}, {options: [conc, other], spellPrefs: p, concentrating: true, ...over});
  assert.equal(chooseAction(mk(prefs), view([mk(prefs), foe]), 'action').option.name, 'Ray of Enfeeblement');
  const replace = mk({...prefs, keepConcentration: false});
  assert.equal(chooseAction(replace, view([replace, foe]), 'action').option.name, 'Hold Person');
  const spent = creature('m', 'Caster', 'a', {i: 0, j: 0}, {options: [{...conc, affordable: false}, other], spellPrefs: prefs});
  assert.equal(chooseAction(spent, view([spent, foe]), 'action').option.name, 'Ray of Enfeeblement');
});

// ---------- the Foundry reader ----------
globalThis.Roll = class { constructor(f) { this.f = f; } evaluateSync({maximize}) { return {total: maximize ? 10 : 4}; } };
const spellItem = (id, name, extra = {}) => ({id, name, type: 'spell', system: {level: 3, method: 'spell', prepared: 1, properties: new Set(['concentration']), activities: new Map([['a', {id: 'a', type: 'save', activation: {type: 'action'}, save: {ability: new Set(['wis']), dc: {value: 15}}, damage: {parts: [{custom: {enabled: true, formula: '2d6'}}], onSave: 'half'}, range: {value: 60, units: 'ft'}, labels: {}, getRollData: () => ({})}]])}, ...extra});
const boom = () => { throw new Error('Flag scope ashen-gate-battle-sim is not valid or not currently active'); };
test('the reader takes useHint, spellPrefs and targeting as plain properties even when getFlag throws, and ignores bad data with a reason', () => {
  const hold = spellItem('s1', 'Hold Person', {flags: {[NS]: {useHint: {priority: 'save', roundAtLeast: 2}}}, getFlag: boom});
  hold.system.uses = {max: 3, recovery: []};
  const casting = {id: 'c1', name: 'Spellcasting', type: 'feat', system: {activities: new Map()}, flags: {[NS]: {spellPrefs: {opener: 'control', prefer: [{spell: 'Hold Person', when: 'opener'}]}}}, getFlag: boom};
  const cls = {id: 'k1', name: 'Cleric', type: 'class', system: {identifier: 'cleric'}};
  const actor = {name: 'Barkat', flags: {[NS]: {targeting: {order: [{by: 'class', any: ['cleric']}, {by: 'nearest'}]}}}, getFlag: boom, items: [hold, casting, cls], system: {spells: {}}, getRollData: () => ({})};
  const d = readCreatureData(actor);
  assert.deepEqual(d.problems, []);
  assert.deepEqual(d.targeting.order[0], {by: 'class', any: ['cleric']});
  assert.equal(d.spellPrefs.opener, 'control');
  assert.deepEqual(d.hints.get(hold), {priority: 'save', roundAtLeast: 2});
  assert.deepEqual(d.classes, ['cleric']);
  const r = readActions({...actor, getFlag: undefined, items: actor.items.map(i => ({...i, getFlag: undefined}))});
  assert.deepEqual(r.options.find(o => o.name === 'Hold Person').hint, {priority: 'save', roundAtLeast: 2});
  assert.equal(r.options.find(o => o.name === 'Hold Person').concentration, true);
  // bad data: ignored, listed as Needs data, never repaired
  const bad = {...actor, flags: {[NS]: {targeting: {order: [{by: 'class', any: ['healer']}, {by: 'nearest'}]}}}, items: [{...hold, flags: {[NS]: {useHint: {priority: 'spend', minTargets: 2}}}}, {...casting, flags: {[NS]: {spellPrefs: {prefer: [{spell: 'Fireball', when: 'anytime'}]}}}}]};
  const b = readCreatureData(bad);
  assert.equal(b.targeting, null); assert.equal(b.spellPrefs, null); assert.equal(b.hints.size, 0);
  assert.equal(b.problems.length, 3);
  const skipped = readActions({...bad, getFlag: undefined, items: bad.items.map(i => ({...i, getFlag: undefined}))}).skipped.filter(s => s.kind === 'needs-data');
  assert.ok(skipped.some(s => /Ignored: targeting\.order\[0\]\.any names "healer"/.test(s.reason)));
  assert.ok(skipped.some(s => /Ignored: useHint with priority "spend" cannot have conditions/.test(s.reason)));
  assert.ok(skipped.some(s => /Ignored: spellPrefs\.prefer\[0\]\.spell names "Fireball"/.test(s.reason)));
  assert.equal(readCreatureData({items: []}).problems.length, 0);
  assert.equal(readCreatureData(undefined).targeting, null);
});
