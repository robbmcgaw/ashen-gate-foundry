/** 0.103.0: art export (ag-art-export/0.1). Mocked Foundry documents: proves the logic and file shape, not a live backup. */
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {MODULE_ID, exportedFields} from '../scripts/core.js';
import {sourceMetadata} from '../scripts/source-projection.mjs';
import {ART_SCHEMA, buildArtExport, normalisePath} from '../scripts/art-export.js';
import {scanWorldEdits, buildEditsFile} from '../scripts/world-edits.js';
import {collectBackup, BACKUP_TYPES, loadBackupSelection} from '../scripts/world-backup.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const clone = v => structuredClone(v);
const read = rel => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const forbidden = name => () => { throw new Error(`world write attempted: ${name}`); };
class Doc {
  constructor(documentName, raw) { this.documentName = documentName; this.raw = clone(raw); this.raw._id ??= `${documentName[0]}${Math.random().toString(36).slice(2, 8)}`; }
  get id() { return this.raw._id; }
  get uuid() { return `${this.documentName}.${this.id}`; }
  get name() { return this.raw.name; }
  get type() { return this.raw.type; }
  get folder() { return null; }
  get flags() { return this.raw.flags; }
  getFlag(scope, key) { return clone(this.raw.flags?.[scope]?.[key]); }
  toObject() { return clone(this.raw); }
}
for (const m of ['update', 'setFlag', 'unsetFlag', 'delete', 'createEmbeddedDocuments', 'updateEmbeddedDocuments', 'deleteEmbeddedDocuments']) Doc.prototype[m] = forbidden(m);

const MANIFEST = {schema_version: 'ag-foundry-import/0.1', package_id: 'PKG-TEST', version: '1.0.0'};
const rec = (id, document_type, data, over = {}) => ({id, entity_type: document_type === 'Actor' ? 'NPC' : 'Item', status: 'approved', version: '1.0.0', visibility: 'player', refs: [], provenance: {source: 'test'}, foundry: {document_type, data}, ...over});
const flagged = record => {
  const raw = clone(record.foundry.data);
  raw.flags = {...(raw.flags ?? {}), [MODULE_ID]: {source: {...sourceMetadata(record, {manifest: MANIFEST}, []), managedFields: exportedFields(record), pagesDefinition: []}}};
  return new Doc(record.foundry.document_type, raw);
};
const STOCK = 'icons/creatures/test/stock.webp';
const npc = (id, name, type = 'npc') => rec(id, 'Actor', {name, type, img: STOCK, prototypeToken: {width: 1, height: 1, texture: {src: STOCK, scaleX: 1, scaleY: 1}},
  system: {attributes: {hp: {value: 5, max: 5}}}}, {entity_type: 'NPC'});
const item = (id, name) => rec(id, 'Item', {name, type: 'loot', img: 'icons/test/a.webp', system: {quantity: 1}});
const journal = (id, name) => rec(id, 'JournalEntry', {name, img: 'icons/test/j.webp', pages: [{name: 'P', type: 'text', text: {content: 'x', format: 1}}]}, {entity_type: 'Journal'});
function world({gm = true, docs = [], scenes = []} = {}) {
  const by = name => ({contents: docs.filter(d => d.documentName === name)});
  return {user: {isGM: gm}, world: {id: 'test-world'}, modules: {get: () => null}, items: by('Item'), journal: by('JournalEntry'), actors: by('Actor'), tables: by('RollTable'), macros: by('Macro'), scenes: {contents: scenes}};
}
const snap = docs => JSON.stringify(docs.map(d => d.raw));
const row = (file, id) => file.rows.find(r => r.id === id);

test('GM only: a player is refused in the data layer', () => {
  assert.throws(() => buildArtExport(world({gm: false})), /Only the GM/);
  assert.throws(() => buildArtExport({}), /Only the GM/);
});

test('only changed art is listed; unchanged records have no row', () => {
  const same = flagged(npc('CRE-TEST-SAME', '[TEST] Same'));
  const moved = flagged(npc('CRE-TEST-MAULER', '[TEST] Mauler'));
  moved.raw.img = 'worlds/test/art/Mauler%20Portrait.webp';
  moved.raw.prototypeToken.texture.src = 'https://assets.forge-vtt.com/0000/Token%20Art/Mauler.webp';
  const file = buildArtExport(world({docs: [same, moved]}));
  assert.equal(file.schema, ART_SCHEMA);
  assert.equal(file.world, 'test-world');
  assert.equal(file.rows.length, 1);
  const r = row(file, 'CRE-TEST-MAULER');
  assert.deepEqual(Object.keys(r), ['id', 'document_type', 'name', 'img', 'token', 'prototype', 'changed']);
  assert.equal(r.document_type, 'Actor'); assert.equal(r.prototype, true);
  assert.equal(r.img, 'worlds/test/art/Mauler%20Portrait.webp');
  assert.deepEqual(r.token, {src: 'https://assets.forge-vtt.com/0000/Token%20Art/Mauler.webp', width: 1, height: 1, scale: 1});
  assert.deepEqual(r.changed, ['img', 'token.src']);
});

test('token only, size, scale and ring changes are each detected; a ring that was and is off is not art', () => {
  const a = flagged(npc('CRE-TEST-A', 'A')); a.raw.prototypeToken.width = 2; a.raw.prototypeToken.height = 2; a.raw.prototypeToken.texture.scaleX = 1.5;
  const b = flagged(npc('CRE-TEST-B', 'B')); b.raw.prototypeToken.ring = {enabled: true, colors: {ring: '#aa0000', background: '#000000'}, subject: {scale: 1.2, texture: null}, effects: 1};
  const c = flagged(npc('CRE-TEST-C', 'C')); c.raw.prototypeToken.ring = {enabled: false, colors: {ring: null, background: null}, subject: {scale: 1, texture: null}, effects: 1};
  const file = buildArtExport(world({docs: [a, b, c]}));
  assert.deepEqual(file.rows.map(r => r.id), ['CRE-TEST-A', 'CRE-TEST-B']);
  assert.deepEqual(row(file, 'CRE-TEST-A').changed, ['token.width', 'token.height', 'token.scale']);
  assert.deepEqual(row(file, 'CRE-TEST-A').token, {src: STOCK, width: 2, height: 2, scale: 1.5});
  assert.deepEqual(row(file, 'CRE-TEST-B').changed, ['token.ring']);
  assert.deepEqual(row(file, 'CRE-TEST-B').token.ring, {enabled: true, colors: {ring: '#aa0000', background: '#000000'}, subject: {scale: 1.2, texture: null}, effects: 1});
  assert.equal(row(file, 'CRE-TEST-B').img, STOCK);
});

test('Items and Journals carry img only (no token); a Manager-picked icon is not the GM art', () => {
  const i = flagged(item('ITEM-TEST-LAMP', 'Lamp')); i.raw.img = 'worlds/test/art/lamp.webp';
  const j = flagged(journal('HANDOUT-TEST-J', 'Handout')); j.raw.img = 'worlds/test/art/j.webp';
  const smart = flagged(item('ITEM-TEST-SMART', 'Smart')); smart.raw.img = 'icons/picked/by-manager.webp';
  smart.raw.flags[MODULE_ID].iconSource = 'smart'; smart.raw.flags[MODULE_ID].iconPath = 'icons/picked/by-manager.webp';
  const file = buildArtExport(world({docs: [i, j, smart]}));
  assert.deepEqual(file.rows.map(r => [r.id, r.document_type, 'token' in r]), [['HANDOUT-TEST-J', 'JournalEntry', false], ['ITEM-TEST-LAMP', 'Item', false]]);
});

test("players' characters, groups, non-imported documents, roll tables and macros are excluded", () => {
  const pc = flagged(npc('CRE-TEST-PC', 'Hero', 'character')); pc.raw.img = 'worlds/test/hero.webp';
  const group = flagged(npc('CRE-TEST-GRP', 'Party', 'group')); group.raw.img = 'worlds/test/party.webp';
  const handmade = new Doc('Actor', {name: 'Hand', type: 'npc', img: 'worlds/test/hand.webp', prototypeToken: {texture: {src: 'worlds/test/hand.webp'}}});
  const table = flagged(rec('TABLE-TEST-T', 'RollTable', {name: 'T', img: STOCK, formula: '1d6', results: []}, {entity_type: 'Table'})); table.raw.img = 'worlds/test/t.webp';
  const file = buildArtExport(world({docs: [pc, group, handmade, table]}));
  assert.deepEqual(file.rows, []);
});

test('scene tokens are never read; only the prototype token', () => {
  const a = flagged(npc('CRE-TEST-A', 'A'));
  const scenes = [{tokens: {contents: [{actorId: a.id, texture: {src: 'worlds/test/scene-token.webp'}}]}}];
  const file = buildArtExport(world({docs: [a], scenes}));
  assert.deepEqual(file.rows, []);
  assert.ok(!JSON.stringify(file).includes('scene-token'));
});

test('sorted by id, deterministic, no timestamps, and nothing is written to world data', () => {
  const docs = ['CRE-TEST-Z', 'CRE-TEST-A', 'CRE-TEST-M'].map(id => { const d = flagged(npc(id, id)); d.raw.img = `worlds/test/${id}.webp`; return d; });
  const i = flagged(item('ITEM-TEST-B', 'B')); i.raw.img = 'worlds/test/b.webp'; docs.push(i);
  const before = snap(docs), w = world({docs});
  const one = JSON.stringify(buildArtExport(w)), two = JSON.stringify(buildArtExport(w));
  assert.equal(one, two);
  assert.equal(snap(docs), before);
  assert.deepEqual(JSON.parse(one).rows.map(r => r.id), ['CRE-TEST-A', 'CRE-TEST-M', 'CRE-TEST-Z', 'ITEM-TEST-B']);
  assert.ok(!/\d{4}-\d{2}-\d{2}T/.test(one) && !/created|timestamp/.test(one));
});

test('paths: %20 and Forge URLs are kept, secret-looking query parameters are dropped', () => {
  assert.equal(normalisePath('  worlds/a%20b/c.webp '), 'worlds/a%20b/c.webp');
  assert.equal(normalisePath('https://assets.forge-vtt.com/1/x%20y.webp?v=2&token=abc&key=k'), 'https://assets.forge-vtt.com/1/x%20y.webp?v=2');
  assert.equal(normalisePath('https://x/y.webp?token=abc'), 'https://x/y.webp');
  assert.equal(normalisePath(undefined), '');
});

test('the edits file shape is unchanged: art still does not appear there', () => {
  const a = flagged(npc('CRE-TEST-A', 'A')); a.raw.img = 'worlds/test/new.webp'; a.raw.prototypeToken.texture.src = 'worlds/test/new.webp';
  const w = world({docs: [a]});
  const scan = scanWorldEdits(w, {includeUnchanged: true});
  const file = buildEditsFile(w, scan).file;
  assert.equal(file.schema, 'ag-world-edits/0.1');
  assert.ok(!JSON.stringify(file).includes('worlds/test/new.webp'));
  assert.ok(!file.records[0].changed_fields.some(f => /img|texture/.test(f)));
});

test('the backup writes world-backup/art.json, offers the box ticked, and leaves other files alone', () => {
  const a = flagged(npc('CRE-TEST-A', 'A')); a.raw.img = 'worlds/test/new.webp';
  const w = world({docs: [a]});
  assert.ok(BACKUP_TYPES.some(t => t.id === 'art' && t.label === 'Portrait and token art'));
  const plan = collectBackup(w, {selection: ['art']});
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.files.map(f => f.path), ['world-backup/art.json']);
  assert.equal(JSON.parse(plan.files[0].text).rows[0].id, 'CRE-TEST-A');
  const all = collectBackup(w);
  assert.ok(all.files.some(f => f.path === 'world-backup/art.json') && all.files.some(f => f.path === 'world-backup/manager-edits.json'));
  // A choice saved before 0.103.0 does not know the box, so it starts ticked.
  const store = {get: () => ({types: ['Item'], seen: ['Item', 'JournalEntry', 'Actor', 'RollTable', 'Macro', 'locations', 'quests', 'factions', 'shops', 'standings', 'party', 'skilltrees', 'cinders', 'ledger', 'headquarters']})};
  assert.ok(loadBackupSelection({isGM: true}, {store}).selection.includes('art'));
  assert.equal(collectBackup(world({gm: false}), {selection: ['art']}).ok, false);
});

test('api and version wiring', () => {
  assert.match(read('../scripts/main.js'), /exportArt:\(\)=>buildArtExport\(game\)/);
  const m = JSON.parse(read('../module.json'));
  assert.equal(m.version, MODULE_VERSION); assert.ok(m.download.endsWith(`/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`));
  assert.match(read('../CHANGELOG.md'), /^## 0\.102\.0 /m);
  assert.match(read('../../../docs/world-backup.md'), /art\.json/);
});
