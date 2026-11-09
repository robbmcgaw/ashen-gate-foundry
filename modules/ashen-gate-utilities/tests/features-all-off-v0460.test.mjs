// 0.46.0 With every feature switched off Utilities still opens (empty state, GM Setup for the GM) and exposes only its base api.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';
const handlers = {once: new Map()}; const hookLog = [];
globalThis.HTMLElement = class {};
globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor() { this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; } }}}};
const gm = {id: 'gm', isGM: true, active: true}, player = {id: 'p1', isGM: false, active: true};
const settings = new Map();
globalThis.game = {user: gm, users: [gm, player], settings: {register: (n, k, o) => settings.set(`${n}.${k}`, {value: o.default}), get: (n, k) => settings.get(`${n}.${k}`)?.value, set: async (n, k, v) => { settings.set(`${n}.${k}`, {value: v}); }},
  modules: new Map([[ID, {id: ID, api: {}, active: true}]]), actors: Object.assign([], {get: () => null}), socket: {emit() {}, on() {}}, i18n: {localize: k => k}};
globalThis.ui = {actors: null, notifications: {info() {}, error() {}, warn() {}}};
globalThis.Hooks = {once: (k, fn) => handlers.once.set(k, fn), on: (k) => { hookLog.push(k); return 1; }, off() {}};
globalThis.CONFIG = {DND5E: {skills: {}}, statusEffects: []};
const M = await import('../scripts/main.mjs');
handlers.once.get('init')();
settings.set(`${ID}.features`, {value: Object.fromEntries(['groupRolls', 'rollTables', 'conditions'].map(k => [k, false]))});
handlers.once.get('ready')();
const api = () => game.modules.get(ID).api;
test('only the base api and module hooks remain', () => {
  assert.deepEqual(Object.keys(api()).sort(), ['canOpenTab', 'contract', 'features', 'open', 'openTab', 'playerAccess', 'version']);
  assert.deepEqual(M.__features.installedIds(), []);
  assert.deepEqual([...new Set(hookLog)].sort(), ['ag-dock.ready', 'renderActorDirectory', 'updateUser']);
  assert.deepEqual(Object.keys(M.__socket.gmHandlers), []); assert.deepEqual(Object.keys(M.__socket.pollHandlers), []);
});
test('the GM opens an empty window with GM Setup only', async () => {
  const app = await api().open(); const html = await app._renderHTML();
  assert.equal(app.tab, 'setup'); assert.ok(html.includes('data-tab="setup"') && !html.includes('data-tab="rolls"') && !html.includes('data-tab="inventory"'));
  assert.ok(html.includes('data-feature="conditions"')); assert.ok(!html.includes('data-feature="stashFund"'), 'the stash is Party Fund\'s, not a Utilities feature'); assert.ok(!html.includes('data-feature="shops"'), 'Shops is no longer a Utilities feature'); assert.ok(!html.includes('Condition controllers') && !html.includes('Shopping'));
});
test('a player sees an empty state, not a crash', async () => {
  game.user = player; await game.settings.set(ID, 'playerAccessEnabled', true);
  const app = await api().open(); const html = await app._renderHTML();
  assert.ok(html.includes('No Utilities features are on')); assert.ok(!html.includes('data-tab='));
  game.user = gm;
});
