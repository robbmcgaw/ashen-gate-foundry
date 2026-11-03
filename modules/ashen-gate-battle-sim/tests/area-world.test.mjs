import test from 'node:test';
import assert from 'node:assert/strict';
import {createFoundryWorld, buildOption, affordable} from '../scripts/foundry-world.mjs';
import {buildReport} from '../scripts/report.mjs';
import {windowHtml} from '../scripts/view.mjs';
import {normalizeSetup} from '../scripts/plan.mjs';

globalThis.Roll = class { constructor(f) { this.f = f; } evaluateSync({maximize}) { return {total: maximize ? 12 : 6}; } };

function mk(id, hp, saveTotal) {
  const calls = [];
  const a = {id, name: id, system: {attributes: {hp: {value: hp, max: hp, temp: 0}, ac: {value: 12}, movement: {speeds: {walk: 30}}}, abilities: {}}, items: new Map(), statuses: new Set(),
    async applyDamage(d, o) { calls.push(['apply', d.reduce((n, x) => n + x.value, 0), o.multiplier]); a.system.attributes.hp.value = Math.max(0, hp - Math.floor(d.reduce((n, x) => n + x.value, 0) * o.multiplier)); },
    async rollSavingThrow(c, d, m) { calls.push(['save', c.ability, c.target, d, m]); return [{total: saveTotal}]; }, async toggleStatusEffect() {}};
  return {a, calls};
}

test('an area save: damage rolled once, one save per token, half on a success, full on a failure, none on a success with no half', async () => {
  const caster = mk('cas', 30, 0), t1 = mk('t1', 40, 5), t2 = mk('t2', 40, 18), t3 = mk('t3', 40, 18);
  let damageRolls = 0, uses = 0;
  const activity = {id: 'a1', async use() { uses++; return {ok: true}; }, async rollDamage() { damageRolls++; return [{total: 20, options: {type: 'necrotic'}}]; }, damage: {parts: [1]}};
  caster.a.items.set('i1', {system: {activities: new Map([['a1', activity]])}});
  const td = (id, x) => ({id, name: id, actor: x.a, x: 0, y: 0, width: 1, height: 1, actorLink: false});
  const toks = new Map([['cas', td('cas', caster)], ['t1', td('t1', t1)], ['t2', td('t2', t2)], ['t3', td('t3', t3)]]);
  const scene = {id: 'S', tokens: toks, grid: {distance: 5, getOffset: () => ({i: 0, j: 0}), getTopLeftPoint: () => ({x: 0, y: 0}), getCenterPoint: () => ({x: 0, y: 0})}};
  const world = createFoundryWorld({scene, parts: [...toks.keys()].map(id => ({tokenId: id, side: id === 'cas' ? 'a' : 'b', params: {}})), rules: {}, env: {CONFIG: {DND5E: {healingTypes: {}}}}});
  const half = {itemId: 'i1', activityId: 'a1', kind: 'save', key: 'k', saveAbility: 'con', saveDc: 15, onSave: 'half', avg: 20};
  const res = await world.perform('cas', half, 't1', {targetIds: ['t1', 't2', 't3']});
  assert.equal(res.ok, true);
  assert.equal(damageRolls, 1, 'one damage roll for everyone');
  assert.equal(uses, 1, 'one use');
  assert.equal(res.entries.length, 3);
  assert.deepEqual(res.entries.map(e => e.details.success), [false, true, true]);
  assert.deepEqual(res.entries.map(e => e.details.damage), [20, 10, 10]);
  assert.deepEqual([t1, t2, t3].map(t => t.calls.filter(c => c[0] === 'save').length), [1, 1, 1], 'a save per token');
  assert.ok(t2.calls.filter(c => c[0] === 'save').every(c => c[3].configure === false && c[4].create === false));
  const none = await world.perform('cas', {...half, onSave: 'none'}, 't2', {targetIds: ['t2']});
  assert.equal(none.entries[0].details.damage, 0, 'a success with no half takes nothing');
});

test('an area save activity is read with its shape; an unknown shape is skipped with a reason', () => {
  const act = (tpl, range = {value: null, units: 'self'}) => ({id: 'a', type: 'save', activation: {type: 'action'}, save: {ability: new Set(['con']), dc: {value: 15}}, damage: {onSave: 'half', parts: [{custom: {enabled: true, formula: '6d8'}}]}, target: {template: tpl}, range, getRollData: () => ({})});
  const item = {id: 'i', name: 'Ash Gout', type: 'feat', system: {}};
  const o = buildOption({getRollData: () => ({})}, item, act({type: 'cone', size: '30'})).option;
  assert.deepEqual(o.area, {shape: 'cone', size: 30, width: 5, origin: 'self'});
  assert.equal(buildOption({getRollData: () => ({})}, item, act({type: 'sphere', size: '20'}, {value: 120, units: 'ft'})).option.area.origin, 'point');
  assert.match(buildOption({getRollData: () => ({})}, item, act({type: 'wall', size: '20'})).skip, /wall area shape is not supported/);
  assert.equal(buildOption({getRollData: () => ({})}, item, act({type: ''})).option.area, null);
});

test('recharge abilities: spent uses make them unavailable until dnd5e recharges them', () => {
  const sp = {id: 'i', system: {uses: {max: 1, value: 0, recovery: [{period: 'recharge', formula: '5'}]}}};
  assert.equal(affordable({system: {}}, sp, {}), false);
  sp.system.uses.value = 1;
  assert.equal(affordable({system: {}}, sp, {}), true);
});

test('the report counts skipped actions by reason with the creatures they belong to', () => {
  const ev = [{kind: 'start', sides: [{key: 'a', name: 'A'}], creatures: []},
    {kind: 'skipped', actor: {name: 'Brood'}, what: 'Parry', reason: 'Reactions other than opportunity attacks are not used in this version.'},
    {kind: 'skipped', actor: {name: 'Dorran'}, what: 'Parry', reason: 'Reactions other than opportunity attacks are not used in this version.'},
    {kind: 'skipped', actor: {name: 'Dorran'}, what: 'Second Wind', reason: 'Utility features (Second Wind, Action Surge and similar) are not used in this version.'},
    {kind: 'end', winner: null, reason: 'x', round: 1}];
  const r = buildReport(ev);
  assert.deepEqual(r.skippedTable.map(x => [x.count, x.creatures]), [[2, ['Brood', 'Dorran']], [1, ['Dorran']]]);
  const html = windowHtml({version: '0.2.0', tab: 'results', subtab: 'scene', speed: 'watch', draft: normalizeSetup({}, []), tokens: [], counts: {}, dirty: false, running: false, run: {status: 'finished', round: 1, events: []}, report: {...r, sides: [], timeline: [], writes: []}, scene: null, simScenes: [], blocked: '', runBlocked: ''});
  assert.match(html, /Skipped actions/); assert.match(html, /<th scope="row">Reactions other than opportunity attacks/);
});
