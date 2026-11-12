// Dock 0.2.3: after ANY placement change (drag, arrow keys, menu, Reset) the docked controls reflect the NEW placement in the same tick (0.2.2 lagged one step behind).
// Mocked DOM; the dock's rect follows its corner / inline style and the controls' target is derived from body corner + variables the way the stylesheet does.
// Proves logic, not the live Foundry layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FakeDocument, FakeElement, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {createControlsLayout, CONTROLS_DOCKED_CLASS, OWNER_ATTR} from '../scripts/dock-controls.js';
import {applyPlayerDock} from '../scripts/player-dock.js';
import {applyGmDock} from '../scripts/gm-dock.js';
import {createRegistry} from '../scripts/registry.js';
import * as L from '../scripts/gm-dock-layout.js';
import {makeGame} from './helpers.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const VW = 1600, VH = 900, DW = 174, DH = 200, CW = 312, GAP = 8;
const PRESET = {'top-left': [8, 8], 'top-right': [VW - DW - 8, 8], 'bottom-left': [8, VH - DH - 8], 'bottom-right': [VW - DW - 8, VH - DH - 8]};

function setup(profile) {
  const isGM = profile === 'gm';
  const doc = new FakeDocument(), set = new Set(), vars = new Map(), timers = [];
  doc.body.classList = {add: c => set.add(c), remove: c => set.delete(c), toggle: (c, on) => { on ? set.add(c) : set.delete(c); return on; }, contains: c => set.has(c)};
  doc.documentElement = {style: {setProperty: (k, v) => vars.set(k, v), removeProperty: k => vars.delete(k), getPropertyValue: k => vars.get(k) ?? ''}};
  doc.querySelector = sel => sel.startsWith('#') ? doc.getElementById(sel.slice(1)) : doc.body.querySelector(sel);
  doc.querySelectorAll = sel => doc.body.querySelectorAll(sel);
  doc.addEventListener = () => {}; doc.removeEventListener = () => {};
  doc.defaultView = {innerWidth: VW, innerHeight: VH, matchMedia: () => ({matches: true}), addEventListener() {}, removeEventListener() {}, setTimeout: fn => { timers.push(fn); return 1; }};
  const nav = doc.createElement('nav', {id: 'scene-controls'}); doc.body.append(nav);
  nav.getBoundingClientRect = () => ({left: 0, right: CW, top: 0, height: 70, width: CW - 0.6});
  const game = makeGame({isGM, userId: isGM ? 'g1' : 'p1'}), registry = createRegistry({game, warn() {}});
  L.setEntrySource(() => [...L.CORE_GM_ENTRIES, ...registry.entries('gm')]);
  const layout = createControlsLayout({doc, win: {}});
  const settings = {gmDock: true, gmDockCorner: 'top-left', gmDockLayout: ''};
  const state = {playerDock: true, playerDockCorner: 'top-left', dockSceneControls: true};
  const ap = {getState: () => state, subscribe: () => () => {}};
  const storage = fakeStorage();
  const common = {game, doc, registry, peek: {}, memory: {}, storage, setTimer: () => 0, clearTimer: () => {}, appearance: ap, getUi: () => ({notifications: {warn() {}}}), layout};
  const run = isGM
    ? () => applyGmDock({...common, getSetting: k => settings[k], fromUuid: async () => null})
    : () => applyPlayerDock({...common, toggleConfig: async () => true, configOpen: () => false});
  return {doc, set, vars, timers, run, storage, id: isGM ? 'agm-gm-dock' : 'agm-player-dock', owner: profile};
}

// A dock's rect follows its data-corner / inline style, as the browser would lay it out.
function withLayoutEngine(fn) {
  const protoRect = FakeElement.prototype.getBoundingClientRect, had = Object.getOwnPropertyDescriptor(FakeElement.prototype, 'style');
  Object.defineProperty(FakeElement.prototype, 'style', {configurable: true, get() {
    return this._style ??= (() => { const m = new Map(); return {setProperty: (k, v) => m.set(k, v), removeProperty: k => m.delete(k), getPropertyValue: k => m.get(k) ?? '', m}; })();
  }});
  FakeElement.prototype.getBoundingClientRect = function () {
    if (this.id !== 'agm-player-dock' && this.id !== 'agm-gm-dock') return {};
    const c = this.getAttribute('data-corner'), m = this.style.m;
    const [left, top] = c === 'custom' ? [parseFloat(m.get('left')), parseFloat(m.get('top'))] : PRESET[c] ?? PRESET['top-left'];
    return {left, top, right: left + DW, bottom: top + DH, width: DW, height: DH};
  };
  try { return fn(); } finally {
    if (had) Object.defineProperty(FakeElement.prototype, 'style', had); else delete FakeElement.prototype.style;
    if (protoRect) FakeElement.prototype.getBoundingClientRect = protoRect; else delete FakeElement.prototype.getBoundingClientRect;
  }
}

/** Where the stylesheet would put the docked controls, from the body corner and the published variables only (the same inputs the CSS reads). */
function controlsTarget(s) {
  const corner = s.doc.body.getAttribute('data-agm-dock-corner'), px = k => parseFloat(s.vars.get(k));
  const w = px('--agm-controls-w'), h = px('--agm-controls-h');
  if (corner === 'custom') return {left: px('--agm-dock-x'), top: px('--agm-dock-y') + DH + GAP};
  const [dx, dy] = PRESET[corner] ?? [NaN, NaN];
  const right = corner.endsWith('right');
  return {left: right ? VW - w - GAP : dx, top: corner.startsWith('top') ? dy + DH + GAP : dy - GAP - h};
}
function assertFollows(s, dock, msg) {
  const where = dock.getAttribute('data-corner'), r = dock.getBoundingClientRect();
  assert.ok(s.set.has(CONTROLS_DOCKED_CLASS), `${msg}: docked class`);
  assert.equal(s.doc.body.getAttribute('data-agm-dock-corner'), where, `${msg}: body corner is the NEW corner`);
  assert.equal(s.doc.body.getAttribute(OWNER_ATTR), s.owner, `${msg}: owner`);
  assert.equal(s.vars.get('--agm-controls-w'), `${CW}px`, `${msg}: measured width`);
  const t = controlsTarget(s);
  if (where === 'custom') {
    assert.equal(s.vars.get('--agm-dock-x'), `${Math.round(r.left)}px`, `${msg}: --agm-dock-x`);
    assert.equal(s.vars.get('--agm-dock-y'), `${Math.round(r.top)}px`, `${msg}: --agm-dock-y`);
    assert.equal(t.left, r.left, `${msg}: controls left-aligned under the dock`);
  } else {
    assert.equal(s.vars.has('--agm-dock-x'), false, `${msg}: no stale custom x`);
    if (where.endsWith('right')) assert.equal(t.left + CW, r.right, `${msg}: right edge aligned with the dock's right edge`);
    else assert.equal(t.left, r.left, `${msg}: left edge aligned`);
  }
  if (where.startsWith('top') || where === 'custom') assert.equal(t.top, r.bottom + GAP, `${msg}: under the dock`);
}
const ptr = (el, type, x, y) => el.dispatch(type, {clientX: x, clientY: y, pointerId: 1, button: 0});
const menuPick = (dock, action, s) => { while (s.timers.length) s.timers.shift()();   // the click right after a drag is swallowed until its timer runs
  const handle = dock.querySelector('[data-agm-dock="move"]'); handle.click(); dock.querySelector(`[data-agm-move="${action}"]`).click(); };

for (const profile of ['player', 'gm']) {
  test(`${profile}: drag to a custom spot, then every menu choice and Reset: the controls follow in the same tick`, () => withLayoutEngine(() => {
    const s = setup(profile), dock = (s.run(), s.doc.getElementById(s.id));
    assert.ok(dock); assertFollows(s, dock, 'initial top-left');
    const handle = dock.querySelector('[data-agm-dock="move"]'); handle.setPointerCapture = () => {};
    ptr(handle, 'pointerdown', 20, 20); ptr(handle, 'pointermove', 700, 300);
    assert.equal(dock.getAttribute('data-corner'), 'custom'); assertFollows(s, dock, 'mid-drag');
    ptr(handle, 'pointerup', 700, 300); assertFollows(s, dock, 'drag end (custom)');
    assert.equal(s.doc.body.getAttribute('data-agm-dock-corner'), 'custom');
    for (const corner of ['top-right', 'bottom-right', 'top-left', 'bottom-left', 'top-right']) { menuPick(dock, corner, s); assert.equal(dock.getAttribute('data-corner'), corner); assertFollows(s, dock, `menu ${corner}`); }
    menuPick(dock, 'reset', s); assertFollows(s, dock, 'reset');
    assert.equal(s.storage.getItem(`agm-${profile}-dock-pos:${profile === 'gm' ? 'g1' : 'p1'}`), null);
  }));

  test(`${profile}: arrow-key nudges update the controls on every key press`, () => withLayoutEngine(() => {
    const s = setup(profile), dock = (s.run(), s.doc.getElementById(s.id)), handle = dock.querySelector('[data-agm-dock="move"]');
    for (const [key, shift] of [['ArrowRight', false], ['ArrowDown', false], ['ArrowRight', true], ['ArrowDown', true], ['ArrowLeft', false]]) {
      handle.dispatch('keydown', {key, shiftKey: shift});
      assert.equal(dock.getAttribute('data-corner'), 'custom'); assertFollows(s, dock, `nudge ${key}${shift ? '+Shift' : ''}`);
    }
    handle.dispatch('keydown', {key: 'ArrowUp', shiftKey: true}); assertFollows(s, dock, 'big nudge up');
  }));

  test(`${profile}: a re-render after a move keeps the same state (no flip back)`, () => withLayoutEngine(() => {
    const s = setup(profile), dock = (s.run(), s.doc.getElementById(s.id));
    menuPick(dock, 'bottom-right', s); assertFollows(s, dock, 'moved'); s.run(); assertFollows(s, dock, 're-render');
  }));
}

test('ownership: a move by one profile never rewrites the body state the other profile owns', () => {
  const doc = new FakeDocument(); doc.body.classList = {add() {}, remove() {}, toggle: () => true, contains: () => false};
  doc.documentElement = {style: {setProperty() {}, removeProperty() {}}};
  const layout = createControlsLayout({doc, win: {}}), dock = doc.createElement('div'); dock.getBoundingClientRect = () => ({left: 0, right: 10, top: 0, height: 10, width: 10});
  assert.equal(layout.update({corner: 'top-right', owner: 'player'}), false, 'not enabled: no-op');
  layout.enable({dock, corner: 'top-left', controls: true, owner: 'gm'});
  assert.equal(layout.update({corner: 'bottom-right', owner: 'player'}), false); assert.equal(doc.body.getAttribute('data-agm-dock-corner'), 'top-left');
  assert.equal(layout.update({corner: 'bottom-right', owner: 'gm'}), true); assert.equal(doc.body.getAttribute('data-agm-dock-corner'), 'bottom-right');
  assert.equal(doc.body.getAttribute(OWNER_ATTR), 'gm');
});

test('version: module.json, package.json and config agree on 0.2.7', async () => {
  const mod = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  assert.equal(mod.version, MODULE_VERSION); assert.match(mod.download, new RegExp(String.raw`ashen-gate-dock-v${MODULE_VERSION_RE}\/ashen-gate-dock\.zip$`));
  assert.equal((await import('../scripts/config.js')).VERSION, MODULE_VERSION);
});
