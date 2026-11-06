/** World records and hashing (0.18.0; the export files were removed in 0.113.0). Proves logic with mocked Foundry globals, not the live Forge UI. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {collectWorldRecords, collectModuleSections, contentHash, sortKeys, stripPlayState, isTagged} from '../scripts/world-export.js';

const M = 'ashen-gate-manager';
const mkDoc = (documentName, sourceId, name, extra = {}) => ({documentName, type: extra.type ?? 'loot', name, uuid: `${documentName}.x${sourceId}`,
  folder: extra.folder ?? null, ownership: {default: extra.access ?? 0}, system: extra.system ?? {price: 1},
  flags: {[M]: {source: {sourceId, visibility: 'gm'}}, 'ashen-gate-profession-ledger': {progress: 'SECRET-PLAY'}}, ...(extra.raw ?? {}),
  toObject() { return {system: this.system, flags: this.flags}; }});
const coll = list => ({contents: list});
function world({gm = true, items = [], modules = {}} = {}) {
  const store = new Map();
  return {user: {isGM: gm}, world: {id: 'w1', title: '[TEST] World'}, version: '14.367', system: {version: '6.0.6'},
    items: coll(items), journal: coll([]), actors: coll([]), tables: coll([]), macros: coll([]), folders: coll([]),
    modules: new Map(Object.entries(modules)),
    settings: {get: (m, k) => store.get(`${m}.${k}`), set: async (m, k, v) => { store.set(`${m}.${k}`, v); }, _store: store}};
}
/** What the old export file held, minus the file wrapper: tagged world records and the module sections. */
const collect = g => ({world: collectWorldRecords(g), modules: collectModuleSections(g)});

test('tagging: only docs with a Manager sourceId are exported, with permanent id and uuid as hint only', () => {
  const g = world({items: [mkDoc('Item', 'MAT-TEST-1', '[TEST] Ore'), {...mkDoc('Item', 'X', 'Untagged'), flags: {}}]});
  assert.equal(isTagged(g.items.contents[1]), false);
  const file = collect(g);
  assert.equal(file.world.length, 1);
  assert.equal(file.world[0].id, 'MAT-TEST-1');
  assert.match(file.world[0].uuid, /^Item\./);
  assert.equal(file.world[0].access, 'gm');
});

test('modules: missing, inactive and old modules are listed as not available; present ones export definitions', () => {
  const loc = {id: 'LOC-TEST-1', name: '[TEST] Hill', resources: [{key: 'a', exhausted: true, available: false, label: 'Ore'}], sceneUuids: ['Scene.z']};
  const g = world({modules: {
    'ashen-gate-locations': {active: true, version: '1.6.0', api: {listLocations: () => [loc]}},
    'ashen-gate-quest-manager': {active: true, version: '0.6.0', api: {}},
    'ashen-gate-factions': {active: false, version: '0.7.2', api: {getFactions: () => []}},
    'ashen-gate-headquarters': {active: true, version: '0.7.1', api: {exportState: () => ({catalog: [{id: 'FAC-1', name: '[TEST] Forge'}], inventory: [{key: 'owned'}]})}}}});
  const file = collect(g);
  assert.equal(file.modules.locations.status, 'ok');
  assert.equal(file.modules.quests.status, 'not available');
  assert.equal(file.modules.factions.reason, 'module is not active');
  assert.equal(file.modules.skill_trees.reason, 'module is not installed');
  assert.deepEqual(file.modules.headquarters.records.map(r => r.id), ['FAC-1']);
  assert.equal(file.modules.profession_ledger.records.length, 0);
});

test('no play state leaks: ledger flags, exhausted/available, scene bindings, inventory, actor sheets', () => {
  const pc = mkDoc('Actor', 'ACT-PC', '[TEST] PC', {type: 'character', system: {attributes: {hp: 99}}});
  const g = world({items: [mkDoc('Item', 'MAT-1', '[TEST] Ore')], modules: {
    'ashen-gate-locations': {active: true, api: {listLocations: () => [{id: 'LOC-1', name: 'x', resources: [{key: 'a', exhausted: true, available: false, label: 'Ore'}], loot: [{status: 'taken', label: 'Gem'}], sceneUuids: ['Scene.z']}]}},
    'ashen-gate-headquarters': {active: true, api: {exportState: () => ({catalog: [{id: 'F', name: 'F'}], inventory: [{key: 'PLAYSTATE'}], personnel: 'PLAYSTATE'})}}}});
  g.actors = coll([pc]);
  const text = JSON.stringify(collect(g));
  for (const leak of ['SECRET-PLAY', 'PLAYSTATE', 'exhausted', 'Scene.z', '"hp"', '"taken"']) assert.equal(text.includes(leak), false, leak);
  assert.ok(text.includes('actor play state'));
  assert.deepEqual(stripPlayState({a: {lock: 1, keep: 2}}), {a: {keep: 2}});
});




test('stable ordering: input order and key order do not change the file', () => {
  const docs = [mkDoc('Item', 'MAT-B', 'B'), mkDoc('Item', 'MAT-A', 'A')];
  const one = JSON.stringify(collect(world({items: docs})));
  const two = JSON.stringify(collect(world({items: [...docs].reverse()})));
  assert.equal(one, two);
  assert.deepEqual(collect(world({items: docs})).world.map(r => r.id), ['MAT-A', 'MAT-B']);
  assert.equal(JSON.stringify(sortKeys({b: 1, a: {d: 1, c: 2}})), '{"a":{"c":2,"d":1},"b":1}');
});


test('content hash is stable across key order and notices a change', () => {
  assert.equal(contentHash({x: 1, y: 2}), contentHash({y: 2, x: 1}));
  assert.notEqual(contentHash({n: 1}), contentHash({n: 2}));
});
