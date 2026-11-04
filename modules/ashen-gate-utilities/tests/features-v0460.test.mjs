// 0.46.0 GM Setup > Features with Conditions and Item tooltips saved OFF before the reload. Mocked Foundry: logic, not the live window.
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
// Saved data that must survive: condition settings and a stash history entry.
const keep = {conditionIcons: {prone: 'x.webp'}, conditionUnlocks: {pc1: true}, stashHistory: [{id: 'h1'}]};
for (const [k, v] of Object.entries(keep)) settings.set(`${ID}.${k}`, {value: v});
settings.set(`${ID}.features`, {value: {conditions: false, itemTips: false, bogus: true}});
writes.length = 0;
handlers.once.get('ready')();
const api = () => game.modules.get(ID).api;

test('OFF features install nothing: no hooks, no api group, no socket handler, no Dock entry', () => {
  for (const ev of ['updateActor', 'createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect']) assert.ok(!hookLog.includes(ev), ev);
  for (const ev of ['createItem', 'dropActorSheetData', 'createChatMessage', 'createJournalEntryPage']) assert.ok(hookLog.includes(ev), ev);
  assert.equal(api().conditions, undefined);
  for (const g of ['stash', 'purse', 'currency', 'embed', 'gold', 'shops', 'rolls', 'awardGold']) assert.ok(api()[g], g);
  assert.equal(M.__socket.gmHandlers['remove-status'], undefined); assert.equal(M.__socket.gmHandlers['apply-status'], undefined);
  assert.equal(typeof M.__socket.gmHandlers['stash-deposit'], 'function'); assert.equal(typeof M.__socket.gmHandlers['shop-buy'], 'function');
  assert.equal(typeof M.__socket.pollHandlers['stash-vote'], 'function');
  assert.equal(M.__features.isInstalled('conditions'), false); assert.equal(M.__features.isInstalled('itemTips'), false);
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
  assert.equal(typeof mod.api?.shops?.importShops, 'function', 'shops is still on');
});
test('the GM sees the Conditions tab and its Setup section gone, Features listed, and no crash', async () => {
  game.user = gm; const app = await api().open(); app.tab = 'setup';
  const html = await app._renderHTML();
  assert.ok(html.includes('Features') && html.includes('data-feature="conditions"') && html.includes('data-feature="shops"'));
  assert.ok(!html.includes('data-tab="conditions"')); assert.ok(html.includes('data-tab="inventory"') && html.includes('data-tab="shops"'));
  assert.ok(!html.includes('Condition controllers'));
  assert.ok(html.includes('Shopping') && html.includes('Party Fund'));
  const box = id => new RegExp(`data-feature="${id}" data-setup-field (checked)?`).exec(html)?.[1];
  assert.equal(box('conditions'), undefined); assert.equal(box('shops'), 'checked'); assert.equal(box('itemTips'), undefined);
});
test('stash and shops are unaffected: their tabs render and the stash api works', async () => {
  const app = await api().open();
  for (const tab of ['inventory', 'shops']) { app.tab = tab; const html = await app._renderHTML(); assert.equal(app.tab, tab); assert.ok(html.length > 500); }
  assert.equal(typeof api().stash.isEnabled(), 'boolean');
});
test('the features api is GM only (list and set) and validates', async () => {
  game.user = player;
  assert.throws(() => api().features.list(), /GM only/);
  await assert.rejects(api().features.set('conditions', true), /GM only/);
  game.user = gm;
  const list = api().features.list();
  assert.equal(api().features.contract, 'ag-utilities-features/1');
  assert.deepEqual(list.map(f => [f.id, f.enabled, f.active]), [['groupRolls', true, true], ['rollTables', true, true], ['conditions', false, false], ['stashFund', true, true], ['shops', true, true], ['itemTips', false, false]]);
  await assert.rejects(api().features.set('nope', true), /Unknown feature/);
  await assert.rejects(api().features.set('conditions', 'yes'), /Boolean required/);
  const r = await api().features.set('conditions', true);
  assert.equal(r.changed, true);
  assert.deepEqual(game.settings.get(ID, 'features'), {conditions: true, itemTips: false}, 'unknown keys are dropped on save, others kept');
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
