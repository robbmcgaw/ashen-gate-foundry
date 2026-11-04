// Pure rules shared with other modules (ag-rules-*.mjs). No Foundry globals; the same file runs in every module that carries the rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as conditions from '../scripts/ag-rules-conditions.mjs';
import * as contracts from '../scripts/ag-rules-contracts.mjs';
import * as multiattack from '../scripts/ag-rules-multiattack.mjs';

const {effectDue} = conditions;

test('each shared rules file exports a RULES_REVISION number', () => {
  for (const m of [conditions, contracts, multiattack]) assert.ok(Number.isInteger(m.RULES_REVISION) && m.RULES_REVISION >= 1);
});

// ---------- effectDue ----------
const fx = (over = {}) => ({edge: null, rounds: null, round: 1, actingId: 'att', sourceId: 'att', sourceName: 'Wolf', statuses: ['prone'], saveEnds: null, ...over});
const due = (f, o = {}) => effectDue({fx: f, event: 'turnEnd', actorId: 'vic', bearerId: 'vic', round: 2, bearerState: 'up', sourceState: null, ...o});

test('effectDue: target edges end the effect for the bearer only, with a reason', () => {
  assert.deepEqual(due(fx({edge: 'targetEnd'})), {why: 'the end of its turn'});
  assert.deepEqual(due(fx({edge: 'targetStart'}), {event: 'turnStart'}), {why: 'the start of its turn'});
  assert.equal(due(fx({edge: 'targetEnd'}), {actorId: 'other'}), null);
  assert.equal(due(fx({edge: 'targetEnd'}), {event: 'turnStart'}), null);
});
test('effectDue: source edges end the effect on the source creature\'s turn', () => {
  assert.deepEqual(due(fx({edge: 'sourceEnd'}), {actorId: 'att'}), {why: "the end of Wolf's turn"});
  assert.deepEqual(due(fx({edge: 'sourceStart'}), {actorId: 'att', event: 'turnStart'}), {why: "the start of Wolf's turn"});
  assert.equal(due(fx({edge: 'sourceEnd'}), {actorId: 'vic'}), null);
});
test('effectDue: an effect never ends on the end-of-turn edge it was applied on', () => {
  assert.equal(due(fx({edge: 'targetEnd', actingId: 'vic', round: 2})), null);
  assert.deepEqual(due(fx({edge: 'targetEnd', actingId: 'vic', round: 1})), {why: 'the end of its turn'});
  assert.equal(due(fx({edge: 'sourceEnd', actingId: 'att', round: 2}), {actorId: 'att'}), null);
  assert.deepEqual(due(fx({edge: 'targetStart', actingId: 'vic', round: 2}), {event: 'turnStart'}), {why: 'the start of its turn'});
});
test('effectDue: rounds count down on roundStart', () => {
  const r = fx({rounds: 2, round: 1});
  assert.equal(due(r, {event: 'roundStart', round: 2}), null);
  assert.deepEqual(due(r, {event: 'roundStart', round: 3}), {why: 'its duration ran out'});
  assert.equal(due(fx({rounds: null}), {event: 'roundStart', round: 9}), null);
  assert.equal(due(r, {event: 'somethingElse', round: 9}), null);
});
test('effectDue: save-ends asks for the save at the end of the bearer\'s own turn when it is up and the effect is not new', () => {
  const s = fx({saveEnds: {ability: 'wis', dc: 14}});
  assert.deepEqual(due(s), {save: {ability: 'wis', dc: 14}});
  assert.equal(due(s, {bearerState: 'down'}), null);
  assert.equal(due(s, {actorId: 'other'}), null);
  assert.equal(due(s, {event: 'turnStart'}), null);
  assert.equal(due(fx({saveEnds: {ability: 'wis', dc: 14}, actingId: 'vic', round: 2})), null);
});
test('effectDue: a grapple ends at the start of any turn once its grappler is down or incapacitated', () => {
  const g = fx({statuses: ['grappled']});
  const at = sourceState => due(g, {event: 'turnStart', actorId: 'zzz', sourceState});
  assert.equal(at({state: 'up', incapacitated: false}), null);
  assert.equal(at(null), null);
  assert.deepEqual(at({state: 'down', incapacitated: false}), {why: 'Wolf can no longer hold it'});
  assert.deepEqual(at({state: 'up', incapacitated: true}), {why: 'Wolf can no longer hold it'});
  assert.equal(due(g, {sourceState: {state: 'down'}}), null);
  assert.equal(effectDue({fx: null, event: 'turnEnd'}), null);
});
