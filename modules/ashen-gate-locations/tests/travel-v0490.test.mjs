/** 0.49.0: Travel sub-tabs, the Modifiers card, the day's destination, manual condition levers, the Pathfinder. Mocked Foundry data; synthetic [TEST] names.
 *  Proves logic, markup and the permission checks, not how the real window looks or behaves. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createApi} from '../scripts/api.mjs';
import {createOverland, modifiersView, normalizePubMods} from '../scripts/overland.mjs';
import {createTravelChannel} from '../scripts/overland-socket.mjs';
import {travelHtml} from '../scripts/overland-view.mjs';
import {SOCKET} from '../scripts/party-notes.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const mod = (target, value, extra = {}) => ({target, value, label: '[TEST] x', ...extra});
const item = (id, mods) => ({id: `i-${id}`, name: `[TEST] ${id}`, type: 'feat', flags: {'ashen-gate-manager': {source: {sourceId: id, definition: {modifiers: {schema: 'ag-modifiers/0.1', scope: 'travel', list: mods}}}}}});
const actor = items => ({name: '[TEST] Ana', type: 'character', hasPlayerOwner: true, items});
const PIA = {id: 'p1', name: '[TEST] Pia', isGM: false, active: true}, CALEB = {id: 'p2', name: '[TEST] Caleb', isGM: false, active: true};
const CHAR = {p1: '[TEST] Piper the Scout', p2: '[TEST] Cal'};
const LOCS = [
  {id: 'LOC-TEST-FAR', name: '[TEST] Far Marsh', state: 'revealed', overlandConditions: {'blight-taint': 2}},
  {id: 'LOC-TEST-SEEN', name: '[TEST] Seen Hill', state: 'revealed'},
  {id: 'LOC-TEST-HID', name: '[TEST] Secret Vale', state: 'hidden'}
];
const H = {esc: v => String(v).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c])),
  btn: (action, label, {kind = '', data = {}} = {}) => `<button type="button" class="ag-btn ${kind}" data-action="${action}"${Object.entries(data).map(([k, v]) => ` data-${k}="${v}"`).join('')}>${label}</button>`};

function boot({actors = [], me = 'p1'} = {}) {
  const world = {pub: {}, sec: {}, n: 0, who: me};
  const make = isGM => createOverland({
    isGM: () => isGM, playerTravel: () => true, read: () => structuredClone(world.pub), write: async v => { world.pub = structuredClone(v); },
    readSecret: () => { if (!isGM) throw new Error('Only the GM can do that.'); return structuredClone(world.sec); },
    writeSecret: async v => { if (!isGM) throw new Error('Only the GM can do that.'); world.sec = structuredClone(v); },
    actors: () => actors, id: () => `e${++world.n}`, locations: () => (isGM ? structuredClone(LOCS) : []),
    userId: () => (isGM ? 'gm' : world.who), userLabel: id => CHAR[id] ?? '', isPlayer: id => id in CHAR,
    players: () => [PIA, CALEB].map(u => ({id: u.id, name: u.name, character: CHAR[u.id]})),
    canSee: (uid, l) => l.state === 'revealed',
    sendDeclare: async action => gmSvc.receiveDeclare(world.who === 'p1' ? PIA : CALEB, action),
    sendPropose: async locId => gmSvc.receivePropose(world.who === 'p1' ? PIA : CALEB, locId)
  });
  const gmSvc = make(true), playerSvc = make(false);
  const apiFor = (svc, isGM) => createApi({version: MODULE_VERSION, isGM: () => isGM, playerAccessEnabled: () => true, overland: svc});
  return {world, gmSvc, playerSvc, gmApi: apiFor(gmSvc, true), playerApi: apiFor(playerSvc, false)};
}

// ---- Modifiers card data ----
test('modifiers: players see conditions in play with level, a plain meaning, the party\'s totals and the steps left after mitigation', async () => {
  const cloak = item('PERK-TEST-CLOAK', [mod('condition.mitigation', 2, {applies: {condition: 'harsh-weather'}}), mod('explore.range', 1), mod('travel.efficiency', 1, {applies: {terrain: ['marsh']}})]);
  const {gmSvc, playerApi, world} = boot({actors: [actor([cloak])]});
  await gmSvc.setCondition('harsh-weather', 3); await gmSvc.setCondition('poor-visibility', 1);
  const mv = playerApi.overland.publicState().modifiers;
  assert.deepEqual(mv.conditions.map(c => [c.id, c.level, c.mitigation, c.remaining]), [['harsh-weather', 3, 2, 1], ['poor-visibility', 1, 0, 1]]);
  assert.ok(mv.conditions.every(c => c.meaning && c.label));
  assert.deepEqual(mv.bonuses.map(b => [b.label, b.value]), [['Explore range', 1], ['Travel efficiency: Marsh', 1], ['Harsh Weather mitigation', 2]]);
  assert.deepEqual(Object.keys(world.pub.mods.party).sort(), ['actions', 'efficiency', 'explore', 'mitigation', 'scout']);
});
test('modifiers: a player\'s output is built from named fields and has no GM field, item name, character or guidance', async () => {
  const cloak = item('PERK-TEST-CLOAK', [mod('condition.mitigation', 1, {applies: {condition: 'harsh-weather'}})]);
  const {gmSvc, playerApi, playerSvc, world} = boot({actors: [actor([cloak])]});
  await gmSvc.setCondition('harsh-weather', 2); await gmSvc.setMounted(true); await gmSvc.setAnnounce(true); await gmSvc.setDestination('LOC-TEST-FAR');
  const out = JSON.stringify([playerApi.overland.publicState(), playerSvc.publicState(), world.pub]);
  assert.doesNotMatch(out, /guidance|override|mounted|announce|sources|partyModifiers|\[TEST\] Ana|PERK-TEST|LOC-TEST|areaRef|destRef|proposal"/i);
  const keys = new Set(Object.keys(playerApi.overland.publicState().modifiers.conditions[0]));
  assert.deepEqual([...keys].sort(), ['id', 'label', 'level', 'meaning', 'mitigation', 'remaining']);
  assert.deepEqual(Object.keys(normalizePubMods({conditions: {'harsh-weather': 2}, party: {guidance: 'x', sources: [1]}, extra: 1})).sort(), ['conditions', 'party']);
  const html = travelHtml({state: playerApi.overland.publicState(), gm: false, userId: 'p2'}, H);
  assert.match(html, /Harsh Weather/); assert.match(html, /Level 2/);
  assert.doesNotMatch(html, /data-action="ov-cond"|ov-apply|Mounted|Announce|guidance|Override|<textarea/i);
});
test('modifiers card: name on its own line, description below it, the same for every row (also for the GM\'s six levers)', () => {
  const mv = modifiersView({'harsh-weather': 2, 'blight-taint': 1}, {mitigation: {'harsh-weather': 1}});
  const html = travelHtml({state: {day: 1, total: 3, used: 0, left: 3, requests: [], journal: [], modifiers: mv, pathfinder: null, destination: ''}, gm: false}, H);
  const rows = [...html.matchAll(/<span class="agl-condrow"><strong class="agl-condrow__name">([^<]+)<\/strong><span class="agl-condrow__text">([^<]+)<\/span>/g)];
  assert.equal(rows.length, 2, 'every row has the name, then its description');
  const css = fs.readFileSync(new URL('../styles/locations.css', import.meta.url), 'utf8');
  assert.match(css, /\.agl-condrow\s*\{[^}]*flex-direction:\s*column[^}]*text-align:\s*left/);
  const app = fs.readFileSync(new URL('../scripts/app.mjs', import.meta.url), 'utf8');
  assert.match(app, /conditions: card\('Conditions'.*agl-condrow__name.*agl-condrow__text/, 'the location detail view uses the same rows');
  assert.doesNotMatch(app, /conditions: card\('Conditions'[^\n]*<small>/);
});

// ---- destination and manual levers ----
test('the day\'s destination is set once by the GM; players read its name, or "Unknown area" when not revealed; New day clears it', async () => {
  const {gmSvc, playerApi, world} = boot();
  assert.equal(playerApi.overland.publicState().destination, '');
  await gmSvc.setDestination('LOC-TEST-SEEN'); assert.equal(playerApi.overland.publicState().destination, '[TEST] Seen Hill');
  await gmSvc.setDestination('LOC-TEST-HID'); assert.equal(playerApi.overland.publicState().destination, 'Unknown area');
  assert.doesNotMatch(JSON.stringify(world.pub), /Secret Vale|LOC-TEST/);
  assert.equal(gmSvc.previewAction({action: 'travel'}).destination.id, 'LOC-TEST-HID', 'Travel uses it without asking again');
  assert.equal(gmSvc.previewAction({action: 'travel', destination: 'LOC-TEST-FAR'}).destination.id, 'LOC-TEST-FAR', 'the API can still name another');
  await gmSvc.setDestination('other'); assert.equal(gmSvc.state().destination.kind, 'other');
  await gmSvc.setDestination(null); assert.equal(gmSvc.state().destination, null);
  await gmSvc.setDestination('LOC-TEST-SEEN'); const st = await gmSvc.newDay(); assert.equal(st.destination, null); assert.equal(playerApi.overland.publicState().destination, '');
  await assert.rejects(gmSvc.setDestination('LOC-NOPE'), /not one of your/);
});
test('conditions are manual levers: a destination never changes them; Apply copies a place\'s; the GM Setup switch is off by default', async () => {
  const { gmSvc } = boot();
  await gmSvc.setCondition('ashen-menace', 1); await gmSvc.setDestination('LOC-TEST-FAR');
  assert.deepEqual([gmSvc.state().conditions['ashen-menace'], gmSvc.state().conditions['blight-taint']], [1, 0]);
  assert.deepEqual(gmSvc.state().applyFrom, {id: 'LOC-TEST-FAR', name: '[TEST] Far Marsh', any: true});
  const st = await gmSvc.applyPlaceConditions();
  assert.deepEqual([st.conditions['blight-taint'], st.conditions['ashen-menace']], [2, 0], 'Apply sets all six from the place');
  const html = travelHtml({state: st, mods: gmSvc.partyModifiers(), gm: true, areas: gmSvc.areas()}, H);
  assert.match(html, /Apply conditions from \[TEST\] Far Marsh/);
  const none = boot(); await none.gmSvc.setDestination('LOC-TEST-SEEN');
  assert.doesNotMatch(travelHtml({state: none.gmSvc.state(), mods: none.gmSvc.partyModifiers(), gm: true, areas: none.gmSvc.areas()}, H), /ov-apply/, 'nothing saved there: no button');
  const src = fs.readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(src, /'travelAutoConditions'[\s\S]{0,160}default: false/);
});

// ---- Pathfinder ----
test('Pathfinder: shown by character name; only they (and the GM) can ask; another player is refused in the service, the api and on the GM client', async () => {
  const { gmSvc, playerSvc, playerApi, world } = boot({me: 'p2'});
  assert.equal(gmSvc.state().players.length, 2);
  await gmSvc.setPathfinder('p1');
  const ps = playerApi.overland.publicState();
  assert.deepEqual([ps.pathfinder, ps.canAsk], [{userId: 'p1', name: '[TEST] Piper the Scout'}, false]);
  await assert.rejects(playerApi.overland.declare('scout'), /Only \[TEST\] Piper the Scout can ask/);
  await assert.rejects(gmSvc.receiveDeclare(CALEB, 'scout'), /Only \[TEST\] Piper the Scout can ask/);
  assert.deepEqual(world.pub.requests ?? [], []);
  world.who = 'p1';
  assert.equal(playerApi.overland.publicState().canAsk, true);
  await playerApi.overland.declare('scout'); assert.equal(playerSvc.publicState().requests.length, 1);
  await gmSvc.setPathfinder(null);
  world.who = 'p2'; await playerApi.overland.declare('explore'); assert.equal(gmSvc.state().requests.length, 2, 'no Pathfinder: any player can ask, as before');
  await assert.rejects(gmSvc.setPathfinder('nobody'), /one of the players/);
  await assert.rejects(playerSvc.setPathfinder('p1'), /Only the GM/);
});
test('Pathfinder persists across days; the GM can change or clear it; they never lose their request rights by a New day', async () => {
  const { gmSvc, playerApi, world } = boot();
  await gmSvc.setPathfinder('p1'); await gmSvc.newDay(); await gmSvc.newDay();
  assert.equal(playerApi.overland.publicState().pathfinder.userId, 'p1');
  await gmSvc.setPathfinder('p2'); assert.equal(world.pub.pathfinder, 'p2');
  await gmSvc.setPathfinder(null); assert.equal(playerApi.overland.publicState().pathfinder, null);
});
test('Pathfinder proposes the destination from places they can see; the GM confirms or dismisses; others and hidden places are refused', async () => {
  const { gmSvc, playerApi, world } = boot({me: 'p2'});
  await assert.rejects(playerApi.overland.propose('LOC-TEST-SEEN'), /not picked a Pathfinder/);
  await gmSvc.setPathfinder('p1');
  await assert.rejects(playerApi.overland.propose('LOC-TEST-SEEN'), /Only \[TEST\] Piper the Scout can propose/);
  await assert.rejects(gmSvc.receivePropose(CALEB, 'LOC-TEST-SEEN'), /Only .* can propose/);
  world.who = 'p1';
  await assert.rejects(playerApi.overland.propose('LOC-TEST-HID'), /not one you can see/);
  await assert.rejects(playerApi.overland.propose('bogus'), /Choose a place/);
  await playerApi.overland.propose('LOC-TEST-SEEN');
  assert.equal(playerApi.overland.publicState().proposalBy, 'p1');
  assert.doesNotMatch(JSON.stringify(world.pub), /Seen Hill|LOC-TEST/, 'the public setting says only who proposed');
  assert.deepEqual([gmSvc.state().proposal.locName, gmSvc.state().destination], ['[TEST] Seen Hill', null]);
  const html = travelHtml({state: gmSvc.state(), mods: gmSvc.partyModifiers(), gm: true, areas: gmSvc.areas()}, H);
  assert.match(html, /proposes <strong>\[TEST\] Seen Hill/); assert.match(html, /data-action="ov-prop-ok"/);
  const st = await gmSvc.confirmProposal(); assert.deepEqual([st.destination.id, st.proposal], ['LOC-TEST-SEEN', null]);
  await playerApi.overland.propose('LOC-TEST-FAR'); await gmSvc.dismissProposal(); assert.equal(gmSvc.state().proposal, null);
  await assert.rejects(gmSvc.confirmProposal(), /no proposal/);
  await assert.rejects(boot().gmApi.overland.propose('LOC-TEST-SEEN'), /GM sets the destination/);
});
test('Pathfinder markup: other players see read-only buttons and "Only <name> can ask"; the Pathfinder gets Propose', async () => {
  const { gmSvc, playerApi, world } = boot({me: 'p2'});
  await gmSvc.setPathfinder('p1');
  const html = travelHtml({state: playerApi.overland.publicState(), gm: false, userId: 'p2'}, H);
  assert.match(html, /Only \[TEST\] Piper the Scout can ask\./); assert.match(html, /<button type="button" disabled class="ag-btn "|<button type="button" disabled/);
  assert.equal((html.match(/data-action="ov-card"/g) ?? []).length, 3);
  assert.doesNotMatch(html, /ov-propose|ov-declare/);
  world.who = 'p1';
  const mine = travelHtml({state: playerApi.overland.publicState(), gm: false, userId: 'p1', groups: [{id: 'known', label: 'Known places', places: [{ref: 'LOC-TEST-SEEN', name: '[TEST] Seen Hill'}]}]}, H);
  assert.doesNotMatch(mine, /Only .* can ask/); assert.match(mine, /id="agl-ov-prop"/); assert.match(mine, /data-action="ov-propose"/);
});
test('socket: asks and proposals travel over the shared channel; the GM client re-checks the Pathfinder', async () => {
  class Users extends Map { *[Symbol.iterator]() { yield* this.values(); } }
  const sent = [], { gmSvc, world } = boot();
  const users = new Users([['gm', {isGM: true, id: 'gm', active: true}], ['p1', PIA], ['p2', CALEB]]);
  const ch = createTravelChannel({users, currentUser: () => users.get('gm'), isPrimaryGM: () => true, service: gmSvc, socket: {emit: (...a) => sent.push(a)}});
  await gmSvc.setPathfinder('p1');
  const warn = console.warn; console.warn = () => {};
  try {
    await ch.onSocket({type: 'travel-propose', requestId: 'a', userId: 'p2', locId: 'LOC-TEST-SEEN'}, 'p2');
    assert.equal(sent.at(-1)[1].ok, false); assert.match(sent.at(-1)[1].message, /Only .* can propose/);
    await ch.onSocket({type: 'travel-declare', requestId: 'b', userId: 'p2', action: 'scout'}, 'p2');
    assert.match(sent.at(-1)[1].message, /Only .* can ask/);
    await ch.onSocket({type: 'travel-propose', requestId: 'c', userId: 'p1', locId: 'LOC-TEST-SEEN'}, 'p1');
    assert.deepEqual([sent.at(-1)[0], sent.at(-1)[1].ok], [SOCKET, true]);
  } finally { console.warn = warn; }
  assert.equal(world.pub.proposalBy, 'p1');
});

// ---- the window: sub-tabs, no scroll jump ----
test('window: the Travel sub-tabs redraw only the Travel pane (scroll and focus kept); the settings sub-tab is GM only', () => {
  const app = fs.readFileSync(new URL('../scripts/app.mjs', import.meta.url), 'utf8');
  const handler = app.slice(app.indexOf("'.agl-overland .ag-tabs--sub [data-tab]'"), app.indexOf("// 0.19.0 (LOC-A11Y-06)"));
  assert.match(handler, /redrawTravel\(/); assert.doesNotMatch(handler, /this\.render\(/);
  assert.match(app, /keepScroll\(pane, \(\) => \{ pane\.innerHTML = this\.travelPane\(\)/);
  assert.match(app, /v === 'journal' \|\| \(v === 'settings' && this\.gm\)/, 'a player can never land on Settings');
  const { gmSvc } = boot();
  const player = travelHtml({state: {...gmSvc.state(), pathfinder: null, destination: ''}, gm: false, sub: 'settings'}, H);
  assert.doesNotMatch(player, /data-tab="settings"|agl-ov-mounted/);
});
