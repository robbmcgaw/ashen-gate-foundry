// Battle Sim 0.9.2: the Battle Ledger look is declared to General Manager's Module looks (ag-appearance/1) and exposed as api.appearanceLook.
// Mocked, logic only: proves the handle and the manifest, not the live Manager window.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createAppearanceLook, LOOK_CONTRACT, USE_DEFAULT_SETTING} from '../scripts/skin.mjs';
import {createApi} from '../scripts/api.mjs';
import {MODULE_ID, VERSION} from '../scripts/constants.mjs';
import {ownLookProblems} from '../../../scripts/appearance-rules.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const manifest = JSON.parse(read('../module.json'));
const world = (useDefault = false, managerSkin = '') => {
  const store = new Map([[USE_DEFAULT_SETTING, useDefault]]);
  const game = {settings: {get: (m, k) => { assert.equal(m, MODULE_ID); return store.get(k); }, set: async (m, k, v) => { assert.equal(m, MODULE_ID); store.set(k, v); }}};
  const document = {documentElement: {dataset: managerSkin ? {agSkin: managerSkin} : {}}};
  return {game, document, store};
};

test('version is 0.x only and the download URL agrees', () => {
  assert.equal(VERSION, MODULE_VERSION); assert.equal(manifest.version, VERSION); assert.match(manifest.version, /^0\./);
  assert.ok(manifest.download.endsWith(`/ashen-gate-battle-sim-v${VERSION}/ashen-gate-battle-sim.zip`));
  assert.match(read('../CHANGELOG.md'), /^## \d+\.\d+\.\d+ /);
});
test('module.json declares the look and the repo lint accepts it with this README', () => {
  const look = manifest.flags['ashen-gate'].appearance;
  assert.equal(look.contract, 'ag-appearance/1');
  assert.deepEqual(Object.keys(look.ownLook).sort(), ['description', 'id', 'label']);
  assert.deepEqual(ownLookProblems(manifest, read('../README.md')), []);
});
test('wants() is the choice and isOn() is whether it shows (Manager yields)', () => {
  let w = world(false); let look = createAppearanceLook(w);
  assert.equal(look.contract, 'ag-appearance-look/1'); assert.equal(LOOK_CONTRACT, look.contract);
  assert.deepEqual([look.wants(), look.isOn()], [true, true]);
  w = world(true); look = createAppearanceLook(w); assert.deepEqual([look.wants(), look.isOn()], [false, false]);
  w = world(false, 'ag-default'); look = createAppearanceLook(w); assert.deepEqual([look.wants(), look.isOn()], [true, true]);
  w = world(false, 'ag-hairline'); look = createAppearanceLook(w); assert.deepEqual([look.wants(), look.isOn()], [true, false]);
});
test('setOn writes the per-device setting the other way round, and tells an open window', async () => {
  const w = world(false); let calls = 0;
  const look = createAppearanceLook({...w, onChange: () => { calls++; }});
  await look.setOn(false); assert.equal(w.store.get(USE_DEFAULT_SETTING), true); assert.equal(look.wants(), false);
  await look.setOn(true); assert.equal(w.store.get(USE_DEFAULT_SETTING), false); assert.equal(look.wants(), true);
  assert.equal(calls, 2);
});
test('a failing refresh never fails the switch; a failing setting write is reported to the caller', async () => {
  const w = world(false); const warn = console.warn; console.warn = () => {};
  try {
    await createAppearanceLook({...w, onChange: () => { throw new Error('x'); }}).setOn(false);
    assert.equal(w.store.get(USE_DEFAULT_SETTING), true);
  } finally { console.warn = warn; }
  const bad = {settings: {get: () => false, set: async () => { throw new Error('denied'); }}};
  await assert.rejects(createAppearanceLook({game: bad, document: {documentElement: {dataset: {}}}}).setOn(false), /denied/);
});
test('works with no Manager and no document at all; unreadable settings mean the look is wanted', () => {
  const look = createAppearanceLook({game: {settings: {get: () => { throw new Error('no setting'); }}}, document: undefined});
  assert.deepEqual([look.wants(), look.isOn()], [true, true]);
});
test('the API carries the handle ungated; the other functions stay GM-only', () => {
  const handle = createAppearanceLook(world());
  const api = createApi({open() {}, appearanceLook: handle});
  assert.equal(api.appearanceLook, handle);
  assert.equal(typeof api.appearanceLook.isOn, 'function'); assert.equal(typeof api.appearanceLook.wants, 'function'); assert.equal(typeof api.appearanceLook.setOn, 'function');
  assert.throws(() => api.checkRoster([]), /Only the GM|GM/);
});
test('main wires the handle into the API and an open window refreshes its look', () => {
  assert.match(read('../scripts/main.mjs'), /createApi\(\{open, appearanceLook: createAppearanceLook\(/);
  assert.match(read('../scripts/app.mjs'), /refreshLook\(\)/);
});
