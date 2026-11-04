/** 0.46.0: Travel views the collection's scene, one view at a time; the Note sync skips unsaved scenes; a failed view logs one structured line.
 *  Mocked Foundry: proves the logic and the line shape, not the live canvas or Foundry's own notification. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installFoundry} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {readAll, writeAll, readViews, placeNote, syncSceneNotes} from '../scripts/store.mjs';
import {isPersistedScene, viewDiagnostics} from '../scripts/travel.mjs';

const canvasState = {viewingId: null, loading: false, ready: true};
const log = [];
const mk = (id, {delay = 0, fail = null, extra = {}} = {}) => ({documentName: 'Scene', id, uuid: `Scene.${id}`, name: `[TEST] ${id}`, navigation: true,
  view: async () => { log.push(`start:${id}`); if (delay) await new Promise(r => setTimeout(r, delay)); if (fail) throw new Error(fail); canvasState.viewingId = id; log.push(`end:${id}`); }, ...extra});

async function boot(scenes, resolveScene) {
  const game = installFoundry(); log.length = 0; Object.assign(canvasState, {viewingId: null, loading: false, ready: true});
  const api = createApi({version: '0.50.0', isGM: () => true, playerAccessEnabled: () => true, setPlayerAccess: async () => {}, readAll, writeAll, readViews, placeNote,
    open: () => {}, openLocation: () => {}, resolveScene, currentUser: () => game.user, sceneState: () => ({...canvasState})});
  const a = await api.saveLocation({id: 'LOC-TEST-A', name: '[TEST] A', sceneUuids: scenes.map(s => s.uuid)});
  return {api, ref: a.id};
}

test('serialised: two Travel calls never run their views at the same time', async () => {
  const s1 = mk('one', {delay: 20}), s2 = mk('two', {delay: 5}), all = {one: s1, two: s2};
  const {api, ref} = await boot([s1, s2], u => all[u.replace('Scene.', '')]);
  const [r1, r2] = await Promise.all([api.travelToLocation(ref, {sceneUuid: 'Scene.one'}), api.travelToLocation(ref, {sceneUuid: 'Scene.two'})]);
  assert.deepEqual(log, ['start:one', 'end:one', 'start:two', 'end:two']);
  assert.equal(r1.ok, true); assert.equal(r2.ok, true);
});

test('serialised: the second Travel to the scene now on screen answers "already" and starts no view', async () => {
  const s1 = mk('one', {delay: 10});
  const {api, ref} = await boot([s1], () => s1);
  const [r1, r2] = await Promise.all([api.travelToLocation(ref, {sceneUuid: 'Scene.one'}), api.travelToLocation(ref, {sceneUuid: 'Scene.one'})]);
  assert.equal(r1.already, undefined); assert.equal(r2.already, true);
  assert.deepEqual(log, ['start:one', 'end:one']);
});

test('a failed view logs ONE structured line and keeps the reason; the chain survives', async () => {
  const bad = mk('bad', {fail: 'Boom'}), good = mk('good'), all = {bad, good};
  const {api, ref} = await boot([bad, good], u => all[u.replace('Scene.', '')]);
  const warns = []; const orig = console.warn; console.warn = (...a) => warns.push(a);
  let r;
  try { r = await api.travelToLocation(ref, {sceneUuid: 'Scene.bad'}); } finally { console.warn = orig; }
  assert.deepEqual(r, {ok: false, reason: 'Boom'});
  assert.equal(warns.length, 1);
  assert.match(warns[0][0], /Travel could not view the scene/);
  assert.deepEqual(Object.keys(warns[0][1]), ['sceneId', 'isCollectionDocument', 'collection', 'pack', 'isEmbedded', 'parent', 'canvasLoading', 'canvasReady', 'viewingSceneId', 'viewInFlight', 'error']);
  assert.equal(warns[0][1].sceneId, 'bad'); assert.equal(warns[0][1].error, 'Boom'); assert.equal(warns[0][1].viewInFlight, false);
  assert.equal((await api.travelToLocation(ref, {sceneUuid: 'Scene.good'})).ok, true);
});

test('viewDiagnostics: collection identity, pack, parent and canvas flags', () => {
  const scene = {id: 's1', collection: {name: 'scenes'}, pack: null, isEmbedded: false, parent: null};
  const same = viewDiagnostics(scene, new Error('x'), {state: {loading: true, ready: false, viewingId: 'other'}, inFlight: true, collection: {get: () => scene}});
  assert.deepEqual(same, {sceneId: 's1', isCollectionDocument: true, collection: 'scenes', pack: null, isEmbedded: false, parent: null,
    canvasLoading: true, canvasReady: false, viewingSceneId: 'other', viewInFlight: true, error: 'x'});
  assert.equal(viewDiagnostics(scene, 'e', {collection: {get: () => ({})}}).isCollectionDocument, false);
  assert.equal(viewDiagnostics(null, null, {}).sceneId, null);
});

test('resolveScene in main.mjs prefers the Scenes collection over fromUuidSync', () => {
  const src = fs.readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('function resolveScene('), src.indexOf('function sceneBannerArt('));
  assert.ok(body.indexOf('game.scenes?.get') > -1 && body.indexOf('game.scenes?.get') < body.indexOf('fromUuidSync'));
  const app = fs.readFileSync(new URL('../scripts/app.mjs', import.meta.url), 'utf8');
  const open = app.slice(app.indexOf("case 'open-scene'"), app.indexOf("case 'browse-pin'"));
  assert.ok(open.indexOf('game.scenes?.get') > -1 && open.indexOf('game.scenes?.get') < open.indexOf('fromUuid('));
});

test('isPersistedScene and the Note sync guard: no embedded write to a temporary, compendium or id-less scene', async () => {
  assert.equal(isPersistedScene({id: 'a'}), true);
  for (const bad of [null, {}, {id: 'a', isTemporary: true}, {id: 'a', pack: 'world.x'}, {id: 'a', isEmbedded: true}]) assert.equal(isPersistedScene(bad), false);
  installFoundry();
  const writes = [];
  const note = {id: 'n1', getFlag: () => undefined};
  for (const scene of [{id: 'a', isTemporary: true}, {pack: 'world.p'}, {id: ''}]) {
    await syncSceneNotes({...scene, notes: [note], updateEmbeddedDocuments: async () => writes.push('u'), createEmbeddedDocuments: async () => writes.push('c'), deleteEmbeddedDocuments: async () => writes.push('d')}, []);
  }
  assert.deepEqual(writes, []);
});
