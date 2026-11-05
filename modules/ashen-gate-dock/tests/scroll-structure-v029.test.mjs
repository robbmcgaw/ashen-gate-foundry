/** 0.2.9: the Player Dock / GM Dock panels scroll in a bounded pane with the footer pinned outside it, standalone and hosted in
 *  Manager's Modules area. Mocked DOM plus the stylesheet text; this does not prove the live Foundry layout. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {registerDockSettings} from '../scripts/settings.js';
import {createDockState} from '../scripts/state.js';
import {ashenSource} from '../scripts/presets/ashen-source.js';
import {createSetupForm} from '../scripts/setup-form.js';
import * as L from '../scripts/gm-dock-layout.js';
import {makeGame} from './helpers.mjs';

const css = fs.readFileSync(new URL('../styles/dock-setup.css', import.meta.url), 'utf8');
const rule = sel => { const m = css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`)); return m ? m[1] : ''; };

function build() {
  const storage = fakeStorage(), game = makeGame({isGM: true, userId: 'g1', rows: [], storage});
  registerDockSettings({game});
  const state = createDockState({game, source: ashenSource, storage});
  const doc = new FakeDocument(); doc.querySelectorAll = s => s.includes('#sidebar-tabs') ? [] : doc.body.querySelectorAll(s);
  L.setEntrySource(() => L.CORE_GM_ENTRIES);
  const form = createSetupForm(doc, {game, state, fromUuid: async () => null, notify() {}});
  doc.body.append(form.root);
  return {form, root: form.root};
}

test('the panels are the one scrolling region and the footer sits outside it', () => {
  const {root} = build();
  const panels = root.querySelector('[data-agm-setup-panels]'), footer = root.querySelector('footer');
  assert.match(panels.className, /agm-setup__panels/);
  assert.equal(footer.parentElement, root); assert.equal(panels.parentElement, root);
  assert.equal(panels.querySelector('footer'), null);
  assert.deepEqual(panels.children.map(c => c.getAttribute('data-agm-panel')), ['player', 'gm']);
});

test('the stylesheet gives the pane a bounded height: flex sizing all the way down, vertical scroll only, footer not shrinking', () => {
  assert.match(rule('.agm-setup-app .window-content'), /display:\s*flex/); assert.match(rule('.agm-setup-app .window-content'), /min-height:\s*0/);
  assert.match(rule('.agm-setup-shell'), /flex:\s*1 1 0/); assert.match(rule('.agm-setup-shell'), /min-height:\s*0/);
  assert.doesNotMatch(rule('.agm-setup-shell'), /(?<!max-)height:\s*100%/);
  assert.match(rule('.agm-setup'), /min-height:\s*0/);
  const p = rule('.agm-setup__panels');
  assert.match(p, /min-height:\s*0/); assert.match(p, /overflow-y:\s*auto/); assert.match(p, /overflow-x:\s*hidden/);
  assert.match(rule('.agm-setup__footer'), /flex:\s*0 0 auto/);
});

test('scroll position is kept when the tab changes and when the form is detached and attached again', () => {
  const {form, root} = build();
  const panels = root.querySelector('[data-agm-setup-panels]'), host = new FakeDocument().body;
  panels.scrollTop = 240; form.show('gm'); assert.equal(panels.scrollTop, 0);
  panels.scrollTop = 90; form.show('player'); assert.equal(panels.scrollTop, 240);
  form.show('gm'); form.detach?.(); form.attach(host); assert.equal(panels.scrollTop, 90);
});

test('Manager gives the hosted form a bounded pane (only while a Dock tab is showing)', () => {
  const m = fs.readFileSync(new URL('../../ashen-gate-manager/styles/manager.css', import.meta.url), 'utf8');
  assert.match(m, /\.agm-pane:has\(>\.agm-subpanel:not\(\[hidden\]\)>\[data-agm-dock-host\]\)\{overflow:hidden\}/);
  assert.match(m, /\[data-agm-dock-host\]\{display:flex;flex-direction:column;flex:1 1 auto;min-height:0/);
});
