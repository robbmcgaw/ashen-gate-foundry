/** 0.103.0: the player dock's Music button (toggles the Playlists sidebar tab). Mocked Foundry and DOM: proves markup, aria state and toggle logic, not the live V14 layout. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {applyPlayerDock} from '../scripts/player-dock.js';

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

test('markup: a real round icon-only button right after Ashen Gate, named Music, with tooltip and pressed state', async () => {
  const {ui} = mockUi(); const e = env({ui}); const dock = e.apply(); await settle();
  const music = dock.querySelector('[data-agm-dock="music"]'), ashen = dock.querySelector('[data-agm-dock="ashen-gate"]');
  assert.equal(music.tagName, 'BUTTON'); assert.equal(music.getAttribute('type'), 'button');
  assert.equal(music.getAttribute('aria-label'), 'Music'); assert.ok(music.getAttribute('data-tooltip'));
  assert.equal(music.getAttribute('aria-pressed'), 'false');
  assert.match(music.querySelector('i').className, /fa-music/); assert.equal(music.querySelector('i').getAttribute('aria-hidden'), 'true');
  assert.equal(music.querySelector('span'), null, 'icon only');
  assert.equal(music.parentElement, ashen.parentElement, 'same row/slot as Ashen Gate');
  const kids = ashen.parentElement.children; assert.equal(kids[kids.indexOf(music) - 1], ashen, 'next in focus order after Ashen Gate');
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

test('CSS: round, 44px, visible focus, pressed is not colour only, Ashen Gate keeps its width, no motion added', () => {
  const css = read('../styles/player-dock.css');
  assert.match(css, /\.agm-dock__round \{[^}]*width: 2\.75rem[^}]*height: 2\.75rem[^}]*border-radius: 50%/);
  assert.match(css, /\.agm-dock__btn:focus-visible/); assert.match(css, /\.agm-dock__btn\[aria-pressed="true"\] \{[^}]*border-width: 2px/);
  assert.match(css, /\[data-agm-dock="ashen-gate"\],[\s\S]*\[data-agm-dock="combat"\] \{ flex: 1 1 auto; min-width: max-content/);
  assert.doesNotMatch(css.slice(css.indexOf('/* ---- 0.103.0')), /animation|transition/);
});

test('popout position memory and the other toggles are untouched', async () => {
  const src = read('../scripts/player-dock.js');
  assert.match(src, /combat: \(\) => toggleTab\('combat', 'popout'/); assert.match(src, /music: \(\) => toggleTab\('playlists', 'tab'/);
  const m = JSON.parse(read('../module.json')); assert.equal(m.version, '0.103.1'); assert.ok(m.download.endsWith('/ashen-gate-manager-v0.103.1/ashen-gate-manager.zip'));
});

// ---- Macros button (beside Combat)
test('macros markup: real round icon-only button right after Combat, named Macros', async () => {
  const dock = env({ui: mockUi().ui}).apply(); await settle();
  const m = dock.querySelector('[data-agm-dock="macros"]'), c = dock.querySelector('[data-agm-dock="combat"]');
  assert.equal(m.tagName, 'BUTTON'); assert.equal(m.getAttribute('type'), 'button');
  assert.equal(m.getAttribute('aria-label'), 'Macros'); assert.ok(m.getAttribute('data-tooltip')); assert.equal(m.getAttribute('aria-pressed'), 'false');
  assert.match(m.querySelector('i').className, /fa-code/); assert.equal(m.querySelector('span'), null);
  const kids = c.parentElement.children; assert.equal(m.parentElement, c.parentElement); assert.equal(kids[kids.indexOf(m) - 1], c);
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
