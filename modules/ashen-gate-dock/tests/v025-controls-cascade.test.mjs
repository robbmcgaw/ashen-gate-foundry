// Dock 0.2.5: the docked scene controls sit 6px under (top corners) or above the bottom offset of (bottom corners) the dock at interface scales 0.8, 1 and 1.25.
// 0.2.4 only evaluated this module's own stylesheet. General Manager's styles/player-dock.css is still loaded by Foundry (its dock code stands down, its CSS does not), and
// its older #scene-controls rules (plain, undivided offsets, !important) won the cascade for left, top and bottom. This test applies the real cascade to BOTH sheets
// (importance, specificity, then source order, tried in both load orders) and evaluates the winning calc() expressions against the variables the code publishes.
// Mocked DOM and a calc() evaluator: it proves logic and CSS arithmetic, not the live Foundry layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FakeDocument} from '../../../scripts/kit-tests/fake-dom.mjs';
import {createControlsLayout} from '../scripts/dock-controls.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const VW = 1600, VH = 1000, DW = 174, DH = 200, CW0 = 312, CH0 = 70, SIDEBAR = 300, SP2 = 6, SP3 = 8, SP4 = 12, BOTTOM = 8;
const read = rel => fs.readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const parse = (text, sheet) => [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(m => m[1].split(',').map(x => x.trim()).filter(Boolean).map(sel => ({
  sel, sheet, spec: specificity(sel),
  decls: m[2].split(';').map(d => d.trim()).filter(Boolean).map(d => { const i = d.indexOf(':'); const v = d.slice(i + 1).trim(); return {prop: d.slice(0, i).trim(), value: v.replace(/\s*!important\s*$/, ''), important: /!important\s*$/.test(v)}; }),
})));
// [ids, classes/attributes/pseudo-classes, elements]; :has() and :not() count their argument.
function specificity(sel) {
  let s = sel, a = 0, b = 0, c = 0;
  s = s.replace(/:(?:has|not)\(([^()]*)\)/g, (_, arg) => { const [x, y, z] = specificity(arg); a += x; b += y; c += z; return ''; });
  s = s.replace(/#[\w-]+/g, () => { a++; return ''; }).replace(/\[[^\]]*\]/g, () => { b++; return ''; }).replace(/\.[\w-]+/g, () => { b++; return ''; }).replace(/::?[\w-]+/g, () => { b++; return ''; });
  c += (s.match(/(^|[\s>+~])[a-zA-Z][\w-]*/g) || []).length;
  return [a, b, c];
}
const cmp = (p, q) => { for (let i = 0; i < 3; i++) if (p[i] !== q[i]) return p[i] - q[i]; return 0; };

const dockRules = parse(read('../styles/player-dock.css'), 'dock');
// General Manager 0.121.0 no longer ships a player dock sheet; an older General Manager (up to 0.120.0) may still load next to the Dock, so its last sheet is kept as a fixture.
const managerRules = parse(read('./fixtures/manager-0.120-player-dock.css'), 'manager');

function evaluate(expr, vars) {
  const resolve = text => {
    for (let g = 0; g < 50 && /var\(/.test(text); g++) text = text.replace(/var\(\s*(--[\w-]+)\s*(?:,((?:[^()]|\([^()]*\))*))?\)/, (_, n, f) => vars[n] ?? (f ?? (() => { throw new Error(`unresolved ${n}`); })()).trim());
    return text;
  };
  let t = resolve(expr).replace(/calc\(/g, '(').replace(/(-?[\d.]+)(px|rem|vh|vw)\b/g, (_, n, u) => `(${Number(n) * ({px: 1, rem: 16, vh: VH / 100, vw: VW / 100})[u]})`);
  assert.match(t, /^[\d\s()+\-*/.e]+$/, `evaluable: ${t}`);
  return Function(`return (${t})`)();
}

// Does a (simplified) selector of these sheets match #scene-controls with this body state? Only the shapes the sheets use are understood.
function matches(sel, corner, sidebarOpen) {
  const m = sel.replace(/^html\s+/, '').match(/^body\.agm-controls-docked(:has\(#sidebar-content:not\(\.expanded\)\))?(\[data-agm-dock-corner="([\w-]+)"\])?\s+#scene-controls$/);
  if (!m) return false;
  if (m[1] && sidebarOpen) return false;
  return !m[3] || m[3] === corner;
}
// Winning value per property for #scene-controls: important beats normal, then specificity, then later source order. `order` is the sheet load order.
function cascade(corner, sidebarOpen, order, dock = dockRules) {
  const rules = order.flatMap((sheet, i) => (sheet === 'dock' ? dock : managerRules).map((r, k) => ({...r, pos: i * 100000 + k})));
  const won = {};
  for (const r of rules) {
    if (!matches(r.sel, corner, sidebarOpen)) continue;
    for (const d of r.decls) {
      const cur = won[d.prop], rank = [d.important ? 1 : 0, ...r.spec, r.pos];
      if (!cur || rank.some((v, i) => v !== cur.rank[i] && (v > cur.rank[i]) && rank.slice(0, i).every((w, j) => w === cur.rank[j]))) won[d.prop] = {value: d.value, rank};
    }
  }
  return won;
}

function build({scale, layoutH}) {
  const doc = new FakeDocument(), set = new Set(), vars = new Map();
  doc.body.classList = {add: c => set.add(c), remove: c => set.delete(c), toggle: (c, on) => { on ? set.add(c) : set.delete(c); return on; }, contains: c => set.has(c)};
  doc.documentElement = {style: {setProperty: (k, v) => vars.set(k, v), removeProperty: k => vars.delete(k), getPropertyValue: k => vars.get(k) ?? ''}};
  doc.querySelector = sel => sel.startsWith('#') ? doc.getElementById(sel.slice(1)) : doc.body.querySelector(sel);
  doc.querySelectorAll = sel => doc.body.querySelectorAll(sel);
  const left = doc.createElement('section', {id: 'ui-left'}), col = doc.createElement('div', {id: 'ui-left-column-1'}), nav = doc.createElement('aside', {id: 'scene-controls'});
  doc.body.append(left); left.append(col); col.append(nav);
  left.offsetWidth = 400; left.clientHeight = layoutH; left.offsetHeight = layoutH;
  left.getBoundingClientRect = () => ({left: 0, top: 0, width: 400 * scale, height: layoutH * scale, right: 400 * scale, bottom: layoutH * scale});
  const view = {getComputedStyle: el => ({transform: el === left && scale !== 1 ? `matrix(${scale}, 0, 0, ${scale}, 0, 0)` : 'none', perspective: 'none', filter: 'none'}), addEventListener() {}, removeEventListener() {}};
  const cw = CW0 * scale, ch = CH0 * scale;
  nav.getBoundingClientRect = () => ({width: cw, height: ch, left: 0, right: cw, top: 0});
  const dock = doc.createElement('div'); doc.body.append(dock);
  return {doc, vars, view, left, dock, cw, ch};
}
const dockRect = (corner, sidebarOpen) => {
  const right = VW - (sidebarOpen ? SIDEBAR + SP4 : 64);
  const [l, t] = {'top-left': [8, 8], 'top-right': [right - DW, 8], 'bottom-left': [8, VH - DH - 8], 'bottom-right': [right - DW, VH - DH - 8]}[corner];
  return {left: l, top: t, right: l + DW, bottom: t + DH, width: DW, height: DH};
};

function place(corner, sidebarOpen, scale, order) {
  const layoutH = VH / scale;                                   // #ui-left's layout height when core scales it (it is 800 at 1.25 on a 1000px viewport)
  const e = build({scale, layoutH}), d = dockRect(corner, sidebarOpen);
  e.dock.getBoundingClientRect = () => d;
  createControlsLayout({doc: e.doc, win: e.view}).enable({dock: e.dock, corner, controls: true, owner: 'gm'});
  const v = {'--ag-space-2': `${SP2}px`, '--ag-space-3': `${SP3}px`, '--ag-space-4': `${SP4}px`, '--sidebar-width': `${SIDEBAR}px`, '--agm-dock-top': `${SP3}px`, '--agm-dock-bottom': `${BOTTOM}px`, '--agm-dock-left': `${SP3}px`};
  for (const [k, val] of e.vars) v[k] = val;
  const used = cascade(corner, sidebarOpen, order), num = k => used[k] === undefined || used[k].value === 'auto' ? null : evaluate(used[k].value, v);
  const s = Number(e.vars.get('--agm-ui-scale') ?? 1), x0 = parseFloat(e.vars.get('--agm-ui-x') ?? 0), y0 = parseFloat(e.vars.get('--agm-ui-y') ?? 0);
  const lleft = num('left'), ltop = num('top'), lbottom = num('bottom');
  const vl = x0 + s * lleft, vb = ltop === null ? y0 + s * (layoutH - lbottom) : null, vt = ltop !== null ? y0 + s * ltop : vb - e.ch;
  return {d, used, left: vl, top: vt, right: vl + e.cw, bottom: vt + e.ch};
}

const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1.01, `${msg}: ${a} vs ${b}`);
for (const order of [['manager', 'dock'], ['dock', 'manager']]) {
  for (const scale of [0.8, 1, 1.25]) {
    for (const sidebarOpen of [true, false]) {
      test(`load order ${order.join(' then ')}, scale ${scale}, sidebar ${sidebarOpen ? 'open' : 'collapsed'}: every corner`, () => {
        for (const corner of ['top-left', 'top-right']) {
          const p = place(corner, sidebarOpen, scale, order);
          near(p.top, p.d.bottom + SP2, `${corner} gap under the dock`);
          if (corner === 'top-left') near(p.left, p.d.left, `${corner} left edge`); else near(p.right, p.d.right, `${corner} right edge`);
          for (const prop of ['left', 'top']) assert.ok(p.used[prop].value.includes('--agm-ui-scale'), `${corner} ${prop} is the scale-aware rule`);
        }
        for (const corner of ['bottom-left', 'bottom-right']) {
          const p = place(corner, sidebarOpen, scale, order);
          near(p.bottom, VH - BOTTOM, `${corner} bottom offset`);
          assert.ok(p.used.bottom.value.includes('--agm-ui-scale'), `${corner} bottom is the scale-aware rule`);
          if (corner === 'bottom-left') near(p.left, p.d.left, `${corner} left edge`); else near(p.right, p.d.right, `${corner} right edge`);
        }
      });
    }
  }
}

test('regression: with the Dock rules unprefixed (0.2.4) a Manager sheet loaded after them wins top, left and bottom', () => {
  const stripped = dockRules.map(r => { const sel = r.sel.replace(/^html\s+/, ''); return {...r, sel, spec: specificity(sel)}; });
  for (const [corner, prop] of [['top-left', 'top'], ['top-right', 'top'], ['top-left', 'left'], ['bottom-left', 'bottom']]) {
    assert.ok(!cascade(corner, true, ['dock', 'manager'], stripped)[prop].value.includes('--agm-ui-scale'), `${corner} ${prop}`);
    assert.ok(cascade(corner, true, ['dock', 'manager'])[prop].value.includes('--agm-ui-scale'), `${corner} ${prop} fixed`);
  }
});

test('right corners: the Dock sets right:auto so a Manager right offset never over-constrains the box', () => {
  for (const corner of ['top-right', 'bottom-right']) for (const open of [true, false]) assert.equal(cascade(corner, open, ['dock', 'manager']).right.value, 'auto');
});

test('version: 0.2.7 in module.json (version and download), package.json and config', async () => {
  const mod = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8')), pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(mod.version, MODULE_VERSION); assert.equal(pkg.version, MODULE_VERSION); assert.match(mod.download, new RegExp(String.raw`ashen-gate-dock-v${MODULE_VERSION_RE}\/ashen-gate-dock\.zip$`));
  assert.equal((await import('../scripts/config.js')).VERSION, MODULE_VERSION);
});
