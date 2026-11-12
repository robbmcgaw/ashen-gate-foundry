/**
 * 0.113.2: whole-system writes (recursive:false) must not drop flags[ashen-gate-manager].source. Observed live in Foundry V14 build 367
 * with dnd5e 6.0.6: an Item updated with {img, system} and {recursive:false} came back with flags {dnd5e} only, so its Manager source
 * binding was gone and the next Sync refused the record ("An unmanaged document with this name exists"). Mocked Foundry: proves the
 * logic against that real shape, not the live UI.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createCoreLinks, LINK_FLAG, SOURCES_SETTING, LINK_HISTORY_SETTING} from '../scripts/core-links.js';
import {planRestoreCrafted, applyRestoreCrafted, undoRestoreCrafted} from '../scripts/crafted-restore.js';
import {withLiveFlags} from '../scripts/core.js';
import {nameIndex, nameLocations, planSync, buildSyncSet} from '../scripts/sync.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const M = 'ashen-gate-manager';
const GM = {isGM: true};
const setPath = (o, path, v) => {const k = path.split('.'), last = k.pop(); k.reduce((x, y) => (x[y] ??= {}), o)[last] = v;};
/** Foundry V14 + dnd5e: dnd5e adds its own flags to every change, and recursive:false then replaces the whole top-level flags object. */
async function v14update(doc, data, options) {
  const change = structuredClone(data);
  if (options?.recursive === false) {
    change.flags = {dnd5e: {}, ...(change.flags ?? {})};
    for (const [k, v] of Object.entries(change)) doc[k] = v;
  } else for (const [k, v] of Object.entries(change)) setPath(doc, k, v);
}
function mkItem({id, name, system, flags, folder = null, img = 'icons/ag.webp'}) {
  return {id, name, type: 'consumable', img, system, flags, folder, documentName: 'Item', uuid: `Item.${id}`,
    toObject() {return structuredClone({_id: this.id, name: this.name, type: this.type, img: this.img, system: this.system, flags: this.flags});},
    getFlag(s, k) {return this.flags[s]?.[k];}, async unsetFlag(s, k) {delete this.flags[s]?.[k];}};
}
const source = (id, definition) => ({sourceId: id, entityType: 'Item', definition});

test('withLiveFlags sends the live flags back, copied', () => {
  const doc = mkItem({id: 'a', name: 'A', system: {}, flags: {[M]: {source: source('ITEM-A', {})}}});
  const data = withLiveFlags(doc, {system: {x: 1}});
  assert.deepEqual(data.flags, doc.flags); assert.notEqual(data.flags, doc.flags);
  assert.deepEqual(withLiveFlags({flags: {z: 1}}, {}).flags, {z: 1}); assert.deepEqual(withLiveFlags({}, {}).flags, {});
});

test('the mock behaves like V14: a bare recursive:false write drops the source flag (the bug)', async () => {
  const doc = mkItem({id: 'a', name: 'A', system: {}, flags: {[M]: {source: source('ITEM-A', {})}}});
  await v14update(doc, {system: {x: 1}}, {recursive: false});
  assert.equal(doc.flags[M], undefined);
});

function coreWorld(ag) {
  const core = mkItem({id: 'c1', name: 'Potion of Healing', system: {quantity: 1, rarity: 'common', description: {value: '<p>Core</p>'}, source: {book: 'XPHB', rules: '2024'}}, flags: {plutonium: {source: 'XPHB'}}, img: 'icons/core.webp'});
  const items = [core, ag];
  const store = {[SOURCES_SETTING]: {}, [LINK_HISTORY_SETTING]: []};
  const game = {user: GM, items: {contents: items, get: id => items.find(i => i.id === id)}, folders: {contents: []}, packs: {contents: []},
    settings: {get: (n, k) => structuredClone(store[k]), set: async (n, k, v) => {store[k] = structuredClone(v);}}};
  return createCoreLinks({game, loadCore: async uuid => items.find(x => x.uuid === uuid)?.toObject() ?? null, update: v14update});
}

test('Core links adopt and undo keep flags[ashen-gate-manager].source, the sourceId and the link', async () => {
  const ag = mkItem({id: 'a1', name: 'Healing Draught', system: {quantity: 1, price: {value: 99}}, flags: {[M]: {source: source('ITEM-ALCHEMY-HEALING-DRAUGHT', {core_ref: {name: 'Potion of Healing'}}), ownershipBaseline: 0}}});
  const api = coreWorld(ag);
  const out = await api.apply({ids: ['a1']});
  assert.equal(out.ok, true); assert.equal(out.adopted, 1);
  assert.equal(ag.system.description.value, '<p>Core</p>', 'adopted');
  assert.equal(ag.flags[M].source.sourceId, 'ITEM-ALCHEMY-HEALING-DRAUGHT');
  assert.equal(ag.flags[M].ownershipBaseline, 0);
  assert.equal(ag.flags[M][LINK_FLAG].adopted, true);
  assert.deepEqual(nameIndex([ag]), {}, 'still a managed Item: Sync would not see an unmanaged document');
  const undo = await api.undoLast();
  assert.equal(undo.restored, 1);
  assert.equal(ag.system.price.value, 99);
  assert.equal(ag.flags[M].source.sourceId, 'ITEM-ALCHEMY-HEALING-DRAUGHT');
});

test('Restore Ashen Gate text and its undo keep the source flag', async () => {
  const stored = {description: {value: '<p>AG text</p>'}};
  const doc = mkItem({id: 'k1', name: 'Padded Bedroll', system: {quantity: 2, description: {value: '<p>Core text</p>'}},
    flags: {[M]: {source: source('ITEM-TAILORING-PADDED-BEDROLL', {core_ref: {name: 'Bedroll'}, tierId: 'apprentice', foundry: {data: {system: stored}}}), [LINK_FLAG]: {adopted: true, adoptedPaths: ['img', 'system']}}}});
  const plan = planRestoreCrafted([doc], {user: GM});
  assert.equal(plan.total, 1);
  const out = await applyRestoreCrafted(plan, {user: GM, update: v14update, yieldToUI: async () => {}, now: () => 'T'});
  assert.equal(out.restored, 1); assert.deepEqual(out.failed, []);
  assert.equal(doc.system.description.value, '<p>AG text</p>');
  assert.equal(doc.flags[M].source.sourceId, 'ITEM-TAILORING-PADDED-BEDROLL');
  const undo = await undoRestoreCrafted([doc], {user: GM, update: v14update});
  assert.equal(undo.undone, 1);
  assert.equal(doc.system.description.value, '<p>Core text</p>');
  assert.equal(doc.flags[M].source.sourceId, 'ITEM-TAILORING-PADDED-BEDROLL');
});

test('Sync names the unmanaged document that blocks a new record: folder and id', () => {
  const stray = {id: 'XYZ123', name: 'Antitoxin', documentName: 'Item', folder: {name: 'Alchemy - Items'}, getFlag: () => undefined};
  const world = {docs: [], characterCount: 0, unflaggedNames: nameIndex([stray]), unflaggedWhere: nameLocations([stray])};
  assert.deepEqual([...nameLocations([stray]).Item.get('Antitoxin')], ['Alchemy - Items, id XYZ123']);
  const record = {id: 'ITEM-ALCHEMY-ANTITOXIN', entity_type: 'Item', status: 'approved', version: '1.0.0', visibility: 'player', refs: [], provenance: {source: 'test'},
    foundry: {document_type: 'Item', data: {name: 'Antitoxin', type: 'consumable', system: {description: {value: '<p>x</p>'}}}}};
  const set = buildSyncSet([{filename: 'PKG.json', kind: 'manager', payload: {manifest: {schema_version: 'ag-foundry-import/0.1', package_id: 'PKG-MAIN', version: '1.0.0'}, records: [record]}}]);
  const ctx = {includeDrafts: true, retiredIds: new Set(), ledger: {}, buildFlag: () => ({}), externalIds: new Set(), sceneActorIds: new Set(), hotbarMacroIds: new Set(), isProtectedFolder: () => false};
  const plan = planSync(set, world, ctx);
  const row = plan.rows.find(r => r.id === record.id);
  assert.ok(row?.refused, JSON.stringify(plan.rows.map(r => [r.id, r.group, r.reason])));
  assert.equal(row.reason, 'An unmanaged document with this name exists (Alchemy - Items, id XYZ123); delete or rename it first.');
  const bare = planSync(set, {...world, unflaggedWhere: undefined}, ctx).rows.find(r => r.id === record.id);
  assert.equal(bare.reason, 'An unmanaged document with this name exists; delete or rename it first.');
});

test('module.json and the changelog carry 0.117.0', () => {
  const m = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  assert.equal(m.version, MODULE_VERSION); assert.ok(m.download.endsWith(`/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`));
});
