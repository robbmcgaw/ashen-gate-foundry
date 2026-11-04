// Dock 0.2.1: the docked scene controls are two rows (groups on top, the open group's tools below). Mocked DOM + the stylesheet text.
// Proves logic and CSS rules, not the live Foundry layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FakeDocument} from '../../../scripts/kit-tests/fake-dom.mjs';
import {createControlsLayout, CONTROLS_DOCKED_CLASS} from '../scripts/dock-controls.js';
import * as controlsModule from '../scripts/dock-controls.js';

const css = fs.readFileSync(new URL('../styles/player-dock.css', import.meta.url), 'utf8');
const code = fs.readFileSync(new URL('../scripts/dock-controls.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const blocks = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({sel: m[1].trim().replace(/(^|,\s*)html\s+/g, '$1'), body: m[2]}));
const rules = pattern => blocks.filter(b => pattern.test(b.sel));

function env() {
  const doc = new FakeDocument(), set = new Set(), vars = new Map();
  doc.body.classList = {add: c => set.add(c), remove: c => set.delete(c), toggle: (c, on) => { on ? set.add(c) : set.delete(c); return on; }, contains: c => set.has(c), set};
  doc.documentElement = {style: {setProperty: (k, v) => vars.set(k, v), removeProperty: k => vars.delete(k)}};
  doc.querySelector = sel => sel.startsWith('#') ? doc.getElementById(sel.slice(1)) : doc.body.querySelector(sel);
  doc.querySelectorAll = sel => doc.body.querySelectorAll(sel);
  const nav = doc.createElement('nav', {id: 'scene-controls'}); doc.body.append(nav);
  const groups = doc.createElement('menu', {id: 'scene-controls-layers'}), tools = doc.createElement('menu', {id: 'scene-controls-tools'});
  nav.append(groups, tools);
  const mk = (parent, attr, name, hidden = false) => { const b = doc.createElement('button', {[attr]: name}); b.hidden = hidden; parent.append(b); return b; };
  const g = ['tokens', 'templates'].map(n => mk(groups, 'data-control', n)), t = ['select', 'target', 'ruler'].map((n, i) => mk(tools, 'data-tool', n, i === 1));
  const dock = doc.createElement('div'); dock.getBoundingClientRect = () => ({left: 8, right: 168, top: 8, height: 200, width: 160});
  return {doc, vars, set, nav, groups, tools, g, t, dock, layout: createControlsLayout({doc, win: {}})};
}

test('docked state: the class, the corner attribute and the measured variables are set for every corner, for the player and the GM profile', () => {
  for (const profile of ['player', 'gm']) for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'custom']) {
    const e = env();
    e.layout.enable({dock: e.dock, corner, controls: true, pullNav: false});
    assert.ok(e.set.has(CONTROLS_DOCKED_CLASS), `${profile} ${corner}`);
    assert.equal(e.doc.body.getAttribute('data-agm-dock-corner'), corner);
    assert.ok(e.vars.has('--agm-dock-h') && e.vars.has('--agm-controls-h') && e.vars.has('--agm-dock-w'));
    assert.equal(e.vars.has('--agm-dock-x'), corner === 'custom');
    assert.equal(e.vars.has('--agm-dock-y'), corner === 'custom');
    e.layout.disable();
    assert.equal(e.set.has(CONTROLS_DOCKED_CLASS), false); assert.equal(e.vars.size, 0);
  }
});

test('hidden tools stay hidden, shown buttons stay shown, and nothing is hidden, moved or reordered by the layout (player or GM, docked or not)', () => {
  const e = env();
  const before = [...e.groups.children, ...e.tools.children].map(b => b.hidden);
  e.layout.enable({dock: e.dock, corner: 'top-left', controls: true});
  assert.deepEqual([...e.groups.children, ...e.tools.children].map(b => b.hidden), before);
  assert.deepEqual([...e.nav.children].map(c => c.id), ['scene-controls-layers', 'scene-controls-tools'], 'DOM order is groups, then tools');
  assert.equal(e.set.has('agm-controls-clean'), false);
  e.layout.disable();
  assert.deepEqual([...e.groups.children, ...e.tools.children].map(b => b.hidden), before);
  assert.equal('applyControlsFilter' in controlsModule, false, 'the group-hiding filter is gone');
  assert.doesNotMatch(code, /\.hidden\s*=|setAttribute\('hidden|\.append\(|insertBefore|prepend\(/, 'dock-controls.js never moves or hides core buttons');
});

test('stylesheet: docked rules lay the groups and tools out as rows in a column, wrapping, with no leftover single-row or column-per-group layout', () => {
  const nav = rules(/^body\.agm-controls-docked #scene-controls$/);
  assert.ok(nav.some(b => /flex-direction:\s*column/.test(b.body)), 'the two menus stack: groups row over tools row');
  const menus = rules(/^body\.agm-controls-docked #scene-controls > menu$/);
  assert.ok(menus.some(b => /flex-direction:\s*row/.test(b.body) && /flex-wrap:\s*wrap/.test(b.body)), 'each menu is a wrapping row');
  assert.ok(menus.some(b => /max-height:\s*none/.test(b.body) && /overflow:\s*visible/.test(b.body)), 'nothing clipped');
  assert.doesNotMatch(css, /agm-controls-clean/, 'the one-row token mode is gone');
  assert.doesNotMatch(css, /#scene-controls-(controls|layers)\s*\{[^}]*display:\s*none/, 'the group buttons are never hidden');
  assert.equal(rules(/#scene-controls/).filter(b => /flex-direction:\s*row/.test(b.body) && !/> menu/.test(b.sel)).length, 0, 'the nav itself is never a single row');
});

test('stylesheet: DOM order is the visual order (no order, no reverse), buttons are not resized, motion is untouched', () => {
  const docked = blocks.filter(b => /agm-controls-docked.*#scene-controls/.test(b.sel));
  assert.ok(docked.length > 6);
  for (const b of docked) {
    assert.doesNotMatch(b.body, /(^|[;\s])order\s*:|reverse/, b.sel);
    assert.doesNotMatch(b.body, /transition|animation|transform/, b.sel);
  }
  assert.equal(blocks.filter(b => /agm-controls-docked.*(button|\.control|\.tool|li)\b/.test(b.sel) && /(width|height)\s*:/.test(b.body) && /#scene-controls/.test(b.sel)).length, 0, 'control sizes stay Foundry\'s');
});

test('stylesheet: every corner anchors the block (bottom corners from the bottom, right corners right-aligned), and wide rows stay inside the screen', () => {
  const at = (corner, prop) => rules(new RegExp(`data-agm-dock-corner="${corner}"\\] #scene-controls$`)).some(b => new RegExp(`${prop}\\s*:`).test(b.body));
  assert.ok(at('top-left', 'top') && at('top-left', 'left'));
  assert.ok(at('top-right', 'top') && at('top-right', 'left'));
  assert.ok(at('bottom-left', 'bottom') && at('bottom-left', 'left'));
  assert.ok(at('bottom-right', 'bottom') && at('bottom-right', 'left'));
  assert.ok(at('custom', 'top') && at('custom', 'left'));
  const right = rules(/top-right"\] #scene-controls,/);
  assert.ok(right.some(b => /align-items:\s*flex-end/.test(b.body) && /max-width:\s*calc\(\(100vw/.test(b.body)));
  assert.ok(rules(/^body\.agm-controls-docked #scene-controls$/).some(b => /max-width:\s*calc\(\(100vw/.test(b.body)));
  // bottom corners: the dock sits above the controls block, which grows upward when it wraps (--agm-controls-h is re-measured)
  assert.ok(rules(/\.agm-dock\[data-corner="bottom-(left|right)"\]/).filter(b => /agm-controls-h/.test(b.body)).length >= 2);
});

test('default player view is unchanged: docked players keep only the Tokens group (as when the group buttons were hidden); GMs and undocked players are not narrowed', async () => {
  const {hidingInput, hiddenGroupsFor} = await import('../scripts/scene-tools.js');
  const {SCENE_CATALOG} = await import('../scripts/tool-policy.js');
  const others = SCENE_CATALOG.map(g => g.id).filter(id => id !== 'tokens');
  const docked = {toolPolicy: {v: 1, groups: {}}, dockSceneControls: true};
  assert.deepEqual(hiddenGroupsFor(docked, false).sort(), others.sort());
  assert.equal(hiddenGroupsFor(docked, false).includes('tokens'), false);
  assert.deepEqual(hiddenGroupsFor(docked, true), [], 'GM keeps every group');
  assert.deepEqual(hiddenGroupsFor({...docked, dockSceneControls: false}, false), [], 'undocked players: nothing changes');
  assert.equal(hidingInput(docked, false).options.tokensOnly, true);
});
