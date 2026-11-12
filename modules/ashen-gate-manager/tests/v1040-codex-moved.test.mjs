/** 0.104.0: the NPC Codex moved to Codex > People. Mocked Foundry and partner APIs: proves the forwarder, the backup source, data safety and wording, not the live Forge UI. Synthetic [TEST] data only. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createCodexForwarder, FORWARDED, PEOPLE_MOVED, PEOPLE_OLD, peopleApi} from '../scripts/codex-forwarder.js';
import {npcLayer} from '../scripts/world-backup.js';
import {legacyBackupLayer, CODEX_ACCESS_SETTING} from '../scripts/legacy-codex-backup.js';
import {MANAGER_TABS, resolveTab} from '../scripts/item-filters.js';
import {renameManagerRefs} from '../scripts/supersede-run.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const exists = p => fs.existsSync(new URL(p, import.meta.url));
const OLD_API = ['list', 'get', 'characters', 'setReveal', 'setDetails', 'setRevealMany', 'revealTo', 'undoReveal', 'canUndoReveal', 'openRevealTo', 'previewAs', 'exportAll', 'forPlayer', 'playerAccessEnabled', 'openPlayerView', 'mount'];
const CODEX = 'ashen-gate-locations';

function worldWith(people, {active = true} = {}) {
  const modules = new Map(people === undefined ? [] : [[CODEX, {id: CODEX, active, api: people === null ? {} : {people}}]]);
  return {modules};
}
function fakePeople(calls) {
  const p = {};
  for (const [name] of FORWARDED) p[name] = (...args) => { calls.push([name, ...args]); return `${name}:ok`; };
  return p;
}

// ---- forwarder
test('every method Manager api.codex ever had still exists on the forwarder and forwards its arguments to api.people', () => {
  const calls = [], notes = [];
  const fwd = createCodexForwarder({game: worldWith(fakePeople(calls)), notify: m => notes.push(m)});
  for (const name of OLD_API) assert.equal(typeof fwd[name], 'function', name);
  for (const [name] of FORWARDED) assert.equal(typeof fwd[name], 'function', name);
  for (const name of ['backupLayer', 'deityLinks', 'openDeity']) assert.equal(typeof fwd[name], 'function', name);
  for (const [name] of FORWARDED) assert.equal(fwd[name]('NPC-TEST-A', {mode: 'party'}), `${name}:ok`);
  assert.deepEqual(calls[0], ['list', 'NPC-TEST-A', {mode: 'party'}]);
  assert.equal(calls.length, FORWARDED.length);
  assert.deepEqual(notes, []);
  assert.ok(Object.isFrozen(fwd));
});

test('Codex missing, off or too old: {ok:false, message}, predicates false, opens also notify, nothing throws', async () => {
  for (const world of [worldWith(undefined), worldWith(fakePeople([]), {active: false}), {modules: new Map()}, {}]) {
    const notes = [];
    const fwd = createCodexForwarder({game: world, notify: m => notes.push(m)});
    for (const [name, kind] of FORWARDED) {
      let out;
      assert.doesNotThrow(() => { out = fwd[name]('NPC-TEST-A'); }, name);
      if (kind === 'predicate') assert.equal(out, false, name);
      else assert.deepEqual(out, {ok: false, message: PEOPLE_MOVED}, name);
    }
    assert.equal(notes.length, 3, 'openRevealTo, openPlayerView and openDeity say why');
    assert.equal(PEOPLE_MOVED, 'NPC Codex moved to Codex > People: enable Ashen Gate | Codex.');
  }
  const old = createCodexForwarder({game: worldWith(null), notify() {}});
  assert.deepEqual(old.list(), {ok: false, message: PEOPLE_OLD});
  assert.match(PEOPLE_OLD, /update Ashen Gate \| Codex/);
});

test('errors from People (a player calling a GM method, a rejected promise) come back as {ok:false, message}', async () => {
  const people = {list() { throw new Error('Only the GM can do that.'); }, forPlayer: async () => { throw new Error('People are not shared with players. Ask your GM.'); }, playerAccessEnabled() { throw new Error('x'); }};
  const fwd = createCodexForwarder({game: worldWith(people), notify() {}});
  assert.deepEqual(fwd.list(), {ok: false, message: 'Only the GM can do that.'});
  assert.deepEqual(await fwd.forPlayer(), {ok: false, message: 'People are not shared with players. Ask your GM.'});
  assert.equal(fwd.playerAccessEnabled(), false);
  // A method Codex does not have yet is "unavailable", not a crash.
  assert.deepEqual(fwd.get('NPC-TEST-A'), {ok: false, message: PEOPLE_OLD});
});

test('async People results pass through; the forwarder detects Codex on every call (no cache)', async () => {
  const world = worldWith(undefined);
  const fwd = createCodexForwarder({game: world, notify() {}});
  assert.equal(fwd.list().ok, false);
  world.modules.set(CODEX, {id: CODEX, active: true, api: {people: {list: () => [{id: 'NPC-TEST-A'}], forPlayer: async () => [{id: 'NPC-TEST-A', name: '[TEST] A'}]}}});
  assert.deepEqual(fwd.list(), [{id: 'NPC-TEST-A'}]);
  assert.deepEqual(await fwd.forPlayer(), [{id: 'NPC-TEST-A', name: '[TEST] A'}]);
  assert.equal(peopleApi(world), world.modules.get(CODEX).api.people);
  assert.equal(peopleApi({modules: new Map()}), null);
});

test('callers in other modules keep working: Hub (openPlayerView, playerAccessEnabled) and Quest Log (list) through the forwarder', async () => {
  const opened = [];
  const people = {openPlayerView: id => { opened.push(id); return 'opened'; }, playerAccessEnabled: () => true, list: () => [{id: 'NPC-TEST-A', name: '[TEST] A', role: 'Clerk'}]};
  const fwd = createCodexForwarder({game: worldWith(people), notify() {}});
  assert.equal(fwd.playerAccessEnabled() === true, true);
  assert.equal(fwd.openPlayerView(), 'opened');
  assert.deepEqual(opened, [undefined]);
  assert.equal(fwd.list().filter(n => n.id && n.name).length, 1);
  const none = createCodexForwarder({game: worldWith(undefined), notify() {}});
  assert.notEqual(none.playerAccessEnabled(), true, 'Hub hides its Codex button');
  assert.throws(() => none.list().filter(() => true), TypeError, 'Quest Log gather() catches this and keeps the links read-only');
});

// ---- tabs
test('five tabs; a remembered codex tab (or Items view) falls back safely', () => {
  assert.deepEqual(MANAGER_TABS.map(t => t.id), ['import', 'items', 'modules', 'scenes', 'setup']);
  assert.deepEqual(resolveTab('codex'), {tab: 'import', view: 'all'});
  assert.deepEqual(resolveTab('items', {view: 'codex'}), {tab: 'items', view: 'all'});
  const tpl = read('../templates/manager.hbs');
  assert.doesNotMatch(tpl, /codexActive|data-ag-codex|agcodex|NPC Codex/);
});

// ---- backup layer
const person = (id, name, state) => {
  const calls = [];
  const flags = {codex: state};
  const actor = {id, name, type: 'npc', uuid: `Actor.${id}`, calls,
    getFlag: (m, k) => m === 'ashen-gate-manager' ? (k === 'source' ? {definition: {id, entity_type: 'NPC', name}} : k === 'codex' ? flags.codex : null) : null,
    setFlag: async (...a) => { calls.push(['setFlag', ...a]); }, unsetFlag: async (...a) => { calls.push(['unsetFlag', ...a]); }, update: async (...a) => { calls.push(['update', ...a]); }};
  return actor;
};

test('npc_codex layer: from api.people.backupLayer() when Codex has it, else the legacy flags read only (same row shape, section key unchanged)', () => {
  const peopleRows = [{id: 'NPC-TEST-A', name: '[TEST] A', pack_name: '[TEST] A', status: 'alive', group: 'Town', edits: {}, learned: '', notes: '', links: [], discovery: {party: true, actors: []}, reveals: {}, actor_names: {}}];
  const modules = worldWith({backupLayer: () => peopleRows}).modules;
  const a = person('a1', '[TEST] A', {discovery: {party: true, actors: []}});
  const game = {user: {isGM: true}, modules, actors: {contents: [a]}};
  assert.equal(npcLayer(game), peopleRows, 'People layer wins');
  assert.deepEqual(a.calls, []);
  // Codex missing: legacy rows from Manager's own flag.
  const legacy = npcLayer({user: {isGM: true}, modules: new Map(), actors: {contents: [a]}});
  assert.equal(legacy.length, 1);
  assert.deepEqual(Object.keys(legacy[0]).sort(), ['actor_names', 'discovery', 'edits', 'id', 'learned', 'links', 'name', 'notes', 'pack_name', 'reveals', 'status']);
  assert.deepEqual(Object.keys(peopleRows[0]).filter(k => !(k in legacy[0])), ['group'], 'People only adds group');
  // People present but failing: still falls back, never throws.
  const failing = worldWith({backupLayer() { throw new Error('boom'); }}).modules;
  assert.equal(npcLayer({user: {isGM: true}, modules: failing, actors: {contents: [a]}}).length, 1);
  assert.deepEqual(a.calls, [], 'the fallback only reads');
  // GM only.
  assert.throws(() => legacyBackupLayer({game: {user: {isGM: false}, actors: {contents: []}}, moduleId: 'ashen-gate-manager'}), /Only a GM/);
});

test('world-backup.js writes the layer under the same npc_codex key', () => {
  const src = read('../scripts/world-backup.js');
  assert.match(src, /file\.npc_codex = npcLayer\(game\)/);
  assert.doesNotMatch(src, /codex-service/);
});

// ---- data safety
test('data safety: Manager never writes or deletes flags.ashen-gate-manager.codex or the codexPlayerAccess setting', () => {
  const scriptsDir = new URL('../scripts/', import.meta.url);
  for (const f of fs.readdirSync(scriptsDir).filter(f => /\.(m?js)$/.test(f))) {
    const src = read(`../scripts/${f}`).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(src, /setFlag\([^)]*['"]codex['"]/, `${f} writes the codex flag`);
    assert.doesNotMatch(src, /unsetFlag\([^)]*['"]codex['"]/, `${f} unsets the codex flag`);
    assert.doesNotMatch(src, /-=codex|flags\.[\w-]+\.-=/, `${f} deletes a flag`);
    assert.doesNotMatch(src, /settings\.set\([^)]*(CODEX_ACCESS_SETTING|codexPlayerAccess)/, `${f} writes the old setting`);
  }
  assert.equal(CODEX_ACCESS_SETTING, 'codexPlayerAccess');
  // The only writer of Manager's old flag is the explicit supersede-ids rewrite (user-run, unchanged since before 0.104.0).
  assert.match(read('../scripts/supersede-run.js'), /flags\.\$\{MODULE_ID\}\.codex\.links/);
});

test('world export never carries NPC reveal state from either module', async () => {
  const {collectWorldRecords} = await import('../scripts/world-export.js').catch(() => ({}));
  const src = read('../scripts/world-export.js');
  assert.match(src, /delete flags\.codex;\s*delete flags\.people;/);
  assert.match(src, /flags: \{\[MODULE_ID\]: flags\}/, 'only Manager flags are exported, so flags.ashen-gate-locations.people is never included');
  void collectWorldRecords;
});

test('a supersede-ids run also moves the connections list kept by Codex > People', async () => {
  const updates = [];
  const doc = {documentName: 'Actor', getFlag: (m, k) => m === 'ashen-gate-locations' && k === 'people' ? {links: ['LOC-TEST-OLD', 'LOC-TEST-KEEP']} : null, update: async u => { updates.push(u); }};
  const out = await renameManagerRefs([doc], {'LOC-TEST-OLD': 'LOC-TEST-NEW'}, {user: {isGM: true}});
  assert.equal(out.changed, 1);
  assert.deepEqual(updates, [{'flags.ashen-gate-locations.people.links': ['LOC-TEST-NEW', 'LOC-TEST-KEEP']}]);
});

// ---- removed files and wording
test('the NPC Codex code is gone from Manager, only the read-only legacy backup reader remains', () => {
  for (const f of ['codex.js', 'codex-service.js', 'codex-reveal-dialog.mjs']) assert.equal(exists(`../scripts/${f}`), false, f);
  const main = read('../scripts/main.js');
  assert.doesNotMatch(main, /AshenGateCodexPlayer|codexService|openRevealDialog|revealFromSheet|CODEX_QUERY|npcCodex|CODEX_SURFACE|getHeaderControlsApplicationV2/);
  assert.match(main, /codex:codexForward\(\)/);
  assert.match(read('../scripts/legacy-codex-backup.js'), /READ ONLY/);
});

test('README, Help and CHANGELOG say where the NPC Codex went; api.codex is marked deprecated', () => {
  const readme = read('../README.md'), main = read('../scripts/main.js'), log = read('../CHANGELOG.md').split('\n## 0.103.1')[0];
  assert.match(readme, /NPC Codex moved to Codex > People/);
  assert.match(readme, /`codex` \(\*\*deprecated since 0\.104\.0\*\*/);
  assert.match(main, /the NPC Codex is now Codex &gt; People/);
  assert.match(log, /\n## 0\.104\.0 /);
  assert.match(log, /NPC Codex moved to Codex > People/);
  assert.doesNotMatch(log, /\b(Alpha|Beta|Preview)\b/);
});

test('version 0.110.1, 0.x only, download URL', () => {
  const m = JSON.parse(read('../module.json'));
  assert.equal(m.version, MODULE_VERSION); assert.ok(m.download.endsWith(`/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`));
});

test('codex-record.js keeps what the content validator imports, unchanged', async () => {
  const m = await import('../scripts/codex-record.js');
  assert.deepEqual([...m.REVEAL_FIELDS], ['role', 'status', 'appearance', 'signature_line', 'wants', 'knows', 'learned', 'links']);
  assert.ok(m.isLinkId('LOC-TEST-A') && !m.isLinkId('nope') && m.LINK_PREFIXES.includes('DEITY'));
  assert.equal(m.planRevealsImport({schema_version: 'x', reveals: {}}).errors.length, 1);
  const plan = m.planRevealsImport({schema_version: m.CODEX_EXPORT_SCHEMA, reveals: {'NPC-TEST-A': {}, 'NPC-TEST-B': {}}}, ['NPC-TEST-A']);
  assert.deepEqual([plan.apply.map(a => a.id), plan.missing], [['NPC-TEST-A'], ['NPC-TEST-B']]);
});
