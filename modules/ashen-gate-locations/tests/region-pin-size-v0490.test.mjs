/** 0.49.0: a world pin size for Regions (GM Setup > Map Pins, a "Regions size" on each state tab). Mocked Foundry; synthetic [TEST] data. Logic and markup only, not the live canvas. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeStateLooks, stateSizes} from '../scripts/pin-look.mjs';
import {normalizeLocation, pinPresentation, effectivePin, playerView, publishable} from '../scripts/model.mjs';

const loc = (o = {}) => ({id: 'LOC-TEST-1', pinKey: 'PIN-aaaaaaaa', name: '[TEST] Place', state: 'revealed', parentLocationId: '', ...o});
const looks = {revealed: {size: 50, regionSize: 80}, unidentified: {same: false, size: 40, regionSize: 70}, hidden: {same: true}};
const sizes = stateSizes(looks);

test('stateSizes: absent means the old shape; a blank or following state uses the Revealed Regions size', () => {
  assert.deepEqual(stateSizes({revealed: {size: 60}}), {revealed: 60, unidentified: 0, hidden: 0}, 'no Regions size: exactly as before');
  assert.deepEqual(sizes.regions, {revealed: 80, unidentified: 70, hidden: 80});
  assert.deepEqual(stateSizes({revealed: {regionSize: 90}, unidentified: {same: false}}).regions, {revealed: 90, unidentified: 90, hidden: 90});
  assert.equal(normalizeStateLooks({revealed: {regionSize: 5}}).revealed.regionSize, undefined, 'under 16 is dropped');
  assert.equal(normalizeStateLooks({revealed: {regionSize: 999}}).revealed.regionSize, 256);
});
test('a Region\'s own pin: own size > world Regions size > inherited > world size > default; other places are unaffected', () => {
  const parent = loc({id: 'LOC-TEST-P', isRegion: true, childPin: {size: 30}});
  const all = [parent];
  const region = loc({isRegion: true, parentLocationId: 'LOC-TEST-P'}), place = loc({id: 'LOC-TEST-2', parentLocationId: 'LOC-TEST-P'});
  const size = (l, ps) => pinPresentation(l, {all: [...all, l], pinSizes: ps}).size;
  assert.equal(size(region, sizes), 80, 'world Regions size beats the size inherited from the parent');
  assert.equal(size(place, sizes), 30, 'a normal place keeps the inherited size');
  assert.equal(size(region, {revealed: 50}), 30, 'no Regions size set: the old chain');
  assert.equal(size({...region, pin: {size: 120}}, sizes), 120, 'its own pin size wins');
  assert.equal(size(loc({isRegion: true}), sizes), 80);
  assert.equal(size(loc(), sizes), 50, 'a normal place with no parent uses the world size');
});
test('per state: Unidentified and Hidden use their Regions size, else follow Revealed; an own unidentified size wins', () => {
  const r = {isRegion: true};
  assert.equal(pinPresentation(loc({...r, state: 'unidentified'}), {pinSizes: sizes}).size, 70);
  assert.equal(pinPresentation(loc({...r, state: 'unidentified', pin: {unidentifiedSize: 33}}), {pinSizes: sizes}).size, 33);
  assert.equal(pinPresentation(loc({...r, state: 'hidden'}), {pinSizes: sizes}).size, 80, 'Hidden follows Revealed');
  assert.equal(pinPresentation(loc({state: 'unidentified'}), {pinSizes: sizes}).size, 40, 'a normal place is unaffected');
});
test('effectivePin names the source: world-regions', () => {
  const e = effectivePin(loc({isRegion: true}), [], '', sizes);
  assert.deepEqual([e.size, e.from.size, e.unidentifiedSize, e.from.unidentifiedSize], [80, 'world-regions', 70, 'world-regions']);
  const own = effectivePin(loc({isRegion: true, pin: {size: 99}}), [], '', sizes);
  assert.deepEqual([own.size, own.from.size], [99, 'own']);
  const place = effectivePin(loc(), [], '', sizes);
  assert.deepEqual([place.size, place.from.size], [50, 'world']);
});
test('players never receive the new setting or a Regions size', () => {
  const l = normalizeLocation(loc({isRegion: true, state: 'revealed', name: '[TEST] Reach'}));
  const view = JSON.stringify(playerView({...l, published: publishable(l)}, [l]));
  assert.doesNotMatch(view, /regionSize|regions|world-regions/);
});
