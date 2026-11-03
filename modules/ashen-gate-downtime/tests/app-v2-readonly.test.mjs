import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {makeTable, presented} from './fake-world.mjs';
import {StrictApplicationV2, READ_ONLY_MEMBERS, assignedReadOnlyNames} from './strict-appv2.mjs';

globalThis.foundry = {applications: {api: {ApplicationV2: StrictApplicationV2}}};
const {DowntimeApp, ResultPopup} = await import('../scripts/app.mjs');

test('the mock really rejects assignment to every read-only member', () => {
  const app = new StrictApplicationV2();
  for (const name of READ_ONLY_MEMBERS) assert.throws(() => { app[name] = 1; }, TypeError, name);
});

test('no module script assigns a read-only ApplicationV2 member (this.form = ...)', async () => {
  const dir = new URL('../scripts/', import.meta.url);
  for (const file of await readdir(dir)) {
    if (!file.endsWith('.mjs')) continue;
    assert.deepEqual(assignedReadOnlyNames(await readFile(new URL(file, dir), 'utf8')), [], file);
  }
  assert.deepEqual(assignedReadOnlyNames('this.form = {}; this.options ||= {}; this.element += 1'), ['form', 'options', 'element']);
  assert.deepEqual(assignedReadOnlyNames('this.planForm = {}; this.form == 1'), []);
});

const appFor = (client, extra = {}) => new DowntimeApp({}, {service: client.service, env: {game: {user: client.user}, ui: {notifications: {info() {}, warn() {}, error() {}}}}, access: {get: () => true, set: async () => {}}, ...extra});
const bindEvent = (bind, value) => ({target: {closest: () => ({dataset: {bind}, value, type: 'text'})}});

test('constructing the window against the strict ApplicationV2 works, for a player and the GM', async () => {
  const t = await presented(makeTable());
  for (const client of [t.p1, t.gm]) {
    const app = appFor(client);
    assert.equal(app.rendered, false);
    await app.render({force: true});
    assert.equal(app.rendered, true);
    assert.match(await app._renderHTML(), /Downtime/);
  }
});

test('instance methods never write a read-only member (plan form, drafts, tabs, setup, close)', async () => {
  const t = await presented(makeTable());
  const app = appFor(t.p1);
  await app._renderHTML();
  app.onBind(bindEvent('actorId', t.p1.service.model().characters[0]?.actorId ?? 'x'));
  app.onBind(bindEvent('details', '[TEST] notes'), true);
  app.onBind(bindEvent('activityId', 'DT-ACT-WORKING'));
  app.planForm = {...app.planForm, span: '1'};
  app.discardDrafts();
  await app.dispatch('plan-add');
  await app.dispatch('plan-cancel');
  await app.dispatch('retry');
  await app.close();
  const gm = appFor(t.gm);
  await gm._renderHTML();
  await gm.switchTab('setup');
  await gm.switchTab('requests');
  await gm.close();
  const popup = new ResultPopup({requestId: 'R1', title: '[TEST]', result: 'ok'}, {service: t.p1.service});
  await popup._renderHTML();
  await popup.render({force: true});
  await popup.close();
});
