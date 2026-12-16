/** 0.101.0: the dock's pop-outs remember their place. Mocked Foundry and DOM: proves the logic and wiring, not how the live window moves. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';

const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 5; i++) await tick(); };
const VP = {width: 1600, height: 900};
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

function timers() {
  const q = new Map(); let n = 0;
  return {setTimer: fn => { q.set(++n, fn); return n; }, clearTimer: id => q.delete(id), flush: () => { const f = [...q.values()]; q.clear(); f.forEach(fn => fn()); }, size: () => q.size};
}
function listeners() {
  const map = new Map();
  return {addEventListener: (t, f) => map.set(t, f), removeEventListener: t => map.delete(t), fire: t => map.get(t)?.(), has: t => map.has(t)};
}
function popoutApp(position) {
  const app = {rendered: true, position: {...position}, sets: [], async close() { this.rendered = false; }, setPosition(p) { this.sets.push(p); Object.assign(this.position, p); }};
  return app;
}
function env({storage = fakeStorage(), userId = 'U1', win = {innerWidth: 1600, innerHeight: 900}, position = {left: 100, top: 80, width: 400, height: 300}} = {}) {
  const t = timers(), doc = listeners();
  const app = popoutApp(position);
  const ui = {combat: {popout: null, renderPopout() { this.popout = app; return Promise.resolve(app); }}};
  const positions = createPopoutPositions({storage, getUserId: () => userId, win, doc, setTimer: t.setTimer, clearTimer: t.clearTimer});
  return {storage, t, doc, app, ui, positions};
}

test('docs: changelog and README mention the feature', () => {
  assert.match(read('../CHANGELOG.md'), /^## 0\.102\.0 /m);
  assert.match(read('../README.md'), /Dock pop-outs remember their place/);
});
