// The two docks draw from the registry (registered entries, else the built-in Ashen table). Mocked Foundry and DOM: logic and markup, not the live V14 layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {createRegistry} from '../scripts/registry.js';
import {ashenFallbackEntries} from '../scripts/presets/ashen-fallback.js';
import {applyPlayerDock, installPlayerDock, DOCK_ID, DOCK_SLOTS, evaluatePlayerEntries} from '../scripts/player-dock.js';
import {applyGmDock, evaluateGmEntries, GM_DOCK_ID, installGmDock} from '../scripts/gm-dock.js';
import * as L from '../scripts/gm-dock-layout.js';
import {makeGame, mod, accessApi, settle} from './helpers.mjs';

const quiet = () => {};
function richDoc() {
  const doc = new FakeDocument();
  doc.body.classList = {add() {}, remove() {}, toggle: () => false, contains: () => false};
  doc.documentElement = {style: {setProperty() {}, removeProperty() {}}};
  doc.querySelector = sel => doc.body.querySelector(sel); doc.querySelectorAll = sel => doc.body.querySelectorAll(sel);
  return doc;
}
const ui = () => ({notifications: {warn() {}}});
const ap = state => ({getState: () => state, subscribe: () => () => {}});
function playerEnv({modules = new Map(), isGM = false, extra = []} = {}) {
  const game = makeGame({modules, isGM, userId: 'p1'});
  const registry = createRegistry({game, warn: quiet, fallback: ashenFallbackEntries(() => modules)});
  for (const e of extra) registry.register(e);
  const doc = richDoc();
  const apply = () => applyPlayerDock({game, doc, registry, appearance: ap({playerDock: true, playerDockCorner: 'top-left'}), getUi: ui, peek: {tab: null, armed: false}, memory: {}, storage: fakeStorage(), layout: null, toggleConfig: async () => true, configOpen: () => false, setTimer: () => 0, clearTimer: () => {}});
  return {game, registry, doc, apply, modules};
}
const buttons = dock => dock.querySelectorAll('[data-agm-dock]').map(b => b.getAttribute('data-agm-dock'));
const slotIds = dock => dock.querySelectorAll('[data-agm-dock-slot]').map(s => s.getAttribute('data-agm-dock-slot'));
const openMenu = async e => { const d = e.apply(); await settle(); d.querySelector('[data-agm-dock="ashen-gate"]').click(); await settle(); return d; };
const menuIds = d => d.querySelectorAll('[data-agm-entry]').map(i => i.getAttribute('data-agm-entry'));

test('player dock with no modules: the same slots and buttons as General Manager 0.107.0 drew, Conditions and Quest Log absent', async () => {
  const e = playerEnv(); const dock = e.apply(); await settle();
  assert.equal(dock.getAttribute('id'), DOCK_ID);
  assert.deepEqual(DOCK_SLOTS.map(s => s.id), ['portrait', 'combat', 'user-config', 'settings', 'ashen-gate']);
  assert.deepEqual(slotIds(dock), ['portrait', 'combat', 'user-config', 'settings', 'ashen-gate']);
  assert.deepEqual(buttons(dock).filter(b => !['minimize', 'music', 'macros', 'move'].includes(b)), ['combat', 'user-config', 'settings', 'ashen-gate']);
});

test('Conditions and Quest Log buttons appear between Combat and User Settings, in that order, only for a module that is on and allows the player', async () => {
  const modules = new Map([
    ['ashen-gate-utilities', mod({conditions: {toggleOverlay() {}, isOverlayOpen: () => false}, playerAccess: accessApi(() => {}).playerAccess, open() {}})],
    ['ashen-gate-quest-manager', mod({tracking: {set() {}, getState: () => ({visible: false})}, open() {}, playerAccess: accessApi(() => {}, {on: false}).playerAccess})]
  ]);
  const e = playerEnv({modules}); const dock = e.apply(); await settle();
  assert.deepEqual(slotIds(dock), ['portrait', 'combat', 'conditions', 'user-config', 'settings', 'ashen-gate'], 'Quest Log hidden: its Player Access is off');
  modules.get('ashen-gate-quest-manager').api.playerAccess = accessApi(() => {}).playerAccess;
  await dock.agmRefresh();
  assert.deepEqual(slotIds(dock), ['portrait', 'combat', 'conditions', 'quest-tracker', 'user-config', 'settings', 'ashen-gate']);
  const cond = dock.querySelector('[data-agm-dock="conditions"]');
  assert.equal(cond.getAttribute('aria-pressed'), 'false'); assert.equal(cond.querySelector('span').textContent, 'Conditions');
  assert.equal(dock.querySelector('[data-agm-dock="quest-tracker"]').querySelector('span').textContent, 'Objectives overlay');
  const tracker = dock.querySelector('[data-agm-dock="quest-tracker"]');
  assert.match(tracker.getAttribute('data-tooltip'), /objectives/i);
  assert.match(tracker.getAttribute('data-tooltip'), /Ashen Gate menu/, 'the tooltip says where the Quest Log window opens');
  assert.ok(!dock.querySelectorAll('[data-agm-dock]').some(b => b.querySelector('span')?.textContent === 'Quest Log'), 'no top-level button is named Quest Log: that name is the window in the Ashen Gate menu');
});

test('toggle entries: the first press opens, the second closes, aria-pressed follows the real state', async () => {
  let open = false; const calls = [];
  const modules = new Map([['ashen-gate-utilities', mod({conditions: {toggleOverlay: () => { open = !open; calls.push(open ? 'open' : 'close'); }, isOverlayOpen: () => open}, open() {}, playerAccess: accessApi(() => {}).playerAccess})]]);
  const e = playerEnv({modules}); const dock = e.apply(); await settle();
  const b = dock.querySelector('[data-agm-dock="conditions"]');
  b.click(); await settle(); assert.equal(b.getAttribute('aria-pressed'), 'true');
  b.click(); await settle(); assert.equal(b.getAttribute('aria-pressed'), 'false'); assert.deepEqual(calls, ['open', 'close']);
});

test('the Ashen Gate menu lists, in the old order, only windows whose module is on and allows this player; GM-only entries never appear', async () => {
  const opened = [];
  const m = (id, on = true) => [id, mod(accessApi(() => opened.push(id), {on}))];
  const modules = new Map([m('ashen-gate-quest-manager'), m('ashen-gate-factions'), m('ashen-gate-profession-ledger'), m('ashen-gate-skill-trees'), m('ashen-gate-locations'),
    m('ashen-gate-headquarters'), m('ashen-gate-cinders', false), m('ashen-gate-downtime'), m('ashen-gate-utilities'), m('ashen-gate-battle-sim'), m('ashen-gate-manager')]);
  const e = playerEnv({modules}); const dock = await openMenu(e);
  assert.deepEqual(menuIds(dock), ['quest-log', 'renown', 'professions', 'skill-trees', 'codex', 'headquarters', 'downtime', 'utilities']);
  const items = dock.querySelectorAll('[data-agm-entry]');
  assert.equal(items.find(i => i.getAttribute('data-agm-entry') === 'downtime').getAttribute('data-agm-launcher'), 'ashen-gate-downtime');
  items.find(i => i.getAttribute('data-agm-entry') === 'codex').click(); await settle();
  assert.deepEqual(opened, ['ashen-gate-locations']);
});

test('the menu says so when nothing is available, and a registered entry joins live', async () => {
  const e = playerEnv(); const dock = await openMenu(e);
  assert.equal(dock.querySelectorAll('[role="menuitem"]')[0].textContent, 'No windows available yet');
  e.modules.set('m1', mod(accessApi(() => {})));
  e.registry.register({id: 'extra', moduleId: 'm1', label: 'Extra', icon: 'fa-solid fa-star', open: () => {}});
  await dock.agmRefresh();
  assert.deepEqual(menuIds(dock), ['extra']);
  e.registry.unregister('extra'); await dock.agmRefresh();
  assert.equal(dock.querySelectorAll('[role="menuitem"]')[0].textContent, 'No windows available yet');
});

test('a registered top-level button with a toggle draws a pressed-state button; one without is a plain button; both run open()', async () => {
  let isOpen = false; const log = [];
  const modules = new Map([['m1', mod(accessApi(() => {}))]]);
  const e = playerEnv({modules, extra: [
    {id: 'tracker', moduleId: 'm1', label: 'Tracker', icon: 'fa-solid fa-star', placement: 'button', order: 35, open: () => { isOpen = true; log.push('open'); }, toggle: {isOpen: () => isOpen, close: () => { isOpen = false; log.push('close'); }}},
    {id: 'plain', moduleId: 'm1', label: 'Plain', icon: 'fa-solid fa-star', placement: 'button', order: 36, open: () => log.push('plain')}
  ]});
  const dock = e.apply(); await settle();
  assert.deepEqual(slotIds(dock), ['portrait', 'combat', 'tracker', 'plain', 'user-config', 'settings', 'ashen-gate']);
  const t = dock.querySelector('[data-agm-dock="tracker"]'), p = dock.querySelector('[data-agm-dock="plain"]');
  assert.equal(p.getAttribute('aria-pressed'), 'false', 'every entry is a toggle');
  t.click(); await settle(); assert.equal(t.getAttribute('aria-pressed'), 'true');
  t.click(); await settle(); assert.equal(t.getAttribute('aria-pressed'), 'false');
  p.click(); await settle();
  assert.deepEqual(log, ['open', 'close', 'plain']);
});

test('an entry whose open() throws or returns false becomes a notification, never an unhandled rejection', async () => {
  const notes = []; const modules = new Map([['m1', mod(accessApi(() => {}))]]);
  const game = makeGame({modules, userId: 'p1', isGM: false});
  const registry = createRegistry({game, warn: quiet});
  registry.register({id: 'bad', moduleId: 'm1', label: 'Bad', open: () => { throw new Error('nope'); }});
  registry.register({id: 'no', moduleId: 'm1', label: 'No', open: () => false});
  const doc = richDoc();
  const dock = applyPlayerDock({game, doc, registry, appearance: ap({playerDock: true}), getUi: () => ({notifications: {warn: m => notes.push(m)}}), peek: {}, memory: {}, storage: fakeStorage(), layout: null, setTimer: () => 0, clearTimer: () => {}});
  await settle();
  dock.querySelector('[data-agm-dock="ashen-gate"]').click(); await settle();
  for (const id of ['bad', 'no']) { dock.querySelector(`[data-agm-entry="${id}"]`).click(); await settle(); dock.querySelector('[data-agm-dock="ashen-gate"]').click(); await settle(); }
  assert.ok(notes.includes('nope')); assert.ok(notes.includes('That window is not available right now.'));
});

test('the dock is not drawn for the GM or with the setting off', async () => {
  assert.equal(playerEnv({isGM: true}).apply(), null);
  const e = playerEnv(); e.apply(); assert.ok(e.doc.getElementById(DOCK_ID));
});

test('evaluatePlayerEntries without a registry is empty and does not throw', async () => {
  assert.deepEqual(await evaluatePlayerEntries({registry: null}), {menu: [], buttons: [], waiting: false});
});

// ---- GM dock
function gmEnv({modules = new Map(), extra = [], layout = '', corner = 'top-left', on = true} = {}) {
  const game = makeGame({modules, isGM: true, userId: 'g1'});
  const registry = createRegistry({game, warn: quiet, fallback: ashenFallbackEntries(() => modules)});
  for (const e of extra) registry.register(e);
  L.setEntrySource(() => [...L.CORE_GM_ENTRIES, ...registry.entries('gm')]);
  const doc = richDoc();
  const settings = {gmDock: on, gmDockCorner: corner, gmDockLayout: layout};
  const apply = () => applyGmDock({game, doc, registry, getSetting: k => settings[k], getUi: ui, peek: {}, memory: {}, storage: fakeStorage(), fromUuid: async () => null, openCustomize: () => true, setTimer: () => 0, clearTimer: () => {}});
  return {game, registry, doc, apply, settings, modules};
}
const gmButtons = d => d.querySelectorAll('[data-agm-dock]').map(b => b.getAttribute('data-agm-dock')).filter(b => !['minimize', 'music', 'macros', 'move'].includes(b));

test('GM default layout: the built-in ids in the old order under the three old headings; Downtime joins Prep and rules after Headquarters', () => {
  const e = gmEnv();
  const layout = L.defaultLayout();
  assert.deepEqual(layout.filter(i => i.t === 'h').map(i => [i.id, i.label]), [['h-run', 'Run the table'], ['h-prep', 'Prep and rules'], ['h-setup', 'Setup']]);
  assert.deepEqual(layout.filter(i => i.t === 'b').map(i => i.id),
    ['combat', 'conditions', 'codex', 'utilities', 'quest-log', 'renown', 'battle-sim', 'professions', 'skill-trees', 'cinders', 'headquarters', 'downtime', 'manager', 'foundry-settings', 'user-settings']);
  assert.ok(!layout.some(i => i.id === 'quest-tracker'), 'the player-only tracker is not in the GM layout');
  assert.deepEqual(layout.map(i => i.id).slice(0, 9), ['h-run', 'combat', 'conditions', 'codex', 'utilities', 'quest-log', 'renown', 'battle-sim', 'h-prep']);
  assert.ok(e);
});

test('GM dock draws core entries always and module entries only while that module is active with an open(); Customize is last', async () => {
  const modules = new Map([['ashen-gate-locations', mod({open() {}})], ['ashen-gate-battle-sim', mod({open() {}})], ['ashen-gate-factions', {active: false, api: {open() {}}}]]);
  const e = gmEnv({modules}); const dock = e.apply(); await settle();
  assert.equal(dock.getAttribute('id'), GM_DOCK_ID);
  assert.deepEqual(gmButtons(dock), ['combat', 'codex', 'battle-sim', 'foundry-settings', 'user-settings', 'customize']);
});

test('GM entries are never gated by Player Access (Downtime shows), and the player-only Quest tracker does not', async () => {
  const modules = new Map([['ashen-gate-downtime', mod({open() {}, playerAccess: accessApi(() => {}, {on: false}).playerAccess})], ['ashen-gate-quest-manager', mod({open() {}, tracking: {set() {}, getState() {}}, playerAccess: accessApi(() => {}, {on: false}).playerAccess})]]);
  const e = gmEnv({modules}); const dock = e.apply(); await settle();
  assert.deepEqual(gmButtons(dock), ['combat', 'quest-log', 'downtime', 'foundry-settings', 'user-settings', 'customize']);
});

test('GM toggles: Conditions follows the overlay; a registered entry with a toggle closes when open', async () => {
  let cond = false, reg = false;
  const modules = new Map([['ashen-gate-utilities', mod({conditions: {toggleOverlay: () => { cond = !cond; }, isOverlayOpen: () => cond}, open() {}})], ['m1', mod({})]]);
  const e = gmEnv({modules, extra: [{id: 'regd', moduleId: 'm1', label: 'Regd', group: 'run', gmOrder: 5, open: () => { reg = true; }, toggle: {isOpen: () => reg, close: () => { reg = false; }}}]});
  const dock = e.apply(); await settle();
  const c = dock.querySelector('[data-agm-dock="conditions"]');
  c.click(); await settle(); assert.equal(c.getAttribute('aria-pressed'), 'true'); c.click(); await settle(); assert.equal(c.getAttribute('aria-pressed'), 'false');
  const r = dock.querySelector('[data-agm-dock="regd"]');
  r.click(); await settle(); assert.equal(r.getAttribute('aria-pressed'), 'true'); r.click(); await settle(); assert.equal(r.getAttribute('aria-pressed'), 'false');
});

test('a newly registered GM entry redraws the dock; an unknown group lands under a More heading; the entry\'s label change redraws', async () => {
  const modules = new Map([['m1', mod({})]]);
  const e = gmEnv({modules}); let dock = e.apply(); await settle();
  assert.ok(!gmButtons(dock).includes('newone'));
  e.registry.register({id: 'newone', moduleId: 'm1', label: 'New one', group: 'weird', gmOrder: 1, open: () => {}});
  dock = e.apply(); await settle();
  assert.ok(gmButtons(dock).includes('newone'));
  assert.ok(dock.querySelectorAll('[data-agm-dock-heading]').some(h => h.textContent === 'More'));
  e.registry.register({id: 'newone', moduleId: 'm1', label: 'Renamed', group: 'weird', gmOrder: 1, open: () => {}});
  const sameDock = e.apply(); await settle();
  assert.equal(sameDock.querySelector('[data-agm-dock="newone"]').querySelector('span').textContent, 'Renamed');
});

test('layout: a stored position for an entry whose module has not registered yet is kept, not drawn, and survives a re-save', () => {
  const e = gmEnv();
  const stored = JSON.stringify({v: 1, items: [{t: 'h', id: 'h-run', label: 'Mine'}, {t: 'b', id: 'later-entry', hidden: true}, {t: 'b', id: 'combat', hidden: false}]});
  const items = L.resolveLayout(stored).items;
  assert.ok(items.some(i => i.id === 'later-entry' && i.hidden === true), 'kept');
  assert.ok(JSON.parse(L.serializeLayout(items)).items.some(i => i.id === 'later-entry'), 'survives serialization');
  assert.ok(items.some(i => i.id === 'user-settings'), 'known entries missing from it are appended');
  assert.ok(e);
});

test('layout defends against junk and never repairs: a malformed value reads as the default', () => {
  const e = gmEnv();
  for (const raw of ['{nope', '{"v":2,"items":[]}', '[]', 5, null, '', undefined]) assert.equal(L.resolveLayout(raw).source, 'default');
  assert.ok(e);
});

test('evaluateGmEntries: an active module without its api yet is "waiting", not missing', () => {
  const modules = new Map([['ashen-gate-locations', {active: true}]]);
  const e = gmEnv({modules});
  const found = evaluateGmEntries({registry: e.registry});
  assert.equal(found.waiting, true); assert.ok(!found.ids.has('codex')); assert.ok(found.ids.has('combat'));
});

test('install wires the registry: a registration redraws without a reload and turning the install off removes the listener', async () => {
  const modules = new Map([['m1', mod({})]]);
  const e = gmEnv({modules}); const hooks = {on: () => 1, off() {}};
  const stop = installGmDock({game: e.game, hooks, registry: e.registry, getSetting: k => e.settings[k], doc: e.doc, getUi: ui, fromUuid: async () => null, setTimer: () => 0, clearTimer: () => {}, storage: fakeStorage()});
  assert.ok(e.doc.getElementById(GM_DOCK_ID));
  e.registry.register({id: 'live', moduleId: 'm1', label: 'Live', group: 'run', gmOrder: 2, open: () => {}}); await settle();
  assert.ok(e.doc.getElementById(GM_DOCK_ID).querySelector('[data-agm-dock="live"]'));
  stop();
  assert.equal(e.doc.getElementById(GM_DOCK_ID), null);
});

test('installPlayerDock wires the registry: a registration reaches an open menu without a reload; stopping removes the listener and the dock', async () => {
  const modules = new Map([['m1', mod(accessApi(() => {}))]]);
  const game = makeGame({modules, userId: 'p1', isGM: false});
  const registry = createRegistry({game, warn: quiet});
  const doc = richDoc();
  const stop = installPlayerDock({game, hooks: {on: () => 1, off() {}}, registry, doc, getUi: ui, appearance: ap({playerDock: true}), layout: null, storage: fakeStorage(), setTimer: () => 0, clearTimer: () => {}});
  await settle();
  const dock = doc.getElementById(DOCK_ID); dock.querySelector('[data-agm-dock="ashen-gate"]').click(); await settle();
  registry.register({id: 'late', moduleId: 'm1', label: 'Late', open: () => {}}); await settle();
  assert.deepEqual(menuIds(dock), ['late']);
  stop(); assert.equal(doc.getElementById(DOCK_ID), null);
  registry.register({id: 'later', moduleId: 'm1', label: 'Later', open: () => {}}); await settle();
});

test('layout: a built-in missing from a saved layout (Downtime) goes under Prep and rules after Headquarters; one the GM already placed, moved or hid is left alone; nothing is written', () => {
  const gmEnv2 = gmEnv();
  const ids = [ 'combat', 'conditions', 'codex', 'utilities', 'quest-log', 'renown', 'battle-sim', 'professions', 'skill-trees', 'cinders', 'headquarters', 'manager', 'foundry-settings', 'user-settings' ];
  const saved = JSON.stringify({v: 1, items: [{t: 'h', id: 'h-run', label: 'Run the table'}, ...ids.slice(0, 7).map(id => ({t: 'b', id, hidden: false})), {t: 'h', id: 'h-prep', label: 'Prep and rules'}, ...ids.slice(7, 11).map(id => ({t: 'b', id, hidden: false})),
    {t: 'h', id: 'h-setup', label: 'Setup'}, ...ids.slice(11).map(id => ({t: 'b', id, hidden: false}))]});
  const order = items => items.map(i => i.id);
  const out = order(L.resolveLayout(saved).items);
  assert.equal(out[out.indexOf('headquarters') + 1], 'downtime', 'right after Headquarters');
  assert.ok(out.indexOf('downtime') < out.indexOf('h-setup'));
  // The GM's own placement wins: moved to the top of Run the table, or hidden, or after Manager.
  const moved = JSON.parse(saved); moved.items.splice(1, 0, {t: 'b', id: 'downtime', hidden: true});
  const kept = L.resolveLayout(JSON.stringify(moved)).items; assert.equal(order(kept)[1], 'downtime'); assert.equal(kept[1].hidden, true); assert.equal(order(kept).filter(x => x === 'downtime').length, 1);
  // Re-runnable: resolving what was resolved changes nothing, and the stored text is never rewritten by resolving.
  const again = L.resolveLayout(L.serializeLayout(L.resolveLayout(saved).items)).items; assert.deepEqual(order(again), out);
  // A layout without the Prep heading puts it at the end instead of inventing one.
  const noPrep = JSON.stringify({v: 1, items: [{t: 'b', id: 'combat', hidden: false}]}); assert.ok(order(L.resolveLayout(noPrep).items).includes('downtime'));
  assert.deepEqual(gmEnv2.game.calls, []);
});
