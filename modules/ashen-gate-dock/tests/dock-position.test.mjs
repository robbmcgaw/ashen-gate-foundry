// Re-positionable docks: drag, snap, keyboard, menu, clamp, fallback, per-profile memory, reset, reduced motion, and scene controls following. Mocked DOM; no layout engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {cleanPosition, readPosition, writePosition, clampPosition, isReachable, snapTarget, nudge, createDockPositioner, POSITION_KEY_PREFIX, MARGIN_PX, STEP_PX, BIG_STEP_PX} from '../scripts/dock-position.js';
import {createControlsLayout} from '../scripts/dock-controls.js';
import {createDockShell} from '../scripts/dock-core.js';

const VP = {w: 1200, h: 800}, SIZE = {w: 180, h: 300};
// A dock whose rect follows its corner / inline style, like the browser would lay it out.
const PRESET_AT = {'top-left': {left: 80, top: 8}, 'top-right': {left: 900, top: 8}, 'bottom-left': {left: 8, top: 480}, 'bottom-right': {left: 900, top: 480}};
function env({reduced = false, record = null, profile = 'player', userId = 'u1', preset = 'top-left', vp = {...VP}} = {}) {
  const doc = new FakeDocument(); doc.body.classList = {add() {}, remove() {}, toggle: () => false, contains: () => false}; doc.documentElement = {style: {setProperty() {}, removeProperty() {}, getPropertyValue: () => ''}};
  doc.addEventListener = (t, fn) => { (doc.ls ??= {})[t] = fn; }; doc.removeEventListener = () => {};
  const listeners = {};
  const win = {innerWidth: vp.w, innerHeight: vp.h, matchMedia: () => ({matches: reduced}), addEventListener: (t, fn) => { listeners[t] = fn; }, removeEventListener() {}, setTimeout: (fn) => { win.timers.push(fn); return 1; }, timers: [], listeners, vp};
  const shell = createDockShell(doc, {id: 'agm-player-dock', corner: preset, ariaLabel: 'x', noun: `${profile} dock`, slotDefs: [{id: 'portrait', order: 10}]});
  const dock = shell.root; doc.body.append(dock);
  const inline = new Map();
  dock.style = {setProperty: (k, v) => inline.set(k, v), removeProperty: k => inline.delete(k), getPropertyValue: k => inline.get(k) ?? ''};
  dock.getBoundingClientRect = () => {
    const c = dock.getAttribute('data-corner'), p = c === 'custom' ? {left: parseFloat(inline.get('left')), top: parseFloat(inline.get('top'))} : PRESET_AT[c] ?? PRESET_AT['top-left'];
    return {left: p.left, top: p.top, width: SIZE.w, height: SIZE.h, right: p.left + SIZE.w, bottom: p.top + SIZE.h};
  };
  const storage = fakeStorage(); if (record) storage.setItem(`${POSITION_KEY_PREFIX[profile]}${userId}`, JSON.stringify(record));
  const changes = [];
  const pos = createDockPositioner({doc, win, dock, profile, userId, storage, getPreset: () => preset, onChange: c => changes.push(c), noun: 'player dock'});
  const handle = dock.querySelector('[data-agm-dock="move"]');
  handle.setPointerCapture = () => {};
  return {doc, win, dock, storage, pos, handle, changes, inline, key: `${POSITION_KEY_PREFIX[profile]}${userId}`};
}
const ptr = (el, type, x, y, extra = {}) => el.dispatch(type, {clientX: x, clientY: y, pointerId: 1, button: 0, ...extra});

test('pure rules: cleaning, clamping, reachability, snapping and arrow steps', () => {
  assert.deepEqual(cleanPosition('{"corner":"bottom-left"}'), {corner: 'bottom-left'}); assert.deepEqual(cleanPosition({x: 10.4, y: 20.6}), {x: 10, y: 21});
  for (const bad of ['{nope', {corner: 'middle'}, {x: 'a', y: 1}, {x: NaN, y: 1}, [], null, 7]) assert.equal(cleanPosition(bad), null);
  assert.deepEqual(clampPosition({x: -50, y: 9000}, SIZE, VP), {x: MARGIN_PX, y: 800 - 300 - MARGIN_PX}); assert.deepEqual(clampPosition({x: 5000, y: 5}, SIZE, VP), {x: 1200 - 180 - MARGIN_PX, y: MARGIN_PX});
  assert.deepEqual(clampPosition({x: 0, y: 0}, {w: 2000, h: 2000}, VP), {x: MARGIN_PX, y: MARGIN_PX}, 'a dock bigger than the screen sticks to the margin');
  assert.equal(isReachable({x: 100, y: 100}, SIZE, VP), true); assert.equal(isReachable({x: 5000, y: 100}, SIZE, VP), false); assert.equal(isReachable({x: 100, y: -600}, SIZE, VP), false); assert.equal(isReachable({x: -170, y: 100}, SIZE, VP), false);
  assert.equal(snapTarget({left: 90, top: 20}, PRESET_AT), 'top-left'); assert.equal(snapTarget({left: 500, top: 300}, PRESET_AT), null); assert.equal(snapTarget({left: 880, top: 470}, PRESET_AT), 'bottom-right');
  assert.deepEqual(nudge({x: 100, y: 100}, 'ArrowLeft'), {x: 100 - STEP_PX, y: 100}); assert.deepEqual(nudge({x: 100, y: 100}, 'ArrowDown', true), {x: 100, y: 100 + BIG_STEP_PX}); assert.equal(nudge({x: 1, y: 1}, 'a'), null);
});

test('no saved position: the dock sits at the preset the settings say', () => {
  const e = env({preset: 'top-right'}); assert.equal(e.pos.apply(), 'top-right'); assert.equal(e.dock.getAttribute('data-corner'), 'top-right');
});

test('drag: moves the dock freely, clamped to the screen, remembered; the layout is told on every move', () => {
  const e = env(); e.pos.apply();
  ptr(e.handle, 'pointerdown', 100, 20); ptr(e.handle, 'pointermove', 400, 220);
  assert.equal(e.dock.getAttribute('data-corner'), 'custom'); assert.equal(e.inline.get('left'), '380px'); assert.equal(e.inline.get('top'), '208px');
  ptr(e.handle, 'pointermove', 5000, 5000); assert.equal(e.inline.get('left'), `${1200 - 180 - MARGIN_PX}px`); assert.equal(e.inline.get('top'), `${800 - 300 - MARGIN_PX}px`);
  ptr(e.handle, 'pointermove', 500, 320); ptr(e.handle, 'pointerup', 500, 320);
  assert.deepEqual(readPosition(e.storage, 'player', 'u1'), {x: 480, y: 308}); assert.ok(e.changes.length >= 3 && e.changes.every(c => c === 'custom'));
  assert.equal(e.pos.apply(), 'custom', 'applied again on the next draw');
});

test('a small wobble is a click (opens the position menu), not a drag', () => {
  const e = env(); e.pos.apply(); ptr(e.handle, 'pointerdown', 100, 20); ptr(e.handle, 'pointermove', 102, 21); ptr(e.handle, 'pointerup', 102, 21);
  assert.equal(e.dock.getAttribute('data-corner'), 'top-left'); assert.equal(readPosition(e.storage, 'player', 'u1'), null);
  e.handle.click(); assert.equal(e.pos.menuOpen, true); assert.equal(e.handle.getAttribute('aria-expanded'), 'true');
});

test('released near a corner preset it snaps to it (and the corner overrides the setting for this person); released elsewhere it stays', () => {
  const e = env(); e.pos.apply();
  ptr(e.handle, 'pointerdown', 100, 20); ptr(e.handle, 'pointermove', 100 + 790, 20 + 460); ptr(e.handle, 'pointerup', 890, 480);
  assert.deepEqual(readPosition(e.storage, 'player', 'u1'), {corner: 'bottom-right'}); assert.equal(e.dock.getAttribute('data-corner'), 'bottom-right'); assert.equal(e.inline.get('left'), undefined, 'no inline coordinates for a preset');
  const f = env(); f.pos.apply(); ptr(f.handle, 'pointerdown', 100, 20); ptr(f.handle, 'pointermove', 500, 300); ptr(f.handle, 'pointerup', 500, 300);
  assert.equal(f.dock.getAttribute('data-corner'), 'custom');
});

test('keyboard: arrows on the handle move it (Shift = big step), Enter/Space/click open the menu, Escape closes it and returns focus', () => {
  const e = env(); e.pos.apply();
  e.handle.focus(); e.handle.dispatch('keydown', {key: 'ArrowRight'}); assert.equal(e.inline.get('left'), `${80 + STEP_PX}px`);
  e.handle.dispatch('keydown', {key: 'ArrowDown', shiftKey: true}); assert.equal(e.inline.get('top'), `${8 + BIG_STEP_PX}px`);
  assert.deepEqual(readPosition(e.storage, 'player', 'u1'), {x: 90, y: 58});
  const def = e.handle.dispatch('keydown', {key: 'a'}); assert.equal(def.defaultPrevented, false, 'other keys are left alone');
  e.handle.click(); assert.equal(e.pos.menuOpen, true);
  const items = e.dock.querySelectorAll('[data-agm-move]'); assert.deepEqual(items.map(i => i.getAttribute('data-agm-move')), ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'reset']);
  assert.equal(e.doc.activeElement, items[0]);
  items[0].dispatch('keydown', {key: 'ArrowDown'}); assert.equal(e.doc.activeElement, items[1]); items[1].dispatch('keydown', {key: 'End'}); assert.equal(e.doc.activeElement, items[4]);
  items[4].dispatch('keydown', {key: 'Escape'}); assert.equal(e.pos.menuOpen, false); assert.equal(e.doc.activeElement, e.handle);
});

test('the Move menu: pick a preset, or Reset position, which removes the saved choice and returns to the setting\'s corner', () => {
  const e = env({preset: 'top-right'}); e.pos.apply(); e.handle.click();
  e.dock.querySelectorAll('[data-agm-move]').find(i => i.getAttribute('data-agm-move') === 'bottom-left').click();
  assert.deepEqual(readPosition(e.storage, 'player', 'u1'), {corner: 'bottom-left'}); assert.equal(e.dock.getAttribute('data-corner'), 'bottom-left'); assert.equal(e.pos.menuOpen, false);
  e.handle.click(); e.dock.querySelectorAll('[data-agm-move]').find(i => i.getAttribute('data-agm-move') === 'reset').click();
  assert.equal(e.storage.getItem(e.key), null); assert.equal(e.dock.getAttribute('data-corner'), 'top-right');
});

test('resize: a saved position is clamped back onto the screen; one that cannot be reached falls back to the preset and is kept for a bigger window', () => {
  const e = env({record: {x: 900, y: 450}}); assert.equal(e.pos.apply(), 'custom');
  e.win.vp.w = 1000; e.win.innerWidth = 1000; e.win.innerHeight = 600; e.win.listeners.resize();
  assert.equal(e.inline.get('left'), `${1000 - 180 - MARGIN_PX}px`); assert.equal(e.inline.get('top'), `${600 - 300 - MARGIN_PX}px`);
  const off = env({record: {x: 5000, y: 5000}, preset: 'bottom-left'}); assert.equal(off.pos.apply(), 'bottom-left'); assert.equal(off.dock.getAttribute('data-corner'), 'bottom-left');
  assert.deepEqual(readPosition(off.storage, 'player', 'u1'), {x: 5000, y: 5000}, 'kept, not erased');
  off.win.innerWidth = 9000; off.win.innerHeight = 9000; assert.equal(off.pos.apply(), 'custom', 'a larger window brings it back');
});

test('corrupt saved data is ignored and never repaired', () => {
  const e = env(); e.storage.setItem(e.key, '{broken'); assert.equal(e.pos.apply(), 'top-left'); assert.equal(e.storage.getItem(e.key), '{broken');
});

test('remembered per user, per device and per profile', () => {
  const s = fakeStorage(); writePosition(s, 'player', 'a', {corner: 'bottom-left'}); writePosition(s, 'gm', 'a', {x: 5, y: 6}); writePosition(s, 'player', 'b', {x: 1, y: 2});
  assert.deepEqual(readPosition(s, 'player', 'a'), {corner: 'bottom-left'}); assert.deepEqual(readPosition(s, 'gm', 'a'), {x: 5, y: 6}); assert.deepEqual(readPosition(s, 'player', 'b'), {x: 1, y: 2});
  assert.deepEqual([...s.map.keys()].sort(), ['agm-gm-dock-pos:a', 'agm-player-dock-pos:a', 'agm-player-dock-pos:b']);
  assert.equal(readPosition(null, 'player', 'a'), null, 'no storage: just no memory');
});

test('reduced motion: no settling transition class is ever added; otherwise it is, briefly', () => {
  const calm = env({reduced: true}); const added = [];
  calm.dock.classList.add = c => added.push(c); calm.pos.apply(); calm.pos.setPosition({corner: 'bottom-right'}); assert.deepEqual(added, []);
  const lively = env(); const seen = []; lively.dock.classList.add = c => seen.push(c); lively.dock.classList.remove = c => seen.push(`-${c}`);
  lively.pos.apply(); lively.pos.setPosition({corner: 'bottom-right'}); assert.deepEqual(seen, ['agm-dock--settling']); lively.win.timers.forEach(fn => fn()); assert.deepEqual(seen, ['agm-dock--settling', '-agm-dock--settling']);
});

test('scene controls docked under the dock follow it: the layout records the moved dock\'s position', () => {
  const e = env(); const vars = new Map();
  e.doc.documentElement = {style: {setProperty: (k, v) => vars.set(k, v), removeProperty: k => vars.delete(k), getPropertyValue: k => vars.get(k) ?? ''}};
  const layout = createControlsLayout({doc: e.doc, win: {}});
  const pos = createDockPositioner({doc: e.doc, win: e.win, dock: e.dock, profile: 'player', userId: 'u1', storage: e.storage, getPreset: () => 'top-left', onChange: c => { layout.enable({dock: e.dock, corner: c, controls: true}); }});
  layout.enable({dock: e.dock, corner: pos.apply(), controls: true});
  pos.setPosition({x: 300, y: 120});
  assert.equal(vars.get('--agm-dock-x'), '300px'); assert.equal(vars.get('--agm-dock-y'), '120px'); assert.equal(e.doc.body.getAttribute('data-agm-dock-corner'), 'custom');
  pos.setPosition({corner: 'top-left'}); assert.equal(e.doc.body.getAttribute('data-agm-dock-corner'), 'top-left');
});

test('the handle is part of the shell, labelled, a button, hidden while minimized, and keyboard reachable', () => {
  const doc = new FakeDocument(); const shell = createDockShell(doc, {id: 'd', ariaLabel: 'x', noun: 'GM dock', slotDefs: [{id: 'portrait', order: 10}]});
  const move = shell.root.querySelector('[data-agm-dock="move"]');
  assert.equal(move.tagName, 'BUTTON'); assert.equal(move.getAttribute('aria-label'), 'Move the GM dock'); assert.ok(move.getAttribute('data-tooltip')); assert.equal(move.getAttribute('aria-haspopup'), 'menu');
  shell.setMinimized(true); assert.equal(move.hidden, true); shell.setMinimized(false); assert.equal(move.hidden, false);
});
