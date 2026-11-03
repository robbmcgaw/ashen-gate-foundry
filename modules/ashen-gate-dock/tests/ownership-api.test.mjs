// Ownership switch (exactly one dock runs), the API's GM-only gate, and the manifest.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {decideOwnership, managerDefers} from '../scripts/presets/ashen-handshake.js';
import {createRegistry} from '../scripts/registry.js';
import {createApi} from '../scripts/api.js';
import {makeGame} from './helpers.mjs';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const mgr = (over = {}) => ({active: true, flags: {'ashen-gate': {defersDockTo: 'ag-dock/1'}}, ...over});

test('ownership table: no Manager, new Manager and an old Manager each leave exactly one dock', () => {
  const g = modules => ({modules: new Map(modules)});
  assert.deepEqual(decideOwnership(g([])), {mode: 'run', reason: 'standalone'});
  assert.deepEqual(decideOwnership(g([['ashen-gate-manager', {active: false}]])), {mode: 'run', reason: 'standalone'});
  assert.deepEqual(decideOwnership(g([['ashen-gate-manager', mgr()]])), {mode: 'run', reason: 'manager-defers'});
  assert.deepEqual(decideOwnership(g([['ashen-gate-manager', mgr({flags: {}})]])), {mode: 'standby', reason: 'manager-too-old'});
  assert.deepEqual(decideOwnership(g([['ashen-gate-manager', mgr({flags: undefined})]])), {mode: 'standby', reason: 'manager-too-old'}, 'unreadable flags keep the old dock');
  assert.deepEqual(decideOwnership(g([['ashen-gate-manager', mgr({flags: {'ashen-gate': {defersDockTo: 'ag-dock/2'}}})]])).mode, 'standby');
  assert.doesNotThrow(() => decideOwnership({})); assert.doesNotThrow(() => decideOwnership(null));
  assert.equal(managerDefers(null), false);
});

test('manifest: id, provides flag, dnd5e only, no other module required, styles start with the kit, 0.x', () => {
  const m = JSON.parse(read('../module.json'));
  assert.equal(m.id, 'ashen-gate-dock'); assert.deepEqual(m.flags['ashen-gate-dock'].provides, ['ag-dock/1']);
  assert.deepEqual(m.relationships.systems.map(s => s.id), ['dnd5e']); assert.equal(m.relationships.requires, undefined); assert.equal(m.relationships.conflicts, undefined);
  assert.equal(m.styles[0], 'styles/ag-ui.css'); assert.match(m.version, /^0\./);
  assert.ok(!/alpha|beta|preview|experimental/i.test(`${m.title} ${m.description}`));
});

test('independence: other Ashen Gate module ids appear only in the fallback table, the Manager handshake/source/migration and the shared Test players helper', () => {
  const allowed = new Set(['presets/ashen-fallback.js', 'presets/ashen-handshake.js', 'presets/ashen-source.js', 'presets/ashen-migration.js', 'ag-test-players.mjs', 'dock-controls.js']); // dock-controls.js: the launcher group's DOM id only
  const dir = new URL('../scripts/', import.meta.url);
  const walk = (d, rel = '') => fs.readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(new URL(`${e.name}/`, d), `${rel}${e.name}/`) : [`${rel}${e.name}`]);
  const offenders = [];
  for (const f of walk(dir).filter(f => /\.m?js$/.test(f))) {
    const code = fs.readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    if (/ashen-gate-(?!dock)[a-z-]+/.test(code) && !allowed.has(f)) offenders.push(f);
    if (/import[^;]*from\s+['"][^'"]*(manager|quest|factions|utilities|locations)[^'"]*['"]/.test(code)) offenders.push(`${f} imports another module`);
  }
  assert.deepEqual(offenders, []);
  const layout = read('../scripts/gm-dock-layout.js').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(layout, /ashen-gate-[a-z]/);
});

test('no status words in the UI, no raw ids in the setup form text', () => {
  const help = read('../scripts/help.js'), form = read('../scripts/setup-form.js');
  for (const text of [help, form, read('../scripts/maintenance.js')]) assert.doesNotMatch(text.replace(/\/\*[\s\S]*?\*\//g, ''), /\b(alpha|beta|experimental|coming soon|work in progress)\b/i);
});

function apiFor({isGM}) {
  const game = makeGame({isGM, userId: isGM ? 'g1' : 'p1'});
  const registry = createRegistry({game, warn() {}});
  const calls = [];
  const api = createApi({game, registry, status: () => ({state: 'running'}), openSetup: async o => { calls.push(['open', o?.tab]); return 'win'; }, mountSetup: o => { calls.push(['mount']); return {}; }, migrationDeps: {storage: {getItem: () => null, setItem() {}}}});
  return {api, calls, game};
}

test('GM-only methods are refused for a player at the API, whatever the UI shows; the open methods work for a GM', async () => {
  const p = apiFor({isGM: false});
  await assert.rejects(p.api.open(), /Only GMs/); await assert.rejects(p.api.customize(), /Only GMs/); await assert.rejects(p.api.setup.open(), /Only GMs/);
  assert.throws(() => p.api.setup.mount({container: {}}), /Only GMs/); assert.throws(() => p.api.migration.preview(), /Only GMs/); await assert.rejects(p.api.migration.run(), /Only GMs/);
  assert.deepEqual(p.calls, []);
  const g = apiFor({isGM: true});
  await g.api.open({tab: 'gm'}); await g.api.customize(); await g.api.setup.open();
  assert.deepEqual(g.calls, [['open', 'gm'], ['open', 'gm'], ['open', undefined]]);
  assert.ok(Array.isArray(g.api.migration.preview()));
});

test('any client may register, unregister, list and listen; the contract string and tabs are as documented; the API is frozen', async () => {
  const p = apiFor({isGM: false});
  assert.equal(p.api.contract, 'ag-dock/1'); assert.equal(p.api.setup.contract, 'ag-dock-setup/1'); assert.deepEqual(p.api.setup.tabs().map(t => t.id), ['player', 'gm']);
  let n = 0; const off = p.api.onChange(() => n++);
  p.api.register({id: 'x', moduleId: 'm', label: 'X', open() {}}); assert.equal(n, 1); assert.equal(p.api.unregister('x'), true); off();
  assert.deepEqual(await p.api.list(), []);
  assert.throws(() => p.api.register({}), TypeError);
  assert.ok(Object.isFrozen(p.api)); assert.ok(Object.isFrozen(p.api.setup)); assert.ok(Object.isFrozen(p.api.migration));
  assert.equal(p.api.status().state, 'running');
});
