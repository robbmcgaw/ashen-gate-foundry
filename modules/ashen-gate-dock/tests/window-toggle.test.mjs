// Every dock entry that opens a window is a toggle. Mocked applications and hooks: logic, not the live V14 windows.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {createWindowTracker, SIGNATURE_KEY} from '../scripts/window-tracker.js';
import {activateEntry, entryIsOpen} from '../scripts/dock-core.js';
import {createRegistry} from '../scripts/registry.js';
import {ashenFallbackEntries} from '../scripts/presets/ashen-fallback.js';
import {applyGmDock} from '../scripts/gm-dock.js';
import {applyPlayerDock, DOCK_ID} from '../scripts/player-dock.js';
import {FakeDocument} from '../../../scripts/kit-tests/fake-dom.mjs';
import {makeGame, mod, accessApi, settle} from './helpers.mjs';
import * as L from '../scripts/gm-dock-layout.js';

function world() {
  const instances = new Map(), hooks = {map: new Map(), n: 0};
  hooks.on = (name, fn) => { const id = ++hooks.n; (hooks.map.get(name) ?? hooks.map.set(name, new Map()).get(name)).set(id, fn); return id; };
  hooks.off = (name, id) => hooks.map.get(name)?.delete(id);
  hooks.call = (name, ...a) => { for (const fn of [...(hooks.map.get(name)?.values() ?? [])]) fn(...a); };
  const make = (name, id) => {
    class App { static DEFAULT_OPTIONS = {id}; }
    Object.defineProperty(App, 'name', {value: name});
    const app = new App();
    app.id = id; app.hasFrame = true; app.rendered = false; app.closes = 0;
    app.render = async () => { app.rendered = true; instances.set(app.id, app); hooks.call('renderApplicationV2', app); return app; };
    app.close = async () => { app.closes++; app.rendered = false; instances.delete(app.id); hooks.call('closeApplicationV2', app); };
    return app;
  };
  const tracker = (opts = {}) => createWindowTracker({getInstances: () => [...instances.values()], hooks, storage: fakeStorage(), sleep: async () => {}, ...opts});
  return {instances, hooks, make, tracker};
}
const entry = (id, open) => ({id, moduleId: 'm', label: id, open});

test('second click closes the window the first click opened', async () => {
  const w = world(), t = w.tracker(); const app = w.make('CodexApp', 'codex');
  const e = entry('codex', () => app.render());
  assert.equal(await t.toggle(e), true); assert.equal(t.isOpen('codex'), true);
  await t.toggle(e); assert.equal(app.closes, 1); assert.equal(t.isOpen('codex'), false);
  await t.toggle(e); assert.equal(t.isOpen('codex'), true, 'a third click opens it again');
});

test('a fresh instance each time (non-singleton) is tracked via the instance diff; every window of one entry closes together', async () => {
  const w = world(), t = w.tracker(); const made = [];
  const e = entry('multi', async () => { for (const n of ['a', 'b']) { const app = w.make('Sheet', `s-${made.length}-${n}`); made.push(app); await app.render(); } });
  await t.toggle(e); assert.equal(t.openWindows('multi').length, 2);
  await t.toggle(e); assert.deepEqual(made.map(a => a.closes), [1, 1]); assert.equal(t.isOpen('multi'), false);
});

test('open() that returns the application, with no render hook, is tracked from the return value', async () => {
  const w = world(), t = w.tracker(); const app = w.make('Quiet', 'q');
  const e = entry('q', async () => { app.rendered = true; w.instances.set('q', app); return app; });
  await t.toggle(e); assert.equal(t.isOpen('q'), true); await t.toggle(e); assert.equal(app.closes, 1);
});

test('async open(): the pressed state waits for the window, not the call', async () => {
  const w = world(), t = w.tracker(); const app = w.make('Slow', 'slow'); let release;
  const gate = new Promise(r => { release = r; });
  const e = entry('slow', async () => { await gate; await app.render(); });
  const p = t.toggle(e); assert.equal(t.isOpen('slow'), false); release(); await p; assert.equal(t.isOpen('slow'), true);
});

test('a window closed with its own X un-presses the button and the next click opens it again', async () => {
  const w = world(), t = w.tracker(); const app = w.make('Codex', 'codex'); let changes = 0; t.onChange(() => changes++);
  const e = entry('codex', () => app.render());
  await t.toggle(e); const before = changes;
  await app.close(); assert.equal(t.isOpen('codex'), false); assert.ok(changes > before, 'listeners were told');
  await t.toggle(e); assert.equal(t.isOpen('codex'), true); assert.equal(app.closes, 1, 'the click opened, it did not close');
});

test('a singleton whose open() only re-renders: opened from elsewhere first, the first dock click closes it', async () => {
  const w = world(), t = w.tracker(); const app = w.make('Codex', 'codex');
  await app.render(); // opened from the sidebar launcher
  const e = entry('codex', () => app.render());
  await t.toggle(e);
  assert.equal(app.closes, 1, 'it was open, so the click closed it'); assert.equal(t.isOpen('codex'), false);
  await app.render(); // opened from the launcher again: the signature learned from the first click now recognises it
  assert.equal(t.isOpen('codex'), true, 'pressed reflects a window opened outside the dock once it has been learned');
  await t.toggle(e); assert.equal(app.closes, 2);
});

test('a singleton re-open while tracked is a close, not a second window', async () => {
  const w = world(), t = w.tracker(); const app = w.make('Codex', 'codex'); let opens = 0;
  const e = entry('codex', () => { opens++; return app.render(); });
  await t.toggle(e); await t.toggle(e); assert.equal(opens, 1);
});

test('a minimized window is closed by the click (not restored)', async () => {
  const w = world(), t = w.tracker(); const app = w.make('Codex', 'codex'); app.minimized = true;
  const e = entry('codex', () => app.render()); await t.toggle(e);
  app.minimized = true; await t.toggle(e); assert.equal(app.closes, 1);
});

test('rapid double click: opens, then closes, in order, without two windows', async () => {
  const w = world(), t = w.tracker(); const app = w.make('Codex', 'codex'); let opens = 0;
  const e = entry('codex', async () => { opens++; await new Promise(r => setTimeout(r, 5)); await app.render(); });
  const a = t.toggle(e), b = t.toggle(e); await Promise.all([a, b]);
  assert.equal(opens, 1); assert.equal(app.closes, 1); assert.equal(t.isOpen('codex'), false);
});

test('entries do not wait on each other, and an open() that throws or returns false leaves nothing pressed', async () => {
  const w = world(), t = w.tracker();
  const bad = entry('bad', () => { throw new Error('nope'); }), no = entry('no', () => false);
  await assert.rejects(t.toggle(bad), /nope/); assert.equal(t.isOpen('bad'), false);
  assert.equal(await t.toggle(no), false); assert.equal(t.isOpen('no'), false);
  const app = w.make('Ok', 'ok'); await t.toggle(entry('ok', () => app.render())); assert.equal(t.isOpen('ok'), true, 'a failed neighbour did not block it');
  await assert.rejects(t.toggle(bad), /nope/, 'and a failure did not wedge its own queue');
});

test('unrelated windows that render at the same time are not attributed; frameless apps and the Dock\'s own window are ignored', async () => {
  const w = world(), t = w.tracker(); const mine = w.make('Mine', 'mine'), other = w.make('Other', 'other'), bar = w.make('Bar', 'bar'), setup = w.make('Setup', 'agm-dock-setup');
  bar.hasFrame = false;
  await t.toggle(entry('mine', async () => { await mine.render(); await bar.render(); await setup.render(); }));
  assert.deepEqual(t.openWindows('mine'), [mine]);
  await other.render(); assert.equal(t.isOpen('mine'), true); await t.toggle(entry('mine', () => mine.render())); assert.equal(other.closes, 0);
});

test('the learned signature is kept in this browser only and survives a reload; corrupt stored data is ignored', async () => {
  const w = world(), storage = fakeStorage(); const t = w.tracker({storage}); const app = w.make('Codex', 'codex');
  await t.toggle(entry('codex', () => app.render()));
  assert.deepEqual(JSON.parse(storage.getItem(SIGNATURE_KEY)).codex, ['Codex|codex']);
  const again = w.tracker({storage}); assert.equal(again.isOpen('codex'), true);
  storage.setItem(SIGNATURE_KEY, '{broken'); assert.equal(w.tracker({storage}).isOpen('codex'), false);
});

test('activateEntry prefers the entry\'s own toggle; without a tracker it just opens; entryIsOpen follows the same order', async () => {
  const w = world(), t = w.tracker(); const log = []; let open = false;
  const own = {id: 'own', open: () => { open = true; log.push('open'); }, toggle: {isOpen: () => open, close: () => { open = false; log.push('close'); }}};
  await activateEntry(own, t); assert.equal(await entryIsOpen(own, t), true); await activateEntry(own, t);
  assert.deepEqual(log, ['open', 'close']); assert.equal(await entryIsOpen(own, t), false);
  const plain = {id: 'plain', open: () => log.push('plain')};
  await activateEntry(plain, null); await activateEntry(plain, null); assert.equal(log.filter(x => x === 'plain').length, 2);
  assert.equal(await entryIsOpen(plain, null), false); assert.equal(await entryIsOpen(null, t), false);
});

// ---- on the docks: pressed state, second click, focus
function richDoc() {
  const doc = new FakeDocument(); doc.body.classList = {add() {}, remove() {}, toggle: () => false, contains: () => false};
  doc.documentElement = {style: {setProperty() {}, removeProperty() {}}}; doc.querySelector = s => doc.body.querySelector(s); doc.querySelectorAll = s => doc.body.querySelectorAll(s);
  return doc;
}
test('GM dock: Codex opens on the first click and closes on the second, aria-pressed follows, focus stays on the button, closing with X un-presses', async () => {
  const w = world(), t = w.tracker(); const app = w.make('Codex', 'codex');
  const modules = new Map([['ashen-gate-locations', mod({open: () => app.render()})]]);
  const game = makeGame({modules, isGM: true, userId: 'g1'});
  const registry = createRegistry({game, warn() {}, fallback: ashenFallbackEntries(() => modules)});
  L.setEntrySource(() => [...L.CORE_GM_ENTRIES, ...registry.entries('gm')]);
  const doc = richDoc(); const settings = {gmDock: true, gmDockCorner: 'top-left', gmDockLayout: ''};
  const dock = applyGmDock({game, doc, registry, tracker: t, getSetting: k => settings[k], getUi: () => ({notifications: {warn() {}}}), peek: {}, memory: {}, storage: fakeStorage(), fromUuid: async () => null, setTimer: () => 0, clearTimer: () => {}});
  t.onChange(() => dock.agmSyncPressed());
  await settle();
  const b = dock.querySelector('[data-agm-dock="codex"]');
  assert.equal(b.getAttribute('aria-pressed'), 'false');
  b.focus(); b.click(); await settle();
  assert.equal(b.getAttribute('aria-pressed'), 'true'); assert.equal(doc.activeElement, b);
  b.click(); await settle();
  assert.equal(app.closes, 1); assert.equal(b.getAttribute('aria-pressed'), 'false'); assert.equal(doc.activeElement, b);
  b.click(); await settle(); await app.close(); await settle();
  assert.equal(b.getAttribute('aria-pressed'), 'false', 'closed with its own X');
});

test('the same fallback entry and a registered entry behave identically; a registered entry\'s own toggle wins', async () => {
  const w = world(), t = w.tracker(); const a = w.make('Reg', 'reg'); let ownOpen = false; const log = [];
  const modules = new Map([['m1', mod(accessApi(() => {}))]]);
  const game = makeGame({modules, isGM: true});
  const registry = createRegistry({game, warn() {}});
  registry.register({id: 'reg', moduleId: 'm1', label: 'Reg', open: () => a.render()});
  registry.register({id: 'own', moduleId: 'm1', label: 'Own', open: () => { ownOpen = true; log.push('o'); }, toggle: {isOpen: () => ownOpen, close: () => { ownOpen = false; log.push('c'); }}});
  await activateEntry(registry.byId('reg'), t); assert.equal(t.isOpen('reg'), true); await activateEntry(registry.byId('reg'), t); assert.equal(a.closes, 1);
  await activateEntry(registry.byId('own'), t); await activateEntry(registry.byId('own'), t); assert.deepEqual(log, ['o', 'c']);
});

test('player dock: a menu item is a checkbox, checked while its window is open, and the second pick closes the window', async () => {
  const w = world(), t = w.tracker(); const app = w.make('Codex', 'codex');
  const modules = new Map([['ashen-gate-locations', mod({open: () => app.render(), playerAccess: accessApi(() => {}).playerAccess})]]);
  const game = makeGame({modules, isGM: false, userId: 'p1'});
  const registry = createRegistry({game, warn() {}, fallback: ashenFallbackEntries(() => modules)});
  const doc = richDoc();
  const dock = applyPlayerDock({game, doc, registry, tracker: t, appearance: {getState: () => ({playerDock: true}), subscribe: () => () => {}}, getUi: () => ({notifications: {warn() {}}}), peek: {}, memory: {}, storage: fakeStorage(), layout: null, setTimer: () => 0, clearTimer: () => {}});
  await settle();
  const menuButton = dock.querySelector('[data-agm-dock="ashen-gate"]');
  menuButton.click(); await settle();
  let item = dock.querySelector('[data-agm-entry="codex"]');
  assert.equal(item.getAttribute('role'), 'menuitemcheckbox'); assert.equal(item.getAttribute('aria-checked'), 'false');
  item.click(); await settle(); assert.equal(t.isOpen('codex'), true);
  menuButton.click(); await settle(); item = dock.querySelector('[data-agm-entry="codex"]'); assert.equal(item.getAttribute('aria-checked'), 'true');
  item.click(); await settle(); assert.equal(app.closes, 1); assert.equal(t.isOpen('codex'), false);
  assert.ok(doc.getElementById(DOCK_ID));
});

// A window whose class name and id differ (like Renown's Dashboard / ashen-gate-factions-window), registered in the instance map while it is still RENDERING.
function slowWindow(w, {staticId = true} = {}) {
  class Dashboard { static DEFAULT_OPTIONS = staticId ? {id: 'ag-factions-window'} : {}; }
  const app = new Dashboard();
  app.id = 'ag-factions-window'; app.hasFrame = true; app.rendered = false; app.state = 0; app.closes = 0;
  app.render = async () => {
    await new Promise(r => setTimeout(r, 2)); // slower than the settle wait
    app.state = 1; w.instances.set(app.id, app); // Foundry registers the instance before the element is inserted
    await Promise.resolve(); await Promise.resolve();
    app.state = 2; app.rendered = true; w.hooks.call('renderDashboard', app); w.hooks.call('renderApplicationV2', app);
    return app;
  };
  app.close = async () => { app.closes++; app.state = -1; app.rendered = false; w.instances.delete(app.id); w.hooks.call('closeApplicationV2', app); };
  return app;
}

for (const staticId of [true, false]) {
  test(`GM dock and player menu agree on a window whose id and class differ (${staticId ? 'static' : 'instance'} id), also while it is still rendering`, async () => {
    const w = world(), t = w.tracker(); const app = slowWindow(w, {staticId});
    let later = null; const startRender = () => { later = app.render(); return app; }; // like Renown's openDashboard: render() is started, not awaited
    const modules = new Map([['ashen-gate-factions', mod({open: startRender, playerAccess: accessApi(() => {}).playerAccess})]]);
    const gm = makeGame({modules, isGM: true, userId: 'g1'});
    const registry = createRegistry({game: gm, warn() {}});
    registry.register({id: 'renown', moduleId: 'ashen-gate-factions', label: 'Renown', audience: 'both', open: async () => { startRender(); return true; }});
    L.setEntrySource(() => [...L.CORE_GM_ENTRIES, ...registry.entries('gm')]);
    const doc = richDoc(); const settings = {gmDock: true, gmDockCorner: 'top-left', gmDockLayout: ''};
    const dock = applyGmDock({game: gm, doc, registry, tracker: t, getSetting: k => settings[k], getUi: () => ({notifications: {warn() {}}}), peek: {}, memory: {}, storage: fakeStorage(), fromUuid: async () => null, setTimer: () => 0, clearTimer: () => {}});
    t.onChange(() => dock.agmSyncPressed());
    await settle();
    const b = dock.querySelector('[data-agm-dock="renown"]');
    assert.equal(b.getAttribute('aria-pressed'), 'false');
    b.click(); await settle(); await later; await settle();
    assert.equal(app.rendered, true);
    assert.equal(b.getAttribute('aria-pressed'), 'true', 'GM dock shows pressed while the window is open');
    assert.equal(t.isOpen('renown'), true);

    // the player menu, same registry and tracker, reads the same state
    const pg = makeGame({modules, isGM: false, userId: 'p1'});
    const pdoc = richDoc();
    const pdock = applyPlayerDock({game: pg, doc: pdoc, registry, tracker: t, appearance: {getState: () => ({playerDock: true}), subscribe: () => () => {}}, getUi: () => ({notifications: {warn() {}}}), peek: {}, memory: {}, storage: fakeStorage(), layout: null, setTimer: () => 0, clearTimer: () => {}});
    await settle();
    pdock.querySelector('[data-agm-dock="ashen-gate"]').click(); await settle();
    assert.equal(pdock.querySelector('[data-agm-entry="renown"]').getAttribute('aria-checked'), 'true', 'player menu agrees');

    app.close(); await settle();
    assert.equal(b.getAttribute('aria-pressed'), 'false', 'closed with its own X');
  });
}

test('a window that finishes rendering after the click was handled, with no hook reaching the tracker, is still shown pressed (slow re-read)', async () => {
  const w = world(), t = w.tracker({pollMs: 0}); const seen = []; t.onChange(() => seen.push(t.isOpen('late')));
  class Late {} const app = new Late(); app.id = 'late-window'; app.hasFrame = true; app.rendered = false; app.close = async () => {};
  const e = entry('late', async () => { w.instances.set(app.id, app); return app; });
  await t.toggle(e); app.rendered = true; // no hook fired
  t.poll(); assert.equal(t.isOpen('late'), true); assert.equal(seen.at(-1), true);
});

// Dock 0.2.13: a foreign window (Monk's Token Bar stand-in) must never be read as, or closed for, Manager / Headquarters.
const launcher = (id, app) => ({id, moduleId: `ashen-gate-${id}`, label: id, open: async () => { await app.render(); return true; }});
async function foreignWorld(storage) {
  const w = world(), bar = w.make('TokenBar', 'tokenbar'); await bar.render(); // open before anything
  const t = w.tracker({storage});
  return {w, bar, t, manager: w.make('ManagerApp', 'ag-manager'), hq: w.make('HqApp', 'ag-hq')};
}

test('foreign window present at load: Manager and Headquarters read as closed; first click opens, never closes the foreign window; second closes', async () => {
  const {bar, t, manager, hq} = await foreignWorld(fakeStorage());
  const tracker = t;
  for (const [id, app] of [['manager', manager], ['headquarters', hq]]) {
    const e = launcher(id, app);
    assert.equal(await entryIsOpen(e, tracker), false, `${id} reads closed at load`);
    assert.equal(await activateEntry(e, tracker), true);
    assert.equal(bar.closes, 0, `${id}: first click leaves the foreign window alone`);
    assert.equal(app.rendered, true, `${id} opened`); assert.equal(await entryIsOpen(e, tracker), true);
    await activateEntry(e, tracker);
    assert.equal(app.closes, 1, `${id}: second click closes it`); assert.equal(bar.closes, 0); assert.equal(bar.rendered, true);
  }
});

test('a foreign window that re-renders while open() runs is not learned: after a reload Manager still reads closed and the click does not close it', async () => {
  const storage = fakeStorage(); const {w, bar, t, manager} = await foreignWorld(storage);
  const e = {id: 'manager', moduleId: 'ashen-gate-manager', label: 'Manager', open: async () => { await bar.render(); await manager.render(); return true; }};
  await t.toggle(e);                         // Token Bar refreshes itself during Manager's open()
  t.dispose();
  const reloaded = w.tracker({storage});     // "reload" with the same stored signatures
  assert.equal(reloaded.isOpen('manager'), true, 'Manager itself (still open) is recognised');
  await manager.close();
  assert.equal(reloaded.isOpen('manager'), false, 'with Manager closed, the open Token Bar is not mistaken for it');
  assert.equal(await reloaded.toggle(e), true); assert.equal(bar.closes, 0);
});

test('signatures stored by 0.2.12 and earlier (possibly a foreign window) are ignored; a window with no id is never matched by class name', async () => {
  const w = world(), bar = w.make('TokenBar', 'tokenbar'); await bar.render();
  const storage = fakeStorage(); storage.setItem('ashen-gate-dock.windowSignatures', JSON.stringify({manager: ['TokenBar|tokenbar']}));
  assert.equal(w.tracker({storage}).isOpen('manager'), false);
  const bare = w.make('Plain', ''); bare.constructor.DEFAULT_OPTIONS = {}; bare.id = 'Plain-3';
  const {signatureOf} = await import('../scripts/window-tracker.js'); assert.equal(signatureOf(bare), null);
});
