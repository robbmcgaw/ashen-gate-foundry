import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSetup, normalizeParams, effectiveParams, participants, setupProblems, resetPlan, sideForDisposition, DEFAULT_PARAMS} from '../scripts/plan.mjs';

test('defaults: two sides, rules on their defaults', () => {
  const s = normalizeSetup({}, []);
  assert.deepEqual(s.sides.map(x => x.name), ['Side A', 'Side B']);
  assert.deepEqual(s.rules, {fullStart: true, ambush: false, fledDefeated: true, roundCap: 30, chatCards: false, pan: true, allowFlagWrites: false, avoidFriendlyFire: true, allyWeight: 1, allyMargin: 20, legendaryResistance: true});
});
test('bad values fall back; unknown tokens and sides are dropped', () => {
  const p = normalizeParams({target: 'nonsense', healBelow: 'x', fleeAt: 150});
  assert.equal(p.target, 'nearest'); assert.equal(p.healBelow, 35); assert.equal(p.fleeAt, 100);
  const s = normalizeSetup({assignments: {t1: {side: 'a'}, t2: {side: 'z'}, gone: {side: 'a'}}, rules: {roundCap: -4}}, ['t1', 't2']);
  assert.deepEqual(Object.keys(s.assignments), ['t1']);
  assert.equal(s.rules.roundCap, 30);
});
test('overrides layer over side defaults', () => {
  const e = effectiveParams({target: 'lowest-hp'}, {fleeAt: 25});
  assert.equal(e.target, 'lowest-hp'); assert.equal(e.fleeAt, 25); assert.equal(e.stance, DEFAULT_PARAMS.stance);
  const s = normalizeSetup({assignments: {t1: {side: 'a', override: {fleeAt: 10}}}}, ['t1']);
  assert.deepEqual(s.assignments.t1.override, {fleeAt: 10});
});
test('participants follow side order; a run needs two used sides', () => {
  const s = normalizeSetup({assignments: {t2: {side: 'b'}, t1: {side: 'a'}}}, ['t1', 't2']);
  assert.deepEqual(participants(s).map(p => p.tokenId), ['t1', 't2']);
  assert.equal(setupProblems(s).length, 0);
  assert.equal(setupProblems(normalizeSetup({assignments: {t1: {side: 'a'}}}, ['t1'])).length, 1);
});
test('reset plan deletes current tokens and recreates the baseline, copying data', () => {
  const baseline = [{_id: 'x', name: '[TEST] Goblin'}];
  const plan = resetPlan({currentTokenIds: ['x', 'y'], baseline, combatIds: ['c'], messageIds: ['m']});
  assert.deepEqual(plan.deleteTokenIds, ['x', 'y']);
  assert.notEqual(plan.createTokens[0], baseline[0]);
  assert.deepEqual(plan.deleteCombatIds, ['c']);
  assert.equal(sideForDisposition(-1, normalizeSetup({}, []).sides), 'b');
});
