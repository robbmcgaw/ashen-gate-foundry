import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSetup, normalizeParams, effectiveParams, participants, setupProblems, resetPlan, sideOf, DEFAULT_PARAMS} from '../scripts/plan.mjs';

test('defaults: two sides, rules on their defaults', () => {
  const s = normalizeSetup({}, []);
  assert.deepEqual(s.sides.map(x => x.name), ['Side A', 'Side B']);
  assert.deepEqual(s.rules, {fullStart: true, fledDefeated: true, roundCap: 30, chatCards: false, pan: true, allowFlagWrites: false, avoidFriendlyFire: true, neverDropAlly: true, allowDownedAllyHits: false, allyWeight: 1, allyMargin: 20, legendaryResistance: true, showBars: true, rescueHorizon: 2, legendaryMinPct: 50, aiSkipDying: true, aiFinishLow: true, aiStabilize: true, aiSelfHealFlee: true, aiHealerSafe: true, aiValueEffects: true, aiBreakConcentration: true, aiRescueSafe: true, aiUseEffects: true, aiUseReactions: true, aiValueSneak: true, aiUseExtraAction: true, aiUseBonusMove: true});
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
  const toks = [{id: 't1', disposition: 1}, {id: 't2', disposition: -1}];
  assert.deepEqual(participants(s, toks).map(p => p.tokenId), ['t1', 't2']);
  assert.equal(setupProblems(s, toks).length, 0);
  assert.equal(setupProblems(normalizeSetup({assignments: {t1: {side: 'a'}}}, ['t1']), [{id: 't1', disposition: 1}]).length, 1);
});
test('reset plan deletes current tokens and recreates the baseline, copying data', () => {
  const baseline = [{_id: 'x', name: '[TEST] Goblin'}];
  const plan = resetPlan({currentTokenIds: ['x', 'y'], baseline, combatIds: ['c'], messageIds: ['m']});
  assert.deepEqual(plan.deleteTokenIds, ['x', 'y']);
  assert.notEqual(plan.createTokens[0], baseline[0]);
  assert.deepEqual(plan.deleteCombatIds, ['c']);
});

test('dispositions map to sides: fresh setups use Friendly=A, Hostile=B, others sit out; saved legacy setups keep only chosen tokens', () => {
  const fresh = normalizeSetup({}, ['f', 'h', 'n', 's']);
  assert.deepEqual(fresh.dispositions, {friendly: 'a', hostile: 'b', neutral: '', secret: ''});
  const toks = [{id: 'f', disposition: 1}, {id: 'h', disposition: -1}, {id: 'n', disposition: 0}, {id: 's', disposition: -2}];
  assert.deepEqual(participants(fresh, toks).map(p => [p.tokenId, p.side]), [['f', 'a'], ['h', 'b']]);
  const legacy = normalizeSetup({sides: [{}, {}], assignments: {f: {side: 'a'}}}, ['f', 'h']);
  assert.deepEqual(legacy.dispositions, {friendly: '', hostile: '', neutral: '', secret: ''});
  assert.deepEqual(participants(legacy, toks).map(p => p.tokenId), ['f']);
});

test('the GM can map any disposition to any side and give one creature its own side or have it sit out', () => {
  const s = normalizeSetup({sides: [{name: 'Party'}, {name: 'Ashen'}, {name: 'Cult'}], dispositions: {friendly: 'a', hostile: 'b', neutral: 'c', secret: ''}, assignments: {x: {side: 'out'}, y: {side: 'c'}, z: {side: '', override: {fleeAt: 25}}}}, ['x', 'y', 'z', 'w']);
  assert.deepEqual(s.sides.map(x => x.name), ['Party', 'Ashen', 'Cult']);
  const t = id => ({id, disposition: id === 'w' ? 0 : 1});
  assert.equal(sideOf(s, t('w')), 'c', 'neutral follows its mapping');
  assert.equal(sideOf(s, t('x')), '', 'sits out wins over the disposition');
  assert.equal(sideOf(s, t('y')), 'c', 'its own side wins');
  assert.equal(sideOf(s, t('z')), 'a', 'an override without a side follows the disposition');
  assert.equal(participants(s, [t('z')])[0].params.fleeAt, 25);
});

test('death saves per side: automatic by default, always, never; unknown values fall back', () => {
  const s = normalizeSetup({sides: [{deathSaves: 'never'}, {deathSaves: 'always'}, {deathSaves: 'x'}]}, []);
  assert.deepEqual(s.sides.map(x => x.deathSaves), ['never', 'always', 'auto']);
  const p = participants(normalizeSetup({sides: [{deathSaves: 'never'}, {}], assignments: {t: {side: 'a'}}}, ['t']), [{id: 't', disposition: 0}]);
  assert.equal(p[0].deathSaves, 'never');
});
