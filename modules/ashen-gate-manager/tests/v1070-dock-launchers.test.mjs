// 0.107.0: the Actors sidebar launchers hide while the player dock shows, and the dock settings are bundled in GM Setup > Player dock.
// Mocked Foundry and DOM: proves the logic, the markup and the wiring, not the live V14 layout.
import test from 'node:test';
import {withoutDock} from './helpers-dock.mjs';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {PLAYER_SCREEN_FLAGS, registerAppearanceSettings, createAppearanceController} from '../scripts/appearance.js';
import {applyLauncherHiding, shouldHideLaunchers, createControlsLayout, LAUNCHERS_HIDDEN_ATTR, LAUNCHER_GROUP_ID} from '../scripts/dock-controls.js';
import {applyPlayerDock, installPlayerDock, DOCK_LAUNCHERS} from '../scripts/player-dock.js';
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

test('rule: hidden only for a non-GM, while the dock shows, with the switch on', () => {
  assert.equal(shouldHideLaunchers({isGM: false, dockShown: true, setting: true}), true);
  assert.equal(shouldHideLaunchers({isGM: true, dockShown: true, setting: true}), false, 'GM never');
  assert.equal(shouldHideLaunchers({isGM: false, dockShown: false, setting: true}), false, 'dock not showing');
  assert.equal(shouldHideLaunchers({isGM: false, dockShown: true, setting: false}), false, 'switch off');
  assert.equal(shouldHideLaunchers({isGM: false, dockShown: true, setting: undefined}), false, 'unreadable setting leaves them visible');
  assert.equal(shouldHideLaunchers({isGM: false, dockShown: 'yes', setting: true}), false);
});

test('player with the dock: the hook is set and the launchers are not rendered; the group stays untouched', () => {
  const e = env(); assert.equal(hidden(e), false);
  const dock = e.apply();
  assert.ok(dock); assert.equal(hidden(e), true);
  assert.equal(e.doc.body.getAttribute(LAUNCHERS_HIDDEN_ATTR), '');
  assert.equal(e.group.children.length, 2, 'no other module element is moved, removed or edited');
  assert.equal(e.group.parentElement, e.doc.body); assert.equal(e.quest.getAttribute('hidden'), null); assert.equal(e.group.getAttribute('hidden'), null);
  e.apply(); assert.equal(hidden(e), true, 'idempotent');
});

test('a minimized dock still counts as showing', () => {
  const e = env(); const dock = e.apply();
  dock.agmSetMinimized(true); e.apply();
  assert.equal(dock.getAttribute('data-minimized'), 'true'); assert.equal(hidden(e), true);
  dock.agmSetMinimized(false); e.apply(); assert.equal(hidden(e), true);
});

test('switch off: launchers visible beside the dock, and live when it is switched back', () => {
  const e = env({state: {hideLaunchersWithDock: false}});
  assert.ok(e.apply()); assert.equal(hidden(e), false);
  e.ap.set({hideLaunchersWithDock: true}); e.apply(); assert.equal(hidden(e), true);
  e.ap.set({hideLaunchersWithDock: false}); e.apply(); assert.equal(hidden(e), false, 'back at once');
});

test('dock off: launchers visible, and they come back at once when the dock is turned off', () => {
  const e = env({state: {playerDock: false}});
  assert.equal(e.apply(), null); assert.equal(hidden(e), false);
  e.ap.set({playerDock: true}); e.apply(); assert.equal(hidden(e), true);
  e.ap.set({playerDock: false}); assert.equal(e.apply(), null); assert.equal(hidden(e), false);
});

test('GM: never hidden, even with the dock settings on', () => {
  const e = env({isGM: true});
  assert.equal(e.apply(), null, 'the dock is never drawn for the GM'); assert.equal(hidden(e), false);
  e.doc.body.setAttribute(LAUNCHERS_HIDDEN_ATTR, '');   // a stale hook is cleared too
  e.apply(); assert.equal(hidden(e), false);
});

test('no appearance controller (Manager standalone state): nothing is hidden', () => {
  const e = env();
  applyPlayerDock({game: e.game, doc: e.doc, appearance: null, layout: e.doc && createControlsLayout({doc: e.doc, win: {}}), storage: fakeStorage()});
  assert.equal(hidden(e), false);
  assert.equal(applyLauncherHiding({game: e.game, doc: e.doc, dockShown: true, state: undefined}), false);
  assert.equal(applyLauncherHiding({game: undefined, doc: undefined, dockShown: true, state: {}}), false, 'never throws');
});

test('a dock that fails to build leaves the launchers visible (fail open)', () => {
  const e = env();
  const bad = {get body() { throw new Error('no body'); }, getElementById: () => null};
  assert.doesNotThrow(() => applyLauncherHiding({game: e.game, doc: bad, dockShown: true, state: {hideLaunchersWithDock: true}}));
  assert.equal(hidden(e), false);
});

test('keyboard focus: a focused launcher hands focus to the dock Ashen Gate button when it hides', () => {
  const e = env({state: {hideLaunchersWithDock: false}});
  const dock = e.apply(); e.quest.focus(); assert.equal(e.doc.activeElement, e.quest);
  e.ap.set({hideLaunchersWithDock: true}); e.apply();
  assert.equal(hidden(e), true);
  assert.equal(e.doc.activeElement, dock.querySelector('[data-agm-dock="ashen-gate"]'), 'focus is not left on a hidden control');
  // Focus elsewhere is not stolen.
  const e2 = env({state: {hideLaunchersWithDock: false}}); e2.apply();
  const other = e2.doc.createElement('input'); e2.doc.body.append(other); other.focus();
  e2.ap.set({hideLaunchersWithDock: true}); e2.apply(); assert.equal(e2.doc.activeElement, other);
});

test('keyboard focus: with no dock button to take it, the hidden launcher is blurred', () => {
  const e = env(); e.quest.focus(); let blurred = 0; e.quest.blur = () => { blurred++; };
  applyLauncherHiding({game: e.game, doc: e.doc, dockShown: true, state: {hideLaunchersWithDock: true}});
  assert.equal(blurred, 1);
});

test('install: stopping the dock removes the hook (the launchers are back)', () => {
  const e = env(); const reg = new Map(); let id = 0;
  const hooks = {on: (n, f) => { reg.set(++id, [n, f]); return id; }, off: i => reg.delete(i)};
  const stop = installPlayerDock({game: e.game, hooks, doc: e.doc, getUi: () => ({notifications: {warn() {}}}), appearance: e.ap, layout: createControlsLayout({doc: e.doc, win: {}}), storage: fakeStorage(), setTimer: () => 0, clearTimer: () => {}});
  assert.equal(hidden(e), true); stop(); assert.equal(hidden(e), false);
});

test('stylesheet: one rule, keyed on the Manager-owned hook, on the shared kit group id, display none (no gap, out of the tab order)', () => {
  const css = read('../styles/player-dock.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/^[^\n{/*][^{]*\{[^}]*\}/gm)].map(m => m[0]).filter(r => r.includes('data-agm-hide-launchers'));
  assert.equal(rules.length, 1);
  assert.match(rules[0], /^body\[data-agm-hide-launchers\] #ashen-gate-launchers \{ display: none !important; \}$/);
  assert.equal(LAUNCHERS_HIDDEN_ATTR, 'data-agm-hide-launchers'); assert.equal(LAUNCHER_GROUP_ID, 'ashen-gate-launchers');
  // The group id is the one every module's shared ag-launchers.mjs creates; the kit CSS gives the group its own margin, which display: none removes with it.
  const kit = read('../styles/ag-ui.css'); assert.match(kit, /#ashen-gate-launchers\.ag-launchers/);
  assert.doesNotMatch(rules[0], /visibility|opacity|height|position/, 'not a visual trick that keeps a gap or a tab stop');
  // The kit group rule is (id + class); ours is (id + attribute + element) with !important, so a skin cannot win over it.
});

test('the dock Ashen Gate menu reaches every launcher a module can mount (nobody loses access)', () => {
  const dir = new URL('../../', import.meta.url);
  const ids = readdirSync(dir).filter(m => m.startsWith('ashen-gate-') && ['scripts', 'js'].some(d => existsSync(new URL(`${m}/${d}/ag-launchers.mjs`, dir)))).map(m => m);
  assert.ok(ids.length >= 7, `found ${ids.join(', ')}`);
  const offered = new Set(DOCK_LAUNCHERS.map(l => l.id));
  for (const id of ids) assert.ok(offered.has(id), `${id} mounts an Actors launcher but is not in the dock's Ashen Gate menu`);
});

test('no other module is read or changed by the hiding (it keys on the id only)', () => {
  const src = read('../scripts/dock-controls.js');
  const part = src.slice(src.indexOf('export const LAUNCHERS_HIDDEN_ATTR'), src.indexOf('export function createControlsLayout') > 0 ? src.indexOf('/**\n * Keeps the layout numbers') : undefined);
  assert.doesNotMatch(part.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''), /modules\.get|\.api\b|ag-launcher\b|\.remove\(|querySelectorAll|dataset/);
});

// ---- the setting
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

test('GM Setup save: the new switch and the moved controls write the same keys as before', async () => {
  const store = new Map(), writes = [];
  const c = createAppearanceController({currentUser: () => ({id: 'u', isGM: true}), getSetting: k => k === 'worldSkin' ? 'ag-tiles' : store.get(k), setSetting: async (k, v) => { writes.push([k, v]); store.set(k, v); }});
  const doc = new FakeDocument(), root = doc.createElement('div');
  const box = (attrs, checked) => { const el = doc.createElement('input', attrs); el.checked = checked; root.append(el); return el; };
  for (const state of ['playerDock', 'hidePlayersList', 'dockSceneControls', 'pullSceneNavigationLeft', 'hideSceneTools', 'collapsePlayerSidebar']) box({'data-ag-setup-screen': state}, true);
  box({'data-ag-setup-screen': 'hideLaunchersWithDock'}, false);
  const gmDock = box({'data-ag-setup-gmdock': ''}, false);
  const corner = box({'data-ag-setup-dock-corner': '', value: 'bottom-right'}, true); corner.value = 'bottom-right';
  const form = {querySelector: sel => sel.endsWith(':checked') ? root.querySelectorAll(sel.replace(':checked', '')).find(el => el.checked) ?? null : root.querySelector(sel), querySelectorAll: sel => root.querySelectorAll(sel)};
  const values = readGmSetupForm(form);
  assert.equal(values.hideLaunchersWithDock, false); assert.equal(values.playerDock, true); assert.equal(values.gmDock, false); assert.equal(values.playerDockCorner, 'bottom-right');
  let gmValue = true; const gmDockStore = {get: () => gmValue, set: async v => { gmValue = v; }};
  const out = await saveGmSetup(values, {game: {user: {isGM: true}}, moduleId: 'm', appearance: c, gmDock: gmDockStore});
  assert.equal(out.ok, true);
  assert.deepEqual(writes.map(w => w[0]).sort(), ['collapsePlayerSidebar', 'dockSceneControls', 'hideLaunchersWithDock', 'hidePlayersList', 'hidePlayerSceneTools', 'playerDock', 'playerDockCorner', 'pullSceneNavigationLeft'].sort());
  assert.equal(gmValue, false); void gmDock;
  writes.length = 0; await saveGmSetup(values, {game: {user: {isGM: true}}, moduleId: 'm', appearance: c, gmDock: gmDockStore}); assert.deepEqual(writes, [], 'idempotent');
});

// ---- the bundle in GM Setup
const tpl = withoutDock(read('../templates/manager.hbs'));
const panel = id => { const a = tpl.indexOf(`{{{setupPanels.${id}}}}`); const next = ['general', 'screen', 'gmdock', 'sources', 'developer'].map(n => tpl.indexOf(`{{{setupPanels.${n}}}}`)).filter(i => i > a).sort((x, y) => x - y)[0]; return tpl.slice(a, next); };

test('GM Setup: sub-tabs General · Player dock · GM dock · Core sources · Developer Tools (one level, at most six)', () => {
  const main = read('../scripts/main.js');
  assert.match(main, /const SETUP_TABS=\[\{id:'general',label:'General'\},\{id:'screen',label:'Player Dock'\},\{id:'gmdock',label:'GM Dock'\},\{id:'sources',label:'Core sources'\},\{id:'developer',label:'Developer Tools'\}\];/);
  assert.deepEqual([...SETUP_VIEWS], ['general', 'screen', 'gmdock', 'sources', 'developer'], 'the stored id screen is kept, so a remembered sub-tab still opens');
  assert.ok(SETUP_VIEWS.length <= 6);
  assert.equal((tpl.match(/<footer class="ag-footer agm-setup-footer">/g) ?? []).length, 1, 'one footer for all sub-tabs');
});

test('GM Setup > Player dock: three groups in order, every dock and hide control in it once, no folds', () => {
  const p = panel('screen');
  const order = ['aria-label="Dock"', 'data-ag-setup-screen="playerDock"', 'data-ag-setup-dock-corner', 'data-ag-setup-screen="dockSceneControls"', 'data-ag-setup-screen="pullSceneNavigationLeft"',
    'aria-label="Hide Foundry\'s own interface"', 'data-ag-setup-tab="{{id}}"', 'data-ag-tab-preset="everything"', 'data-ag-setup-screen="hideSceneTools"',
    'data-ag-setup-screen="hidePlayersList"', 'data-ag-setup-screen="collapsePlayerSidebar"', 'data-ag-setup-autocollapse', 'aria-label="Launchers"', 'data-ag-setup-screen="hideLaunchersWithDock"'].map(x => p.indexOf(x));
  assert.ok(order.every(i => i >= 0), 'every control is in the Player dock panel'); assert.deepEqual([...order].sort((a, b) => a - b), order);
  for (const sel of ['data-ag-setup-screen="playerDock"', 'data-ag-setup-screen="hidePlayersList"', 'data-ag-setup-screen="hideLaunchersWithDock"', 'data-ag-setup-dock-corner', 'data-ag-setup-autocollapse']) assert.equal(tpl.split(sel).length - 1, 1 + (sel === 'data-ag-setup-dock-corner' ? 0 : 0), `${sel} appears once in the whole template`);
  assert.doesNotMatch(p, /<details|data-ag-setup-gmdock|gmdock-customize/, 'no folds, and the GM dock is not mixed in');
  assert.equal((p.match(/<section class="ag-section agm-setup-group"/g) ?? []).length, 3);
  assert.match(p, /\{\{#if hideLaunchersWithDock\}\}checked\{\{\/if\}\}/);
});

test('GM Setup > GM dock: its own group next to the Player dock tab; General no longer holds it', () => {
  const g = panel('gmdock');
  assert.match(g, /aria-label="GM dock"/); assert.match(g, /data-ag-setup-gmdock/); assert.match(g, /data-ag-action="gmdock-customize"/);
  assert.doesNotMatch(panel('general'), /data-ag-setup-gmdock|gmdock-customize|aria-label="GM dock"/);
  assert.ok(tpl.indexOf('{{{setupPanels.screen}}}') < tpl.indexOf('{{{setupPanels.gmdock}}}') && tpl.indexOf('{{{setupPanels.gmdock}}}') < tpl.indexOf('{{{setupPanels.sources}}}'));
  // Both panels sit inside the one draft form, so Save Changes / Cancel / Unsaved changes cover them together.
  const form = tpl.indexOf('data-ag-setup-form'); assert.ok(form > 0 && form < tpl.indexOf('{{{setupPanels.general}}}') && tpl.indexOf('{{{setupPanels.gmdock}}}') < tpl.indexOf('{{{setupPanels.developer}}}'));
});

test('GM Setup holds settings only: no action buttons were added to the Player dock panel', () => {
  assert.doesNotMatch(panel('screen'), /data-ag-action=/);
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

test('copy: Help, README and changelog name the new place and the behaviour; no status words', () => {
  const main = read('../scripts/main.js'), readme = read('../README.md'), log = read('../CHANGELOG.md');
  assert.match(main, /<strong>Launchers:<\/strong> <em>Hide the Actors sidebar launchers while the dock is showing<\/em> \(on by default\)/);
  assert.match(main, /A minimized dock still counts as showing/); assert.match(main, /<em>GM Setup &rarr; GM Dock<\/em> \(or <em>Modules &rarr; GM Dock<\/em> when the Dock module is on\): <em>Show the GM dock<\/em>/);
  assert.match(readme, /Player dock sub-tab and Actors-sidebar launchers\*\* \(0\.107\.0\)/); assert.match(log, /^## 0\.107\.0 — /m);
  assert.doesNotMatch(panel('screen'), /\b(Alpha|Beta|Preview)\b|\bNew\b/);
  const man = JSON.parse(read('../module.json')); assert.equal(man.version, MODULE_VERSION); assert.ok(man.download.endsWith(`/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`)); assert.match(man.version, /^0\./);
});
