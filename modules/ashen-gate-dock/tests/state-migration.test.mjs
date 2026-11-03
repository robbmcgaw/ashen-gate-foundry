// Settings: read order (Dock stored, then General Manager's valid value until the copy has run, then the default) and the copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {registerDockSettings, SETTING_DEFS} from '../scripts/settings.js';
import {createDockState, CLIENT_MARKER_KEY} from '../scripts/state.js';
import {ashenSource} from '../scripts/presets/ashen-source.js';
import {planMigration, previewMigration, runMigration, describeRows} from '../scripts/presets/ashen-migration.js';
import {makeGame} from './helpers.mjs';

const M = 'ashen-gate-manager', D = 'ashen-gate-dock';
function env({isGM = true, rows = [], clientManager = {}, clientDock = {}} = {}) {
  const storage = fakeStorage();
  for (const [k, v] of Object.entries(clientManager)) storage.setItem(`${M}.${k}`, JSON.stringify(v));
  for (const [k, v] of Object.entries(clientDock)) storage.setItem(`${D}.${k}`, JSON.stringify(v));
  const game = makeGame({isGM, userId: 'g1', rows, storage});
  registerDockSettings({game});
  const state = createDockState({game, source: ashenSource, storage});
  return {game, storage, state};
}
const mrow = (key, value, user = null) => ({key: `${M}.${key}`, value, user});
const drow = (key, value, user = null) => ({key: `${D}.${key}`, value, user});
const managerSnapshot = e => JSON.stringify([e.game.world.filter(r => r.key.startsWith(`${M}.`)), [...e.storage.map].filter(([k]) => k.startsWith(`${M}.`))]);

test('defaults: today\'s Manager defaults (launchers hide is the one that is on), GM dock on, nothing else', () => {
  const s = env({isGM: false}).state.getState();
  assert.equal(s.playerDock, false); assert.equal(s.playerDockCorner, 'top-left'); assert.equal(s.dockSceneControls, false); assert.equal(s.hideSceneTools, false);
  assert.equal(s.hidePlayersList, false); assert.equal(s.collapsePlayerSidebar, false); assert.equal(s.autoCollapseSeconds, 8); assert.equal(s.pullSceneNavigationLeft, false);
  assert.equal(s.hideLaunchersWithDock, true); assert.equal(s.gmDock, true); assert.equal(s.gmDockCorner, 'top-left');
  assert.deepEqual(s.playerSidebarTabs, {keep: [], hide: [], others: 'keep'}); assert.equal(s.playerSidebarTabsSaved, false);
});

test('read-through: before any GM has copied, players see General Manager\'s values', () => {
  const e = env({isGM: false, rows: [mrow('playerDock', true), mrow('playerDockCorner', 'bottom-right'), mrow('hideLaunchersWithDock', false), mrow('autoCollapseSeconds', 30),
    mrow('hidePlayerSceneTools', true), mrow('playerSidebarTabs', JSON.stringify({keep: ['chat'], hide: ['journal'], others: 'keep'}))]});
  const s = e.state.getState();
  assert.equal(s.playerDock, true); assert.equal(s.playerDockCorner, 'bottom-right'); assert.equal(s.hideLaunchersWithDock, false); assert.equal(s.autoCollapseSeconds, 30); assert.equal(s.hideSceneTools, true);
  assert.deepEqual(s.playerSidebarTabs.hide, ['journal']); assert.equal(s.playerSidebarTabsSaved, true);
});

test('the Dock\'s own stored value always wins over General Manager\'s, even when it equals the default', () => {
  const e = env({rows: [mrow('playerDock', true), drow('playerDock', false), mrow('hideLaunchersWithDock', false), drow('hideLaunchersWithDock', true)]});
  const s = e.state.getState(); assert.equal(s.playerDock, false); assert.equal(s.hideLaunchersWithDock, true);
});

test('malformed values read as the default and are never repaired: the Dock\'s malformed value does not fall back to Manager', () => {
  const e = env({isGM: false, rows: [drow('playerDockCorner', 'nowhere'), mrow('playerDockCorner', 'bottom-left'), mrow('autoCollapseSeconds', 'soon'), mrow('playerDock', 'yes'),
    drow('playerSidebarTabs', '{broken')]});
  const s = e.state.getState();
  assert.equal(s.playerDockCorner, 'top-left'); assert.equal(s.autoCollapseSeconds, 8); assert.equal(s.playerDock, false); assert.deepEqual(s.playerSidebarTabs, {keep: [], hide: [], others: 'keep'});
  assert.deepEqual(e.game.calls, [], 'reading wrote nothing');
});

test('the migration marker ends the read-through', () => {
  const e = env({rows: [mrow('playerDock', true)]});
  assert.equal(e.state.getState().playerDock, true);
  e.game.world.push(drow('migrationMarker', '{"v":1,"from":"0.107.0"}'));
  assert.equal(e.state.getState().playerDock, false);
});

test('legacy sidebar switches (Chat only, Journals, Compendiums) read as one policy while no checklist is stored', () => {
  assert.deepEqual(env({isGM: false, rows: [mrow('chatOnlySidebar', true)]}).state.getState().playerSidebarTabs.others, 'hide');
  const j = env({isGM: false, rows: [mrow('hideJournalsTab', true), mrow('hideCompendiumsTab', true)]}).state.getState().playerSidebarTabs;
  assert.deepEqual(j.hide.sort(), ['compendium', 'journal']);
  assert.deepEqual(env({isGM: false, rows: [mrow('hideJournalsTab', true), mrow('playerSidebarTabs', JSON.stringify({keep: [], hide: [], others: 'keep'}))]}).state.getState().playerSidebarTabs.hide, [], 'a stored checklist wins');
});

test('client keys (GM dock, corner): this device\'s Manager value is read through, and the Dock\'s own wins', () => {
  const e = env({clientManager: {gmDock: false, gmDockCorner: 'bottom-left'}});
  assert.equal(e.state.read('gmDock'), false); assert.equal(e.state.read('gmDockCorner'), 'bottom-left');
  const f = env({clientManager: {gmDock: false}, clientDock: {gmDock: true}}); assert.equal(f.state.read('gmDock'), true);
});

test('user key (GM dock layout): only this user\'s row is read', () => {
  const layout = JSON.stringify({v: 1, items: []});
  assert.equal(env({rows: [mrow('gmDockLayout', layout, 'g1')]}).state.read('gmDockLayout'), layout);
  assert.equal(env({rows: [mrow('gmDockLayout', layout, 'someone-else')]}).state.read('gmDockLayout'), '');
});

test('preview: rows say copy / skip-present / skip-unset / default-invalid / derived, and nothing is written', () => {
  const e = env({rows: [mrow('playerDock', true), drow('playerDockCorner', 'top-right'), mrow('playerDockCorner', 'bottom-left'), mrow('autoCollapseSeconds', 'x'), mrow('chatOnlySidebar', true)], clientManager: {gmDock: false}});
  const rows = previewMigration({game: e.game, storage: e.storage});
  const by = Object.fromEntries(rows.map(r => [r.key, r.action]));
  assert.equal(by.playerDock, 'copy'); assert.equal(by.playerDockCorner, 'skip-present'); assert.equal(by.autoCollapseSeconds, 'default-invalid');
  assert.equal(by.playerSidebarTabs, 'derived'); assert.equal(by.hidePlayersList, 'skip-unset'); assert.equal(by.gmDock, 'copy');
  assert.ok(!rows.some(r => r.key === 'migrationMarker'));
  assert.deepEqual(e.game.calls, []);
  const words = describeRows(rows); assert.ok(words.every(r => r.name && r.text), 'plain words for every row'); assert.ok(!JSON.stringify(words).includes('playerDock'), 'no raw keys in the words');
});

test('run: copies what Manager stored, keeps what the Dock holds, writes the marker last, and never touches the Manager namespace', async () => {
  const notes = [];
  const e = env({rows: [mrow('playerDock', true), mrow('playerDockCorner', 'bottom-left'), drow('playerDockCorner', 'top-right'), mrow('gmDockLayout', '{"v":1,"items":[]}', 'g1')], clientManager: {gmDock: false}});
  const before = managerSnapshot(e);
  const out = await runMigration({game: e.game, storage: e.storage, notify: m => notes.push(m)});
  assert.equal(out.failed, 0); assert.equal(out.marker, true);
  assert.equal(e.game.settings.get(D, 'playerDock'), true); assert.equal(e.game.settings.get(D, 'playerDockCorner'), 'top-right', 'present is never overwritten');
  assert.equal(e.game.settings.get(D, 'gmDock'), false); assert.equal(e.game.settings.get(D, 'gmDockLayout'), '{"v":1,"items":[]}');
  assert.deepEqual(JSON.parse(e.game.settings.get(D, 'migrationMarker')), {v: 2, from: null});
  assert.equal(e.game.calls.at(-1)[1], 'migrationMarker', 'the marker is written after the copies');
  assert.ok(e.game.calls.every(([ns]) => ns === D), 'only the Dock namespace was written');
  assert.equal(managerSnapshot(e), before, 'Manager rows and keys are byte-identical afterwards');
  assert.equal(e.storage.getItem(CLIENT_MARKER_KEY), '1');
  assert.deepEqual(notes, ['Dock settings were copied from General Manager. Nothing changed for your players.']);
});

test('run is idempotent: a second run copies nothing, writes nothing and says nothing', async () => {
  const notes = [];
  const e = env({rows: [mrow('playerDock', true)]});
  await runMigration({game: e.game, storage: e.storage, notify: m => notes.push(m)});
  const calls = e.game.calls.length;
  const again = await runMigration({game: e.game, storage: e.storage, notify: m => notes.push(m)});
  assert.equal(again.copied, 0); assert.equal(e.game.calls.length, calls); assert.equal(notes.length, 1);
});

test('nothing stored in Manager: the run still ends cleanly with the marker and no notification', async () => {
  const notes = [];
  const e = env();
  const out = await runMigration({game: e.game, storage: e.storage, notify: m => notes.push(m)});
  assert.equal(out.copied, 0); assert.equal(out.marker, true); assert.deepEqual(notes, []);
});

test('a failed write leaves that key unset, writes no marker, and the next run retries it', async () => {
  const e = env({rows: [mrow('playerDock', true), mrow('hidePlayersList', true)]});
  const real = e.game.settings.set; let failOnce = true;
  e.game.settings.set = async (ns, key, value) => { if (key === 'playerDock' && failOnce) { failOnce = false; throw new Error('disk'); } return real.call(e.game.settings, ns, key, value); };
  const first = await runMigration({game: e.game, storage: e.storage});
  assert.equal(first.failed, 1); assert.equal(first.marker, false);
  assert.equal(e.game.world.some(r => r.key === `${D}.migrationMarker`), false);
  assert.equal(e.state.read('playerDock'), true, 'still read through in the meantime');
  const second = await runMigration({game: e.game, storage: e.storage});
  assert.equal(second.failed, 0); assert.equal(second.marker, true); assert.equal(e.game.settings.get(D, 'playerDock'), true);
});

test('replace: a confirmed run overwrites only keys whose valid Manager value differs, still reading only', async () => {
  const e = env({rows: [mrow('playerDockCorner', 'bottom-left'), drow('playerDockCorner', 'top-right'), mrow('playerDock', true), drow('playerDock', true), drow('migrationMarker', '{"v":1,"from":null}')]});
  const before = managerSnapshot(e);
  const rows = planMigration({game: e.game, storage: e.storage, replace: true});
  assert.equal(rows.find(r => r.key === 'playerDockCorner').action, 'replace'); assert.equal(rows.find(r => r.key === 'playerDock').action, 'skip-present');
  const out = await runMigration({game: e.game, storage: e.storage, replace: true});
  assert.equal(out.copied, 1); assert.equal(e.game.settings.get(D, 'playerDockCorner'), 'bottom-left'); assert.equal(managerSnapshot(e), before);
});

test('GM only: run refuses a player, and state.write refuses a player', async () => {
  const e = env({isGM: false, rows: [mrow('playerDock', true)]});
  await assert.rejects(runMigration({game: e.game, storage: e.storage}), /Only GMs/);
  await assert.rejects(e.state.write('playerDock', true), /Only GMs/);
  assert.deepEqual(e.game.calls, []);
});

test('state.write: unknown keys and values a setting cannot hold are refused; a good write is announced to subscribers', async () => {
  const e = env(); const seen = []; e.state.subscribe(s => seen.push(s.playerDockCorner));
  await assert.rejects(e.state.write('nope', 1), TypeError); await assert.rejects(e.state.write('playerDockCorner', 'sideways'), TypeError); await assert.rejects(e.state.write('autoCollapseSeconds', 'x'), TypeError);
  await e.state.write('playerDockCorner', 'bottom-right');
  assert.deepEqual(seen.at(-1), 'bottom-right');
});

test('a storage that cannot be asked falls back to Manager\'s registered setting for the read-through, and to the default otherwise', () => {
  const e = env({rows: [mrow('playerDock', true)]});
  e.game.settings.storage = new Map();
  assert.equal(e.state.read('playerDock'), false, 'cannot ask, Manager not registered: default');
  e.game.settings.register(M, 'playerDock', {scope: 'world', default: false}); e.game.world.length = 0; e.game.world.push(mrow('playerDock', true));
  assert.equal(e.state.read('playerDock'), true);
});

test('noteChange: a value Foundry announces wins at once; another user\'s layout change is ignored', () => {
  const e = env({isGM: false}); let n = 0; e.state.subscribe(() => n++);
  e.state.noteChange('playerDock', true); assert.equal(e.state.getState().playerDock, true);
  e.state.noteChange('gmDockLayout', 'x', 'other'); assert.equal(n, 1);
  e.state.noteChange('playerDock', 'garbage'); assert.equal(n, 2);
});

test('every setting is config:false and the world ones are restricted', () => {
  const regs = [];
  const game = makeGame(); const reg = game.settings.register.bind(game.settings);
  game.settings.register = (ns, key, cfg) => { regs.push([key, cfg]); reg(ns, key, cfg); };
  registerDockSettings({game});
  assert.equal(regs.length, SETTING_DEFS.length);
  for (const [key, cfg] of regs) { assert.equal(cfg.config, false, key); if (cfg.scope === 'world') assert.equal(cfg.restricted, true, key); }
});
