// 0.46.0 GM Setup > Features with Conditions saved OFF before the reload (and a retired Party stash switch kept). Mocked Foundry: logic, not the live window.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';
import {dockEntriesFor, DOCK_ENTRIES} from '../scripts/dock-entries.mjs';
const handlers = {once: new Map(), on: new Map()}; const hookLog = [];
globalThis.HTMLElement = class {};
globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor() { this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; } }}}};
const gm = {id: 'gm', name: 'Robb', isGM: true, active: true}, player = {id: 'p1', name: 'Pat', isGM: false, active: true};
const users = [gm, player]; users.get = id => users.find(u => u.id === id);
const settings = new Map(); const writes = [];
globalThis.game = {user: gm, users, settings: {register: (n, k, o) => settings.set(`${n}.${k}`, {value: o.default}), get: (n, k) => settings.get(`${n}.${k}`)?.value, set: async (n, k, v) => { writes.push(k); settings.set(`${n}.${k}`, {value: v}); }},
  modules: new Map([[ID, {id: ID, api: {}, active: true}]]), actors: Object.assign([], {get: () => null}), tables: [], messages: new Map(), socket: {emit() {}, on() {}}, i18n: {localize: k => k}};
globalThis.ui = {actors: null, notifications: {info() {}, error() {}, warn() {}}};
globalThis.Hooks = {once: (k, fn) => handlers.once.set(k, fn), on: (k, fn) => { hookLog.push(k); handlers.on.set(k, fn); return hookLog.length; }, off() {}};
globalThis.CONFIG = {DND5E: {skills: {}}, statusEffects: []};
const M = await import('../scripts/main.mjs');
handlers.once.get('init')();
// Saved data that must survive: condition settings and the stash history entry Party Fund adopts.
const keep = {conditionIcons: {prone: 'x.webp'}, conditionUnlocks: {pc1: true}, stashHistory: [{id: 'h1'}]};
for (const [k, v] of Object.entries(keep)) settings.set(`${ID}.${k}`, {value: v});
settings.set(`${ID}.features`, {value: {conditions: false, stashFund: false, bogus: true}});
writes.length = 0;
handlers.once.get('ready')();
const api = () => game.modules.get(ID).api;

test('OFF features install nothing: no hooks, no api group, no socket handler, no Dock entry', () => {
  for (const ev of ['updateActor', 'createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect']) assert.ok(!hookLog.includes(ev), ev);
  assert.ok(hookLog.includes('createChatMessage'), 'Group rolls is on');
  for (const ev of ['createItem', 'updateItem', 'deleteItem', 'dropActorSheetData']) assert.ok(!hookLog.includes(ev), `${ev}: the stash hooks are the Party Fund's`);
  assert.equal(api().conditions, undefined);
  assert.ok(api().rolls);
  for (const g of ['stash', 'embed', 'gold', 'currency', 'awardGold', 'undoGoldAward']) assert.equal(api()[g], undefined, `${g}: no Party Fund, no shim`);
  assert.equal(M.__socket.gmHandlers['remove-status'], undefined); assert.equal(M.__socket.gmHandlers['apply-status'], undefined);
  assert.equal(M.__socket.gmHandlers['stash-deposit'], undefined); assert.deepEqual(Object.keys(M.__socket.pollHandlers), []);
  assert.equal(M.__features.isInstalled('conditions'), false); assert.equal(M.__features.isInstalled('stashFund'), false, 'not a feature any more');
  assert.deepEqual(dockEntriesFor(game.settings.get(ID, 'features')).map(e => e.id), ['utilities']);
  assert.deepEqual(dockEntriesFor({}).map(e => e.id), DOCK_ENTRIES.map(e => e.id));
});
test('saved data is never touched by switching a feature off', async () => {
  await new Promise(r => setTimeout(r, 20));
  for (const [k, v] of Object.entries(keep)) assert.deepEqual(game.settings.get(ID, k), v);
  assert.ok(!writes.some(k => ['conditionIcons', 'conditionUnlocks', 'conditionControllers', 'ownersManageConditions', 'stashHistory', 'features'].includes(k)) || writes.indexOf('features') === writes.lastIndexOf('features'), 'no condition or stash setting is written');
  assert.ok(!writes.some(k => k.startsWith('condition') || k === 'stashHistory'));
});
test('partners that feature-detect see the group absent and nothing throws', () => {
  const mod = game.modules.get(ID);
  // Character Hub conditions.mjs utilitiesConditions(), Dock/Manager conditions `needs`, Locations shopsApiState, Manager shopsApi.
  const c = mod.active ? mod.api?.conditions : null;
  assert.equal(c?.contract === 'ag-utilities-conditions/1' && ['canApply', 'apply', 'canRemove', 'remove'].every(k => typeof c[k] === 'function'), false);
  assert.equal(typeof mod.api?.conditions?.toggleOverlay === 'function' || typeof mod.api?.conditions?.openOverlay === 'function', false);
  assert.equal(typeof mod.api?.conditions?.isOverlayOpen, 'undefined');
  assert.equal(mod.api?.shops, undefined, 'shops moved to Merchants'); assert.equal(mod.api?.purse, undefined, 'the purse moved to Party Fund');
});
test('the GM sees the Conditions tab and its Setup section gone, Features listed, and no crash', async () => {
  game.user = gm; const app = await api().open(); app.tab = 'setup';
  const html = await app._renderHTML();
  assert.ok(html.includes('Features') && html.includes('data-feature="conditions"'));
  assert.ok(!html.includes('data-tab="conditions"')); assert.ok(!html.includes('data-tab="inventory"'));
  assert.ok(!html.includes('Condition controllers'));
  const box = id => new RegExp(`data-feature="${id}" data-setup-field (checked)?`).exec(html)?.[1];
  assert.equal(box('conditions'), undefined); assert.equal(box('groupRolls'), 'checked');
  assert.ok(!html.includes('data-feature="stashFund"') && !html.includes('data-feature="itemTips"'));
  assert.match(html, /data-moved-pointer="ashen-gate-party-fund"[\s\S]*Ashen Gate \| Party Fund[\s\S]*Install and enable it/, 'one line says where the stash went');
});
test('the stash is not a Utilities tab: the old inventory tab falls back, the api has no stash group, and the stash settings are not touched', async () => {
  const app = await api().open(); app.tab = 'inventory'; const html = await app._renderHTML();
  assert.equal(app.tab, 'rolls'); assert.ok(!html.includes('Party Inventory'));
  assert.equal(api().stash, undefined);
  assert.deepEqual(game.settings.get(ID, 'stashHistory'), keep.stashHistory, 'the history is Party Fund\'s to adopt, here untouched');
});
test('the features api is GM only (list and set) and validates', async () => {
  game.user = player;
  assert.throws(() => api().features.list(), /GM only/);
  await assert.rejects(api().features.set('conditions', true), /GM only/);
  game.user = gm;
  const list = api().features.list();
  assert.equal(api().features.contract, 'ag-utilities-features/1');
  assert.deepEqual(list.map(f => [f.id, f.enabled, f.active]), [['groupRolls', true, true], ['rollTables', true, true], ['conditions', false, false]]);
  await assert.rejects(api().features.set('nope', true), /Unknown feature/);
  await assert.rejects(api().features.set('conditions', 'yes'), /Boolean required/);
  const r = await api().features.set('conditions', true);
  assert.equal(r.changed, true);
  assert.deepEqual(game.settings.get(ID, 'features'), {conditions: true, stashFund: false}, 'unknown keys are dropped on save; the retired Party stash switch is kept for Party Fund to read');
});
test('a switched-on feature waits for a reload: still not installed, marked as pending', async () => {
  assert.equal(api().conditions, undefined);
  game.user = gm; const app = await api().open(); app.tab = 'setup';
  const html = await app._renderHTML();
  assert.match(html, /data-feature-pending="conditions"[^>]*>Applies after reload/);
  assert.ok(!html.includes('data-tab="conditions"'));
});
test('a player cannot reach the GM Setup features through the window', async () => {
  game.user = player; await game.settings.set(ID, 'playerAccessEnabled', true);
  const app = await api().open(); app.tab = 'setup'; const html = await app._renderHTML();
  assert.ok(!html.includes('data-feature='));
  game.user = gm;
});
