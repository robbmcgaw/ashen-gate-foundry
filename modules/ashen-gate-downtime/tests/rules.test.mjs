import test from 'node:test';
import assert from 'node:assert/strict';
import {effortSpan, extendedValue, DEFAULT_CONFIG, normalizeConfig, configProblems, periodLength, scribingCost, costOf, requestProblems, approvalNeeded, budgetOf, slotMap, countLabel, capacityOf} from '../scripts/rules.mjs';
import {STARTER_ACTIVITIES} from '../scripts/starter.mjs';

const cfg = normalizeConfig({});
const period = (over = {}) => ({id: 'P', status: 'presented', unit: 'day', length: 7, activities: STARTER_ACTIVITIES.map(a => a.id), participants: [{actorId: 'A1', extra: 0}], maxActivities: null, requests: {}, ...over});
const act = id => STARTER_ACTIVITIES.find(a => a.id === id);
const live = (id, start, span, status = 'approved', actorId = 'A1') => ({id, actorId, start, span, status});

test('defaults are the labelled starting values, and a missing or broken setting reads as the defaults', () => {
  assert.deepEqual(cfg, normalizeConfig(DEFAULT_CONFIG));
  assert.deepEqual(cfg.intervals, {short: 1, long: 2}, 'Short 1, Long 2; Extended has no setting');
  assert.equal(cfg.unit, 'day');
  assert.equal(cfg.requireApproval, true);
  assert.equal(cfg.carryOver, false);
  assert.equal(cfg.maxActivities, null);
  assert.deepEqual(cfg.scribing, {slotsPerLevel: 1, goldPerLevel: 50});
  assert.equal(normalizeConfig({intervals: {short: 'x', long: -3}, unit: '<b>'}).intervals.long, 2);
  assert.deepEqual(normalizeConfig({intervals: {short: 1, long: 7, extended: 30}}).intervals, {short: 1, long: 7}, 'a stored 7 is the GM\'s own value and wins; the old Extended seed is ignored');
  assert.equal(normalizeConfig(null).unit, 'day');
  assert.deepEqual(configProblems(cfg), []);
});

test('settings problems are explained, not repaired', () => {
  assert.match(configProblems({...cfg, intervals: {...cfg.intervals, long: 0}})[0], /Long period/);
  assert.match(configProblems({...cfg, unit: ''})[0], /Unit name/);
  assert.match(configProblems({...cfg, maxActivities: 0})[0], /Maximum activities/);
  assert.match(configProblems({...cfg, scribing: {slotsPerLevel: 1.5, goldPerLevel: 50}})[0], /Scribing time/);
  assert.match(configProblems({...cfg, scribing: {slotsPerLevel: 1, goldPerLevel: -1}})[0], /Scribing gold/);
  assert.match(configProblems({...cfg, camp: {...cfg.camp, focalX: 120}})[0], /Campfire/);
  assert.match(configProblems({...cfg, camp: {...cfg.camp, surface: 'glass'}})[0], /Surface/);
});

test('period length: Short and Long use the configured counts, Extended any whole number', () => {
  assert.deepEqual(periodLength('short', cfg), {length: 1});
  assert.deepEqual(periodLength('long', {...cfg, intervals: {...cfg.intervals, long: 10}}), {length: 10});
  assert.deepEqual(periodLength('long', cfg), {length: 2});
  assert.deepEqual(periodLength('extended', cfg, 45), {length: 45});
  for (const bad of [undefined, null, '', 'abc', '5', 2.5, 0, -1, 401, NaN]) assert.match(periodLength('extended', cfg, bad).error, /whole number of days/, String(bad));
  assert.deepEqual([extendedValue(' 12 '), extendedValue(''), extendedValue('1.5'), extendedValue('0'), extendedValue('-3'), extendedValue('401'), extendedValue(undefined)], [12, null, null, null, null, null, null]);
  assert.ok(periodLength('medium', cfg).error);
});

test('scribing cost comes from GM Setup per spell level', () => {
  assert.deepEqual(scribingCost(3, cfg), {span: 3, gold: 150});
  assert.deepEqual(scribingCost(2, {...cfg, scribing: {slotsPerLevel: 2, goldPerLevel: 25}}), {span: 4, gold: 50});
  assert.deepEqual(scribingCost(0, cfg), {span: null, gold: null, ask: true}, 'a cantrip has no rule value: nothing is invented');
  assert.ok(scribingCost(-1, cfg).error);
  assert.ok(scribingCost(10, cfg).error);
  assert.ok(scribingCost(1.5, cfg).error);
});

test('costOf: fixed time, player-chosen time, scribing needs a spell and level; stray fields are dropped', () => {
  assert.deepEqual(costOf(act('DT-ACT-WORKING'), {span: 3, details: 'x', junk: 1}, cfg), {span: 3, gold: null, inputs: {details: 'x'}});
  assert.ok(costOf(act('DT-ACT-WORKING'), {}, cfg).error);
  assert.deepEqual(costOf({...act('DT-ACT-WORKING'), slots: 2, gold: 10}, {span: 9}, cfg), {span: 2, gold: 10, inputs: {details: ''}});
  assert.deepEqual(costOf(act('DT-ACT-SCRIBING'), {spell: '[TEST] Spark', level: 2}, cfg), {span: 2, gold: 100, inputs: {details: '', spell: '[TEST] Spark', level: 2}});
  assert.match(costOf(act('DT-ACT-SCRIBING'), {level: 2}, cfg).error, /Name the spell/);
  assert.match(costOf(act('DT-ACT-SCRIBING'), {spell: 'x', level: 10}, cfg).error, /Spell level/);
  assert.match(costOf(act('DT-ACT-SCRIBING'), {spell: 'x', level: 0}, cfg).error, /cantrip has no set time/);
  assert.deepEqual(costOf(act('DT-ACT-SCRIBING'), {spell: 'x', level: 0, span: 3}, cfg), {span: 3, gold: null, inputs: {details: '', spell: 'x', level: 0}});
  assert.match(costOf(act('DT-ACT-WORKING'), {span: 1, details: 'x'.repeat(501)}, cfg).error, /Details/);
});

test('requests must fit the period, avoid held slots and respect the activity limit', () => {
  const p = period({requests: {R1: live('R1', 2, 2)}});
  const ask = (start, span, over = {}) => requestProblems(p, act('DT-ACT-RESEARCH'), {actorId: 'A1', start, span}, cfg, over);
  assert.deepEqual(ask(1, 1), []);
  assert.deepEqual(ask(4, 4), []);
  assert.match(ask(3, 1)[0], /Day 3 already has an activity/);
  assert.match(ask(1, 2)[0], /Day 2 already/);
  assert.match(ask(6, 3)[0], /period ends at day 7/);
  assert.match(ask(0, 1)[0], /first day from 1 to 7/);
  assert.match(requestProblems(p, act('DT-ACT-RESEARCH'), {actorId: 'A9', start: 1, span: 1}, cfg)[0], /not part/);
  assert.match(requestProblems(p, {id: 'DT-ACT-NOPE', kind: 'custom', slots: 1}, {actorId: 'A1', start: 1}, cfg)[0], /not available/);
  assert.match(requestProblems(period({status: 'closed'}), act('DT-ACT-RESEARCH'), {actorId: 'A1', start: 1, span: 1}, cfg)[0], /no open downtime/);
  assert.deepEqual(ask(2, 2, {ignoreId: 'R1'}), [], 'an adjustment may reuse its own slots');
  const limited = period({maxActivities: 1, requests: {R1: live('R1', 1, 1)}});
  assert.match(requestProblems(limited, act('DT-ACT-RESEARCH'), {actorId: 'A1', start: 3, span: 1}, cfg)[0], /allows 1 activity each/);
});

test('a rejected or cancelled request frees its slots; budget is computed from the requests', () => {
  const p = period({requests: {R1: live('R1', 1, 3), R2: live('R2', 4, 2, 'rejected'), R3: live('R3', 6, 1, 'cancelled'), R4: live('R4', 7, 1, 'resolved')}});
  assert.deepEqual([...slotMap(p, 'A1').keys()], [1, 2, 3, 7]);
  assert.deepEqual(budgetOf(p, 'A1'), {total: 7, spent: 4, remaining: 3});
  assert.deepEqual(budgetOf(p, 'A9'), {total: 0, spent: 0, remaining: 0});
  assert.equal(capacityOf(period({participants: [{actorId: 'A1', extra: 2}]}), 'A1'), 9);
});

test('approval: the module setting is the default; an activity\'s own true or false wins, even false while the setting is on', () => {
  assert.equal(approvalNeeded({requires_approval: null}, cfg), true);
  assert.equal(approvalNeeded({requires_approval: false}, cfg), false);
  assert.equal(approvalNeeded({requires_approval: null}, {...cfg, requireApproval: false}), false);
  assert.equal(approvalNeeded({requires_approval: true}, {...cfg, requireApproval: false}), true);
});

test('plural labels', () => { assert.equal(countLabel(1, 'day'), '1 day'); assert.equal(countLabel(0, 'week'), '0 weeks'); });

test('crafting: free text and an effort; Short and Long use the period counts, Extended is proposed and set by the GM', () => {
  const craft = act('DT-ACT-CRAFTING');
  assert.deepEqual([effortSpan('short', cfg), effortSpan('long', cfg), effortSpan('extended', cfg)], [1, 2, null]);
  assert.deepEqual(costOf(craft, {what: ' [TEST] Rope ', effort: 'short', details: 'n', span: 9}, cfg), {span: 1, gold: null, inputs: {details: 'n', what: '[TEST] Rope'}, effort: 'short'});
  assert.equal(costOf(craft, {what: 'x', effort: 'long'}, cfg).span, 2);
  assert.equal(costOf(craft, {what: 'x', effort: 'extended', span: 5}, cfg).span, 5);
  assert.match(costOf(craft, {what: 'x', effort: 'extended'}, cfg).error, /Extended effort needs/);
  assert.match(costOf(craft, {what: '', effort: 'short'}, cfg).error, /what you are making/);
  assert.match(costOf(craft, {what: 'x', effort: 'huge'}, cfg).error, /Choose the effort/);
  assert.deepEqual(costOf(act('DT-ACT-RESEARCH'), {span: 2, details: 'free text'}, cfg).inputs, {details: 'free text'});
});

test('Scribing defaults are 50 gp and 1 day per spell level; saved values are kept', () => {
  const fresh = normalizeConfig(undefined);
  assert.deepEqual(fresh.scribing, {slotsPerLevel: 1, goldPerLevel: 50});
  assert.equal(fresh.unit, 'day');
  assert.deepEqual(costOf(act('DT-ACT-SCRIBING'), {spell: '[TEST] Fireball', level: 3}, fresh), {span: 3, gold: 150, inputs: {details: '', spell: '[TEST] Fireball', level: 3}}, 'level 3 charges 3 days and 150 gp');
  const saved = normalizeConfig({scribing: {slotsPerLevel: 4, goldPerLevel: 25}});
  assert.deepEqual(saved.scribing, {slotsPerLevel: 4, goldPerLevel: 25}, 'values a world already saved are not replaced');
  assert.deepEqual(scribingCost(2, saved), {span: 8, gold: 50});
  assert.deepEqual(normalizeConfig({scribing: {goldPerLevel: 0}}).scribing, {slotsPerLevel: 1, goldPerLevel: 0}, 'a saved 0 gp stays; only the unset time takes its default');
  assert.deepEqual(scribingCost(0, fresh), {span: null, gold: null, ask: true}, 'a cantrip stays null');
});
