// Registration: the module's own settings, its public api, Player Access (ag-player-access/1), and the window gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID, VERSION} from '../scripts/core.mjs';
const handlers = {once: new Map(), on: new Map()};
globalThis.HTMLElement = class {};
globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor() { this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; } }}}};
const gm = {id: 'gm', isGM: true, active: true};
const settings = new Map();
globalThis.game = {user: gm, users: [gm], settings: {register: (ns, key, opts) => settings.set(`${ns}.${key}`, {value: opts.default, onChange: opts.onChange}), get: (ns, key) => settings.get(`${ns}.${key}`)?.value,
  set: async (ns, key, value) => { const s = settings.get(`${ns}.${key}`); s.value = value; s.onChange?.(value); }}, modules: new Map([[ID, {id: ID, active: true, version: VERSION}]]), socket: {emit() {}, on() {}}, journal: [], actors: []};
globalThis.ui = {actors: null, notifications: {info() {}, error() {}, warn() {}}};
globalThis.Hooks = {once: (k, fn) => handlers.once.set(k, fn), on: (k, fn) => { handlers.on.set(k, fn); return 123; }, off() {}, callAll() {}};
globalThis.CONFIG = {Token: {objectClass: class {}}, Item: {typeLabels: {}}};
await import('../scripts/main.mjs');
handlers.once.get('init')(); handlers.once.get('ready')();
test('registers module-owned settings, all under this module\'s id', () => {
  assert.deepEqual([...settings.keys()].sort(), ['playerAccessEnabled', 'shopsEnabled', 'shopPurseVote', 'electrumEnabled', 'folderNesting', 'legacyImport'].map(k => `${ID}.${k}`).sort());
  assert.equal(settings.get(`${ID}.shopsEnabled`).value, false);
  assert.equal(settings.get(`${ID}.shopPurseVote`).value, '');
});
test('publishes a versioned public api: open, shops (with its groups) and Player Access', () => {
  const api = game.modules.get(ID).api;
  assert.equal(api.version, VERSION); assert.equal(api.contract, 'ag-merchants/0.1'); assert.equal(typeof api.open, 'function');
  assert.equal(api.shops.contract, 'ag-merchants-shops/1');
  for (const k of ['list', 'importShops', 'present', 'atPlace', 'forMe', 'open', 'stopShowing']) assert.equal(typeof api.shops[k], 'function', k);
  assert.equal(api.shops.services, undefined, 'the services API is retired'); assert.equal(typeof api.shops.merchants, 'object'); assert.equal(api.shops.merchantTokens.contract, 'ag-merchants-merchant-tokens/1');
  assert.equal(api.purse, undefined, 'the purse is the Party Fund\'s, not Merchants\'');
});
test('Player Access conforms to ag-player-access/1, rejects non-GMs and non-booleans, and persists', async () => {
  const api = game.modules.get(ID).api.playerAccess;
  assert.deepEqual(api.getState(), {contract: 'ag-player-access/1', moduleId: ID, audience: 'player', playerAccessEnabled: false, configurable: true});
  game.user = {id: 'player', isGM: false}; await assert.rejects(api.setEnabled(true), /GM only/); game.user = gm;
  await assert.rejects(api.setEnabled('yes'), /Boolean required/);
  await api.setEnabled(true); assert.equal(game.settings.get(ID, 'playerAccessEnabled'), true); await api.setEnabled(false);
});
test('a player cannot open it while hidden; the GM can', async () => {
  game.user = {id: 'player', isGM: false}; await assert.rejects(game.modules.get(ID).api.open(), /hidden/); game.user = gm;
  const app = await game.modules.get(ID).api.open(); assert.equal(app.rendered, true);
});
test('no Actor-sidebar hook and no condition or roll consumer: only shops', () => {
  assert.equal(handlers.on.get('renderActorDirectory'), undefined); assert.equal(handlers.on.get('createChatMessage'), undefined);
});
