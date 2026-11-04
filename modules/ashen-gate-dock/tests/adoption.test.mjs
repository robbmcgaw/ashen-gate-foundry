// Stage 3: the modules register their own entries. These tests read the modules' own files beside the Dock (the repo layout).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createRegistry} from '../scripts/registry.js';
import {ashenFallbackEntries} from '../scripts/presets/ashen-fallback.js';

const modulesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const load = rel => import(pathToFileURL(path.join(modulesDir, rel)).href);
const FILES = {
  'ashen-gate-locations': 'scripts', 'ashen-gate-factions': 'scripts', 'ashen-gate-profession-ledger': 'scripts', 'ashen-gate-skill-trees': 'scripts',
  'ashen-gate-headquarters': 'js', 'ashen-gate-cinders': 'scripts', 'ashen-gate-battle-sim': 'scripts', 'ashen-gate-manager': 'scripts',
  'ashen-gate-utilities': 'scripts', 'ashen-gate-quest-manager': 'scripts',
};
// Entries a module registers that the Dock's fallback table deliberately does not carry (Manager 0.111.0 Appearance: it appears only when Manager registers it).
const REGISTERED_ONLY = ['appearance'];
const FIELDS = ['id', 'moduleId', 'label', 'icon', 'tooltip', 'group', 'placement', 'audience', 'gating', 'order', 'gmOrder'];
const pick = e => Object.fromEntries(FIELDS.map(k => [k, e[k]]));

async function allRegistered() {
  const out = [];
  for (const [mod, dir] of Object.entries(FILES)) out.push(...(await load(`${mod}/${dir}/dock-entries.mjs`)).DOCK_ENTRIES);
  const {dockEntry} = await load('ashen-gate-downtime/scripts/dock-entry.mjs');
  out.push(dockEntry({open() {}}));
  return out;
}

test('every registered module id matches a fallback id, and every fallback id has a module that registers it', async () => {
  const fallback = ashenFallbackEntries(() => new Map());
  const registered = await allRegistered();
  const fbIds = fallback.map(e => e.id).sort();
  assert.deepEqual(registered.map(e => e.id).filter(id => !REGISTERED_ONLY.includes(id)).sort(), fbIds);
  assert.equal(new Set(registered.map(e => e.id)).size, registered.length, 'no id is registered twice');
});

test('each registered entry equals its fallback entry, so the dock looks the same either way', async () => {
  const fb = new Map(ashenFallbackEntries(() => new Map()).map(e => [e.id, e]));
  const reg = createRegistry({game: {modules: new Map(), user: {isGM: true}}, warn() {}, fallback: [...fb.values()]});
  const before = new Map([...reg.resolved()].map(([id, e]) => [id, pick(e)]));
  for (const entry of await allRegistered()) reg.register(entry);
  for (const [id, e] of reg.resolved()) {
    if (REGISTERED_ONLY.includes(id)) { assert.equal(e.source, 'registered', id); continue; }
    assert.deepEqual(pick(e), before.get(id), id);
    assert.equal(e.source, 'registered', id);
  }
  assert.deepEqual(reg.entries('gm').map(e => e.id).filter(id => !REGISTERED_ONLY.includes(id)).sort(), [...before].filter(([, e]) => e.audience !== 'players').map(([id]) => id).sort());
});

test('the shared helper copies are identical in every adopting module', async () => {
  const copies = [...Object.entries(FILES)].map(([m, d]) => fs.readFileSync(path.join(modulesDir, m, d, 'ag-dock-register.mjs'), 'utf8'));
  assert.equal(new Set(copies).size, 1);
});

function hooks() {
  const on = new Map(), once = new Map();
  return {on: (n, f) => on.set(n, f), once: (n, f) => once.set(n, f), fire: (n, ...a) => { on.get(n)?.(...a); }, ready: () => once.get('ready')?.()};
}
const spyDock = (contract = 'ag-dock/1') => { const got = []; return {contract, register: e => { got.push(e.id); return e.id; }, got}; };

test('adoptDock: Dock first, module first, Dock absent, contract mismatch, a throwing register, and registering once per Dock', async () => {
  const {adoptDock} = await load('ashen-gate-utilities/scripts/ag-dock-register.mjs');
  const entries = [{id: 'a'}, {id: 'b'}];
  // Dock announces itself after the module loaded.
  let h = hooks(), dock = spyDock();
  adoptDock(entries, {hooks: h, getGame: () => ({modules: new Map()})});
  h.fire('ag-dock.ready', dock); h.ready();
  assert.deepEqual(dock.got, ['a', 'b']);
  // Dock already up at the module's ready.
  h = hooks(); dock = spyDock();
  adoptDock(() => entries, {hooks: h, getGame: () => ({modules: new Map([['ashen-gate-dock', {active: true, api: dock}]])})});
  h.ready(); h.fire('ag-dock.ready', dock);
  assert.deepEqual(dock.got, ['a', 'b'], 'the second path is a no-op for the same Dock');
  // Dock missing, inactive, another contract: nothing happens, nothing throws.
  h = hooks(); adoptDock(entries, {hooks: h, getGame: () => ({modules: new Map()})}); h.ready();
  h = hooks(); adoptDock(entries, {hooks: h, getGame: () => ({modules: new Map([['ashen-gate-dock', {active: false, api: spyDock()}]])})}); h.ready();
  h = hooks(); dock = spyDock('ag-dock/2'); adoptDock(entries, {hooks: h, getGame: () => ({modules: new Map([['ashen-gate-dock', {active: true, api: dock}]])})}); h.ready(); h.fire('ag-dock.ready', dock);
  assert.deepEqual(dock.got, []);
  h = hooks(); adoptDock(entries, {hooks: h, getGame: () => { throw new Error('no game'); }}); h.ready(); h.fire('ag-dock.ready', null); h.fire('ag-dock.ready', 'x');
  adoptDock(entries, {hooks: undefined});
  // One refused entry does not stop the next.
  h = hooks(); const picky = {contract: 'ag-dock/1', got: [], register(e) { if (e.id === 'a') throw new TypeError('no'); this.got.push(e.id); }};
  const warn = console.warn; console.warn = () => {};
  try { adoptDock(entries, {hooks: h}); h.fire('ag-dock.ready', picky); } finally { console.warn = warn; }
  assert.deepEqual(picky.got, ['b']);
});

test('the helper never imports the Dock', () => {
  const src = fs.readFileSync(path.join(modulesDir, 'ashen-gate-utilities/scripts/ag-dock-register.mjs'), 'utf8');
  assert.equal(/^\s*import\s/m.test(src), false);
  assert.equal(/import\(/.test(src), false);
});
