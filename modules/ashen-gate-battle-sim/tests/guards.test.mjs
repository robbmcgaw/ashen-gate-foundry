import test from 'node:test';
import assert from 'node:assert/strict';
import {assertGM, assertSimScene, guardDecision, tokenProblems, SimRefusal, runBlockedReason} from '../scripts/guards.mjs';
import {MODULE_ID} from '../scripts/constants.mjs';

const gmGame = (extra = {}) => ({user: {isGM: true}, users: [], combats: [], ...extra});
const scene = (over = {}) => ({id: 'S1', name: '[TEST] Arena', active: false, grid: {isSquare: true}, tokens: [], flags: {[MODULE_ID]: {sim: {kind: 'copy', sourceSceneId: 'S0'}}}, getFlag(m, k) { return this.flags[m]?.[k]; }, ...over});
const tok = (o = {}) => ({id: 't', name: '[TEST] Goblin', actorLink: false, actor: {}, ...o});
const refuses = (fn, code) => assert.throws(fn, e => e instanceof SimRefusal && (!code || e.code === code));

test('non-GM is refused everywhere', () => {
  refuses(() => assertGM({user: {isGM: false}}), 'not-gm');
  refuses(() => assertSimScene(scene(), {game: {user: {isGM: false}}}), 'not-gm');
});
test('a scene without the flag, the active scene and a viewed scene are refused', () => {
  refuses(() => assertSimScene(scene({flags: {}}), {game: gmGame()}), 'not-sim');
  refuses(() => assertSimScene(scene({active: true}), {game: gmGame()}), 'active');
  refuses(() => assertSimScene(scene(), {game: gmGame({users: [{name: 'Pia', active: true, isGM: false, viewedScene: 'S1'}]})}), 'viewed');
  refuses(() => assertSimScene(scene(), {game: gmGame({combats: [{scene: {id: 'S1'}, getFlag: () => undefined}]})}), 'foreign-combat');
  refuses(() => assertSimScene(scene({grid: {isSquare: false}}), {game: gmGame()}), 'grid');
  refuses(() => assertSimScene(scene({flags: {[MODULE_ID]: {sim: {kind: 'copy', sourceSceneId: 'S1'}}}}), {game: gmGame()}), 'self-source');
});
test('linked tokens and tokens without an actor are refused with a message', () => {
  const s = scene({tokens: [tok({id: 'a', actorLink: true, name: '[TEST] Bran'}), tok({id: 'b', actor: null, name: '[TEST] Ghost'})]});
  const probs = tokenProblems(s.tokens);
  assert.equal(probs.length, 2);
  assert.match(probs[0], /\[TEST\] Bran is linked/);
  assert.match(runBlockedReason(s, {game: gmGame()}), /no actor/);
});
test('a clean sim scene passes', () => {
  assert.equal(assertSimScene(scene({tokens: [tok()]}), {game: gmGame()}).kind, 'copy');
  assert.equal(runBlockedReason(scene({tokens: [tok()]}), {game: gmGame()}), '');
});
test('write guard: real actor refused, sim token actor allowed, other-scene token refused', () => {
  const realActor = {documentName: 'Actor', name: '[TEST] Real', isToken: false, parent: null};
  assert.equal(guardDecision(realActor, 'S1').allow, false);
  const simActor = {documentName: 'Actor', name: 'x', isToken: true, token: {parent: {id: 'S1'}}};
  assert.equal(guardDecision(simActor, 'S1').allow, true);
  const item = {documentName: 'Item', name: 'Sword', parent: simActor};
  assert.equal(guardDecision(item, 'S1').allow, true);
  const realItem = {documentName: 'Item', name: 'Sword', parent: realActor};
  assert.equal(guardDecision(realItem, 'S1').allow, false);
  const effect = {documentName: 'ActiveEffect', name: 'e', parent: realItem};
  assert.equal(guardDecision(effect, 'S1').allow, false);
  assert.equal(guardDecision({documentName: 'Token', parent: {id: 'S9'}}, 'S1').allow, false);
  assert.equal(guardDecision({documentName: 'Token', parent: {id: 'S1'}}, 'S1').allow, true);
  assert.equal(guardDecision({documentName: 'Combat', scene: {id: 'S9'}}, 'S1').allow, false);
  assert.equal(guardDecision({documentName: 'Journal'}, 'S1').allow, true);
});
