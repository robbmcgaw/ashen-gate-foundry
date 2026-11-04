import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSyncSet, planSync} from '../scripts/sync.js';
import {bindPackageLinks, whyNoTarget} from '../scripts/link-binding.js';

// Mocked Foundry: proves the planner and link-binding logic, not the live Forge world.
const M = 'ashen-gate-manager';
const item = (id, name, extra = {}) => ({id, entity_type: 'Item', status: 'approved', version: '1', visibility: 'player', scope: 'generic_rules', provenance: {sources: ['test']}, refs: [], name,
  core_ref: {name: 'Potion of Healing', source: "DMG'24", type: 'consumable'}, foundry: {document_type: 'Item', data: {name, type: 'consumable', system: {type: {value: 'potion'}}}}, ...extra});
const recipe = (id, name, target) => ({id, entity_type: 'Recipe', status: 'approved', version: '1', visibility: 'player', scope: 'generic_rules', provenance: {sources: ['test']}, name,
  refs: [{relation: 'produces', target_id: target, mode: 'required'}], foundry: {document_type: 'Item', data: {name: `Recipe: ${name}`, type: 'loot', system: {}}}});
const pkg = records => ({manifest: {schema_version: 'ag-foundry-import/0.2', package_id: 'TEST-CRAFT', version: '1.0.0'}, records});
const set = records => buildSyncSet([{filename: 'a.json', origin: 'a.json', kind: 'manager', payload: pkg(records)}]);

const ITEM = 'ITEM-TEST-HEALING-DRAUGHT', REC = 'REC-TEST-HEALING-DRAUGHT';
const records = [item(ITEM, '[TEST] Healing Draught'), recipe(REC, '[TEST] Healing Draught', ITEM)];

function doc(id, sourceId, name, {archived = false, core = false} = {}) {
  const flags = {[M]: {source: {sourceId, visibility: 'player'}, ...(archived ? {lifecycle: {archived: true}} : {}), ...(core ? {coreLink: {adopted: true, uuid: 'Compendium.dnd5e.equipment24.Item.abc'}} : {})}};
  return {id, name, documentName: 'Item', uuid: `Item.${id}`, system: {}, flags, getFlag(scope, key) { return this.flags[scope]?.[key] ?? null; }, async update(u) { Object.assign(this, u); }};
}
const worldOf = (getDocs, updates = []) => ({moduleId: M, itemFlag: 'itemKey', moduleRecord: () => null, documents: getDocs, sourceFlag: d => d.getFlag(M, 'source'),
  async updateDocuments(name, list) { updates.push(...list); }});
const run = async (docs, {unwritten, getDocs} = {}) => {
  const log = {results: [{id: REC, action: 'create', status: 'ok'}]};
  await bindPackageLinks({records: [...records], rows: [{id: REC, action: 'create', kind: 'Item'}], log, unwritten, world: worldOf(getDocs ?? (() => docs))});
  return log.results.filter(r => r.action === 'link-sync' && r.status === 'error');
};
const recipeDoc = () => doc('r1', REC, 'Recipe: [TEST] Healing Draught');

test('an adopted core-linked consumable keeps the Ashen Gate source id and is found by the recipe', async () => {
  const errors = await run([recipeDoc(), doc('i1', ITEM, '[TEST] Healing Draught', {core: true})]);
  assert.deepEqual(errors, []);
});

test('an Item created after the index was built is found by the one re-read, not reported missing', async () => {
  let reads = 0;
  const errors = await run(null, {getDocs: () => (++reads === 1 ? [recipeDoc()] : [recipeDoc(), doc('i1', ITEM, '[TEST] Healing Draught')])});
  assert.deepEqual(errors, []);
  assert.equal(reads, 2, 'the world is re-read once, only because a required link missed');
});

test('missing target: absent from the world and from the plan says the record was not created or lost its flag', async () => {
  const [e] = await run([recipeDoc()]);
  assert.match(e.message, /Required link ITEM-TEST-HEALING-DRAUGHT: missing\. The record is in the package but no world document carries its id/);
  assert.match(e.message, /no flag|flag was lost/);
});

test('missing target: archived in Manager says to restore it', async () => {
  const [e] = await run([recipeDoc(), doc('i1', ITEM, '[TEST] Healing Draught', {archived: true})]);
  assert.match(e.message, /exists in the world but is archived in Manager; restore it/);
});

test('missing target: a plan refusal is quoted (retired id, unmanaged document with the same name)', async () => {
  const unwritten = new Map([[ITEM, 'An unmanaged document with this name exists; rename or resolve it first.']]);
  const [e] = await run([recipeDoc()], {unwritten});
  assert.match(e.message, /this run did not write it: An unmanaged document with this name exists/);
});

test('whyNoTarget: an id in no chosen file', () => {
  assert.match(whyNoTarget('ITEM-X-Y', {byId: new Map(), recordsById: new Map(), unwritten: new Map()}), /No chosen file carries this record/);
});

test('the same run again, once the Item exists, binds the recipe and creates nothing (re-runnable)', async () => {
  const docs = [recipeDoc()];
  assert.equal((await run(docs)).length, 1);
  docs.push(doc('i1', ITEM, '[TEST] Healing Draught'));
  assert.deepEqual(await run(docs), []);
  assert.equal(docs.length, 2, 'no Item was duplicated');
});

test('preview: a required link to a record the Sync refuses to write (unmanaged same-name Item) is called out', () => {
  const world = {docs: [], unflaggedNames: {Item: new Set(['[TEST] Healing Draught'])}};
  const plan = planSync(set(records), world, {includeDrafts: true});
  const itemRow = plan.rows.find(r => r.id === ITEM);
  assert.equal(itemRow.group, 'untouched');
  assert.equal(itemRow.refused, true);
  assert.ok(plan.rows.some(r => r.id === REC && r.group === 'create'), 'the recipe is still created');
  assert.ok(plan.notes.some(n => /\[TEST\] Healing Draught: its required link ITEM-TEST-HEALING-DRAUGHT/.test(n)), JSON.stringify(plan.notes));
});

test('preview: a retired id is called out the same way', () => {
  const plan = planSync(set(records), {docs: []}, {includeDrafts: true, retiredIds: new Set([ITEM])});
  assert.equal(plan.rows.find(r => r.id === ITEM).refused, true);
  assert.ok(plan.notes.some(n => /required link ITEM-TEST-HEALING-DRAUGHT .* will not bind/.test(n) && /retired|deleted by an earlier sync/.test(n)), JSON.stringify(plan.notes));
});

test('preview: no note when the Item is written normally', () => {
  const plan = planSync(set(records), {docs: []}, {includeDrafts: true});
  assert.ok(!plan.notes.some(n => /will not bind/.test(n)));
});
