/**
 * Robb's Q3: activating a Scene that is linked to a place makes that place the party's Active place ("Your party is here", activeLocations, the
 * activeChanged notice) and clears Active elsewhere. Activation only, the primary GM's client only, a scene linked to several places changes nothing
 * (the GM is told which), viewing never changes it, and the GM Setup switch turns it off. Travel's "Party is in" is not touched.
 * Mocked Foundry journals (foundry-mock.mjs) and the real API and store; synthetic [TEST] data. Proves the rules, not the live Scenes bar.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installFoundry, gm, player} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {readAll, writeAll, readViews, placeNote} from '../scripts/store.mjs';
import {createSceneParty, planSceneActive, sceneRefsOf, SCENE_MARKS_SETTING} from '../scripts/scene-party.mjs';
import {createActiveWatcher, ACTIVE_HOOK} from '../scripts/active.mjs';
import {createOverland} from '../scripts/overland.mjs';

const scene = (id, name = `[TEST] ${id}`) => ({id, uuid: `Scene.${id}`, name});
async function boot() {
  const game = installFoundry();
  game.users = [gm, player];
  const api = createApi({version: '0.0.0-test', isGM: () => game.user.isGM, playerAccessEnabled: () => true, readAll, writeAll, readViews, placeNote, open: () => {}, openLocation: () => {}});
  const place = async (id, {state = 'revealed', scenes = [], active = false, archived = false} = {}) => {
    await api.saveLocation({id, name: `[TEST] ${id.slice(9)}`, sceneUuids: scenes, description: '[TEST] somewhere.'});
    if (state !== 'hidden') await api.setLocationState(id, state);
    if (active) await api.setLocationActive(id, true);
    if (archived) await api.archiveLocations([id]);
  };
  await place('LOC-TEST-CAMP', {scenes: ['Scene.camp'], active: true});
  await place('LOC-TEST-FORD', {scenes: ['Scene.ford', 'Scene.ford-night']});
  await place('LOC-TEST-MILL', {state: 'unidentified', scenes: ['Scene.mill']});
  await place('LOC-TEST-TOWN', {scenes: ['Scene.square']});
  await place('LOC-TEST-MARKET', {scenes: ['Scene.square']});   // the same scene on two places
  await place('LOC-TEST-CRYPT', {state: 'hidden', scenes: ['Scene.crypt']});
  await place('LOC-TEST-OLD', {scenes: ['Scene.old']});
  await api.archiveLocations(['LOC-TEST-OLD']).catch(() => {});
  let writes = 0;
  const counted = async all => { writes++; return writeAll(all); };
  const notes = [];
  const handler = ({primary = true, enabled = true} = {}) => createSceneParty({isPrimaryGM: () => primary, enabled: () => enabled, readAll, writeAll: counted, notify: t => notes.push(t), log: () => {}});
  const active = () => api.activeLocations().map(l => l.id);
  return {game, api, handler, notes, active, writes: () => writes};
}

test('activating a scene linked to one place marks it Active and clears the place that had it; the activeChanged notice fires on every client', async () => {
  const t = await boot();
  const fired = [];
  const watcher = createActiveWatcher({read: () => t.api.activeLocations(), isGM: () => true, fire: (name, p) => fired.push([name, p]), notify: () => {}});
  watcher.check();
  assert.deepEqual(t.active(), ['LOC-TEST-CAMP']);
  const plan = await t.handler().onUpdateScene(scene('ford-night'), {active: true, _id: 'ford-night'});
  assert.equal(plan.kind, 'set');
  assert.deepEqual(t.active(), ['LOC-TEST-FORD'], 'the Ford is where the party is; the Camp is cleared');
  watcher.check();
  const ford = t.api.getLocation('LOC-TEST-FORD').pinKey, camp = t.api.getLocation('LOC-TEST-CAMP').pinKey;
  assert.deepEqual(fired, [[ACTIVE_HOOK, {keys: [ford], added: [ford], removed: [camp]}]]);
  // A player's own view follows (the Here now badge, "Your party is here").
  t.game.user = player;
  assert.deepEqual(t.api.activeLocations().map(l => l.name), ['[TEST] FORD']);
  t.game.user = gm;
  // An unidentified place can be Active too (as with the Active switch).
  await t.handler().onUpdateScene(scene('mill'), {active: true});
  assert.deepEqual(t.active(), ['LOC-TEST-MILL']);
  // Activating it again writes nothing.
  const before = t.writes();
  assert.equal((await t.handler().onUpdateScene(scene('mill'), {active: true})).kind, 'same');
  assert.equal(t.writes(), before);
});

test('a scene linked to several places changes nothing and the GM is told which; a hidden place is not marked; an unlinked or archived one is ignored', async () => {
  const t = await boot();
  const plan = await t.handler().onUpdateScene(scene('square', '[TEST] Square'), {active: true});
  assert.equal(plan.kind, 'many');
  assert.deepEqual(t.active(), ['LOC-TEST-CAMP'], 'no guess');
  assert.equal(t.notes.length, 1);
  assert.match(t.notes[0], /The scene \[TEST\] Square is linked to several places \(\[TEST\] MARKET, \[TEST\] TOWN\), so the party marker was not moved/);
  assert.equal((await t.handler().onUpdateScene(scene('crypt'), {active: true})).kind, 'hidden');
  assert.match(t.notes[1], /\[TEST\] CRYPT is hidden/);
  assert.deepEqual(t.active(), ['LOC-TEST-CAMP']);
  assert.equal((await t.handler().onUpdateScene(scene('nowhere'), {active: true})).kind, 'none');
  assert.equal((await t.handler().onUpdateScene(scene('old'), {active: true})).kind, 'none', 'an archived place is not the party\'s');
  assert.equal(t.writes(), 0);
});

test('only activation counts: viewing a scene, or any other Scene update, changes nothing', async () => {
  const t = await boot();
  for (const changes of [{}, {navigation: true}, {active: false}, {name: 'x'}, null]) assert.equal(await t.handler().onUpdateScene(scene('ford'), changes), null);
  assert.deepEqual(t.active(), ['LOC-TEST-CAMP']);
  assert.equal(t.writes(), 0);
});

test('several GMs: only the primary GM\'s client writes; the GM Setup switch off turns it off', async () => {
  const t = await boot();
  const primary = t.handler({primary: true}), other = t.handler({primary: false});
  await Promise.all([primary.onUpdateScene(scene('ford'), {active: true}), other.onUpdateScene(scene('ford'), {active: true})]);
  assert.equal(t.writes(), 1, 'one write');
  assert.deepEqual(t.active(), ['LOC-TEST-FORD']);
  assert.equal(await t.handler({enabled: false}).onUpdateScene(scene('camp'), {active: true}), null);
  assert.deepEqual(t.active(), ['LOC-TEST-FORD'], 'switched off: Active stays');
  assert.equal(SCENE_MARKS_SETTING, 'sceneMarksParty');
});

test('a write that fails is logged and never throws into Foundry\'s hook', async () => {
  const logs = [];
  const h = createSceneParty({isPrimaryGM: () => true, enabled: () => true, readAll: () => [{id: 'LOC-TEST-A', name: 'A', state: 'revealed', published: {}, sceneUuids: ['Scene.a']}],
    writeAll: async () => { throw new Error('[TEST] offline'); }, log: t => logs.push(t)});
  assert.equal(await h.onUpdateScene(scene('a'), {active: true}), null);
  assert.match(logs[0], /offline/);
});

test('pure rules: a scene matches by its uuid or Scene.<id>; several Active places are all cleared', () => {
  assert.deepEqual([...sceneRefsOf({id: 'abc', uuid: 'Scene.abc'})], ['Scene.abc']);
  assert.deepEqual([...sceneRefsOf({id: 'abc'})], ['Scene.abc']);
  assert.equal(planSceneActive({}, []).kind, 'none');
  const locs = [{id: 'LOC-A', name: 'A', active: true, published: {}, state: 'revealed', sceneUuids: []}, {id: 'LOC-B', name: 'B', active: true, published: {}, state: 'revealed', sceneUuids: []},
    {id: 'LOC-C', name: 'C', active: false, published: {}, state: 'revealed', sceneUuids: ['Scene.c']}];
  assert.deepEqual(planSceneActive({id: 'c'}, locs), {kind: 'set', place: {id: 'LOC-C', name: 'C'}, clear: ['LOC-A', 'LOC-B']});
});

test('Travel\'s "Party is in" is separate: activating a scene does not change the chosen area', async () => {
  const t = await boot();
  const world = {pub: {}, sec: {}};
  const svc = createOverland({isGM: () => true, playerTravel: () => true, read: () => structuredClone(world.pub), write: async v => { world.pub = structuredClone(v); },
    readSecret: () => structuredClone(world.sec), writeSecret: async v => { world.sec = structuredClone(v); }, actors: () => [], locations: () => readAll()});
  await svc.setArea('LOC-TEST-TOWN');
  await t.handler().onUpdateScene(scene('ford'), {active: true});
  assert.deepEqual(t.active(), ['LOC-TEST-FORD']);
  assert.equal(svc.state().area.id, 'LOC-TEST-TOWN', 'Party is in stays where the GM put it');
  assert.equal(world.sec.areaRef.id, 'LOC-TEST-TOWN');
});
