// 0.108.2: the Actor update path carries package-owned Item flags from an allow-list (Battle Sim multiattack). Mocked Foundry.
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {MODULE_ID, exportedFields} from '../scripts/core.js';
import {sourceMetadata} from '../scripts/source-projection.mjs';
import {buildSyncSet, makeSnapshot, nameIndex, planSync, SYNC_PHRASE} from '../scripts/sync.js';
import {executeSync, buildSyncBackup} from '../scripts/sync-apply.js';
import {syncView} from '../scripts/sync-view.js';
import {itemKeys, ITEM_FLAG, ACTOR_ITEMS_FLAG, planActor as planImportActor, applyActorUpdate} from '../scripts/actor-update.js';
import {ITEM_FLAG_NAMESPACES, planItemFlags} from '../scripts/item-flags.js';
import {keptLabel, keptValue, replacementSummary, replacementText} from '../scripts/kept-edits.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const GM = {isGM: true}, clone = v => structuredClone(v), isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const read = rel => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
function expand(obj) { const out = {}; for (const [k, v] of Object.entries(obj)) { const keys = k.split('.'); let o = out; for (const part of keys.slice(0, -1)) o = o[part] ??= {}; o[keys.at(-1)] = isObj(v) ? assign(o[keys.at(-1)] ?? {}, expand(v)) : clone(v); } return out; }
function assign(a, b) { for (const [k, v] of Object.entries(b)) a[k] = isObj(v) && isObj(a[k]) ? assign(a[k], v) : clone(v); return a; }
function merge(a, b) { for (const [k, v] of Object.entries(b)) { if (k.startsWith('-=')) { delete a[k.slice(2)]; continue; } a[k] = isObj(v) && isObj(a[k]) ? merge(a[k], v) : isObj(v) ? merge({}, v) : clone(v); } return a; }
let ids = 0;
class Doc {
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

const NS = 'ashen-gate-battle-sim', FLAG = `flags.${NS}.multiattack`;
const MA = {options: [[{attack: 'Claw', count: 2}]]}, MA2 = {options: [[{attack: 'Claw', count: 3}]]}, MINE = {options: [[{attack: 'Claw', count: 1}]]};
const withFlag = (value, extra = {}) => creature('NPC-ASH', 'Ashen Hound', {items: [
  {name: 'Claw', type: 'weapon', system: {description: {value: 'Claw'}, quantity: 1, uses: {spent: 0}}},
  {name: 'Multiattack', type: 'feat', system: {description: {value: 'Two claws'}}, flags: {[NS]: {...(value === undefined ? {} : {multiattack: value}), ...extra}}}]});
const maItem = d => d.raw.items.find(i => i.name === 'Multiattack');
const flagOf = d => maItem(d).flags?.[NS]?.multiattack;
// A world Actor imported from `baseRecord`; `edit` then changes the live Item (the migration case: baseRecord has no flag).
const only = plan => plan.rows.find(r => r.id === 'NPC-ASH');
// worldDoc keeps only Manager's flag on Items; a Foundry-created Actor also carries the package's Item flags, so put them back.
const world = (baseRecord, edit = () => {}) => worldDoc(baseRecord, raw => {
  raw.items.forEach((it, i) => { it.flags = {...clone(baseRecord.foundry.data.items[i].flags ?? {}), ...it.flags}; });
  edit(raw.items.find(i => i.name === 'Multiattack'), raw);
});
const syncRow = (doc, record) => { const w = makeWorld([doc]); return {w, plan: w.plan(set1([record])), set: set1([record])}; };

test('migration: a live Multiattack Item without the flag is filled in; the row has updates and says "Added Battle Sim data" (Sync)', async () => {
  const doc = world(withFlag(undefined)), record = withFlag(MA);
  const {w, plan, set} = syncRow(doc, record), row = only(plan);
  assert.equal(row.group, 'overwrite'); assert.match(row.reason, /Added Battle Sim data/); assert.doesNotMatch(row.reason, /already matches/i);
  assert.deepEqual(Object.keys(row.ops.items.update[0]).sort(), ['_id', FLAG]);
  assert.equal(row.ops.items.create.length, 0); assert.equal(row.ops.items.delete.length, 0);
  const out = await executeSync(plan, w.adapter(set), {user: GM, confirmation: SYNC_PHRASE});
  assert.equal(out.counts.failed, 0, JSON.stringify(out.log));
  assert.deepEqual(flagOf(doc), MA);
  assert.equal(doc.raw.items.length, 2, 'no Item created or deleted');
  assert.equal(maItem(doc).flags[MODULE_ID][ITEM_FLAG], 'feat:Multiattack', 'Manager flag untouched');
});

test('idempotent: after the fill-in a second Sync preview has nothing to do', async () => {
  const doc = world(withFlag(undefined)), record = withFlag(MA), {w, plan, set} = syncRow(doc, record);
  await executeSync(plan, w.adapter(set), {user: GM, confirmation: SYNC_PHRASE});
  const again = only(w.plan(set));
  assert.notEqual(again.group, 'overwrite'); assert.ok(!again.keptEdits?.length); assert.match(again.reason, /already matches/i);
  assert.equal(w.plan(set).counts.overwrite, 0);
});

test('missing on the live Item is filled in even when the last import already had it (baseline equals the package)', () => {
  const record = withFlag(MA), doc = world(record, it => { delete it.flags[NS]; });
  const row = only(syncRow(doc, record).plan);
  assert.equal(row.group, 'overwrite'); assert.match(row.reason, /Added Battle Sim data/);
  assert.equal(planImportActor(record, [doc.toObject()], {updateExisting: true}).action, 'update');
});

test('equal flag: no-op, the Actor already matches', () => {
  const record = withFlag(MA), row = only(syncRow(world(record), record).plan);
  assert.notEqual(row.group, 'overwrite'); assert.match(row.reason, /already matches/i);
});

test('the package changed the flag since the last import: it replaces the old value', async () => {
  const doc = world(withFlag(MA)), record = withFlag(MA2), {w, plan, set} = syncRow(doc, record), row = only(plan);
  assert.equal(row.group, 'overwrite'); assert.doesNotMatch(row.reason, /Added Battle Sim data/);
  await executeSync(plan, w.adapter(set), {user: GM, confirmation: SYNC_PHRASE});
  assert.deepEqual(flagOf(doc), MA2);
});

test('a flag you edited (package unchanged since the last import) is kept, listed as a kept edit, and opt-in replaces it', async () => {
  const record = withFlag(MA), mk = () => world(record, it => { it.flags[NS].multiattack = clone(MINE); });
  const doc = mk(), {w, plan, set} = syncRow(doc, record), row = only(plan);
  assert.notEqual(row.group, 'overwrite'); assert.match(row.reason, /Kept your values: Battle Sim multiattack on Multiattack is /); assert.doesNotMatch(row.reason, /already matches/i);
  assert.equal(row.keptEdits.length, 1); assert.equal(row.keptEdits[0].label, 'Battle Sim multiattack on Multiattack'); assert.equal(row.keptEdits[0].canUse, true); assert.equal(row.keptEdits[0].use, false);
  await executeSync(plan, w.adapter(set), {user: GM, confirmation: SYNC_PHRASE});
  assert.deepEqual(flagOf(doc), MINE, 'default run keeps it');
  const path = row.keptEdits[0].path;
  const w2 = makeWorld([doc], {useKeptEdits: {'NPC-ASH': [path]}}), p2 = w2.plan(set), r2 = only(p2);
  assert.equal(r2.group, 'overwrite'); assert.equal(r2.keptEdits[0].use, true); assert.equal(p2.keptReplace.fields[0].label, 'Battle Sim multiattack on Multiattack');
  await executeSync(p2, w2.adapter(set), {user: GM, confirmation: SYNC_PHRASE});
  assert.deepEqual(flagOf(doc), MA);
  assert.equal(w2.plan(set).counts.overwrite, 0, 'idempotent after the opt-in');
});

test('the opt-in is ignored unless Also update Actors is on: Sync without it does not touch Item flags', () => {
  const doc = world(withFlag(undefined)), w = makeWorld([doc], {updateActors: false}), row = only(w.plan(set1([withFlag(MA)])));
  assert.notEqual(row?.group, 'overwrite'); assert.ok(!row?.ops?.items?.update?.length);
});

test('only allow-listed namespaces are carried: Manager, dnd5e and other modules\' Item flags are untouched; other keys under Battle Sim are carried', async () => {
  const record = withFlag(MA, {extra: {n: 1}});
  record.foundry.data.items[1].flags = {...record.foundry.data.items[1].flags, dnd5e: {x: 2}, 'other-module': {y: 3}, [MODULE_ID]: {packageItem: 'hijack'}};
  const doc = world(withFlag(undefined), it => { it.flags.dnd5e = {x: 9}; it.flags['other-module'] = {y: 9}; });
  const {w, plan, set} = syncRow(doc, record), upd = only(plan).ops.items.update[0];
  assert.deepEqual(Object.keys(upd).sort(), ['_id', `flags.${NS}.extra`, FLAG].sort());
  await executeSync(plan, w.adapter(set), {user: GM, confirmation: SYNC_PHRASE});
  assert.equal(maItem(doc).flags.dnd5e.x, 9); assert.equal(maItem(doc).flags['other-module'].y, 9);
  assert.equal(maItem(doc).flags[MODULE_ID][ITEM_FLAG], 'feat:Multiattack'); assert.deepEqual(maItem(doc).flags[NS].extra, {n: 1});
  assert.deepEqual(Object.keys(ITEM_FLAG_NAMESPACES), [NS], 'the allow-list holds Battle Sim only');
  assert.equal(planItemFlags({flags: {dnd5e: {a: 1}}}, {flags: {}}, null).write.length, 0);
});

test('a package that lacks the flag never removes the live one; an Item missing from the world is not created for a flag', () => {
  const doc = world(withFlag(MA)), record = withFlag(undefined);
  assert.notEqual(only(syncRow(doc, record).plan).group, 'overwrite');
  const noItem = worldDoc(withFlag(undefined), raw => { raw.items = raw.items.filter(i => i.name !== 'Multiattack'); });
  const row = only(syncRow(noItem, withFlag(MA)).plan);
  assert.ok(!row.ops?.items?.update?.some(u => FLAG in u)); // a missing Item follows the existing Item rules (a baseline Item that was removed is not re-added)
});

test('Import (Update existing actors): same decisions, the kept edit is reported and nothing else changes', async () => {
  const base = withFlag(undefined), record = withFlag(MA);
  const filled = planImportActor(record, [world(base).toObject()], {updateExisting: true});
  assert.equal(filled.action, 'update'); assert.match(filled.reason, /Added Battle Sim data/); assert.equal(filled.patch.items.create.length, 0);
  assert.deepEqual(Object.keys(filled.patch.items.update[0]).sort(), ['_id', FLAG]);
  const doc = world(base);
  await applyActorUpdate(doc, filled, {user: GM, source: {sourceId: 'NPC-ASH'}});
  assert.deepEqual(flagOf(doc), MA);
  assert.equal(planImportActor(record, [{...doc.toObject(), flags: {...doc.toObject().flags, [MODULE_ID]: {...doc.toObject().flags[MODULE_ID], source: {...doc.toObject().flags[MODULE_ID].source, managedFields: exportedFields(record)}}}}], {updateExisting: true}).action, 'unchanged', 'idempotent');
  const mine = world(record, it => { it.flags[NS].multiattack = clone(MINE); }).toObject();
  const kept = planImportActor(record, [mine], {updateExisting: true});
  assert.equal(kept.action, 'local'); assert.equal(kept.keptEdits[0].label, 'Battle Sim multiattack on Multiattack');
  const changed = planImportActor(withFlag(MA2), [mine], {updateExisting: true});
  assert.equal(changed.action, 'update'); assert.equal(changed.patch.items.update[0][FLAG].options[0][0].count, 3);
  assert.equal(planImportActor(record, [world(base).toObject()], {updateExisting: false}).action, 'skipped');
});

test('create path unchanged: a new Actor gets the embedded flag from the package as before', () => {
  const rec = withFlag(MA), row = only(makeWorld([]).plan(set1([rec])));
  assert.equal(row.group, 'create');
  const plan = planImportActor(rec, [], {});
  assert.equal(plan.action, 'create');
});

test('version 0.110.1, 0.x only, download URL, changelog entry, README and Help mention', () => {
  const m = JSON.parse(read('../module.json'));
  assert.equal(m.version, MODULE_VERSION); assert.ok(m.download.endsWith(`/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`)); assert.match(m.version, /^0\./);
  assert.match(read('../CHANGELOG.md'), /^## 0\.108\.2/m); assert.match(read('../README.md'), /Added Battle Sim data/); assert.match(read('../scripts/main.js'), /Added Battle Sim data/);
});
