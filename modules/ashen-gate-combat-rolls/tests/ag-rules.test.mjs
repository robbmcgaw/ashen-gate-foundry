// Pure rules shared with other modules (ag-rules-*.mjs). No Foundry globals; the same file runs in every module that carries the rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as conditions from '../scripts/ag-rules-conditions.mjs';
import * as contracts from '../scripts/ag-rules-contracts.mjs';
import * as multiattack from '../scripts/ag-rules-multiattack.mjs';

const {effectDue, planEffectApplication, saveOutcome, deathDamageOutcome} = conditions;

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

// ---------- planEffectApplication ----------
const item = (over = {}) => ({name: 'Web', flags: {}, getFlag(ns, k) { return this.flags[ns]?.[k]; }, effects: [{_id: 'e1'}], system: {activities: new Map()}, ...over});
const link = (over = {}) => ({id: 'e1', onSave: undefined, found: true, name: 'Restrained', statuses: ['restrained'], ...over});
const plan = (links, o = {}) => planEffectApplication({links, failed: null, immune: [], sourceId: 'att', targetName: 'Goblin', item: item(), ...o});

test('planEffectApplication: an onSave:false link applies only unless the save succeeded', () => {
  assert.equal(plan([link({onSave: false})], {failed: false}).length, 0);
  assert.equal(plan([link({onSave: false})], {failed: true})[0].apply, true);
  assert.equal(plan([link({onSave: false})], {failed: null})[0].apply, true);
  assert.equal(plan([link({onSave: true})], {failed: false})[0].apply, true);
});
test('planEffectApplication: a link whose effect is missing is reported, not applied', () => {
  assert.deepEqual(plan([link({found: false, name: null, statuses: []})]), [{effectId: 'e1', apply: false, name: 'Linked effect', reason: 'Web links an effect it does not have, so nothing was applied.'}]);
});
test('planEffectApplication: condition immunity blocks some or all of the statuses', () => {
  const all = plan([link({name: 'Poisoned', statuses: ['poisoned']})], {immune: ['poisoned']});
  assert.deepEqual(all, [{effectId: 'e1', apply: false, name: 'Poisoned', statuses: ['poisoned'], reason: 'Goblin is immune to poisoned'}]);
  const some = plan([link({name: 'Both', statuses: ['poisoned', 'blinded']})], {immune: ['poisoned']})[0];
  assert.equal(some.apply, true); assert.deepEqual(some.applies, ['blinded']); assert.deepEqual(some.blocked, ['poisoned']);
  assert.equal(some.key, 'att|blinded');
});
test('planEffectApplication: one stack per source and status set; an effect with no status keys on its name', () => {
  assert.equal(plan([link({statuses: ['grappled', 'restrained']})])[0].key, 'att|grappled,restrained');
  assert.equal(plan([link({name: 'Hex', statuses: []})])[0].key, 'att|Hex');
  assert.equal(plan([link()], {sourceId: 'other'})[0].key, 'other|restrained');
});
test('planEffectApplication: grapple and restraint carry the escape check, or say it is missing', () => {
  const check = {type: 'check', activation: {}, check: {dc: {formula: '13'}, ability: 'str', associated: ['ath']}};
  const withEscape = item({system: {activities: new Map([['a', check]])}});
  const p = plan([link()], {item: withEscape})[0];
  assert.deepEqual(p.escape, {dc: 13, ability: 'str', skills: ['ath']}); assert.equal(p.escapeMissing, false);
  const none = plan([link()])[0];
  assert.equal(none.escape, null); assert.equal(none.escapeMissing, true);
  const other = plan([link({name: 'Blinded', statuses: ['blinded']})])[0];
  assert.equal(other.escape, null); assert.equal(other.escapeMissing, false);
});
test('planEffectApplication: valid save-ends data is carried, invalid data is ignored with the first problem', () => {
  const good = [{effect: 'e1', ability: 'wis', dc: 14, timing: 'turnEnd'}];
  const ok = plan([link()], {item: item({flags: {'ashen-gate-battle-sim': {saveEnds: good}}})})[0];
  assert.deepEqual(ok.saveEnds, good[0]); assert.equal(ok.saveEndsProblem, null);
  const bad = plan([link()], {item: item({flags: {'ashen-gate-battle-sim': {saveEnds: [{...good[0], timing: 'turnStart'}]}}})})[0];
  assert.equal(bad.saveEnds, null); assert.match(bad.saveEndsProblem, /timing/);
  const absent = plan([link()])[0];
  assert.equal(absent.saveEnds, null); assert.equal(absent.saveEndsProblem, null);
});

// ---------- saveOutcome ----------
test('saveOutcome: meeting the DC succeeds, falling short fails, and Legendary Resistance is not spent on a success', () => {
  assert.deepEqual(saveOutcome({total: 14, dc: 14}), {success: true, spendLegendary: false, legendary: null});
  assert.deepEqual(saveOutcome({total: 13, dc: 14}), {success: false, spendLegendary: false, legendary: null});
  assert.deepEqual(saveOutcome({total: 20, dc: 14, lrLeft: 3}), {success: true, spendLegendary: false, legendary: null});
});
test('saveOutcome: an automatic failure fails whatever the total', () => {
  assert.equal(saveOutcome({total: 30, dc: 5, auto: 'paralyzed'}).success, false);
});
test('saveOutcome: a failed save spends one Legendary Resistance and succeeds, reporting how many are left', () => {
  assert.deepEqual(saveOutcome({total: 3, dc: 14, lrLeft: 3}), {success: true, spendLegendary: true, legendary: {left: 2}});
  assert.deepEqual(saveOutcome({total: 3, dc: 14, lrLeft: 1}), {success: true, spendLegendary: true, legendary: {left: 0}});
  assert.deepEqual(saveOutcome({total: 0, dc: 14, auto: 'stunned', lrLeft: 1}), {success: true, spendLegendary: true, legendary: {left: 0}});
});
test('saveOutcome: no uses left, none at all, or the rule switched off means the failure stands', () => {
  for (const o of [{lrLeft: 0}, {lrLeft: null}, {}, {lrLeft: 2, lrAllowed: false}]) assert.deepEqual(saveOutcome({total: 3, dc: 14, ...o}), {success: false, spendLegendary: false, legendary: null});
});

// ---------- deathDamageOutcome (cases from v030.test.mjs) ----------
const dd = o => deathDamageOutcome({amount: 3, hp0: 0, temp0: 0, now: 0, max: 10, failures: 0, crit: false, ...o});
test('deathDamageOutcome: damage at 0 HP is one failed death save, two for a critical hit, and the third is the last', () => {
  assert.deepEqual(dd({}), {failures: 1, changed: true});
  assert.deepEqual(dd({crit: true}), {failures: 2, changed: true});
  assert.deepEqual(dd({failures: 2, amount: 1}), {failures: 3, changed: true});
  assert.deepEqual(dd({failures: 2, crit: true}), {failures: 3, changed: true});
});
test('deathDamageOutcome: damage of at least the maximum at 0 HP kills', () => {
  assert.deepEqual(dd({amount: 10}), {failures: 3, changed: true});
  assert.deepEqual(dd({amount: 9}), {failures: 1, changed: true});
});
test('deathDamageOutcome: massive damage that drops a creature to 0 HP kills when the leftover reaches the maximum', () => {
  assert.deepEqual(dd({hp0: 4, amount: 14}), {failures: 3, changed: true});
  assert.deepEqual(dd({hp0: 4, amount: 13}), {failures: 0, changed: false});
  assert.deepEqual(dd({hp0: 4, temp0: 5, amount: 19}), {failures: 3, changed: true});
  assert.deepEqual(dd({hp0: 4, temp0: 5, amount: 18}), {failures: 0, changed: false});
});
test('deathDamageOutcome: a creature still standing, or damage that does nothing, changes nothing', () => {
  assert.deepEqual(dd({hp0: 8, now: 4, amount: 4}), {failures: 0, changed: false});
  assert.deepEqual(dd({amount: 0, failures: 1}), {failures: 1, changed: false});
  assert.deepEqual(dd({failures: 3}), {failures: 3, changed: false});
});

// ---------- flags are read as plain data (Battle Sim may be inactive, where Foundry's getFlag throws) ----------
test('flags are read as a plain property: an Item whose getFlag throws plans and validates the same as before', () => {
  const NS = 'ashen-gate-battle-sim';
  const good = [{effect: 'e1', ability: 'wis', dc: 14, timing: 'turnEnd'}];
  const bad = [{...good[0], timing: 'turnStart'}];
  const throwing = flags => ({name: 'Web', flags, getFlag() { throw new Error(`Flag scope "${NS}" is not valid or not currently active`); }, effects: [{_id: 'e1'}], system: {activities: new Map()}});
  const run = it => plan([link()], {item: it})[0];
  // flagged, valid: identical to the plain-data result
  assert.deepEqual(run(throwing({[NS]: {saveEnds: good}})), run(item({flags: {[NS]: {saveEnds: good}}})));
  assert.deepEqual(run(throwing({[NS]: {saveEnds: good}})).saveEnds, good[0]);
  // flagged, invalid: ignored with the first problem
  const b = run(throwing({[NS]: {saveEnds: bad}}));
  assert.equal(b.saveEnds, null); assert.match(b.saveEndsProblem, /timing/);
  assert.deepEqual(contracts.saveEndsProblems(throwing({[NS]: {saveEnds: bad}})), contracts.saveEndsProblems(item({flags: {[NS]: {saveEnds: bad}}})));
  assert.deepEqual(contracts.saveEndsProblems(throwing({[NS]: {saveEnds: good}})), []);
  // no flags at all, or no flag scope: never throws, nothing carried
  for (const it of [throwing(undefined), throwing({}), throwing({other: {}})]) {
    const r = run(it); assert.equal(r.saveEnds, null); assert.equal(r.saveEndsProblem, null);
    assert.deepEqual(contracts.saveEndsProblems(it), []);
  }
  assert.deepEqual(contracts.saveEndsProblems(undefined), []);
});
