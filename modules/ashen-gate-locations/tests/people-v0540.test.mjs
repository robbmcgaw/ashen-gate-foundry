/** 0.54.0 Codex > People: ownership of the state, migration from Manager's NPC Codex, permissions and switches, API shape, export block, window markup. Mocked Foundry,
 *  synthetic [TEST] data: proves logic, permissions and the HTML the window draws, not the live Foundry UI. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installFoundry, gm, player, mergeFlag} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {readAll, writeAll, readViews, placeNote} from '../scripts/store.mjs';
import {createPeopleService, rawFlag, PEOPLE_QUERY} from '../scripts/people-service.mjs';
import {PEOPLE_FLAG, normalizeState, playerEntry, setReveal, buildPeopleBlock, planRevealsImport, PEOPLE_BLOCK_SCHEMA, MANAGER_EXPORT_SCHEMA} from '../scripts/people.mjs';
import {renderPlayerPeopleHtml, groupPeople} from '../scripts/people-render.mjs';
import {isTestPlayer} from '../scripts/ag-test-players.mjs';
import {MODULE_ID} from '../scripts/model.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } }}}};
globalThis.CSS ??= {escape: v => String(v)};
const {LocationsApp} = await import('../scripts/app.mjs');
const {PeoplePane, filterGmPeople, PEOPLE_TABS} = await import('../scripts/people-ui.mjs');
const MGR = 'ashen-gate-manager';
const def = (id, name, over = {}) => ({id, entity_type: 'NPC', name, role: `${name} role`, appearance: 'SECRET-LOOK', wants: 'SECRET-WANTS', portrayal: 'SECRET-PORTRAYAL', gm_notes: ['SECRET-NOTE'], stat_block: 'SECRET-STATS', ...over});

/** An NPC Actor like the mocked ones in Manager's tests, but with real `flags` objects so scopes behave as Foundry's raw data does. */
function npcActor(id, definition, flags = {}) {
  const a = {id, name: definition.name, uuid: `Actor.${id}`, img: '', type: 'npc', flags: {[MGR]: {source: {definition}, ...flags}},
    getFlag(scope, key) { if (scope !== MGR && scope !== MODULE_ID) throw new Error(`Flag scope "${scope}" is not valid or not currently active`); return this.flags[scope]?.[key]; },
    async setFlag(scope, key, value) { (this.flags[scope] ??= {})[key] = mergeFlag(this.flags[scope][key], value); return this; }}; // merges like Foundry
  return a;
}
const pc = (id, name, owner) => ({id, name, type: 'character', hasPlayerOwner: true, flags: {}, getFlag: () => undefined, testUserPermission: u => u.id === owner});

let settings, users, actors, activeGM;
function world({as = gm} = {}) {
  const game = installFoundry();
  settings = {playerAccessEnabled: true, peopleForPlayers: true};
  const p1 = {id: 'p1', isGM: false, name: 'Sam', active: true}, p2 = {id: 'p2', isGM: false, name: 'Kit', active: false};
  users = new Map([['gm', {...gm, name: 'GM'}], ['p1', p1], ['p2', p2]]);
  actors = [npcActor('mira', def('NPC-TEST-MIRA', '[TEST] Mira')), npcActor('orin', def('NPC-TEST-ORIN', '[TEST] Orin')), pc('a1', '[TEST] Ash', 'p1'), pc('a2', '[TEST] Bo', 'p2')];
  game.users = users; game.users.activeGM = null; game.actors = {contents: actors};
  game.settings = {get: (m, k) => settings[k]};
  game.modules = {get: () => null};
  game.user = as;
  const access = user => (settings.playerAccessEnabled || isTestPlayer(user, game)) && (settings.peopleForPlayers || isTestPlayer(user, game));
  return {game, access};
}
const svcFor = (game, access, user) => { const g = Object.create(game); g.user = user; return createPeopleService({game: g, moduleId: MODULE_ID, access}); };
function apiWorld(opts) {
  const w = world(opts);
  const gmSvc = svcFor(w.game, w.access, users.get('gm'));
  const mod = {version: MODULE_VERSION, active: true};
  const build = svc => createApi({version: MODULE_VERSION, isGM: () => w.game.user.isGM, playerAccessEnabled: () => settings.playerAccessEnabled, setPlayerAccess: async () => {}, readAll, writeAll, readViews, placeNote,
    open: () => {}, openLocation: () => {}, playerIds: () => ['p1', 'p2'], people: svc, openPlayerView: id => ({opened: id})});
  mod.api = build(gmSvc);
  w.game.modules = {get: id => id === MODULE_ID ? mod : null};
  return {...w, gmSvc, mod, build};
}
const secrets = x => assert.doesNotMatch(JSON.stringify(x), /SECRET/);

// ---------- 1. ownership of the state ----------
test('state lives under the Codex flag on the NPC Actor; the record is only read, and Manager\'s flag is never written by reveals', async () => {
  const {gmSvc} = apiWorld();
  await gmSvc.setReveal('NPC-TEST-MIRA', 'discovery', {mode: 'party'});
  const mira = actors[0];
  assert.equal(mira.flags[MODULE_ID][PEOPLE_FLAG].discovery.party, true);
  assert.equal(mira.flags[MGR].codex, undefined, 'Manager\'s namespace is not written');
  assert.equal(PEOPLE_FLAG, 'people');
  assert.equal(PEOPLE_QUERY, 'ashen-gate-locations.peopleForPlayer');
});
test('rawFlag reads the flag of a module that is not active (where Foundry\'s getFlag throws) and never throws', () => {
  const doc = {flags: {gone: {x: 1}}, getFlag() { throw new Error('scope not valid'); }};
  assert.equal(rawFlag(doc, 'gone', 'x'), 1);
  assert.equal(rawFlag(doc, 'gone', 'missing'), undefined);
  assert.equal(rawFlag(null, 'a', 'b'), undefined);
});

// ---------- 2. migration ----------
const managerState = (over = {}) => ({version: 1, discovery: {party: true, actors: []}, fields: {role: {party: false, actors: ['a1']}}, learned: 'Seen twice.', links: ['LOC-TEST-GATE'], notes: 'SECRET-GM-NOTE', status: 'deceased', edits: {role: 'Edited role'}, ...over});
test('migration copies Manager\'s state when the Codex flag is absent, leaves Manager\'s flag untouched, reports counts, and is idempotent', async () => {
  const {gmSvc} = apiWorld();
  const mira = actors[0], orin = actors[1];
  const original = managerState(); mira.flags[MGR].codex = structuredClone(original);
  const before = JSON.stringify(mira.flags[MGR]);
  const dry = await gmSvc.copyFromManager({dryRun: true});
  assert.deepEqual([dry.scanned, dry.copied, dry.skippedExisting, dry.noManagerState], [2, 1, 0, 1]);
  assert.equal(mira.flags[MODULE_ID], undefined, 'a dry run writes nothing');
  const run = await gmSvc.copyFromManager();
  assert.deepEqual([run.scanned, run.copied, run.skippedExisting, run.noManagerState, run.errors], [2, 1, 0, 1, []]);
  assert.deepEqual(run.names, ['[TEST] Mira']);
  const copied = mira.flags[MODULE_ID][PEOPLE_FLAG];
  assert.equal(copied.discovery.party, true); assert.deepEqual(copied.fields.role.actors, ['a1']); assert.equal(copied.status, 'deceased');
  assert.equal(copied.edits.role, 'Edited role'); assert.equal(copied.notes, 'SECRET-GM-NOTE'); assert.deepEqual(copied.links, ['LOC-TEST-GATE']);
  assert.equal(JSON.stringify(mira.flags[MGR]), before, 'Manager\'s flags are byte-identical');
  assert.equal(orin.flags[MODULE_ID], undefined, 'an NPC with nothing in Manager gets nothing written');
  const again = await gmSvc.copyFromManager();
  assert.deepEqual([again.copied, again.skippedExisting, again.noManagerState], [0, 1, 1], 'a second run copies nothing');
  assert.equal(await gmSvc.copyPending(), 0);
});
test('migration never replaces People state that exists, even when Manager has changed since', async () => {
  const {gmSvc} = apiWorld();
  const mira = actors[0];
  await gmSvc.setReveal('NPC-TEST-MIRA', 'role', {mode: 'party'});
  mira.flags[MGR].codex = managerState({discovery: {party: false, actors: []}});
  const r = await gmSvc.copyFromManager();
  assert.equal(r.copied, 0); assert.equal(r.skippedExisting, 1);
  assert.equal(mira.flags[MODULE_ID][PEOPLE_FLAG].fields.role.party, true, 'the Codex choice survives');
});
test('migration handles absent or malformed Manager flags, archived NPCs, non-NPC actors and one failing write', async () => {
  const {gmSvc} = apiWorld();
  actors[0].flags[MGR].codex = 'garbage'; actors[1].flags[MGR].codex = [1, 2];
  const r = await gmSvc.copyFromManager();
  assert.deepEqual([r.copied, r.noManagerState], [0, 2]);
  actors[0].flags[MGR].codex = managerState(); actors[0].flags[MGR].lifecycle = {archived: true};
  actors[1].flags[MGR].codex = managerState(); actors[1].setFlag = async () => { throw new Error('Write refused'); };
  const r2 = await gmSvc.copyFromManager();
  assert.equal(r2.copied, 1, 'an archived NPC\'s state is still carried over'); assert.match(r2.errors[0], /Orin.*Write refused/);
  assert.equal(r2.scanned, 2, 'player characters are not scanned');
});
test('only a GM can run the copy', async () => {
  const {game, access} = apiWorld();
  const playerSvc = svcFor(game, access, users.get('p1'));
  await assert.rejects(playerSvc.copyFromManager(), /Only a GM/);
  assert.throws(() => playerSvc.exportBlock(), /Only a GM/);
});

// ---------- 3. permissions, switches, Test players ----------
function playerView(game, access, user) {
  const gmSvc = svcFor(game, access, users.get('gm'));
  const mine = svcFor(game, access, user);
  game.users.activeGM = {query: async (name, data) => { assert.equal(name, PEOPLE_QUERY); return gmSvc.handleQuery(data, {user}); }};
  return mine;
}
test('a player gets only what is revealed to their characters, through the active GM; nothing hidden is on the wire', async () => {
  const {game, access, gmSvc} = apiWorld();
  await gmSvc.setReveal('NPC-TEST-MIRA', 'discovery', {mode: 'party'});
  await gmSvc.setReveal('NPC-TEST-MIRA', 'role', {mode: 'party'});
  await gmSvc.setReveal('NPC-TEST-MIRA', 'wants', {mode: 'actor', actorId: 'a1'});
  await gmSvc.setDetails('NPC-TEST-MIRA', {group: 'Ferry folk', notes: 'SECRET-OWN'});
  const mine = playerView(game, access, users.get('p1'));
  game.user = users.get('p1');
  const got = await mine.forPlayer();
  assert.deepEqual(got.map(e => [e.id, e.group, e.fields.map(f => f.key)]), [['NPC-TEST-MIRA', 'Ferry folk', ['role', 'wants']]]);
  assert.equal(got[0].fields.find(f => f.key === 'wants').onlyYou, true);
  assert.doesNotMatch(JSON.stringify(got), /SECRET-(LOOK|PORTRAYAL|NOTE|STATS|OWN)/);
  assert.ok(!JSON.stringify(got).includes('NPC-TEST-ORIN'), 'an undiscovered person is not sent at all');
  const other = await playerView(game, access, users.get('p2')).forPlayer();
  assert.deepEqual(other[0].fields.map(f => f.key), ['role'], 'another player does not get the first player\'s reveal');
  assert.equal(playerEntry({def: def('NPC-TEST-ORIN', 'x'), state: setReveal(normalizeState(null), 'discovery', {mode: 'hidden'})}, []), null);
});
test('Players can see People off: players are refused, the GM is not, and a Test player still reads', async () => {
  const {game, access, gmSvc, build} = apiWorld();
  await gmSvc.setReveal('NPC-TEST-MIRA', 'discovery', {mode: 'party'});
  settings.peopleForPlayers = false;
  const p1 = users.get('p1');
  game.user = p1;
  const mine = playerView(game, access, p1);
  await assert.rejects(mine.forPlayer(), /not shared/);
  const pApi = build(mine);
  assert.equal(pApi.people.playersCanSee(), false); assert.equal(pApi.people.playerAccessEnabled(), false);
  await assert.rejects(pApi.people.mine(), /not shared/);
  const r = await gmSvc.handleQuery({}, {user: p1}); assert.equal(r.ok, false); assert.match(r.message, /not shared/);
  game.user = users.get('gm');
  assert.equal(build(gmSvc).people.playersCanSee(), true);
  assert.equal((await gmSvc.forPlayer()).length, 1, 'the GM gets the party-level view');
  // Test player (ag-test-players/1): Manager lists p1; both switches count as ON for that account only
  game.modules = {get: id => id === MGR ? {active: true} : null}; game.settings.settings = new Map([[`${MGR}.testPlayers`, true]]);
  const real = game.settings.get; game.settings.get = (m, k) => (m === MGR && k === 'testPlayers' ? ['p1'] : real(m, k));
  game.user = p1;
  assert.equal((await mine.forPlayer()).length, 1, 'a Test player reads People with the switch off');
  await assert.rejects(playerView(game, access, users.get('p2')).forPlayer(), /not shared/);
});
test('Player Access off also closes People; and with no GM connected a player is told so', async () => {
  const {game, access, gmSvc} = apiWorld();
  await gmSvc.setReveal('NPC-TEST-MIRA', 'discovery', {mode: 'party'});
  const p1 = users.get('p1'); game.user = p1;
  const mine = svcFor(game, access, p1);
  await assert.rejects(mine.forPlayer(), /need a GM/);
  settings.playerAccessEnabled = false;
  await assert.rejects(mine.forPlayer(), /not shared/);
});
test('every GM call of api.people is rejected in the API layer for a player', async () => {
  const {game, access, build} = apiWorld();
  const p1 = users.get('p1'); game.user = p1;
  const pApi = build(svcFor(game, access, p1)).people;
  for (const [name, args] of [['list', []], ['get', ['NPC-TEST-MIRA']], ['characters', []], ['setReveal', ['NPC-TEST-MIRA', 'role', {mode: 'party'}]], ['setDetails', ['NPC-TEST-MIRA', {notes: 'x'}]],
    ['setRevealMany', ['NPC-TEST-MIRA', {preset: 'basics', mode: 'party'}]], ['revealTo', ['NPC-TEST-MIRA', {party: true, preset: 'basics'}]], ['undoReveal', ['NPC-TEST-MIRA']],
    ['canUndoReveal', ['NPC-TEST-MIRA']], ['previewAs', [[]]], ['exportAll', []], ['exportBlock', []], ['importBlock', [{}]], ['backupLayer', []], ['copyFromManager', []], ['copyPending', []], ['openRevealTo', ['x']]]) {
    let threw = false;
    try { await pApi[name](...args); } catch (e) { threw = /Only (the|a) GM/.test(e.message); }
    assert.ok(threw, `${name} is GM-only`);
  }
  assert.equal(actors[0].flags[MODULE_ID], undefined, 'nothing was written');
});

// ---------- 4. API shape ----------
test('api.people carries every method of Manager\'s api.codex under the same name, plus the contract', () => {
  const {mod} = apiWorld();
  const managerCodex = ['list', 'get', 'characters', 'setReveal', 'setDetails', 'setRevealMany', 'revealTo', 'undoReveal', 'canUndoReveal', 'openRevealTo', 'previewAs', 'exportAll', 'forPlayer', 'playerAccessEnabled', 'openPlayerView', 'mount'];
  for (const name of managerCodex) assert.equal(typeof mod.api.people[name], 'function', name);
  assert.equal(mod.api.people.contract, 'ag-codex-people/1');
  assert.equal(typeof mod.api.people.copyFromManager, 'function');
  assert.ok(Object.isFrozen(mod.api.people));
  assert.deepEqual(mod.api.people.openPlayerView('NPC-X'), {opened: 'NPC-X'});
  assert.deepEqual(mod.api.people.PRESETS.basics.keys, ['discovery', 'role', 'appearance']);
});
test('api.people.mount draws the read-only list into an element, with a message instead of a list when it cannot', async () => {
  const {game, access, build} = apiWorld();
  const p1 = users.get('p1'); game.user = p1;
  const el = {innerHTML: '', querySelectorAll: () => []};
  const refresh = await build(svcFor(game, access, p1)).people.mount(el);
  assert.match(el.innerHTML, /ag-notice--danger[\s\S]*need a GM/); assert.equal(typeof refresh, 'function');
});

// ---------- 5. export / import ----------
test('exportPackage adds a people block (state per NPC id, no Actor data) only when something is saved; import fills in only NPCs without state', async () => {
  const {mod, gmSvc} = apiWorld();
  assert.equal(mod.api.exportPackage().people, undefined, 'nothing saved: the file is what it was before 0.54.0');
  await gmSvc.setReveal('NPC-TEST-MIRA', 'discovery', {mode: 'actor', actorId: 'a1'});
  await gmSvc.setDetails('NPC-TEST-MIRA', {notes: 'Own note', group: 'Ferry folk'});
  const pkg = mod.api.exportPackage();
  assert.equal(pkg.people.schema, PEOPLE_BLOCK_SCHEMA);
  assert.deepEqual(Object.keys(pkg.people.reveals), ['NPC-TEST-MIRA']);
  assert.equal(pkg.people.actor_names.a1, '[TEST] Ash');
  assert.doesNotMatch(JSON.stringify(pkg.people), /SECRET|definition|uuid|Actor\./, 'no record definitions or Actor data');
  assert.equal(pkg.people.reveals['NPC-TEST-MIRA'].group, 'Ferry folk');
  // import: the same block twice and onto a world where the GM has since changed things
  await gmSvc.setReveal('NPC-TEST-MIRA', 'discovery', {mode: 'hidden'});
  const res = await mod.api.importPackage(pkg);
  assert.deepEqual([res.people.applied, res.people.skippedExisting], [0, 1], 'saved state is never overwritten by an import');
  assert.equal(actors[0].flags[MODULE_ID][PEOPLE_FLAG].discovery.party, false);
  delete actors[0].flags[MODULE_ID][PEOPLE_FLAG];
  const res2 = await mod.api.importPackage(pkg);
  assert.equal(res2.people.applied, 1); assert.deepEqual(actors[0].flags[MODULE_ID][PEOPLE_FLAG].discovery.actors, ['a1']);
  const old = await mod.api.importPackage({manifest: pkg.manifest, records: []});
  assert.equal(old.people, undefined, 'a file from before 0.54.0 imports as before');
});
test('Restore reveals accepts this module\'s file and Manager\'s NPC Codex export; anything else is refused with the reason', async () => {
  const {gmSvc} = apiWorld();
  const mgrFile = {schema_version: MANAGER_EXPORT_SCHEMA, reveals: {'NPC-TEST-MIRA': managerState(), 'NPC-TEST-GONE': managerState()}};
  const plan = gmSvc.planImport(mgrFile);
  assert.deepEqual([plan.errors, plan.apply.map(a => a.id), plan.missing], [[], ['NPC-TEST-MIRA'], ['NPC-TEST-GONE']]);
  const done = await gmSvc.applyImport(plan);
  assert.equal(done.done, 1); assert.equal(actors[0].flags[MODULE_ID][PEOPLE_FLAG].status, 'deceased');
  assert.match(gmSvc.planImport({schema_version: 'nope', reveals: {}}).errors[0], /schema_version must be/);
  assert.equal(planRevealsImport(null).errors.length, 1);
  assert.equal(buildPeopleBlock([]).schema, PEOPLE_BLOCK_SCHEMA);
});

// ---------- 6. window ----------
const h = {btn: (a, l, o = {}) => `<button type="button" class="ag-btn" data-action="${a}"${Object.entries(o.data ?? {}).map(([k, v]) => ` data-${k}="${v}"`).join('')}><span>${l}</span></button>`, tip: () => '', mark: () => '', notifyError() {}, NOW: '<span class="ag-badge">Applies now</span>'};
const fakeApp = (extra = {}) => ({element: null, render: async () => {}, focusBack() {}, confirmDiscard: async () => true, searchSoon() {}, ...extra});
test('GM window: People list with search, Filters, Reveal to…, and a detail with Reveals / Edit details / Player preview; GM-only text stays in the GM view', async () => {
  const {gmSvc} = apiWorld();
  await gmSvc.setReveal('NPC-TEST-MIRA', 'discovery', {mode: 'party'});
  const pane = new PeoplePane(fakeApp(), h);
  let html = await pane.html();
  assert.match(html, /id="agl-people-search"[^>]*aria-label="Search people"/);
  assert.match(html, /id="agl-people-filters-toggle"[^>]*aria-expanded="false"/);
  assert.match(html, /data-action="people-reveal-to" data-id="NPC-TEST-MIRA"[^>]*aria-label="Reveal \[TEST\] Mira to players…"/);
  assert.match(html, /Showing 2 of 2/); assert.match(html, /data-ag-file-button/); assert.match(html, /Export people…/);
  assert.match(html, /No person chosen/);
  pane.select('NPC-TEST-MIRA');
  html = await pane.html();
  assert.match(html, /role="tablist" aria-label="Person sections"/);
  for (const t of PEOPLE_TABS) assert.match(html, new RegExp(`data-tab="${t.id}"`));
  assert.match(html, /Applies now/); assert.match(html, /Reveal basics/); assert.match(html, /Apply to 0 fields/);
  assert.match(html, /data-action="people-seg" data-key="discovery" data-mode="party"[^>]*>|aria-pressed="true" data-action="people-seg" data-key="discovery" data-mode="party"/);
  assert.match(html, /aria-label="Who knows: Role"/);
  assert.match(html, /data-people-form/); assert.match(html, /Save Changes/); assert.match(html, /Cancel/);
  assert.match(html, /SECRET-NOTE|SECRET-PORTRAYAL/, 'the GM sees their own GM-only fields');
  assert.doesNotMatch(html, /<button(?![^>]*role)[^>]*>\s*<\/button>/, 'no empty buttons');
  assert.equal(filterGmPeople(gmSvc.list(), {state: 'hidden'}).length, 1); assert.equal(filterGmPeople(gmSvc.list(), {query: 'orin'}).length, 1);
});
test('player window: lore cards in collapsible groups, only revealed fields, no GM text, escaped, unknown links stay unknown', async () => {
  const {game, access, gmSvc} = apiWorld();
  await gmSvc.setReveal('NPC-TEST-MIRA', 'discovery', {mode: 'party'});
  await gmSvc.setReveal('NPC-TEST-MIRA', 'role', {mode: 'party'});
  await gmSvc.setReveal('NPC-TEST-MIRA', 'links', {mode: 'party'});
  await gmSvc.setDetails('NPC-TEST-MIRA', {group: 'Ferry folk', links: 'LOC-TEST-GATE', edits: {name: '<b>[TEST]</b> Mira'}});
  const entries = svcFor(game, access, users.get('p1')) && await playerView(game, access, users.get('p1')).forPlayer.call({}, undefined).catch(() => null);
  const direct = gmSvc.previewAs([]);
  const html = renderPlayerPeopleHtml(direct, {});
  // 0.63.0: groups are folders of the shared tree (as Things), open unless the player closed them
  assert.match(html, /data-action="people-fold" data-tree-fold data-node="people:g-ferry-folk" aria-expanded="true" aria-label="Folder Ferry folk, 1 person"/);
  assert.match(renderPlayerPeopleHtml(direct, {isOpen: () => false}), /data-node="people:g-ferry-folk" aria-expanded="false"[\s\S]*<div class="agl-tbody" hidden>/);
  assert.match(renderPlayerPeopleHtml(direct, {isOpen: () => false, query: 'mira'}), /aria-expanded="true"/, 'a search opens every folder');
  assert.match(html, /<article class="ag-card agl-person" data-person="NPC-TEST-MIRA">/);
  assert.match(html, /&lt;b&gt;\[TEST\]&lt;\/b&gt; Mira/); assert.doesNotMatch(html, /<b>/);
  assert.match(html, /agl-plink is-unknown/); assert.doesNotMatch(html, /LOC-TEST-GATE/);
  assert.doesNotMatch(html, /SECRET/); assert.doesNotMatch(html, /Appearance|Wants/);
  assert.match(renderPlayerPeopleHtml([], {}), /No people yet/); assert.match(renderPlayerPeopleHtml([], {message: 'Boom'}), /role="alert"/);
  assert.deepEqual(groupPeople([{name: 'B', group: ''}, {name: 'A', group: 'Z'}]).map(g => g.label), ['Z', 'Other people']);
  void entries;
});
test('player pane: off shows an explanation (the tab keeps its place), on loads through the api and Refresh asks again', async () => {
  const {game, access, gmSvc, mod, build} = apiWorld();
  await gmSvc.setReveal('NPC-TEST-MIRA', 'discovery', {mode: 'party'});
  const p1 = users.get('p1'); game.user = p1;
  const mine = playerView(game, access, p1);
  mod.api = build(mine);
  const pane = new PeoplePane(fakeApp(), h);
  let html = await pane.html();
  assert.match(html, /id="agl-people-search"/); assert.match(html, /data-action="people-refresh"/); assert.match(html, /\[TEST\] Mira/);
  await gmSvc.setReveal('NPC-TEST-ORIN', 'discovery', {mode: 'party'});
  assert.doesNotMatch(await pane.html(), /Orin/, 'a redraw keeps the last answer');
  await pane.onAction('people-refresh', {});
  assert.match(await pane.html(), /Orin/);
  settings.peopleForPlayers = false;
  html = await pane.html();
  assert.match(html, /People are turned off/); assert.doesNotMatch(html, /Mira|agl-people-search/);
});
test('window source: tabs Places, People, Things, Travel, GM Setup; the People switch and the copy button live in GM Setup; scroll and focus go through the window render', async () => {
  const app = fs.readFileSync(new URL('../scripts/app.mjs', import.meta.url), 'utf8');
  assert.match(app, /\['locations', 'Places', 'fa-map-location-dot'\], \['people', 'People', 'fa-address-book'\], \['things', 'Things', 'fa-gem'\]/);
  assert.match(app, /id="agl-set-people"[\s\S]*Players can see People/);
  assert.match(app, /'peopleForPlayers', peopleOn/);
  assert.match(app, /btn\('copy-people', 'Copy people reveals from Manager…'/);
  assert.match(app, /action\.startsWith\('people-'\)\) return this\.people\.onAction/);
  const ui = fs.readFileSync(new URL('../scripts/people-ui.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /\.innerHTML\s*=/, 'the pane never replaces the window body itself');
  assert.match(ui, /this\.app\.render\(\)/); assert.match(ui, /focusBack\(/);
  assert.match(ui, /syncBulk/, 'the multi-field ticks are reflected in place, without a re-render');
  const main = fs.readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /registerGM|peopleForPlayers/); assert.match(main, /CONFIG\.queries\[PEOPLE_QUERY\]/);
  assert.equal(typeof LocationsApp.showPerson, 'function');
});
test('re-render keeps the bulk ticks and the unsaved draft (the pane\'s memory, not the DOM)', async () => {
  apiWorld();
  const pane = new PeoplePane(fakeApp(), h);
  pane.select('NPC-TEST-MIRA');
  const b = pane.bulkFor('NPC-TEST-MIRA'); b.keys.add('role'); b.mode = 'actors'; b.chars.add('a1');
  pane.draft = {id: 'NPC-TEST-MIRA', learned: 'typed', notes: 'n', links: '', group: 'G', status: 'deceased', edits: {role: 'New role'}};
  pane.guard.markDirty();
  const html = await pane.html();
  assert.match(html, /data-people-bulk-key="role" checked/); assert.match(html, /Apply to 1 field/); assert.match(html, /aria-checked="true" tabindex="0" data-mode="actors"/);
  assert.match(html, />typed<\/textarea>/); assert.match(html, /value="G"/); assert.match(html, /<option value="deceased" selected>/); assert.match(html, /New role/); assert.match(html, /Unsaved changes/);
  assert.equal(pane.dirty, true);
});
test('GM actions: reveal buttons save at once through the api; saving details is a draft; hide asks first', async () => {
  const {mod} = apiWorld();
  const log = []; globalThis.ui = {notifications: {info: m => log.push(m), warn: m => log.push(m), error: m => log.push(m)}};
  const pane = new PeoplePane(fakeApp(), h);
  pane.select('NPC-TEST-MIRA');
  await pane.onAction('people-seg', {dataset: {key: 'role', mode: 'party'}});
  assert.equal(mod.api.people.get('NPC-TEST-MIRA').fields.find(f => f.key === 'role').mode, 'party');
  pane.draft = {id: 'NPC-TEST-MIRA', learned: 'L', notes: 'N', links: 'loc-test-gate junk', group: ' Ferry   folk ', status: 'unknown', edits: {}};
  await pane.onAction('people-save', {});
  const e = mod.api.people.get('NPC-TEST-MIRA');
  assert.deepEqual([e.group, e.learned, e.notes, e.life.value, e.gmLinks], ['Ferry folk', 'L', 'N', 'unknown', ['LOC-TEST-GATE']]);
  assert.match(pane.message, /Not a linkable id, left out: JUNK/);
  await assert.rejects(mod.api.people.setReveal('NPC-TEST-MIRA', 'portrayal', {mode: 'party'}), /GM-only/);
});

// ---------- 0.61.2: Foundry merges object flags, so a removed edit must be written as a deletion ----------
test('0.61.2: mergeFlag is a Foundry-like merge (removed keys survive a plain write; a -=key deletes)', () => {
  assert.deepEqual(mergeFlag({edits: {role: 'x', name: 'y'}}, {edits: {name: 'y'}}), {edits: {role: 'x', name: 'y'}}, 'a plain write keeps the old key, as in Foundry');
  assert.deepEqual(mergeFlag({edits: {role: 'x', name: 'y'}}, {edits: {name: 'y', '-=role': null}}), {edits: {name: 'y'}});
  assert.deepEqual(mergeFlag(undefined, {edits: {'-=role': null}}), {edits: {}});
});
test('0.61.2: Revert to pack text removes the stored edit (the flag merges like Foundry)', async () => {
  const {game, access} = world();
  const svc = svcFor(game, access, users.get('gm'));
  const mira = actors[0];
  await svc.setDetails('NPC-TEST-MIRA', {edits: {role: 'GM edited role', wants: 'GM wants'}});
  assert.deepEqual(mira.flags[MODULE_ID][PEOPLE_FLAG].edits, {role: 'GM edited role', wants: 'GM wants'});
  await svc.revertEdit('NPC-TEST-MIRA', 'role');
  assert.deepEqual(mira.flags[MODULE_ID][PEOPLE_FLAG].edits, {wants: 'GM wants'}, 'the reverted edit is gone from the Actor, the other stays');
  assert.ok(!JSON.stringify(mira.flags).includes('-='), 'no deletion marker is left in the stored data');
  assert.equal(svc.get('NPC-TEST-MIRA').edits?.role, undefined);
});
test('0.61.2: typing a field back to its pack text removes the stored edit', async () => {
  const {game, access} = world();
  const svc = svcFor(game, access, users.get('gm'));
  const mira = actors[0];
  await svc.setDetails('NPC-TEST-MIRA', {edits: {role: 'GM edited role'}});
  const {state} = await svc.setDetails('NPC-TEST-MIRA', {edits: {role: '[TEST] Mira role'}});
  assert.deepEqual(state.edits, {});
  assert.deepEqual(mira.flags[MODULE_ID][PEOPLE_FLAG].edits, {}, 'the pack text is stored as no edit at all');
});
test('0.61.2: replaceDelta deletes only the keys that are gone, never mutates, leaves arrays and first writes alone', async () => {
  const {replaceDelta} = await import('../scripts/people-service.mjs');
  const old = {edits: {role: 'a', name: 'b'}, links: ['LOC-A'], fields: {role: {party: true, actors: ['a1']}}};
  const next = {edits: {name: 'b'}, links: [], fields: {role: {party: false, actors: []}}};
  const before = structuredClone(next);
  assert.deepEqual(replaceDelta(old, next), {edits: {name: 'b', '-=role': null}, links: [], fields: {role: {party: false, actors: []}}});
  assert.deepEqual(next, before);
  assert.equal(replaceDelta(null, next), next, 'nothing stored yet: written as is');
  assert.deepEqual(replaceDelta({'-=x': null, a: 1}, {a: 2}), {a: 2}, 'a stray marker is not doubled');
});
