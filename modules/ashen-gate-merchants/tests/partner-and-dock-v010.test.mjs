// 0.1.0 Merchants feature-detects the Party Fund (contract ag-party-fund-trade/1), waits while Utilities 0.48.x still runs the shops,
// registers its Dock entry, and keeps its docs and manifest in step.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ID, VERSION} from '../scripts/core.mjs';
import {DOCK_ENTRIES} from '../scripts/dock-entries.mjs';
import {registerEntries} from '../scripts/ag-dock-register.mjs';
import {validateEntry} from '../../ashen-gate-dock/scripts/registry.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const handlers = {once: new Map(), on: new Map()};
const modules = new Map(); const warnings = [];
globalThis.HTMLElement = class {};
globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor() { this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; } }}}};
const gm = {id: 'gm', isGM: true, active: true};
const settings = new Map(), registered = new Map();
globalThis.game = {user: gm, users: [gm], modules, journal: [], actors: [], folders: new Map(), socket: {emit() {}, on() {}},
  settings: {settings: {has: k => registered.has(k)}, storage: {get: () => ({getSetting: () => undefined})}, register: (ns, k, o) => { registered.set(`${ns}.${k}`, o); settings.set(`${ns}.${k}`, o.default); }, get: (ns, k) => settings.get(`${ns}.${k}`), set: async (ns, k, v) => { settings.set(`${ns}.${k}`, v); }}};
globalThis.ui = {notifications: {info() {}, error() {}, warn: (m) => warnings.push(m)}};
globalThis.Hooks = {once: (k, fn) => handlers.once.set(k, fn), on: (k, fn) => { handlers.on.set(k, fn); return 1; }, off() {}, callAll() {}};
globalThis.CONFIG = {Token: {objectClass: class {}}, Item: {typeLabels: {}}};
modules.set(ID, {id: ID, active: true, version: VERSION});
const main = await import('../scripts/main.mjs');
const origWarn = console.warn; console.warn = () => {};

test('the Party Fund is found only when active and speaking ag-party-fund-trade/1', () => {
  const g = {modules};
  assert.equal(main.partyFundTrade(g), null, 'absent');
  const trade = {contract: 'ag-party-fund-trade/1', actor: () => ({id: 'stash'}), isEnabled: () => true, isVoteRequired: () => true, queue: run => run(), log: async e => e};
  modules.set('ashen-gate-party-fund', {active: false, api: {purse: {trade}}}); assert.equal(main.partyFundTrade(g), null, 'inactive');
  modules.set('ashen-gate-party-fund', {active: true, api: {purse: {trade: {...trade, contract: 'ag-party-fund-trade/2'}}}}); assert.equal(main.partyFundTrade(g), null, 'another contract');
  modules.set('ashen-gate-party-fund', {active: true, api: {}}); assert.equal(main.partyFundTrade(g), null, 'no purse group');
  modules.set('ashen-gate-party-fund', {active: true, api: {purse: {trade}}}); assert.equal(main.partyFundTrade(g), trade);
  modules.delete('ashen-gate-party-fund');
});
test('what shops ask of the purse: answered by the Party Fund when it is there, "no purse" when not, never a throw', async () => {
  const ctx = main.tradeContext();
  assert.equal(ctx.fundActor(), null); assert.equal(ctx.fundEnabled(), false); assert.equal(ctx.purseVoteRequired(), false);
  assert.equal(await ctx.queuePurse(async () => 'ran'), 'ran', 'work still runs, one at a time by the caller'); assert.equal(await ctx.logFund({id: 'e'}), undefined);
  const logged = [];
  modules.set('ashen-gate-party-fund', {active: true, api: {purse: {trade: {contract: 'ag-party-fund-trade/1', actor: () => ({id: 'stash'}), isEnabled: () => true, isVoteRequired: () => true, queue: async run => `q:${await run()}`, log: async e => { logged.push(e); return e; }}}}});
  assert.deepEqual([ctx.fundActor().id, ctx.fundEnabled(), ctx.purseVoteRequired()], ['stash', true, true]);
  assert.equal(await ctx.queuePurse(async () => 'ran'), 'q:ran'); await ctx.logFund({id: 'e2'}); assert.deepEqual(logged, [{id: 'e2'}]);
  modules.set('ashen-gate-party-fund', {active: true, api: {purse: {trade: {contract: 'ag-party-fund-trade/1', actor: () => { throw Error('boom'); }, isEnabled: () => { throw Error('boom'); }, isVoteRequired: () => { throw Error('boom'); }}}}});
  assert.deepEqual([ctx.fundActor(), ctx.fundEnabled(), ctx.purseVoteRequired()], [null, false, false], 'a throwing Party Fund reads as no purse');
  modules.delete('ashen-gate-party-fund');
});
test('while Utilities 0.48.x still runs Shops, Merchants is dormant: no shops api, no sockets, no hooks, and the GM is told', () => {
  registered.set('ashen-gate-utilities.shopsEnabled', {}); modules.set('ashen-gate-utilities', {id: 'ashen-gate-utilities', active: true});
  handlers.once.get('init')(); handlers.once.get('ready')();
  const api = game.modules.get(ID).api;
  assert.equal(api.shops, undefined); assert.equal(api.playerAccess, undefined); assert.equal(api.open, undefined, 'a waiting module offers nothing to launch');
  const dock = {contract: 'ag-dock/1', registered: [], register(e) { this.registered.push(e.id); }};
  handlers.on.get('ag-dock.ready')(dock); assert.deepEqual(dock.registered, [], 'no Dock entry while waiting');
  assert.equal(warnings.length, 1); assert.match(warnings[0], /update Ashen Gate \| Utilities to 0\.49\.0/);
  for (const hook of ['renderTokenHUD', 'createJournalEntryPage', 'updateUser']) assert.equal(handlers.on.has(hook), false, hook);
  registered.delete('ashen-gate-utilities.shopsEnabled'); modules.delete('ashen-gate-utilities');
  const live = {contract: 'ag-dock/1', registered: [], register(e) { this.registered.push(e.id); }};
  handlers.on.get('ag-dock.ready')(live); assert.deepEqual(live.registered, ['merchants'], 'the entry is back once Utilities no longer runs Shops');
});
test('the Dock entry is valid, opens through the module api, and does nothing without the module', async () => {
  assert.deepEqual(DOCK_ENTRIES.map(e => e.id), ['merchants']);
  const entry = validateEntry(DOCK_ENTRIES[0]);
  assert.equal(entry.moduleId, ID); assert.equal(entry.group, 'run'); assert.equal(entry.audience, 'both'); assert.equal(entry.gating, 'player-access'); assert.equal(entry.placement, 'menu');
  let opened = 0;
  globalThis.game = {modules: new Map([[ID, {active: true, api: {open: () => { opened++; }}}]])};
  assert.equal(await entry.open(), true); assert.equal(opened, 1);
  globalThis.game = {modules: new Map([[ID, {active: false, api: {open: () => { opened++; }}}]])}; assert.equal(await entry.open(), false);
  globalThis.game = {modules: new Map([[ID, {active: true, api: {}}]])}; assert.equal(await entry.open(), false); assert.equal(opened, 1);
});
test('registering with a Dock on another contract or a throwing Dock registers nothing and never throws', () => {
  assert.equal(registerEntries(null, DOCK_ENTRIES), 0);
  assert.equal(registerEntries({contract: 'ag-dock/2', register() {}}, DOCK_ENTRIES), 0);
  assert.equal(registerEntries({contract: 'ag-dock/1', register() { throw new Error('no'); }}, DOCK_ENTRIES), 0);
  const seen = []; assert.equal(registerEntries({contract: 'ag-dock/1', register: e => seen.push(e.id)}, DOCK_ENTRIES), 1); assert.deepEqual(seen, ['merchants']);
});
test('no script reaches into another Ashen Gate module: only its public api, and Utilities\' stored data by name', () => {
  for (const f of ['main.mjs', 'shop-buy.mjs', 'shops.mjs', 'merchant-tokens.mjs', 'legacy-import.mjs', 'electrum.mjs']) {
    const src = readFileSync(new URL(`../scripts/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(src, /from '\.\.\/\.\.\//, f);
  }
});
test('docs: module.json, CHANGELOG and README agree on 0.1.0', () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const mod = JSON.parse(read('../module.json'));
  assert.equal(mod.id, ID); assert.equal(mod.version, MODULE_VERSION); assert.equal(mod.socket, true); assert.equal(VERSION, MODULE_VERSION);
  assert.match(mod.download, new RegExp(String.raw`ashen-gate-merchants-v${MODULE_VERSION_RE}\/ashen-gate-merchants\.zip$`));
  assert.match(read('../CHANGELOG.md'), new RegExp(String.raw`^## ${MODULE_VERSION_RE}`)); assert.match(read('../README.md'), /ag-merchants\/0\.1/);
  assert.equal(mod.relationships.requires, undefined, 'no required modules: the Party Fund, Locations and Manager are optional');
});
console.warn = origWarn;
