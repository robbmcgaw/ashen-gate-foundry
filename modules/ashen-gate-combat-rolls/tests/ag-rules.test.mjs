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

// ---------- useHint, targeting, spellPrefs (ag-combat-data/1 additions) ----------
const NSP = contracts.CONTRACT_NAMESPACE;
const withHint = (hint, over = {}) => ({name: 'Choking Cloud', flags: {[NSP]: {useHint: hint}}, system: {uses: {max: 1, recovery: [{period: 'recharge', formula: '5'}]}}, ...over});

test('useHint: valid shapes, closed keys, ranges, conditions only with "save", and the Item needs limited uses', () => {
  assert.deepEqual(contracts.useHintProblems(withHint({priority: 'save', minTargets: 2, hpBelowPct: 50, roundAtLeast: 2, note: 'Hold for a cluster'})), []);
  assert.deepEqual(contracts.useHintProblems(withHint({priority: 'spend'})), []);
  assert.deepEqual(contracts.useHintProblems({name: 'x'}), []);
  assert.deepEqual(contracts.useHintProblems(undefined), []);
  const bad = h => contracts.useHintProblems(withHint(h));
  assert.match(bad({})[0], /priority/);
  assert.match(bad({priority: 'hold'})[0], /priority/);
  assert.match(bad({priority: 'save', extra: 1}).join(), /unknown key "extra"/);
  assert.match(bad({priority: 'save', minTargets: 7}).join(), /minTargets/);
  assert.match(bad({priority: 'save', minTargets: 0}).join(), /minTargets/);
  assert.match(bad({priority: 'save', hpBelowPct: 101}).join(), /hpBelowPct/);
  assert.match(bad({priority: 'save', roundAtLeast: 21}).join(), /roundAtLeast/);
  assert.match(bad({priority: 'save', roundAtLeast: 1.5}).join(), /roundAtLeast/);
  assert.match(bad({priority: 'save', note: 'x'.repeat(81)}).join(), /note/);
  assert.match(bad({priority: 'spend', minTargets: 2}).join(), /cannot have conditions/);
  assert.match(bad('save').join(), /must be an object/);
  assert.match(contracts.useHintProblems(withHint({priority: 'spend'}, {system: {}})).join(), /no limited uses/);
  assert.match(contracts.useHintProblems(withHint({priority: 'spend'}, {system: {uses: {max: '0'}}})).join(), /no limited uses/);
  assert.deepEqual(contracts.useHintProblems(withHint({priority: 'spend'}, {system: {uses: {max: '1'}}})), []);
});
test('useHint: useHintFor returns the valid flag only; useHintHold gives a reason or null; useHintText', () => {
  const h = {priority: 'save', minTargets: 2, hpBelowPct: 50, roundAtLeast: 2};
  assert.deepEqual(contracts.useHintFor(withHint(h)), h);
  assert.equal(contracts.useHintFor(withHint({priority: 'bad'})), null);
  assert.equal(contracts.useHintFor({}), null);
  assert.equal(contracts.useHintHold(null), null);
  assert.equal(contracts.useHintHold({priority: 'spend'}, {round: 1}), null);
  assert.match(contracts.useHintHold(h, {round: 1, hpPct: 40, targets: 3}), /round 2/);
  assert.match(contracts.useHintHold(h, {round: 2, hpPct: 80, targets: 3}), /at or below 50%/);
  assert.match(contracts.useHintHold(h, {round: 2, hpPct: 40, targets: 1}), /2 or more targets \(1 now\)/);
  assert.equal(contracts.useHintHold(h, {round: 2, hpPct: 40, targets: 2}), null);
  // a single-target ability passes targets: null, so minTargets is ignored
  assert.equal(contracts.useHintHold({priority: 'save', minTargets: 3}, {targets: null}), null);
  assert.equal(contracts.useHintText({priority: 'save', note: 'Hold for a cluster'}), 'Hold for a cluster');
  assert.equal(contracts.useHintText(h), 'hold until 2+ targets, HP at or below 50%, round 2 or later');
  assert.equal(contracts.useHintText({priority: 'spend'}), 'use when available');
});

const tg = over => ({order: [{by: 'nearest'}], ...over});
test('targeting: valid shapes and every refusal', () => {
  assert.deepEqual(contracts.targetingFlagProblems(undefined), []);
  assert.deepEqual(contracts.targetingFlagProblems({order: [{by: 'concentrating'}, {by: 'class', any: ['cleric', 'druid']}, {by: 'nearest'}], sticky: false, avoidDowned: true}), []);
  assert.deepEqual(contracts.targetingFlagProblems({order: [{by: 'marked'}, {by: 'lowestHpPct'}]}), []);
  const bad = f => contracts.targetingFlagProblems(f).join('; ');
  assert.match(bad({}), /1 to 4 selectors/);
  assert.match(bad({order: []}), /1 to 4 selectors/);
  assert.match(bad({order: Array(5).fill({by: 'nearest'})}), /1 to 4 selectors/);
  assert.match(bad({order: [{by: 'closest'}]}), /by must be one of/);
  assert.match(bad({order: [{by: 'class'}, {by: 'nearest'}]}), /non-empty list of class identifiers/);
  assert.match(bad({order: [{by: 'class', any: ['healer']}, {by: 'nearest'}]}), /"healer".*not a dnd5e class identifier/);
  assert.match(bad({order: [{by: 'class', any: ['cleric', 'cleric']}, {by: 'nearest'}]}), /twice/);
  assert.match(bad({order: [{by: 'nearest', any: ['cleric']}]}), /only for "class"/);
  assert.match(bad({order: [{by: 'concentrating'}]}), /must end with one of/);
  assert.match(bad({order: [{by: 'nearest'}], sticky: 'yes'}), /sticky must be true or false/);
  assert.match(bad({order: [{by: 'nearest'}], avoidDowned: 1}), /avoidDowned/);
  assert.match(bad({order: [{by: 'nearest', extra: 1}]}), /unknown key "extra"/);
  assert.match(bad({order: [{by: 'nearest'}], mode: 'x'}), /unknown key "mode"/);
  assert.match(bad('nearest'), /must be an object/);
  assert.deepEqual(contracts.targetingProblems({flags: {[NSP]: {targeting: {order: [{by: 'nearest'}]}}}}), []);
  assert.deepEqual(contracts.targetingProblems(undefined), []);
  assert.equal(contracts.targetingFor({flags: {[NSP]: {targeting: {order: []}}}}), null);
  assert.deepEqual(contracts.targetingFor({flags: {[NSP]: {targeting: tg()}}}), tg());
});
const pc = (id, over = {}) => ({id, name: id, distFt: 10, hp: 20, maxHp: 20, ac: 15, concentrating: false, classes: ['fighter'], restrained: false, ...over});
test('targeting: rankTargets applies the order, narrowing then breaking ties', () => {
  const group = [pc('fighter', {distFt: 5}), pc('cleric', {distFt: 25, classes: ['cleric']}), pc('wizard', {distFt: 15, classes: ['wizard'], concentrating: true})];
  // the healer rule: a class list in the creature's own flag
  const healer = contracts.rankTargets({order: [{by: 'class', any: ['cleric', 'druid']}, {by: 'nearest'}]}, group);
  assert.equal(healer.pick.id, 'cleric'); assert.equal(healer.reason, 'cleric or druid');
  assert.equal(healer.ranked[0].id, 'cleric');
  // no cleric or druid in the group: the selector is skipped and the next one answers
  const none = contracts.rankTargets({order: [{by: 'class', any: ['cleric', 'druid']}, {by: 'nearest'}]}, group.filter(c => c.id !== 'cleric'));
  assert.equal(none.pick.id, 'fighter'); assert.equal(none.reason, 'nearest');
  // concentrating first, then nearest
  assert.equal(contracts.rankTargets({order: [{by: 'concentrating'}, {by: 'nearest'}]}, group).pick.id, 'wizard');
  // ordering selectors narrow to the best value and ties fall to the next
  const hurt = [pc('a', {hp: 5, distFt: 30}), pc('b', {hp: 5, distFt: 10}), pc('c', {hp: 18, distFt: 5})];
  const low = contracts.rankTargets({order: [{by: 'lowestHp'}, {by: 'nearest'}]}, hurt);
  assert.equal(low.pick.id, 'b'); assert.equal(low.reason, 'lowest HP, then nearest');
  assert.equal(contracts.rankTargets({order: [{by: 'lowestHpPct'}, {by: 'nearest'}]}, [pc('a', {hp: 10, maxHp: 40}), pc('b', {hp: 5, maxHp: 10})]).pick.id, 'a');
  assert.equal(contracts.rankTargets({order: [{by: 'lowestAc'}, {by: 'nearest'}]}, [pc('a', {ac: 18}), pc('b', {ac: 12})]).pick.id, 'b');
  assert.equal(contracts.rankTargets({order: [{by: 'highestAc'}, {by: 'nearest'}]}, [pc('a', {ac: 18}), pc('b', {ac: 12})]).pick.id, 'a');
  assert.equal(contracts.rankTargets({order: [{by: 'notRestrained'}, {by: 'nearest'}]}, [pc('a', {restrained: true, distFt: 5}), pc('b', {distFt: 20})]).pick.id, 'b');
  // marked and lastAttacker with no answer supplied are skipped, never an error
  assert.equal(contracts.rankTargets({order: [{by: 'marked'}, {by: 'lastAttacker'}, {by: 'nearest'}]}, group).pick.id, 'fighter');
  assert.equal(contracts.rankTargets({order: [{by: 'marked'}, {by: 'nearest'}]}, [pc('a', {distFt: 5}), pc('b', {distFt: 20, marked: true})]).pick.id, 'b');
  // a tie everywhere falls to the nearest, then the id, so the answer is stable
  assert.equal(contracts.rankTargets(tg(), [pc('z', {distFt: 5}), pc('m', {distFt: 5})]).pick.id, 'm');
  assert.equal(contracts.rankTargets(tg(), []).pick, null);
  assert.equal(contracts.rankTargets(tg(), undefined).reason, 'no legal target');
});
test('targeting: avoidDowned (default on) skips creatures at 0 HP while anyone else is legal; sticky keeps a legal previous target', () => {
  const list = [pc('down', {hp: 0, distFt: 5}), pc('up', {distFt: 30})];
  assert.equal(contracts.rankTargets(tg(), list).pick.id, 'up');
  assert.equal(contracts.rankTargets(tg({avoidDowned: false}), list).pick.id, 'down');
  assert.equal(contracts.rankTargets(tg(), [pc('down', {hp: 0})]).pick.id, 'down');
  const s = [pc('a', {distFt: 5}), pc('b', {distFt: 30})];
  assert.equal(contracts.rankTargets(tg({sticky: true}), s, {previousId: 'b'}).pick.id, 'b');
  assert.equal(contracts.rankTargets(tg({sticky: true}), s, {previousId: 'gone'}).pick.id, 'a');
  assert.equal(contracts.rankTargets(tg({sticky: false}), s, {previousId: 'b'}).pick.id, 'a');
  assert.equal(contracts.rankTargets(tg({sticky: true}), [pc('b', {hp: 0, distFt: 30}), pc('a', {distFt: 5})], {previousId: 'b'}).pick.id, 'a');
});

const feat = (flag, over = {}) => ({name: 'Spellcasting', type: 'feat', flags: {[NSP]: {spellPrefs: flag}}, ...over});
const names = ['Hold Person', 'Ray of Enfeeblement', 'Zone of Truth', 'Speak with Dead', 'Vampiric Touch'];
test('spellPrefs: valid shapes and every refusal', () => {
  const good = {opener: 'control', prefer: [{spell: 'Hold Person', when: 'opener'}, {spell: 'ray of enfeeblement', when: 'anytime'}], avoid: ['Zone of Truth', 'Speak with Dead'], keepConcentration: true};
  assert.deepEqual(contracts.spellPrefsProblems(feat(good), {spellNames: names}), []);
  assert.deepEqual(contracts.spellPrefsProblems(feat(good)), []);
  assert.deepEqual(contracts.spellPrefsProblems({name: 'Spellcasting'}), []);
  const bad = (f, o, opts = {spellNames: names}) => contracts.spellPrefsProblems(feat(f, o), opts).join('; ');
  assert.match(bad({opener: 'heal'}), /opener must be one of/);
  assert.match(bad({prefer: [{spell: 'Hold Person', when: 'always'}]}), /when must be one of/);
  assert.match(bad({prefer: [{spell: 'Hold Person'}]}), /when must be one of/);
  assert.match(bad({prefer: [{spell: 'Fireball', when: 'anytime'}]}), /"Fireball", which is not a spell Item/);
  assert.match(bad({avoid: ['Fireball']}), /"Fireball", which is not a spell Item/);
  assert.match(bad({prefer: [{spell: 'Hold Person', when: 'anytime'}], avoid: ['hold person']}), /in both prefer and avoid/);
  assert.match(bad({prefer: Array(9).fill({spell: 'Hold Person', when: 'anytime'})}), /more than 8/);
  assert.match(bad({keepConcentration: 'yes'}), /keepConcentration/);
  assert.match(bad({extra: 1}), /unknown key "extra"/);
  assert.match(bad({prefer: 'Hold Person'}), /prefer must be a list/);
  assert.match(bad({avoid: 'x'}), /avoid must be a list/);
  assert.match(bad({prefer: [{spell: '', when: 'anytime'}]}), /exact name of a spell Item/);
  assert.match(bad({opener: 'control'}, {name: 'Hold Person', type: 'spell'}), /Spellcasting feat/);
  assert.match(bad({opener: 'control'}, {name: 'Arcane Study', system: {identifier: 'other'}}), /Spellcasting feat/);
  assert.deepEqual(contracts.spellPrefsProblems(feat({opener: 'control'}, {name: 'Caster', system: {identifier: 'spellcasting'}})), []);
  assert.deepEqual(contracts.spellPrefsFor(feat({opener: 'buff'})), {opener: 'buff'});
  assert.equal(contracts.spellPrefsFor(feat({opener: 'nope'})), null);
});
test('spellPrefs: spellPrefsView says what is preferred now, what is avoided, and what concentration blocks', () => {
  const prefs = {opener: 'control', prefer: [{spell: 'Hold Person', when: 'opener'}, {spell: 'Ray of Enfeeblement', when: 'anytime'}, {spell: 'Vampiric Touch', when: 'belowHalf'}, {spell: 'Dominate Person', when: 'afterRound1'}], avoid: ['Zone of Truth']};
  assert.deepEqual(contracts.spellPrefsView(prefs, {round: 1, hpPct: 100}).preferNow, ['hold person', 'ray of enfeeblement']);
  assert.deepEqual(contracts.spellPrefsView(prefs, {round: 2, hpPct: 100}).preferNow, ['ray of enfeeblement', 'dominate person']);
  assert.deepEqual(contracts.spellPrefsView(prefs, {round: 3, hpPct: 50}).preferNow, ['ray of enfeeblement', 'vampiric touch', 'dominate person']);
  const v = contracts.spellPrefsView(prefs, {round: 1, hpPct: 100, concentrating: true});
  assert.equal(v.keepConcentration, true); assert.equal(v.opener, 'control');
  assert.match(v.blocks({name: 'zone of truth', concentration: false}), /avoid list/);
  assert.match(v.blocks({name: 'Hold Person', concentration: true}), /keeps that concentration/);
  assert.equal(v.blocks({name: 'Ray of Enfeeblement', concentration: false}), null);
  // keepConcentration false allows replacing; not concentrating blocks nothing
  assert.equal(contracts.spellPrefsView({...prefs, keepConcentration: false}, {concentrating: true}).blocks({name: 'Hold Person', concentration: true}), null);
  assert.equal(contracts.spellPrefsView(prefs, {concentrating: false}).blocks({name: 'Hold Person', concentration: true}), null);
  assert.deepEqual(contracts.spellPrefsView(null).preferNow, []);
});
test('the three new flags are plain-property reads: an Item or Actor whose getFlag throws still works', () => {
  const boom = () => { throw new Error('Flag scope is not valid or not currently active'); };
  const item = {...withHint({priority: 'spend'}), getFlag: boom};
  assert.deepEqual(contracts.useHintProblems(item), []);
  assert.deepEqual(contracts.useHintFor(item), {priority: 'spend'});
  assert.deepEqual(contracts.targetingFor({flags: {[NSP]: {targeting: tg()}}, getFlag: boom}), tg());
  assert.deepEqual(contracts.spellPrefsFor({...feat({opener: 'attack'}), getFlag: boom}), {opener: 'attack'});
});

// ---------- marked (concentration-linked effects) ----------
const CASTER = 'Actor.caster';
const itemOf = (id, name = id) => ({id, name, uuid: `${CASTER}.Item.${id}`, getFlag() { throw new Error('Flag scope is not valid or not currently active'); }});
const concOf = (itemId, extra = {}) => ({id: 'conc', uuid: `${CASTER}.ActiveEffect.conc`, statuses: new Set(['concentrating']), flags: {dnd5e: {item: {id: itemId, uuid: `${CASTER}.Item.${itemId}`}, ...extra}}, getFlag() { throw new Error('no'); }});
const caster = (effects = [concOf('hex')], items = [itemOf('hex'), itemOf('bless')]) => ({items: new Map(items.map(i => [i.id, i])), effects: new Map(effects.map(e => [e.id, e])), getFlag() { throw new Error('no'); }});
const onTarget = (over = {}) => ({id: 'e1', uuid: 'Actor.orc.ActiveEffect.e1', origin: 'Actor.caster.ActiveEffect.conc', system: {origin: {activity: `${CASTER}.Item.hex.Activity.a1`, effect: `${CASTER}.ActiveEffect.conc`}}, flags: {dnd5e: {dependentOn: `${CASTER}.ActiveEffect.conc`}}, ...over});
const targetOf = (...effects) => ({effects: new Map(effects.map(e => [e.id, e]))});
test('markedBy: an effect from the creature\'s own Item that depends on its concentration marks the target (dnd5e 6.0.6 dependentOn and system.origin.effect)', () => {
  assert.equal(contracts.markedBy(caster(), targetOf(onTarget())), true);
  // either link alone is enough
  assert.equal(contracts.markedBy(caster(), targetOf(onTarget({flags: {}}))), true);
  assert.equal(contracts.markedBy(caster(), targetOf(onTarget({system: {origin: {activity: `${CASTER}.Item.hex.Activity.a1`}}}))), true);
  // a relative dependentOn (".ActiveEffect.conc") names the same effect
  assert.equal(contracts.markedBy(caster(), targetOf(onTarget({system: {origin: {item: `${CASTER}.Item.hex`}}, flags: {dnd5e: {dependentOn: '.ActiveEffect.conc'}}}))), true);
});
test('markedBy: the legacy dependents list on the concentration effect, and an effect from the very Item the concentration is for', () => {
  const listed = caster([concOf('hex', {dependents: [{uuid: 'Actor.orc.ActiveEffect.e1'}]})]);
  assert.equal(contracts.markedBy(listed, targetOf(onTarget({flags: {}, system: {origin: {item: `${CASTER}.Item.hex`}}}))), true);
  const same = onTarget({flags: {}, system: {origin: {activity: `${CASTER}.Item.hex.Activity.a1`}}});
  assert.equal(contracts.markedBy(caster(), targetOf(same)), true, 'same Item as the concentration');
  assert.equal(contracts.markedBy(caster([concOf('bless')]), targetOf(same)), false, 'a different Item than the one being concentrated on');
});
test('markedBy: the origin must be an Item of this creature, the creature must be concentrating, and a disabled or foreign effect never marks', () => {
  assert.equal(contracts.markedBy(caster(), targetOf(onTarget({system: {origin: {activity: 'Actor.other.Item.hex.Activity.a1', effect: `${CASTER}.ActiveEffect.conc`}}}))), false, 'linked, but the Item is someone else\'s');
  assert.equal(contracts.markedBy(caster([]), targetOf(onTarget())), false, 'not concentrating');
  assert.equal(contracts.markedBy(caster([{...concOf('hex'), statuses: new Set(['poisoned'])}]), targetOf(onTarget())), false, 'not a concentration effect');
  assert.equal(contracts.markedBy(caster([{...concOf('hex'), disabled: true}]), targetOf(onTarget())), false);
  assert.equal(contracts.markedBy(caster(), targetOf(onTarget({disabled: true}))), false);
  assert.equal(contracts.markedBy(caster(), targetOf(onTarget({flags: {dnd5e: {dependentOn: 'Actor.someone.ActiveEffect.else'}}, system: {origin: {item: `${CASTER}.Item.bless`}}}))), false, 'from an Item of this creature but not linked to its concentration');
  assert.equal(contracts.markedBy(caster(), {effects: null}), false);
  assert.equal(contracts.markedBy(null, null), false);
  assert.equal(contracts.markedBy({items: 5, effects: [{statuses: 3}]}, targetOf(onTarget())), false, 'odd data never throws');
});
test('markedBy reads plain properties: Items and effects whose getFlag throws still work', () => {
  const c = caster();
  for (const i of c.items.values()) assert.throws(() => i.getFlag('x', 'y'));
  assert.equal(contracts.markedBy(c, targetOf({...onTarget(), getFlag() { throw new Error('no'); }})), true);
  assert.deepEqual(contracts.concentrationFacts(c).concentration, [{uuid: `${CASTER}.ActiveEffect.conc`, itemUuid: `${CASTER}.Item.hex`, dependents: []}]);
});

// ---------- spellPrefs.opener ----------
test('spellOpenerCategory: dnd5e activity types map to control, attack, buff and summon', () => {
  const c = contracts.spellOpenerCategory;
  assert.equal(c({type: 'save', appliesCondition: true}), 'control');
  assert.equal(c({type: 'save', appliesCondition: true, hasDamage: true}), 'control', 'the condition is the point');
  assert.equal(c({type: 'save', hasDamage: true}), 'attack');
  assert.equal(c({type: 'save'}), null);
  assert.equal(c({type: 'attack'}), 'attack'); assert.equal(c({type: 'damage'}), 'attack');
  for (const type of ['utility', 'enchant', 'heal']) assert.equal(c({type, affects: 'ally'}), 'buff');
  assert.equal(c({type: 'utility', affects: 'enemy'}), null);
  assert.equal(c({type: 'summon'}), 'summon');
  for (const type of ['check', 'cast', 'forward', 'teleport', undefined]) assert.equal(c({type}), null);
  assert.equal(c(), null);
});
test('spellPrefsView: openerNow and preferOpener only hold in round 1', () => {
  const prefs = {opener: 'control', prefer: [{spell: 'Hold Person', when: 'opener'}, {spell: 'Ray', when: 'anytime'}]};
  const r1 = contracts.spellPrefsView(prefs, {round: 1}), r2 = contracts.spellPrefsView(prefs, {round: 2});
  assert.equal(r1.openerNow, 'control'); assert.deepEqual(r1.preferOpener, ['hold person']);
  assert.equal(r2.openerNow, null); assert.deepEqual(r2.preferOpener, []);
  assert.equal(contracts.spellPrefsView(null).openerNow, null);
});
