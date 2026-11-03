import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTestCopy, markScene, unmarkScene, discardCopy, resetScene, captureBaseline, saveSetup, readSetupJson} from '../scripts/scene-ops.mjs';
import {SimRefusal} from '../scripts/guards.mjs';
import {MODULE_ID} from '../scripts/constants.mjs';

const tokenDoc = (id, o = {}) => ({id, name: id, actor: {}, actorLink: false, toObject() { return {_id: id, name: id, actorLink: this.actorLink, delta: {x: 1}}; }, ...o});
function sceneDoc(id, tokens, flags = {}) {
  const s = {id, name: `[TEST] ${id}`, active: false, grid: {isSquare: true}, tokens, flags, updates: [], deleted: false,
    getFlag(m, k) { return this.flags[m]?.[k]; },
    toObject() { return {_id: id, name: this.name, active: true, navigation: true, tokens: [], flags: {}}; },
    async update(u) { this.updates.push(u); for (const [k, v] of Object.entries(u)) { const m = /^flags\.([^.]+)\.(-=)?(.+)$/.exec(k); if (m) { this.flags[m[1]] ??= {}; if (m[2]) delete this.flags[m[1]][m[3]]; else this.flags[m[1]][m[3]] = v; } } },
    async delete() { this.deleted = true; },
    async deleteEmbeddedDocuments(n, ids) { this.log.push(['delete', n, ids]); this.tokens = this.tokens.filter(t => !ids.includes(t.id)); },
    async createEmbeddedDocuments(n, docs, o) { this.log.push(['create', n, docs.map(d => d._id), o]); },
    log: []};
  return s;
}
const env = (extra = {}) => { const created = []; return {game: {user: {isGM: true}, users: [], folders: [], combats: [], messages: []}, Folder: {create: async d => ({id: 'F', ...d})}, CONST: {DOCUMENT_OWNERSHIP_LEVELS: {NONE: 0}},
  Scene: {create: async d => { const s = sceneDoc('COPY', (d.tokens ?? []).map((t, i) => tokenDoc(`c${i}`)), d.flags); s.name = d.name; s.created = d; created.push(s); return s; }}, created, Combat: {deleteDocuments: async () => {}}, ChatMessage: {deleteDocuments: async () => {}}, ...extra}; };

test('test copy: hidden, unlinked copies, original untouched, baseline saved', async () => {
  const e = env();
  const src = sceneDoc('SRC', [tokenDoc('a', {actorLink: true}), tokenDoc('b'), tokenDoc('ghost', {actor: null})]);
  const { scene: copy, skippedTokens } = await makeTestCopy(src, e);
  const made = e.created[0].created;
  assert.equal(made.name, '[Sim] [TEST] SRC');
  assert.equal(made.active, false); assert.equal(made.navigation, false); assert.equal(made.ownership.default, 0);
  assert.ok(made.tokens.every(t => t.actorLink === false && !('delta' in t) && !('_id' in t)));
  assert.equal(made.tokens.length, 2); assert.equal(skippedTokens, 1);
  assert.equal(made.flags[MODULE_ID].sim.sourceSceneId, 'SRC');
  assert.equal(src.updates.length, 0, 'the source scene is never written');
  assert.equal(copy.flags[MODULE_ID].sim.baseline.length, 2);
});
test('non-GM and already-sim are refused', async () => {
  await assert.rejects(makeTestCopy(sceneDoc('S', []), env({game: {user: {isGM: false}}})), SimRefusal);
  await assert.rejects(makeTestCopy(sceneDoc('S', [], {[MODULE_ID]: {sim: {kind: 'copy'}}}), env()), /already a sim scene/);
});
test('mark refuses the active scene, linked tokens; marks a clean one with a baseline; unmark removes the flag', async () => {
  const e = env();
  const live = sceneDoc('L', [tokenDoc('a')]); live.active = true;
  await assert.rejects(markScene(live, e), /active scene/);
  await assert.rejects(markScene(sceneDoc('L2', [tokenDoc('a', {actorLink: true, name: '[TEST] Bran'})]), e), /\[TEST\] Bran is linked/);
  const ok = sceneDoc('D', [tokenDoc('a'), tokenDoc('b')]);
  await markScene(ok, e);
  assert.equal(ok.flags[MODULE_ID].sim.kind, 'dedicated'); assert.equal(ok.flags[MODULE_ID].sim.baseline.length, 2);
  await unmarkScene(ok, e);
  assert.equal(ok.flags[MODULE_ID].sim, undefined);
  const copy = sceneDoc('C', [], {[MODULE_ID]: {sim: {kind: 'copy'}}});
  await assert.rejects(unmarkScene(copy, e), /Discard it/);
});
test('discard deletes only test copies', async () => {
  const e = env();
  const copy = sceneDoc('C', [], {[MODULE_ID]: {sim: {kind: 'copy'}}});
  await discardCopy(copy, e); assert.equal(copy.deleted, true);
  const ded = sceneDoc('D', [], {[MODULE_ID]: {sim: {kind: 'dedicated'}}});
  await assert.rejects(discardCopy(ded, e), /not a test copy/);
  assert.equal(ded.deleted, false);
});
test('reset deletes the tokens and recreates the baseline with its ids', async () => {
  const e = env();
  const s = sceneDoc('D', [tokenDoc('x'), tokenDoc('y')], {[MODULE_ID]: {sim: {kind: 'dedicated', baseline: [{_id: 'x', name: 'x'}]}}});
  await resetScene(s, e);
  assert.deepEqual(s.log[0], ['delete', 'Token', ['x', 'y']]);
  assert.deepEqual(s.log[1].slice(0, 3), ['create', 'Token', ['x']]);
  assert.deepEqual(s.log[1][3], {keepId: true});
  const none = sceneDoc('N', [], {[MODULE_ID]: {sim: {kind: 'dedicated', baseline: []}}});
  await assert.rejects(resetScene(none, e), /no saved baseline/);
});
test('setup round-trips as one JSON flag', async () => {
  const s = sceneDoc('D', [], {[MODULE_ID]: {sim: {kind: 'dedicated'}}});
  await saveSetup(s, {sides: [], assignments: {}});
  assert.deepEqual(readSetupJson(s), {sides: [], assignments: {}});
});
