/**
 * 0.76.15: in a narrow Full window the tab row stays pinned at the top of the scrolling window and switching tabs keeps
 * the reader's scroll position. Mocked Foundry and a tiny fake DOM: these prove the logic and the stylesheet rules, not
 * real layout or the live Foundry window (checked separately in a browser harness).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installGlobals, makeActor, FakeActorSheetV2} from './foundry-mock.mjs';
import {createHubSheetClass} from '../scripts/sheet.mjs';
import {carriedScroll, SPLIT_SCROLL_KEY} from '../scripts/redraw.mjs';
import {syncRailHeight} from '../scripts/compact-rows.mjs';
import {tabsHtml} from '../scripts/views.mjs';

const Hub = createHubSheetClass(FakeActorSheetV2);
const css = fs.readFileSync(new URL('../styles/character-hub.css', import.meta.url), 'utf8');

function el(tagName, classes = [], max = 1000) {
  const e = {tagName, classList: classes, attributes: [], scrollTop: 0, scrollLeft: 0, disabled: false, max,
    matches: () => false, focus() {}, setSelectionRange() {}};
  Object.defineProperty(e, 'scrollTop', {get: () => e._t ?? 0, set: v => { e._t = Math.max(0, Math.min(v, e.max)); }});   // a browser clamps to the scrollable height
  return e;
}
/** Setting innerHTML "parses" by calling pages[html](): a fresh split (the narrow window's scroller) and body per draw. */
function fakeContent(pages) {
  let html = '', kids = [];
  const doc = {activeElement: null};
  const content = {sets: 0, ownerDocument: doc, scrollTop: 0, scrollLeft: 0, classList: [], tagName: 'SECTION',
    get innerHTML() { return html; },
    set innerHTML(v) { html = v; content.sets++; kids = pages[v](); },
    querySelectorAll: sel => (sel === '*' ? kids : []),
    querySelector: () => null, contains: t => kids.includes(t), addEventListener() {}, insertAdjacentHTML() {}};
  return content;
}
const page = max => () => [el('DIV', ['agch-split'], max), el('DIV', ['agch-body'])];
const split = c => c.querySelectorAll('*')[0];

function openHub(pages) {
  installGlobals();
  const sheet = new Hub({document: makeActor()});
  const content = fakeContent(pages);
  sheet.element = {style: {setProperty() {}, removeProperty() {}}, classList: {toggle() {}, remove() {}}, querySelector: () => null, ownerDocument: content.ownerDocument};
  return {sheet, content};
}
const show = (sheet, content, tab) => { sheet.tab = tab; sheet._replaceHTML(tab, content); };

test('switching tabs keeps the scroll position of the narrow window (first visit), clamped to the new tab', () => {
  const {sheet, content} = openHub({overview: page(900), combat: page(900), inventory: page(200)});
  show(sheet, content, 'overview');
  split(content).scrollTop = 600;
  show(sheet, content, 'combat');
  assert.equal(split(content).scrollTop, 600, 'a first visit keeps where the reader was, not the top');
  split(content).scrollTop = 450;
  show(sheet, content, 'inventory');
  assert.equal(split(content).scrollTop, 200, 'a shorter tab clamps to its own end');
});

test('scroll is remembered per tab: going back returns to where that tab was left', () => {
  const {sheet, content} = openHub({overview: page(900), combat: page(900)});
  show(sheet, content, 'overview');
  split(content).scrollTop = 600;
  show(sheet, content, 'combat');
  split(content).scrollTop = 120;
  show(sheet, content, 'overview');
  assert.equal(split(content).scrollTop, 600);
  show(sheet, content, 'combat');
  assert.equal(split(content).scrollTop, 120);
});

test('a tab left at the top stays at the top when you come back', () => {
  const {sheet, content} = openHub({overview: page(900), combat: page(900)});
  show(sheet, content, 'overview');
  show(sheet, content, 'combat');           // visited at the top
  split(content).scrollTop = 300;
  show(sheet, content, 'overview');
  split(content).scrollTop = 500;
  show(sheet, content, 'combat');
  assert.equal(split(content).scrollTop, 300);
  assert.deepEqual(carriedScroll({}), {}, 'nothing to carry when the window was not scrolled');
  assert.deepEqual(carriedScroll({[SPLIT_SCROLL_KEY]: {top: 40, left: 9}}), {[SPLIT_SCROLL_KEY]: {top: 40, left: 0}});
});

test('an ordinary redraw (same tab, new HTML) still keeps the scroll position', () => {
  const {sheet, content} = openHub({a: page(900), b: page(900)});
  sheet.tab = 'overview'; sheet._replaceHTML('a', content);
  split(content).scrollTop = 333;
  sheet._replaceHTML('b', content);
  assert.equal(split(content).scrollTop, 333);
});

test('the tab row is the real tablist with buttons (so the pinned row stays keyboard and screen reader friendly)', () => {
  installGlobals();
  const html = tabsHtml('overview', {id: 'CharacterHubSheet-Actor-x'});
  assert.match(html, /^<div class="agch-railcol"><nav class="ag-siderail agch-rail" role="tablist"/);
  assert.match(html, /<button type="button" role="tab"[^>]*aria-selected="true"/);
});

test('syncRailHeight puts the pinned row height on the split, and clears it when there is no row', () => {
  const set = {};
  const splitEl = {style: {setProperty: (k, v) => { set[k] = v; }, removeProperty: k => { delete set[k]; }},
    querySelector: () => ({getBoundingClientRect: () => ({height: 35.2})})};
  syncRailHeight({querySelector: () => splitEl});
  assert.equal(set['--agch-rail-h-measured'], '36px');
  splitEl.querySelector = () => null;
  syncRailHeight({querySelector: () => splitEl});
  assert.equal(set['--agch-rail-h-measured'], undefined);
});

/** The rules inside the stylesheet's narrow (max-width: 900px) container blocks. */
const narrow = [...css.matchAll(/@container \(max-width: 900px\) \{([\s\S]*?)\n\}/g)].map(m => m[1]).join('\n');
const rule = sel => narrow.split('\n').find(l => l.trim().startsWith(sel)) ?? '';

test('css: in the narrow layout the tab row is sticky, opaque, ruled and below menus', () => {
  const r = rule('.agch-app .agch-railcol');
  assert.match(r, /position: sticky; top: 0;/);
  assert.match(r, /background: var\(--agch-bg\)/);
  assert.match(r, /border-bottom: var\(--ag-border-w\) solid var\(--ag-border\)/); // kit 2.6.0 border-width token
  const z = Number(/z-index: (\d+)/.exec(r)?.[1]);
  assert.ok(z >= 5 && z < 20, `above the list bands (5) and below menus/popovers (20), got ${z}`);
  assert.match(rule('.agch-app .agch-rail {'), /overflow-x: auto/);
});

test('css: the narrow window scrolls as a flex column (a sticky grid item cannot leave its grid area) with the tabs first', () => {
  assert.match(rule('.agch-app .agch-split {'), /display: flex; flex-direction: column;[^}]*overflow-y: auto/);
  assert.match(narrow, /\.agch-split > \.agch-railcol \{ order: -1; \}/);
  assert.doesNotMatch(narrow, /grid-template-areas/);
});

test('css: list bands pin just under the tab row', () => {
  assert.match(css, /\.agch-app \.agch-sticky \{ position: sticky; top: var\(--agch-rail-h, 0px\);/);
  assert.match(css, /\.agch-spelllist > \.agch-card__headrow \{ position: sticky; top: calc\(var\(--agch-rail-h, 0px\) \+ var\(--agch-band-h, 0px\)\);/);
  assert.match(narrow, /--agch-rail-h: var\(--agch-rail-h-measured, 0px\)/);
});
