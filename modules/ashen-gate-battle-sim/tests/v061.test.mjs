// Battle Sim 0.6.1: heals applied as damage, Multiattack variant and movement, and three log fixes. Synthetic [TEST] data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createFoundryWorld} from '../scripts/foundry-world.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {planMovement, chooseAction, bestVariant, expectedDamage, pickAttackTarget} from '../scripts/ai.mjs';
import {describe} from '../scripts/log.mjs';
import {reachable, openGrid} from '../scripts/grid.mjs';
import {creature, fakeWorld, setupFor, sword, bow} from './fake-world.mjs';
import {mockDamage} from './dnd5e-mock.mjs';

/* ---------- 1. Heal activities ---------- */
const DND5E = {healingTypes: {healing: 1, temphp: 1}, damageTypes: {slashing: 1}};
function healWorld({hp = 37, max = 50, temp = 0, roll = 13, type = 'healing', downed = false} = {}) {
  const calls = [];
  const mk = (id, v, m) => mockDamage({id, name: id, type: 'character', system: {attributes: {hp: {value: v, max: m, temp: 0}, ac: {value: 12}, death: {success: 0, failure: 1}}, abilities: {}}, items: new Map(), statuses: new Set(), effects: [],
    async toggleStatusEffect(s, o) { calls.push(['status', id, s, o?.active]); (o?.active === false ? this.statuses.delete(s) : this.statuses.add(s)); }, async update(u) { calls.push(['update', id, u]); }});
  const healer = mk('healer', 20, 20), patient = mk('patient', downed ? 0 : hp, max);
  patient.system.attributes.hp.temp = temp;
  const activity = {id: 'a1', async use() { return {ok: true}; }, async rollDamage() { return [{total: roll, options: {type}}]; }, damage: {parts: []}};
  healer.items.set('i1', {system: {activities: new Map([['a1', activity]])}});
  const toks = new Map([['healer', {id: 'healer', name: 'Healer', actor: healer, x: 0, y: 0, width: 1, height: 1}], ['patient', {id: 'patient', name: 'Patient', actor: patient, x: 100, y: 0, width: 1, height: 1}]]);
  const scene = {id: 'S', tokens: toks, grid: {distance: 5, getOffset: p => ({i: Math.floor(p.y / 100), j: Math.floor(p.x / 100)}), getTopLeftPoint: c => ({x: c.j * 100, y: c.i * 100}), getCenterPoint: c => ({x: c.j * 100 + 50, y: c.i * 100 + 50})}};
  const world = createFoundryWorld({scene, parts: [{tokenId: 'healer', side: 'a', params: {}}, {tokenId: 'patient', side: 'a', params: {}}], rules: {}, env: {CONFIG: {DND5E}}});
  const option = {itemId: 'i1', activityId: 'a1', kind: 'heal', key: 'i1.a1', name: 'Second Wind', avg: 8};
  return {world, patient, healer, option, calls};
}

test('a Heal activity raises HP and reports what it restored (0.6.0 applied it as damage: 37 -> 24)', async () => {
  const {world, patient, option} = healWorld({hp: 37, max: 50, roll: 13});
  const res = await world.perform('healer', option, 'patient');
  assert.equal(res.ok, true);
  assert.equal(patient.system.attributes.hp.value, 50);
  assert.deepEqual(res.targetHp, {before: 37, after: 50});
  assert.equal(res.details.amount, 13);
  assert.equal(res.details.temp, 0);
});
test('a heal never goes over maximum HP and never lowers HP', async () => {
  const {world, patient, option} = healWorld({hp: 45, max: 50, roll: 20});
  const res = await world.perform('healer', option, 'patient');
  assert.equal(patient.system.attributes.hp.value, 50);
  assert.equal(res.details.amount, 5);
  const full = healWorld({hp: 50, max: 50, roll: 9});
  const r2 = await full.world.perform('healer', full.option, 'patient');
  assert.equal(full.patient.system.attributes.hp.value, 50); assert.equal(r2.details.amount, 0);
});
test('a temporary HP Heal activity (Adrenaline Rush) gives temporary HP and says so, instead of 0 HP', async () => {
  const {world, patient, option} = healWorld({hp: 21, max: 21, roll: 2, type: 'temphp'});
  const res = await world.perform('healer', {...option, name: 'Adrenaline Rush'}, 'patient');
  assert.equal(patient.system.attributes.hp.value, 21);
  assert.equal(patient.system.attributes.hp.temp, 2);
  assert.equal(res.details.amount, 0); assert.equal(res.details.temp, 2);
  const text = describe({kind: 'heal', actor: {name: 'FaceStomper'}, target: {name: 'Bren Halvek'}, option: 'Adrenaline Rush', targetHp: res.targetHp, ...res.details, why: ''}).text;
  assert.match(text, /gives 2 temporary HP/); assert.doesNotMatch(text, /heals 0|21 -> 21/);
});
test('temporary HP from a heal does not replace higher temporary HP the target already has', async () => {
  const {world, patient, option} = healWorld({hp: 21, max: 21, temp: 5, roll: 2, type: 'temphp'});
  const res = await world.perform('healer', option, 'patient');
  assert.equal(patient.system.attributes.hp.temp, 5); assert.equal(res.details.temp, 0);
});
test('healing a creature at 0 HP raises it and does not count as damage taken at 0 HP', async () => {
  const {world, patient, option, calls} = healWorld({downed: true, max: 30, roll: 7});
  const res = await world.perform('healer', option, 'patient');
  assert.equal(patient.system.attributes.hp.value, 7);
  assert.equal(res.details.amount, 7);
  assert.ok(!calls.some(c => c[0] === 'update' && 'system.attributes.death.failure' in c[2]), 'no failed death save is added by a heal');
});
test('damage through the same path is unchanged: positive values, dnd5e subtracts', async () => {
  const {world, patient, healer} = healWorld({hp: 40, max: 50});
  const atk = {id: 'a2', async use() { return {ok: true}; }, async rollAttack() { return [{total: 25, isCritical: false, isFumble: false, options: {}}]; }, async rollDamage() { return [{total: 9, options: {type: 'slashing'}}]; }, damage: {parts: [1]}};
  healer.items.set('i2', {system: {activities: new Map([['a2', atk]])}});
  const res = await world.perform('healer', {itemId: 'i2', activityId: 'a2', kind: 'attack', key: 'i2.a2', name: 'Slash', melee: true, avg: 9}, 'patient');
  assert.equal(patient.system.attributes.hp.value, 31); assert.equal(res.details.damage, 9);
});

/* ---------- 2. Multiattack variants and movement ---------- */
const greatsword = {key: 'gs', name: 'Greatsword', kind: 'attack', slot: 'action', melee: true, reach: 5, range: 5, leveled: false, toHit: 7, avg: 13, affordable: true};
const crossbow = {key: 'xb', name: 'Light Crossbow', kind: 'attack', slot: 'action', melee: false, reach: 5, range: 80, leveled: false, toHit: 5, avg: 6.5, affordable: true};
const maelinMulti = (over = {}) => ({key: 'multi', name: 'Multiattack', kind: 'multi', slot: 'action', melee: true, leveled: false, affordable: true, variants: [[{option: greatsword, count: 3}], [{option: crossbow, count: 3}]], ...over});
const maelin = (cell, over = {}) => creature('m', 'Maelin', 'a', cell, {hp: 60, maxHp: 60, options: [greatsword, crossbow, maelinMulti()], ...over});
const foeAt = (cell, over = {}) => creature('f', 'Pony', 'b', cell, {hp: 400, maxHp: 400, ac: 14, options: [sword], ...over});
const still = {target: 'nearest', stance: 'hold', spells: 'conserve', healBelow: 0, fleeAt: 0, prefer: 'any'};
function view(list, grid = openGrid()) {
  return {cellFt: 5, creatures: list, grid, lastTargets: new Map(), reachFor: (me, maxFt) => {
    const taken = new Map();
    for (const c of list) if (c.id !== me.id) taken.set(`${c.cell.i},${c.cell.j}`, c.side === me.side ? 'ally' : 'enemy');
    return reachable(me.cell, {maxFt, cellFt: 5}, {inBounds: grid.inBounds, blocked: grid.blocked, blockedBy: c => taken.get(`${c.i},${c.j}`) ?? null});
  }};
}
const runFight = (list, rules = {roundCap: 1}) => { const w = fakeWorld(list, {rolls: Array(80).fill(15)}); return createEngine({world: w, setup: setupFor(['a', 'b'], rules), speed: () => 'instant'}).run().then(r => ({...r, w})); };

test('rule: a variant is scored by the parts that can reach the target from where the creature stands', () => {
  const me = maelin({i: 0, j: 0}), v = view([me, foeAt({i: 0, j: 4})]);   // 15 ft gap
  const multi = me.options[2];
  assert.deepEqual(bestVariant(multi, v.creatures[1]).map(x => x.option.key), ['gs'], 'without a position every part counts: unchanged');
  const here = bestVariant(multi, v.creatures[1], {me, view: v, at: me.cell});
  assert.deepEqual(here.map(x => x.option.key), ['xb'], 'from 15 ft only the crossbow reaches');
  const next = bestVariant(multi, v.creatures[1], {me, view: v, at: {i: 0, j: 3}});
  assert.deepEqual(next.map(x => x.option.key), ['gs'], 'next to the target the greatsword variant is best');
  assert.match(expectedDamage(multi, v.creatures[1], {me, view: v, at: me.cell}).why, /3 x Light Crossbow.*cannot reach Pony from here/);
});
test('rule: when the target is already in reach, the choice and the result are unchanged', () => {
  const me = maelin({i: 0, j: 0}), foe = foeAt({i: 0, j: 1}), v = view([me, foe]);
  const c = chooseAction(me, v, 'action');
  assert.deepEqual(c.variant.map(x => x.option.key), ['gs']);
  assert.equal(planMovement(me, v).kind, 'stay');
  assert.ok(Math.abs(expectedDamage(me.options[2], foe).ev - expectedDamage(me.options[2], foe, {me, view: v, at: me.cell}).ev) < 1e-9);
});
test('movement: with the target 15 ft away, the melee variant is best, so it steps into melee reach first', () => {
  const me = maelin({i: 0, j: 0}), v = view([me, foeAt({i: 0, j: 4})]);
  const p = planMovement(me, v);
  assert.equal(p.kind, 'move'); assert.equal(p.ft, 15); assert.equal(p.dash, false);
  assert.deepEqual(p.path.at(-1), {i: 0, j: 3});
  assert.match(p.why, /best Multiattack can be used.*3 x Greatsword/);
});
test('movement: at 40 ft melee is out of reach this turn, so it stays and uses the crossbow variant', () => {
  const me = maelin({i: 0, j: 0}), foe = foeAt({i: 0, j: 9}), v = view([me, foe]);
  assert.equal(planMovement(me, v).kind, 'stay');
  assert.deepEqual(chooseAction(me, v, 'action').variant.map(x => x.option.key), ['xb']);
});
test('movement: a creature on Hold stays and shoots; a ranged-only gain below the margin does not move it', () => {
  const held = maelin({i: 0, j: 0}, {params: {target: 'nearest', stance: 'hold', spells: 'conserve', healBelow: 0, fleeAt: 0, prefer: 'any'}});
  const v = view([held, foeAt({i: 0, j: 4})]);
  assert.equal(planMovement(held, v).kind, 'stay');
  assert.deepEqual(chooseAction(held, v, 'action').variant.map(x => x.option.key), ['xb']);
  const weak = maelin({i: 0, j: 0}, {options: [{...greatsword, avg: 6}, crossbow, maelinMulti({variants: [[{option: {...greatsword, avg: 6}, count: 3}], [{option: crossbow, count: 3}]]})]});
  assert.equal(planMovement(weak, view([weak, foeAt({i: 0, j: 4})])).kind, 'stay', 'melee is not 20% better, so no move');
});
test('engine: Maelin walks up and swings 3 x Greatsword; no "no target in range" note, and he acts in round 1', async () => {
  const { w, events } = await runFight([maelin({i: 0, j: 0}), foeAt({i: 0, j: 4}, {params: still})]);
  const mine = w.log.performs.filter(p => p[0] === 'm').map(p => p[1]);
  assert.deepEqual(mine, ['gs', 'gs', 'gs']);
  assert.ok(w.log.moves.some(m => m[0] === 'm' && m[1] === 3));
  assert.ok(!events.some(e => e.kind === 'note' && /no target in range/.test(e.text)));
});
test('engine: from 40 ft he shoots 3 x Light Crossbow instead of losing the Multiattack', async () => {
  const { w, events } = await runFight([maelin({i: 0, j: 0}), foeAt({i: 0, j: 9}, {params: still})]);
  assert.deepEqual(w.log.performs.filter(p => p[0] === 'm').map(p => p[1]), ['xb', 'xb', 'xb']);
  assert.ok(!events.some(e => e.kind === 'note' && /no target in range/.test(e.text)));
});

/* ---------- 3. Log fixes ---------- */
test('log: when the planned target falls mid-Multiattack the Why says it turns to someone else', async () => {
  const beast = maelin({i: 0, j: 1});
  const pony = foeAt({i: 0, j: 0}, {hp: 3, maxHp: 3, ac: 5, params: still});
  const other = creature('g', 'Velwin', 'b', {i: 0, j: 2}, {hp: 400, maxHp: 400, ac: 5, params: still});
  const { events } = await runFight([beast, pony, other]);
  const atk = events.filter(e => e.kind === 'attack' && e.actor.id === 'm');
  assert.equal(atk[0].target.name, 'Pony');
  const later = atk.find(e => e.target.name === 'Velwin');
  assert.ok(later, 'a later attack went to Velwin');
  assert.match(later.why, /Pony is (dead|down), so Maelin targets Velwin/);
});
test('log: damage to a creature already at 0 HP says so instead of "0 -> 0 HP"', () => {
  const t = describe({kind: 'attack', actor: {name: 'A'}, target: {name: 'Velwin'}, option: 'Slam', total: 18, ac: 12, hit: true, damage: 0, damageTypes: ['slashing'], targetHp: {before: 0, after: 0}, why: ''}).text;
  assert.match(t, /Velwin was already at 0 HP/); assert.doesNotMatch(t, /0 -> 0/);
  assert.match(describe({kind: 'attack', actor: {name: 'A'}, target: {name: 'V'}, option: 'Slam', total: 18, ac: 12, hit: true, damage: 4, damageTypes: [], targetHp: {before: 9, after: 5}, why: ''}).text, /V 9 -> 5 HP/);
});
test('log: a downed or stable creature that is skipped gets a one-line note', async () => {
  const stable = creature('s', 'Velwin', 'a', {i: 3, j: 0}, {hp: 0, state: 'stable'});
  const dying = creature('d', 'Bren', 'a', {i: 4, j: 0}, {hp: 0, state: 'down', deathSaves: true});
  const foe = foeAt({i: 0, j: 9}, {params: still}), ally = creature('u', 'Mira', 'a', {i: 6, j: 0}, {hp: 400, maxHp: 400, options: [], params: still});
  const { events } = await runFight([stable, dying, foe, ally]);
  const notes = events.filter(e => e.kind === 'note').map(e => e.text);
  assert.ok(notes.includes('Velwin is unconscious and stable, so no turn.'));
  assert.ok(events.some(e => e.kind === 'deathSave' && e.actor.name === 'Bren'), 'a dying creature still rolls its death save');
  assert.ok(!notes.some(t => /Bren is/.test(t)));
});
