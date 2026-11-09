/**
 * Travel fixes found by the scenario pass (tests/travel-scenarios.test.mjs walks the whole flows). Mocked Foundry: the GM Data Journal from
 * foundry-mock.mjs MERGES object flags on update, as Foundry does. Synthetic [TEST] data; logic and permissions only, not the live window.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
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
