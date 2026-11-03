import test from 'node:test';
import assert from 'node:assert/strict';
import {runtime, working, checkWrite, checkChat, startRun} from '../scripts/runner.mjs';
import {createApi} from '../scripts/api.mjs';
import {normalizeSetup} from '../scripts/plan.mjs';
import {MODULE_ID} from '../scripts/constants.mjs';

const realActor = {documentName: 'Actor', name: '[TEST] Real', isToken: false};
test('the write guard only watches while the sim is working, and cancels foreign writes', async () => {
  runtime.active = {sceneId: 'S1', chatCards: false};
  let said = null; runtime.onViolation = m => { said = m; };
  assert.equal(checkWrite(realActor), true, 'idle: not watching');
  await working(async () => { assert.equal(checkWrite(realActor, 'preUpdateActor', {'system.attributes.hp.value': 3}), false); });
  assert.match(said, /^Guard: stopped\. Blocked a change to the real actor on \[TEST\] Real: system\.attributes\.hp\.value\./);
  assert.equal(runtime.busy, 0);
  runtime.active = null; runtime.onViolation = null;
});
test('chat is dropped while working, or whispered to GMs and flagged when cards are on', async () => {
  runtime.active = {sceneId: 'S1', chatCards: false};
  await working(async () => assert.equal(checkChat({}), false));
  assert.equal(checkChat({}), true);
  runtime.active = {sceneId: 'S1', chatCards: true};
  let upd = null;
  await working(async () => assert.equal(checkChat({updateSource: u => { upd = u; }}, {ChatMessage: {getWhisperRecipients: () => [{id: 'gm1'}]}}), true));
  assert.deepEqual(upd.whisper, ['gm1']); assert.equal(upd.flags[MODULE_ID].runId, 'S1');
  runtime.active = null;
});
test('startRun refuses a live scene and a non-GM; nothing starts', async () => {
  const game = {user: {isGM: true}, users: [], combats: []};
  const live = {id: 'L', name: 'Live', active: true, grid: {isSquare: true}, tokens: [], getFlag: () => undefined, flags: {}};
  await assert.rejects(startRun({scene: live, setup: normalizeSetup({}, []), env: {game}}), /not a sim scene/);
  await assert.rejects(startRun({scene: live, setup: normalizeSetup({}, []), env: {game: {user: {isGM: false}}}}), /Only the GM/);
  assert.equal(runtime.active, null);
});
test('every API call refuses a non-GM', async () => {
  globalThis.game = {user: {isGM: false}};
  const api = createApi({open: () => {}});
  for (const [name, fn] of Object.entries(api)) {
    if (typeof fn !== 'function' || ['isRunning'].includes(name)) continue;
    assert.throws(() => fn({}), /Only the GM/, name);
  }
  delete globalThis.game;
});

test('the last report is stored on the sim scene, never in a world setting', async () => {
  const { storeReport, loadLastRun } = await import('../scripts/runner.mjs');
  const scene = {flags: {}, async update(u) { for (const [k, v] of Object.entries(u)) { const m = /^flags\.([^.]+)\.(.+)$/.exec(k); (this.flags[m[1]] ??= {})[m[2]] = v; } }, getFlag(m, k) { return this.flags[m]?.[k]; }};
  await storeReport(scene, {winner: 'a'}, [{kind: 'start'}, ...Array.from({length: 7000}, (_, n) => ({n}))]);
  const back = loadLastRun(scene);
  assert.equal(back.report.winner, 'a');
  assert.equal(back.events.length, 6000);
  assert.equal(back.events[0].kind, 'start', 'the start event (setup and roster) is always kept');
  assert.equal(loadLastRun({getFlag: () => 'not json'}), null);
});

test('health bars are switched on for the sim tokens of a test copy only, and only when the rule is on', async () => {
  const { showBarsOnCopy } = await import('../scripts/runner.mjs');
  const mk = kind => { const calls = []; return {calls, getFlag: (m, k) => ({kind}), flags: {[MODULE_ID]: {sim: {kind}}}, updateEmbeddedDocuments: async (n, u) => calls.push([n, u])}; };
  const parts = [{tokenId: 't1'}, {tokenId: 't2'}];
  const copy = mk('copy'), dedicated = mk('dedicated'), off = mk('copy');
  assert.equal(await showBarsOnCopy(copy, parts, {showBars: true}, {CONST: {TOKEN_DISPLAY_MODES: {ALWAYS: 50}}}), true);
  assert.deepEqual(copy.calls[0], ['Token', [{_id: 't1', displayBars: 50}, {_id: 't2', displayBars: 50}]]);
  assert.equal(await showBarsOnCopy(dedicated, parts, {showBars: true}), false); assert.equal(dedicated.calls.length, 0);
  assert.equal(await showBarsOnCopy(off, parts, {showBars: false}), false); assert.equal(off.calls.length, 0);
});
