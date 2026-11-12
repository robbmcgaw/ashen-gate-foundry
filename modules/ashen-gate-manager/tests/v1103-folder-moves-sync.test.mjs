import test, {beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {moveManagerFolders, planFolderMoves, FOLDER_MOVES} from '../scripts/folders.js';
import {attachFolderMoves, phraseRequired} from '../scripts/sync.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const read = rel => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const doc = (id, sourceId) => ({id, name: `[TEST] ${id}`, flags: {'ashen-gate-manager': sourceId ? {source: {sourceId}} : {}}});
let n = 0;
const folder = (name, parent = null, contents = [], type = 'Item') => ({id: `F${++n}`, name, type, folder: parent ? {id: parent} : null, contents});
const reg = new Map();   // one folder per type and path, so trees built by several chain() calls share their parents
const chain = (names, type = 'Item', contents = []) => { let parent = null; const out = []; names.forEach((nm, i) => { const key = `${type}:${names.slice(0, i + 1).join('/')}`; let f = reg.get(key); if (!f) { f = folder(nm, parent, [], type); reg.set(key, f); } out.push(f); parent = f.id; }); out.at(-1).contents.push(...contents); return out; };
const uniq = list => [...new Set(list)];
function world(list) {
  const state = {list: [...list], moves: [], created: []};
  const run = (opts = {}) => moveManagerFolders({folders: state.list, includeSync: true, ...opts,
    create: async data => { const f = {id: `N${++n}`, contents: [], ...data}; state.created.push(data); state.list.push(f); return f; },
    moveDocs: async (docs, folderId, type) => { state.moves.push({ids: docs.map(d => d.id), folderId, type}); for (const d of docs) for (const f of state.list) f.contents = (f.contents ?? []).filter(x => x !== d); state.list.find(f => f.id === folderId).contents.push(...docs); }});
  const pathOf = f => { const names = []; for (let x = f; x; x = state.list.find(y => y.id === (x.folder?.id ?? x.folder))) names.unshift(x.name); return names.join('/'); };
  const where = id => pathOf(state.list.find(f => (f.contents ?? []).some(d => d.id === id)));
  return {state, run, where};
}

beforeEach(() => reg.clear());
test('the table: old folder to new folder for every Sync-only move', () => {
  assert.deepEqual(FOLDER_MOVES.filter(m => m.syncOnly).map(m => [m.from.join('/'), m.to?.join('/') ?? '(per document)']), [
    ['Ashen Gate/Sandbox/Vendor Finds', 'Ashen Gate/Items/Vendor Finds'],
    ['Ashen Gate/Sandbox/Fluff Items', 'Ashen Gate/Items/Fluff Items'],
    ['Ashen Gate/Sandbox/Resister Keepsakes', 'Ashen Gate/Items/Resister Keepsakes'],
    ['Ashen Gate/Development/Professions', '(per document)'],
    ['Ashen Gate/Professions/Hunting-Skinning/Perks', 'Ashen Gate/Professions/Hunting/Perks'],
    ['Ashen Gate/Professions/Artistry/Professions', 'Ashen Gate/Professions/Definitions'],
    ['Ashen Gate/Bestiary/Approved Creatures', 'Ashen Gate/Bestiary/Ashen Creatures']]);
});

test('Sandbox, Hunting, Artistry definition and Approved Creatures documents move; the creature move needs CRE-', async () => {
  const w = world(uniq([
    ...chain(['Ashen Gate', 'Sandbox', 'Vendor Finds'], 'Item', [doc('v1', 'ITEM-TEST-V'), doc('mine', null), doc('other', 'NPC-TEST')]),
    ...chain(['Ashen Gate', 'Professions', 'Hunting-Skinning', 'Perks'], 'Item', [doc('p1', 'PERK-TEST-A')]),
    ...chain(['Ashen Gate', 'Professions', 'Artistry', 'Professions'], 'Item', [doc('def', 'PROF-ARTISTRY'), doc('notdef', 'PROF-TEST-OTHER')]),
    ...chain(['Ashen Gate', 'Bestiary', 'Approved Creatures'], 'Actor', [doc('c1', 'CRE-TEST-A'), doc('c2', 'ITEM-NOT-A-CREATURE')])]));
  const plan = planFolderMoves({folders: w.state.list});
  assert.deepEqual(plan.moves.map(m => [m.from, m.to, m.count]), [
    ['Ashen Gate/Sandbox/Vendor Finds', 'Ashen Gate/Items/Vendor Finds', 1],
    ['Ashen Gate/Professions/Hunting-Skinning/Perks', 'Ashen Gate/Professions/Hunting/Perks', 1],
    ['Ashen Gate/Professions/Artistry/Professions', 'Ashen Gate/Professions/Definitions', 1],
    ['Ashen Gate/Bestiary/Approved Creatures', 'Ashen Gate/Bestiary/Ashen Creatures', 1]]);
  assert.equal(plan.total, 4);
  const out = await w.run();
  assert.equal(out.moved.reduce((a, m) => a + m.count, 0), 4);
  assert.equal(w.where('v1'), 'Ashen Gate/Items/Vendor Finds');
  assert.equal(w.where('p1'), 'Ashen Gate/Professions/Hunting/Perks');
  assert.equal(w.where('def'), 'Ashen Gate/Professions/Definitions');
  assert.equal(w.where('c1'), 'Ashen Gate/Bestiary/Ashen Creatures');
  for (const stays of ['mine', 'other']) assert.equal(w.where(stays), 'Ashen Gate/Sandbox/Vendor Finds');
  assert.equal(w.where('notdef'), 'Ashen Gate/Professions/Artistry/Professions');
  assert.equal(w.where('c2'), 'Ashen Gate/Bestiary/Approved Creatures');
  assert.deepEqual(w.state.moves.filter(m => m.ids.includes('c1')).map(m => m.type), ['Actor'], 'the Actor move writes Actors');
});

test('Development/Professions splits by tier, profession and record kind', async () => {
  const w = world(chain(['Ashen Gate', 'Development', 'Professions'], 'Item', [
    doc('r1', 'REC-TESTA-FIELD-01'), doc('i1', 'ITEM-TESTA-FIELD-01'), doc('m1', 'MAT-TESTA-FIELD-01'), doc('m2', 'MAT-TESTA-FIELD-02'),
    doc('r2', 'REC-TESTB-FIELD-02'), doc('i2', 'ITEM-TESTB-FIELD-02'), doc('odd', 'REC-TESTA-FIELD-09'), doc('free', null)]));
  const plan = planFolderMoves({folders: w.state.list});
  assert.equal(plan.total, 6);
  await w.run();
  assert.equal(w.where('r1'), 'Ashen Gate/Professions/Tier 1 - Apprentice/Testa - Recipes');
  assert.equal(w.where('i1'), 'Ashen Gate/Professions/Tier 1 - Apprentice/Testa - Items');
  assert.equal(w.where('m1'), 'Ashen Gate/Professions/Tier 1 - Apprentice/Testa - Field Materials');
  assert.equal(w.where('m2'), 'Ashen Gate/Professions/Tier 1 - Apprentice/Testa - Field Materials', 'field materials are all Tier 1');
  assert.equal(w.where('r2'), 'Ashen Gate/Professions/Tier 2 - Journeyman/Testb - Recipes');
  assert.equal(w.where('i2'), 'Ashen Gate/Professions/Tier 2 - Journeyman/Testb - Items');
  for (const stays of ['odd', 'free']) assert.equal(w.where(stays), 'Ashen Gate/Development/Professions', 'an unknown tier or an unimported document stays');
});

test('documents the GM moved elsewhere, renamed folders and nested look-alikes are never touched', async () => {
  const mine = chain(['My Stuff'], 'Item', [doc('x', 'ITEM-TEST-MOVED')]);
  const renamed = chain(['Ashen Gate', 'Sandbox', 'Fluff Things'], 'Item', [doc('y', 'ITEM-TEST-RENAMED')]);
  const nested = chain(['Elsewhere', 'Ashen Gate', 'Sandbox', 'Fluff Items'], 'Item', [doc('z', 'ITEM-TEST-NESTED')]);
  const wrongType = chain(['Ashen Gate', 'Sandbox', 'Fluff Items'], 'Actor', [doc('a', 'ITEM-TEST-ACTOR')]);
  const w = world(uniq([...mine, ...renamed, ...nested, ...wrongType]));
  assert.equal(planFolderMoves({folders: w.state.list}).total, 0);
  const out = await w.run();
  assert.equal(out.moved.length, 0); assert.equal(w.state.moves.length, 0); assert.equal(w.state.created.length, 0);
});

test('re-runnable and never deletes: a second plan and run do nothing, the old folder stays, and the done map is not written', async () => {
  const w = world(chain(['Ashen Gate', 'Sandbox', 'Resister Keepsakes'], 'Item', [doc('k', 'ITEM-TEST-K')]));
  const oldCount = w.state.list.length;
  const first = await w.run();
  assert.equal(first.moved.length, 1);
  assert.ok(!Object.keys(first.done).some(k => FOLDER_MOVES.find(m => m.key === k)?.syncOnly), 'Sync-only moves keep no done marker');
  assert.equal(planFolderMoves({folders: w.state.list}).total, 0, 'the preview now says nothing to do');
  const made = w.state.created.length, moves = w.state.moves.length;
  const second = await w.run();
  assert.equal(second.moved.length, 0); assert.equal(w.state.created.length, made); assert.equal(w.state.moves.length, moves);
  assert.ok(w.state.list.length >= oldCount, 'no folder was deleted');
  assert.ok(w.state.list.some(f => f.name === 'Resister Keepsakes' && f.contents.length === 0), 'the old folder is left, empty');
});

test('merges into a destination that already exists', async () => {
  const dest = chain(['Ashen Gate', 'Items', 'Fluff Items'], 'Item', [doc('old', 'ITEM-TEST-OLD')]);
  const w = world(uniq([...dest, ...chain(['Ashen Gate', 'Sandbox', 'Fluff Items'], 'Item', [doc('new', 'ITEM-TEST-NEW')])]));
  const before = w.state.list.length;
  await w.run();
  assert.equal(w.state.list.length, before, 'no folder was created');
  assert.deepEqual(dest[2].contents.map(d => d.id).sort(), ['new', 'old']);
});

test('the startup run leaves Sync-only moves for Sync: they are not run without includeSync', async () => {
  const w = world(chain(['Ashen Gate', 'Sandbox', 'Vendor Finds'], 'Item', [doc('v', 'ITEM-TEST-V')]));
  const out = await w.run({includeSync: false});
  assert.equal(out.moved.length, 0);
  assert.equal(planFolderMoves({folders: w.state.list}).total, 1, 'still waiting for Sync, and previewed');
});

test('the plan carries the count, the label and no typed phrase when the moves are all it does', () => {
  const base = () => ({ok: true, errors: [], rows: [], records: 0, counts: {delete: 0, archive: 0, restore: 0, metadataRefreshes: 0, supersedeFiles: 0}, buttonLabel: 'Apply changes'});
  const only = attachFolderMoves(base(), {total: 3, moves: [{from: 'A', to: 'B', count: 3, type: 'Item'}]});
  assert.equal(only.counts.folderMoves, 3); assert.equal(only.foldersOnly, true); assert.equal(phraseRequired(only), false);
  assert.equal(only.buttonLabel, 'Move 3 documents to their new folders');
  const mixed = base(); mixed.records = 2; mixed.rows = [{group: 'create'}]; mixed.buttonLabel = 'Create 2 records';
  const m = attachFolderMoves(mixed, {total: 1, moves: [{from: 'A', to: 'B', count: 1, type: 'Item'}]});
  assert.equal(m.foldersOnly, false); assert.equal(phraseRequired(m), true); assert.match(m.buttonLabel, /^Create 2 records and move 1 document to their new folders$/);
  const none = attachFolderMoves(base(), {total: 0, moves: []});
  assert.equal(none.foldersOnly, false); assert.equal(none.counts.folderMoves, 0);
});

test('wiring: Sync previews and runs the moves; startup and Import do not run the Sync-only ones; no deletes; version and changelog', () => {
  const main = read('../scripts/main.js'), view = read('../scripts/sync-view.js'), folders = read('../scripts/folders.js');
  assert.match(main, /attachFolderMoves\(this\.sync\.plan,planFolderMoves\(\{folders:game\.folders\}\)\)/);
  assert.match(main, /runFolderRenames\(\{includeSync:true\}\)/);
  assert.equal((main.match(/runFolderRenames\(\)/g) ?? []).length, 2, 'startup and Import call it without the Sync-only moves');
  assert.match(main, /Doc\.updateDocuments\(docs\.slice\(i,i\+25\)/);
  assert.match(view, /group\('Folder moves'/); assert.match(view, /folder move/);
  assert.doesNotMatch(folders.slice(folders.indexOf('FOLDER_MOVES')), /\.delete\(/);
  assert.equal(JSON.parse(read('../module.json')).version, MODULE_VERSION);
  assert.match(read('../CHANGELOG.md'), new RegExp(String.raw`^## ${MODULE_VERSION_RE} `));
});
