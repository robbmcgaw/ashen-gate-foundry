/**
 * Travel scenarios: whole flows through the real Travel service (overland.mjs), the real socket channel (overland-socket.mjs) and the real API,
 * with one GM client and several player clients in one process. Mocked Foundry: a fake socket bus that delivers addressed messages with the
 * sender's id (as Foundry does), a world setting that is replaced on write, and the GM Data Journal from foundry-mock.mjs, whose update MERGES
 * object flags the way Foundry does. Synthetic [TEST] data. These prove logic and permissions, not the live window.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {Journal} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {createOverland} from '../scripts/overland.mjs';
import {createTravelChannel} from '../scripts/overland-socket.mjs';
import {inAudience} from '../scripts/model.mjs';

const MOD = 'ashen-gate-locations';
class Users extends Map { *[Symbol.iterator]() { yield* this.values(); } }
const GM = {id: 'gm', name: 'GM', isGM: true, active: true};
const P1 = {id: 'p1', name: '[TEST] Pia', character: '[TEST] Piper', isGM: false, active: true};
const P2 = {id: 'p2', name: '[TEST] Caleb', character: '[TEST] Cal', isGM: false, active: true};
const P3 = {id: 'p3', name: '[TEST] Tess', character: '', isGM: false, active: true};   // a Test player in some scenarios
const everyone = {mode: 'everyone', userIds: []};
const LOCS = [
  {id: 'LOC-TEST-CAMP', name: '[TEST] Camp', state: 'revealed', pinKey: 'pkcamp000010', audience: everyone, type: 'Camp'},
  {id: 'LOC-TEST-FORD', name: '[TEST] Ford', state: 'revealed', pinKey: 'pkford000010', audience: everyone, type: 'Marsh', overlandConditions: {'hard-ground': 2}},
  {id: 'LOC-TEST-MIST', name: '[TEST] Mist Vale', state: 'unidentified', unidentifiedLabel: '[TEST] Odd lights', pinKey: 'pkmist000010', audience: everyone},
  {id: 'LOC-TEST-HOLLOW', name: '[TEST] Hollow Shrine', state: 'hidden', pinKey: 'pkhollow0010', audience: everyone},
  {id: 'LOC-TEST-OWN', name: '[TEST] Piper Hideout', state: 'revealed', pinKey: 'pkown0000010', audience: {mode: 'selected', userIds: ['p1']}},
  {id: 'LOC-TEST-TRAIL', name: '[TEST] Ghost Trail', state: 'hidden', type: 'Route', pinKey: 'pktrail00010', audience: everyone, parentLocationId: 'LOC-TEST-HOLLOW'}
];

/** A socket bus: emit(event, msg, {recipients}) reaches only the named clients, a moment later, with the sender's id. */
function bus() {
  const channels = new Map(), log = [];
  const socketFor = from => ({emit: (event, msg, opts) => {
    log.push({from, type: msg.type, to: opts?.recipients ?? null});
    for (const to of opts?.recipients ?? []) { const ch = channels.get(to); if (ch) setImmediate(() => ch.onSocket(structuredClone(msg), from)); }
  }});
  return {channels, log, socketFor};
}

/** The player's own views of the world's places (what readViews() gives a player): revealed in audience by name, unidentified by label, hidden never. */
const viewsFor = (world, userId) => world.locs.filter(l => !l.archived && inAudience(l, userId) && l.state !== 'hidden')
  .map(l => (l.state === 'revealed' ? {key: l.pinKey, id: l.id, state: 'revealed', name: l.name} : {key: l.pinKey, state: 'unidentified', name: l.unidentifiedLabel}));

function table({access = true, travel = true, testPlayers = [], actors = [], gmConnected = true} = {}) {
  const world = {pub: {}, gmData: new Journal({flags: {}}), access, travel, testPlayers: new Set(testPlayers), n: 0, locs: structuredClone(LOCS), chat: []};
  const users = new Users([['gm', {...GM, active: gmConnected}], ['p1', P1], ['p2', P2], ['p3', P3]]);
  const b = bus();
  const accessFor = user => world.access || world.testPlayers.has(user?.id);
  const clients = {};
  for (const me of users.keys()) {
    const isGM = users.get(me).isGM;
    const svc = createOverland({
      isGM: () => isGM, playerTravel: () => world.travel, playerAccess: user => accessFor(user ?? users.get(me)),
      read: () => structuredClone(world.pub), write: async v => { world.pub = structuredClone(v); },
      readSecret: () => { if (!isGM) throw new Error('Only the GM can do that.'); return structuredClone(world.gmData.flags?.[MOD]?.overland ?? {}); },
      writeSecret: async v => { if (!isGM) throw new Error('Only the GM can do that.'); await world.gmData.update({[`flags.${MOD}.overland`]: v}); },
      locations: () => (isGM ? structuredClone(world.locs) : []), actors: () => actors, id: () => `e${++world.n}`,
      userId: () => me, userLabel: id => users.get(id)?.character || users.get(id)?.name || '',
      isPlayer: id => !!users.get(id) && !users.get(id).isGM,
      players: () => [...users.values()].filter(u => !u.isGM).map(u => ({id: u.id, name: u.name, character: u.character ?? ''})),
      canSee: (uid, l) => l.state === 'revealed' && inAudience(l, uid),
      sendDeclare: a => clients[me].channel.send(a), sendPropose: k => clients[me].channel.propose(k),
      announce: async t => { world.chat.push(t); }
    });
    const channel = createTravelChannel({users, currentUser: () => users.get(me), isPrimaryGM: () => isGM, service: svc, socket: b.socketFor(me), timeout: 300, randomId: () => `rq${++world.n}`});
    if (me !== 'gm' || gmConnected) b.channels.set(me, channel);
    const api = createApi({version: '0.0.0-test', isGM: () => isGM, playerAccessEnabled: () => accessFor(users.get(me)), overland: svc, readViews: () => viewsFor(world, me)});
    clients[me] = {svc, channel, api, o: api.overland};
  }
  const gm = clients.gm.o;
  /** The GM reveals or hides a place (what Publish does to the records the Travel service reads), then the primary GM's client refreshes the public copy. */
  const setState = async (id, state) => { world.locs = world.locs.map(l => (l.id === id ? {...l, state} : l)); await gm.state(); await clients.gm.svc.syncPublic(); };
  const quiet = async fn => { const w = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = w; } };
  return {world, users, bus: b, clients, gm, gs: clients.gm.svc, p1: clients.p1.o, p2: clients.p2.o, p3: clients.p3.o, setState, quiet};
}

// ---------------------------------------------------------------------------------------------------------- a whole day
test('scenario: a whole day. Pathfinder proposes over the socket, GM confirms, Travel costs 2 in hard ground, Scout, then no actions left, New day', async () => {
  const t = table();
  await t.gm.setPathfinder('p1');
  await t.gm.setTravelList([{id: 'LOC-TEST-FORD'}, {id: 'LOC-TEST-HOLLOW', rumor: '[TEST] Smoke on the ridge'}, {id: 'LOC-TEST-MIST'}]);
  await t.gs.setArea('LOC-TEST-CAMP');
  await t.gm.setCondition('hard-ground', 2);

  // The Pathfinder's picker: three groups, masked names, opaque keys only.
  const groups = t.p1.places().groups;
  assert.deepEqual(groups.map(g => [g.id, g.places.map(p => p.name)]), [['known', ['[TEST] Ford']], ['heard', ['[TEST] Odd lights']], ['rumor', ['[TEST] Smoke on the ridge']]]);
  assert.ok(groups.flatMap(g => g.places).every(p => /^tk/.test(p.ref)), 'refs are opaque Travel list keys, never LOC ids');
  const ford = groups[0].places[0].ref;

  await t.p1.propose(ford);
  assert.equal(t.gm.state().proposal.locId, 'LOC-TEST-FORD');
  assert.equal(t.p1.publicState().proposalBy, 'p1');
  await t.gm.confirmProposal();
  assert.equal(t.p2.publicState().destination, '[TEST] Ford');
  assert.equal(t.p2.publicState().canAsk, false, 'another player cannot ask while a Pathfinder is set');
  await assert.rejects(t.p2.declare('travel'), /Only \[TEST\] Piper can ask/);

  await t.p1.declare('travel');
  assert.deepEqual(t.gm.state().requests.map(({rid, ...q}) => q), [{userId: 'p1', name: '[TEST] Piper', action: 'travel'}]);
  assert.match(t.gm.state().requests[0].rid, /^rq\d+$/, 'F15: the request keeps its id');
  const pv = t.gm.previewAction({action: 'travel', requestUserId: 'p1'});
  assert.equal(pv.cost, 2, 'Difficult Terrain 2 adds one action');
  assert.equal(pv.destination.name, '[TEST] Ford');
  const r = await t.gm.resolveAction({action: 'travel', requestUserId: 'p1', text: '[TEST] Knee-deep mud.'});
  assert.equal(r.cost, 2);
  assert.equal(r.state.left, 1);
  assert.equal(r.state.area.id, 'LOC-TEST-FORD', 'the party moved to the destination');
  assert.deepEqual(t.gm.state().requests, [], 'the request is cleared in the same step');

  const pub = t.p2.publicState();
  assert.equal(pub.left, 1);
  assert.equal(pub.area, '[TEST] Ford');
  assert.deepEqual(pub.journal.map(e => [e.kind, e.cost, e.by, e.area, e.text]), [['travel', 2, '[TEST] Piper', '[TEST] Ford', '[TEST] Knee-deep mud.']]);

  await t.p1.declare('scout');
  await t.gm.resolveAction({action: 'scout', requestUserId: 'p1'});
  assert.equal(t.p1.publicState().left, 0);
  await assert.rejects(t.p1.declare('explore'), /No actions left/, 'the player client refuses with no actions left');
  await t.quiet(() => assert.rejects(t.clients.p1.channel.send('explore'), /No actions left/, 'and the GM client refuses a request that skips that check'));
  const blocked = t.gm.previewAction({action: 'explore'});
  assert.match(blocked.blocked.reason, /No actions are left today/);
  await assert.rejects(t.gm.resolveAction({action: 'explore'}), /No actions/);

  await t.gs.newDay();
  const next = t.p1.publicState();
  assert.deepEqual([next.day, next.left, next.destination, next.pathfinder.userId], [2, 3, '', 'p1'], 'actions back, destination cleared, Pathfinder kept');
  assert.equal(next.journal.length, 2, 'the journal stays');
  assert.equal(t.gm.state().conditions['hard-ground'], 0, 'the levers go back to 0');
});

test('scenario: two players ask at once with no Pathfinder; one waiting request each, a second ask replaces the first; the GM resolves both', async () => {
  const t = table();
  await Promise.all([t.p1.declare('scout'), t.p2.declare('explore')]);
  assert.deepEqual(t.gm.state().requests.map(q => [q.userId, q.action]).sort(), [['p1', 'scout'], ['p2', 'explore']]);
  await t.p1.declare('travel');
  assert.deepEqual(t.gm.state().requests.map(q => [q.userId, q.action]).sort(), [['p1', 'travel'], ['p2', 'explore']], 'p1 changed their mind');
  await Promise.all([t.gm.resolveAction({action: 'explore', requestUserId: 'p2'}), t.gm.resolveAction({action: 'travel', requestUserId: 'p1'})]);
  const s = t.gm.state();
  assert.equal(s.left, 1);
  assert.deepEqual(s.journal.map(e => e.by).sort(), ['[TEST] Cal', '[TEST] Piper']);
  assert.deepEqual(s.requests, []);
});

test('scenario: every socket message is addressed (requests to the GM, receipts to the asker), never broadcast', async () => {
  const t = table();
  await t.p1.declare('scout');
  await t.quiet(() => assert.rejects(t.p2.propose('LOC-TEST-FORD'), /Pathfinder/));
  assert.ok(t.bus.log.every(m => Array.isArray(m.to) && m.to.length === 1), JSON.stringify(t.bus.log));
  assert.deepEqual(t.bus.log.map(m => [m.from, m.type, m.to[0]]), [['p1', 'travel-declare', 'gm'], ['gm', 'travel-receipt', 'p1']]);
});

// ---------------------------------------------------------------------------------------------------------- races and stale state
test('race: the player changes their request while the GM has it open; Take Action refuses instead of spending the old action', async () => {
  const t = table();
  await t.p1.declare('scout');
  const open = t.gm.previewAction({action: 'scout', requestUserId: 'p1'});   // the GM opened Resolve… on the Scout request
  assert.equal(open.action, 'scout');
  await t.p1.declare('travel');                                             // meanwhile the player asks for Travel instead
  await assert.rejects(t.gm.resolveAction({action: 'scout', requestUserId: 'p1'}), /now asks to Travel/);
  const s = t.gm.state();
  assert.equal(s.left, 3, 'nothing was spent');
  assert.deepEqual(s.requests.map(q => q.action), ['travel'], 'the new request is still waiting');
  assert.equal(s.journal.length, 0);
});

test('race: a request dismissed by another GM action is gone; Take Action says so and spends nothing', async () => {
  const t = table();
  await t.p1.declare('scout');
  await t.gs.dismiss('p1');
  await assert.rejects(t.gm.resolveAction({action: 'scout', requestUserId: 'p1'}), /no longer waiting/);
  assert.equal(t.gm.state().left, 3);
});

test('stale: Undo after a resolved request gives the actions and the area back; the request does not come back', async () => {
  const t = table();
  await t.gs.setArea('LOC-TEST-CAMP'); await t.gm.setDestination('LOC-TEST-FORD'); await t.gm.setCondition('hard-ground', 2);
  await t.p1.declare('travel');
  await t.gm.resolveAction({action: 'travel', requestUserId: 'p1'});
  assert.equal(t.gm.state().area.id, 'LOC-TEST-FORD');
  const back = await t.gs.undo();
  assert.equal(back.left, 3, 'the cost of 2 comes back');
  assert.equal(back.area.id, 'LOC-TEST-CAMP');
  assert.deepEqual(back.requests, []);
});

// ---------------------------------------------------------------------------------------------------------- permissions
test('permissions: with Player Access off a player cannot read or use Travel (API and GM client); a Test player still can', async () => {
  const t = table({access: false, testPlayers: ['p3']});
  assert.throws(() => t.p1.publicState(), /hidden from players/);
  await assert.rejects(t.p1.declare('scout'), /hidden from players/);
  assert.throws(() => t.p1.places(), /hidden from players/);
  await t.quiet(() => assert.rejects(t.clients.p1.channel.send('scout'), /hidden from players/, 'a request that skips the API is refused on the GM client'));
  await t.quiet(() => assert.rejects(t.clients.p1.channel.propose('LOC-TEST-FORD'), /hidden from players|Pathfinder/));
  assert.deepEqual(t.gm.state().requests, []);
  assert.equal(t.p3.publicState().left, 3, 'a Test player counts as Player Access on');
  await t.p3.declare('explore');
  assert.deepEqual(t.gm.state().requests.map(q => q.userId), ['p3']);
  assert.equal(t.gm.state().left, 3, 'the GM is never blocked by Player Access');
});

test('permissions: Travel for players off refuses every player call, also over the socket; the GM keeps working', async () => {
  const t = table({travel: false});
  assert.throws(() => t.p1.publicState(), /not open to players/);
  await assert.rejects(t.p1.declare('scout'), /not open to players/);
  await t.quiet(() => assert.rejects(t.clients.p1.channel.send('scout'), /not open to players/));
  await t.gm.resolveAction({action: 'scout'});
  assert.equal(t.gm.state().left, 2);
});

test('permissions: players can never call the GM side, and the GM-only store is never in the world setting', async () => {
  const t = table();
  await t.gs.setMounted(true); await t.gm.setCondition('warped-paths', 2); await t.gm.setDestination('LOC-TEST-HOLLOW');
  for (const call of [() => t.p1.state(), () => t.p1.partyModifiers(), () => t.p1.previewAction({action: 'travel'}), () => t.p1.travelList()]) assert.throws(call, /Only the GM/);
  for (const call of [() => t.p1.resolveAction({action: 'travel'}), () => t.p1.setDestination('LOC-TEST-FORD'), () => t.p1.setPathfinder('p1'), () => t.p1.resetDay({}), () => t.p1.setTravelList([])])
    await assert.rejects(call(), /Only the GM/);
  const pub = JSON.stringify(t.world.pub);
  assert.doesNotMatch(pub, /Hollow Shrine|LOC-TEST|mounted|announce|destRef|areaRef|guidance/i);
  assert.deepEqual(t.world.pub.mods.conditions, {"warped-paths": 2}, "the levels in play are public by design (0.49.0)");
  assert.equal(t.p1.publicState().destination, 'Unknown area', 'a hidden destination not on the list reads Unknown area');
});

test('permissions: a place revealed only to one player is never named to the others, as destination, area or journal card', async () => {
  const t = table();
  await t.gm.setPathfinder('p1');
  const own = t.p1.places().groups.find(g => g.id === 'known').places.find(p => p.name === '[TEST] Piper Hideout');
  assert.ok(own, 'the player in its audience may propose it');
  assert.equal(t.p2.places().groups.flatMap(g => g.places).some(p => p.name === '[TEST] Piper Hideout'), false, 'another player is never offered it');
  await t.p1.propose(own.ref);
  assert.equal(t.gm.state().proposal.locName, '[TEST] Piper Hideout');
  assert.notEqual(t.gm.state().proposal.shownAs, '[TEST] Piper Hideout', 'the GM is told players see something else');
  await t.gm.confirmProposal();
  await t.gm.resolveAction({action: 'travel'});
  assert.notEqual(t.p2.publicState().destination, '[TEST] Piper Hideout');
  assert.doesNotMatch(JSON.stringify(t.world.pub), /Piper Hideout/, 'the world setting every client reads does not carry the name');
});

test('route between unrevealed places: the GM travels a hidden Route between hidden places; players read only Unknown area', async () => {
  const t = table();
  await t.gs.setArea('LOC-TEST-HOLLOW');
  await t.gm.setDestination('LOC-TEST-TRAIL');
  const pv = t.gm.previewAction({action: 'travel'});
  assert.equal(pv.destination.name, '[TEST] Ghost Trail', 'the GM sees the real names');
  await t.gm.resolveAction({action: 'travel'});
  const pub = t.p1.publicState();
  assert.deepEqual([pub.area, pub.destination, pub.journal[0].area], ['Unknown area', 'Unknown area', 'Unknown area']);
  assert.doesNotMatch(JSON.stringify(t.world.pub), /Ghost Trail|Hollow Shrine/);
});

// ---------------------------------------------------------------------------------------------------------- the Travel list
test('travel list: Use every revealed place really turns the list off, and it stays off after the next change (GM-only store merges flags)', async () => {
  const t = table();
  await t.gm.setTravelList([{id: 'LOC-TEST-FORD'}, {id: 'LOC-TEST-HOLLOW'}]);
  assert.equal(t.gm.travelList().configured, true);
  assert.ok(Array.isArray(t.p1.publicState().travelPlaces));
  const off = await t.gm.setTravelList(null);
  assert.equal(off.configured, false);
  assert.equal(t.gm.travelList().configured, false, 'read back from the store');
  await t.gm.setCondition('harsh-weather', 1);   // any later change commits the stored state again
  assert.equal(t.gm.travelList().configured, false, 'still off');
  assert.equal(t.p1.publicState().travelPlaces, undefined, 'players choose from every revealed place again');
  assert.deepEqual(t.p1.places().groups.map(g => g.id), ['known']);
  assert.equal(t.p1.places().limited, false);
});

test('travel list: a place revealed mid-session moves from Heard of / Rumored to Known places by its real name', async () => {
  const t = table();
  await t.gm.setPathfinder('p1');
  await t.gm.setTravelList([{id: 'LOC-TEST-MIST'}, {id: 'LOC-TEST-HOLLOW', rumor: '[TEST] Smoke'}]);
  assert.deepEqual(t.p1.places().groups.map(g => [g.id, g.places.map(p => p.name)]), [['heard', ['[TEST] Odd lights']], ['rumor', ['[TEST] Smoke']]]);
  const keyBefore = t.p1.places().groups[0].places[0].ref;
  await t.setState('LOC-TEST-MIST', 'revealed');
  await t.setState('LOC-TEST-HOLLOW', 'revealed');
  const groups = t.p1.places().groups;
  assert.deepEqual(groups.map(g => [g.id, g.places.map(p => p.name)]), [['known', ['[TEST] Hollow Shrine', '[TEST] Mist Vale']]]);
  assert.ok(groups[0].places.some(p => p.ref === keyBefore), 'the entry keeps its key, so a pending pick still matches');
  await t.p1.propose(groups[0].places.find(p => p.name === '[TEST] Mist Vale').ref);
  assert.equal(t.gm.state().proposal.locId, 'LOC-TEST-MIST');
});

test('travel list: a key that is not on the list, or a real LOC id, is refused on the player client and again on the GM client', async () => {
  const t = table();
  await t.gm.setPathfinder('p1');
  await t.gm.setTravelList([{id: 'LOC-TEST-FORD'}]);
  await assert.rejects(t.p1.propose('LOC-TEST-FORD'), /isn't on the Travel list/);
  await assert.rejects(t.p1.propose('tkzzzzzzzzzz'), /isn't on the Travel list/);
  await t.quiet(() => assert.rejects(t.clients.p1.channel.propose('LOC-TEST-FORD'), /isn't on the Travel list/, 'skipping the player check does not help'));
  assert.equal(t.gm.state().proposal, null);
});

// ---------------------------------------------------------------------------------------------------------- connections and partners
test('no GM connected, or a GM client that never answers: a plain message and nothing changes', async () => {
  const away = table({gmConnected: false});
  await assert.rejects(away.p1.declare('scout'), /No GM is connected/);
  const t = table();
  t.bus.channels.delete('gm');    // connected, but the client does not answer (slow, or reloading)
  await assert.rejects(t.p1.declare('scout'), /did not answer\. Nothing was changed/);
  assert.deepEqual(t.gm.state().requests, []);
});

test('missing partners: no Character Hub (mount items), no chat, no party characters; Travel still works and shows no bonuses', async () => {
  const t = table();
  const lone = createOverland({isGM: () => true, playerTravel: () => true, read: () => structuredClone(t.world.pub), write: async v => { t.world.pub = v; },
    readSecret: () => ({}), writeSecret: async () => {}, actors: () => []});
  const s = await lone.setAnnounce(true);
  assert.equal(s.announce, true);
  const r = await lone.resolveAction({action: 'explore'});
  assert.equal(r.state.left, 2, 'Announce on without a chat function does not throw');
  assert.deepEqual(lone.partyModifiers().rows, []);
  const noService = createApi({version: '0.0.0-test', isGM: () => true, playerAccessEnabled: () => true});
  assert.throws(() => noService.overland.state(), /Travel is unavailable/);
  const noSocket = createOverland({isGM: () => false, playerTravel: () => true, read: () => ({}), write: async () => {}, readSecret: () => ({}), writeSecret: async () => {}, actors: () => []});
  await assert.rejects(noSocket.declare('scout'), /Travel is unavailable/);
});

test('announce: one plain chat line per action with the cost and what is left; nothing secret', async () => {
  const t = table();
  await t.gs.setAnnounce(true); await t.gm.setCondition('hard-ground', 2); await t.gm.setDestination('LOC-TEST-FORD');
  await t.gm.resolveAction({action: 'travel'});
  assert.deepEqual(t.world.chat, ['Travel: the party uses 2 travel actions (1 left today).']);
});

test('reset travel day (testing aid): back to day 1 with actions restored; the journal and waiting requests stay unless ticked', async () => {
  const t = table();
  await t.gm.resolveAction({action: 'explore'});
  await t.gs.newDay(); await t.gs.startDay();
  await t.p1.declare('scout');
  const r = await t.gm.resetDay({day: 1});
  assert.deepEqual([r.day, r.left, r.journal.length, r.requests.length], [1, 3, 1, 1]);
  const all = await t.gm.resetDay({day: 1, clearJournal: true, clearRequests: true});
  assert.deepEqual([all.journal.length, all.requests.length], [0, 0]);
});

// ---------------------------------------------------------------------------------------------------------- F2: character names
test('names: Pia plays Piper. The request, the journal card, the proposal and the Pathfinder row all say Piper; a player with no character keeps the user name; old cards keep their text', async () => {
  const t = table();
  t.world.pub = {journal: [{id: 'old-1', day: 1, kind: 'scout', text: '', by: '[TEST] Pia'}]};   // a card written before
  await t.gm.setPathfinder('p1');
  await t.gm.setDestination('LOC-TEST-FORD');
  const ford = t.p1.places().groups[0].places.find(p => p.name === '[TEST] Ford').ref;
  await t.p1.propose(ford);
  await t.p1.declare('travel');
  const gs = t.gm.state();
  assert.equal(gs.pathfinder.name, '[TEST] Piper');
  assert.equal(gs.proposal.name, '[TEST] Piper');
  assert.deepEqual(gs.requests.map(q => q.name), ['[TEST] Piper']);
  assert.deepEqual(t.p2.publicState().requests.map(q => q.name), ['[TEST] Piper'], 'other players read the same name');
  const r = await t.gm.resolveAction({action: 'travel', requestUserId: 'p1'});
  assert.equal(r.entry.by, '[TEST] Piper', 'Asked by Piper');
  assert.deepEqual(t.p2.publicState().journal.map(e => e.by), ['[TEST] Pia', '[TEST] Piper'], 'the old card keeps its text');
  await t.gm.setPathfinder(null);
  await t.p3.declare('scout');
  assert.equal(t.gm.state().requests[0].name, '[TEST] Tess', 'no character: the user name');
});

// ---------------------------------------------------------------------------------------------------------- F3: the true cost on the player's card
const tmod = (target, value, extra = {}) => ({target, value, label: '[TEST] gear', ...extra});
const perk = (id, mods) => ({id: `i-${id}`, name: `[TEST] ${id}`, type: 'feat', flags: {'ashen-gate-manager': {source: {sourceId: id, definition: {modifiers: {schema: 'ag-modifiers/0.1', scope: 'travel', list: mods}}}}}});
const hero = items => ({name: '[TEST] Piper', type: 'character', hasPlayerOwner: true, items});
const cardOf = async (state, kind, userId) => {
  const {actionCard} = await import('../scripts/overland-view.mjs');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  return actionCard(kind, state, {esc, btn: (a, l, {data = {}} = {}) => `<button type="button" data-action="${a}"${Object.entries(data).map(([k, v]) => ` data-${k}="${v}"`).join('')}><span>${esc(l)}</span></button>`, can: state.canAsk !== false, userId});
};

test('true cost: Difficult Terrain 2 makes Travel cost 2 on the player card, worked out from public data; with 1 left Take Action is disabled', async () => {
  const t = table();
  await t.gm.setDestination('LOC-TEST-FORD'); await t.gs.setArea('LOC-TEST-CAMP'); await t.gm.setCondition('hard-ground', 2);
  const pub = t.p1.publicState();
  assert.equal(pub.costs.travel.cost, 2);
  assert.equal(pub.costs.travel.cost, t.gm.previewAction({action: 'travel'}).cost, 'the same number the GM calculator gives');
  assert.deepEqual([pub.costs.scout.cost, pub.costs.explore.cost], [1, 1]);
  let html = await cardOf(pub, 'travel', 'p1');
  assert.match(html, /<dt>Uses<\/dt><dd><strong class="agl-pv__num">2 actions<\/strong><span class="agl-hint">\(Difficult Terrain 2\)<\/span>/);
  assert.match(html, /Your GM has the final say\./);
  assert.match(html, /<dt>After this<\/dt><dd><strong class="agl-pv__num">1<\/strong>/);
  assert.doesNotMatch(html, /data-action="ov-declare"[^>]*disabled|disabled[^>]*data-action="ov-declare"/, 'three left: Take Action works');
  await t.gm.resolveAction({action: 'scout'}); await t.gm.resolveAction({action: 'scout'});
  html = await cardOf(t.p1.publicState(), 'travel', 'p1');
  assert.match(html, /<button type="button" disabled data-action="ov-declare"/, 'one left: disabled');
  assert.match(html, /This uses 2 actions and only 1 is left today\./);
  assert.doesNotMatch(await cardOf(t.p1.publicState(), 'scout', 'p1'), /disabled data-action="ov-declare"/, 'Scout still costs 1');
});

test('true cost: the party\'s gear lowers it exactly as the GM calculator does; terrain efficiency counts only for a destination players can see', async () => {
  const boots = perk('PERK-TEST-BOOTS', [tmod('travel.efficiency', 1, {applies: {terrain: ['marsh']}})]);
  const t = table({actors: [hero([boots])]});
  await t.gs.setArea('LOC-TEST-CAMP'); await t.gm.setCondition('hard-ground', 2); await t.gm.setDestination('LOC-TEST-FORD');
  // The Ford's draft Type is Marsh, but nothing is published yet: players are not told its terrain.
  let pub = t.p1.publicState();
  assert.equal(t.world.pub.destTerrain, undefined, 'no terrain id for an unpublished Type');
  assert.equal(t.gm.previewAction({action: 'travel'}).cost, 1, 'the GM calculator uses the Marsh boots');
  assert.deepEqual([pub.costs.travel.cost, pub.costs.travel.mayBeLess], [2, true]);
  assert.match(await cardOf(pub, 'travel', 'p1'), /It may be less if the party.s gear suits the destination.s ground\. Your GM has the final say\./);
  // Published with its Type shown to players: the card now matches the GM.
  t.world.locs = t.world.locs.map(l => (l.id === 'LOC-TEST-FORD' ? {...l, published: {type: 'Marsh', show: {type: true}}} : l));
  await t.gs.syncPublic();
  pub = t.p1.publicState();
  assert.equal(t.world.pub.destTerrain, 'marsh');
  assert.deepEqual([pub.costs.travel.cost, pub.costs.travel.mayBeLess, pub.costs.travel.efficiencyUsed], [1, false, 1]);
  assert.match(await cardOf(pub, 'travel', 'p1'), /<strong class="agl-pv__num">1 action<\/strong><span class="agl-hint">\(Difficult Terrain 2, less 1 for travel efficiency\)<\/span>/);
  // Type hidden from players, or a place only some players can see: no terrain id.
  t.world.locs = t.world.locs.map(l => (l.id === 'LOC-TEST-FORD' ? {...l, published: {type: 'Marsh', show: {type: false}}} : l));
  await t.gs.syncPublic();
  assert.equal(t.world.pub.destTerrain, 'none', 'shown to everyone, but its Type is not: no terrain');
  await t.gm.setDestination('LOC-TEST-OWN');
  assert.equal(t.world.pub.destTerrain, undefined, 'a Selected-players place');
  await t.gm.setDestination('LOC-TEST-HOLLOW');
  assert.equal(t.world.pub.destTerrain, undefined, 'a hidden place');
});

test('true cost: actionCost is the calculator\'s own rule, and the player version matches it for every lever and gear combination when the terrain is known', async () => {
  const {actionCost, calculateAction} = await import('../scripts/overland-preview.mjs');
  const {playerCost, normalizePubMods} = await import('../scripts/overland.mjs');
  for (const hw of [0, 1, 2, 3]) for (const hg of [0, 2, 3]) for (const mhw of [0, 1]) for (const mhg of [0, 2]) for (const eff of [0, 1, 2]) {
    const sev = {'harsh-weather': hw, 'hard-ground': hg};
    const rows = [...(mhw ? [{target: 'condition.mitigation', condition: 'harsh-weather', total: mhw}] : []), ...(mhg ? [{target: 'condition.mitigation', condition: 'hard-ground', total: mhg}] : []),
      ...(eff ? [{target: 'travel.efficiency', terrain: 'marsh', total: eff}] : [])];
    const gmCost = calculateAction({action: 'travel', severities: sev, party: {rows, bonus: {}}, terrain: 'marsh'}).cost;
    assert.equal(actionCost('travel', sev, {mitigation: {'harsh-weather': mhw, 'hard-ground': mhg}, efficiency: eff}).cost, gmCost);
    const pubMods = normalizePubMods({conditions: sev, party: {mitigation: {'harsh-weather': mhw, 'hard-ground': mhg}, efficiency: eff ? {marsh: eff} : {}}});
    assert.equal(playerCost('travel', pubMods, 'marsh').cost, gmCost, JSON.stringify({sev, mhw, mhg, eff}));
  }
});

test('true cost: no new GM-only data reaches players (no guidance, names, ids or the GM\'s terrain override in the world setting)', async () => {
  const t = table();
  await t.gm.setDestination('LOC-TEST-HOLLOW'); await t.gm.setCondition('harsh-weather', 2);
  const pv = t.gm.previewAction({action: 'travel', terrain: 'forest'});
  assert.equal(pv.terrain, 'forest');
  const pub = JSON.stringify(t.world.pub);
  assert.doesNotMatch(pub, /Hollow|LOC-TEST|forest|guidance|calculated/i);
  assert.equal(t.p1.publicState().costs.travel.cost, 2);
});

// ---------------------------------------------------------------------------------------------------------- F4: a quiet waiting state, and the picker remembers
const pane = async (state, userId, extra = {}) => {
  const {travelHtml} = await import('../scripts/overland-view.mjs');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  return travelHtml({state, gm: false, userId, sub: 'today', ...extra}, {esc, btn: (a, l, {data = {}} = {}) => `<button type="button" data-action="${a}"${Object.entries(data).map(([k, v]) => ` data-${k}="${v}"`).join('')}><span>${esc(l)}</span></button>`});
};

test('waiting: "Waiting for the GM" is said once, as a quiet status with a clock icon and words; never red, never an alert; Take Action is disabled', async () => {
  const t = table();
  await t.p1.declare('scout');
  const html = await pane(t.p1.publicState(), 'p1', {card: 'scout'});
  assert.equal((html.match(/Waiting for the GM/g) ?? []).length, 1);
  assert.match(html, /<p class="agl-hint agl-ov-wait" role="status"><i class="fa-solid fa-clock" aria-hidden="true"><\/i> <span>You asked to Scout\. Waiting for the GM\.<\/span><\/p>/);
  assert.doesNotMatch(html, /role="alert"|agl-pv__block/);
  assert.match(html, /<button type="button" disabled data-action="ov-declare"/);
  assert.doesNotMatch(await pane(t.p2.publicState(), 'p2', {card: 'scout'}), /Waiting for the GM/, 'only the asker is told they wait');
});

test('picker: after a reload the Pathfinder\'s own pending proposal is selected (with and without a Travel list); nobody else gets the key; no id or name is published', async () => {
  for (const list of [true, false]) {
    const t = table();
    await t.gm.setPathfinder('p1');
    if (list) await t.gm.setTravelList([{id: 'LOC-TEST-FORD'}, {id: 'LOC-TEST-CAMP'}, {id: 'LOC-TEST-OWN'}]);
    await t.gm.setDestination('LOC-TEST-CAMP');
    for (const name of ['[TEST] Ford', '[TEST] Piper Hideout']) {
      const groups = t.p1.places().groups, ref = groups[0].places.find(p => p.name === name).ref;
      await t.p1.propose(ref);
      // A reload: a fresh window has no remembered pick, only the public state.
      const html = await pane(t.p1.publicState(), 'p1', {groups, pick: ''});
      const selected = html.match(/<option value="[^"]*" selected>([^<]*)<\/option>/);
      assert.equal(selected?.[1], name, `list ${list}: the proposal, not the destination`);
      assert.match(html, /You proposed a destination\. Waiting for the GM\./);
      assert.equal(t.p2.publicState().proposalKey, undefined, 'another player is not handed the key');
      assert.doesNotMatch(JSON.stringify(t.world.pub), /LOC-TEST|Piper Hideout|\[TEST\] Ford/, 'opaque keys only');
    }
    await t.gm.confirmProposal();
    const after = await pane(t.p1.publicState(), 'p1', {groups: t.p1.places().groups, pick: ''});
    assert.equal(t.p1.publicState().proposalKey, undefined, 'confirmed: no proposal');
    if (list) assert.match(after, /selected>\[TEST\] Piper Hideout<\/option>/, 'the destination it became (with a list the destination has its key)');
  }
});

// ---------------------------------------------------------------------------------------------------------- F5: preview heading, field order, a refused Take Action
test('preview heading: Travel from <area> to <destination>, Scout from <area>, Explore <area>; the destination is not shown twice', async () => {
  const {previewCard, previewHeading} = await import('../scripts/overland-view.mjs');
  const t = table();
  await t.gs.setArea('LOC-TEST-CAMP'); await t.gm.setDestination('LOC-TEST-FORD');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const H = {esc, btn: (a, l) => `<button type="button" data-action="${a}"><span>${esc(l)}</span></button>`};
  const travel = previewCard(t.gm.previewAction({action: 'travel'}), {}, H);
  assert.match(travel, /<h3 id="agl-pv-h">Travel from \[TEST\] Camp to \[TEST\] Ford<\/h3>/);
  assert.equal((travel.match(/\[TEST\] Ford/g) ?? []).length, 2, 'heading and the one fact line');
  assert.doesNotMatch(travel, /<dt>Destination<\/dt>/);
  assert.match(previewCard(t.gm.previewAction({action: 'scout'}), {}, H), /<h3 id="agl-pv-h">Scout from \[TEST\] Camp<\/h3>/);
  assert.match(previewCard(t.gm.previewAction({action: 'explore'}), {}, H), /<h3 id="agl-pv-h">Explore \[TEST\] Camp<\/h3>/);
  assert.equal(previewHeading({action: 'travel', area: null, destination: null}), 'Travel');
  assert.equal(previewHeading({action: 'travel', area: {name: 'A'}, destination: null}), 'Travel from A');
  assert.equal(previewHeading({action: 'explore', area: null}), 'Explore');
});

test('Today fields: Party is in, Destination today, Pathfinder (GM and players)', async () => {
  const {travelHtml} = await import('../scripts/overland-view.mjs');
  const t = table();
  await t.gs.setArea('LOC-TEST-CAMP'); await t.gm.setDestination('LOC-TEST-FORD'); await t.gm.setPathfinder('p1');
  const esc = v => String(v ?? '');
  const H = {esc, btn: (a, l) => `<button type="button" data-action="${a}"><span>${l}</span></button>`};
  const gmHtml = travelHtml({state: t.gm.state(), gm: true, userId: 'gm', areas: t.gm.state().players ? t.clients.gm.svc.areas() : []}, H);
  const order = html => ['Party is in', 'Destination today', 'Pathfinder'].map(w => html.indexOf(`>${w}<`));
  const g = order(gmHtml), p = order(travelHtml({state: t.p2.publicState(), gm: false, userId: 'p2'}, H));
  assert.ok(g.every(i => i > 0) && g[0] < g[1] && g[1] < g[2], JSON.stringify(g));
  assert.ok(p.every(i => i > 0) && p[0] < p[1] && p[1] < p[2], JSON.stringify(p));
});

test('race: a refused Take Action reloads the preview from the player\'s current request, or closes it when the request is gone', async () => {
  const {previewAfterRefusal} = await import('../scripts/overland-view.mjs');
  const t = table();
  await t.p1.declare('scout');
  const open = {action: 'scout', requestUserId: 'p1', terrain: '', override: {condition: 'warped-paths', severity: 2}, cost: 3};
  await t.p1.declare('travel');
  await assert.rejects(t.gm.resolveAction({action: 'scout', requestUserId: 'p1'}), /now asks to Travel/);
  const next = previewAfterRefusal(open, t.gm.state().requests);
  assert.deepEqual([next.action, next.requestUserId, next.override, next.cost], ['travel', 'p1', null, null], 'the preview now stands for the Travel request, nothing stale kept');
  assert.equal(t.gm.previewAction(next).action, 'travel');
  await t.gs.dismiss('p1');
  await assert.rejects(t.gm.resolveAction({action: 'travel', requestUserId: 'p1'}), /no longer waiting/);
  assert.equal(previewAfterRefusal(next, t.gm.state().requests), null, 'gone: the preview closes');
  const direct = {action: 'explore', requestUserId: null};
  assert.equal(previewAfterRefusal(direct, []), direct, 'a GM action with no request stays open');
});

test('plural: "+1 step" and "+2 steps" on the Modifiers card and the player card', async () => {
  const {modifiersView} = await import('../scripts/overland.mjs');
  const one = modifiersView({}, {scout: 1, explore: 1, efficiency: {marsh: 1}, mitigation: {'hard-ground': 1}});
  assert.deepEqual(one.bonuses.map(b => b.unit), ['extra ring of tiles', 'step', 'step of terrain cost removed', 'step reduced']);
  const two = modifiersView({}, {scout: 2, explore: 2, efficiency: {marsh: 2}, mitigation: {'hard-ground': 2}});
  assert.deepEqual(two.bonuses.map(b => b.unit), ['extra rings of tiles', 'steps', 'steps of terrain cost removed', 'steps reduced']);
});

// ---------------------------------------------------------------------------------------------------------- F6: New day clears waiting requests
test('new day: waiting requests are cleared and the confirmation says so; Reset travel day keeps its own tick box', async () => {
  const {NEW_DAY_TEXT} = await import('../scripts/overland-view.mjs');
  const {RESET_OPTIONS} = await import('../scripts/overland-reset.mjs');
  const t = table();
  await Promise.all([t.p1.declare('scout'), t.p2.declare('travel')]);
  assert.equal(t.p1.publicState().requests.length, 2);
  await t.gs.newDay();
  assert.deepEqual(t.gm.state().requests, []);
  assert.deepEqual(t.p2.publicState().requests, [], 'players see them gone');
  assert.match(NEW_DAY_TEXT, /waiting requests are cleared/);
  assert.ok(RESET_OPTIONS.some(o => o.name === 'clearRequests' && o.checked === false), 'Reset travel day still asks');
  await t.gs.startDay();
  await t.p1.declare('explore');
  assert.equal((await t.gm.resetDay({day: 3})).requests.length, 1, 'reset keeps them unless ticked');
});

// ---------------------------------------------------------------------------------------------------------- F9: draft today's conditions, then Start the day
const H9 = (() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  return {esc, btn: (a, l, {kind = '', data = {}} = {}) => `<button type="button" class="ag-btn${kind ? ` ${kind}` : ''}" data-action="${a}"${Object.entries(data).map(([k, v]) => ` data-${k}="${v}"`).join('')}><span>${esc(l)}</span></button>`};
})();

test('draft: after New day the levers are a GM-only draft; players see no levels and cannot ask (API and socket); Start the day publishes them and opens asks', async () => {
  const {travelHtml} = await import('../scripts/overland-view.mjs');
  const t = table();
  await t.gs.setArea('LOC-TEST-CAMP');
  await t.gs.newDay();
  await t.gm.setCondition('warped-paths', 3); await t.gm.setCondition('harsh-weather', 2);
  assert.equal(t.gm.state().started, false);
  assert.deepEqual(t.world.pub.mods.conditions, {}, 'the world setting every client reads has no draft levels');
  assert.equal(t.world.pub.started, false);
  const pub = t.p1.publicState();
  assert.deepEqual([pub.started, pub.modifiers.conditions, pub.costs.travel.cost], [false, [], 1], 'nothing of the draft reaches a player, not even through the cost');
  await assert.rejects(t.p1.declare('scout'), /hasn't started the day yet/);
  await t.quiet(() => assert.rejects(t.clients.p1.channel.send('scout'), /hasn't started the day yet/, 'the GM client refuses a raw socket request too'));
  assert.deepEqual(t.gm.state().requests, []);
  // What each side sees.
  const gmHtml = travelHtml({state: t.gm.state(), gm: true, userId: 'gm', areas: t.gs.areas()}, H9);
  assert.match(gmHtml, /Draft: players can.t see this yet/);
  assert.match(gmHtml, /class="ag-btn primary" data-action="ov-start"><span>Start the day<\/span>/);
  assert.equal((gmHtml.match(/ag-btn primary/g) ?? []).length, 1, 'one primary: Start the day (New day… steps back)');
  const pHtml = travelHtml({state: t.p1.publicState(), gm: false, userId: 'p1'}, H9);
  assert.match(pHtml, /Your GM is still setting today.s conditions\./);
  assert.match(pHtml, /role="status"><i class="fa-solid fa-clock" aria-hidden="true"><\/i> <span>Your GM hasn&#39;t started the day yet\./);
  assert.equal((pHtml.match(/disabled data-action="ov-card"|<button type="button" disabled[^>]*data-action="ov-card"/g) ?? []).length, 3);
  assert.doesNotMatch(pHtml, /Warped|Harsh|Draft|ov-start/);
  // Start the day.
  await t.gs.startDay();
  assert.deepEqual(t.world.pub.mods.conditions, {'warped-paths': 3, 'harsh-weather': 2});
  assert.deepEqual(t.p1.publicState().modifiers.conditions.map(c => [c.id, c.level]), [['harsh-weather', 2], ['warped-paths', 3]]);
  assert.equal(t.p1.publicState().costs.travel.cost, 2);
  await t.p1.declare('scout');
  assert.equal(t.gm.state().requests.length, 1);
  assert.doesNotMatch(travelHtml({state: t.gm.state(), gm: true, userId: 'gm', areas: t.gs.areas()}, H9), /Draft:|ov-start/);
  // A lever changed after the start reaches players at once, as before.
  await t.gm.setCondition('warped-paths', 0);
  assert.deepEqual(t.world.pub.mods.conditions, {'harsh-weather': 2});
  // And New day returns to the draft.
  await t.gs.newDay();
  assert.deepEqual([t.gm.state().started, t.world.pub.started, t.world.pub.mods.conditions], [false, false, {}]);
});

test('draft: Suggest from <place> fills the draft from the place\'s saved conditions; players still see nothing until Start', async () => {
  const {travelHtml} = await import('../scripts/overland-view.mjs');
  const t = table();
  await t.gs.newDay();
  await t.gm.setDestination('LOC-TEST-FORD');
  const html = travelHtml({state: t.gm.state(), gm: true, userId: 'gm', areas: t.gs.areas()}, H9);
  assert.match(html, /data-action="ov-apply"><span>Suggest from \[TEST\] Ford<\/span>/);
  await t.gm.applyPlaceConditions();
  assert.equal(t.gm.state().conditions['hard-ground'], 2);
  assert.deepEqual(t.world.pub.mods.conditions, {});
  await t.gm.startDay();
  assert.deepEqual(t.world.pub.mods.conditions, {'hard-ground': 2});
  assert.match(travelHtml({state: t.gm.state(), gm: true, userId: 'gm', areas: t.gs.areas()}, H9), /Apply conditions from \[TEST\] Ford/, 'after the start it applies at once, as before');
});

test('draft: only the GM can Start the day (API and service); a player changes nothing', async () => {
  const t = table();
  await t.gs.newDay();
  const before = JSON.stringify([t.world.pub, t.world.gmData.flags]);
  await assert.rejects(t.p1.startDay(), /Only the GM/);
  await assert.rejects(t.clients.p1.svc.startDay(), /Only the GM/);
  assert.equal(JSON.stringify([t.world.pub, t.world.gmData.flags]), before);
});

test('migration: a world saved before the draft step (no started key) behaves as already started, and migrate() writes that once (re-runnable)', async () => {
  const t = table();
  // Saved by an older version: a GM-only store and a public setting with no `started` key, levers in play.
  await t.world.gmData.update({[`flags.${MOD}.overland`]: {mounted: false, announce: false, conditions: {'hard-ground': 2}, areaConditions: {}, areaRef: null, moves: [], destRef: null, proposal: null, travelOn: false, travelList: []}});
  t.world.pub = {day: 5, used: 1, total: 3, requests: [], journal: [], area: '', pathfinder: '', destination: '', proposalBy: '', mods: {conditions: {'hard-ground': 2}, party: {}}};
  assert.equal(t.gm.state().started, true, 'read as started before any migration');
  assert.equal(t.p1.publicState().started, true);
  await t.p1.declare('travel');
  assert.equal(t.gm.state().requests.length, 1, 'players can ask, as before the update');
  const raw = () => t.world.gmData.flags[MOD].overland;
  delete raw().started;
  const r1 = await t.gs.migrate();
  assert.equal(r1.started, true);
  assert.equal(raw().started, true, 'written once');
  assert.deepEqual(t.world.pub.mods.conditions, {'hard-ground': 2}, 'the levels in play stay public');
  const snap = JSON.stringify([t.world.pub, t.world.gmData.flags]);
  const r2 = await t.gs.migrate();
  assert.equal(r2.started, undefined);
  assert.equal(JSON.stringify([t.world.pub, t.world.gmData.flags]), snap, 'running it again changes nothing');
  assert.equal(t.gm.state().day, 5, 'nothing else moved');
});
