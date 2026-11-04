// Utilities files its Party Stash under Ashen Gate. Mocked Foundry world: proves the logic, not the live sidebar.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';
import {migrateFolders, planActor, STASH_PATH, SETTING} from '../scripts/folder-nesting.mjs';

function setup({journals = [], actors = [], folders = [], done = ''} = {}) {
  const fmap = new Map(folders.map(f => [f.id, f])); let n = 0;
  globalThis.Folder = {create: async d => { const f = {id: `N${++n}`, name: d.name, type: d.type, folder: d.folder ?? null}; fmap.set(f.id, f); return f; }};
  const store = new Map([[`${ID}.${SETTING}`, done]]);
  const writes = {JournalEntry: [], Actor: []};
  const mk = (name, list) => ({updateDocuments: async rows => { writes[name].push(rows); for (const r of rows) list.find(d => d.id === r._id).folder = r.folder; }});
  const game = {user: {id: 'gm', isGM: true}, users: {activeGM: {id: 'gm', isSelf: true}}, folders: fmap, journal: journals, actors,
    settings: {get: (m, k) => store.get(`${m}.${k}`), set: async (m, k, v) => { store.set(`${m}.${k}`, v); }}};
  return {game, JournalEntry: mk('JournalEntry', journals), Actor: mk('Actor', actors), writes, store, fmap};
}
const j = (id, store, folder = null) => ({id, folder, flags: {[ID]: {store}}, ownership: {default: id === 'view' ? 2 : 0}});

test('plans come from Utilities flags, never names', () => {
  assert.deepEqual(planActor({flags: {[ID]: {partyStash: true}}}), STASH_PATH);
  assert.equal(planActor({name: 'Ashen Gate | Party Stash', flags: {}}), null);
});

test('migration files the stash, never deletes or changes ownership, and is re-runnable', async () => {
  const w = setup({actors: [{id: 'stash', folder: null, flags: {[ID]: {partyStash: true}}, ownership: {default: 2}}, {id: 'pc', folder: null, flags: {}}]});
  const r = await migrateFolders(w);
  assert.deepEqual(r.actors.ids, ['stash']);
  assert.equal(w.game.actors.find(d => d.id === 'pc').folder, null);
  assert.ok([...w.fmap.values()].some(f => f.name === 'Party' && f.type === 'Actor'));
  for (const rows of w.writes.Actor) assert.ok(rows.every(row => Object.keys(row).sort().join() === '_id,folder'));
  assert.equal(w.game.actors.find(d => d.id === 'stash').ownership.default, 2);
  assert.equal(w.store.get(`${ID}.${SETTING}`), '1');
  assert.equal(await migrateFolders(w), null);
  const p = setup({actors: []}); p.game.user.isGM = false;
  assert.equal(await migrateFolders(p), null);
});
