// 0.107.0: the Actors sidebar launchers hide while the player dock shows, and the dock settings are bundled in GM Setup > Player dock.
// Mocked Foundry and DOM: proves the logic, the markup and the wiring, not the live V14 layout.
import test from 'node:test';
import {withoutDock} from './helpers-dock.mjs';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {PLAYER_SCREEN_FLAGS, registerAppearanceSettings, createAppearanceController} from '../scripts/appearance.js';
import {readGmSetupForm, saveGmSetup} from '../scripts/gm-setup.js';
import {SETUP_VIEWS} from '../scripts/item-filters.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 6; i++) await tick(); };

function richDoc() {
  const doc = new FakeDocument(), set = new Set();
  doc.body.classList = {add: c => set.add(c), remove: c => set.delete(c), toggle: (c, on) => { on ? set.add(c) : set.delete(c); return on; }, contains: c => set.has(c), set};
  doc.documentElement = {style: {setProperty() {}, removeProperty() {}}};
  doc.querySelector = sel => doc.body.querySelector(sel);
  doc.querySelectorAll = sel => doc.body.querySelectorAll(sel);
  return doc;
}
const fixed = state => { const subs = new Set(); return {getState: () => state, subscribe: fn => { subs.add(fn); return () => subs.delete(fn); }, fire: () => subs.forEach(f => f()), set: s => Object.assign(state, s)}; };

/** A player (or GM) with a dock and a mounted launcher group of two buttons in the Actors sidebar. */
function env({isGM = false, state = {}} = {}) {
  const doc = richDoc();
  const ap = fixed({playerDock: true, playerDockCorner: 'top-left', hideLaunchersWithDock: true, ...state});
  const game = {user: {isGM, id: 'p1'}, modules: new Map()};
  const group = doc.createElement('div', {id: LAUNCHER_GROUP_ID, class: 'ag-launchers'});
  const quest = doc.createElement('button', {class: 'ag-launcher', 'data-ag-launcher': 'ashen-gate-quest-manager'});
  const codex = doc.createElement('button', {class: 'ag-launcher', 'data-ag-launcher': 'ashen-gate-locations'});
  group.append(quest, codex); doc.body.append(group);
  const layout = createControlsLayout({doc, win: {}});
  const storage = fakeStorage();
  const apply = () => applyPlayerDock({game, doc, appearance: ap, getUi: () => ({notifications: {warn() {}}}), peek: {tab: null, armed: false}, memory: {}, storage, layout});
  return {doc, ap, game, group, quest, codex, apply, storage};
}
const hidden = e => e.doc.body.getAttribute(LAUNCHERS_HIDDEN_ATTR) !== null;

test('setting: on by default, world scope, GM-only, plain wording; the controller reads it as on when nothing is stored', async () => {
  const reg = []; registerAppearanceSettings({game: {settings: {register: (n, k, v) => reg.push({k, v})}}, namespace: 'm'});
  const flag = PLAYER_SCREEN_FLAGS.find(f => f.key === 'hideLaunchersWithDock');
  assert.equal(flag.state, 'hideLaunchersWithDock'); assert.equal(flag.name, 'Hide the Actors sidebar launchers while the dock is showing');
  const s = reg.find(r => r.k === 'hideLaunchersWithDock').v;
  assert.deepEqual([s.scope, s.config, s.restricted, s.type, s.default], ['world', false, true, Boolean, true]);
  assert.doesNotMatch(`${s.name} ${s.hint}`, /\b(new|beta|alpha|preview)\b|[A-Z]{3,}-/i);
  for (const other of PLAYER_SCREEN_FLAGS.filter(f => f !== flag)) assert.equal(reg.find(r => r.k === other.key).v.default, false, `${other.key} default unchanged`);
  const store = new Map(), writes = [];
  const make = isGM => createAppearanceController({currentUser: () => ({id: 'u', isGM}), getSetting: k => k === 'worldSkin' ? 'ag-tiles' : store.get(k), setSetting: async (k, v) => { writes.push([k, v]); store.set(k, v); }});
  assert.equal(make(false).getState().hideLaunchersWithDock, true, 'unset reads as on');
  await assert.rejects(() => make(false).setHideLaunchersWithDock(false), /Only GMs/);
  await make(true).setHideLaunchersWithDock(false);
  assert.deepEqual(writes, [['hideLaunchersWithDock', false]]); assert.equal(make(false).getState().hideLaunchersWithDock, false);
});

test('scroll and focus: switching the sub-tabs only shows and hides panels (no re-render), and the pane keeps its scroll region', () => {
  const main = read('../scripts/main.js');
  const handler = main.slice(main.indexOf("if(group==='agm-setup'){"), main.indexOf('continue;', main.indexOf("if(group==='agm-setup'){")));
  assert.match(handler, /panel\.hidden=id!==this\.setupTab/); assert.doesNotMatch(handler, /this\.render\(\)|focusAfterRender/);
  assert.match(main, /scrollable: \[".agm-pane"/);
  assert.match(main, /for\(const id of SETUP_VIEWS\)/, 'the new gmdock panel is toggled with the others');
  // The draft survives re-renders: every control, in any panel, is read from the one form.
  assert.match(main, /const note=\(\)=>\{this\.setupDraft=readGmSetupForm\(form\)/);
});

