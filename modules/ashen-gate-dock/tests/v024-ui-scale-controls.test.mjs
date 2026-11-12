// Dock 0.2.4: the docked scene controls sit correctly when core's interface scale (transform: scale(uiScale) on #ui-left) is not 1.
// Mocked DOM. The stylesheet's own calc() expressions are EVALUATED against a model of the browser: a position:fixed element inside a transformed block is placed
// in that block's pixels, so its viewport position is origin + scale * offset. Proves logic and CSS arithmetic, not the live Foundry layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FakeDocument} from '../../../scripts/kit-tests/fake-dom.mjs';
import {createControlsLayout, measureContainingBlock, UI_VARS} from '../scripts/dock-controls.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const VW = 1600, VH = 900, DW = 174, DH = 200, CW0 = 312, CH0 = 70, SIDEBAR = 300, SP2 = 6, SP3 = 8, SP4 = 12, BOTTOM = 8;
const css = fs.readFileSync(new URL('../styles/player-dock.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({sels: m[1].split(',').map(x => x.trim().replace(/^html /, '')), props: Object.fromEntries(m[2].split(';').map(d => d.trim()).filter(Boolean).map(d => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).replace(/!important/, '').trim()]; }))}));

// ---- a tiny calc() evaluator over the stylesheet text
function evaluate(expr, vars) {
  const resolve = text => {
    for (let guard = 0; guard < 50 && /var\(/.test(text); guard++) {
      text = text.replace(/var\(\s*(--[\w-]+)\s*(?:,((?:[^()]|\([^()]*\))*))?\)/, (_, name, fallback) => vars[name] ?? (fallback ?? (() => { throw new Error(`unresolved ${name}`); })()).trim());
    }
    return text;
  };
  let t = resolve(expr).replace(/calc\(/g, '(');
  t = t.replace(/(-?[\d.]+)(px|rem|vh|vw)\b/g, (_, n, u) => `(${Number(n) * ({px: 1, rem: 16, vh: VH / 100, vw: VW / 100})[u]})`);
  assert.match(t, /^[\d\s()+\-*/.e]+$/, `evaluable: ${t}`);
  return Function(`return (${t})`)();
}

// ---- the browser model
function build({scale, originX = 0, originY = 0, layoutH = VH, sidebarOpen = true, rows = CW0}) {
  const doc = new FakeDocument(), set = new Set(), vars = new Map();
  doc.body.classList = {add: c => set.add(c), remove: c => set.delete(c), toggle: (c, on) => { on ? set.add(c) : set.delete(c); return on; }, contains: c => set.has(c)};
  doc.documentElement = {style: {setProperty: (k, v) => vars.set(k, v), removeProperty: k => vars.delete(k), getPropertyValue: k => vars.get(k) ?? ''}};
  doc.querySelector = sel => sel.startsWith('#') ? doc.getElementById(sel.slice(1)) : doc.body.querySelector(sel);
  doc.querySelectorAll = sel => doc.body.querySelectorAll(sel);
  const left = doc.createElement('section', {id: 'ui-left'}), col = doc.createElement('div', {id: 'ui-left-column-1'}), nav = doc.createElement('aside', {id: 'scene-controls'});
  doc.body.append(left); left.append(col); col.append(nav);
  left.offsetWidth = 400; left.clientHeight = layoutH; left.offsetHeight = layoutH;
  left.getBoundingClientRect = () => ({left: originX, top: originY, width: 400 * scale, height: layoutH * scale, right: originX + 400 * scale, bottom: originY + layoutH * scale});
  const view = {getComputedStyle: el => ({transform: el === left && (scale !== 1 || originX || originY) ? `matrix(${scale}, 0, 0, ${scale}, 0, 0)` : 'none', perspective: 'none', filter: 'none'}), addEventListener() {}, removeEventListener() {}};
  const cw = rows * scale, ch = CH0 * scale;   // the controls are drawn at the interface scale, so their measured box is scaled
  nav.getBoundingClientRect = () => ({width: cw, height: ch, left: 0, right: cw, top: 0});
  const dock = doc.createElement('div'); doc.body.append(dock);
  return {doc, set, vars, view, nav, left, dock, cw, ch};
}
const dockRect = (corner, sidebarOpen = true) => {
  const right = VW - (sidebarOpen ? SIDEBAR + SP4 : 64);
  const [l, t] = {'top-left': [8, 8], 'top-right': [right - DW, 8], 'bottom-left': [8, VH - DH - 8], 'bottom-right': [right - DW, VH - DH - 8]}[corner];
  return {left: l, top: t, right: l + DW, bottom: t + DH, width: DW, height: DH};
};

// Where the stylesheet puts #scene-controls (viewport box), given the published variables; the cascade is the source order of the matching rules.
function place(corner, e, sidebarOpen = true) {
  const v = {'--ag-space-2': `${SP2}px`, '--ag-space-3': `${SP3}px`, '--ag-space-4': `${SP4}px`, '--sidebar-width': `${SIDEBAR}px`, '--agm-dock-top': `${SP3}px`, '--agm-dock-bottom': `${BOTTOM}px`, '--agm-dock-left': `${SP3}px`};
  for (const [k, val] of e.vars) v[k] = val;
  const prefix = 'body.agm-controls-docked';
  const generic = [prefix + ' #scene-controls', `${prefix}[data-agm-dock-corner="${corner}"] #scene-controls`];
  const applies = sel => generic.includes(sel) || (!sidebarOpen && sel === `${prefix}:has(#sidebar-content:not(.expanded))[data-agm-dock-corner="${corner}"] #scene-controls`);
  const used = {};
  for (const b of blocks) if (b.sels.some(applies)) Object.assign(used, b.props);
  const num = k => used[k] === undefined || used[k] === 'auto' ? null : evaluate(used[k], v);
  const s = Number(e.vars.get('--agm-ui-scale') ?? 1), x0 = parseFloat(e.vars.get('--agm-ui-x') ?? 0), y0 = parseFloat(e.vars.get('--agm-ui-y') ?? 0);
  const H = e.left.clientHeight, lleft = num('left'), ltop = num('top'), lbottom = num('bottom');
  const vl = x0 + s * lleft;                                 // viewport left
  const vb = ltop === null ? y0 + s * (H - lbottom) : null;  // viewport bottom (bottom-anchored)
  const vt = ltop !== null ? y0 + s * ltop : vb - e.ch;
  return {left: vl, top: vt, right: vl + e.cw, bottom: vt + e.ch, maxWidthViewport: s * evaluate(used['max-width'], v)};
}

const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1.01, `${msg}: ${a} vs ${b}`);   // one pixel of rounding (ceil of the width)
function run({scale, corner, sidebarOpen = true, originX = 0, originY = 0, layoutH = VH}) {
  const e = build({scale, originX, originY, layoutH});
  const d = dockRect(corner === 'custom' ? 'top-left' : corner, sidebarOpen);
  e.dock.getBoundingClientRect = () => d;
  const layout = createControlsLayout({doc: e.doc, win: e.view});
  layout.enable({dock: e.dock, corner, controls: true, owner: 'gm'});
  return {e, d, layout, at: place(corner, e, sidebarOpen)};
}

for (const [scale, originX, originY, layoutH] of [[1, 0, 0, VH], [1.25, 0, 0, VH], [0.8, 0, 0, VH], [1.25, 0, 0, VH / 1.25], [0.8, 0, 0, VH / 0.8], [1.25, 30, 12, VH]]) {
  const tag = `scale ${scale} origin ${originX},${originY} layoutH ${layoutH}`;
  for (const sidebarOpen of [true, false]) {
    test(`${tag}, sidebar ${sidebarOpen ? 'open' : 'collapsed'}: controls sit ${SP2}px under the dock (top corners) or above the bottom offset, right edge on the dock's right edge`, () => {
      for (const corner of ['top-left', 'top-right']) {
        const {d, at} = run({scale, corner, sidebarOpen, originX, originY, layoutH});
        near(at.top, d.bottom + SP2, `${corner} gap`);
        if (corner === 'top-left') near(at.left, d.left, `${corner} left edge`); else near(at.right, d.right, `${corner} right edge`);
        assert.ok(at.right <= VW + 1, `${corner} stays on screen`);
      }
      for (const corner of ['bottom-left', 'bottom-right']) {
        const {d, at} = run({scale, corner, sidebarOpen, originX, originY, layoutH});
        near(at.bottom, VH - BOTTOM, `${corner} bottom offset`);
        if (corner === 'bottom-left') near(at.left, d.left, `${corner} left edge`); else near(at.right, d.right, `${corner} right edge`);
      }
    });
  }
  test(`${tag}: a dragged (custom) dock: controls left-aligned ${SP2}px under it`, () => {
    const e = build({scale, originX, originY, layoutH});
    const d = {left: 431, top: 215, right: 431 + DW, bottom: 415, width: DW, height: DH};
    e.dock.getBoundingClientRect = () => d;
    createControlsLayout({doc: e.doc, win: e.view}).enable({dock: e.dock, corner: 'custom', controls: true, owner: 'gm'});
    const at = place('custom', e);
    near(at.left, d.left, 'left'); near(at.top, d.top + DH + SP2, 'top');
  });
  test(`${tag}: rows may use at most the room to the screen edge`, () => {
    const {at, d} = run({scale, corner: 'top-left', originX, originY, layoutH});
    near(at.maxWidthViewport, VW - 8 - SP3, 'top-left max width in viewport pixels');
    const r = run({scale, corner: 'top-right', originX, originY, layoutH});
    near(r.at.maxWidthViewport, VW - SIDEBAR - SP4 - SP3, 'top-right max width in viewport pixels');
  });
}

test('scale 1 at the origin publishes nothing: the 0.2.3 variables only, and the stylesheet fallbacks reproduce its offsets', () => {
  const {e, at, d} = run({scale: 1, corner: 'top-left'});
  for (const name of UI_VARS) assert.equal(e.vars.has(name), false, name);
  assert.ok(e.vars.has('--agm-dock-h') && e.vars.has('--agm-controls-w'));
  near(at.left, 8, 'left'); near(at.top, d.bottom + SP2, 'top');
  const b = run({scale: 1, corner: 'bottom-left'}); near(b.at.bottom, VH - BOTTOM, 'bottom');
});

test('scale 1.25 and 0.8 publish the scale, origin and block height; undock clears them with the rest', () => {
  for (const scale of [1.25, 0.8]) {
    const {e, layout} = run({scale, corner: 'top-left'});
    assert.equal(e.vars.get('--agm-ui-scale'), String(scale)); assert.equal(e.vars.get('--agm-ui-x'), '0px'); assert.equal(e.vars.get('--agm-ui-y'), '0px'); assert.equal(e.vars.get('--agm-ui-h'), `${VH}px`);
    layout.disable('gm'); assert.equal(e.vars.size, 0);
  }
});

test('a change of interface scale while docked is picked up on the next measure (and by the style observer)', () => {
  const e = build({scale: 1}), d = dockRect('top-left'); e.dock.getBoundingClientRect = () => d;
  let observe = null;
  const win = {getComputedStyle: el => e.view.getComputedStyle(el), addEventListener() {}, removeEventListener() {}, MutationObserver: class { constructor(fn) { observe = fn; } observe() {} disconnect() {} }};
  const layout = createControlsLayout({doc: e.doc, win});
  layout.enable({dock: e.dock, corner: 'top-left', controls: true, owner: 'gm'});
  assert.equal(e.vars.has('--agm-ui-scale'), false);
  const s = 1.25;
  e.left.getBoundingClientRect = () => ({left: 0, top: 0, width: 400 * s, height: VH * s});
  e.view.getComputedStyle = el => ({transform: el === e.left ? `matrix(${s}, 0, 0, ${s}, 0, 0)` : 'none', perspective: 'none', filter: 'none'});
  observe();                                           // core changed the style of #ui-left
  assert.equal(e.vars.get('--agm-ui-scale'), '1.25');
  e.left.getBoundingClientRect = () => ({left: 0, top: 0, width: 400, height: VH}); e.view.getComputedStyle = () => ({transform: 'none'}); layout.measure();
  assert.equal(e.vars.has('--agm-ui-scale'), false, 'back to 1: cleared');
});

test('the controls element is never moved, re-parented or rebuilt (Foundry keeps its element, ids and handlers); a re-render that replaces it is measured again', () => {
  const {e, layout} = run({scale: 1.25, corner: 'top-right'});
  assert.equal(e.nav.parentElement.id, 'ui-left-column-1'); assert.equal(e.nav.parentElement.parentElement, e.left);
  const fresh = e.doc.createElement('aside', {id: 'scene-controls'});          // ApplicationV2 re-render: a new element in the same place
  e.nav.replaceWith(fresh); fresh.getBoundingClientRect = () => ({width: 200 * 1.25, height: 70 * 1.25, left: 0, right: 250, top: 0});
  layout.measure();
  assert.equal(e.vars.get('--agm-controls-w'), '250px'); assert.equal(e.vars.get('--agm-ui-scale'), '1.25');
  assert.equal(fresh.parentElement.id, 'ui-left-column-1');
});

test('no transformed ancestor, no computed style available, or unreadable boxes: nothing is published and nothing throws', () => {
  const e = build({scale: 1.25});
  assert.equal(measureContainingBlock({doc: e.doc, win: {getComputedStyle: () => ({transform: 'none'})}, controls: e.nav}), null);
  assert.equal(measureContainingBlock({doc: e.doc, win: {}, controls: null}), null);
  e.left.getBoundingClientRect = () => ({}); e.left.offsetWidth = 0;
  assert.equal(measureContainingBlock({doc: e.doc, win: {getComputedStyle: el => ({transform: el === e.left ? 'matrix(1.25, 0, 0, 1.25, 0, 0)' : 'none'})}, controls: e.nav})?.scale, 1.25, 'matrix fallback');
  e.left.getBoundingClientRect = () => { throw new Error('gone'); };
  assert.doesNotThrow(() => measureContainingBlock({doc: e.doc, win: e.view, controls: e.nav}));
});

test('stylesheet: still no `right:` offsets on the docked controls, and every left/top/bottom/max-width is converted by the published scale', () => {
  const docked = blocks.filter(b => b.sels.some(s => /agm-controls-docked/.test(s) && /#scene-controls$/.test(s)));
  for (const b of docked) {
    assert.ok(!('right' in b.props) || b.props.right === 'auto', b.sels.join());   // 0.2.5: `right: auto` only
    for (const k of ['left', 'top', 'bottom', 'max-width']) if (k in b.props && !/^auto|^0/.test(b.props[k])) assert.match(b.props[k], /--agm-ui-scale/, `${b.sels[0]} ${k}`);
  }
});

test('version: 0.2.7 in module.json (version and download), package.json and config', async () => {
  const mod = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8')), pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(mod.version, MODULE_VERSION); assert.equal(pkg.version, MODULE_VERSION); assert.match(mod.download, new RegExp(String.raw`ashen-gate-dock-v${MODULE_VERSION_RE}\/ashen-gate-dock\.zip$`));
  assert.equal((await import('../scripts/config.js')).VERSION, MODULE_VERSION);
});
