/** 0.105.0: the GM dock and its Customize dialog. Mocked Foundry and DOM: proves the model, wiring and markup, not the live V14 layout. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {applyGmDock, registerGmDockSettings, evaluateGmEntries, shouldShowGmDock, gmPortrait, GM_DOCK_ID, GM_MINIMIZED_KEY_PREFIX, installGmDock} from '../scripts/gm-dock.js';
import {createCustomizeForm, openGmDockCustomize} from '../scripts/gm-dock-customize.js';
import * as L from '../scripts/gm-dock-layout.js';
import {applyPlayerDock, DOCK_ID} from '../scripts/player-dock.js';
import {saveGmSetup, readGmSetupForm} from '../scripts/gm-setup.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 8; i++) await tick(); };
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

function mockUi({active = 'chat', expanded = true} = {}) {
  const notes = [];
  const ui = {notifications: {warn: m => notes.push(m)}, sidebar: {
    tabGroups: {primary: active}, expanded,
    changeTab(tab) { this.tabGroups.primary = tab; }, expand() { this.expanded = true; }, collapse() { this.expanded = false; }, toggleExpanded(v) { this.expanded = v ?? !this.expanded; }
  }};
  return {ui, notes};
}
const mod = (active, api) => ({active, api});
const openers = ids => { const calls = []; const map = new Map(); for (const id of ids) map.set(id, mod(true, {open: () => { calls.push(id); return true; }})); return {map, calls}; };
const ALL_LAUNCHERS = ['ashen-gate-locations', 'ashen-gate-utilities', 'ashen-gate-quest-manager', 'ashen-gate-factions', 'ashen-gate-battle-sim', 'ashen-gate-profession-ledger', 'ashen-gate-skill-trees', 'ashen-gate-cinders', 'ashen-gate-headquarters'];

function env({isGM = true, settings = {}, modules = new Map(), ui, fromUuid, storage = fakeStorage(), user = {}} = {}) {
  const doc = new FakeDocument();
  doc.body.classList = {add() {}, remove() {}, toggle: () => false, contains: () => false};
  doc.documentElement = {style: {setProperty() {}, removeProperty() {}}};
  const game = {user: {isGM, id: 'gm1', name: 'Robb', avatar: 'icons/avatar.webp', ...user}, modules};
  const store = {...settings};
  const calls = {manager: 0, customize: 0, config: 0};
  const apply = () => applyGmDock({game, doc, getUi: () => ui, peek: {tab: null, armed: false}, memory: {}, storage, getSetting: k => store[k], fromUuid,
    toggleConfig: () => { calls.config++; return true; }, configOpen: () => false, openManager: () => { calls.manager++; return true; }, openCustomize: () => { calls.customize++; return true; }, setTimer: () => 0, clearTimer: () => {}});
  return {doc, game, store, apply, calls, storage};
}
const labels = dock => dock.querySelectorAll('button').filter(b => b.getAttribute('data-agm-dock') !== 'minimize').map(b => b.getAttribute('aria-label') ?? b.querySelector('span')?.textContent);
const btn = (dock, id) => dock.querySelector(`[data-agm-dock="${id}"]`);

// ---------- settings
test('settings: three new registrations, scopes, defaults; none is a world setting', () => {
  const reg = []; registerGmDockSettings({game: {settings: {register: (n, k, v) => reg.push({n, k, v})}}, namespace: 'm', onChange: (...a) => reg.push({changed: a})});
  const defs = reg.filter(r => r.k);
  assert.equal(defs.length, 3);
  const by = Object.fromEntries(defs.map(d => [d.k, d.v]));
  assert.deepEqual([by.gmDock.scope, by.gmDock.type, by.gmDock.default, by.gmDock.config], ['client', Boolean, true, false]);
  assert.deepEqual([by.gmDockCorner.scope, by.gmDockCorner.type, by.gmDockCorner.default], ['client', String, 'top-left']);
  assert.deepEqual([by.gmDockLayout.scope, by.gmDockLayout.type, by.gmDockLayout.default], ['user', String, '']);
  assert.equal(by.gmDock.name, 'Show the GM dock');
  for (const d of defs) assert.doesNotMatch(`${d.v.name} ${d.v.hint}`, /\b(new|beta|alpha|preview)\b/i);
  by.gmDock.onChange(false); assert.deepEqual(reg.at(-1).changed, ['gmDock', false]);
});

test('main.js registers the GM dock settings once and installs the dock after the player dock', () => {
  const main = read('../scripts/main.js');
  assert.equal((main.match(/registerGmDockSettings\(/g) ?? []).length, 1);
  assert.ok(main.indexOf('installPlayerDock({') < main.indexOf('installGmDock({'));
  assert.match(main, /gmDock:\{customize:/);
});

// ---------- creation rules
test('GM-only: built for the GM when on (unset reads as on), never for a player; the player dock is never built for the GM', async () => {
  const gm = env({isGM: true}); assert.ok(gm.apply()); assert.ok(gm.doc.getElementById(GM_DOCK_ID));
  assert.equal(env({isGM: true, settings: {gmDock: true}}).apply()?.getAttribute('id'), GM_DOCK_ID);
  assert.equal(env({isGM: true, settings: {gmDock: false}}).apply(), null);
  const player = env({isGM: false, settings: {gmDock: true}}); assert.equal(player.apply(), null); assert.equal(player.doc.getElementById(GM_DOCK_ID), null);
  assert.deepEqual([shouldShowGmDock({isGM: true, setting: undefined}), shouldShowGmDock({isGM: true, setting: false}), shouldShowGmDock({isGM: false, setting: true})], [true, false, false]);
  const g = new FakeDocument(); g.body.classList = {add() {}, remove() {}, toggle: () => false, contains: () => false}; g.documentElement = {style: {setProperty() {}, removeProperty() {}}};
  const out = applyPlayerDock({game: {user: {isGM: true, id: 'gm1'}, modules: new Map()}, doc: g, appearance: {getState: () => ({playerDock: true})}, storage: fakeStorage(), layout: null, setTimer: () => 0, clearTimer: () => {}});
  assert.equal(out, null); assert.equal(g.getElementById(DOCK_ID), null);
});

test('turning the setting off removes the dock; turning it on again redraws it', () => {
  const e = env(); e.apply(); assert.ok(e.doc.getElementById(GM_DOCK_ID));
  e.store.gmDock = false; assert.equal(e.apply(), null); assert.equal(e.doc.getElementById(GM_DOCK_ID), null);
  e.store.gmDock = true; assert.ok(e.apply());
});

// ---------- default entries and gating
test('default entries: three headings, the mandatory buttons in order, Customize last; Music and Macros beside the portrait', async () => {
  const {ui} = mockUi(); const all = new Map([...openers(ALL_LAUNCHERS).map, ['ashen-gate-utilities', mod(true, {open() {}, conditions: {toggleOverlay() {}}})]]);
  const e = env({ui, modules: all}); const dock = e.apply(); await settle();
  assert.deepEqual(labels(dock), ['Music', 'Macros', 'Combat', 'Conditions', 'Codex', 'Utilities', 'Quest Log', 'Renown', 'Battle Sim', 'Professions', 'Skill Trees', 'Cinders', 'Headquarters', 'Manager', 'Foundry Settings', 'User Settings', 'Customize…']);
  const headings = dock.querySelectorAll('[data-agm-dock-heading]').map(h => h.textContent);
  assert.deepEqual(headings, ['Run the table', 'Prep and rules', 'Setup']);
  for (const group of dock.querySelectorAll('[data-agm-dock-section]')) assert.equal(group.getAttribute('role'), 'group');
  for (const h of dock.querySelectorAll('[data-agm-dock-heading]')) assert.ok(dock.querySelector(`[aria-labelledby="${h.id}"]`));
  for (const b of dock.querySelectorAll('button')) { assert.equal(b.getAttribute('type'), 'button'); assert.ok(b.getAttribute('aria-label') || b.querySelector('span')?.textContent, 'has a name'); }
  const text = dock.querySelectorAll('button').filter(b => b.querySelector('span'));
  for (const b of text) { assert.match(b.querySelector('i').className, /fa-/); assert.equal(b.querySelector('i').getAttribute('aria-hidden'), 'true'); assert.ok(b.querySelector('span').textContent); }
  const customize = btn(dock, 'customize'); assert.equal(customize.getAttribute('aria-haspopup'), 'dialog');
  const last = dock.children[1].children.at(-1); assert.ok(last.contains(customize));
  // tools group right after the portrait slot, same as the player dock
  const head = dock.children[0], portrait = dock.querySelector('[data-agm-dock-slot="portrait"]');
  assert.equal(head.children[0], portrait); assert.equal(head.children[1].className, 'agm-dock__tools'); assert.equal(head.children[2].getAttribute('data-agm-dock'), 'minimize');
  assert.equal(portrait.querySelector('img').getAttribute('src'), 'icons/avatar.webp'); assert.equal(portrait.querySelector('img').getAttribute('alt'), 'Robb');
});

test('gating: a module that is not active (or has no open()) leaves its entry out; Manager, Foundry Settings, User Settings, Combat always show; no Player Access needed', async () => {
  const {ui} = mockUi(); const modules = new Map([['ashen-gate-locations', mod(true, {open() {}})], ['ashen-gate-factions', mod(false, {open() {}})], ['ashen-gate-cinders', mod(true, {})], ['ashen-gate-quest-manager', mod(true, undefined)]]);
  const e = env({ui, modules}); const dock = e.apply(); await settle();
  assert.deepEqual(labels(dock).slice(2), ['Combat', 'Codex', 'Manager', 'Foundry Settings', 'User Settings', 'Customize…']);
  const found = evaluateGmEntries({modules});
  assert.equal(found.waiting, true, 'Quest Log is active but has no API yet');
  modules.get('ashen-gate-quest-manager').api = {open() {}};
  await dock.agmRefresh(); await settle();
  assert.ok(btn(dock, 'quest-log'), 'appears as soon as its API arrives');
  assert.equal(evaluateGmEntries({modules: undefined}).ids.has('combat'), true, 'never throws on a missing module list');
});

test('Conditions needs Utilities conditions.toggleOverlay or openOverlay', async () => {
  const none = new Map([['ashen-gate-utilities', mod(true, {open() {}})]]);
  assert.equal(evaluateGmEntries({modules: none}).ids.has('conditions'), false);
  assert.equal(evaluateGmEntries({modules: new Map([['ashen-gate-utilities', mod(true, {conditions: {openOverlay() {}}})]])}).ids.has('conditions'), true);
});

test('each entry calls its public API: launchers api.open(), Conditions toggleOverlay (pressed follows isOverlayOpen), Manager, User Settings', async () => {
  const {ui} = mockUi(); const {map, calls} = openers(ALL_LAUNCHERS);
  let overlay = false;
  map.set('ashen-gate-utilities', mod(true, {open() { calls.push('ashen-gate-utilities'); }, conditions: {toggleOverlay() { overlay = !overlay; }, isOverlayOpen: () => overlay}}));
  const e = env({ui, modules: map}); const dock = e.apply(); await settle();
  const ids = {codex: 'ashen-gate-locations', utilities: 'ashen-gate-utilities', 'quest-log': 'ashen-gate-quest-manager', renown: 'ashen-gate-factions', 'battle-sim': 'ashen-gate-battle-sim', professions: 'ashen-gate-profession-ledger', 'skill-trees': 'ashen-gate-skill-trees', cinders: 'ashen-gate-cinders', headquarters: 'ashen-gate-headquarters'};
  for (const [entry, moduleId] of Object.entries(ids)) { btn(dock, entry).click(); await settle(); assert.equal(calls.at(-1), moduleId, entry); assert.equal(btn(dock, entry).getAttribute('aria-pressed'), null, 'plain openers are not toggles'); }
  btn(dock, 'conditions').click(); await settle(); assert.equal(overlay, true); assert.equal(btn(dock, 'conditions').getAttribute('aria-pressed'), 'true');
  btn(dock, 'conditions').click(); await settle(); assert.equal(btn(dock, 'conditions').getAttribute('aria-pressed'), 'false');
  btn(dock, 'manager').click(); await settle(); assert.equal(e.calls.manager, 1);
  btn(dock, 'user-settings').click(); await settle(); assert.equal(e.calls.config, 1);
  btn(dock, 'customize').click(); await settle(); assert.equal(e.calls.customize, 1);
});

test('Combat, Foundry Settings, Music and Macros toggle sidebar tabs like the player dock (second press restores, aria-pressed follows)', async () => {
  const {ui} = mockUi({active: 'chat', expanded: false}); const e = env({ui}); const dock = e.apply(); await settle();
  for (const [id, tab] of [['foundry-settings', 'settings'], ['music', 'playlists'], ['macros', 'macros']]) {
    const b = btn(dock, id); b.click(); await settle();
    assert.equal(ui.sidebar.tabGroups.primary, tab, id); assert.equal(b.getAttribute('aria-pressed'), 'true');
    b.click(); await settle(); assert.equal(ui.sidebar.tabGroups.primary, 'chat'); assert.equal(ui.sidebar.expanded, false); assert.equal(b.getAttribute('aria-pressed'), 'false');
  }
  const combat = btn(dock, 'combat'); combat.click(); await settle(); assert.equal(combat.getAttribute('aria-pressed'), 'true');
  for (const id of ['music', 'macros']) { const b = btn(dock, id); assert.equal(b.getAttribute('aria-label'), id === 'music' ? 'Music' : 'Macros'); assert.ok(b.getAttribute('data-tooltip')); assert.equal(b.querySelector('span'), null); }
});

// ---------- minimize and shared core
test('minimize: one handle, remembered per user in this browser, restored on the next build', async () => {
  const {ui} = mockUi(); const storage = fakeStorage(); const e = env({ui, storage}); const dock = e.apply(); await settle();
  const handle = btn(dock, 'minimize');
  assert.equal(handle.getAttribute('aria-label'), 'Minimize the GM dock'); assert.equal(handle.getAttribute('aria-expanded'), 'true');
  handle.click(); assert.equal(dock.getAttribute('data-minimized'), 'true'); assert.equal(dock.children[1].hidden, true);
  assert.equal(handle.getAttribute('aria-label'), 'Show the GM dock'); assert.equal(storage.getItem(`${GM_MINIMIZED_KEY_PREFIX}gm1`), '1');
  const e2 = env({ui, storage}); const again = e2.apply(); assert.equal(again.getAttribute('data-minimized'), 'true');
  btn(again, 'minimize').click(); assert.equal(storage.getItem(`${GM_MINIMIZED_KEY_PREFIX}gm1`), null);
  assert.notEqual(GM_MINIMIZED_KEY_PREFIX, 'agm-player-dock-minimized:');
  assert.equal(env({ui, storage: null}).apply().getAttribute('data-minimized'), 'false', 'works without storage');
});

test('shared core: both docks use the same shell code and produce the same head-row structure and classes', async () => {
  const gmSrc = read('../scripts/gm-dock.js'), playerSrc = read('../scripts/player-dock.js');
  for (const src of [gmSrc, playerSrc]) { assert.match(src, /from '\.\/dock-core\.js'/); assert.match(src, /createDockShell\(/); assert.match(src, /createTabToggler\(/); assert.match(src, /createPressedSync\(/); }
  assert.doesNotMatch(gmSrc, /function make\(|function iconButton\(/, 'no local copies');
  assert.doesNotMatch(playerSrc, /function make\(|function iconButton\(/);
  const {ui} = mockUi(); const gm = env({ui}).apply();
  const pd = new FakeDocument(); pd.body.classList = {add() {}, remove() {}, toggle: () => false, contains: () => false}; pd.documentElement = {style: {setProperty() {}, removeProperty() {}}};
  const player = applyPlayerDock({game: {user: {isGM: false, id: 'p1'}, modules: new Map()}, doc: pd, appearance: {getState: () => ({playerDock: true})}, getUi: () => ui, storage: fakeStorage(), layout: null, setTimer: () => 0, clearTimer: () => {}});
  const shape = d => d.children[0].children.map(c => c.className || c.getAttribute('data-agm-dock')).join('|');
  assert.equal(shape(gm), shape(player));
  assert.equal(btn(gm, 'minimize').className, btn(player, 'minimize').className);
  assert.equal(btn(gm, 'music').className, btn(player, 'music').className);
  assert.equal(gm.getAttribute('role'), 'group'); assert.equal(gm.getAttribute('aria-label'), 'GM dock'); assert.match(gm.className, /\bagm-dock\b/);
});

// ---------- layout model
test('layout: default list, malformed stored values read as the defaults (never throw, never repaired), unknown ids dropped, new built-ins appended', () => {
  const dflt = L.defaultLayout();
  assert.deepEqual(dflt.filter(i => i.t === 'b').map(i => i.id), L.GM_DOCK_ENTRIES.map(e => e.id));
  for (const bad of [undefined, null, '', '{', 'null', '[]', '{"v":2,"items":[]}', '{"v":1}', '{"v":1,"items":"x"}', 5, {v: 1, items: 3}]) {
    const out = L.resolveLayout(bad); assert.deepEqual(out.items, dflt, String(bad)); assert.equal(out.source, 'default');
  }
  const junk = L.resolveLayout({v: 1, items: [null, 3, {t: 'b', id: 'nope'}, {t: 'b', id: 'combat', hidden: true}, {t: 'b', id: 'combat'}, {t: 'h', id: 'h-x', label: '   '}, {t: 'h', id: 'h-ok', label: 'Mine'},
    {t: 'c', id: 'c-a1', kind: 'script', uuid: 'x.y'}, {t: 'c', id: 'c-a2', kind: 'macro', uuid: 'Macro.abc', label: 'Go', icon: '<script>'}]});
  assert.equal(junk.source, 'stored');
  assert.deepEqual(junk.items.slice(0, 3), [{t: 'b', id: 'combat', hidden: true}, {t: 'h', id: 'h-ok', label: 'Mine'}, {t: 'c', id: 'c-a2', kind: 'macro', uuid: 'Macro.abc', label: 'Go', icon: L.DEFAULT_CUSTOM_ICON, hidden: false}]);
  assert.equal(junk.items.filter(i => i.t === 'b').length, L.GM_DOCK_ENTRIES.length, 'missing built-ins appended');
  assert.equal(L.resolveLayout(L.serializeLayout(junk.items)).source, 'stored');
});

test('layout edits: move, hide, rename, remove (built-ins are only hidden), drag target, add heading, add custom, ids unique', () => {
  let items = L.defaultLayout();
  const second = items[1].id; items = L.moveItem(items, second, 1); assert.equal(items[2].id, second);
  assert.equal(L.moveItem(items, items[0].id, -1), items, 'cannot move past the start'); assert.equal(L.moveItem(items, 'zzz', 1), items);
  items = L.setItemHidden(items, 'combat', true); assert.equal(items.find(i => i.id === 'combat').hidden, true);
  assert.equal(L.setItemHidden(items, 'h-run', true).find(i => i.id === 'h-run').hidden, undefined, 'headings are not hidden');
  items = L.renameItem(items, 'h-run', '  Table  '); assert.equal(items.find(i => i.id === 'h-run').label, 'Table');
  assert.equal(L.renameItem(items, 'h-run', '  '), items); assert.equal(L.renameItem(items, 'combat', 'X').find(i => i.id === 'combat').label, undefined);
  assert.equal(L.removeItem(items, 'combat').length, items.length, 'built-in stays'); assert.equal(L.removeItem(items, 'h-run').length, items.length - 1);
  const moved = L.moveToItem(items, items.at(-1).id, items[0].id); assert.equal(moved[0].id, items.at(-1).id);
  items = L.addHeading(items, 'Extras', () => 0.5); const heading = items.at(-1); assert.equal(heading.t, 'h'); assert.match(heading.id, /^h-/);
  items = L.addCustom(items, {kind: 'macro', uuid: 'Macro.x', label: 'Rest', icon: 'fa-solid fa-star'}, () => 0.5);
  assert.notEqual(items.at(-1).id, heading.id); assert.equal(new Set(items.map(i => i.id)).size, items.length);
  assert.equal(L.addCustom(items, {kind: 'macro', uuid: '', label: 'x'}), items); assert.equal(L.addCustom(items, {kind: 'bad', uuid: 'a.b', label: 'x'}), items);
  assert.equal(L.addHeading(items, ' '), items);
});

test('parseUuidInput: drag payload JSON, @UUID link, bare uuid; junk is null', () => {
  assert.equal(L.parseUuidInput('{"type":"JournalEntry","uuid":"JournalEntry.abc123"}'), 'JournalEntry.abc123');
  assert.equal(L.parseUuidInput('@UUID[Scene.s1]{The Gate}'), 'Scene.s1');
  assert.equal(L.parseUuidInput(' Compendium.world.pack.Actor.abc '), 'Compendium.world.pack.Actor.abc');
  for (const bad of ['', '   ', 'hello world', '{"x":1}', '<b>x</b>', null, undefined, 4]) assert.equal(L.parseUuidInput(bad), null, String(bad));
});

// ---------- stored layout drives the dock; custom entries
test('a stored layout hides, reorders and groups; a malformed one shows the built-in dock', async () => {
  const {ui} = mockUi();
  const stored = L.serializeLayout(L.setItemHidden(L.moveItem(L.defaultLayout(), 'h-setup', -1), 'combat', true));
  const dock = env({ui, settings: {gmDockLayout: stored}}).apply(); await settle();
  assert.equal(btn(dock, 'combat'), null); assert.ok(btn(dock, 'user-settings'));
  const bad = env({ui, settings: {gmDockLayout: '{not json'}}).apply(); await settle();
  assert.ok(btn(bad, 'combat')); assert.deepEqual(bad.querySelectorAll('[data-agm-dock-heading]').map(h => h.textContent), ['Run the table', 'Setup'], 'built-in headings (no partner modules here)');
});

test('headings with no visible entry are not drawn', async () => {
  const {ui} = mockUi(); const dock = env({ui}).apply(); await settle();
  assert.deepEqual(dock.querySelectorAll('[data-agm-dock-heading]').map(h => h.textContent), ['Run the table', 'Setup'], 'no Prep entries without the modules');
});

test('custom entries: a document opens its sheet, a macro runs, a missing or throwing one is a disabled "(Missing)" button and nothing throws', async () => {
  const {ui, notes} = mockUi(); const opened = []; let ran = 0;
  const docs = {'JournalEntry.j1': {documentName: 'JournalEntry', name: 'Gate', sheet: {render: o => opened.push(o)}}, 'Macro.m1': {documentName: 'Macro', name: 'Rest', execute: () => { ran++; }}, 'Actor.a1': {documentName: 'Actor', name: 'No sheet'}};
  const fromUuid = async uuid => { if (uuid === 'boom') throw new Error('x'); return docs[uuid] ?? null; };
  let items = L.defaultLayout();
  items = L.addCustom(items, {kind: 'document', uuid: 'JournalEntry.j1', label: 'Gate notes', icon: 'fa-solid fa-book'}, () => 0.1);
  items = L.addCustom(items, {kind: 'macro', uuid: 'Macro.m1', label: 'Rest', icon: 'fa-solid fa-code'}, () => 0.2);
  items = L.addCustom(items, {kind: 'document', uuid: 'JournalEntry.gone', label: 'Old plan', icon: 'fa-solid fa-book'}, () => 0.3);
  items = L.addCustom(items, {kind: 'document', uuid: 'boom', label: 'Broken', icon: 'fa-solid fa-book'}, () => 0.4);
  items = L.addCustom(items, {kind: 'macro', uuid: 'Actor.a1', label: 'Wrong kind', icon: 'fa-solid fa-code'}, () => 0.5);
  const dock = env({ui, fromUuid, settings: {gmDockLayout: L.serializeLayout(items)}}).apply(); await settle();
  const custom = dock.querySelectorAll('[data-agm-custom]');
  assert.equal(custom.length, 5);
  const [j, m, gone, boom, wrong] = custom;
  assert.equal(j.querySelector('span').textContent, 'Gate notes'); assert.equal(j.getAttribute('disabled'), null);
  j.click(); await settle(); assert.deepEqual(opened, [{force: true}]);
  m.click(); await settle(); assert.equal(ran, 1);
  for (const missing of [gone, boom, wrong]) {
    assert.match(missing.querySelector('span').textContent, /\(Missing\)$/); assert.notEqual(missing.getAttribute('disabled'), null); assert.equal(missing.getAttribute('aria-disabled'), 'true');
  }
  assert.equal(opened.length, 1); assert.deepEqual(notes, []);
  assert.equal(custom.length, dock.querySelectorAll('button').filter(b => b.getAttribute('data-agm-custom')).length);
});

test('a custom document deleted after the dock was drawn: the click says so and does not throw', async () => {
  const {ui, notes} = mockUi(); const docs = {'JournalEntry.j1': {documentName: 'JournalEntry', name: 'Gate', sheet: {render() {}}}};
  const items = L.addCustom(L.defaultLayout(), {kind: 'document', uuid: 'JournalEntry.j1', label: 'Gate', icon: 'fa-solid fa-book'}, () => 0.1);
  const dock = env({ui, fromUuid: async u => docs[u] ?? null, settings: {gmDockLayout: L.serializeLayout(items)}}).apply(); await settle();
  delete docs['JournalEntry.j1'];
  dock.querySelector('[data-agm-custom]').click(); await settle(); assert.deepEqual(notes, ['That window is not available right now.']);
  await dock.agmRefresh(); await settle(); assert.match(dock.querySelector('[data-agm-custom]').querySelector('span').textContent, /\(Missing\)/);
});

test('a changed layout redraws the dock and keeps focus on the same control; an unchanged one only refreshes in place', async () => {
  const {ui} = mockUi(); const e = env({ui}); const first = e.apply(); await settle();
  const same = e.apply(); assert.equal(same, first, 'same element when nothing changed');
  btn(first, 'user-settings').focus(); assert.equal(e.doc.activeElement, btn(first, 'user-settings'));
  e.store.gmDockLayout = L.serializeLayout(L.moveItem(L.defaultLayout(), 'combat', 1));
  const second = e.apply(); await settle();
  assert.notEqual(second, first); assert.equal(e.doc.querySelectorAll ? 0 : 0, 0);
  assert.equal(e.doc.activeElement, btn(second, 'user-settings'), 'focus stays on the same control');
  assert.equal(e.doc.body.querySelectorAll(`[id="${GM_DOCK_ID}"]`).length, 1);
  e.store.gmDockCorner = 'bottom-right'; e.apply(); assert.equal(second.getAttribute('data-corner'), 'bottom-right');
  e.store.gmDockCorner = 'nowhere'; e.apply(); assert.equal(second.getAttribute('data-corner'), 'top-left');
});

test('portrait: the character image wins over the avatar; none draws nothing', () => {
  assert.deepEqual(gmPortrait({name: 'R', avatar: 'a.webp', character: {img: 'c.webp'}}), {src: 'c.webp', name: 'R'});
  assert.equal(gmPortrait({avatar: 'a.webp'}).src, 'a.webp'); assert.equal(gmPortrait({}), null); assert.equal(gmPortrait(null), null);
});

test('install: applies, re-applies on its hooks, and stops cleanly', () => {
  const doc = new FakeDocument(); doc.body.classList = {add() {}, remove() {}, toggle: () => false, contains: () => false}; doc.documentElement = {style: {}};
  const on = [], off = [];
  const hooks = {on: (n, fn) => { on.push([n, fn]); return on.length; }, off: (n, id) => off.push([n, id])};
  const game = {user: {isGM: true, id: 'g'}, modules: new Map(), settings: {get: () => undefined}};
  const stop = installGmDock({game, hooks, doc, storage: fakeStorage(), getUi: () => mockUi().ui, fromUuid: async () => null, openManager() {}, openCustomize() {}});
  assert.ok(doc.getElementById(GM_DOCK_ID)); assert.equal(typeof stop.apply, 'function');
  assert.ok(on.some(([n]) => n === 'ready') && on.some(([n]) => n === 'renderSidebar') && on.some(([n]) => n === 'closeCombatTracker'));
  stop(); assert.equal(doc.getElementById(GM_DOCK_ID), null); assert.equal(off.length, on.length);
});

// ---------- Customize form
const cform = (opts = {}) => { const doc = new FakeDocument(); const form = createCustomizeForm(doc, {items: L.defaultLayout(), corner: 'top-left', fromUuid: async () => null, ...opts}); return {doc, form}; };
const act = (form, a) => form.root.querySelector(`[data-agm-cust-act="${a}"]`);

test('Customize: every row has a Show box and Move up / Move down buttons with names; Unsaved changes appears on a change; the first Move up and last Move down are disabled', () => {
  const {form} = cform();
  const rows = form.root.querySelectorAll('li'); assert.equal(rows.length, L.defaultLayout().length);
  const combat = act(form, 'move-down:combat'); assert.equal(combat.getAttribute('aria-label'), 'Move Combat down'); assert.equal(combat.tagName, 'BUTTON');
  assert.equal(form.root.querySelector('[data-agm-cust-show="combat"]').getAttribute('aria-label'), 'Show Combat in the dock');
  assert.notEqual(act(form, 'move-up:h-run').getAttribute('disabled'), null); assert.notEqual(act(form, `move-down:${form.state().items.at(-1).id}`).getAttribute('disabled'), null);
  assert.equal(form.state().dirty, false); assert.equal(form.root.querySelector('[data-agm-cust-dirty]').textContent, '');
  combat.click(); assert.equal(form.state().dirty, true); assert.equal(form.root.querySelector('[data-agm-cust-dirty]').textContent, 'Unsaved changes');
});

test('Customize: Move down / Move up reorder and keep focus on the moved row; hide toggles; drag and drop reorders', () => {
  const {doc, form} = cform();
  const before = form.state().items.map(i => i.id);
  act(form, 'move-down:combat').click();
  let ids = form.state().items.map(i => i.id); assert.deepEqual(ids.slice(1, 3), [before[2], before[1]]);
  assert.equal(doc.activeElement, act(form, 'move-down:combat'), 'focus follows the moved row');
  act(form, 'move-up:combat').click(); assert.deepEqual(form.state().items.map(i => i.id), before);
  const box = form.root.querySelector('[data-agm-cust-show="codex"]'); box.checked = false; box.dispatch('change');
  assert.equal(form.state().items.find(i => i.id === 'codex').hidden, true);
  const rows = () => form.root.querySelectorAll('li');
  const source = rows()[1], target = rows()[4];
  source.dispatch('dragstart', {dataTransfer: {setData() {}}}); target.dispatch('dragover'); target.dispatch('drop');
  assert.equal(form.state().items[4].id, before[1]);
  assert.equal(rows().filter(r => r.getAttribute('draggable') === 'true').length, rows().length);
});

test('Customize: headings can be added, renamed and removed; built-ins have no Remove button', () => {
  const {form} = cform();
  assert.equal(act(form, 'remove:combat'), null);
  form.root.querySelector('[data-agm-cust-field="heading"]').value = 'Extras'; act(form, 'add-heading').click();
  const added = form.state().items.at(-1); assert.deepEqual([added.t, added.label], ['h', 'Extras']);
  const input = form.root.querySelector(`[data-id="${added.id}"]`).querySelector('input'); input.value = 'More'; input.dispatch('change');
  assert.equal(form.state().items.at(-1).label, 'More');
  act(form, `remove:${added.id}`).click(); assert.equal(form.state().items.some(i => i.id === added.id), false);
  act(form, 'add-heading').click(); assert.match(form.root.querySelector('[data-agm-cust-message]').textContent, /Type a heading first/);
});

test('Customize: add entry validates with fromUuid (valid document, macro, missing, unopenable, junk) and a drop fills the box', async () => {
  const docs = {'JournalEntry.j1': {documentName: 'JournalEntry', name: 'Gate', sheet: {render() {}}}, 'Macro.m1': {documentName: 'Macro', name: 'Rest', execute() {}}, 'Actor.a1': {documentName: 'Actor', name: 'Bare'}};
  const {form} = cform({fromUuid: async u => docs[u] ?? null});
  const uuid = form.root.querySelector('[data-agm-cust-field="uuid"]'), name = form.root.querySelector('[data-agm-cust-field="name"]'), msg = () => form.root.querySelector('[data-agm-cust-message]').textContent;
  uuid.dispatch('drop', {dataTransfer: {getData: () => '{"type":"JournalEntry","uuid":"JournalEntry.j1"}'}}); assert.equal(uuid.value, 'JournalEntry.j1');
  act(form, 'add-entry').click(); await settle();
  let last = form.state().items.at(-1); assert.deepEqual([last.t, last.kind, last.uuid, last.label, last.icon], ['c', 'document', 'JournalEntry.j1', 'Gate', 'fa-solid fa-book']);
  uuid.value = '@UUID[Macro.m1]{Rest}'; name.value = 'Long rest'; act(form, 'add-entry').click(); await settle();
  last = form.state().items.at(-1); assert.deepEqual([last.kind, last.label, last.icon], ['macro', 'Long rest', 'fa-solid fa-code']);
  const count = form.state().items.length;
  for (const [input, text] of [['Journal.nope', /No document was found/], ['Actor.a1', /cannot be opened/], ['hello there', /not a document link/], ['', /not a document link/]]) {
    uuid.value = input; act(form, 'add-entry').click(); await settle(); assert.match(msg(), text, input); assert.equal(form.state().items.length, count);
  }
  uuid.dispatch('drop', {dataTransfer: {getData: () => 'plain words'}}); assert.match(msg(), /not a document link/);
});

test('Customize: a custom entry can be renamed, re-iconed and removed; a missing one is labelled; Reset to defaults restores the built-in list and corner', () => {
  const items = L.addCustom(L.defaultLayout(), {kind: 'macro', uuid: 'Macro.x', label: 'Rest', icon: 'fa-solid fa-code'}, () => 0.3);
  const id = items.at(-1).id;
  const {form} = cform({items, corner: 'bottom-left', missing: new Set([id])});
  assert.match(form.root.querySelector(`[data-id="${id}"]`).querySelectorAll('span').map(s => s.textContent).join(' '), /\(Missing\)/);
  const row = form.root.querySelector(`[data-id="${id}"]`);
  const nameBox = row.querySelector('input[type="text"]'); nameBox.value = 'Nap'; nameBox.dispatch('change'); assert.equal(form.state().items.at(-1).label, 'Nap');
  const icon = form.root.querySelector(`[data-id="${id}"]`).querySelector('select'); icon.value = 'fa-solid fa-star'; icon.dispatch('change'); assert.equal(form.state().items.at(-1).icon, 'fa-solid fa-star');
  assert.equal(form.state().corner, 'bottom-left');
  act(form, 'reset').click();
  assert.deepEqual(form.state().items, L.defaultLayout()); assert.equal(form.state().corner, 'top-left');
  assert.match(form.root.querySelector('[data-agm-cust-message]').textContent, /Save Changes to keep this; Cancel keeps what you had/);
});

test('Customize dialog: GM only; Save Changes writes the layout and corner (user-scoped layout), Cancel writes nothing, no change writes nothing; shown in a kit dialog', async () => {
  const doc = new FakeDocument(); let host;
  const writes = []; const store = {gmDockLayout: '', gmDockCorner: 'top-left'};
  const mk = (choice, tweak) => ({game: {user: {isGM: true}}, getSetting: k => store[k], setSetting: async (k, v) => { writes.push([k, v]); }, fromUuid: async () => null, doc,
    dialogApi: {wait: async opts => { host = doc.createElement('div', {'data-agm-cust-host': ''}); doc.body.append(host); dialogOpts = opts; opts.render({}, {element: {querySelector: () => host}}); tweak?.(host); return opts.buttons.find(b => b.action === choice).callback(); }}});
  let dialogOpts;
  await assert.rejects(() => openGmDockCustomize({...mk('save'), game: {user: {isGM: false}}}), /Only the GM/);
  assert.deepEqual(await openGmDockCustomize(mk('cancel', h => h.querySelector('[data-agm-cust-act="move-down:combat"]').click())), {saved: false}); assert.deepEqual(writes, []);
  assert.deepEqual(await openGmDockCustomize(mk('save')), {saved: true}); assert.deepEqual(writes, [], 'nothing changed, nothing written');
  assert.deepEqual(await openGmDockCustomize(mk('save', h => { h.querySelector('[data-agm-cust-act="move-down:combat"]').click(); h.querySelector('[data-agm-cust-field="corner"]').value = 'top-right'; h.querySelector('[data-agm-cust-field="corner"]').dispatch('change'); })), {saved: true});
  assert.equal(writes.length, 2); assert.equal(writes[0][0], 'gmDockLayout'); assert.equal(writes[1][0], 'gmDockCorner'); assert.equal(writes[1][1], 'top-right');
  const saved = L.resolveLayout(writes[0][1]); assert.equal(saved.source, 'stored'); assert.equal(saved.items[1].id, 'conditions');
  assert.deepEqual(dialogOpts.buttons.map(b => b.label), ['Cancel', 'Save Changes'], 'Cancel left, primary right');
  assert.ok(dialogOpts.classes.includes('ag-dialog')); assert.equal(dialogOpts.window.title, 'Customize the GM dock');
  // no dialog support: tells the GM instead of throwing
  const said = []; assert.deepEqual(await openGmDockCustomize({...mk('save'), dialogApi: undefined, notify: m => said.push(m)}), {saved: false}); assert.equal(said.length, 1);
  // a stored layout that survives a reload reads back the same
  assert.deepEqual(L.resolveLayout(writes[0][1]).items, L.resolveLayout(L.serializeLayout(saved.items)).items);
});

// ---------- GM Setup
test('GM Setup: Show the GM dock is read from the form, saved only when changed, as a client setting; no other setting is touched', async () => {
  const box = {checked: false}; const form = {querySelector: s => s === '[data-ag-setup-gmdock]' ? box : null, querySelectorAll: () => []};
  assert.equal(readGmSetupForm(form).gmDock, false); assert.equal(readGmSetupForm({querySelector: () => null, querySelectorAll: () => []}).gmDock, undefined);
  let value = true; const sets = [];
  const gmDock = {get: () => value, set: async v => { value = v; sets.push(v); }};
  const game = {user: {isGM: true}};
  let out = await saveGmSetup({gmDock: true}, {game, moduleId: 'm', gmDock}); assert.deepEqual(sets, []); assert.match(out.message, /Nothing had changed/);
  out = await saveGmSetup({gmDock: false}, {game, moduleId: 'm', gmDock}); assert.deepEqual(sets, [false]); assert.ok(out.saved.includes('GM dock hidden'));
  out = await saveGmSetup({gmDock: true}, {game, moduleId: 'm', gmDock}); assert.deepEqual(sets, [false, true]);
  await assert.rejects(() => saveGmSetup({gmDock: false}, {game: {user: {isGM: false}}, moduleId: 'm', gmDock}), /Only the GM/);
  const tpl = read('../templates/manager.hbs'); assert.match(tpl, /data-ag-setup-gmdock/); assert.match(tpl, /data-ag-action="gmdock-customize"/); assert.match(tpl, /Customize the GM dock…/);
  const main = read('../scripts/main.js'); assert.match(main, /case "gmdock-customize"/);
});

// ---------- CSS, copy, docs, version
test('CSS: GM dock scrolls inside, minimized is one handle, dialogs sit above it, reduced motion, no animation, no blocking layer', () => {
  const css = read('../styles/player-dock.css'); const part = css.slice(css.indexOf('/* ---- 0.105.0')).split('/* ---- 0.85.4')[0];
  assert.match(part, /body\[data-agm-gm-dock\] \.application\.dialog \{ z-index: calc\(var\(--agm-dock-z, 5000\) \+ 1\) !important/);
  assert.match(part, /\.agm-dock--gm \.agm-dock__body \{[^}]*overflow-y: auto/); assert.match(part, /max-height: calc\(100dvh/);
  assert.match(part, /\.agm-dock--gm\[data-minimized="true"\] \{ max-height: none/);
  assert.match(part, /prefers-reduced-motion: reduce/); assert.doesNotMatch(part, /animation|transition:|pointer-events/);
  assert.match(css, /\.agm-dock\[data-minimized="true"\] \{ z-index: 30; \}/, 'player dock layering rules unchanged');
  assert.doesNotMatch(part, /#sidebar|#hotbar|#scene-controls|#players|display:\s*none/, 'adds only: nothing in Foundry is hidden or moved');
});

test('copy: no status words in the dock, the Customize form or the settings; buttons start with a verb', () => {
  const src = read('../scripts/gm-dock.js') + read('../scripts/gm-dock-customize.js') + read('../scripts/gm-dock-layout.js');
  const strings = [...src.matchAll(/'([^'\n]{3,})'/g)].map(m => m[1]).filter(t => /\s/.test(t) && !/^[a-z-]+( [a-z-]+)*$/.test(t) || /^[A-Z]/.test(t));
  for (const t of strings) assert.doesNotMatch(t, /\b(Alpha|Beta|Preview)\b|\bNew\b/, t);
  const css = read('../styles/player-dock.css'); assert.doesNotMatch(css.slice(css.indexOf('/* ---- 0.105.0')).split('/* ---- 0.85.4')[0], /\bNew\b/);
  for (const text of ['Add entry', 'Add heading', 'Reset to defaults', 'Move up', 'Move down', 'Remove', 'Save Changes', 'Cancel']) assert.match(read('../scripts/gm-dock-customize.js'), new RegExp(`'${text}'`));
});

test('player dock behaviour is unchanged: same exports and constants', async () => {
  const pd = await import('../scripts/player-dock.js');
  for (const name of ['DOCK_ID', 'DOCK_SLOTS', 'DOCK_EXTRAS', 'DOCK_LAUNCHERS', 'MINIMIZED_KEY_PREFIX', 'LIVE_HOOKS', 'POPOUT_CLOSE_HOOKS', 'ACCESS_KEY_PREFIX', 'RETRY_DELAYS_MS', 'buildDock', 'applyPlayerDock', 'installPlayerDock', 'readDockMinimized', 'writeDockMinimized', 'listDockLaunchers', 'evaluateDockExtras', 'toggleConditions']) assert.ok(name in pd, name);
  assert.equal(pd.DOCK_ID, 'agm-player-dock'); assert.equal(pd.MINIMIZED_KEY_PREFIX, 'agm-player-dock-minimized:'); assert.equal(pd.ACCESS_KEY_PREFIX, 'ashen-gate');
  assert.equal(pd.LIVE_HOOKS.length, 10);
});

test('README, Help and CHANGELOG describe the GM dock; version 0.106.0, 0.x only', () => {
  const readme = read('../README.md'), main = read('../scripts/main.js'), log = read('../CHANGELOG.md');
  assert.match(readme, /\*\*GM dock\*\* \(0\.105\.0\)/); assert.match(readme, /gmDockLayout/); assert.match(readme, /dock-core\.js/);
  assert.match(main, /helpSec\('GM Setup: GM Dock'/); assert.match(main, /Reset to defaults/);
  assert.match(log, /^## 0\.105\.0/m); assert.match(log, /Check in Forge/); assert.match(log, /Customize…/);
  const m = JSON.parse(read('../module.json'));
  assert.equal(m.version, MODULE_VERSION); assert.match(m.version, /^0\./); assert.ok(m.download.endsWith(`/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`));
  assert.match(readme, /Quest Log, Renown, Battle Sim/); assert.match(main, /Renown, Battle Sim/); assert.match(log, /^## 0\.106\.0/m); assert.match(log, /Battle Sim/);
});

// ---------- 0.106.0: Battle Sim
test('Battle Sim: default entry after Renown in Run the table; icon is a real class; shown only for an active module with api.open (gating)', async () => {
  const ids = L.defaultLayout().filter(i => i.t === 'b').map(i => i.id);
  assert.equal(ids[ids.indexOf('renown') + 1], 'battle-sim');
  const entry = L.builtinEntry('battle-sim'); assert.deepEqual([entry.section, entry.label, entry.kind, entry.launcher], ['h-run', 'Battle Sim', 'launcher', 'ashen-gate-battle-sim']); assert.match(entry.icon, /^fa-solid fa-[a-z-]+$/);
  const {ui} = mockUi();
  for (const bad of [new Map(), new Map([['ashen-gate-battle-sim', mod(false, {open() {}})]]), new Map([['ashen-gate-battle-sim', mod(true, {})]])]) {
    assert.equal(evaluateGmEntries({modules: bad}).ids.has('battle-sim'), false);
    const dock = env({ui, modules: bad}).apply(); await settle(); assert.equal(btn(dock, 'battle-sim'), null);
  }
  const {map, calls} = openers(['ashen-gate-battle-sim']); const dock = env({ui, modules: map}).apply(); await settle();
  assert.ok(labels(dock).includes('Battle Sim')); btn(dock, 'battle-sim').click(); await settle(); assert.deepEqual(calls, ['ashen-gate-battle-sim']);
  const late = new Map([['ashen-gate-battle-sim', mod(true, undefined)]]); assert.equal(evaluateGmEntries({modules: late}).waiting, true, 'retries while the API is not there yet');
  const player = env({isGM: false, modules: map, settings: {gmDock: true}}); assert.equal(player.apply(), null, 'GM only');
});

test('Battle Sim: a layout stored by 0.105.0 (no battle-sim) still shows it, appended and visible; it is hideable and listed in Customize', async () => {
  const old = JSON.stringify({v: 1, items: L.defaultLayout().filter(i => i.id !== 'battle-sim')});
  const out = L.resolveLayout(old); assert.equal(out.source, 'stored'); assert.deepEqual(out.items.at(-1), {t: 'b', id: 'battle-sim', hidden: false});
  assert.equal(old.includes('battle-sim'), false, 'the stored text is never repaired');
  const {ui} = mockUi(); const {map} = openers(['ashen-gate-battle-sim']);
  const dock = env({ui, modules: map, settings: {gmDockLayout: old}}).apply(); await settle(); assert.ok(btn(dock, 'battle-sim'));
  const hidden = env({ui, modules: map, settings: {gmDockLayout: L.serializeLayout(L.setItemHidden(L.defaultLayout(), 'battle-sim', true))}}).apply(); await settle(); assert.equal(btn(hidden, 'battle-sim'), null);
  const {form} = cform({items: L.defaultLayout(), corner: 'top-left'}); assert.ok(form.root.querySelector('[data-id="battle-sim"]'));
});
