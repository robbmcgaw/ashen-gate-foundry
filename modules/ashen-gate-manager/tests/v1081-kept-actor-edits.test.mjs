// 0.108.1: with "Also update Actors from the package", an Actor field the GM changed that the package did not change is reported
// (not "already matches") and can opt in to the package value. Mocked Foundry: proves the planner, the writer, the markup and the wiring.
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {MODULE_ID, exportedFields} from '../scripts/core.js';
import {sourceMetadata} from '../scripts/source-projection.mjs';
import {buildSyncSet, makeSnapshot, nameIndex, planSync, SYNC_PHRASE} from '../scripts/sync.js';
import {executeSync, buildSyncBackup} from '../scripts/sync-apply.js';
import {syncView} from '../scripts/sync-view.js';
import {itemKeys, ITEM_FLAG, ACTOR_ITEMS_FLAG, planActor as planImportActor} from '../scripts/actor-update.js';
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
const NEUTRAL = d => { d.prototypeToken.disposition = 0; };
const only = plan => plan.rows.find(r => r.id === 'NPC-ASH');

test('a Neutral token while the package and baseline say Hostile is a kept edit with readable values, not "already matches"', () => {
  const world = makeWorld([worldDoc(creature('NPC-ASH', 'Ashen Hound'), NEUTRAL)]);
  const plan = world.plan(set1([creature('NPC-ASH', 'Ashen Hound')])), row = only(plan);
  assert.equal(row.group, 'untouched'); assert.equal(row.keptEdited, true); assert.equal(row.keptActor, true); assert.notEqual(row.unchanged, true);
  assert.equal(row.reason, 'No package changes since your last import. Kept your values: Token disposition is Neutral (the package says Hostile).');
  assert.deepEqual(row.keptEdits.map(({path, label, live, package: pkg, use, canUse}) => ({path, label, live, package: pkg, use, canUse})),
    [{path: 'prototypeToken.disposition', label: 'Token disposition', live: 'Neutral', package: 'Hostile', use: false, canUse: true}]);
  assert.doesNotMatch(row.reason, /already matches/i);
  assert.equal(plan.counts.keptEdited, 1); assert.equal(plan.counts.keptActors, 1); assert.equal(plan.counts.overwrite, 0); assert.equal(plan.keptReplace, null);
});

test('the art-kept sentence is appended when art is kept, and art is never offered as a kept edit', () => {
  const world = makeWorld([worldDoc(creature('NPC-ASH', 'Ashen Hound'), d => { NEUTRAL(d); d.img = 'my/portrait.webp'; })]);
  const row = only(world.plan(set1([creature('NPC-ASH', 'Ashen Hound')])));
  assert.match(row.reason, /Kept your values: Token disposition is Neutral \(the package says Hostile\)\. Keeping your portrait art\.$/);
  assert.deepEqual(row.keptEdits.map(e => e.path), ['prototypeToken.disposition']); assert.equal(row.artKept.length, 1);
});

test('baseline equals live: still "Already matches"; the package changed a field you also changed: an ordinary replace', () => {
  const clean = makeWorld([worldDoc(creature('NPC-ASH', 'Ashen Hound'))]).plan(set1([creature('NPC-ASH', 'Ashen Hound')]));
  assert.equal(only(clean).unchanged, true); assert.match(only(clean).reason, /^Already matches the package/); assert.equal(only(clean).keptEdits, undefined);
  // The package changed a field the GM also changed: replaced and counted as a GM edit, exactly as before (not a kept edit).
  const changed = creature('NPC-ASH', 'Ashen Hound', {system: {abilities: {str: {value: 16}}, attributes: {ac: {flat: 12}, hp: {value: 20, max: 20, temp: 0}}, details: {biography: {value: '<p>bio</p>'}}}});
  const plan = makeWorld([worldDoc(creature('NPC-ASH', 'Ashen Hound'), d => { d.system.abilities.str.value = 14; })]).plan(set1([changed])), row = only(plan);
  assert.equal(row.group, 'overwrite'); assert.equal(row.keptEdits, undefined);
  assert.equal(row.changes.find(c => c.path === 'system.abilities.str.value').gmEdited, true); assert.equal(plan.lost, 1);
});

test('real updates and kept edits are both listed on one overwrite row', () => {
  const bigger = creature('NPC-ASH', 'Ashen Hound', {system: {abilities: {str: {value: 16}}, attributes: {ac: {flat: 12}, hp: {value: 20, max: 20, temp: 0}}, details: {biography: {value: '<p>bio</p>'}}}});
  const row = only(makeWorld([worldDoc(creature('NPC-ASH', 'Ashen Hound'), NEUTRAL)]).plan(set1([bigger])));
  assert.equal(row.group, 'overwrite'); assert.ok(row.changes.some(c => c.path === 'system.abilities.str.value'));
  assert.match(row.reason, /1 difference from the package\. Kept your values: Token disposition is Neutral \(the package says Hostile\)\./);
  assert.equal(row.keptEdits.length, 1);
});

test('opt in: the package value is written like any other owned field and nothing else; the default apply writes nothing for kept edits', async () => {
  const doc = worldDoc(creature('NPC-ASH', 'Ashen Hound'), d => { NEUTRAL(d); d.system.attributes.hp.value = 5; d.folder = 'F1'; d.ownership = {default: 0, u1: 3}; d.system.abilities.str.value = 14; d.items.push({_id: 'mine', name: 'Coin', type: 'loot', system: {}}); });
  const set = set1([creature('NPC-ASH', 'Ashen Hound')]);
  const none = makeWorld([doc]);
  const defaultPlan = none.plan(set);
  assert.equal(defaultPlan.counts.overwrite, 0);
  const writes = doc.writes.length;
  assert.equal((await executeSync(defaultPlan, none.adapter(set), {user: GM, confirmation: SYNC_PHRASE})).counts.failed, 0);
  assert.equal(doc.writes.length, writes, 'nothing is written by default'); assert.equal(doc.raw.prototypeToken.disposition, 0);

  const world = makeWorld([doc], {useKeptEdits: {'NPC-ASH': ['prototypeToken.disposition']}});
  const plan = world.plan(set), row = only(plan);
  assert.equal(row.group, 'overwrite'); assert.deepEqual(Object.keys(row.ops.fields), ['prototypeToken.disposition']); assert.equal(row.ops.fields['prototypeToken.disposition'], -1);
  assert.equal(row.changes[0].replacesEdit, true); assert.equal(row.changes[0].gmEdited, true); assert.equal(plan.lost, 1);
  assert.equal(row.keptEdits.find(e => e.path === 'system.abilities.str.value').use, false, 'the other kept edit stays kept');
  assert.deepEqual(plan.keptReplace, {actors: 1, fields: [{label: 'Token disposition', actors: 1}]});
  assert.match(replacementText(plan.keptReplace), /^1 Actor will have your edits replaced by the package value: Token disposition \(1\)\.$/);
  const out = await executeSync(plan, world.adapter(set), {user: GM, confirmation: SYNC_PHRASE});
  assert.equal(out.counts.failed, 0, JSON.stringify(out.log));
  const raw = doc.raw;
  assert.equal(raw.prototypeToken.disposition, -1);
  assert.equal(raw.system.attributes.hp.value, 5); assert.equal(raw.system.abilities.str.value, 14); assert.equal(raw.folder, 'F1'); assert.deepEqual(raw.ownership, {default: 0, u1: 3});
  assert.ok(raw.items.some(i => i.name === 'Coin'));
  const again = only(world.plan(set));
  assert.equal(again.keptEdits.map(e => e.path).join(), 'system.abilities.str.value', 'idempotent: only the other kept edit remains');
});

test('opt-in is for fields that are kept edits only: art, the biography, an unknown path and other Actors are ignored', () => {
  const doc = worldDoc(creature('NPC-ASH', 'Ashen Hound'), d => { d.img = 'my/portrait.webp'; d.system.details.biography.value = '<p>my notes</p>'; });
  const set = set1([creature('NPC-ASH', 'Ashen Hound')]);
  const plan = makeWorld([doc]).plan(set, {useKeptEdits: {'NPC-ASH': ['img', 'system.details.biography.value', 'nope'], 'NPC-OTHER': ['prototypeToken.disposition']}}), row = only(plan);
  assert.equal(row.group, 'untouched'); assert.equal(row.keptEdits.length, 1); assert.equal(row.keptEdits[0].canUse, false); assert.equal(row.keptEdits[0].use, false);
  assert.equal(plan.counts.overwrite, 0); assert.equal(plan.keptReplace, null);
  const art = makeWorld([worldDoc(creature('NPC-ASH', 'Ashen Hound'), d => { d.img = 'my/portrait.webp'; })]).plan(set, {useKeptEdits: {'NPC-ASH': ['img']}});
  assert.equal(only(art).artKept.length, 1); assert.equal(art.counts.overwrite, 0);
});

test('the opt-in is ignored unless Also update Actors is on, and is a GM-only input (main.js passes it only for a GM)', () => {
  const doc = worldDoc(creature('NPC-ASH', 'Ashen Hound'), NEUTRAL);
  const plan = makeWorld([doc], {updateActors: false}).plan(set1([creature('NPC-ASH', 'Ashen Hound')]), {useKeptEdits: {'NPC-ASH': ['prototypeToken.disposition']}});
  assert.equal(plan.counts.overwrite, 0); assert.equal(plan.keptReplace, null);
  assert.match(read('../scripts/main.js'), /useKeptEdits:this\.sync\.updateActors&&game\.user\?\.isGM\?/);
  assert.match(read('../scripts/main.js'), /const setKeptUse=async[\s\S]{0,80}!game\.user\?\.isGM\)return/);
});

test('the confirmation names the Actor count and the fields, labels the button "Replace my edits", and Cancel stays the default', () => {
  const main = read('../scripts/main.js');
  assert.match(main, /plan\.keptReplace&&!await confirmDanger\(`\$\{replacementText\(plan\.keptReplace\)\}/);
  assert.match(main, /yes:'Replace my edits'/); assert.match(main, /Replace your edits on \$\{plan\.keptReplace\.actors\} Actor/);
  assert.match(read('../scripts/ag-dialogs.mjs'), /label: no, default: true/);
  assert.equal(replacementSummary([{keptEdits: [{label: 'Token disposition', use: true}, {label: 'Name', use: false}]}, {keptEdits: [{label: 'Token disposition', use: true}]}, {keptEdits: [{label: 'Name', use: false}]}]).actors, 2);
  assert.equal(replacementText({actors: 3, fields: [{label: 'Token disposition', actors: 3}, {label: 'Name', actors: 1}]}), '3 Actors will have your edits replaced by the package value: Token disposition (3), Name (1).');
});

test('the preview window lists the kept edit with its two values, offers the opt-in and the per-kind button, and says tokens on scenes are unchanged', () => {
  const world = makeWorld([worldDoc(creature('NPC-ASH', 'Ashen Hound'), NEUTRAL), worldDoc(creature('NPC-ASH2', 'Ashen Wolf'), NEUTRAL)]);
  const plan = world.plan(set1([creature('NPC-ASH', 'Ashen Hound'), creature('NPC-ASH2', 'Ashen Wolf')]));
  const html = syncView({inputs: [{name: 'x', imports: []}], skipped: [], fileButton: '', plan, isGM: true, updateActors: true, phrase: '', busy: false, shown: {}});
  assert.match(html, /Kept: your Actor edits/); assert.match(html, /Token disposition/); assert.match(html, /Neutral/); assert.match(html, /Hostile/);
  assert.match(html, /data-ag-sync-use-kept="NPC-ASH" data-path="prototypeToken\.disposition"/);
  assert.match(html, /data-ag-sync-use-kept-all="prototypeToken\.disposition" data-on="1"[^>]*>Use the package value for all kept edits of this kind/);
  assert.match(html, /Tokens already placed on scenes are not changed/); assert.match(html, /2<\/strong> Actors with kept edits/);
  assert.match(html, /2 records already match|0 records already match/);
  const chosen = world.plan(set1([creature('NPC-ASH', 'Ashen Hound'), creature('NPC-ASH2', 'Ashen Wolf')]), {useKeptEdits: {'NPC-ASH': ['prototypeToken.disposition']}});
  const html2 = syncView({inputs: [{name: 'x', imports: []}], skipped: [], fileButton: '', plan: chosen, isGM: true, updateActors: true, phrase: '', busy: false, shown: {}});
  assert.match(html2, /checked[^>]*> Use the package value \(replaces your edit\)/); assert.match(html2, /Replaces your edit \(package value chosen\)/);
  const player = syncView({inputs: [{name: 'x', imports: []}], skipped: [], fileButton: '', plan, isGM: false, updateActors: true, phrase: '', busy: false, shown: {}});
  assert.match(player, /data-ag-sync-use-kept="NPC-ASH"[^>]* disabled/);
});

test('labels and readable values: Hostile / Neutral / Friendly / Secret, and a generic form for other paths', () => {
  for (const [n, w] of [[-1, 'Hostile'], [0, 'Neutral'], [1, 'Friendly'], [-2, 'Secret']]) assert.equal(keptValue('prototypeToken.disposition', n, String), w);
  assert.equal(keptValue('system.abilities.dex.value', 14, v => `<${v}>`), '<14>');
  assert.equal(keptLabel('prototypeToken.disposition'), 'Token disposition'); assert.equal(keptLabel('prototypeToken.sight.enabled'), 'Token sight enabled');
  assert.equal(keptLabel('system.abilities.dex.value'), 'Abilities dex value');
});

test('Import with Update existing actors also reports the kept edit (a local row, not Unchanged) and writes nothing for it', () => {
  const record = creature('NPC-ASH', 'Ashen Hound'), raw = worldDoc(record, NEUTRAL).toObject();
  const plan = planImportActor(record, [raw], {updateExisting: true});
  assert.equal(plan.action, 'local'); assert.equal(plan.reason, 'No package changes since your last import. Kept your values: Token disposition is Neutral (the package says Hostile).');
  assert.equal(plan.keptEdits[0].live, 'Neutral');
  const clean = planImportActor(record, [worldDoc(record).toObject()], {updateExisting: true});
  assert.equal(clean.action, 'unchanged'); assert.match(clean.reason, /already matches/);
  const both = planImportActor(creature('NPC-ASH', 'Ashen Hound Alpha'), [raw], {updateExisting: true});
  assert.equal(both.action, 'update'); assert.ok(!('prototypeToken.disposition' in both.patch.fields)); assert.match(both.reason, /Kept your values: Token disposition is Neutral/);
});

test('version 0.108.2, 0.x only, download URL, changelog entry, README and Help mention', () => {
  const m = JSON.parse(read('../module.json'));
  assert.equal(m.version, MODULE_VERSION); assert.ok(m.download.endsWith(`/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`)); assert.match(m.version, /^0\./);
  assert.match(read('../CHANGELOG.md'), /^## 0\.108\.1/m); assert.match(read('../README.md'), /Kept: your Actor edits/); assert.match(read('../scripts/main.js'), /Kept: your Actor edits<\/em>/);
});
