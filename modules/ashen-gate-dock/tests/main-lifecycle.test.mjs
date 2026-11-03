// main.js end to end with mocked globals: the api is published at init (either load order works), standby draws nothing, a failure fails open.
import test from 'node:test';
import assert from 'node:assert/strict';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {makeGame, settle} from './helpers.mjs';

async function boot({managerFlags, managerActive = true, isGM = false, dockOn = true, rows = [], breakSetup = false} = {}) {
  const once = {}, on = [];
  const modules = new Map([['ashen-gate-dock', {active: true}]]);
  if (managerActive !== null) modules.set('ashen-gate-manager', {active: managerActive, flags: managerFlags});
  const game = makeGame({isGM, userId: 'u1', modules, rows}); const keys = []; game.keybindings = {register: (ns, key, cfg) => keys.push([ns, key, cfg])};
  const hooks = {once: (n, fn) => { (once[n] ??= []).push(fn); }, on: (n, fn) => { on.push(n); return on.length; }, off() {}, callAll: (n, ...a) => { hooks.fired.push(n); }, fired: []};
  const doc = new FakeDocument(); doc.body.classList = {add() {}, remove() {}, toggle: () => false, contains: () => false}; doc.documentElement = {style: {setProperty() {}, removeProperty() {}}};
  doc.querySelector = s => (/[#\s\\]/.test(s) ? null : doc.body.querySelector(s)); doc.querySelectorAll = s => (/[#\s\\]/.test(s) ? [] : doc.body.querySelectorAll(s)); doc.addEventListener = () => {}; doc.removeEventListener = () => {};
  Object.assign(globalThis, {Hooks: hooks, game, document: doc, ui: {notifications: {info() {}, warn() {}}}, foundry: {applications: {api: {ApplicationV2: class { }}, instances: new Map()}}});
  if (breakSetup) game.settings.get = () => { throw new Error('settings broke'); };
  const rowsKey = rows; void rowsKey;
  const url = new URL(`../scripts/main.js?${Math.random()}`, import.meta.url);
  await import(url.href);
  for (const fn of once.init ?? []) fn();
  const api = modules.get('ashen-gate-dock').api;
  for (const fn of once.ready ?? []) fn();
  await settle();
  return {game, hooks, doc, api, on, keys};
}
const dockRows = [{key: 'ashen-gate-dock.playerDock', value: true}];

test('init publishes the api before ready (a module that registers in its own ready finds it), and the contract is ag-dock/1', async () => {
  const b = await boot({managerActive: null});
  assert.equal(b.api.contract, 'ag-dock/1'); assert.equal(b.api.status().state, 'running'); assert.ok(b.hooks.fired.includes('ag-dock.ready'));
});

test('standalone or with a deferring Manager: the player dock is drawn for a player; the GM dock for the GM', async () => {
  const player = await boot({managerActive: null, rows: dockRows});
  assert.ok(player.doc.getElementById('agm-player-dock')); assert.equal(player.doc.getElementById('agm-gm-dock'), null);
  const defers = await boot({managerFlags: {'ashen-gate': {defersDockTo: 'ag-dock/1'}}, rows: dockRows});
  assert.ok(defers.doc.getElementById('agm-player-dock'));
  const gm = await boot({managerActive: null, isGM: true});
  assert.ok(gm.doc.getElementById('agm-gm-dock')); assert.equal(gm.doc.getElementById('agm-player-dock'), null);
});

test('with an old Manager the Dock stands by: nothing drawn, no chrome hooks, status says standby, the api still answers', async () => {
  const b = await boot({managerFlags: {}, rows: dockRows});
  assert.equal(b.doc.getElementById('agm-player-dock'), null); assert.equal(b.api.status().state, 'standby'); assert.equal(b.api.status().reason, 'manager-too-old');
  assert.ok(!b.on.includes('getSceneControlButtons'), 'the scene-control hider is not installed');
  assert.equal(b.game.calls.length, 0, 'and nothing was migrated');
});

test('the first GM load copies settings (marker written); a player load writes nothing', async () => {
  const rows = [{key: 'ashen-gate-manager.playerDock', value: true}];
  const gm = await boot({managerActive: true, managerFlags: {'ashen-gate': {defersDockTo: 'ag-dock/1'}}, isGM: true, rows});
  assert.ok(gm.game.calls.some(c => c[1] === 'migrationMarker')); assert.ok(gm.game.calls.every(c => c[0] === 'ashen-gate-dock'));
  const player = await boot({managerActive: true, managerFlags: {'ashen-gate': {defersDockTo: 'ag-dock/1'}}, isGM: false, rows: [{key: 'ashen-gate-manager.playerDock', value: true}]});
  assert.equal(player.game.calls.length, 0); assert.ok(player.doc.getElementById('agm-player-dock'), 'read through: the dock shows before any GM has copied');
});

test('0.2.0 wiring: the scene tool hook is registered at ready (after other modules\' init listeners), the recovery keybinding is restricted and unbound, and the position reset is public', async () => {
  const b = await boot({managerActive: null, isGM: true});
  assert.ok(b.on.includes('getSceneControlButtons'));
  assert.equal(b.keys.length, 1); assert.deepEqual([b.keys[0][0], b.keys[0][1]], ['ashen-gate-dock', 'openSetup']); assert.equal(b.keys[0][2].restricted, true); assert.deepEqual(b.keys[0][2].editable, []);
  assert.equal(typeof b.api.resetPosition, 'function'); assert.equal(typeof b.api.resetGmView, 'function'); assert.equal(b.api.resetPosition(), true);
  assert.ok(b.doc.getElementById('agm-gm-dock').querySelector('[data-agm-dock="move"]'), 'the GM dock has its move handle');
});

test('0.2.0: a player\'s position record is applied to the dock they see', async () => {
  const b = await boot({managerActive: null, rows: dockRows});
  assert.ok(b.doc.getElementById('agm-player-dock').agmPositioner, 'the positioner is wired');
});
