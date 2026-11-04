import test from 'node:test';
import assert from 'node:assert/strict';
import {freeSlots, runs, checkPlanEntry, toRequest} from '../scripts/plan.mjs';

const settings = {unit: 'day', scribing: {slotsPerLevel: 1, goldPerLevel: 50}, intervals: {short: 1, long: 2}};
const character = {total: 5, requests: [{status: 'pending'}], slots: [1, 2, 3, 4, 5].map(n => ({n, request: n === 2 ? {id: 'R'} : null}))};
const offered = [{id: 'DT-ACT-CRAFTING', name: 'Crafting', kind: 'crafting', slots: null, gold: null}, {id: 'DT-ACT-WORKING', name: 'Working', kind: 'working', slots: null, gold: null}, {id: 'DT-ACT-SCRIBING', name: 'Scribing', kind: 'scribing', slots: null, gold: null}, {id: 'DT-ACT-FIXED', name: 'Fixed', kind: 'custom', slots: 2, gold: 5}];

test('free slots skip held and planned ones; runs group neighbours', () => {
  assert.deepEqual(freeSlots(character), [1, 3, 4, 5]);
  assert.deepEqual(freeSlots(character, [{start: 3, span: 2}]), [1, 5]);
  assert.deepEqual(runs([1, 2, 3, 5]), [[1, 3], [5, 5]]);
});

test('a plan entry is checked against the free slots with a sentence for each mistake', () => {
  const ok = checkPlanEntry({character, offered, drafts: [], form: {activityId: 'DT-ACT-WORKING', start: '3', span: '2', details: 'x'}, settings, max: null});
  assert.equal(ok.ok, true); assert.deepEqual([ok.entry.start, ok.entry.span], [3, 2]);
  assert.match(checkPlanEntry({character, offered, drafts: [], form: {activityId: '', start: '3'}, settings, max: null}).error, /Choose an activity/);
  assert.match(checkPlanEntry({character, offered, drafts: [], form: {activityId: 'DT-ACT-WORKING', start: '1', span: '2'}, settings, max: null}).error, /Day 2 is not free/);
  assert.match(checkPlanEntry({character, offered, drafts: [], form: {activityId: 'DT-ACT-WORKING', start: '5', span: '2'}, settings, max: null}).error, /period ends at day 5/);
  assert.match(checkPlanEntry({character, offered, drafts: [{start: 3, span: 1}], form: {activityId: 'DT-ACT-WORKING', start: '3', span: '1'}, settings, max: null}).error, /not free/);
  assert.match(checkPlanEntry({character, offered, drafts: [], form: {activityId: 'DT-ACT-WORKING', start: '3', span: ''}, settings, max: null}).error, /Choose how many/);
  assert.match(checkPlanEntry({character, offered, drafts: [{start: 5, span: 1}], form: {activityId: 'DT-ACT-WORKING', start: '3', span: '1'}, settings, max: 2}).error, /allows 2 activities each/);
});

test('scribing time and gold follow the spell level; a fixed activity ignores the typed time', () => {
  const s = checkPlanEntry({character, offered, drafts: [], form: {activityId: 'DT-ACT-SCRIBING', start: '3', spell: ' [TEST] Spark ', level: '2'}, settings, max: null});
  assert.equal(s.ok, true); assert.deepEqual([s.entry.span, s.entry.gold, s.entry.spell, s.entry.level], [2, 100, '[TEST] Spark', 2]);
  assert.equal(checkPlanEntry({character, offered, drafts: [], form: {activityId: 'DT-ACT-FIXED', start: '3', span: '9'}, settings, max: null}).entry.span, 2);
  assert.deepEqual(toRequest('A1', s.entry), {actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 3, span: 2, details: '', spell: '[TEST] Spark', level: 2, what: undefined, effort: undefined});
});

test('crafting and cantrip entries carry their effort, text and proposed time', () => {
  const c = checkPlanEntry({character, offered, drafts: [], form: {activityId: 'DT-ACT-CRAFTING', start: '3', what: ' [TEST] Rope ', effort: 'long'}, settings, max: null});
  assert.equal(c.ok, true); assert.deepEqual([c.entry.span, c.entry.what, c.entry.effort], [2, '[TEST] Rope', 'long']);
  assert.deepEqual(toRequest('A1', c.entry).effort, 'long');
  assert.match(checkPlanEntry({character, offered, drafts: [], form: {activityId: 'DT-ACT-CRAFTING', start: '3', what: 'x', effort: 'extended'}, settings, max: null}).error, /Extended effort needs/);
  assert.equal(checkPlanEntry({character, offered, drafts: [], form: {activityId: 'DT-ACT-CRAFTING', start: '3', what: 'x', effort: 'extended', span: '3'}, settings, max: null}).entry.span, 3);
  const cantrip = checkPlanEntry({character, offered, drafts: [], form: {activityId: 'DT-ACT-SCRIBING', start: '3', spell: '[TEST] Spark', level: '0', span: '1'}, settings, max: null});
  assert.equal(cantrip.ok, true); assert.deepEqual([cantrip.entry.span, cantrip.entry.gold, cantrip.entry.level], [1, null, 0]);
  assert.match(checkPlanEntry({character, offered, drafts: [], form: {activityId: 'DT-ACT-SCRIBING', start: '3', spell: 'x', level: '0'}, settings, max: null}).error, /cantrip has no set time/);
});

test('an out-of-range or fractional Scribing level is still refused, so it cannot be added to the plan', () => {
  for (const level of ['10', '3.5', '-1']) {
    const r = checkPlanEntry({character, offered, drafts: [], form: {activityId: 'DT-ACT-SCRIBING', start: '3', spell: '[TEST] Spark', level}, settings, max: null});
    assert.notEqual(r.ok, true, level); assert.match(r.error, /Spell level must be a whole number from 0/, level);
  }
});
