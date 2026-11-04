// Dock 0.2.2: (A) the docked scene-controls state belongs to one profile at a time; (B) right corners are placed from the screen, not #ui-left.
// Mocked DOM + the stylesheet text. Proves logic and CSS rules, not the live Foundry layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {createControlsLayout, CONTROLS_DOCKED_CLASS, OWNER_ATTR} from '../scripts/dock-controls.js';
import {applyPlayerDock, installPlayerDock} from '../scripts/player-dock.js';
import {applyGmDock, installGmDock} from '../scripts/gm-dock.js';
import {createRegistry} from '../scripts/registry.js';
import * as L from '../scripts/gm-dock-layout.js';
import {makeGame} from './helpers.mjs';

function env() {
  const doc = new FakeDocument(), set = new Set(), vars = new Map();
  doc.body.classList = {add: c => set.add(c), remove: c => set.delete(c), toggle: (c, on) => { on ? set.add(c) : set.delete(c); return on; }, contains: c => set.has(c), set};
  doc.documentElement = {style: {setProperty: (k, v) => vars.set(k, v), removeProperty: k => vars.delete(k)}};
  doc.querySelector = sel => sel.startsWith('#') ? doc.getElementById(sel.slice(1)) : doc.body.querySelector(sel);
  doc.querySelectorAll = sel => doc.body.querySelectorAll(sel);
  const nav = doc.createElement('nav', {id: 'scene-controls'}); doc.body.append(nav);
  nav.getBoundingClientRect = () => ({left: 424, right: 736, top: 50, height: 70, width: 311.4});
  const dock = doc.createElement('div'); dock.getBoundingClientRect = () => ({left: 1362, right: 1536, top: 8, height: 200, width: 174});
  return {doc, set, vars, dock, body: doc.body, docked: () => set.has(CONTROLS_DOCKED_CLASS), corner: () => doc.body.getAttribute('data-agm-dock-corner'), owner: () => doc.body.getAttribute(OWNER_ATTR)};
}
// As in production: the player dock and the GM dock each have their own layout object over the same document.
const pair = e => ({player: createControlsLayout({doc: e.doc, win: {}}), gm: createControlsLayout({doc: e.doc, win: {}})});
const on = (layout, e, owner, corner = 'top-right') => layout.enable({dock: e.dock, corner, controls: true, pullNav: false, owner});
const keeps = (e, corner, owner, msg) => { assert.ok(e.docked(), `${msg}: docked class`); assert.equal(e.corner(), corner, `${msg}: corner`); assert.equal(e.owner(), owner, `${msg}: owner`); assert.ok(e.vars.has('--agm-controls-w'), `${msg}: vars`); };

test('A: player enable, then the GM profile disables (the exact 0.2.1 sequence): the player layout stays', () => {
  const e = env(), {player, gm} = pair(e);
  on(player, e, 'player'); keeps(e, 'top-right', 'player', 'enabled');
  assert.equal(gm.disable('gm'), false); keeps(e, 'top-right', 'player', 'after gm disable');
  assert.equal(gm.enableNavOnly === undefined, false);
  assert.equal(player.disable('player'), true); assert.equal(e.docked(), false); assert.equal(e.corner(), null); assert.equal(e.owner(), null); assert.equal(e.vars.size, 0);
});

test('A mirror: GM enable, then the player profile disables: the GM layout stays', () => {
  const e = env(), {player, gm} = pair(e);
  on(gm, e, 'gm', 'bottom-right'); player.disable('player'); keeps(e, 'bottom-right', 'gm', 'after player disable');
  assert.equal(gm.disable('gm'), true); assert.equal(e.docked(), false); assert.equal(e.owner(), null);
});

test('A: a disable without an owner, or with nothing owned, still cleans up as before', () => {
  const e = env(), {player} = pair(e);
  on(player, e, 'player'); assert.equal(player.disable(), true); assert.equal(e.docked(), false);
  e.body.classList.add(CONTROLS_DOCKED_CLASS); e.body.setAttribute('data-agm-dock-corner', 'top-left');   // stale state with no owner
  assert.equal(player.disable('player'), true); assert.equal(e.docked(), false); assert.equal(e.corner(), null);
});

test('A: enable then enableNavOnly by another owner cannot be torn down by the first owner\'s disable', () => {
  const e = env(), {player, gm} = pair(e);
  gm.enableNavOnly('gm'); assert.equal(e.owner(), 'gm'); assert.equal(player.disable('player'), false); assert.equal(e.owner(), 'gm');
  assert.equal(gm.disable('gm'), true);
});

// ---- through applyPlayerDock / applyGmDock with real layouts
function profiles({isGM, state}) {
  const game = makeGame({isGM, userId: isGM ? 'g1' : 'p1'}), registry = createRegistry({game, warn() {}});
  L.setEntrySource(() => [...L.CORE_GM_ENTRIES, ...registry.entries('gm')]);
  const e = env(), layouts = pair(e), settings = {gmDock: true, gmDockCorner: 'top-right', gmDockLayout: ''};
  const ap = {getState: () => state, subscribe: () => () => {}};
  const common = {game, doc: e.doc, registry, peek: {}, memory: {}, storage: fakeStorage(), setTimer: () => 0, clearTimer: () => {}};
  const ui = () => ({notifications: {warn() {}}});
  const player = () => applyPlayerDock({...common, appearance: ap, getUi: ui, layout: layouts.player, toggleConfig: async () => true, configOpen: () => false});
  const gm = () => applyGmDock({...common, appearance: ap, getUi: ui, layout: layouts.gm, getSetting: k => settings[k], fromUuid: async () => null});
  return {e, player, gm, settings};
}
const playerState = {playerDock: true, playerDockCorner: 'top-right', dockSceneControls: true};
const gmState = {dockSceneControls: true};

test('A: a PLAYER with the dock and docked controls on: every order, repeat and re-render keeps the docked class, corner and owner', () => {
  const orders = [['player', 'gm'], ['gm', 'player'], ['player', 'gm', 'player', 'gm', 'player'], ['gm', 'gm', 'player', 'player', 'gm']];
  for (const order of orders) {
    const p = profiles({isGM: false, state: playerState});
    for (const step of order) p[step]();
    keeps(p.e, 'top-right', 'player', order.join('>'));
    p.player(); p.gm(); keeps(p.e, 'top-right', 'player', `${order.join('>')} re-render`);   // hook-driven re-render: both installs apply again
  }
});

test('A mirror: a GM with the GM dock and docked controls: the player profile never disturbs it', () => {
  for (const order of [['gm', 'player'], ['player', 'gm'], ['player', 'gm', 'player', 'gm']]) {
    const p = profiles({isGM: true, state: gmState});
    for (const step of order) p[step]();
    keeps(p.e, 'top-right', 'gm', order.join('>'));
    p.player(); p.gm(); keeps(p.e, 'top-right', 'gm', `${order.join('>')} re-render`);
  }
});

test('A: turning the GM dock off removes its docked state; a player\'s docked state is not removed by the same call path', () => {
  const g = profiles({isGM: true, state: gmState});
  g.gm(); keeps(g.e, 'top-right', 'gm', 'on'); g.settings.gmDock = false; g.gm(); g.player();
  assert.equal(g.e.docked(), false); assert.equal(g.e.corner(), null); assert.equal(g.e.owner(), null);
  const p = profiles({isGM: false, state: {...playerState, playerDock: false}});
  p.player(); p.gm(); assert.equal(p.e.docked(), false);
  const q = profiles({isGM: false, state: playerState}); q.player(); q.gm(); q.player(); keeps(q.e, 'top-right', 'player', 'player stays');
});

test('A: applyGmDock returns before touching shared state for a non-GM; applyPlayerDock does not place() for a GM', () => {
  const calls = [];
  const game = makeGame({isGM: false, userId: 'p1'}), registry = createRegistry({game, warn() {}});
  const layout = {enable: o => calls.push(['enable', o]), disable: o => calls.push(['disable', o]), enableNavOnly: o => calls.push(['nav', o]), measure() {}};
  const e = env();
  const base = {game, doc: e.doc, registry, appearance: {getState: () => ({pullSceneNavigationLeft: true})}, layout, getSetting: () => true, peek: {}, memory: {}, storage: fakeStorage(), setTimer: () => 0, clearTimer: () => {}};
  assert.equal(applyGmDock(base), null); assert.deepEqual(calls, []);
  const gameGm = makeGame({isGM: true, userId: 'g1'});
  applyPlayerDock({...base, game: gameGm, registry: createRegistry({game: gameGm, warn() {}}), toggleConfig: async () => true, configOpen: () => false}); assert.deepEqual(calls, []);
});

// ---- B
test('B: the layout publishes the controls\' measured width (rounded up) for the right corners, and clears it with the rest', () => {
  const e = env(), {player} = pair(e);
  on(player, e, 'player'); assert.equal(e.vars.get('--agm-controls-w'), '312px');
  player.disable('player'); assert.equal(e.vars.has('--agm-controls-w'), false);
  const noWidth = env(); noWidth.doc.getElementById('scene-controls').getBoundingClientRect = () => ({}); on(pair(noWidth).gm, noWidth, 'gm');
  assert.equal(noWidth.vars.get('--agm-controls-w'), '0px', 'unreadable width: 0, never NaN');
});

const css = fs.readFileSync(new URL('../styles/player-dock.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({sel: m[1].trim(), body: m[2]}));

test('B stylesheet: docked #scene-controls never uses `right:` or `inset` offsets (its containing block is the transformed #ui-left)', () => {
  const docked = blocks.filter(b => /agm-controls-docked/.test(b.sel) && /#scene-controls\s*$/.test(b.sel.split(',').pop().trim()) || /agm-controls-docked.*#scene-controls/.test(b.sel));
  assert.ok(docked.length > 8);
  for (const b of docked) assert.doesNotMatch(b.body, /(^|[;\s])right\s*:/, b.sel);
  assert.ok(docked.some(b => /inset:\s*auto/.test(b.body)), 'inset only resets');
});

test('B stylesheet: right corners (open and collapsed sidebar) derive left from the viewport width and the measured controls width', () => {
  for (const corner of ['top-right', 'bottom-right']) {
    const rules = blocks.filter(b => new RegExp(`data-agm-dock-corner="${corner}"\\] #scene-controls$`).test(b.sel));
    const lefts = rules.map(b => b.body.match(/(?:^|[;\s])left\s*:\s*([^;]+)/)?.[1]).filter(Boolean);
    assert.equal(lefts.length, 2, `${corner}: one left for the open sidebar, one for the collapsed`);
    for (const left of lefts) assert.match(left, /calc\(100vw - var\(--agm-controls-w, 0px\) - /, corner);
    assert.ok(lefts.some(l => /--sidebar-width/.test(l)) && lefts.some(l => /4rem/.test(l)), corner);
    assert.ok(rules.some(b => /bottom\s*:/.test(b.body) || /top\s*:/.test(b.body)), `${corner} keeps its vertical anchor`);
  }
  for (const corner of ['top-left', 'bottom-left', 'custom']) {
    const r = blocks.filter(b => new RegExp(`data-agm-dock-corner="${corner}"\\] #scene-controls$`).test(b.sel));
    assert.ok(r.every(b => !/--agm-controls-w/.test(b.body)) && r.some(b => /left\s*:/.test(b.body)), `${corner} unchanged: left from its own variable`);
  }
});

test('B stylesheet: rows still wrap inside the screen at right corners (max-width from the viewport)', () => {
  assert.ok(blocks.some(b => /top-right"\] #scene-controls,/.test(b.sel) && /max-width:\s*calc\(100vw/.test(b.body)));
  assert.ok(blocks.some(b => /^body\.agm-controls-docked #scene-controls > menu$/.test(b.sel) && /flex-wrap:\s*wrap/.test(b.body)));
});

test('version: module.json, package.json and config agree on 0.2.2', async () => {
  const mod = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  assert.equal(mod.version, '0.2.2'); assert.match(mod.download, /ashen-gate-dock-v0\.2\.2\/ashen-gate-dock\.zip$/);
  assert.equal((await import('../scripts/config.js')).VERSION, '0.2.2');
});

// ---- the Battle Sim / Utilities / Quest Log / Renown report: windows opened from the GM dock re-ran the PLAYER dock's apply, which disabled the GM's layout
test('A (GM, installed docks): hooks and tracker/registry changes fired by dock-entry windows never touch the GM\'s docked body state', async () => {
  const game = makeGame({isGM: true, userId: 'g1'}), registry = createRegistry({game, warn() {}});
  L.setEntrySource(() => [...L.CORE_GM_ENTRIES, ...registry.entries('gm')]);
  const e = env(), handlers = new Map();
  const hooks = {on: (name, fn) => { (handlers.get(name) ?? handlers.set(name, []).get(name)).push(fn); return handlers.size; }, off() {}};
  const trackerListeners = new Set(), tracker = {onChange: fn => { trackerListeners.add(fn); return () => trackerListeners.delete(fn); }, isOpen: () => false};
  const state = {dockSceneControls: true, pullSceneNavigationLeft: true};
  const appearance = {getState: () => state, subscribe: () => () => {}};
  const settings = {gmDock: true, gmDockCorner: 'top-left', gmDockLayout: ''};
  const common = {game, hooks, doc: e.doc, registry, tracker, getUi: () => ({notifications: {warn() {}}}), appearance, storage: fakeStorage()};
  installGmDock({...common, getSetting: k => settings[k], fromUuid: async () => null, openCustomize: () => true});
  installPlayerDock({...common});
  const snapshot = () => JSON.stringify({docked: e.docked(), corner: e.corner(), owner: e.owner(), vars: [...e.vars.entries()].sort(), classes: [...e.set].sort()});
  assert.ok(e.docked()); const before = snapshot(); assert.match(before, /top-left/);
  const fire = (name, ...args) => { for (const fn of handlers.get(name) ?? []) fn(...args); };
  const windows = ['BattleSimApp', 'UtilitiesApp', 'QuestLogApp', 'RenownApp', 'CodexApp', 'DowntimeApp'].map(id => ({id, constructor: {name: id}, hasFrame: true, rendered: true, close() {}}));
  for (const app of windows) {
    for (const name of ['renderApplicationV2', 'renderApplication', 'closeApplicationV2', 'closeApplication', 'renderSidebar', 'renderSceneControls', 'renderCombatTracker', 'closeCombatTracker', 'renderUserConfig', 'closeUserConfig', 'changeSidebarTab', 'collapseSidebar'])
      fire(name, app, {});
    for (const fn of [...trackerListeners]) fn();                       // the window tracker attributes a window to an entry (about 5 s after opening)
    registry.register({id: `e-${app.id.toLowerCase()}`, moduleId: 'ashen-gate-x', label: app.id, icon: 'fa-solid fa-star', profiles: ['gm'], group: 'run', gmOrder: 500, open: () => true});   // a module registers/updates an entry
    assert.equal(snapshot(), before, `after ${app.id}`);
  }
});
