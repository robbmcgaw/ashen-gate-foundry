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
    const api = createApi({version: '0.0.0-test', isGM: () => isGM, playerAccessEnabled: () => world.access, overland: svc, readViews: () => viewsFor(world, me),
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
