import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable, presented} from './fake-world.mjs';
import {createCampSync} from '../scripts/camp-sync.mjs';
import {createGmActions} from '../scripts/gm-actions.mjs';
import {createPlanStore} from '../scripts/plan.mjs';
import {CampOverlay} from '../scripts/camp-overlay.mjs';

const settle = () => new Promise(r => setTimeout(r, 5));
const PIC = 'worlds/test/[TEST]-camp.webp';
const setup = async (t, over = {}) => {
  await t.gm.service.seedLibrary();
  await t.gm.service.saveConfig({camp: {image: PIC}, ...over});
  await t.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-CRAFTING', 'DT-ACT-WORKING'], participants: ['A1', 'A2']});
  return t;
};
const camps = client => client.pushes.filter(p => p.kind === 'camp').map(p => p.payload);

test('Present to players opens the camp for every player when a picture is set; a player cannot present', async () => {
  const t = await setup(makeTable());
  await assert.rejects(t.p1.service.presentPeriod(), /Only the GM/);
  const p = await t.gm.service.presentPeriod();
  assert.equal(p.status, 'presented');
  assert.equal(p.campOpen, true);
  assert.equal(t.p1.service.model().period.campOpen, true, 'a reload or late joiner reads the flag');
  await settle();
  assert.deepEqual(camps(t.p1).map(c => [c.open, c.seq]), [[true, 1]]);
  assert.deepEqual(camps(t.p2).map(c => [c.open, c.seq]), [[true, 1]], 'every player, not only the owners of the chosen characters');
  assert.equal(camps(t.gm).length, 0, 'the GM client does not push to itself');
});

test('no picture, or the tick off: presenting does not open the camp, and a second press is refused', async () => {
  const t = makeTable();
  await t.gm.service.seedLibrary();
  await t.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-WORKING'], participants: ['A1']});
  assert.equal((await t.gm.service.presentPeriod()).campOpen, false);
  await assert.rejects(t.gm.service.presentPeriod(), /already been presented/);
  const t2 = await setup(makeTable(), {camp: {image: PIC, autoOpen: false}});
  assert.equal((await t2.gm.service.presentPeriod()).campOpen, false, 'GM Setup tick off');
  await t2.gm.service.closePeriod();
  await t2.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-WORKING'], participants: ['A1']});
  assert.equal((await t2.gm.service.presentPeriod({openCamp: true})).campOpen, true, 'the per-press tick wins over GM Setup');
  const t3 = await setup(makeTable());
  assert.equal((await t3.gm.service.presentPeriod({openCamp: false})).campOpen, false);
  await assert.rejects(t3.gm.service.presentPeriod({openCamp: false}), /already been presented/);
});

test('pressing Present again brings the camp back (new seq, new push); without a picture it is refused', async () => {
  const t = await setup(makeTable());
  await t.gm.service.presentPeriod();
  await t.gm.service.presentPeriod();
  await settle();
  assert.deepEqual(camps(t.p1).map(c => c.seq), [1, 2]);
  assert.equal(t.p1.service.model().period.campSeq, 2);
  await t.gm.service.setCampOpen(false);
  await t.gm.service.presentPeriod();
  assert.equal(t.p1.service.model().period.campSeq, 3);
  assert.equal(t.p1.service.model().period.campOpen, true);
});

test('Close camp for everyone is GM only and pushes; End downtime closes it too', async () => {
  const t = await setup(makeTable());
  await t.gm.service.presentPeriod();
  await assert.rejects(t.p1.service.setCampOpen(false), /Only the GM/);
  await assert.rejects(t.gm.service.setCampOpen('no'), /open or closed/);
  assert.equal(t.p1.service.model().period.campOpen, true, 'a refused player changed nothing');
  assert.equal(await t.gm.service.setCampOpen(false), false);
  await settle();
  assert.equal(camps(t.p2).at(-1).open, false);
  assert.equal(t.p2.service.model().period.campOpen, false);
  await t.gm.service.presentPeriod();
  await t.gm.service.closePeriod();
  await settle();
  assert.equal(camps(t.p1).at(-1).open, false, 'ending the downtime closes the camp on every screen');
  assert.equal(t.p1.service.model().period, null);
});

test('a player without access gets no camp push', async () => {
  const t = await setup(makeTable({access: false}));
  await t.gm.service.presentPeriod();
  await settle();
  assert.equal(camps(t.p1).length, 0);
});

test('old worlds: a period without campSeq reads 0 and the first opening makes it 1', async () => {
  const t = await setup(makeTable());
  delete t.settings.state.periods[t.settings.state.activeId].campSeq;
  assert.equal(t.gm.service.model().period.campSeq, 0);
  await t.gm.service.presentPeriod();
  assert.equal(t.gm.service.model().period.campSeq, 1);
  const cfg = t.gm.service.config();
  assert.equal(cfg.camp.autoOpen, true, 'a world that never saved the tick reads the default');
});

// ---------- the sync on one screen ----------
function screen(client, {access = true} = {}) {
  const log = [];
  const overlay = {isOpen: false, onLeave: null,
    open() { overlay.isOpen = true; log.push('open'); return Promise.resolve(); },
    hide({byUser = true} = {}) { overlay.isOpen = false; log.push(byUser ? 'left' : 'closed'); if (byUser) overlay.onLeave?.(); }};
  const notes = [];
  const sync = createCampSync({service: client.service, overlay, canShow: () => access, notify: (k, m) => notes.push(m)});
  return {overlay, sync, log, notes};
}

test('sync: the camp opens, a player leaving hides it on their screen only, Present again brings it back', async () => {
  const t = await setup(makeTable());
  const s1 = screen(t.p1), s2 = screen(t.p2), sg = screen(t.gm);
  await t.gm.service.presentPeriod();
  for (const s of [s1, s2, sg]) assert.equal(s.sync.sync(), 'opened');
  s1.overlay.hide(); // player one presses Esc
  assert.equal(s2.overlay.isOpen, true, 'player two is untouched');
  assert.equal(s1.sync.sync(), 'left', 'a redraw does not bring it back');
  assert.equal(s1.overlay.isOpen, false);
  await t.gm.service.presentPeriod();
  assert.equal(s1.sync.sync(), 'opened', 'Present again does');
  assert.equal(s2.sync.sync(), 'shown');
  await t.gm.service.setCampOpen(false);
  for (const s of [s1, s2, sg]) assert.equal(s.sync.sync(), 'closed');
  assert.ok([s1, s2, sg].every(s => !s.overlay.isOpen));
  assert.match(s2.notes[0], /closed for everyone/);
});

test('sync: a late joiner or reload sees an open camp; a viewer who opened it by hand keeps it when nothing changed', async () => {
  const t = await setup(makeTable());
  await t.gm.service.presentPeriod();
  const late = screen(t.p1);
  assert.equal(late.sync.sync(), 'opened');
  const t2 = await presented(makeTable()), s = screen(t2.p1);
  s.overlay.isOpen = true; // opened by hand from the Dock; the GM never opened a camp
  assert.equal(s.sync.sync(), 'quiet');
  assert.equal(s.overlay.isOpen, true);
});

test('sync: the socket push and the settings can arrive in either order', async () => {
  const t = await setup(makeTable());
  const s = screen(t.p1);
  assert.equal(s.sync.sync({open: true, seq: 1, periodId: 'DT-PER-0001'}), 'opened', 'the push comes first');
  await t.gm.service.presentPeriod();
  assert.equal(s.sync.sync(), 'shown');
  assert.equal(s.sync.sync({open: false, seq: 0, periodId: 'DT-PER-0001'}), 'shown', 'a stale close is ignored');
  await t.gm.service.setCampOpen(false);
  assert.equal(s.sync.sync({open: false, seq: 1, periodId: 'DT-PER-0001'}), 'closed');
});

test('sync: no access means no camp; a new downtime is not blocked by an old Esc', async () => {
  const t = await setup(makeTable({access: false}));
  await t.gm.service.presentPeriod();
  const blocked = screen(t.p1, {access: false});
  assert.equal(blocked.sync.sync(), 'blocked');
  assert.deepEqual(blocked.log, []);
  const t2 = await setup(makeTable());
  await t2.gm.service.presentPeriod();
  const s = screen(t2.p1);
  s.sync.sync(); s.overlay.hide();
  await t2.gm.service.closePeriod();
  s.sync.sync();
  await t2.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-WORKING'], participants: ['A1']});
  await t2.gm.service.presentPeriod();
  assert.equal(s.sync.sync(), 'opened');
});

// ---------- the GM's requests inside the camp ----------
const overlayFor = (client, extra = {}) => new CampOverlay({service: client.service, plan: createPlanStore(), env: {game: {user: client.user}, ui: {notifications: {info() {}, warn() {}, error() {}}}}, ...extra});

test('the GM drawer lists the queue with the same actions, hotspots say how many wait, players see Result ready', async () => {
  const t = await presented(makeTable());
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  const g = overlayFor(t.gm);
  g.view.drawer = true;
  let html = g.html();
  assert.match(html, /Waiting for approval/);
  assert.match(html, new RegExp(`data-action="req-approve" data-id="${r.id}"`));
  assert.match(html, new RegExp(`data-action="req-reject" data-id="${r.id}"`));
  assert.match(html, /1 waiting/);
  const calls = [];
  g.gm = {approve: async (id, adjusting) => { calls.push(['approve', id, adjusting]); }, reject: async id => { calls.push(['reject', id]); }, resolve: async id => { calls.push(['resolve', id]); }, release: async () => { calls.push(['release']); }, closeCamp: async () => { calls.push(['close']); }};
  g.uiEl = {innerHTML: '', querySelectorAll: () => [], querySelector: () => null, contains: () => false};
  g.layout = () => {};
  await g.dispatch('req-approve', {id: r.id});
  await g.dispatch('req-adjust', {id: r.id});
  await g.dispatch('req-reject', {id: r.id});
  await g.dispatch('req-resolve', {id: r.id});
  await g.dispatch('release', {});
  await g.dispatch('camp-close', {});
  assert.deepEqual(calls.map(c => c[0]), ['approve', 'approve', 'reject', 'resolve', 'release', 'close']);
  assert.equal(calls[1][2], true);
  await t.gm.service.approve(r.id, {});
  html = g.html();
  assert.match(html, /Approved, waiting for a result/);
  assert.match(html, /Write result/);
  await t.gm.service.resolve(r.id, {text: '[TEST] It works.'});
  html = g.html();
  assert.match(html, /Written, not released/);
  assert.match(html, /Release results \(1\)/);
  assert.match(overlayFor(t.p1).html(), /Approved|Free to plan/);
  await t.gm.service.release();
  assert.match(overlayFor(t.p1).html(), /Result ready/);
});

test('the GM band offers Close camp for everyone only while the camp is open; players never see GM buttons', async () => {
  const t = await setup(makeTable());
  await t.gm.service.presentPeriod();
  const gm = overlayFor(t.gm).html(), pl = overlayFor(t.p1).html();
  assert.match(gm, /Close camp for everyone/);
  assert.match(gm, /data-action="release"/);
  assert.doesNotMatch(pl, /Close camp for everyone|req-approve|data-action="release"/);
  await t.gm.service.setCampOpen(false);
  assert.doesNotMatch(overlayFor(t.gm).html(), /Close camp for everyone/);
});

test('a player cannot reach any GM action in the camp: the service refuses each one', async () => {
  const t = await presented(makeTable());
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  const p = overlayFor(t.p1);
  p.uiEl = {innerHTML: '', querySelectorAll: () => [], querySelector: () => null, contains: () => false};
  p.layout = () => {};
  const warned = [];
  p.env = {...p.env, ui: {notifications: {warn: m => warned.push(m), error: m => warned.push(m), info() {}}}};
  for (const a of ['req-approve', 'req-reject', 'req-resolve', 'release', 'camp-close']) {
    // A player's model has no queue, so the GM action finds nothing to act on and changes nothing.
    await p.dispatch(a, {id: r.id}).catch(() => {});
  }
  assert.equal(t.gm.service.model().queue[0].status, 'pending');
  for (const fn of [() => t.p1.service.approve(r.id, {}), () => t.p1.service.reject(r.id, {}), () => t.p1.service.resolve(r.id, {text: 'x'}), () => t.p1.service.release(), () => t.p1.service.setCampOpen(false), () => t.p1.service.presentPeriod()]) {
    await assert.rejects(fn(), /Only the GM/);
  }
});

// ---------- the shared GM actions (dialogs fall back to the browser's prompts here) ----------
test('GM actions: present, close camp and release use the service and respect cancel', async () => {
  const t = await setup(makeTable());
  const notes = [];
  const acts = createGmActions({service: t.gm.service, notify: (k, m) => notes.push(m)});
  globalThis.prompt = () => null;
  assert.equal(await acts.present(), false, 'cancelled');
  assert.equal(t.gm.service.model().period.status, 'setup');
  globalThis.prompt = () => '1';
  assert.equal(await acts.present(), true);
  assert.equal(t.gm.service.model().period.campOpen, true);
  globalThis.confirm = () => false;
  assert.equal(await acts.closeCamp(), false);
  assert.equal(t.gm.service.model().period.campOpen, true);
  globalThis.confirm = () => true;
  assert.equal(await acts.closeCamp(), true);
  assert.equal(t.gm.service.model().period.campOpen, false);
  globalThis.prompt = () => '1';
  assert.equal(await acts.present(), true, 'pressing it again');
  assert.equal(t.gm.service.model().period.campOpen, true);
  assert.equal(await acts.release(), false, 'nothing to release');
  assert.equal(await acts.end(), true);
  assert.equal(t.gm.service.model().period, null);
  delete globalThis.prompt; delete globalThis.confirm;
});
