// 0.110.0: the Actor update path carries package-owned ActiveEffects on embedded Items and the activity links. Mocked Foundry.
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {MODULE_ID, exportedFields} from '../scripts/core.js';
import {sourceMetadata} from '../scripts/source-projection.mjs';
import {buildSyncSet, makeSnapshot, nameIndex, planSync, SYNC_PHRASE} from '../scripts/sync.js';
import {executeSync, buildSyncBackup} from '../scripts/sync-apply.js';
import {syncView} from '../scripts/sync-view.js';
import {itemKeys, ITEM_FLAG, ACTOR_ITEMS_FLAG, planActor as planImportActor, applyActorUpdate} from '../scripts/actor-update.js';
import {planEmbeddedEffects, effectPath} from '../scripts/actor-item-effects.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const GM = {isGM: true}, clone = v => structuredClone(v), isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const read = rel => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
function expand(obj) { const out = {}; for (const [k, v] of Object.entries(obj)) { const keys = k.split('.'); let o = out; for (const part of keys.slice(0, -1)) o = o[part] ??= {}; o[keys.at(-1)] = isObj(v) ? assign(o[keys.at(-1)] ?? {}, expand(v)) : clone(v); } return out; }
function assign(a, b) { for (const [k, v] of Object.entries(b)) a[k] = isObj(v) && isObj(a[k]) ? assign(a[k], v) : clone(v); return a; }
function merge(a, b) { for (const [k, v] of Object.entries(b)) { if (k.startsWith('-=')) { delete a[k.slice(2)]; continue; } a[k] = isObj(v) && isObj(a[k]) ? merge(a[k], v) : isObj(v) ? merge({}, v) : clone(v); } return a; }
let ids = 0;
class Doc {
  get items() { return {get: id => { const raw = (this.raw.items ?? []).find(x => x._id === id); if (!raw) return undefined; const self = this; return {
    async createEmbeddedDocuments(n, l, o = {}) { self.writes.push({fxCreate: clone(l), keepId: o.keepId === true}); (raw.effects ??= []).push(...l.map(x => ({...clone(x), _id: o.keepId && x._id ? x._id : `r${++ids}`}))); },
    async updateEmbeddedDocuments(n, l) { self.writes.push({fxUpdate: clone(l)}); for (const u of l) merge(raw.effects.find(x => x._id === u._id), expand(u)); }}; }}; }
  constructor(raw) { this.documentName = 'Actor'; this.raw = clone(raw); this.raw._id ??= `A${++ids}`; this.writes = []; }
  get id() { return this.raw._id; } get uuid() { return `Actor.${this.id}`; } get name() { return this.raw.name; } get type() { return this.raw.type; }
  get folder() { return null; } get hasPlayerOwner() { return false; }
  getFlag(s, k) { return clone(this.raw.flags?.[s]?.[k]); } toObject() { return clone(this.raw); }
  async update(d) { this.writes.push(clone(d)); merge(this.raw, expand(d)); return this; }
  async createEmbeddedDocuments(n, l) { this.writes.push({create: n, list: clone(l)}); (this.raw.items ??= []).push(...l.map(x => ({...clone(x), _id: `e${++ids}`}))); }
  async updateEmbeddedDocuments(n, l) { this.writes.push({update: n, list: clone(l)}); for (const u of l) merge(this.raw.items.find(x => x._id === u._id), expand(u)); }
  async deleteEmbeddedDocuments(n, d) { this.writes.push({delete: n, ids: d}); this.raw.items = this.raw.items.filter(x => !d.includes(x._id)); }
}
const rec = (id, data) => ({id, entity_type: 'NPC', status: 'approved', version: '1.0.0', visibility: 'player', refs: [], provenance: {source: 'test'}, foundry: {document_type: 'Actor', data}});
const creature = (id, name, over = {}) => rec(id, {name, type: 'npc', img: 'icons/test/a.webp', prototypeToken: {disposition: -1, texture: {src: 'icons/test/a.webp'}},
  system: {abilities: {str: {value: 10}}, attributes: {ac: {flat: 12}, hp: {value: 20, max: 20, temp: 0}}, details: {biography: {value: '<p>bio</p>'}}},
  items: [{name: 'Claw', type: 'weapon', system: {description: {value: 'Claw'}, quantity: 1, uses: {spent: 0}}}], ...over});
const M1 = {schema_version: 'ag-foundry-import/0.1', package_id: 'PKG-MAIN', version: '1.0.0'};
const set1 = records => buildSyncSet([{filename: 'PKG-MAIN.json', kind: 'manager', payload: {manifest: M1, records}}]);
const worldDoc = (record, edit = () => {}) => {
  const raw = clone(record.foundry.data), keys = itemKeys(raw.items);
  raw.items = raw.items.map((it, i) => ({_id: `i${i}`, ...clone(it), flags: {[MODULE_ID]: {[ITEM_FLAG]: keys[i]}}}));
  raw.flags = {[MODULE_ID]: {source: {...sourceMetadata(record, {manifest: M1}, []), managedFields: exportedFields(record)}, [ACTOR_ITEMS_FLAG]: {version: 1}}};
  const d = new Doc(raw); edit(d.raw); return d;
};
function makeWorld(docs, extra = {}) {
  const world = {docs, downloads: []};
  const sourceOf = (record, manifest) => ({...sourceMetadata(record, {manifest}, record.refs ?? []), managedFields: exportedFields(record), pagesDefinition: []});
  const ctx = () => ({includeDrafts: true, deleteUnscoped: false, overwriteEdited: false, retiredIds: new Set(), ledger: {}, buildFlag: sourceOf, externalIds: new Set(), updateExternal: true,
    sceneActorIds: new Set(), hotbarMacroIds: new Set(), isProtectedFolder: () => false, locationIds: null, routeIds: null, specialistApi: () => null, updateActors: true, ...extra});
  world.plan = (set, over = {}) => planSync(set, {docs: docs.map(d => makeSnapshot(d, ctx())), characterCount: 0, unflaggedNames: nameIndex([])}, {...ctx(), ...over});
  world.adapter = (set, over = {}) => ({async backup(plan) { world.downloads.push(buildSyncBackup(plan)); }, async replan() { return world.plan(set); }, async create() { throw new Error('no create'); },
    docFor: row => docs.find(d => d.getFlag(MODULE_ID, 'source')?.sourceId === row.id), buildFlag: row => sourceOf(row.record, row.manifest), async bindLinks() {}, apis: {}, async retire() {}, async saveLedger() {}, ...over});
  return world;
}


const EID = 'FrightEff0000001', OTHER = 'HandMadeEff0001';
const eff = (over = {}) => ({_id: EID, name: 'Frightened', img: 'icons/svg/terror.svg', disabled: false, transfer: false, statuses: ['frightened'], duration: {seconds: 60}, changes: [], ...over});
const gaze = ({effects, link = true, extraAct = false, sys = {}} = {}) => ({name: 'Terrifying Gaze', type: 'feat', system: {description: {value: 'Gaze'},
  activities: {act1: {_id: 'act1', type: 'utility', name: 'Gaze', effects: link ? [{_id: EID}] : []}, ...(extraAct ? {act2: {_id: 'act2', type: 'heal', name: 'Mend', healing: {number: 1, denomination: 6}}} : {})}, ...sys},
  ...(effects ? {effects} : {})});
const hound = (item, { items = [] } = {}) => creature('NPC-ASH', 'Ashen Hound', {items: [{name: 'Claw', type: 'weapon', system: {description: {value: 'Claw'}, quantity: 1, uses: {spent: 0}}}, item, ...items]});
const gazeOf = d => d.raw.items.find(i => i.name === 'Terrifying Gaze');
const fxOf = d => gazeOf(d).effects ?? [];
const only = plan => plan.rows.find(r => r.id === 'NPC-ASH');
const syncRow = (doc, record, extra) => { const w = makeWorld([doc], extra); return {w, plan: w.plan(set1([record])), set: set1([record])}; };
const run = (w, plan, set) => executeSync(plan, w.adapter(set), {user: GM, confirmation: SYNC_PHRASE});
// Foundry-created Actor from `base`; `edit(gazeItemRaw, actorRaw)` then changes the live world.
const world = (base, edit = () => {}) => worldDoc(base, raw => { edit(raw.items.find(i => i.name === 'Terrifying Gaze'), raw); });
const OLD = () => hound(gaze({link: false})), NEW = () => hound(gaze({effects: [eff()], extraAct: true}));

test('missing effect is added to the live Item, the activity link and new activity come with it, and a second Sync has nothing to do (Sync)', async () => {
  const doc = world(OLD(), (it, raw) => { it.effects = [{_id: OTHER, name: 'Hand made', changes: []}]; raw.effects = [{_id: 'ActorLevelEff001', name: 'Poisoned', statuses: ['poisoned']}]; });
  const record = NEW(), {w, plan, set} = syncRow(doc, record), row = only(plan);
  assert.equal(row.group, 'overwrite'); assert.match(row.reason, /Added effects/); assert.doesNotMatch(row.reason, /already matches/i);
  assert.equal(row.ops.items.effects.length, 1); assert.equal(row.ops.items.effects[0].create.length, 1); assert.equal(row.ops.items.effects[0].update.length, 0);
  assert.ok(!row.ops.items.update.some(u => Object.keys(u).some(k => k.startsWith('effects'))), 'effects are not written through the Item update');
  const upd = row.ops.items.update.find(u => u._id === gazeOf(doc)._id);
  assert.ok(Object.keys(upd).includes('system.activities.act1.effects'), 'the activity link is carried'); assert.ok(Object.keys(upd).some(k => k.startsWith('system.activities.act2.')), 'the new activity is carried');
  const out = await run(w, plan, set);
  assert.equal(out.counts.failed, 0, JSON.stringify(out.log));
  assert.deepEqual(fxOf(doc).map(e => e._id).sort(), [EID, OTHER].sort(), 'created with its package _id; the hand-made effect is still there');
  assert.ok(doc.writes.some(x => x.fxCreate && x.keepId === true), 'written as an embedded document of the Item with keepId');
  assert.deepEqual(gazeOf(doc).system.activities.act1.effects, [{_id: EID}]); assert.equal(gazeOf(doc).system.activities.act2.type, 'heal');
  assert.equal(doc.raw.items.length, 2, 'no Item created or deleted'); assert.equal(doc.raw.effects.length, 1, 'the Actor-level effect is untouched');
  assert.equal(fxOf(doc).find(e => e._id === OTHER).name, 'Hand made');
  const again = w.plan(set1([record])), r2 = only(again);
  assert.notEqual(r2.group, 'overwrite'); assert.match(r2.reason, /already matches/i); assert.equal(again.counts.overwrite, 0);
});

test('missing is added even when the last import already had the effect (baseline equals the package)', async () => {
  const record = NEW(), doc = world(record, it => { it.effects = []; });
  const {w, plan, set} = syncRow(doc, record), row = only(plan);
  assert.equal(row.group, 'overwrite'); assert.match(row.reason, /Added effects/);
  await run(w, plan, set); assert.equal(fxOf(doc).length, 1);
  assert.equal(planImportActor(record, [world(record, it => { it.effects = []; }).toObject()], {updateExisting: true}).action, 'update');
});

test('an equal effect is a no-op', () => {
  const record = NEW(), row = only(syncRow(world(record), record).plan);
  assert.notEqual(row.group, 'overwrite'); assert.match(row.reason, /already matches/i);
});

test('the package changed an effect since the last import: it is updated field by field, nothing else on the live effect changes', async () => {
  const doc = world(NEW(), it => { it.effects[0].flags = {core: {x: 1}}; it.effects[0].tint = '#ff0000'; });
  const record = hound(gaze({effects: [eff({name: 'Terrified', changes: [{key: 'system.attributes.movement.walk', mode: 2, value: -10, priority: 20}]})], extraAct: true}));
  const {w, plan, set} = syncRow(doc, record), row = only(plan);
  assert.equal(row.group, 'overwrite'); assert.doesNotMatch(row.reason, /Added effects/);
  const u = row.ops.items.effects[0].update[0]; assert.deepEqual(Object.keys(u).sort(), ['_id', 'changes', 'name']);
  await run(w, plan, set);
  const live = fxOf(doc)[0]; assert.equal(live.name, 'Terrified'); assert.equal(live.changes[0].type, 'add'); assert.equal(live.tint, '#ff0000'); assert.deepEqual(live.flags, {core: {x: 1}});
  assert.equal(only(w.plan(set1([record]))).group === 'overwrite', false);
});

test('an effect you edited (package unchanged) is kept, listed as a kept edit, and the opt-in replaces it; nothing is deleted', async () => {
  const record = NEW(), doc = world(record, it => { it.effects[0].name = 'Mine'; it.effects.push({_id: OTHER, name: 'Hand made', changes: []}); });
  const {w, plan, set} = syncRow(doc, record), row = only(plan);
  assert.notEqual(row.group, 'overwrite'); assert.match(row.reason, /Kept your values: Frightened effect on Terrifying Gaze is /);
  assert.equal(row.keptEdits.length, 1); assert.equal(row.keptEdits[0].label, 'Frightened effect on Terrifying Gaze'); assert.equal(row.keptEdits[0].canUse, true); assert.equal(row.keptEdits[0].use, false);
  assert.equal(row.keptEdits[0].path, effectPath('feat:Terrifying Gaze', EID));
  await run(w, plan, set); assert.equal(fxOf(doc)[0].name, 'Mine');
  const w2 = makeWorld([doc], {useKeptEdits: {'NPC-ASH': [row.keptEdits[0].path]}}), p2 = w2.plan(set), r2 = only(p2);
  assert.equal(r2.group, 'overwrite'); assert.equal(r2.keptEdits[0].use, true);
  await run(w2, p2, set);
  assert.equal(fxOf(doc).find(e => e._id === EID).name, 'Frightened'); assert.equal(fxOf(doc).length, 2, 'the hand-made effect is not deleted');
  assert.equal(w2.plan(set).counts.overwrite, 0, 'idempotent after the opt-in');
});

test('the package changed and you edited: the package wins and the row says it replaces an edit', () => {
  const doc = world(NEW(), it => { it.effects[0].name = 'Mine'; });
  const record = hound(gaze({effects: [eff({name: 'Terrified'})], extraAct: true})), row = only(syncRow(doc, record).plan);
  assert.equal(row.group, 'overwrite'); assert.equal(row.ops.items.effects[0].update[0].name, 'Terrified');
});

test('a live effect the package lacks is never deleted; foreign effects and effects on Items you added are untouched', async () => {
  const doc = world(NEW(), (it, raw) => { it.effects.push({_id: OTHER, name: 'Hand made', changes: []}); raw.items.push({_id: 'mine1', name: 'My Trinket', type: 'loot', system: {}, effects: [{_id: EID, name: 'Looks like ours', changes: []}]}); });
  const {w, plan, set} = syncRow(doc, hound(gaze({effects: [eff()], extraAct: true})));
  await run(w, plan, set);
  assert.equal(fxOf(doc).length, 2); assert.equal(doc.raw.items.find(i => i._id === 'mine1').effects[0].name, 'Looks like ours');
  const none = hound(gaze({effects: [], extraAct: true})), d2 = world(NEW(), it => { it.effects.push({_id: OTHER, name: 'Hand made', changes: []}); });
  const r = only(syncRow(d2, none).plan); assert.ok(!r.ops?.items?.effects?.length);
});

test('without Also update Actors from the package, Sync does not touch Item effects', () => {
  const row = only(syncRow(world(OLD()), NEW(), {updateActors: false}).plan);
  assert.ok(!row?.ops?.items?.effects?.length);
});

test('an effect with no usable _id is reported, not carried', () => {
  const record = hound(gaze({effects: [eff({_id: undefined})], link: false})), row = only(syncRow(world(OLD()), record).plan);
  assert.ok(!row.ops?.items?.effects?.length); assert.match(JSON.stringify(row), /no usable _id/);
  const fx = planEmbeddedEffects({effects: [{_id: 'short', name: 'x'}]}, {effects: []}, null, 'feat:X'); assert.deepEqual(fx.skipped, ['x']); assert.equal(fx.create.length, 0);
});

test('Import (Update existing actors): add, idempotent, kept edit reported, package change updates, writes through the Item', async () => {
  const record = NEW(), live = () => world(OLD());
  const added = planImportActor(record, [live().toObject()], {updateExisting: true});
  assert.equal(added.action, 'update'); assert.match(added.reason, /Added effects/); assert.equal(added.patch.items.create.length, 0);
  assert.equal(added.patch.items.effects[0].create.length, 1);
  const doc = live(); doc.raw.effects = [{_id: 'ActorLevelEff001', name: 'Poisoned'}];
  await applyActorUpdate(doc, added, {user: GM, source: {sourceId: 'NPC-ASH'}});
  assert.equal(fxOf(doc).length, 1); assert.ok(doc.writes.some(x => x.fxCreate && x.keepId === true)); assert.equal(doc.raw.effects.length, 1);
  assert.deepEqual(gazeOf(doc).system.activities.act1.effects, [{_id: EID}]);
  const restamp = d => { const o = d.toObject(); o.flags[MODULE_ID].source.managedFields = exportedFields(record); return o; };
  assert.equal(planImportActor(record, [restamp(doc)], {updateExisting: true}).action, 'unchanged', 'idempotent');
  const mine = world(record, it => { it.effects[0].name = 'Mine'; }).toObject();
  const kept = planImportActor(record, [mine], {updateExisting: true});
  assert.equal(kept.action, 'local'); assert.equal(kept.keptEdits[0].label, 'Frightened effect on Terrifying Gaze');
  const newer = hound(gaze({effects: [eff({name: 'Terrified'})], extraAct: true})), changed = planImportActor(newer, [mine], {updateExisting: true});
  assert.equal(changed.action, 'update'); assert.equal(changed.patch.items.effects[0].update[0].name, 'Terrified');
  const d3 = world(record); await applyActorUpdate(d3, planImportActor(newer, [d3.toObject()], {updateExisting: true}), {user: GM, source: {sourceId: 'NPC-ASH'}});
  assert.equal(fxOf(d3)[0].name, 'Terrified');
  assert.equal(planImportActor(record, [live().toObject()], {updateExisting: false}).action, 'skipped');
});

test('create path unchanged: a new Actor carries the package effects exactly as before', () => {
  const rec = NEW(), plan = planImportActor(rec, [], {}), row = only(makeWorld([]).plan(set1([rec])));
  assert.equal(plan.action, 'create'); assert.equal(row.group, 'create'); assert.ok(!row.ops?.items?.effects);
  assert.deepEqual(rec.foundry.data.items[1].effects, [eff()]);
});

test('version 0.110.1, 0.x only, download URL, changelog entry, README and Help mention', () => {
  const m = JSON.parse(read('../module.json'));
  assert.equal(m.version, MODULE_VERSION); assert.ok(m.download.endsWith(`/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`)); assert.match(m.version, /^0\./);
  assert.match(read('../CHANGELOG.md'), new RegExp(String.raw`^## ${MODULE_VERSION_RE}`)); assert.match(read('../README.md'), /Added effects/); assert.match(read('../scripts/main.js'), /Added effects/);
});
