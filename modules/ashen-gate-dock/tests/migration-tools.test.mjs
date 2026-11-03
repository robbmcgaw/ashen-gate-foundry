// Dock 0.2.0 migration step: the scene tools a player has today (docked controls, Find My Token) are listed once; the marker moves to v2; GM choices are never undone.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {registerDockSettings} from '../scripts/settings.js';
import {planMigration, runMigration, deriveDockedTools, markerVersion, describeRows} from '../scripts/presets/ashen-migration.js';
import {findTokenToolIds, FIND_TOKEN_PATTERN} from '../scripts/presets/ashen-find-token.js';
import {cleanToolPolicy, toolVisible} from '../scripts/tool-policy.js';
import {makeGame} from './helpers.mjs';

const M = 'ashen-gate-manager', D = 'ashen-gate-dock';
const mrow = (key, value) => ({key: `${M}.${key}`, value, user: null}), drow = (key, value) => ({key: `${D}.${key}`, value, user: null});
function env(rows) { const storage = fakeStorage(); const game = makeGame({isGM: true, userId: 'g1', rows, storage}); registerDockSettings({game}); return {game, storage}; }
const liveUi = tokenTools => ({controls: {controls: {tokens: {name: 'tokens', tools: {select: {name: 'select'}, target: {name: 'target'}, ruler: {name: 'ruler'}, ...tokenTools}}}}});

test('the old Find My Token rule is used only here, to list module tools explicitly; core tools are never listed', () => {
  const controls = liveUi({findMy: {name: 'findMy', title: 'FM.Title', icon: 'fa-solid fa-circle'}, locate: {name: 'locate', title: 'Locate my Token'}, crosshair: {name: 'crosshair', icon: 'fa-solid fa-crosshairs'}, other: {name: 'other', title: 'Rotate', icon: 'fa-solid fa-rotate'}}).controls.controls;
  assert.deepEqual(findTokenToolIds(controls, s => s === 'FM.Title' ? 'Find My Token' : s), ['findMy', 'locate', 'crosshair']);
  assert.ok(FIND_TOKEN_PATTERN.test('Find My Token'));
  const none = findTokenToolIds({tokens: {name: 'tokens', tools: {select: {name: 'select'}, ruler: {name: 'ruler', icon: 'fa-crosshairs'}}}}); assert.deepEqual(none, [], 'core tools are skipped');
});

test('docked controls on: the derived policy keeps Select, Select Targets, Measure and the listed module tool, and hides other Tokens tools, nothing else', () => {
  const d = deriveDockedTools({ui: liveUi({findMy: {name: 'findMy', title: 'Find My Token'}, spin: {name: 'spin', title: 'Spin'}}), localize: s => s});
  const p = cleanToolPolicy(d.text);
  assert.deepEqual(d.kept, ['findMy']); assert.equal(d.checked, true);
  for (const t of ['select', 'target', 'ruler', 'findMy']) assert.equal(toolVisible(p, 'tokens', t), true, t);
  assert.equal(toolVisible(p, 'tokens', 'spin'), false); assert.equal(toolVisible(p, 'tokens', 'brand-new'), false); assert.equal(toolVisible(p, 'walls', 'wall'), true); assert.deepEqual(Object.keys(p.groups), ['tokens']);
  const blind = deriveDockedTools({ui: {}}); assert.equal(blind.checked, false); assert.deepEqual(blind.kept, []); assert.equal(toolVisible(cleanToolPolicy(blind.text), 'tokens', 'select'), true);
});

test('a v1 world (marker v1) with docked controls: the preview lists the tools, the run writes them once and moves the marker to v2', async () => {
  const e = env([mrow('dockSceneControls', true), drow('dockSceneControls', true), drow('migrationMarker', '{"v":1,"from":"0.107.0"}')]);
  const ui = liveUi({findMy: {name: 'findMy', title: 'Find My Token'}});
  const rows = planMigration({game: e.game, storage: e.storage, ui, localize: s => s}); const row = rows.find(r => r.key === 'playerTools');
  assert.equal(row.action, 'derived'); assert.match(row.note, /findMy/); assert.match(describeRows([row])[0].text, /findMy/); assert.deepEqual(e.game.calls, [], 'preview writes nothing');
  const out = await runMigration({game: e.game, storage: e.storage, ui, localize: s => s});
  assert.equal(out.failed, 0); assert.equal(toolVisible(cleanToolPolicy(e.game.settings.get(D, 'playerTools')), 'tokens', 'findMy'), true); assert.equal(markerVersion(e.game), 2);
  assert.ok(e.game.calls.every(c => c[0] === D)); assert.equal(e.game.world.filter(r => r.key.startsWith(`${M}.`)).length, 1, 'Manager rows untouched');
});

test('once only: after v2 a GM who cleared or changed the tools is never overridden; with docking off nothing is derived', async () => {
  const e = env([drow('dockSceneControls', true), drow('migrationMarker', '{"v":2,"from":null}')]);
  const rows = planMigration({game: e.game, storage: e.storage, ui: liveUi({})}); assert.equal(rows.find(r => r.key === 'playerTools').action, 'skip-unset');
  const off = env([drow('migrationMarker', '{"v":1}')]); assert.equal(planMigration({game: off.game, storage: off.storage, ui: liveUi({})}).find(r => r.key === 'playerTools').action, 'skip-unset');
  const had = env([drow('dockSceneControls', true), drow('playerTools', '{"v":1,"groups":{"walls":{"show":false}}}'), drow('migrationMarker', '{"v":1}')]);
  assert.equal(planMigration({game: had.game, storage: had.storage, ui: liveUi({})}).find(r => r.key === 'playerTools').action, 'skip-present', 'a stored policy is never overwritten');
});

test('a fresh world writes marker v2 straight away; markerVersion reads damaged text as 0', async () => {
  const e = env([]); await runMigration({game: e.game, storage: e.storage}); assert.equal(markerVersion(e.game), 2);
  assert.equal(markerVersion(env([drow('migrationMarker', '{bad')]).game), 0); assert.equal(markerVersion(env([]).game), 0);
});
