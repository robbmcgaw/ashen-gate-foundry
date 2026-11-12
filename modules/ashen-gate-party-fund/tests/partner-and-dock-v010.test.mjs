// 0.1.0 The Party Fund's public api (purse, the trade api Merchants uses, embed, legacy copy, Player Access), its dormant state while
// Utilities 0.50.x still runs the stash, its Dock entry (the one party button), and its docs and manifest.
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
const modules = new Map(), warnings = [], settings = new Map(), registered = new Map();
globalThis.HTMLElement = class {};
globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor() { this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; } }}}};
const gm = {id: 'gm', isGM: true, active: true}, alice = {id: 'alice', isGM: false, active: true};
const stash = {id: 'stash', name: 'Party', type: 'npc', flags: {'ashen-gate-utilities': {partyStash: true}}, system: {currency: {cp: 0, sp: 0, ep: 0, gp: 5, pp: 0}}, testUserPermission: () => true, update: async d => { for (const [k, v] of Object.entries(d)) stash.system.currency[k.split('.').pop()] = v; }};
globalThis.game = {user: gm, users: [gm, alice], modules, actors: [stash], socket: {emit() {}, on() {}}, time: {worldTime: 0},
  settings: {settings: {has: k => registered.has(k)}, storage: {get: () => ({getSetting: () => undefined})}, register: (ns, k, o) => { registered.set(`${ns}.${k}`, o); settings.set(`${ns}.${k}`, o.default); }, get: (ns, k) => settings.get(`${ns}.${k}`), set: async (ns, k, v) => { settings.set(`${ns}.${k}`, v); }}};
globalThis.ui = {notifications: {info() {}, error() {}, warn: m => warnings.push(m)}};
globalThis.Hooks = {once: (k, fn) => handlers.once.set(k, fn), on: (k, fn) => { handlers.on.set(k, fn); return 1; }, off() {}, callAll() {}};
globalThis.CONFIG = {Item: {typeLabels: {}}};
modules.set(ID, {id: ID, active: true, version: VERSION});
await import('../scripts/main.mjs');
const dockReady = handlers.on.get('ag-dock.ready');
const origWarn = console.warn; console.warn = () => {};
handlers.once.get('init')(); handlers.once.get('ready')();

test('registers its own settings under its own id, and a versioned api with the groups other modules read', () => {
  assert.deepEqual([...settings.keys()].sort(), ['playerAccessEnabled', 'fundEnabled', 'stashEnabled', 'stashVoteRequired', 'purseVoteRequired', 'exchangeFeePercent', 'electrumEnabled', 'fundLog', 'stashHistory', 'legacyImport', 'stashAdoption'].map(k => `${ID}.${k}`).sort());
  const api = game.modules.get(ID).api;
  assert.equal(api.contract, 'ag-party-fund/0.1'); assert.equal(api.version, VERSION);
  assert.equal(api.purse.contract, 'ag-party-fund-purse/1');
  for (const k of ['totals', 'deposit', 'take', 'adjust', 'pay', 'undo', 'exchange', 'quoteExchange', 'exchangeFee', 'isEnabled', 'setEnabled', 'isVoteRequired', 'setVoteRequired', 'convertElectrum', 'undoConvert', 'openAdjust', 'openConvert', 'log']) assert.equal(typeof api.purse[k], 'function', k);
  assert.equal(api.embed.contract, 'ag-party-fund-embed/1'); assert.equal(api.legacy.contract, 'ag-party-fund-legacy/1');
  assert.equal(api.stash.contract, 'ag-party-fund-stash/1'); assert.equal(api.currency.contract, 'ag-party-fund-currency/1'); assert.equal(api.gold.contract, 'ag-party-fund-gold/1');
  for (const k of ['isEnabled', 'setEnabled', 'isVoteRequired', 'setVoteRequired', 'history', 'clearHistory', 'open', 'create', 'deposit', 'withdraw', 'deleteItem', 'listItems']) assert.equal(typeof api.stash[k], 'function', `stash.${k}`);
  for (const k of ['award', 'undo', 'defaultRecipients', 'openDialog']) assert.equal(typeof api.gold[k], 'function', `gold.${k}`);
  for (const k of ['electrumEnabled', 'setElectrumEnabled', 'coins']) assert.equal(typeof api.currency[k], 'function', `currency.${k}`);
  assert.equal(api.currency.hook, `${ID}.electrumChanged`); assert.deepEqual(api.embed.modes, ['fund', 'stash']);
  assert.equal(api.shops, undefined, 'shops are Merchants\'');
});
test('Downtime\'s call keeps working against this api: purse.adjust is GM only and adds to the purse with a reason', async () => {
  const api = game.modules.get(ID).api;
  game.user = alice; await assert.rejects(api.purse.adjust({coin: 'gp', op: 'add', amount: 1, reason: 'x'}), /GM only/); game.user = gm;
  const entry = await api.purse.adjust({coin: 'gp', op: 'add', amount: 3, reason: '[TEST] downtime'});
  assert.deepEqual([entry.kind, entry.purseBefore, entry.purseAfter, entry.reason], ['purse-adjust', 5, 8, '[TEST] downtime']); assert.equal(stash.system.currency.gp, 8);
});
test('the trade api Merchants uses: the purse Actor only where this user may use it, the GM-only log, the queue and the vote', async () => {
  const t = game.modules.get(ID).api.purse.trade;
  assert.equal(t.contract, 'ag-party-fund-trade/1');
  assert.equal(t.actor().id, 'stash', 'the GM always');
  game.user = alice; assert.equal(t.actor(), null, 'a player: not while Player Access / the Party Fund is off for players');
  game.settings.set(ID, 'playerAccessEnabled', true); assert.equal(t.actor(), null, 'Player Access alone is not enough');
  game.settings.set(ID, 'fundEnabled', true); assert.equal(t.actor().id, 'stash'); assert.equal(t.isEnabled(), true);
  await assert.rejects(t.log({id: 'x', kind: 'shop-purchase'}), /GM only/); game.user = gm;
  await t.log({id: 'x', kind: 'shop-purchase', payFrom: 'purse', realTime: 1}); assert.equal(game.settings.get(ID, 'fundLog').at(-1).id, 'x');
  assert.equal(await t.queue(async () => 'ran'), 'ran'); assert.equal(typeof t.isVoteRequired(), 'boolean');
  game.settings.set(ID, 'electrumEnabled', true); assert.equal(t.electrumEnabled(), true, 'the switch Merchants follows');
  game.settings.set(ID, 'electrumEnabled', false); assert.equal(t.electrumEnabled(), false);
});
test('Player Access conforms to ag-player-access/1, rejects non-GMs and non-booleans', async () => {
  const api = game.modules.get(ID).api.playerAccess;
  assert.equal(api.getState().contract, 'ag-player-access/1'); assert.equal(api.getState().moduleId, ID);
  game.user = alice; await assert.rejects(api.setEnabled(true), /GM only/); game.user = gm; await assert.rejects(api.setEnabled('yes'), /Boolean required/);
});
test('the legacy copy api is GM only', () => {
  const api = game.modules.get(ID).api.legacy; game.user = alice; assert.throws(() => api.preview(), /GM only/); game.user = gm; assert.equal(typeof api.preview().summary, 'string');
});
test('while Utilities 0.50.x still runs the stash, it is dormant: no purse or stash api, no hooks, no Dock entry, the GM is told', () => {
  handlers.on.clear(); registered.set('ashen-gate-utilities.stashEnabled', {}); modules.set('ashen-gate-utilities', {id: 'ashen-gate-utilities', active: true});
  handlers.once.get('ready')();
  const api = game.modules.get(ID).api;
  assert.equal(api.waiting, true); assert.equal(api.purse, undefined); assert.equal(api.stash, undefined); assert.equal(api.embed, undefined); assert.equal(api.open, undefined, 'a waiting module offers nothing to launch');
  const dock = {contract: 'ag-dock/1', registered: [], register(e) { this.registered.push(e.id); }};
  dockReady(dock); assert.deepEqual(dock.registered, [], 'no Dock entry while waiting');
  assert.equal(warnings.length, 1); assert.match(warnings[0], /update Ashen Gate \| Utilities to 0\.51\.0/);
  assert.equal(handlers.on.size, 0, 'no hooks are installed');
  registered.delete('ashen-gate-utilities.stashEnabled'); modules.delete('ashen-gate-utilities');
  const live = {contract: 'ag-dock/1', registered: [], register(e) { this.registered.push(e.id); }};
  dockReady(live); assert.deepEqual(live.registered, ['party-fund'], 'the entry is back once Utilities no longer runs the stash');
});
test('the Dock entry is valid, opens through the module api, and does nothing without the module', async () => {
  assert.deepEqual(DOCK_ENTRIES.map(e => e.id), ['party-fund']);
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
  const seen = []; assert.equal(registerEntries({contract: 'ag-dock/1', register: e => seen.push(e.id)}, DOCK_ENTRIES), 1); assert.deepEqual(seen, ['party-fund']);
});
test('no script reaches into another Ashen Gate module: only its public api, and Utilities\' marker flag and stored data by name', () => {
  for (const f of ['main.mjs', 'fund.mjs', 'state.mjs', 'trade.mjs', 'party-fund.mjs', 'embed.mjs', 'socket.mjs', 'legacy-import.mjs', 'electrum.mjs', 'stash.mjs', 'stash-view.mjs', 'history-view.mjs', 'gold.mjs']) {
    const src = readFileSync(new URL(`../scripts/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(src, /from '\.\.\/\.\.\//, f); assert.doesNotMatch(src, /shop-buy|shops\.mjs|services\.mjs/, f);
  }
});
test('docs: module.json, CHANGELOG and README agree on 0.3.0', () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const mod = JSON.parse(read('../module.json'));
  assert.equal(mod.id, ID); assert.equal(mod.version, MODULE_VERSION); assert.equal(mod.socket, true); assert.equal(VERSION, MODULE_VERSION);
  assert.match(mod.download, new RegExp(String.raw`ashen-gate-party-fund-v${MODULE_VERSION_RE}\/ashen-gate-party-fund\.zip$`));
  assert.match(read('../CHANGELOG.md'), new RegExp(String.raw`^## ${MODULE_VERSION_RE}`)); assert.match(read('../README.md'), /ag-party-fund\/0\.1/);
  assert.equal(mod.relationships.requires, undefined);
});
console.warn = origWarn;

test('0.1.4: GM buttons that open a dialog end with an ellipsis', () => {
  const src = readFileSync(new URL('../scripts/fund.mjs', import.meta.url), 'utf8');
  assert.match(src, /button\('purse-adjust', 'Adjust purse…'/);
  assert.match(src, /button\('purse-convert', 'Convert electrum to silver or gold…'/);
  assert.match(src, /use <strong>Convert electrum to silver or gold…<\/strong>/);
});
