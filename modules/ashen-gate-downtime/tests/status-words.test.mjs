/** N6: plain status words for a character (Requests/Period tables, the camp band). Synthetic [TEST] data; mocked Foundry. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable, presented} from './fake-world.mjs';
import {characterStatus} from '../scripts/model.mjs';
import {campView} from '../scripts/camp-model.mjs';

const released = {status: 'resolved', result: {released: true}, activityId: 'X'};
const lib = {X: {name: '[TEST] Working'}};

test('N6: "Done" only when everything is released and every day is used or the plan is locked; else "Ready · n days free"', () => {
  assert.deepEqual(characterStatus([released], {remaining: 5, locked: false, unit: 'day', library: lib}), {status: 'Ready · 5 days free', word: 'Ready'});
  assert.deepEqual(characterStatus([released], {remaining: 1, locked: false, unit: 'day', library: lib}), {status: 'Ready · 1 day free', word: 'Ready'});
  assert.equal(characterStatus([released], {remaining: 0, locked: false, unit: 'day', library: lib}).status, 'Done');
  assert.equal(characterStatus([released], {remaining: 5, locked: true, unit: 'day', library: lib}).status, 'Done');
  assert.equal(characterStatus([released, {status: 'pending'}], {remaining: 0, locked: true, unit: 'day', library: lib}).status, 'Waiting for GM');
  assert.equal(characterStatus([released, {status: 'approved', activityId: 'X'}], {remaining: 0, locked: false, unit: 'day', library: lib}).status, 'Chose: [TEST] Working');
  assert.equal(characterStatus([], {remaining: 7, locked: false, unit: 'day', library: lib}).status, 'Has not chosen');
});

test('N6: through the service: results in with days left read Ready, then Done once the GM marks the character done picking', async () => {
  const t = await presented(makeTable());
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 2});
  await t.gm.service.approve(r.id, {});
  await t.gm.service.resolve(r.id, {text: '[TEST] Paid work.'});
  await t.gm.service.release();
  const gmRow = () => t.gm.service.model().characters.find(c => c.actorId === 'A1');
  assert.equal(gmRow().status, 'Ready · 5 days free');
  assert.equal(gmRow().summary, '5 days left · Ready', 'the time is said once');
  assert.equal(t.p1.service.model().characters[0].status, 'Ready · 5 days free', 'the player reads the same');
  const v = campView({model: t.gm.service.model(), cfg: t.gm.service.config(), drafts: []});
  assert.equal(v.characters.find(c => c.actorId === 'A1').summary, '2 of 7 days taken · Ready');
  await t.gm.service.lockCharacter('A1');
  assert.equal(gmRow().status, 'Done');
});
