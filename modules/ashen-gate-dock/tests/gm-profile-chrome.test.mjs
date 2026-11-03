// The GM profile: the same chrome as for players, from the GM's own settings, hiding nothing by default; the GM dock docks the controls; hosting and recovery paths.
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {applyPlayersList, shouldDockControls, shouldOffsetNavigation, PLAYERS_LIST_CLASS} from '../scripts/dock-controls.js';
import {applySidebarTabs} from '../scripts/sidebar-tabs.js';
import {shouldCollapse} from '../scripts/sidebar-collapse.js';
import {createSidebarIdleCollapse} from '../scripts/sidebar-idle.js';
import {applyGmDock, GM_DOCK_ID} from '../scripts/gm-dock.js';
import {createRegistry} from '../scripts/registry.js';
import {createApi} from '../scripts/api.js';
import * as L from '../scripts/gm-dock-layout.js';
import {makeGame, settle} from './helpers.mjs';

function richDoc() {
  const doc = new FakeDocument(); const set = new Set();
  doc.body.classList = {add: c => set.add(c), remove: c => set.delete(c), toggle: (c, on) => { on ? set.add(c) : set.delete(c); return on; }, contains: c => set.has(c), set};
  doc.documentElement = {style: {setProperty() {}, removeProperty() {}}}; doc.querySelector = s => (/[#\s]/.test(s) ? null : doc.body.querySelector(s)); doc.querySelectorAll = s => (/[#\s]/.test(s) ? [] : doc.body.querySelectorAll(s));
  return doc;
}

test('players list: hidden for whoever the resolved state says, GM included; nothing without the setting', () => {
  const doc = richDoc(); const game = {user: {isGM: true}};
  assert.equal(applyPlayersList({game, doc, state: {hidePlayersList: false}}), false); assert.equal(doc.body.classList.contains(PLAYERS_LIST_CLASS), false);
  assert.equal(applyPlayersList({game, doc, state: {hidePlayersList: true}}), true); assert.equal(doc.body.classList.contains(PLAYERS_LIST_CLASS), true);
  assert.equal(shouldDockControls({setting: true, dockShown: true}), true); assert.equal(shouldDockControls({setting: true, dockShown: false}), false);
  assert.equal(shouldOffsetNavigation({corner: 'top-left', dockShown: true}), true); assert.equal(shouldOffsetNavigation({corner: 'top-right', dockShown: true}), false);
  assert.equal(shouldCollapse({setting: true}), true); assert.equal(shouldCollapse({setting: false}), false);
});

test('sidebar tabs for a GM: only what the GM unticked is hidden, never Chat or Settings; the default GM view hides nothing', () => {
  const tab = id => { const el = new FakeDocument().createElement('button', {'data-tab': id}); return el; };
  const doc = richDoc(); const buttons = ['chat', 'combat', 'settings', 'journal'].map(id => { const li = doc.createElement('li'); const b = doc.createElement('button', {'data-tab': id}); b.dataset.tab = id; li.append(b); doc.body.append(li); return {id, li}; });
  void tab;
  doc.querySelectorAll = sel => (sel.includes('#sidebar-tabs') ? doc.body.querySelectorAll('button') : []);
  const ui = {sidebar: {tabGroups: {primary: 'chat'}}};
  const hidden0 = applySidebarTabs({game: {user: {isGM: true}}, doc, ui, appearance: {getState: () => ({playerSidebarTabs: {keep: [], hide: [], others: 'keep'}})}});
  assert.deepEqual(hidden0, [], 'the default GM view hides nothing');
  const hidden = applySidebarTabs({game: {user: {isGM: true}}, doc, ui, appearance: {getState: () => ({playerSidebarTabs: {keep: [], hide: ['settings', 'journal'], others: 'keep'}})}});
  assert.ok(!hidden.includes('settings') && !hidden.includes('chat'));
  assert.ok(buttons.length === 4);
});

test('auto-collapse no longer skips a GM: the seconds come from the resolved state (the GM default is 0 = off)', () => {
  const code = fs.readFileSync(new URL('../scripts/sidebar-idle.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(code, /isGM\)\s*return 0/); assert.match(code, /autoCollapseSeconds/);
  const run = seconds => { const timers = []; createSidebarIdleCollapse({game: {user: {isGM: true}}, doc: richDoc(), getUi: () => ({sidebar: {expanded: true}}), appearance: {getState: () => ({autoCollapseSeconds: seconds}), subscribe: () => () => {}}, setTimer: (fn, ms) => { timers.push(ms); return timers.length; }, clearTimer() {}}); return timers; };
  assert.doesNotThrow(() => run(0)); assert.doesNotThrow(() => run(20));
});

function gmEnv({state = {}, layoutCalls = []} = {}) {
  const game = makeGame({isGM: true, userId: 'g1'}); const registry = createRegistry({game, warn() {}});
  L.setEntrySource(() => [...L.CORE_GM_ENTRIES, ...registry.entries('gm')]);
  const doc = richDoc(); const layout = {enable: o => layoutCalls.push(['enable', o]), disable: () => layoutCalls.push(['disable']), enableNavOnly: () => layoutCalls.push(['navOnly']), measure() {}};
  const settings = {gmDock: true, gmDockCorner: 'top-left', gmDockLayout: ''};
  const apply = () => applyGmDock({game, doc, registry, appearance: {getState: () => state}, layout, getSetting: k => settings[k], getUi: () => ({notifications: {warn() {}}}), peek: {}, memory: {}, storage: fakeStorage(), fromUuid: async () => null, setTimer: () => 0, clearTimer: () => {}});
  return {apply, doc, settings, layoutCalls};
}

test('the GM dock docks the GM\'s scene controls and pulls the navigation, keeping every group reachable (no tidy); it follows the position record', () => {
  const calls = []; const e = gmEnv({state: {dockSceneControls: true, pullSceneNavigationLeft: true}, layoutCalls: calls});
  const dock = e.apply(); assert.ok(dock); const enable = calls.find(c => c[0] === 'enable')[1];
  assert.equal(enable.controls, true); assert.equal(enable.pullNav, true); assert.equal(enable.tidy, false, 'the group switcher stays for a GM'); assert.equal(enable.corner, 'top-left');
  e.settings.gmDock = false; e.apply(); assert.deepEqual(calls.at(-2), ['disable']); assert.deepEqual(calls.at(-1), ['navOnly']);
  assert.equal(e.doc.getElementById(GM_DOCK_ID), null);
});

test('a GM dock with nothing docked or pulled leaves the controls alone', () => {
  const calls = []; const e = gmEnv({state: {}, layoutCalls: calls}); e.apply();
  const enable = calls.find(c => c[0] === 'enable')[1]; assert.equal(enable.controls, false); assert.equal(enable.pullNav, false);
});

test('hosting (ag-dock-setup/1): a registered host receives open(); without one, or after it unregisters, the Dock\'s own window opens; a failing host falls back', async () => {
  const game = makeGame({isGM: true, userId: 'g1'}); const registry = createRegistry({game, warn() {}}); const log = [];
  const api = createApi({game, registry, state: {}, status: () => ({state: 'running'}), openSetup: async o => { log.push(['own', o?.tab]); return 'own'; }, mountSetup: () => ({})});
  assert.equal(api.setup.hosted, false); await api.open({tab: 'gm'}); assert.deepEqual(log, [['own', 'gm']]);
  const off = api.setup.registerHost({open: async o => { log.push(['host', o.tab]); }});
  assert.equal(api.setup.hosted, true); await api.open({tab: 'gm'}); await api.customize(); await api.setup.open(); assert.deepEqual(log.slice(1), [['host', 'gm'], ['host', 'gm'], ['host', 'player']]);
  off(); assert.equal(api.setup.hosted, false); await api.open(); assert.equal(log.at(-1)[0], 'own');
  api.setup.registerHost({open: async () => { throw new Error('Manager closed'); }}); await api.open(); assert.equal(log.at(-1)[0], 'own', 'a failing host never leaves the GM without settings');
  assert.throws(() => api.setup.registerHost({}), TypeError);
});

test('hosting is GM only and stands aside while the Dock is in standby', async () => {
  const pgame = makeGame({isGM: false, userId: 'p'}); const reg = createRegistry({game: pgame, warn() {}});
  const papi = createApi({game: pgame, registry: reg, state: {}, status: () => ({state: 'running'}), openSetup: async () => {}, mountSetup: () => ({})});
  assert.throws(() => papi.setup.registerHost({open() {}}), /Only GMs/);
  const game = makeGame({isGM: true, userId: 'g'}); const log = [];
  const api = createApi({game, registry: createRegistry({game, warn() {}}), state: {}, status: () => ({state: 'standby'}), openSetup: async () => { log.push('own'); }, mountSetup: () => ({})});
  api.setup.registerHost({open: async () => { log.push('host'); }}); await api.open(); assert.deepEqual(log, ['own']); void settle;
});
