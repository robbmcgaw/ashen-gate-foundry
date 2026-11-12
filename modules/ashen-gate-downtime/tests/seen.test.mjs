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

// ---------- item 4: seen per player, not per browser ----------
const {createUserSeenStore, SEEN_FLAG} = await import('../scripts/seen.mjs');
/** A User document stand-in: flags written through setFlag only, as Foundry does for the user's own document. */
const fakeUser = (id, flags = {}) => {
  const u = {id, flags: structuredClone(flags), writes: 0, getFlag: (scope, key) => u.flags?.[scope]?.[key], async setFlag(scope, key, v) { u.writes += 1; u.flags[scope] ??= {}; u.flags[scope][key] = structuredClone(v); }};
  return u;
};

test('item 4: seen results live on the player\'s User document, so a new computer does not show old results again', async () => {
  const t = await presented(makeTable());
  const a = await released(t, t.p2, 'A2', '[TEST] Seen on the laptop.');
  t.users.get('p2').active = false;
  await t.gm.service.release();
  t.users.get('p2').active = true;
  const bram = fakeUser('p2');
  const laptop = createUserSeenStore({user: bram, legacy: {storage: memory(), key: seenKey('w', 'p2')}});
  await laptop.migrate();
  assert.deepEqual(waitingResults({model: t.p2.service.model(), seen: laptop}).map(r => r.id), [a]);
  const win = new ResultsWindow({service: t.p2.service, ids: [a], seen: laptop, env: {ui: {notifications: {info() {}, warn() {}}}}});
  await win.close();
  await laptop.settled();
  assert.deepEqual(bram.flags['ashen-gate-downtime'][SEEN_FLAG], [a], 'written on the user, by that user');
  // The same player on a new computer: empty local storage, nothing shown again.
  const desktop = createUserSeenStore({user: bram, legacy: {storage: memory(), key: seenKey('w', 'p2')}});
  assert.equal(await desktop.migrate(), false, 'nothing to move from a fresh browser');
  assert.deepEqual(waitingResults({model: t.p2.service.model(), seen: desktop}), []);
  // Another player's list is their own.
  assert.equal(createUserSeenStore({user: fakeUser('p1')}).has(a), false);
});

test('item 4: 0.6.0\'s per-browser list is merged into the user flag once per browser; re-running writes nothing; nothing is lost', async () => {
  const old = memory();
  createSeenStore({storage: old, key: seenKey('w', 'p1')}).add(['DT-REQ-0001', 'DT-REQ-0002']);
  const mira = fakeUser('p1', {'ashen-gate-downtime': {[SEEN_FLAG]: ['DT-REQ-0003']}}); // saved from another computer already
  const s = createUserSeenStore({user: mira, legacy: {storage: old, key: seenKey('w', 'p1')}});
  assert.equal(await s.migrate(), true);
  assert.deepEqual(mira.flags['ashen-gate-downtime'][SEEN_FLAG].sort(), ['DT-REQ-0001', 'DT-REQ-0002', 'DT-REQ-0003'], 'merged, never replaced');
  const writes = mira.writes;
  assert.equal(await s.migrate(), false);
  assert.equal(await createUserSeenStore({user: mira, legacy: {storage: old, key: seenKey('w', 'p1')}}).migrate(), false, 'a new session in the same browser: already moved');
  assert.equal(mira.writes, writes, 're-running writes nothing');
  assert.equal(old.getItem(seenKey('w', 'p1')), JSON.stringify(['DT-REQ-0001', 'DT-REQ-0002']), 'the old list is left alone');
});

test('item 4: a seen id counts at once; a failed flag write or a broken flag never breaks login; the newest are kept', async () => {
  const warned = [];
  const broken = {getFlag() { throw new Error('no'); }, async setFlag() { throw new Error('[TEST] refused'); }};
  const s = createUserSeenStore({user: broken, legacy: {storage: {getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }}, key: 'k'}, warn: (...a) => warned.push(a)});
  assert.equal(await s.migrate(), false);
  s.add('DT-REQ-0009');
  assert.equal(s.has('DT-REQ-0009'), true, 'counted before the write comes back');
  await s.settled();
  assert.equal(warned.length, 1);
  const odd = createUserSeenStore({user: fakeUser('p1', {'ashen-gate-downtime': {[SEEN_FLAG]: 'not a list'}})});
  assert.deepEqual(odd.list(), []);
  const many = createUserSeenStore({user: fakeUser('p1')});
  many.add(Array.from({length: SEEN_KEPT + 20}, (_, i) => `DT-REQ-${i}`));
  assert.equal(many.list().length, SEEN_KEPT);
  assert.equal(many.has('DT-REQ-0'), false, 'the oldest go first');
});
