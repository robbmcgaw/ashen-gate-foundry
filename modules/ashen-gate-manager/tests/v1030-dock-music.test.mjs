/** 0.103.0: the player dock's Music button (toggles the Playlists sidebar tab). Mocked Foundry and DOM: proves markup, aria state and toggle logic, not the live V14 layout. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {applyPlayerDock} from '../scripts/player-dock.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 6; i++) await tick(); };
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

function mockUi({active = 'chat', expanded = true, withSidebar = true} = {}) {
  const notes = [];
  const ui = {notifications: {warn: m => notes.push(m)}};
  if (withSidebar) {
    ui.sidebar = {
      tabGroups: {primary: active}, expanded,
      changeTab(tab) { this.tabGroups.primary = tab; },
      expand() { this.expanded = true; },
      collapse() { this.expanded = false; },
      toggleExpanded(v) { this.expanded = v ?? !this.expanded; }
    };
  }
  return {ui, notes};
}
function env({isGM = false, ui, dockOn = true} = {}) {
  const doc = new FakeDocument();
  doc.body.classList = {add() {}, remove() {}, toggle: () => false, contains: () => false};
  doc.documentElement = {style: {setProperty() {}, removeProperty() {}}};
  const ap = {getState: () => ({playerDock: dockOn, playerDockCorner: 'top-left'}), subscribe: () => () => {}};
  const game = {user: {isGM, id: 'p1'}, modules: new Map()};
  const memory = {};
  const apply = () => applyPlayerDock({game, doc, appearance: ap, getUi: () => ui, peek: {tab: null, armed: false}, memory, storage: fakeStorage(), layout: null, toggleConfig: () => true, setTimer: () => 0, clearTimer: () => {}});
  return {doc, apply};
}

test('markup (0.104.0): a real round icon-only button in the head-row tools group beside the portrait slot, named Music, with tooltip and pressed state', async () => {
  const {ui} = mockUi(); const e = env({ui}); const dock = e.apply(); await settle();
  const music = dock.querySelector('[data-agm-dock="music"]'), ashen = dock.querySelector('[data-agm-dock="ashen-gate"]');
  assert.equal(music.tagName, 'BUTTON'); assert.equal(music.getAttribute('type'), 'button');
  assert.equal(music.getAttribute('aria-label'), 'Music'); assert.ok(music.getAttribute('data-tooltip'));
  assert.equal(music.getAttribute('aria-pressed'), 'false');
  assert.match(music.querySelector('i').className, /fa-music/); assert.equal(music.querySelector('i').getAttribute('aria-hidden'), 'true');
  assert.equal(music.querySelector('span'), null, 'icon only');
  assert.notEqual(music.parentElement, ashen.parentElement, 'no longer in the Ashen Gate slot');
  const tools = music.parentElement, head = tools.parentElement, portrait = dock.querySelector('[data-agm-dock-slot="portrait"]');
  assert.equal(tools.className, 'agm-dock__tools'); assert.equal(head.className, 'agm-dock__head');
  assert.equal(portrait.parentElement, head, 'portrait slot stays in the head row'); assert.equal(portrait.children.length, 0, 'the Hub fills the slot, Manager never does');
  assert.ok(!portrait.contains(music), 'not inside the Hub-filled element');
  const hk = head.children; assert.equal(hk[hk.indexOf(portrait) + 1], tools, 'tools group right after the portrait slot');
  const tk = tools.children; assert.deepEqual(tk.map(n => n.getAttribute('data-agm-dock')), ['music', 'macros']);
  assert.match(music.className, /agm-dock__round--small/);
  assert.equal(ashen.parentElement.children.filter(n => n.tagName === 'BUTTON' && n.getAttribute('data-agm-dock') !== 'ashen-gate').length, 0, 'Ashen Gate slot holds only its own button (and menu)');
  assert.doesNotMatch(`${music.getAttribute('data-tooltip')} ${music.getAttribute('aria-label')}`, /\b(new|beta|alpha|preview)\b/i);
});

test('toggle: opens Playlists (expanding), second press restores the previous tab and collapses again; aria-pressed follows', async () => {
  const {ui} = mockUi({active: 'chat', expanded: false}); const dock = env({ui}).apply(); await settle();
  const music = dock.querySelector('[data-agm-dock="music"]');
  music.click(); await settle();
  assert.equal(ui.sidebar.tabGroups.primary, 'playlists'); assert.equal(ui.sidebar.expanded, true);
  assert.equal(music.getAttribute('aria-pressed'), 'true');
  music.click(); await settle();
  assert.equal(ui.sidebar.tabGroups.primary, 'chat'); assert.equal(ui.sidebar.expanded, false);
  assert.equal(music.getAttribute('aria-pressed'), 'false');
});

test('toggle: from another tab in an open sidebar, closing returns to that tab and leaves the sidebar open', async () => {
  const {ui} = mockUi({active: 'actors', expanded: true}); const dock = env({ui}).apply(); await settle();
  const music = dock.querySelector('[data-agm-dock="music"]');
  music.click(); await settle(); assert.equal(ui.sidebar.tabGroups.primary, 'playlists');
  music.click(); await settle(); assert.equal(ui.sidebar.tabGroups.primary, 'actors'); assert.equal(ui.sidebar.expanded, true);
});

test('state follows the pane when it is closed another way', async () => {
  const {ui} = mockUi(); const dock = env({ui}).apply(); await settle();
  const music = dock.querySelector('[data-agm-dock="music"]');
  music.click(); await settle(); assert.equal(music.getAttribute('aria-pressed'), 'true');
  ui.sidebar.changeTab('chat'); await dock.agmSyncPressed(); assert.equal(music.getAttribute('aria-pressed'), 'false');
  ui.sidebar.changeTab('playlists'); await dock.agmSyncPressed(); assert.equal(music.getAttribute('aria-pressed'), 'true');
  ui.sidebar.collapse(); await dock.agmSyncPressed(); assert.equal(music.getAttribute('aria-pressed'), 'false');
});

test('fails soft: no sidebar API gives a clear notice and no throw; other buttons unaffected', async () => {
  const {ui, notes} = mockUi({withSidebar: false}); const dock = env({ui}).apply(); await settle();
  const music = dock.querySelector('[data-agm-dock="music"]');
  assert.doesNotThrow(() => music.click()); await settle();
  assert.deepEqual(notes, ['The music controls could not be opened from here.']);
  assert.equal(music.getAttribute('aria-pressed'), 'false');
  assert.ok(dock.querySelector('[data-agm-dock="combat"]')); assert.ok(dock.querySelector('[data-agm-dock="ashen-gate"]'));
  const noUi = env({ui: null}).apply(); await settle();
  assert.doesNotThrow(() => noUi.querySelector('[data-agm-dock="music"]').click());
});

test('visibility: players with the dock on see it; the GM and a dock turned off do not', async () => {
  assert.ok(env({ui: mockUi().ui}).apply()?.querySelector('[data-agm-dock="music"]'));
  assert.equal(env({isGM: true, ui: mockUi().ui}).apply(), null);
  assert.equal(env({dockOn: false, ui: mockUi().ui}).apply(), null);
});

test('CSS (0.104.0): small round buttons (28px) with a 36px hit area, visible focus, pressed is not colour only, full-width rows again, no motion added', () => {
  const css = read('../styles/player-dock.css');
  assert.match(css, /\.agm-dock__btn\.agm-dock__round \{[^}]*width: 1\.75rem[^}]*height: 1\.75rem[^}]*border-radius: 50%/);
  assert.match(css, /\.agm-dock__round::after \{[^}]*inset: -0\.25rem/, '28px + 2x4px = 36px effective target');
  assert.match(css, /\.agm-dock__btn:focus-visible/); assert.match(css, /\.agm-dock__btn\[aria-pressed="true"\] \{[^}]*border-width: calc\(var\(--ag-border-w\) \* 2\)/);
  assert.doesNotMatch(css, /data-agm-dock-slot="ashen-gate"\] > \[data-agm-dock="ashen-gate"\]/, 'Ashen Gate / Combat rows back to normal width');
  assert.doesNotMatch(css, /data-agm-dock-slot="combat"\] \{ display: flex/);
  assert.doesNotMatch(css.slice(css.indexOf('/* ---- 0.104.0')).split('/* ---- 0.85.4')[0], /animation|transition/);
});

test('minimized: the tools group hides with the body and portrait; the handle stays', async () => {
  const dock = env({ui: mockUi().ui}).apply(); await settle();
  const tools = dock.querySelector('[data-agm-dock-tools]'), handle = dock.querySelector('[data-agm-dock="minimize"]');
  assert.ok(!tools.hidden); handle.click(); await settle();
  assert.equal(tools.hidden, true); assert.equal(dock.querySelector('[data-agm-dock-slot="portrait"]').hidden, true);
  handle.click(); await settle(); assert.ok(!tools.hidden);
});

test('layout: the tools group is a Manager element, present with an empty portrait slot, in every corner', async () => {
  for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) {
    const doc = new FakeDocument(); doc.body.classList = {add() {}, remove() {}, toggle: () => false, contains: () => false}; doc.documentElement = {style: {setProperty() {}, removeProperty() {}}};
    const ap = {getState: () => ({playerDock: true, playerDockCorner: corner}), subscribe: () => () => {}};
    const dock = applyPlayerDock({game: {user: {isGM: false, id: 'p1'}, modules: new Map()}, doc, appearance: ap, getUi: () => mockUi().ui, peek: {tab: null, armed: false}, memory: {}, storage: fakeStorage(), layout: null, toggleConfig: () => true, setTimer: () => 0, clearTimer: () => {}}); await settle();
    assert.equal(dock.getAttribute('data-corner'), corner); assert.equal(dock.querySelector('[data-agm-dock="music"]').parentElement, dock.querySelector('[data-agm-dock-tools]'));
  }
});

test('popout position memory and the other toggles are untouched', async () => {
  const src = read('../scripts/player-dock.js');
  assert.match(src, /combat: \(\) => toggleTab\('combat', 'popout'/); assert.match(src, /music: \(\) => toggleTab\('playlists', 'tab'/);
  const m = JSON.parse(read('../module.json')); assert.equal(m.version, MODULE_VERSION); assert.ok(m.download.endsWith(`/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`));
});

// ---- Macros button (beside Combat)
test('macros markup: real round icon-only button in the tools group after Music, named Macros', async () => {
  const dock = env({ui: mockUi().ui}).apply(); await settle();
  const m = dock.querySelector('[data-agm-dock="macros"]'), c = dock.querySelector('[data-agm-dock="combat"]');
  assert.equal(m.tagName, 'BUTTON'); assert.equal(m.getAttribute('type'), 'button');
  assert.equal(m.getAttribute('aria-label'), 'Macros'); assert.ok(m.getAttribute('data-tooltip')); assert.equal(m.getAttribute('aria-pressed'), 'false');
  assert.match(m.querySelector('i').className, /fa-code/); assert.equal(m.querySelector('span'), null);
  const mu = dock.querySelector('[data-agm-dock="music"]'); assert.equal(m.parentElement, mu.parentElement); assert.equal(mu.parentElement.children[1], m);
  assert.notEqual(m.parentElement, c.parentElement); assert.equal(c.parentElement.children.length, 1, 'Combat slot holds only Combat');
  assert.doesNotMatch(`${m.getAttribute('data-tooltip')}`, /\b(new|beta|alpha|preview)\b/i);
});
test('macros toggle: opens the Macros tab, second press restores; follows outside changes; Music is independent', async () => {
  const {ui} = mockUi({active: 'chat', expanded: false}); const dock = env({ui}).apply(); await settle();
  const m = dock.querySelector('[data-agm-dock="macros"]'), mu = dock.querySelector('[data-agm-dock="music"]');
  m.click(); await settle();
  assert.equal(ui.sidebar.tabGroups.primary, 'macros'); assert.equal(ui.sidebar.expanded, true);
  assert.equal(m.getAttribute('aria-pressed'), 'true'); assert.equal(mu.getAttribute('aria-pressed'), 'false');
  ui.sidebar.changeTab('chat'); await dock.agmSyncPressed(); assert.equal(m.getAttribute('aria-pressed'), 'false');
  m.click(); await settle(); m.click(); await settle();
  assert.equal(ui.sidebar.tabGroups.primary, 'chat'); assert.equal(ui.sidebar.expanded, true, 'sidebar was already open when re-pressed');
});
test('macros fails soft without a sidebar API', async () => {
  const {ui, notes} = mockUi({withSidebar: false}); const dock = env({ui}).apply(); await settle();
  assert.doesNotThrow(() => dock.querySelector('[data-agm-dock="macros"]').click()); await settle();
  assert.deepEqual(notes, ['The macros could not be opened from here.']);
  assert.ok(dock.querySelector('[data-agm-dock="combat"]'));
});

// ---- Locations launcher opens Locations' own window, not the Character Hub
test('Locations dock launcher calls the Locations api.open() directly and never touches the Character Hub', async () => {
  const {listDockLaunchers, DOCK_LAUNCHERS} = await import('../scripts/player-dock.js');
  assert.ok(DOCK_LAUNCHERS.some(l => l.id === 'ashen-gate-locations'));
  const calls = [];
  const access = {contract: 'ag-player-access/1', getState: () => ({contract: 'ag-player-access/1', audience: 'player', playerAccessEnabled: true})};
  const modules = new Map([
    ['ashen-gate-locations', {active: true, api: {open: () => { calls.push('locations.open'); }, playerAccess: access}}],
    ['ashen-gate-character-hub', {active: true, get api() { calls.push('hub touched'); return {open: () => calls.push('hub.open')}; }}]
  ]);
  const list = await listDockLaunchers({modules, isGM: false});
  await list.find(l => l.id === 'ashen-gate-locations').open();
  assert.deepEqual(calls, ['locations.open']);
  assert.doesNotMatch(read('../scripts/player-dock.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''), /character-hub|openTab|hub\./i);
});
