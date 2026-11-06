// Personal appearance overrides through the controller (0.116.0): per-user storage, world defaults, precedence, GM-only writes, live preview,
// what applyTo writes on <html>, presets. Fakes for Foundry's settings; proves the rules, not the live look.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createAppearanceController, registerAppearanceSettings, USER_OVERRIDES_KEY, WORLD_OVERRIDES_KEY, SKIN_TOKEN_NAMES} from '../scripts/appearance.js';

function world() {
  const shared = new Map([['worldSkin', 'ag-default']]), users = new Map(), listeners = new Set();
  const WORLD_KEYS = new Set(['worldSkin', WORLD_OVERRIDES_KEY]);
  function session(id, isGM = false) {
    const u = {id, isGM}, store = users.get(id) ?? new Map(); users.set(id, store);
    const writes = [];
    const c = createAppearanceController({currentUser: () => u, getSetting: key => WORLD_KEYS.has(key) ? (shared.get(key) ?? '') : (store.get(key) ?? ''),
      setSetting: async (key, v) => { if (WORLD_KEYS.has(key)) { if (!isGM) throw Error('denied by Foundry'); shared.set(key, v); for (const l of listeners) l(); } else store.set(key, v); writes.push([key, v]); },
      subscribeSettings: fn => { listeners.add(fn); return () => listeners.delete(fn); }});
    return {...c, writes};
  }
  return {session, shared, users};
}
const fakeRoot = () => ({style: {values: new Map(), setProperty(k, v) { this.values.set(k, v); }, removeProperty(k) { this.values.delete(k); }}, dataset: {}});

test('by default applyTo writes only the skin tokens and no data-ag-motion/effects/contrast: today\'s look (neutral)', () => {
  const w = world();
  for (const skin of ['ag-default', 'ag-parchment', 'ag-high-contrast', 'ag-moss-plum']) {
    const root = fakeRoot(); w.session('alice', false);
    const c = createAppearanceController({currentUser: () => ({id: 'a'}), getSetting: k => k === 'worldSkin' ? skin : '', setSetting: async () => {}});
    c.applyTo(root);
    assert.deepEqual([...root.style.values.keys()].sort(), [...SKIN_TOKEN_NAMES].sort(), `${skin}: only the 14 skin tokens`);
    assert.deepEqual(Object.keys(root.dataset).sort(), ['agScheme', 'agSkin'].sort());
  }
});

test('a person sets, previews, resets and clears their own values; other people are not touched', async () => {
  const w = world(), alice = w.session('alice'), bob = w.session('bob');
  await alice.setOverride('fontScale', 120);
  assert.deepEqual(alice.getOverrides(), {fontScale: 120}); assert.deepEqual(bob.getOverrides(), {});
  assert.equal(w.users.get('alice').get(USER_OVERRIDES_KEY), '{"fontScale":120}');
  const writes = alice.writes.length;
  await alice.setOverride('fontScale', 135, {persist: false});
  assert.equal(alice.writes.length, writes, 'a preview saves nothing');
  assert.equal(alice.getOverrides().fontScale, 135, 'but every window follows it');
  let seen = null; alice.subscribe(s => { seen = s; });
  await alice.setOverride('spaceScale', 80); assert.ok(seen, 'subscribers hear about it');
  await alice.resetOverride('fontScale'); assert.deepEqual(alice.getOverrides(), {spaceScale: 80});
  await alice.resetOverrides(); assert.deepEqual(alice.getOverrides(), {}); assert.equal(w.users.get('alice').get(USER_OVERRIDES_KEY), '');
});

test('bad values never throw and never get stored', async () => {
  const w = world(), a = w.session('alice');
  await a.setOverrides({fontScale: 'huge', zzz: 4, spaceScale: 1e9, accentHue: NaN, contrastBoost: 'nope', lowEffects: 'yes'});
  assert.deepEqual(a.getOverrides(), {spaceScale: 200});
  for (const bad of [null, undefined, 5, 'x', [], () => 1]) await assert.doesNotReject(() => a.setOverrides(bad));
  const garbage = createAppearanceController({currentUser: () => ({id: 'a'}), getSetting: k => k === USER_OVERRIDES_KEY ? '{not json' : '', setSetting: async () => {}});
  assert.deepEqual(garbage.getOverrides(), {}); assert.doesNotThrow(() => garbage.applyTo(fakeRoot()));
  const hostile = createAppearanceController({currentUser: () => ({id: 'a'}), getSetting: k => { if (k === USER_OVERRIDES_KEY) throw new Error('storage gone'); return ''; }, setSetting: async () => {}});
  assert.deepEqual(hostile.getOverrides(), {});
});

test('world defaults are GM only (rejected in the data layer), and a person\'s own value wins key by key', async () => {
  const w = world(), gm = w.session('gm', true), alice = w.session('alice');
  await assert.rejects(() => alice.setWorldOverrides({fontScale: 120}), /Only GMs/);
  await assert.rejects(() => alice.resetWorldOverrides(), /Only GMs/);
  assert.equal(w.shared.get(WORLD_OVERRIDES_KEY), undefined, 'nothing was written');
  await gm.setWorldOverrides({fontScale: 120, spaceScale: 80, lowEffects: true});
  assert.deepEqual(alice.getOverrides(), {}, 'the world\'s values are not the person\'s own');
  assert.deepEqual(alice.getState().effectiveOverrides, {fontScale: 120, spaceScale: 80, lowEffects: true});
  await alice.setOverride('fontScale', 110);
  assert.deepEqual(alice.getAppearanceState().overrides, {fontScale: 110, spaceScale: 80, lowEffects: true});
  const root = fakeRoot(); alice.applyTo(root);
  assert.equal(root.style.values.get('--ag-font-scale'), '1.1'); assert.equal(root.style.values.get('--ag-space-scale'), '0.8');
  assert.equal(root.dataset.agEffects, 'low');
  await alice.resetOverride('fontScale'); const again = fakeRoot(); alice.applyTo(again);
  assert.equal(again.style.values.get('--ag-font-scale'), '1.2', 'with no value of her own she gets the world\'s');
  await gm.resetWorldOverrides(); assert.deepEqual(alice.getState().effectiveOverrides, {spaceScale: undefined}.spaceScale === undefined ? {} : {});
});

test('a world default reaches every client live through the settings change path', async () => {
  const w = world(), gm = w.session('gm', true), alice = w.session('alice');
  let heard = 0; alice.subscribe(() => heard++);
  await gm.setWorldOverrides({headingScale: 130});
  assert.ok(heard >= 1, 'the shared listener re-emits on the player');
  alice.noteChange(WORLD_OVERRIDES_KEY, '{"headingScale":140}');
  assert.equal(alice.getState().worldOverrides.headingScale, 140, 'the value Foundry hands over is used before game.settings catches up');
  alice.noteChange(WORLD_OVERRIDES_KEY, undefined);
});

test('another person\'s change to their own client value is not adopted', () => {
  const w = world(), alice = w.session('alice');
  alice.noteChange(USER_OVERRIDES_KEY, '{"fontScale":150}', 'bob');
  assert.deepEqual(alice.getOverrides(), {});
  alice.noteChange(USER_OVERRIDES_KEY, '{"fontScale":150}', 'alice');
  assert.deepEqual(alice.getOverrides(), {fontScale: 150});
});

test('applyTo removes what a reset took away and sets the motion, effects and contrast attributes', async () => {
  const w = world(), a = w.session('alice'); const root = fakeRoot();
  await a.setOverrides({fontScale: 130, reduceMotion: true, lowEffects: true, contrastBoost: 'enhanced', surfaceShift: 8});
  a.applyTo(root);
  assert.equal(root.style.values.get('--ag-font-scale'), '1.3'); assert.equal(root.style.values.get('--ag-dur'), '0ms');
  assert.deepEqual([root.dataset.agMotion, root.dataset.agEffects, root.dataset.agContrast], ['reduce', 'low', 'enhanced']);
  await a.resetOverrides(); a.applyTo(root);
  assert.equal(root.style.values.has('--ag-font-scale'), false); assert.equal(root.style.values.has('--ag-dur'), false);
  assert.equal(root.dataset.agMotion, undefined); assert.equal(root.dataset.agEffects, undefined); assert.equal(root.dataset.agContrast, undefined);
  const base = fakeRoot(); a.applyTo(base);
  assert.deepEqual([...root.style.values.entries()].sort(), [...base.style.values.entries()].sort(), 'back to the skin exactly');
  assert.equal(root.style.values.get('--ag-surface'), '#17191d', 'a shifted colour went back too');
});

test('getAdjustments reports what the guard limited and the contrast readout', async () => {
  const w = world(), a = w.session('alice');
  await a.setOverrides({surfaceShift: 20});
  const adj = a.getAdjustments();
  assert.ok(adj.notes.length > 0 && adj.report.every(r => r.pass)); assert.ok(adj.effective.surfaceShift < 20);
  assert.ok(a.getAppearanceState().adjustments.length > 0, 'the public snapshot carries the reasons as sentences');
  assert.ok(a.listSliders().find(s => s.id === 'accentHue').default >= 0, 'colour defaults come from the skin showing');
});

test('presets: copy what you have, paste it back, reject junk, keep your skin if the preset names none', async () => {
  const w = world(), a = w.session('alice'), b = w.session('bob');
  await a.setUserOverride('ag-parchment'); await a.setOverrides({fontScale: 125, accentHue: 20});
  const text = a.exportPreset(); assert.ok(text.length < 300);
  const r = await b.importPreset(text);
  assert.equal(r.ok, true); assert.deepEqual(b.getOverrides(), {fontScale: 125, accentHue: 20}); assert.equal(b.getState().userOverride, 'ag-parchment');
  const peek = await w.session('carol').importPreset(text, {apply: false});
  assert.equal(peek.ok, true); assert.deepEqual(w.session('carol').getOverrides(), {}, 'apply:false saves nothing');
  const junk = await b.importPreset('hello'); assert.equal(junk.ok, false); assert.deepEqual(b.getOverrides(), {fontScale: 125, accentHue: 20}, 'a bad paste changes nothing');
  const plain = w.session('dan'); await plain.setUserOverride('ag-moss-plum'); await plain.importPreset(JSON.stringify({ag: 'appearance-preset', v: 1, values: {fontScale: 110}}));
  assert.equal(plain.getState().userOverride, 'ag-moss-plum');
  const failing = createAppearanceController({currentUser: () => ({id: 'a'}), getSetting: () => '', setSetting: async () => { throw new Error('storage full'); }});
  const res = await failing.importPreset(text); assert.equal(res.ok, false); assert.match(res.error, /could not be saved/);
});

test('the two new settings are registered: personal per device, world GM-only', () => {
  const registered = []; registerAppearanceSettings({game: {settings: {register: (n, k, v) => registered.push({k, v})}}, namespace: 'ashen-gate-manager'});
  const own = registered.find(r => r.k === USER_OVERRIDES_KEY), shared = registered.find(r => r.k === WORLD_OVERRIDES_KEY);
  assert.equal(own.v.scope, 'client'); assert.equal(own.v.config, false); assert.equal(own.v.default, '');
  assert.equal(shared.v.scope, 'world'); assert.equal(shared.v.restricted, true); assert.equal(shared.v.config, false);
});
