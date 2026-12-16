/** 0.2.20: a minimized dock stays visible. CSS text and mocked DOM: proves the layer rule and the re-measure call, not the live V14 stacking. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {applyGmDock, GM_DOCK_ID} from '../scripts/gm-dock.js';

const css = fs.readFileSync(new URL('../styles/player-dock.css', import.meta.url), 'utf8');

test('CSS: a minimized dock keeps the dock tier and never drops to a low layer', () => {
  assert.match(css, /html body \.agm-dock\[data-minimized="true"\] \{ z-index: var\(--agm-dock-z, 5000\); \}/);
  assert.doesNotMatch(css, /\.agm-dock\[data-minimized="true"\] \{ z-index: 30; \}/);
  for (const m of css.matchAll(/\[data-minimized="true"\][^{]*\{([^}]*)\}/g)) assert.doesNotMatch(m[1], /z-index:\s*\d/, 'no numeric z-index on a minimized dock');
});

test('GM dock: minimizing hides the body, keeps the handle, remembers it and re-measures the layout', () => {
  const doc = new FakeDocument();
  doc.body.classList = {add() {}, remove() {}, toggle: () => false, contains: () => false};
  doc.documentElement = {style: {setProperty() {}, removeProperty() {}, getPropertyValue: () => ''}};
  let measured = 0;
  const layout = {enable() { return true; }, disable() { return true; }, update() { return false; }, measure() { measured++; return true; }};
  const storage = fakeStorage();
  const game = {user: {isGM: true, id: 'gm1', name: 'GM'}, modules: new Map()};
  const settings = {gmDock: true, gmDockCorner: 'top-left', gmDockLayout: ''};
  applyGmDock({game, doc, registry: null, layout, getSetting: k => settings[k], getUi: () => ({notifications: {warn() {}}}), peek: {}, memory: {}, storage, fromUuid: async () => null, setTimer: () => 0, clearTimer: () => {}});
  const dock = doc.getElementById(GM_DOCK_ID);
  assert.ok(dock, 'GM dock drawn');
  const handle = dock.querySelector('[data-agm-dock="minimize"]');
  const before = measured;
  handle.click();
  assert.equal(dock.getAttribute('data-minimized'), 'true');
  assert.ok(!handle.hidden, 'the handle stays');
  assert.equal(storage.getItem('agm-gm-dock-minimized:gm1'), '1');
  assert.ok(measured > before, 'layout re-measured on minimize');
  handle.click();
  assert.equal(dock.getAttribute('data-minimized'), 'false');
});
