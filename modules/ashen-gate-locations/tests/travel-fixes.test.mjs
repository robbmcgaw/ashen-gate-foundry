/**
 * Travel fixes found by the scenario pass (tests/travel-scenarios.test.mjs walks the whole flows). Mocked Foundry: the GM Data Journal from
 * foundry-mock.mjs MERGES object flags on update, as Foundry does. Synthetic [TEST] data; logic and permissions only, not the live window.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installFoundry} from './foundry-mock.mjs';
import {readOverlandSecret, writeOverlandSecret} from '../scripts/store.mjs';
import {createOverland, splitState, joinState} from '../scripts/overland.mjs';

const LOCS = [{id: 'LOC-TEST-A', name: '[TEST] A', state: 'revealed', pinKey: 'pktesta00001'}, {id: 'LOC-TEST-B', name: '[TEST] B', state: 'hidden', pinKey: 'pktestb00001'}];
function gmService(over = {}) {
  installFoundry();
  const pub = {v: {}};
  const svc = createOverland({isGM: () => true, playerTravel: () => true, read: () => structuredClone(pub.v), write: async v => { pub.v = structuredClone(v); },
    readSecret: readOverlandSecret, writeSecret: writeOverlandSecret, actors: () => [], locations: () => structuredClone(LOCS), ...over});
  return {svc, pub};
}

test('fix: "Use every revealed place" turns the Travel list off in the GM Data Journal, and it stays off after later changes', async () => {
  const {svc, pub} = gmService();
  await svc.setTravelList([{id: 'LOC-TEST-A'}, {id: 'LOC-TEST-B', rumor: '[TEST] Rumor'}]);
  assert.equal(readOverlandSecret().travelOn, true);
  await svc.setTravelList(null);
  assert.equal(readOverlandSecret().travelOn, false, 'stored as off, not left over from the merge');
  assert.deepEqual(readOverlandSecret().travelList, []);
  await svc.setDestination('LOC-TEST-A');
  assert.equal(svc.travelList().configured, false);
  assert.equal(pub.v.travelPlaces, undefined, 'players are not sent a list');
  await svc.setTravelList([{id: 'LOC-TEST-A'}]);
  assert.deepEqual(svc.travelList().ids, ['LOC-TEST-A'], 'turning it on again starts from what is ticked');
});

test('fix: the secret part always names travelOn and travelList, and an old store without them still reads as no list', () => {
  const off = splitState(joinState({}, {})).secret;
  assert.equal(off.travelOn, false); assert.deepEqual(off.travelList, []);
  assert.equal(joinState({}, {mounted: true}).travelOn, false);
  assert.equal(joinState({}, {travelOn: false, travelList: [{id: 'LOC-TEST-A', key: 'tkabcdefgh1234'}]}).travelOn, false);
});

test('fix: with Player Access off a player\'s Travel calls are refused in the service and on the GM client; a Test player and the GM are not', async () => {
  const pub = {v: {}}, access = {on: false, test: new Set(['p3'])};
  const accessFor = user => access.on || access.test.has(user?.id);
  const make = (isGM, me) => createOverland({isGM: () => isGM, playerTravel: () => true, playerAccess: user => accessFor(user ?? {id: me}),
    read: () => structuredClone(pub.v), write: async v => { pub.v = structuredClone(v); }, readSecret: () => ({}), writeSecret: async () => {}, actors: () => [],
    userId: () => me, sendDeclare: async action => gmSvc.receiveDeclare({id: me, name: `[TEST] ${me}`, isGM: false}, action),
    sendPropose: async ref => gmSvc.receivePropose({id: me, name: `[TEST] ${me}`, isGM: false}, ref)});
  const gmSvc = make(true, 'gm'), p1 = make(false, 'p1'), p3 = make(false, 'p3');
  assert.throws(() => p1.publicState(), /hidden from players/);
  await assert.rejects(p1.declare('scout'), /hidden from players/);
  await assert.rejects(p1.propose('LOC-TEST-A'), /hidden from players/);
  await assert.rejects(gmSvc.receiveDeclare({id: 'p1', name: '[TEST] p1', isGM: false}, 'scout'), /hidden from players/, 'a socket request that skips the player check');
  await assert.rejects(gmSvc.receivePropose({id: 'p1', name: '[TEST] p1', isGM: false}, 'LOC-TEST-A'), /hidden from players/);
  assert.equal(p3.publicState().left, 3, 'a Test player counts as Player Access on');
  await p3.declare('explore');
  assert.deepEqual(gmSvc.state().requests.map(q => q.userId), ['p3']);
  assert.equal(gmSvc.publicState().left, 3, 'the GM is never blocked');
  access.on = true;
  await p1.declare('scout');
  assert.deepEqual(gmSvc.state().requests.map(q => q.userId).sort(), ['p1', 'p3']);
  const old = createOverland({isGM: () => false, playerTravel: () => true, read: () => ({}), write: async () => {}, readSecret: () => ({}), writeSecret: async () => {}, actors: () => []});
  assert.equal(old.publicState().left, 3, 'a host without the check keeps the old behaviour');
});

test('fix: Take Action on a request the player has since changed is refused; nothing is spent and the new request still waits', async () => {
  const pub = {v: {}};
  const svc = createOverland({isGM: () => true, playerTravel: () => true, read: () => structuredClone(pub.v), write: async v => { pub.v = structuredClone(v); },
    readSecret: () => ({}), writeSecret: async () => {}, actors: () => []});
  const pia = {id: 'p1', name: '[TEST] Pia', isGM: false};
  await svc.receiveDeclare(pia, 'scout');
  assert.equal(svc.previewAction({action: 'scout', requestUserId: 'p1'}).action, 'scout');   // the GM opened Resolve… on the Scout request
  await svc.receiveDeclare(pia, 'travel');                                                    // the player asks for Travel instead
  await assert.rejects(svc.resolveAction({action: 'scout', requestUserId: 'p1'}), /Pia now asks to Travel\. Open the request again\./);
  const s = svc.state();
  assert.deepEqual([s.left, s.journal.length, s.requests.map(q => q.action)], [3, 0, ['travel']]);
  const done = await svc.resolveAction({action: 'travel', requestUserId: 'p1'});
  assert.deepEqual([done.state.left, done.entry.by, done.state.requests.length], [2, '[TEST] Pia', 0], 'opening it again works');
});

test('fix: a place revealed to Selected players only is never named in the public Travel copy (destination, area, journal card, proposal)', async () => {
  const places = [
    {id: 'LOC-TEST-OWN', name: '[TEST] Piper Hideout', state: 'revealed', pinKey: 'pkown0000001', audience: {mode: 'selected', userIds: ['p1']}},
    {id: 'LOC-TEST-TWIN', name: '[TEST] Twin Tower', state: 'revealed', pinKey: 'pktwin000001', unidentifiedLabel: '[TEST] A far tower', audience: {mode: 'selected', userIds: ['p1'], othersUnidentified: true}},
    {id: 'LOC-TEST-OPEN', name: '[TEST] Open Road', state: 'revealed', pinKey: 'pkopen000001', audience: {mode: 'everyone', userIds: []}}
  ];
  const pub = {v: {}}, sec = {v: {}};
  const svc = createOverland({isGM: () => true, playerTravel: () => true, read: () => structuredClone(pub.v), write: async v => { pub.v = structuredClone(v); },
    readSecret: () => structuredClone(sec.v), writeSecret: async v => { sec.v = structuredClone(v); }, actors: () => [], locations: () => structuredClone(places), userLabel: () => '[TEST] Piper',
    canSee: (uid, l) => l.state === 'revealed' && (l.audience.mode !== 'selected' || l.audience.userIds.includes(uid))});
  await svc.setPathfinder('p1');
  await svc.receivePropose({id: 'p1', name: '[TEST] Pia', isGM: false}, 'LOC-TEST-OWN');
  const st = await svc.state();
  assert.deepEqual([st.proposal.locName, st.proposal.shownAs], ['[TEST] Piper Hideout', 'Unknown area'], 'the GM sees the real name and what players are shown');
  await svc.confirmProposal();
  await svc.resolveAction({action: 'travel'});
  assert.deepEqual([pub.v.destination, pub.v.area, pub.v.journal.at(-1).area], ['Unknown area', 'Unknown area', 'Unknown area']);
  await svc.setDestination('LOC-TEST-TWIN');
  assert.equal(pub.v.destination, '[TEST] A far tower', 'with the unidentified companion on, everyone else sees its label');
  await svc.setDestination('LOC-TEST-OPEN');
  assert.equal(pub.v.destination, '[TEST] Open Road', 'a place everyone can see keeps its name');
  assert.doesNotMatch(JSON.stringify(pub.v), /Piper Hideout|Twin Tower/);
});

test('fix: the location card footer spaces its buttons (Travel no longer touches Open in Codex…) and wraps when narrow', () => {
  const css = fs.readFileSync(new URL('../styles/locations.css', import.meta.url), 'utf8');
  const rule = css.match(/\.agl-card__foot\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(rule, /display:\s*flex/);
  assert.match(rule, /gap:\s*var\(--ag-space-2\)/);
  assert.match(rule, /flex-wrap:\s*wrap/);
});
