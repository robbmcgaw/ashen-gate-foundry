// 0.39.0: resizable condition picker. Mocked DOM and a fake store: proves the logic, bounds, persistence calls, keys and
// structure, not how dragging feels in a live Forge browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindPicker} from '../scripts/condition-picker.mjs';
import {normalizeSize, clampSize, stepSize, gameSizeStore, PICKER_MIN} from '../scripts/picker-size.mjs';
import {VERSION} from '../scripts/core.mjs';
import {pickerDoc, makeButton} from './picker-dom.mjs';

const choices = [{id: 'prone', label: 'Prone', img: 'p'}, {id: 'blinded', label: 'Blinded', img: 'b'}, {id: 'blinded', label: 'Raging', img: 'r'}];
const memStore = (initial = null) => { const s = {v: initial, sets: [], get: () => s.v, set: v => { s.v = v; s.sets.push(v); }}; return s; };
const setup = ({saved = null, view} = {}) => {
  const doc = pickerDoc(view), btn = makeButton(doc, {value: 'prone'}), store = memStore(saved);
  const p = bindPicker(btn, {choices, sizeStore: store});
  const layer = () => doc.body.querySelector('.agu-combo-layer'), st = () => layer().style;
  const key = (k, props = {}) => btn.dispatch('keydown', {key: k, ...props});
  return {doc, btn, store, p, layer, st, key};
};

test('normalize and clamp: bad values read as nothing; stale sizes larger than the viewport are clamped; minimums hold', () => {
  assert.equal(normalizeSize(null), null); assert.equal(normalizeSize({}), null); assert.equal(normalizeSize({w: 'x', h: 5}), null); assert.equal(normalizeSize({w: -1, h: 5}), null);
  assert.deepEqual(normalizeSize({w: 200.4, h: 300.6}), {w: 200, h: 301});
  assert.deepEqual(clampSize({w: 5000, h: 5000}, {vw: 800, vh: 600}), {w: 784, h: 584});
  assert.deepEqual(clampSize({w: 10, h: 10}, {vw: 800, vh: 600}), PICKER_MIN);
  assert.deepEqual(clampSize({w: 10, h: 10}, {vw: 800, vh: 600, minW: 250}), {w: 250, h: PICKER_MIN.h}, 'never narrower than the button');
  assert.deepEqual(clampSize({w: 300, h: 300}, {vw: 100, vh: 100}), {w: 84, h: 84}, 'a tiny screen wins over the minimum');
  assert.equal(clampSize(null, {}), null);
  assert.deepEqual(stepSize({w: 300, h: 300}, 'right', {vw: 1000, vh: 700}), {w: 340, h: 300});
  assert.deepEqual(stepSize({w: 300, h: 300}, 'up', {vw: 1000, vh: 700}), {w: 300, h: 260});
  assert.deepEqual(stepSize({w: 990, h: 300}, 'right', {vw: 1000, vh: 700}), {w: 984, h: 300});
});
test('game store: reads the client setting, never throws; set(null) clears with an empty object', () => {
  const calls = []; const real = globalThis.game;
  globalThis.game = {settings: {get: (id, k) => (calls.push(['get', id, k]), {w: 400, h: 500}), set: (id, k, v) => (calls.push(['set', id, k, v]), Promise.reject(new Error('x')))}};
  try {
    assert.deepEqual(gameSizeStore.get(), {w: 400, h: 500});
    gameSizeStore.set({w: 410.2, h: 500}); gameSizeStore.set(null);
    assert.deepEqual(calls.slice(1), [['set', 'ashen-gate-utilities', 'conditionPickerSize', {w: 410, h: 500}], ['set', 'ashen-gate-utilities', 'conditionPickerSize', {}]]);
    globalThis.game = {settings: {get: () => { throw new Error('unregistered'); }, set: () => { throw new Error('no'); }}};
    assert.equal(gameSizeStore.get(), null); gameSizeStore.set({w: 1, h: 1});
    globalThis.game = undefined; assert.equal(gameSizeStore.get(), null);
  } finally { globalThis.game = real; }
});
test('nothing saved: default placement is unchanged (no fixed width or height, same max-height cap)', () => {
  const t = setup(); t.p.open();
  assert.equal(t.st().get('height'), ''); assert.equal(t.st().get('width'), '');
  assert.equal(t.st().get('max-height'), '320px'); assert.equal(t.st().get('min-width'), '200px');
  assert.equal(t.store.sets.length, 0, 'opening saves nothing');
});
test('a saved size is used on open; a stale one larger than the viewport is clamped (and not rewritten)', () => {
  let t = setup({saved: {w: 420, h: 360}}); t.p.open();
  assert.equal(t.st().get('width'), '420px'); assert.equal(t.st().get('height'), '360px');
  assert.equal(t.st().get('top'), '50px', 'below the button: bottom edge + 2');
  t.p.close();
  t = setup({saved: {w: 4000, h: 9000}, view: {width: 900, height: 600}}); t.p.open();
  assert.equal(t.st().get('width'), '884px'); assert.equal(t.st().get('height'), '584px');
  assert.equal(t.st().get('top'), '8px'); assert.equal(t.st().get('left'), '8px');
  assert.equal(t.store.sets.length, 0);
});
test('a size that does not fit below or above is moved up to stay on screen', () => {
  const doc = pickerDoc({width: 1000, height: 700}), btn = makeButton(doc, {value: 'prone', box: {left: 900, top: 350, width: 200, height: 28}});
  const p = bindPicker(btn, {choices, sizeStore: memStore({w: 300, h: 500})}); p.open();
  const st = doc.body.querySelector('.agu-combo-layer').style;
  assert.equal(st.get('top'), '192px'); assert.equal(st.get('left'), '692px');
});
test('keyboard: Shift+arrows resize and save, Shift+Backspace resets; plain arrows still move the highlight; focus stays on the button', () => {
  const t = setup({saved: {w: 300, h: 300}}); t.btn.focus(); t.p.open();
  const act = () => t.doc.body.querySelectorAll('[role="option"]').find(r => r.attrs.has('data-active')).getAttribute('data-value');
  t.key('ArrowDown'); assert.equal(act(), 'blinded', 'plain arrow moves selection');
  assert.ok(t.key('ArrowDown', {shiftKey: true}).defaultPrevented);
  assert.equal(t.st().get('height'), '340px'); assert.deepEqual(t.store.v, {w: 300, h: 340});
  t.key('ArrowRight', {shiftKey: true}); assert.equal(t.st().get('width'), '340px');
  t.key('ArrowLeft', {shiftKey: true}); t.key('ArrowLeft', {shiftKey: true}); assert.equal(t.st().get('width'), '260px');
  t.key('ArrowUp', {shiftKey: true}); assert.deepEqual(t.store.v, {w: 260, h: 300});
  for (let i = 0; i < 30; i++) t.key('ArrowUp', {shiftKey: true});
  assert.equal(t.st().get('height'), '120px', 'stops at the minimum');
  for (let i = 0; i < 60; i++) t.key('ArrowDown', {shiftKey: true});
  assert.equal(t.st().get('height'), '684px', 'stops at the viewport');
  assert.equal(act(), 'blinded', 'resizing does not move the highlight'); assert.equal(t.p.isOpen, true);
  assert.equal(t.doc.activeElement, t.btn);
  t.key('Backspace', {shiftKey: true}); assert.equal(t.store.v, null, 'reset clears the saved size (the real store writes {})');
  assert.equal(t.st().get('height'), ''); assert.equal(t.st().get('max-height'), '320px');
});
test('size bar: Larger, Smaller and Reset size buttons, handle with aria, live note; clicks keep focus on the button', () => {
  const t = setup({saved: {w: 300, h: 300}}); t.btn.focus(); t.p.open();
  const q = c => t.doc.body.querySelector(`.${c}`);
  for (const c of ['agu-combo__smaller', 'agu-combo__larger', 'agu-combo__reset', 'agu-combo__grip']) {
    assert.equal(q(c).tagName, 'BUTTON'); assert.ok(q(c).getAttribute('aria-label')); assert.ok(q(c).dispatch('mousedown').defaultPrevented);
  }
  assert.equal(q('agu-combo__reset').textContent, 'Reset size');
  q('agu-combo__larger').click(); assert.deepEqual(t.store.v, {w: 340, h: 340});
  q('agu-combo__smaller').click(); q('agu-combo__smaller').click(); assert.deepEqual(t.store.v, {w: 260, h: 260});
  assert.match(t.doc.body.querySelector('[role="status"]').textContent, /List size 260 by 260/);
  q('agu-combo__reset').click(); assert.equal(t.store.v, null); assert.match(t.doc.body.querySelector('[role="status"]').textContent, /reset/);
  assert.equal(t.doc.activeElement, t.btn); assert.equal(t.p.isOpen, true);
  q('agu-combo__grip').dispatch('keydown', {key: 'ArrowDown'}); assert.ok(t.store.v.h > 0);
  q('agu-combo__grip').dispatch('dblclick'); assert.equal(t.store.v, null);
});
test('drag: pointer moves resize live, release saves once; cancel path removes listeners; closing mid-drag is safe', () => {
  const t = setup({saved: {w: 300, h: 300}}); t.p.open();
  const grip = t.doc.body.querySelector('.agu-combo__grip');
  const down = grip.dispatch('pointerdown', {button: 0, clientX: 100, clientY: 100, pointerId: 1}); assert.ok(down.defaultPrevented);
  t.doc.fire('pointermove', {clientX: 160, clientY: 180});
  assert.equal(t.st().get('width'), '360px'); assert.equal(t.st().get('height'), '380px'); assert.equal(t.store.sets.length, 0, 'not saved while moving');
  t.doc.fire('pointermove', {clientX: -5000, clientY: -5000}); assert.equal(t.st().get('width'), '200px');
  t.doc.fire('pointermove', {clientX: 5000, clientY: 5000}); assert.equal(t.st().get('height'), '684px');
  t.doc.fire('pointerup', {}); assert.equal(t.store.sets.length, 1); assert.deepEqual(t.store.v, {w: 984, h: 684});
  t.doc.fire('pointermove', {clientX: 0, clientY: 0}); assert.equal(t.store.sets.length, 1, 'listeners removed after release');
  grip.dispatch('pointerdown', {button: 0, clientX: 1, clientY: 1}); t.p.close(); assert.equal(t.doc.listenerCount(), 0, 'closing removes every listener');
});
test('drag with no saved size starts from the current box', () => {
  const t = setup(); t.p.open(); t.layer().box = {left: 20, top: 49, width: 220, height: 200};
  t.doc.body.querySelector('.agu-combo__grip').dispatch('pointerdown', {button: 0, clientX: 0, clientY: 0});
  t.doc.fire('pointermove', {clientX: 50, clientY: 50}); assert.equal(t.st().get('width'), '270px'); assert.equal(t.st().get('height'), '250px');
});
test('structure: no scroll jump (no scrollIntoView on the page, preventScroll focus, list scrolls inside the sized layer)', () => {
  const src = readFileSync(new URL('../scripts/condition-picker.mjs', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../styles/utilities.css', import.meta.url), 'utf8');
  assert.match(src, /button\.focus\?\.\(\{preventScroll: true\}\)/);
  assert.ok(!/window\.scrollTo|\.scrollTop\s*=/.test(src));
  assert.match(css, /\.agu-combo-layer \{[^}]*position:fixed/); assert.match(css, /\.agu-combo-layer \.agu-combo__list \{[^}]*overflow-y:auto/);
  assert.match(css, /\.agu-combo-layer \{display:flex;flex-direction:column;overflow:hidden/);
  const t = setup(); t.p.open(); const kids = t.layer().children.map(c => c.getAttribute('class'));
  assert.deepEqual(kids.map(k => k.split(' ')[0]), ['ag-picker__list', 'agu-combo__size']);
  assert.ok(t.layer().parentElement === t.doc.body, 'layer is on the body, so the window and page do not scroll');
});
test('every call site binds through the one picker, and the setting is registered client-side', () => {
  const main = readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  assert.equal((main.match(/bindPicker\(/g) ?? []).length, 2);
  assert.match(main, /register\(ID,'conditionPickerSize',\{[^}]*scope:'client'[^}]*type:Object[^}]*default:\{\}/);
});
test('version strings', () => {
  assert.match(VERSION, /^0\.\d+\.\d+$/);
  const mj = JSON.parse(readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  assert.equal(mj.version, VERSION); assert.match(mj.download, new RegExp(`ashen-gate-utilities-v${VERSION.replace(/\./g, '\\.')}/ashen-gate-utilities\\.zip$`));
  assert.match(readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'), new RegExp(`^## ${VERSION.replace(/\./g, '\\.')}`));
});
