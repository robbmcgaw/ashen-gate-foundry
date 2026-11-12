/**
 * Travel, the next set (F8 arrival scenes, F9 weather roll, F10 encounter check and Reveal here, F11 Scout target, F14 chat cards, F15 request ids).
 * Whole flows through the real Travel service, the real socket channel and the real API, one GM client and several player clients in one process,
 * as in travel-scenarios.test.mjs: a fake socket bus that delivers addressed messages with the sender's id, a world setting replaced on write, the
 * GM Data Journal whose update MERGES flags, a fake server clock, fake roll tables, a fake Quest Log API and a chat log that records whispers.
 * Reveals go through the real api.setLocationState (the Codex's publish path). Synthetic [TEST] data. These prove logic and permissions, not the live window.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {Journal} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {createOverland} from '../scripts/overland.mjs';
import {createTravelChannel} from '../scripts/overland-socket.mjs';
import {inAudience, normalizeLocation} from '../scripts/model.mjs';
import {chatCardHtml} from '../scripts/overland-view.mjs';

const MOD = 'ashen-gate-locations';
class Users extends Map { *[Symbol.iterator]() { yield* this.values(); } }
const GM = {id: 'gm', name: 'GM', isGM: true, active: true};
const P1 = {id: 'p1', name: '[TEST] Pia', character: '[TEST] Piper', isGM: false, active: true};
const P2 = {id: 'p2', name: '[TEST] Caleb', character: '[TEST] Cal', isGM: false, active: true};
const everyone = {mode: 'everyone', userIds: []};
export const LOCS = [
  {id: 'LOC-TEST-MARCH', name: '[TEST] Grey March', state: 'revealed', isRegion: true, pinKey: 'pkmarch00010', audience: everyone,
    rollTables: [{id: 'tw', name: '[TEST] March weather', uuid: 'RollTable.weather'}, {id: 'te', name: '[TEST] March encounters', uuid: 'RollTable.enc'}]},
  {id: 'LOC-TEST-CAMP', name: '[TEST] Camp', state: 'revealed', pinKey: 'pkcamp000010', audience: everyone, type: 'Camp', parentLocationId: 'LOC-TEST-MARCH'},
  {id: 'LOC-TEST-FORD', name: '[TEST] Ford', state: 'revealed', pinKey: 'pkford000010', audience: everyone, type: 'Marsh', parentLocationId: 'LOC-TEST-MARCH',
    sceneUuids: ['Scene.ford', 'Scene.ford2'], related: [{locationId: 'LOC-TEST-TOWER'}], rollTables: [{id: 'tf', name: '[TEST] Ford wanderers', uuid: 'RollTable.ford'}]},
  {id: 'LOC-TEST-MIST', name: '[TEST] Mist Vale', state: 'unidentified', unidentifiedLabel: '[TEST] Odd lights', pinKey: 'pkmist000010', audience: everyone, parentLocationId: 'LOC-TEST-FORD'},
  {id: 'LOC-TEST-HOLLOW', name: '[TEST] Hollow Shrine', state: 'hidden', pinKey: 'pkhollow0010', audience: everyone, parentLocationId: 'LOC-TEST-FORD'},
  {id: 'LOC-TEST-TOWER', name: '[TEST] Drowned Tower', state: 'hidden', pinKey: 'pktower00010', audience: everyone},
  {id: 'LOC-TEST-DEEP', name: '[TEST] Deep Cellar', state: 'hidden', pinKey: 'pkdeep000010', audience: everyone, parentLocationId: 'LOC-TEST-HOLLOW'},
  {id: 'LOC-TEST-OWN', name: '[TEST] Piper Hideout', state: 'revealed', pinKey: 'pkown0000010', audience: {mode: 'selected', userIds: ['p1']}, sceneUuids: ['Scene.own']}
].map(l => ({...normalizeLocation(l), published: l.state === 'hidden' ? null : {}}));

/** A socket bus: emit(event, msg, {recipients}) reaches only the named clients, a moment later, with the sender's id. `hold` keeps messages to the GM back. */
function bus() {
  const channels = new Map(), log = [], held = [];
  const deliver = (to, msg, from) => { const ch = channels.get(to); if (ch) setImmediate(() => ch.onSocket(structuredClone(msg), from)); };
  const b = {channels, log, held, hold: false,
    release: () => { for (const h of held.splice(0)) deliver(h.to, h.msg, h.from); },
    socketFor: from => ({emit: (event, msg, opts) => {
      log.push({from, type: msg.type, to: opts?.recipients ?? null, msg: structuredClone(msg)});
      for (const to of opts?.recipients ?? []) { if (b.hold && to === 'gm') held.push({to, msg, from}); else deliver(to, msg, from); }
    }})};
  return b;
}

/** The player's own views (what readViews() gives a player). */
const viewsFor = (world, userId) => world.locs.filter(l => !l.archived && inAudience(l, userId) && l.state !== 'hidden')
  .map(l => (l.state === 'revealed' ? {key: l.pinKey, id: l.id, state: 'revealed', name: l.name, ...(l.sceneUuids.length ? {travelScenes: l.sceneUuids} : {})} : {key: l.pinKey, state: 'unidentified', name: l.unidentifiedLabel}));

/** Quest Log's public views: party and individual quests, objectives already filtered to what players may read (Quest Log does that). */
const QUESTS = [
  {id: 'QUEST-TEST-LAMP', name: '[TEST] The Lost Lamp', scope: 'party', status: 'Active', objectives: [{key: 'find', goal: '[TEST] Find the lamp', complete: false, failed: false}, {key: 'done', goal: '[TEST] Old step', complete: true, failed: false}]},
  {id: 'QUEST-TEST-SOLO', name: '[TEST] Piper\'s Secret', scope: 'individual', actorId: 'a1', status: 'Active', objectives: [{key: 'x', goal: '[TEST] Private goal', complete: false, failed: false}]},
  {id: 'QUEST-TEST-OVER', name: '[TEST] Finished Job', scope: 'party', status: 'Completed', objectives: [{key: 'y', goal: '[TEST] Long done', complete: true, failed: false}]}
];

const SCENES = {'Scene.ford': {id: 'ford', name: '[TEST] Ford at dusk'}, 'Scene.ford2': {id: 'ford2', name: '[TEST] Ford, the far bank'}, 'Scene.own': {id: 'own', name: '[TEST] Hideout'}};

export function table({quests = true, gmConnected = true, timeout = 300} = {}) {
  const world = {pub: {}, gmData: new Journal({flags: {}}), access: true, travel: true, n: 0, clock: 1_000_000, locs: structuredClone(LOCS), chat: [], draws: [], activated: [], viewed: [],
    tableResults: {'RollTable.weather': ['[TEST] Sleet from the north'], 'RollTable.enc': ['[TEST] 2 grey wolves'], 'RollTable.ford': ['[TEST] A ferryman']}, gmWrite: null};
  const users = new Users([['gm', {...GM, active: gmConnected}], ['p1', P1], ['p2', P2]]);
  const b = bus();
  const clients = {};
  const scene = uuid => {
    const s = SCENES[uuid];
    if (!s) return null;
    return {...s, uuid, navigation: false, view: async () => { world.viewed.push(uuid); }, activate: async () => { world.activated.push(uuid); }, testUserPermission: () => false};
  };
  for (const me of users.keys()) {
    const isGM = users.get(me).isGM;
    const questApi = quests ? {listVisible: () => structuredClone(QUESTS.filter(q => isGM || q.scope === 'party' || me === 'p1'))} : null;
    let apiRef = null;
    const svc = createOverland({
      isGM: () => isGM, playerTravel: () => world.travel, playerAccess: () => world.access,
      read: () => structuredClone(world.pub), write: async v => { if (world.gmWrite) await world.gmWrite(); world.pub = structuredClone(v); },
      readSecret: () => { if (!isGM) throw new Error('Only the GM can do that.'); return structuredClone(world.gmData.flags?.[MOD]?.overland ?? {}); },
      writeSecret: async v => { if (!isGM) throw new Error('Only the GM can do that.'); await world.gmData.update({[`flags.${MOD}.overland`]: v}); },
      locations: () => (isGM ? structuredClone(world.locs) : []), actors: () => [], id: () => `e${++world.n}`,
      userId: () => me, userLabel: id => users.get(id)?.character || users.get(id)?.name || '',
      isPlayer: id => !!users.get(id) && !users.get(id).isGM,
      players: () => [...users.values()].filter(u => !u.isGM).map(u => ({id: u.id, name: u.name, character: u.character ?? ''})),
      canSee: (uid, l) => l.state === 'revealed' && inAudience(l, uid),
      sendDeclare: (a, o) => clients[me].channel.send(a, o), sendPropose: k => clients[me].channel.propose(k),
      announce: async (text, card) => { world.chat.push({text, card, whisper: null}); },
      quests: () => questApi,
      drawTable: async (uuid, {whisper = false} = {}) => {
        if (!isGM) throw new Error('Only the GM can do that.');
        const results = world.tableResults[uuid];
        if (!results) throw new Error('That roll table no longer exists.');
        world.draws.push({uuid, whisper});
        if (whisper) world.chat.push({text: results.join('; '), card: null, whisper: ['gm']});
        return {results: [...results]};
      },
      reveal: (id, state) => apiRef.setLocationState(id, state)
    });
    const channel = createTravelChannel({users, currentUser: () => users.get(me), isPrimaryGM: () => isGM, service: svc, socket: b.socketFor(me), timeout, randomId: () => `rq${++world.n}`, now: () => world.clock});
    if (me !== 'gm' || gmConnected) b.channels.set(me, channel);
    const api = createApi({version: '0.0.0-test', isGM: () => isGM, playerAccessEnabled: () => world.access, overland: svc, readViews: () => viewsFor(world, me), quests: () => questApi,
      readAll: () => (isGM ? world.locs : []), writeAll: async all => { if (!isGM) throw new Error('Only the GM can do that.'); world.locs = structuredClone(all); },
      currentUser: () => users.get(me), resolveScene: scene, sceneState: () => ({viewingId: null, loading: false, ready: false})});
    apiRef = api;
    clients[me] = {svc, channel, api, o: api.overland};
  }
  const quiet = async fn => { const w = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = w; } };
  return {world, users, bus: b, clients, gm: clients.gm.o, gs: clients.gm.svc, gapi: clients.gm.api, p1: clients.p1.o, p2: clients.p2.o, quiet};
}
const tick = () => new Promise(r => setImmediate(r));
const later = ms => new Promise(r => setTimeout(r, ms));
/** Every string anywhere in a value, for "never in the world setting" checks. */
const text = v => JSON.stringify(v);

// ------------------------------------------------------------------------------------------------ F15 request ids that survive a timeout
test('F15: a request that reaches the GM after the player gave up changes nothing, so "Nothing was changed" is true', async () => {
  const t = table();
  t.bus.hold = true;                                     // the GM client is slow to receive (reloading, a busy tab)
  const asked = t.p1.declare('scout');
  await assert.rejects(asked, /did not answer\. Nothing was changed/);
  t.world.clock += 400;                                  // the server clock moved on as far as the player's wait (300 ms) and more
  t.bus.hold = false; t.bus.release();
  await t.quiet(async () => { await tick(); await tick(); await tick(); });
  assert.deepEqual(t.gm.state().requests, [], 'the late request was not added');
  const receipt = t.bus.log.find(m => m.type === 'travel-receipt');
  assert.equal(receipt.msg.ok, false); assert.match(receipt.msg.message, /too late\. Nothing was changed/);
});

test('F15: the GM client re-checks the deadline right before it writes (a request that waited behind a slow write is refused)', async () => {
  const t = table();
  let open; const gate = new Promise(r => { open = r; });
  t.world.gmWrite = () => gate;                          // the GM's first write hangs
  const slow = t.gs.setCondition('hard-ground', 1);      // ... and holds the Travel queue
  const asked = t.p1.declare('explore');
  await tick(); await tick();
  t.world.clock += 290;                                  // inside the 300 ms wait, but past the GM's deadline (wait minus the margin)
  t.world.gmWrite = null; open();
  await slow;
  await t.quiet(() => assert.rejects(asked, /too late/));
  assert.deepEqual(t.gm.state().requests, [], 'nothing was added');
});

test('F15: a request carries its id and send time; the same id delivered twice is handled once; an older client without a time still works', async () => {
  const t = table();
  await t.p1.declare('scout');
  const sent = t.bus.log.find(m => m.type === 'travel-declare').msg;
  assert.match(sent.requestId, /^rq\d+$/); assert.equal(sent.sentAt, t.world.clock); assert.equal(sent.ttl, 300);
  const q = t.gm.state().requests[0];
  assert.equal(q.rid, sent.requestId, 'the waiting request keeps the id');
  // A replay of the same message: no second receipt, nothing changes (the player asked for Scout; a replayed copy now says Travel).
  const before = t.bus.log.filter(m => m.type === 'travel-receipt').length;
  await t.clients.gm.channel.onSocket({...sent, action: 'travel'}, 'p1');
  assert.equal(t.bus.log.filter(m => m.type === 'travel-receipt').length, before, 'no second receipt');
  assert.equal(t.gm.state().requests[0].action, 'scout', 'the replay changed nothing');
  // A message from an older player client (no sentAt) is still accepted.
  const {sentAt, ttl, ...old} = {...sent, requestId: 'old-1', userId: 'p2', action: 'explore'};
  await t.clients.gm.channel.onSocket(old, 'p2');
  assert.deepEqual(t.gm.state().requests.map(r => [r.userId, r.action]).sort(), [['p1', 'scout'], ['p2', 'explore']]);
  // Players never see request ids in their copy.
  assert.ok(t.p2.publicState().requests.every(r => !('rid' in r)));
});

test('F15: Take Action on an old copy of a request is refused when the player asked again for the same action', async () => {
  const t = table();
  await t.p1.declare('explore');
  const first = t.gm.state().requests[0].rid;
  await t.p1.declare('explore');                         // asked again: a new request id
  await assert.rejects(t.gm.resolveAction({action: 'explore', requestUserId: 'p1', requestId: first}), /asked again/);
  assert.equal(t.gm.state().left, 3, 'nothing was spent');
  const now = t.gm.state().requests[0].rid;
  const r = await t.gm.resolveAction({action: 'explore', requestUserId: 'p1', requestId: now});
  assert.equal(r.state.left, 2);
});

// ------------------------------------------------------------------------------------------------ F14 per-action chat cards
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

test('F14: with Announce on each action posts a short card: action, the place as players see it, cost, actions left and the GM\'s words', async () => {
  const t = table();
  await t.gs.setAnnounce(true); await t.gs.setArea('LOC-TEST-CAMP'); await t.gm.setCondition('hard-ground', 2); await t.gm.setDestination('LOC-TEST-FORD');
  await t.p1.declare('travel');
  await t.gm.resolveAction({action: 'travel', requestUserId: 'p1', text: '[TEST] Knee-deep mud.'});
  const {text: line, card} = t.world.chat.at(-1);
  assert.equal(line, 'Travel: the party uses 2 travel actions (1 left today).', 'the one-line fallback stays');
  assert.deepEqual(card, {kind: 'travel', label: 'Travel', day: 1, area: '[TEST] Ford', cost: 2, left: 1, total: 3, text: '[TEST] Knee-deep mud.', by: '[TEST] Piper'});
  const html = chatCardHtml(card, esc);
  for (const bit of ['Travel', 'Day 1', '[TEST] Ford', '2 actions', '1 of 3 left today', '[TEST] Knee-deep mud.', 'Asked by [TEST] Piper']) assert.ok(html.includes(esc(bit)), bit);
  // Explore in a hidden area: the card names it as players do ("Unknown area"), never the real name.
  await t.gs.setArea('LOC-TEST-HOLLOW');
  await t.gm.resolveAction({action: 'explore', text: ''});
  const hidden = t.world.chat.at(-1).card;
  assert.equal(hidden.area, 'Unknown area');
  assert.ok(!text(t.world.chat).includes('Hollow Shrine'), 'no hidden name in any chat card');
  assert.ok(!chatCardHtml(hidden, esc).includes('<p></p>'), 'empty lines are left out');
});

test('F14: Announce off posts nothing; the card says no more than the public Journal card', async () => {
  const t = table();
  await t.gm.resolveAction({action: 'scout', text: '[TEST] North-east.'});
  assert.deepEqual(t.world.chat, []);
  await t.gs.setAnnounce(true);
  await t.gm.resolveAction({action: 'scout', text: '[TEST] Still north-east.'});
  const card = t.world.chat.at(-1).card, entry = t.p1.publicState().journal.at(-1);
  assert.deepEqual([card.kind, card.day, card.area, card.cost, card.text], [entry.kind, entry.day, entry.area ?? '', entry.cost, entry.text], 'the journal card\'s own fields');
  assert.deepEqual(Object.keys(card).sort(), ['area', 'by', 'cost', 'day', 'kind', 'label', 'left', 'text', 'total']);
  assert.ok(!/severity|guidance|mounted|override|LOC-/i.test(text(card)), 'nothing GM-only');
});

// ------------------------------------------------------------------------------------------------ F11 Scout aims at something
test('F11: the Pathfinder\'s Scout looks for a place on the Travel list (masked name, opaque key) and the journal card says "Scouted for <masked name>"', async () => {
  const t = table();
  await t.gm.setPathfinder('p1');
  await t.gm.setTravelList([{id: 'LOC-TEST-FORD'}, {id: 'LOC-TEST-MIST'}, {id: 'LOC-TEST-HOLLOW', rumor: '[TEST] Smoke on the ridge'}]);
  await t.gs.setArea('LOC-TEST-CAMP');
  const {groups} = t.p1.scoutTargets();
  assert.deepEqual(groups.map(g => [g.id, g.places.map(p => p.name)]), [['known', ['[TEST] Ford']], ['heard', ['[TEST] Odd lights']], ['rumor', ['[TEST] Smoke on the ridge']], ['quest', ['[TEST] The Lost Lamp: [TEST] Find the lamp']]]);
  const rumor = groups.find(g => g.id === 'rumor').places[0].ref;
  assert.match(rumor, /^tk/, 'an opaque Travel list key');
  await t.p1.declare('scout', {target: rumor});
  assert.equal(t.p2.publicState().requests[0].targetName, '[TEST] Smoke on the ridge', 'everyone reads the rumor label only');
  assert.ok(!text(t.world.pub).includes('Hollow Shrine'), 'no real name in the world setting');
  assert.ok(!text(t.world.pub.requests).includes(rumor), 'the request carries the masked name only; the key stays in the GM-only store');
  assert.deepEqual(t.world.gmData.flags[MOD].overland.askTargets.map(x => x.key), [rumor]);
  const pv = t.gm.previewAction({action: 'scout', requestUserId: 'p1'});
  assert.deepEqual([pv.target.name, pv.target.shownAs], ['[TEST] Hollow Shrine', '[TEST] Smoke on the ridge'], 'the GM sees the real name and what players see');
  await t.gm.resolveAction({action: 'scout', requestUserId: 'p1', text: '[TEST] Smoke, north-east.'});
  const entry = t.p2.publicState().journal.at(-1);
  assert.deepEqual([entry.kind, entry.target, entry.text], ['scout', '[TEST] Smoke on the ridge', '[TEST] Smoke, north-east.']);
  assert.deepEqual(t.world.gmData.flags[MOD].overland.askTargets, [], 'the stored target goes with the request');
});

test('F11: a quest objective target needs Quest Log; only party quests and open objectives; anything else is refused on both clients', async () => {
  const t = table();
  const quest = t.p1.scoutTargets().groups.find(g => g.id === 'quest').places;
  assert.deepEqual(quest, [{ref: 'q:QUEST-TEST-LAMP:find', name: '[TEST] The Lost Lamp: [TEST] Find the lamp'}], 'no individual quest, no done objective, no finished quest');
  await t.p1.declare('scout', {target: 'q:QUEST-TEST-LAMP:find'});
  const r = await t.gm.resolveAction({action: 'scout', requestUserId: 'p1'});
  assert.equal(r.entry.target, '[TEST] The Lost Lamp: [TEST] Find the lamp');
  // Piper's own individual quest is never a target: the journal is public.
  await t.quiet(() => assert.rejects(t.p1.declare('scout', {target: 'q:QUEST-TEST-SOLO:x'}), /isn't something the party can scout for/));
  await t.quiet(() => assert.rejects(t.clients.p1.channel.send('scout', {target: 'q:QUEST-TEST-LAMP:done'}), /scout for/, 'a done objective, straight over the socket'));
  await t.quiet(() => assert.rejects(t.clients.p1.channel.send('scout', {target: 'LOC-TEST-HOLLOW'}), /scout for/, 'a hidden place by its real id'));
  await t.quiet(() => assert.rejects(t.clients.p1.channel.send('scout', {target: 'LOC-TEST-OWN'}).then(() => t.clients.p2.channel.send('scout', {target: 'LOC-TEST-OWN'})), /scout for/, 'a place another player cannot see'));
  await assert.rejects(t.p1.declare('travel', {target: 'q:QUEST-TEST-LAMP:find'}), /scout for/, 'only Scout takes a target');
  // Without Quest Log there are no quest targets and a quest key is refused.
  const bare = table({quests: false});
  assert.equal(bare.p1.scoutTargets().groups.some(g => g.id === 'quest'), false);
  await bare.quiet(() => assert.rejects(bare.clients.p1.channel.send('scout', {target: 'q:QUEST-TEST-LAMP:find'}), /scout for/));
});

test('F11: the GM picks a target for a direct Scout, or changes the player\'s; "Nothing in particular" clears it; precision is shown against it', async () => {
  const t = table();
  await t.gs.setArea('LOC-TEST-CAMP');
  const options = t.gm.scoutTargets().groups;
  assert.deepEqual(options.map(g => g.id), ['places', 'quest']);
  assert.ok(options[0].places.every(p => p.shownAs), 'each place says what players see');
  assert.ok(!options[0].places.some(p => p.name.includes('Hideout')), 'no Selected-players place: the journal is public');
  const pv = t.gm.previewAction({action: 'scout', target: 'LOC-TEST-FORD'});
  assert.equal(pv.target.name, '[TEST] Ford');
  await t.p1.declare('scout', {target: 'LOC-TEST-FORD'});
  assert.equal(t.gm.previewAction({action: 'scout', requestUserId: 'p1', target: ''}).target, null);
  const r = await t.gm.resolveAction({action: 'scout', requestUserId: 'p1', target: ''});
  assert.equal(r.entry.target, undefined, 'no target, no "Scouted for"');
  assert.throws(() => t.p1.scoutTargets && t.clients.p1.svc.scoutTargets(), /Only the GM/);
});

// ------------------------------------------------------------------------------------------------ F10 encounter check and Reveal here
test('F10: Check for an encounter uses the place\'s table, else its Region\'s; Roll it is a GM-only whisper; players get no table, no roll, no result', async () => {
  const t = table();
  await t.gs.setArea('LOC-TEST-CAMP');
  assert.equal(t.gm.previewAction({action: 'explore'}).encounterTable, null, 'no table picked yet');
  await assert.rejects(t.gm.rollEncounter({action: 'explore'}), /No encounter table/);
  await t.gm.setTableRole('LOC-TEST-MARCH', 'encounter', 'te');
  assert.deepEqual(t.gm.previewAction({action: 'explore'}).encounterTable, {uuid: 'RollTable.enc', name: '[TEST] March encounters', place: '[TEST] Grey March'}, 'the Camp uses its Region\'s table');
  await t.gm.setTableRole('LOC-TEST-FORD', 'encounter', 'tf');
  await t.gm.setDestination('LOC-TEST-FORD');
  assert.equal(t.gm.previewAction({action: 'travel'}).encounterTable.name, '[TEST] Ford wanderers', 'a place\'s own table wins');
  const roll = await t.gm.rollEncounter({action: 'explore'});
  assert.deepEqual(roll, {table: '[TEST] March encounters', place: '[TEST] Grey March', results: ['[TEST] 2 grey wolves']});
  assert.deepEqual(t.world.chat.at(-1).whisper, ['gm'], 'a whisper to the GM');
  assert.deepEqual(t.world.draws.at(-1), {uuid: 'RollTable.enc', whisper: true});
  // Players: no table, no roll, nothing in the world setting.
  await assert.rejects(t.p1.rollEncounter({action: 'explore'}), /Only the GM/);
  await assert.rejects(t.p1.setTableRole('LOC-TEST-MARCH', 'encounter', 'te'), /Only the GM/);
  assert.throws(() => t.p1.previewAction({action: 'explore'}), /Only the GM/);
  assert.throws(() => t.p1.tableRoles(), /Only the GM/);
  for (const bit of ['RollTable', 'grey wolves', 'March encounters', 'Ford wanderers']) assert.ok(!text(t.world.pub).includes(bit), bit);
  // Recording it: "Encounter" plus only the words the GM typed.
  await t.gs.setAnnounce(true);
  const r = await t.gm.resolveAction({action: 'explore', encounter: {record: true, text: '[TEST] Wolves at dusk; driven off.'}});
  const entry = t.p1.publicState().journal.at(-1);
  assert.deepEqual([entry.encounter, entry.encounterText], [true, '[TEST] Wolves at dusk; driven off.']);
  assert.equal(t.world.chat.at(-1).card.encounterText, '[TEST] Wolves at dusk; driven off.');
  await t.gm.resolveAction({action: 'explore', encounter: {record: true}});
  assert.deepEqual(Object.keys(t.p1.publicState().journal.at(-1)).filter(k => k.startsWith('encounter')), ['encounter'], 'no text unless typed');
  assert.ok(!text(t.world.pub).includes('grey wolves'), 'the roll result itself never reaches the journal');
  assert.equal(r.state.left, 2);
});

test('F10: Reveal here… lists Hidden and Unidentified places inside the area and linked to it; ticking reveals them on Take Action through setLocationState', async () => {
  const t = table();
  await t.gm.setPathfinder('p1');
  await t.gm.setTravelList([{id: 'LOC-TEST-FORD'}, {id: 'LOC-TEST-MIST'}]);
  await t.gs.setArea('LOC-TEST-FORD');
  const pv = t.gm.previewAction({action: 'scout'});
  assert.deepEqual(pv.revealable.map(p => [p.name, p.state, p.via, p.options.join('|')]), [
    ['[TEST] Deep Cellar', 'hidden', 'inside', 'unidentified|revealed'], ['[TEST] Drowned Tower', 'hidden', 'linked', 'unidentified|revealed'],
    ['[TEST] Hollow Shrine', 'hidden', 'inside', 'unidentified|revealed'], ['[TEST] Mist Vale', 'unidentified', 'inside', 'revealed']]);
  assert.deepEqual(t.p1.places().groups.map(g => [g.id, g.places.map(p => p.name)]), [['known', ['[TEST] Ford']], ['heard', ['[TEST] Odd lights']]]);
  // A bad pick spends nothing.
  await assert.rejects(t.gm.resolveAction({action: 'scout', reveal: [{id: 'LOC-TEST-CAMP', state: 'revealed'}]}), /cannot be revealed from here/);
  await assert.rejects(t.gm.resolveAction({action: 'scout', reveal: [{id: 'LOC-TEST-MIST', state: 'unidentified'}]}), /cannot be revealed/);
  assert.equal(t.gm.state().left, 3);
  const r = await t.gm.resolveAction({action: 'scout', reveal: [{id: 'LOC-TEST-MIST', state: 'revealed'}, {id: 'LOC-TEST-TOWER', state: 'unidentified'}]});
  assert.deepEqual(r.revealed.map(x => [x.name, x.state]), [['[TEST] Mist Vale', 'revealed'], ['[TEST] Drowned Tower', 'unidentified']]);
  const mist = t.world.locs.find(l => l.id === 'LOC-TEST-MIST');
  assert.deepEqual([mist.state, mist.revealed, !!mist.published], ['revealed', true, true], 'published, as the Codex\'s Reveal does');
  assert.equal(t.world.locs.find(l => l.id === 'LOC-TEST-TOWER').state, 'unidentified');
  assert.deepEqual(t.p1.places().groups.map(g => [g.id, g.places.map(p => p.name)]), [['known', ['[TEST] Ford', '[TEST] Mist Vale']]], 'the Pathfinder\'s picker moved it to Known places at once');
  assert.ok(!text(t.world.pub).includes('Drowned Tower') && !text(t.world.pub).includes('Hollow Shrine'), 'an unidentified or still hidden place is never named in Travel');
  await assert.rejects(t.p1.resolveAction({action: 'scout', reveal: [{id: 'LOC-TEST-HOLLOW', state: 'revealed'}]}), /Only the GM/);
  assert.equal(t.world.locs.find(l => l.id === 'LOC-TEST-HOLLOW').state, 'hidden');
});

// ------------------------------------------------------------------------------------------------ F9 Roll today's weather
test('F9: Roll today\'s weather draws the party\'s Region\'s weather table into the draft only: no chat, no lever changes, nothing for players', async () => {
  const t = table();
  await t.gs.newDay();                                   // a draft
  await t.gs.setArea('LOC-TEST-CAMP');
  assert.equal(t.gm.state().weatherFrom, null);
  await assert.rejects(t.gm.rollWeather(), /No weather table/);
  await assert.rejects(t.gm.setTableRole('LOC-TEST-FORD', 'weather', 'tf'), /Only a Region/);
  await assert.rejects(t.gm.setTableRole('LOC-TEST-MARCH', 'weather', 'nope'), /not linked/);
  await t.gm.setTableRole('LOC-TEST-MARCH', 'weather', 'tw');
  assert.deepEqual(t.gm.state().weatherFrom, {table: '[TEST] March weather', place: '[TEST] Grey March'});
  const levers = t.gm.state().conditions;
  const s = await t.gm.rollWeather();
  assert.deepEqual(s.weather, {day: 2, table: '[TEST] March weather', place: '[TEST] Grey March', results: ['[TEST] Sleet from the north']});
  assert.deepEqual(s.conditions, levers, 'the levers are untouched');
  assert.deepEqual(t.world.chat, [], 'nothing posted');
  assert.deepEqual(t.world.draws.at(-1), {uuid: 'RollTable.weather', whisper: false});
  assert.ok(!text(t.world.pub).includes('Sleet') && !text(t.world.pub).includes('weather'), 'never in the world setting');
  await assert.rejects(t.p1.rollWeather(), /Only the GM/);
  // The GM sets the levers by hand, then starts the day; the roll can't be redone once started; New day clears it.
  await t.gm.setCondition('harsh-weather', 2); await t.gm.startDay();
  assert.equal(t.p1.publicState().modifiers.conditions[0].id, 'harsh-weather');
  await assert.rejects(t.gm.rollWeather(), /has started/);
  await t.gs.newDay();
  assert.equal(t.gm.state().weather, null);
  assert.deepEqual((await t.gm.rollWeather()).weather.day, 3);
  assert.equal((await t.gm.clearWeather()).weather, null);
});

// ------------------------------------------------------------------------------------------------ F8 arrival
import {arrivalOffer, arrivalCard, previewCard, revealFields, revealPicks, tableRolesHtml} from '../scripts/overland-view.mjs';
const H = {esc, btn: (a, l, o = {}) => `<button type="button" class="ag-btn ${o.kind ?? ''}" data-action="${a}"><span>${esc(l)}</span></button>`};

test('F8: Take Action to a place with linked scenes offers its scenes; nothing is shown or activated until the GM clicks', async () => {
  const t = table();
  await t.gs.setArea('LOC-TEST-CAMP'); await t.gm.setDestination('LOC-TEST-FORD');
  const r = await t.gm.resolveAction({action: 'travel'});
  assert.deepEqual(r.arrival, {id: 'LOC-TEST-FORD', name: '[TEST] Ford'});
  assert.deepEqual([t.world.activated, t.world.viewed], [[], []], 'never automatic');
  const offer = arrivalOffer(r, id => t.gapi.travelScenes(id), {marks: true});
  assert.deepEqual(offer.scenes.map(x => x.name), ['[TEST] Ford at dusk', '[TEST] Ford, the far bank']);
  const html = arrivalCard(offer, H);
  assert.match(html, /The party reached \[TEST\] Ford/);
  assert.match(html, /data-action="ov-arrive-show"><span>Show scene to everyone…<\/span>/);
  assert.match(html, /data-action="ov-arrive-view"><span>View scene…<\/span>/, 'several scenes: a chooser');
  assert.match(html, /also marks \[TEST\] Ford as where the party is/);
  assert.doesNotMatch(html, /ag-btn--primary|class="ag-btn primary"/, 'no second primary on Today');
  // Show scene to everyone (after the window's confirmation): Scene#activate on the picked scene only.
  assert.deepEqual(await t.gapi.showSceneToEveryone('LOC-TEST-FORD'), {ok: false, reason: 'Choose which scene to show.'});
  assert.deepEqual(await t.gapi.showSceneToEveryone('LOC-TEST-FORD', {sceneUuid: 'Scene.ford2'}), {ok: true, sceneUuid: 'Scene.ford2', name: '[TEST] Ford, the far bank'});
  assert.deepEqual(t.world.activated, ['Scene.ford2']);
  // View scene is the GM's own view.
  await t.gapi.travelToLocation('LOC-TEST-FORD', {sceneUuid: 'Scene.ford'});
  assert.deepEqual(t.world.viewed, ['Scene.ford']);
  // A place with no linked scene, or a Scout, offers nothing.
  assert.equal(arrivalOffer({arrival: {id: 'LOC-TEST-CAMP', name: '[TEST] Camp'}}, id => t.gapi.travelScenes(id)), null);
  assert.equal((await t.gm.resolveAction({action: 'scout'})).arrival, null);
});

test('F8: players can never show a scene to everyone; a deleted scene is skipped', async () => {
  const t = table();
  await assert.rejects(t.clients.p1.api.showSceneToEveryone('LOC-TEST-OWN', {sceneUuid: 'Scene.own'}), /Only the GM/);
  assert.deepEqual(t.world.activated, []);
  assert.deepEqual(await t.gapi.showSceneToEveryone('LOC-TEST-FORD', {sceneUuid: 'Scene.gone'}), {ok: false, reason: 'That scene is no longer linked to this place.'});
  assert.equal(arrivalOffer({arrival: {id: 'LOC-TEST-MIST', name: '[TEST] Mist Vale'}}, () => { throw new Error('boom'); }), null, 'never throws');
});

// ------------------------------------------------------------------------------------------------ markup: the GM's preview, settings and dialogs
test('markup: the preview\'s Looking for, Encounter and Reveal here… are labelled controls with verbs; the roll text shows only after Roll it', async () => {
  const t = table();
  await t.gs.setArea('LOC-TEST-FORD'); await t.gm.setTableRole('LOC-TEST-FORD', 'encounter', 'tf');
  const pv = t.gm.previewAction({action: 'scout', target: 'LOC-TEST-CAMP'});
  const html = previewCard(pv, {encounterRecord: true, encounterText: '[TEST] typed', rollIt: true, reveal: [{id: 'LOC-TEST-MIST', state: 'revealed'}], encounterRoll: {results: ['[TEST] A ferryman']}}, H);
  for (const id of ['agl-pv-target', 'agl-pv-rollit', 'agl-pv-encrec', 'agl-pv-enctext']) assert.match(html, new RegExp(`(for="${id}"|id="${id}"[^>]*>[^<]*<|<input type="checkbox" id="${id}")`), id);
  assert.match(html, /<label for="agl-pv-target">Looking for \(optional\)<\/label>/);
  assert.match(html, /<label for="agl-pv-enctext">What players read about it \(optional\)<\/label>/);
  assert.match(html, /<span>Check for an encounter<\/span>/); assert.match(html, /<span>Reveal here…<\/span>/);
  assert.match(html, />\[TEST\] typed<\/textarea>/, 'typed words are kept across a redraw');
  assert.match(html, /\[TEST\] Mist Vale: as Revealed/);
  assert.match(html, /Rolled \(only you see this\): \[TEST\] A ferryman/);
  assert.match(html, /Precision step 0 toward \[TEST\] Camp/);
  assert.equal((html.match(/ag-btn primary/g) ?? []).length, 1, 'one primary: Take Action');
  const fields = revealFields(pv.revealable, [{id: 'LOC-TEST-MIST', state: 'revealed'}]);
  assert.deepEqual(fields.find(f => f.name === 'LOC-TEST-MIST').options.map(o => o.label), ['Keep as it is', 'Reveal as Revealed']);
  assert.deepEqual(revealPicks({'LOC-TEST-MIST': 'revealed', 'LOC-TEST-HOLLOW': 'unidentified', 'LOC-TEST-CAMP': 'revealed', 'LOC-TEST-DEEP': ''}, pv.revealable),
    [{id: 'LOC-TEST-HOLLOW', state: 'unidentified'}, {id: 'LOC-TEST-MIST', state: 'revealed'}]);
  const roles = tableRolesHtml(t.gm.tableRoles(), {esc});
  assert.match(roles, /<label for="agl-tr-weather-LOC-TEST-MARCH">Weather table<span class="ag-sr-only"> for \[TEST\] Grey March<\/span><\/label>/);
  assert.doesNotMatch(roles, /agl-tr-weather-LOC-TEST-FORD/, 'weather only for Regions');
});
