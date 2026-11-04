// Window clearance: windows never sit under the GM dock or the player dock, collapsed or expanded. Mocked rectangles and timers; no layout engine,
// no live Foundry. Proves the clamp logic and the wiring, not how it looks in Forge.
import test from 'node:test';
import assert from 'node:assert/strict';
import {overlaps, planClearance, createWindowClearance, installWindowClearance, GAP_PX, SETTLE_MS, LATE_MS} from '../scripts/window-clearance.js';

const VP = {width: 1200, height: 800};
const R = (left, top, width, height) => ({left, top, width, height});
const apply = (rect, plan) => R(rect.left + plan.dx, rect.top + plan.dy, rect.width + plan.dw, rect.height);

test('overlap: shared area only; touching edges are clear', () => {
  assert.equal(overlaps(R(0, 0, 100, 100), R(50, 50, 100, 100)), true);
  assert.equal(overlaps(R(0, 0, 100, 100), R(100, 0, 100, 100)), false);
  assert.equal(overlaps(R(0, 0, 100, 100), R(0, 120, 100, 100)), false);
});

test('a clear window is not touched, and bad input plans nothing', () => {
  const dock = R(80, 8, 200, 400);
  assert.equal(planClearance(R(400, 100, 300, 300), [dock], VP), null);
  assert.equal(planClearance(R(400, 100, 300, 300), [], VP), null);
  for (const bad of [null, R(NaN, 0, 10, 10), R(0, 0, 0, 10)]) assert.equal(planClearance(bad, [dock], VP), null);
  assert.equal(planClearance(R(0, 0, 100, 100), [dock], {width: 0, height: 0}), null);
});

test('expanded dock at the left edge: a window under it is moved to its right with a gap', () => {
  const dock = R(80, 8, 200, 500), win = R(20, 100, 400, 300);
  const plan = planClearance(win, [dock], VP);
  const after = apply(win, plan);
  assert.equal(after.left, 80 + 200 + GAP_PX);
  assert.equal(after.top, 100);
  assert.equal(overlaps(after, dock), false);
});

test('title bar at the very left edge (window left 0) is cleared too', () => {
  const dock = R(8, 8, 180, 300);
  const after = apply(R(0, 0, 500, 400), planClearance(R(0, 0, 500, 400), [dock], VP));
  assert.equal(overlaps(after, dock), false);
  assert.ok(after.left >= 188 + GAP_PX || after.top >= 308 + GAP_PX);
});

test('collapsed dock (small handle) clears with a small move; right-hand dock pushes the window left', () => {
  const handle = R(80, 8, 40, 40);
  const plan = planClearance(R(60, 20, 400, 300), [handle], VP);
  const after = apply(R(60, 20, 400, 300), plan);
  assert.equal(overlaps(after, handle), false);
  assert.ok(Math.abs(plan.dx) + Math.abs(plan.dy) <= 330, 'the shortest side is taken');
  const right = R(900, 8, 200, 500), win = R(800, 100, 300, 300);
  const a2 = apply(win, planClearance(win, [right], VP));
  assert.equal(a2.left + a2.width, 900 - GAP_PX);
  assert.equal(a2.top, 100);
});

test('windows stay fully on screen after the move', () => {
  const dock = R(8, 8, 180, 300);
  for (const win of [R(0, 0, 500, 400), R(100, 700, 300, 90), R(900, 20, 290, 300)]) {
    const plan = planClearance(win, [dock], VP);
    if (!plan) continue;
    const a = apply(win, plan);
    assert.ok(a.left >= 0 && a.top >= 0 && a.left + a.width <= VP.width && a.top + a.height <= VP.height, JSON.stringify(a));
    assert.equal(overlaps(a, dock), false);
  }
});

test('a window too wide for either side but tall enough above/below goes above or below', () => {
  const dock = R(300, 300, 400, 100), win = R(250, 320, 1100 - 250, 60);
  const a = apply(win, planClearance({...win, width: 1000}, [dock], VP));
  assert.equal(overlaps(a, dock), false);
});

test('a window that fits on no side is narrowed beside the dock, never below the minimum', () => {
  const dock = R(8, 0, 300, 800), win = R(0, 0, 1190, 790);
  const plan = planClearance(win, [dock], VP);
  const a = apply(win, plan);
  assert.equal(a.left, 308 + GAP_PX);
  assert.ok(plan.dw < 0 && a.width >= 240 && a.left + a.width <= VP.width);
  assert.equal(overlaps(a, dock), false);
  // no usable room anywhere: left alone
  assert.equal(planClearance(R(0, 0, 500, 700), [R(0, 0, 1100, 800)], VP), null);
});

test('two docks present: both are cleared', () => {
  const left = R(8, 8, 180, 300), right = R(1000, 8, 180, 300), win = R(0, 0, 1200, 200);
  const plan = planClearance(win, [left, right], VP);
  const a = apply(win, plan);
  assert.equal(overlaps(a, left), false); assert.equal(overlaps(a, right), false);
});

// ---- wiring
function env({docks = {}, windows = [], vp = VP} = {}) {
  const els = {};
  for (const [id, r] of Object.entries(docks)) els[id] = {hidden: false, getBoundingClientRect: () => ({...r, right: r.left + r.width, bottom: r.top + r.height})};
  const doc = {getElementById: id => els[id] ?? null, ls: {}, addEventListener(t, fn) { this.ls[t] = fn; }, removeEventListener(t) { delete this.ls[t]; }};
  const win = {innerWidth: vp.width, innerHeight: vp.height, ls: {}, addEventListener(t, fn) { this.ls[t] = fn; }, removeEventListener(t) { delete this.ls[t]; }};
  const handlers = {};
  const hooks = {on: (n, fn) => { (handlers[n] ??= []).push(fn); return handlers[n].length; }, off: (n, id) => { if (handlers[n]) delete handlers[n][id - 1]; }};
  const timers = []; const setTimer = (fn, ms) => { timers.push({fn, ms}); return timers.length; }; const clearTimer = id => { if (timers[id - 1]) timers[id - 1].fn = () => {}; };
  const calls = [];
  const apps = windows.map(w => ({
    hasFrame: true, position: {left: w.left, top: w.top, width: w.width, height: w.height}, element: {offsetWidth: w.width * (w.scale ?? 1) / (w.scale ?? 1), getBoundingClientRect: () => ({left: w.left * (w.scale ?? 1), top: w.top * (w.scale ?? 1), width: w.width * (w.scale ?? 1), height: w.height * (w.scale ?? 1)})},
    setPosition(p) { calls.push(p); Object.assign(this.position, p); w.left = this.position.left; w.top = this.position.top; w.width = this.position.width; }
  }));
  const clearance = createWindowClearance({doc, win, hooks, getInstances: () => apps, setTimer, clearTimer});
  const run = () => { const t = timers.splice(0); for (const x of t) x.fn(); };
  return {clearance, apps, calls, handlers, timers, doc, win, run, els};
}

test('GM dock expanded: a window opened under it is moved when the render hook fires (settle pass and late pass)', () => {
  const e = env({docks: {'agm-gm-dock': R(8, 8, 200, 500)}, windows: [{left: 0, top: 50, width: 400, height: 300}]});
  e.handlers.renderApplicationV2[0]({});
  assert.deepEqual(e.timers.map(t => t.ms), [SETTLE_MS, LATE_MS]);
  e.run();
  assert.equal(e.calls.length, 1);
  assert.equal(e.calls[0].left, 216); assert.equal(e.calls[0].top, 50);
  e.handlers.renderApplicationV2[0]({}); e.run();
  assert.equal(e.calls.length, 1, 'a window that is already clear is not moved again');
});

test('player dock, collapsed handle, dragged window: pointerup places it clear', () => {
  const e = env({docks: {'agm-player-dock': R(80, 8, 44, 44)}, windows: [{left: 90, top: 10, width: 300, height: 200}]});
  e.doc.ls.pointerup({}); e.run();
  assert.equal(e.calls.length, 1);
  assert.equal(overlaps(R(e.apps[0].position.left, e.apps[0].position.top, 300, 200), R(80, 8, 44, 44)), false);
});

test('expanding the dock (click on Minimize) pushes an open window; arrow keys on the handle re-check; other keys do not', () => {
  const e = env({docks: {'agm-gm-dock': R(8, 8, 44, 44)}, windows: [{left: 200, top: 100, width: 300, height: 200}]});
  e.doc.ls.click({}); e.run(); assert.equal(e.calls.length, 0);
  e.els['agm-gm-dock'].getBoundingClientRect = () => ({left: 8, top: 8, width: 300, height: 500, right: 308, bottom: 508});
  e.doc.ls.keyup({key: 'a'}); assert.equal(e.timers.length, 0);
  e.doc.ls.click({}); e.run();
  assert.equal(e.calls.length, 1); assert.equal(e.apps[0].position.left, 316);
  e.els['agm-gm-dock'].getBoundingClientRect = () => ({left: 400, top: 150, width: 300, height: 500, right: 700, bottom: 650});
  e.doc.ls.keyup({key: 'ArrowRight', shiftKey: true}); e.run();
  assert.equal(overlaps(R(e.apps[0].position.left, e.apps[0].position.top, 300, 200), R(400, 150, 300, 500)), false);
});

test('the pop-out memory placing a window re-checks it (ag-dock.windowPlaced)', () => {
  const e = env({docks: {'agm-gm-dock': R(8, 8, 200, 500)}, windows: [{left: 10, top: 10, width: 300, height: 200}]});
  e.handlers['ag-dock.windowPlaced'][0]({}); e.run();
  assert.equal(e.calls.length, 1);
});

test('scaled interface: the move is converted back into the window\'s own units', () => {
  const e = env({docks: {'agm-gm-dock': R(8, 8, 200, 500)}, windows: [{left: 0, top: 50, width: 400, height: 300}]});
  const app = e.apps[0];
  app.element = {offsetWidth: 400, getBoundingClientRect: () => ({left: 0, top: 50 * 1.25, width: 500, height: 375})};
  e.clearance.check();
  assert.equal(e.calls.length, 1);
  assert.equal(e.calls[0].left, Math.round((216) / 1.25));
});

test('no docks, hidden docks, frameless apps and windows without a position are ignored; failures never throw', () => {
  const none = env({windows: [{left: 0, top: 0, width: 300, height: 200}]});
  assert.equal(none.clearance.check(), 0);
  const hidden = env({docks: {'agm-gm-dock': R(8, 8, 200, 500)}, windows: [{left: 0, top: 50, width: 300, height: 200}]});
  hidden.els['agm-gm-dock'].hidden = true; assert.equal(hidden.clearance.check(), 0);
  const odd = env({docks: {'agm-gm-dock': R(8, 8, 200, 500)}, windows: [{left: 0, top: 50, width: 300, height: 200}]});
  odd.apps[0].hasFrame = false; assert.equal(odd.clearance.check(), 0);
  odd.apps[0].hasFrame = true; odd.apps[0].setPosition = () => { throw new Error('boom'); };
  assert.equal(odd.clearance.check(), 0);
  const broken = createWindowClearance({doc: {getElementById() { throw new Error('x'); }}, win: {}, hooks: null, getInstances: () => { throw new Error('y'); }});
  assert.equal(broken.check(), 0); broken.stop();
});

test('stop removes the listeners and pending checks; installWindowClearance returns a stop function', () => {
  const e = env({docks: {'agm-gm-dock': R(8, 8, 200, 500)}, windows: [{left: 0, top: 50, width: 400, height: 300}]});
  e.doc.ls.click({}); e.clearance.stop(); e.run();
  assert.equal(e.calls.length, 0); assert.equal(e.doc.ls.click, undefined); assert.equal(e.win.ls.resize, undefined);
  const stop = installWindowClearance({doc: e.doc, win: e.win, hooks: null, getInstances: () => []});
  assert.equal(typeof stop, 'function'); stop();
});
