/** F1 "Results waiting at login" (Robb Q5), on the two-client fake table. Synthetic [TEST] data. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable, presented} from './fake-world.mjs';
import {StrictApplicationV2} from './strict-appv2.mjs';
import {createSeenStore, seenKey, waitingResults, SEEN_KEPT} from '../scripts/seen.mjs';
import {resultsWindowHtml} from '../scripts/view.mjs';

globalThis.foundry = {applications: {api: {ApplicationV2: StrictApplicationV2}}};
const {ResultsWindow} = await import('../scripts/app.mjs');
const tick = () => new Promise(r => setTimeout(r, 5));
const memory = () => { const m = new Map(); return {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m}; };

async function released(t, owner, actorId, text) {
  const r = await owner.service.request({actorId, activityId: 'DT-ACT-WORKING', start: owner.service.model().characters.find(c => c.actorId === actorId).slots.find(s => !s.request).n, span: 1});
  await t.gm.service.approve(r.id, {});
  await t.gm.service.resolve(r.id, {text});
  return r.id;
}

test('F1: a player away at release gets one window at the next login listing every result; after closing it, a reload shows nothing', async () => {
  const t = await presented(makeTable());
  const a = await released(t, t.p2, 'A2', '[TEST] The dockhands owe you one.');
  const b = await released(t, t.p2, 'A2', '[TEST] A quiet day at the docks.');
  const mira = await released(t, t.p1, 'A1', '[TEST] Mira\'s secret.');
  t.users.get('p2').active = false;
  await t.gm.service.release();
  await tick();
  assert.equal(t.p2.pushes.filter(p => p.kind === 'result').length, 0, 'away: no pop-up reached them');
  t.users.get('p2').active = true;
  // Login on p2's browser.
  const storage = memory(), seen = createSeenStore({storage, key: seenKey('world-test', 'p2')});
  const list = waitingResults({model: t.p2.service.model(), seen});
  assert.deepEqual(list.map(r => r.id), [a, b], 'both, oldest first, in ONE list; never Mira\'s');
  const win = new ResultsWindow({service: t.p2.service, ids: list.map(r => r.id), seen, env: {ui: {notifications: {info() {}, warn() {}}}}});
  const html = await win._renderHTML();
  assert.match(html, /The GM released these 2 results while you were away\./);
  assert.match(html, /The dockhands owe you one\.[\s\S]*A quiet day at the docks\./);
  assert.doesNotMatch(html, /Mira/);
  assert.match(html, /<footer class="ag-footer"><button type="button" class="ag-btn" data-action="close">Close<\/button>/, 'Close on the left, nothing else in the footer');
  assert.equal(win.options.window?.title ?? ResultsWindow.DEFAULT_OPTIONS.window.title, 'Ashen Gate | Downtime results');
  // Announce one from the window; it reads Announced after the redraw.
  await win.onClick({target: {closest: () => ({dataset: {action: 'announce', id: a}})}, preventDefault() {}});
  assert.match(await win._renderHTML(), /Announced/);
  assert.equal(t.chat.length, 1);
  await win.close();
  assert.deepEqual(waitingResults({model: t.p2.service.model(), seen}), [], 'a reload shows nothing');
  assert.deepEqual(waitingResults({model: t.p2.service.model(), seen: createSeenStore({storage, key: seenKey('world-test', 'p2')})}), [], 'the next session in this browser neither');
  void mira;
});

test('F1: a result seen in its live pop-up is not shown again; the GM, a player without access and a result from before 0.6.0 get nothing', async () => {
  const t = await presented(makeTable());
  const id = await released(t, t.p1, 'A1', '[TEST] Seen live.');
  await t.gm.service.release();
  await tick();
  const push = t.p1.pushes.find(p => p.kind === 'result');
  const storage = memory(), seen = createSeenStore({storage, key: seenKey('w', 'p1')});
  seen.add(push.payload.requestId); // main.mjs showResult does this when the pop-up opens
  assert.deepEqual(waitingResults({model: t.p1.service.model(), seen}), []);
  assert.deepEqual(waitingResults({model: t.gm.service.model(), seen: createSeenStore({storage: memory(), key: 'k'})}), []);
  assert.deepEqual(waitingResults({model: t.p1.service.model(), seen: createSeenStore({storage: memory(), key: 'k'}), allowed: false}), [], 'Player Access off');
  // Saved by 0.5.2: released, no release time.
  delete Object.values(t.settings.state.periods)[0].requests[id].result.releasedAt;
  assert.deepEqual(waitingResults({model: t.p1.service.model(), seen: createSeenStore({storage: memory(), key: 'k'})}), [], 'an old result is not dug up after the update');
});

test('F1: a result from an ended downtime still counts; a character no longer owned is left out; storage that throws never breaks login', async () => {
  const t = await presented(makeTable());
  const id = await released(t, t.p2, 'A2', '[TEST] From last week.');
  t.users.get('p2').active = false;
  await t.gm.service.release();
  await t.gm.service.closePeriod();
  t.users.get('p2').active = true;
  const seen = createSeenStore({storage: memory(), key: 'k'});
  assert.deepEqual(waitingResults({model: t.p2.service.model(), seen}).map(r => r.id), [id]);
  assert.deepEqual(waitingResults({model: t.p1.service.model(), seen}), [], 'p1 does not own Bram');
  const broken = createSeenStore({storage: {getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }}, key: 'k'});
  assert.equal(waitingResults({model: t.p2.service.model(), seen: broken}).length, 1);
  assert.doesNotThrow(() => broken.add([id]));
  const many = createSeenStore({storage: memory(), key: 'k'});
  many.add(Array.from({length: SEEN_KEPT + 20}, (_, i) => `DT-REQ-${i}`));
  assert.equal(many.list().length, SEEN_KEPT);
  assert.equal(resultsWindowHtml([]).includes('<ul class="ag-rows"></ul>'), true);
});
