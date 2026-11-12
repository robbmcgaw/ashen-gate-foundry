// 0.41.0 Combat Rolls panel extras. Mocked Foundry and a mocked dnd5e rolling pipeline: proves our logic and wiring, NOT dnd5e's real behaviour,
// token/canvas reads, chat messages or the live window. Pure rules are tested with plain objects.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as C from '../scripts/attack-panel-core.mjs';
import * as X from '../scripts/panel-extras-core.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const ID = 'ashen-gate-combat-rolls';
const eff = (name, extra = {}) => ({id: `e-${name}`, name, changes: [], ...extra});
const actorWith = (o = {}) => ({id: 'a1', uuid: 'Actor.a1', statuses: new Set(), appliedEffects: [], items: [], flags: {}, system: {attributes: {}}, ...o});

/* ================= registry contract ================= */
test('registry: kinds, groups, order, variants, hidden groups, log once', () => {
  C.resetOptionLogForTests();
  assert.equal(C.registerOptionToggle({id: 'x-sel', label: 'x', step: 'attack', kind: 'select'}), true, 'a select needs no apply');
  assert.equal(C.registerOptionToggle({id: 'x-bad', label: 'x', step: 'attack', kind: 'nope'}), false);
  assert.equal(C.registerOptionToggle({id: 'x-tog', label: 'x', step: 'attack'}), false, 'a toggle needs apply');
  C.unregisterOptionToggle('x-sel');
  C.registerOptionToggle({id: 'v1', label: 'V', step: 'attack', group: 'zz', order: 5, detect: () => ({variants: [{key: 'a', label: 'A'}, {key: 'b'}]}), apply() {}});
  const t = C.optionToggles('attack', {});
  assert.deepEqual(t.filter(x => x.baseId === 'v1').map(x => [x.id, x.label, x.detail.key]), [['v1:a', 'A', 'a'], ['v1:b', 'V', 'b']]);
  assert.equal(t[0].baseId, 'v1', 'lower order first');
  assert.equal(C.optionToggles('attack', {hidden: ['zz']}).some(x => x.baseId === 'v1'), false);
  const warns = []; const keep = console.warn; console.warn = (...a) => warns.push(a.join(' '));
  C.registerOptionToggle({id: 'boom', label: 'B', step: 'result', detect() { throw Error('x'); }, apply() {}});
  C.optionToggles('result', {}); C.optionToggles('result', {});
  console.warn = keep;
  assert.equal(warns.length, 1, 'a thrown detect logs once'); assert.equal(C.optionToggles('result', {}).some(x => x.id === 'boom'), false);
  C.unregisterOptionToggle('v1'); C.unregisterOptionToggle('boom');
});
test('applyOptionToggles: only checked, always runs off, disabled never, throwing apply is swallowed', () => {
  const calls = [];
  C.registerOptionToggle({id: 'ap1', label: 'a', step: 'damage', detect: () => true, apply: (c, p, on) => calls.push(['ap1', on])});
  C.registerOptionToggle({id: 'ap2', label: 'a', step: 'damage', always: true, detect: () => true, apply: (c, p, on) => calls.push(['ap2', on])});
  C.registerOptionToggle({id: 'ap3', label: 'a', step: 'damage', detect: () => ({disabled: true}), apply: () => calls.push(['ap3'])});
  C.registerOptionToggle({id: 'ap4', label: 'a', step: 'damage', detect: () => true, apply() { throw Error('x'); }});
  const keep = console.warn; console.warn = () => {};
  C.applyOptionToggles('damage', {}, {}, {ap1: false, ap2: false, ap3: true, ap4: true}, {skip: ['critical']});
  console.warn = keep;
  assert.deepEqual(calls, [['ap2', false]]);
  C.applyOptionToggles('damage', {}, {}, {ap1: true, ap3: true}, {skip: ['critical']});
  assert.deepEqual(calls.slice(1), [['ap1', true], ['ap2', false]]);
  for (const i of ['ap1', 'ap2', 'ap3', 'ap4']) C.unregisterOptionToggle(i);
});
test('every extra is a registered, grouped entry and the empty context shows nothing', () => {
  for (const id of ['bonusDiceAttack', 'bonusDiceDamage', 'coverOverride', 'coverLine', 'oncePerTurn', 'versatile', 'halflingNote', 'reminders']) {
    const o = C.getOption(id); assert.ok(o, id); assert.ok(X.OPTION_GROUPS.some(g => g.id === o.group), `${id} group`);
  }
  for (const step of ['attack', 'damage', 'result']) assert.deepEqual(C.optionToggles(step, {allowCritical: false}).map(t => t.id), step === 'attack' ? ['tripleAdvantage'] : [], step);
  assert.deepEqual(X.hiddenGroups({cover: true, reroll: false, junk: true}), ['cover']);
  assert.deepEqual(X.hiddenGroups(null), []);
});

/* ================= 1. bonus dice ================= */
test('bonus dice: Bless chip only with the effect; an effect that already adds the bonus gets no chip', () => {
  const none = actorWith();
  assert.equal(X.bonusVariants('attack', {actor: none}), false);
  const bless = actorWith({appliedEffects: [eff('Bless')]});
  const v = X.bonusVariants('attack', {actor: bless}).variants;
  assert.equal(v.length, 1); assert.equal(v[0].die, 'd4'); assert.match(v[0].label, /Bless \+1d4/); assert.match(v[0].text, /not used up/);
  const auto = actorWith({appliedEffects: [eff('Bless', {changes: [{key: 'system.rolls.attack.bonus', value: '1d4', type: 'add'}]})]});
  assert.equal(X.bonusVariants('attack', {actor: auto}), false, 'dnd5e already counts it');
  const unrelated = actorWith({appliedEffects: [eff('Bless', {changes: [{key: 'system.bonuses.abilities.save', value: '1d4'}]})]});
  assert.ok(X.bonusVariants('attack', {actor: unrelated}), 'a save-only bonus is not the attack roll');
  assert.equal(X.bonusVariants('attack', {actor: actorWith({appliedEffects: [eff('Bless', {disabled: true})]})}), false);
  assert.equal(X.bonusVariants('attack', {actor: actorWith({appliedEffects: [eff('Blessing of the Moon')]})}), false, 'name must match');
  assert.equal(X.bonusVariants('attack', {actor: actorWith({flags: {[ID]: {bonusDice: {bless: true}}}})}).variants[0].key, 'bless', 'flag');
  const bane = X.bonusVariants('attack', {actor: actorWith({appliedEffects: [eff('Bane')]})}).variants[0];
  assert.equal(bane.sign, -1); assert.match(bane.label, /-1d4/);
});
test('bonus dice: Guidance never shows on attack or damage; damage only for Hex, Hunter\'s Mark, Divine Favor and not when automated', () => {
  const a = actorWith({appliedEffects: [eff('Guidance'), eff('Hex'), eff("Hunter's Mark"), eff('Divine Favor')]});
  assert.deepEqual(X.bonusVariants('attack', {actor: a}), false);
  assert.deepEqual(X.bonusVariants('damage', {actor: a}).variants.map(v => [v.key, v.die, v.type]), [['hex', 'd6', 'necrotic'], ['huntersMark', 'd6', 'force'], ['divineFavor', 'd4', 'radiant']]);
  const done = actorWith({appliedEffects: [eff('Hex', {changes: [{key: 'system.bonuses.mwak.damage', value: '1d6'}]})]});
  assert.equal(X.bonusVariants('damage', {actor: done}), false, 'already contributes through system.bonuses');
  const hexOnly = actorWith({appliedEffects: [eff('Hex')]});
  assert.equal(X.bonusVariants('attack', {actor: hexOnly}), false);
});
test('bardic inspiration die: name, flag, change, origin bard level; never guessed; choice remembered', () => {
  const row = X.BONUS_DICE.find(r => r.id === 'bardicInspiration');
  const mk = e => ({effect: e, flagDie: null});
  assert.equal(X.deriveDie(row, mk(eff('Bardic Inspiration (d8)'))).die, 'd8');
  assert.equal(X.deriveDie(row, {effect: eff('Bardic Inspiration', {flags: {[ID]: {die: 'd10'}}}), flagDie: 'd10'}).die, 'd10');
  assert.equal(X.deriveDie(row, mk(eff('Bardic Inspiration', {changes: [{key: 'flags.x', value: '1d12'}]}))).die, 'd12');
  const bard = lvl => ({actor: {classes: {bard: {system: {levels: lvl}}}}});
  for (const [lvl, die] of [[1, 'd6'], [4, 'd6'], [5, 'd8'], [9, 'd8'], [10, 'd10'], [14, 'd10'], [15, 'd12'], [20, 'd12']]) {
    assert.equal(X.deriveDie(row, mk(eff('Bardic Inspiration', {origin: 'u'})), {env: {origin: () => bard(lvl)}}).die, die, `level ${lvl}`);
  }
  const unknown = X.deriveDie(row, mk(eff('Bardic Inspiration')), {});
  assert.deepEqual(unknown, {die: null, how: 'unknown'});
  assert.equal(X.deriveDie(row, mk(eff('Bardic Inspiration')), {memory: {'Actor.a1': {bardicInspiration: 'd6'}}, actor: {uuid: 'Actor.a1'}}).die, 'd6');
  assert.equal(X.deriveDie(row, mk(eff('Bardic Inspiration')), {form: {fields: {'die:bardicInspiration': 'd12'}}}).die, 'd12');
  const v = X.bonusVariants('attack', {actor: actorWith({appliedEffects: [eff('Bardic Inspiration')]})}).variants[0];
  assert.equal(v.label, 'Bonus die'); assert.equal(v.choose, true); assert.equal(v.consumes, true);
  const opt = {detail: v}; const f = C.getOption('bonusDiceAttack').fields({option: opt}); assert.deepEqual(f[0].options.map(o => o.value), X.DICE);
  const proc = {rolls: [{parts: ['@mod']}]}; X.applyBonusDie({option: opt}, proc); assert.deepEqual(proc.rolls[0].parts, ['@mod'], 'no die, nothing added');
  X.applyBonusDie({option: opt, form: {fields: {'die:bardicInspiration': 'd8'}}}, proc); assert.deepEqual(proc.rolls[0].parts, ['@mod', '1d8']);
});
test('bonus die formula: positive, negative, and a damage die becomes its own typed roll', () => {
  const p = {rolls: [{parts: ['1d20']}]};
  X.applyBonusDie({option: {detail: {key: 'bless', die: 'd4', sign: 1, type: ''}}}, p); X.applyBonusDie({option: {detail: {key: 'bane', die: 'd4', sign: -1, type: ''}}}, p);
  assert.deepEqual(p.rolls[0].parts, ['1d20', '1d4', '-1d4']);
  const d = {rolls: [{parts: ['1d8'], options: {type: 'slashing'}}]};
  X.applyBonusDie({option: {detail: {key: 'hex', die: 'd6', sign: 1, type: 'necrotic'}}}, d);
  assert.equal(d.rolls.length, 2); assert.deepEqual(d.rolls[1], {parts: ['1d6'], data: {}, options: {type: 'necrotic', types: ['necrotic']}});
  X.applyBonusDie({option: {detail: null}}, d); assert.equal(d.rolls.length, 2);
});
test('consumedEffects: only checked consumable chips, once each', () => {
  const t = [{id: 'a:x', detail: {consumes: true, effectId: 'e1'}}, {id: 'a:y', detail: {consumes: true, effectId: 'e1'}}, {id: 'a:z', detail: {consumes: false, effectId: 'e2'}}, {id: 'a:w', detail: {consumes: true, effectId: 'e3'}}];
  assert.deepEqual(X.consumedEffects(t, {'a:x': true, 'a:y': true, 'a:z': true}), ['e1']);
});

/* ================= 2. cover ================= */
test('cover math: dnd5e\'s AC already holds the token cover; overrides replace it; total cannot be targeted', () => {
  const half = X.coverInfo({ac: 17, statuses: new Set(['coverHalf'])});
  assert.equal(half.effectiveAc, 17); assert.equal(half.baseAc, 15); assert.equal(half.line, 'Cover: half (+2 AC)');
  assert.equal(X.coverInfo({ac: 20, statuses: ['coverThreeQuarters']}).baseAc, 15);
  assert.equal(X.coverInfo({ac: 15, statuses: []}).line, ''); assert.equal(X.coverInfo({ac: 15, statuses: []}).effectiveAc, 15);
  assert.equal(X.coverInfo({ac: 15, statuses: [], override: 'half'}).effectiveAc, 17);
  assert.equal(X.coverInfo({ac: 15, statuses: [], override: 'threeQuarters'}).line, 'Cover: three-quarters (+5 AC, set by you)');
  const off = X.coverInfo({ac: 17, statuses: ['coverHalf'], override: 'none'}); assert.equal(off.effectiveAc, 15); assert.match(off.line, /not counted/);
  assert.equal(X.coverInfo({ac: 17, statuses: ['coverHalf'], override: 'threeQuarters'}).effectiveAc, 20, 'replaces, not adds');
  const total = X.coverInfo({ac: null, statuses: ['coverTotal']});
  assert.equal(total.status, 'total'); assert.equal(total.effectiveAc, null); assert.match(total.warn, /cannot be targeted/);
  assert.equal(X.coverInfo({ac: null, statuses: ['coverTotal'], override: 'half'}).effectiveAc, null, 'no base AC to build on');
  assert.equal(X.coverInfo({ac: null, statuses: []}).effectiveAc, null);
  assert.equal(X.coverInfo({ac: 15, statuses: ['coverHalf', 'coverThreeQuarters']}).status, 'threeQuarters');
  assert.equal(X.coverInfo({ac: 17, statuses: ['coverHalf'], override: 'bogus'}).status, 'half');
});
test('cover in the hit test: same total hits at base AC, misses behind cover; total cover warns', () => {
  const t = [{name: 'A', ac: 15, statuses: [], token: 'T1'}, {name: 'B', ac: 15, statuses: [], token: 'T2'}, {name: 'C', ac: null, statuses: ['coverTotal'], token: 'T3'}];
  const rows = C.evaluateHit({total: 16, natural: 12, targets: X.applyCoverToTargets(t, {T2: 'half'})}).rows;
  assert.deepEqual(rows.map(r => r.hit), [true, false, null]);
  assert.match(rows[1].why, /under AC 17/); assert.match(rows[2].why, /total cover/);
  assert.equal(C.evaluateHit({total: 5, natural: 20, isCritical: true, targets: X.applyCoverToTargets([t[2]])}).rows[0].hit, null, 'total cover is never a hit');
  assert.equal(C.evaluateHit({total: 5, natural: 20, isCritical: true, targets: X.applyCoverToTargets([t[1]], {T2: 'half'})}).rows[0].hit, true);
});
test('cover select fields: one per target, none for total cover; result line', () => {
  const o = C.getOption('coverOverride');
  const targets = [{name: 'A', token: 'T1', statuses: new Set(['coverHalf'])}, {name: 'B', token: 'T2', statuses: new Set(['coverTotal'])}, {name: 'C', token: 'T3', statuses: new Set()}];
  const f = o.fields({targets, form: {fields: {'cover:T3': 'half'}}});
  assert.deepEqual(f.map(x => x.name), ['cover:T1', 'cover:T3']); assert.match(f[0].options[0].label, /half/); assert.equal(f[1].value, 'half');
  assert.equal(o.fields({targets: [targets[2]]})[0].label, 'Cover');
  assert.equal(o.detect({targets: []}), false);
  const L = C.getOption('coverLine');
  const rows = [{name: 'A', cover: {line: 'Cover: half (+2 AC)'}}, {name: 'B', cover: {line: ''}}];
  assert.deepEqual(L.lines({attack: {hit: {rows}}}), ['A: Cover: half (+2 AC)']);
  assert.equal(L.detect({attack: {hit: {rows: [rows[1]]}}}), false);
});

/* ================= 3. once-per-turn ================= */
test('rider detection: table by identifier or name, flag opt-in, nothing otherwise', () => {
  const sneak = {id: 'i1', name: 'Sneak Attack', system: {identifier: 'sneak-attack'}};
  assert.deepEqual(X.findRiders(actorWith({items: [sneak]})).map(r => r.key), ['sneak-attack']);
  assert.deepEqual(X.findRiders(actorWith({items: [{id: 'i2', name: 'Colossus Slayer'}]})).map(r => r.key), ['colossus-slayer'], 'by name');
  assert.deepEqual(X.findRiders(actorWith({items: [{id: 'i3', name: 'Longsword'}]})), []);
  const flagged = {id: 'i4', name: 'Dread Strike', flags: {[ID]: {oncePerTurn: {label: 'Dread Strike', dice: '2d6'}}}};
  const r = X.findRiders(actorWith({items: [flagged]}))[0]; assert.equal(r.label, 'Dread Strike'); assert.equal(X.riderDice(flagged, {}), '2d6');
  const fe = X.findRiders(actorWith({appliedEffects: [eff('Fury', {flags: {[ID]: {oncePerTurn: true}}})]}));
  assert.equal(fe.length, 1); assert.equal(fe[0].label, 'Fury');
  assert.equal(X.findRiders(actorWith({appliedEffects: [eff('Fury', {disabled: true, flags: {[ID]: {oncePerTurn: true}}})]})).length, 0);
});
test('rider dice come from the feature: scale value resolved, unresolved means a die field', () => {
  const mk = formula => ({system: {activities: {a: {damage: {parts: [{formula}]}}}}});
  assert.equal(X.riderDice(mk('@scale.rogue.sneak-attack'), {scale: {rogue: {'sneak-attack': {formula: '3d6'}}}}), '3d6');
  assert.equal(X.riderDice(mk('@scale.rogue.sneak-attack'), {scale: {rogue: {'sneak-attack': '2d6'}}}), '2d6');
  assert.equal(X.riderDice(mk('1d8'), {}), '1d8');
  assert.equal(X.riderDice(mk('@scale.rogue.sneak-attack'), {}), null);
  assert.equal(X.riderDice(mk('@scale.rogue.sneak-attack'), {scale: {rogue: {'sneak-attack': {}}}}), null);
  assert.equal(X.riderDice({system: {activities: new Map([['a', {damage: {parts: [{formula: '1d6 + @mod'}]}}]])}}, {mod: 3}), '1d6 + 3', 'Map collections work');
  assert.equal(X.riderDice({}, {}), null);
  assert.equal(X.resolveFormula('rm -rf', {}), null);
  const o = C.getOption('oncePerTurn');
  const sneak = {id: 'i1', name: 'Sneak Attack', system: {identifier: 'sneak-attack', activities: {}}};
  const v = o.detect({actor: actorWith({items: [sneak]}), env: {}}).variants[0];
  assert.equal(v.needsDice, true); assert.equal(v.dice, null);
  const ctx = {option: {detail: v, id: 'oncePerTurn:sneak-attack'}, form: {fields: {'riderDice:sneak-attack': '2d6'}}};
  assert.equal(o.fields(ctx)[0].type, 'text');
  const p = {rolls: [{parts: ['1d8']}]}; o.apply(ctx, p, true); assert.deepEqual(p.rolls[0].parts, ['1d8', '2d6']);
  const bad = {rolls: [{parts: ['1d8']}]}; o.apply({...ctx, form: {fields: {'riderDice:sneak-attack': 'junk'}}}, bad, true); assert.deepEqual(bad.rolls[0].parts, ['1d8'], 'invalid dice are ignored');
  o.apply(ctx, bad, false); assert.deepEqual(bad.rolls[0].parts, ['1d8']);
});
test('rider used marker: disabled, text, reset action; apply refuses when used', () => {
  const o = C.getOption('oncePerTurn');
  const sneak = {id: 'i1', name: 'Sneak Attack', system: {identifier: 'sneak-attack'}, flags: {[ID]: {oncePerTurn: {dice: '1d6'}}}};
  const used = o.detect({actor: actorWith({items: [sneak]}), env: {markers: () => ({'sneak-attack': {combat: null}})}}).variants[0];
  assert.equal(used.used, true); assert.equal(used.disabled, true);
  const ctx = {option: {detail: used}};
  assert.equal(o.text(ctx), 'Used this turn'); assert.equal(o.actions(ctx)[0].label, 'Reset');
  const p = {rolls: [{parts: []}]}; o.apply(ctx, p, true); assert.deepEqual(p.rolls[0].parts, []);
  let reset; o.run({option: {detail: used}, env: {resetRider: k => { reset = k; }}}, 'reset'); assert.equal(reset, 'sneak-attack');
  const fresh = o.detect({actor: actorWith({items: [sneak]}), env: {markers: () => ({})}}).variants[0];
  assert.equal(fresh.used, false); assert.deepEqual(o.actions({option: {detail: fresh}}), []); assert.match(o.text({option: {detail: fresh}}), /Adds 1d6/);
  assert.deepEqual(X.usedRiders([{id: 'oncePerTurn:sneak-attack', baseId: 'oncePerTurn', detail: fresh}, {id: 'oncePerTurn:x', baseId: 'oncePerTurn', detail: used}], {'oncePerTurn:sneak-attack': true, 'oncePerTurn:x': true}), ['sneak-attack']);
});
test('rider state machine across combat turns, rounds, end and reset', () => {
  let m = X.riderMarkers({}, {type: 'used', combat: 'c1', round: 2, turn: 1}, 'sneak-attack');
  assert.deepEqual(m, {'sneak-attack': {combat: 'c1', round: 2, turn: 1}});
  assert.ok(X.riderIsUsed(m, 'sneak-attack')); assert.equal(X.riderIsUsed(m, 'other'), false);
  assert.deepEqual(X.riderMarkers(m, {type: 'turn', combat: 'c1', mine: false}), m, 'someone else\'s turn: still used');
  assert.deepEqual(X.riderMarkers(m, {type: 'round', combat: 'c1'}), m, 'in combat a new round alone does not clear it');
  assert.deepEqual(X.riderMarkers(m, {type: 'turn', combat: 'c1', mine: true}), {}, 'the actor\'s next turn clears it');
  assert.deepEqual(X.riderMarkers(m, {type: 'end', combat: 'c1'}), {}, 'combat end clears it');
  assert.deepEqual(X.riderMarkers(m, {type: 'end', combat: 'c2'}), m);
  const out = X.riderMarkers({}, {type: 'used', combat: null}, 'a'); const two = X.riderMarkers(out, {type: 'used', combat: 'c1'}, 'b');
  assert.deepEqual(Object.keys(X.riderMarkers(two, {type: 'round', combat: 'c1'})), ['b'], 'outside-combat marker clears on the next combat round');
  assert.deepEqual(Object.keys(X.riderMarkers(two, {type: 'reset', key: 'a'})), ['b']); assert.deepEqual(X.riderMarkers(two, {type: 'reset'}), {});
  assert.deepEqual(X.riderMarkers(out, {type: 'wat'}), out);
  assert.equal(X.combatEvent({hp: 1}, {id: 'c1'}, true), null, 'an unrelated update does nothing');
  assert.deepEqual(X.combatEvent({turn: 2}, {id: 'c1'}, true), {type: 'turn', combat: 'c1', mine: true});
  assert.deepEqual(X.combatEvent({round: 3, turn: 0}, {id: 'c1'}, false), {type: 'round', combat: 'c1'});
  assert.equal(X.combatEvent(null, {}, true), null);
});

/* ================= 4. versatile ================= */
test('versatile: detect, initial, and the mode mapping rebuilds damage through the activity', () => {
  const o = C.getOption('versatile');
  const rollsFor = mode => [{parts: [mode === 'twoHanded' ? '1d10' : '1d8'], data: {}, options: {type: 'slashing'}}];
  const seen = [];
  const activity = {getDamageConfig: cfg => { seen.push(cfg.attackMode); return {rolls: rollsFor(cfg.attackMode)}; }};
  const item = {system: {isVersatile: true}};
  const base = mode => ({item, activity, config: {attackMode: mode, ability: 'str', rolls: rollsFor(mode)}});
  assert.ok(o.detect(base('oneHanded'))); assert.ok(o.detect(base(undefined)));
  assert.equal(o.detect({...base('oneHanded'), item: {system: {isVersatile: false}}}), false);
  assert.equal(o.detect(base('offhand')), false); assert.equal(o.detect(base('thrown')), false);
  assert.equal(o.detect({...base('oneHanded'), activity: {}}), false);
  assert.equal(o.initial(base('twoHanded')), true); assert.equal(o.initial(base('oneHanded')), false);
  assert.equal(o.always, true);
  const p = {attackMode: 'oneHanded', rolls: rollsFor('oneHanded').concat([{parts: ['1d4'], data: {}, options: {}}])};
  o.apply(base('oneHanded'), p, true);
  assert.equal(p.attackMode, 'twoHanded'); assert.deepEqual(p.rolls.map(r => r.parts[0]), ['1d10', '1d4'], 'extra rolls survive');
  const same = {attackMode: 'twoHanded', rolls: rollsFor('twoHanded')}; seen.length = 0; o.apply(base('twoHanded'), same, true); assert.deepEqual(seen, [], 'no change, no rebuild');
  const back = {attackMode: 'twoHanded', rolls: rollsFor('twoHanded')}; o.apply(base('twoHanded'), back, false);
  assert.equal(back.attackMode, 'oneHanded'); assert.equal(back.rolls[0].parts[0], '1d8');
  assert.match(o.text({...base('oneHanded'), option: {id: 'versatile'}, form: {toggles: {versatile: true}}}), /Two-handed/);
});

/* ================= 5. rerolls ================= */
test('reroll sources: inspiration, Lucky with uses, none otherwise; hidden once done or busy', () => {
  const attack = {rolls: [{}]};
  assert.deepEqual(X.rerollSources({attack, actor: actorWith()}), []);
  const insp = actorWith({system: {attributes: {inspiration: true}}});
  const s = X.rerollSources({attack, actor: insp});
  assert.equal(s[0].id, 'inspiration'); assert.equal(s[0].confirm.title, 'Spend Heroic Inspiration and reroll?'); assert.match(s[0].label, /…$/);
  const lucky = (uses) => actorWith({items: [{name: 'Lucky', system: {identifier: 'lucky', uses}}]});
  assert.equal(X.rerollSources({attack, actor: lucky({max: '3', spent: 1, value: 2})})[0].id, 'lucky');
  assert.equal(X.rerollSources({attack, actor: lucky({max: '3', spent: 3, value: 0})}).length, 0);
  assert.equal(X.rerollSources({attack, actor: lucky({})}).length, 0, 'uses not set up: cannot spend');
  assert.equal(X.rerollSources({attack: null, actor: insp}).length, 0);
  assert.equal(X.rerollSources({attack, actor: insp, rerollState: {done: true}}).length, 0);
  assert.equal(X.rerollSources({attack, actor: insp, rerollState: {busy: true}}).length, 0);
  assert.equal(X.keptRoll('inspiration', {total: 20}, {total: 3}), 'after', 'inspiration keeps the replacement');
  assert.equal(X.keptRoll('lucky', {total: 20}, {total: 3}), 'before'); assert.equal(X.keptRoll('lucky', {total: 3}, {total: 20}), 'after'); assert.equal(X.keptRoll('lucky', {total: 9}, {total: 9}), 'before');
});
test('Halfling Lucky: a note, never a button', () => {
  const n = C.getOption('halflingNote');
  const a = actorWith({flags: {dnd5e: {halflingLucky: true}}});
  assert.equal(n.detect({actor: actorWith(), attack: {d20: {results: []}}}), false);
  assert.match(n.lines({attack: {d20: {results: [{value: 12}]}}})[0], /already part of this roll/);
  assert.ok(n.detect({actor: a, attack: {d20: {results: [{value: 1, rerolled: true}]}}}));
  assert.match(n.lines({attack: {d20: {results: [{rerolled: true}]}}})[0], /rerolled/);
  assert.deepEqual(X.rerollSources({attack: {rolls: [{}]}, actor: a}), []);
});

/* ================= 6. reminders ================= */
test('reminder conditions: long range, hostile adjacent, prone, unseen, mastery; none without facts', () => {
  const weapon = {system: {range: {value: 80, long: 320}, masteryOptions: [{value: 'push', label: 'Push'}]}};
  const activity = {getActionType: () => 'rwak'};
  const t = {name: 'Orc', statuses: new Set(['prone'])};
  const ctx = (o = {}) => ({item: weapon, activity, actor: actorWith(), targets: [t], facts: () => ({distances: [{name: 'Orc', feet: 100}], hostileAdjacent: true, attackerStatuses: new Set(['invisible'])}), form: {selects: {}}, config: {}, ...o});
  const lines = X.reminderLines(ctx());
  const has = re => lines.some(l => re.test(l));
  assert.ok(lines.every(l => l.startsWith('Reminder:')));
  assert.ok(has(/past normal range \(80 feet\).*Disadvantage/)); assert.ok(has(/hostile creature.*within 5 feet.*Disadvantage/)); assert.ok(has(/Prone\. A ranged attack/));
  assert.ok(has(/you are Invisible/)); assert.ok(has(/mastery.*Push: On a hit/));
  const near = X.reminderLines(ctx({facts: () => ({distances: [{name: 'Orc', feet: 40}], hostileAdjacent: false})}));
  assert.equal(near.some(l => /long range/.test(l)), false); assert.equal(near.some(l => /hostile/.test(l)), false);
  const melee = X.reminderLines(ctx({activity: {getActionType: () => 'mwak'}, facts: () => ({distances: [{name: 'Orc', feet: 5}]})}));
  assert.ok(melee.some(l => /Prone and within 5 feet.*melee.*Advantage/.test(l))); assert.equal(melee.some(l => /hostile|long/.test(l)), false);
  const far = X.reminderLines(ctx({activity: {getActionType: () => 'mwak'}, facts: () => ({distances: []})}));
  assert.ok(far.some(l => /from within 5 feet has Advantage; from farther away it has Disadvantage/.test(l)));
  const unseenTarget = X.reminderLines(ctx({targets: [{name: 'Imp', statuses: new Set(['invisible'])}], facts: () => ({})}));
  assert.ok(unseenTarget.some(l => /Imp is Invisible.*cannot see it.*Disadvantage/.test(l)));
  assert.deepEqual(X.reminderLines({item: {system: {}}, activity, actor: actorWith(), targets: [], facts: () => { throw Error('no canvas'); }}), [], 'a failing fact source is just no reminder');
  const chosen = X.reminderLines(ctx({form: {selects: {mastery: 'sap'}}, item: {system: {masteryOptions: [{value: 'push', label: 'Push'}, {value: 'sap', label: 'Sap'}], range: {}}}, facts: () => ({})}));
  assert.ok(chosen.some(l => /Sap: On a hit.*Disadvantage/.test(l)));
  assert.equal(X.reminderLines(ctx({item: {system: {masteryOptions: null, range: {}}}, targets: [], facts: () => ({})})).some(l => /mastery/.test(l)), false);
  for (const k of ['cleave', 'graze', 'nick', 'push', 'sap', 'slow', 'topple', 'vex']) assert.ok(X.MASTERY_TEXT[k], k);
});
test('token geometry: distance, hostile adjacency', () => {
  const g = {size: 100, distance: 5, square: true, units: 'ft'};
  const tok = (x, y, extra = {}) => ({x, y, width: 100, height: 100, disposition: -1, statuses: new Set(), ...extra});
  assert.equal(X.tokenDistanceFeet(tok(0, 0), tok(100, 0), g), 5); assert.equal(X.tokenDistanceFeet(tok(0, 0), tok(300, 100), g), 15);
  assert.equal(X.tokenDistanceFeet(tok(0, 0), tok(100, 0), {...g, square: false}), null);
  assert.equal(X.tokenDistanceFeet(tok(0, 0), tok(100, 0), {...g, units: 'm'}), null);
  assert.equal(X.tokenDistanceFeet(tok(0, 0), null, g), null);
  const me = tok(0, 0, {disposition: 1});
  assert.equal(X.hostileAdjacent(me, [tok(100, 0)], g), true);
  assert.equal(X.hostileAdjacent(me, [tok(100, 0, {disposition: 1})], g), false, 'friends do not count');
  assert.equal(X.hostileAdjacent(me, [tok(100, 0, {statuses: new Set(['unconscious'])})], g), false, 'cannot act');
  assert.equal(X.hostileAdjacent(me, [tok(500, 0)], g), false);
  assert.equal(X.hostileAdjacent(me, [], g), false); assert.equal(X.hostileAdjacent(null, [], g), null);
  assert.equal(X.hostileAdjacent(me, [tok(100, 0)], {...g, square: false}), null);
});

/* ================= wiring against a mocked dnd5e pipeline ================= */
const deep = (a, b) => { for (const [k, v] of Object.entries(b ?? {})) a[k] = (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype && a[k] && typeof a[k] === 'object') ? deep(a[k], v) : v; return a; };
const clone = v => Array.isArray(v) ? v.map(clone) : (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v;
const hooks = new Map();
globalThis.Hooks = {on: (n, f) => { hooks.set(n, [...(hooks.get(n) ?? []), f]); }, call: (n, ...a) => { for (const f of hooks.get(n) ?? []) if (f(...a) === false) return false; return true; }, callAll: (n, ...a) => { for (const f of hooks.get(n) ?? []) f(...a); }};
class FakeApp { constructor(o = {}) { this.options = o; this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; this._onClose({}); } _onClose() {} }
globalThis.foundry = {applications: {api: {ApplicationV2: FakeApp}}, utils: {deepClone: clone, mergeObject: (a, b) => deep(clone(a), b)}};
const store = new Map();
globalThis.game = {system: {id: 'dnd5e'}, user: {targets: new Set(), isActiveGM: true}, i18n: {localize: k => k}, actors: [],
  settings: {register: (ns, k, o) => store.set(k, o.default), get: (ns, k) => store.get(k), set: async (ns, k, v) => { store.set(k, v); }}};
let rolledDice = [15]; const posted = [];
class FakeD20 {
  static fromConfig(c) { const r = new FakeD20(); r.options = {...c.options}; r.parts = c.parts; r.data = c.data; r.formula = `1d20 + ${c.parts.join(' + ')}`; return r; }
  async evaluate() { const n = Math.max(...rolledDice); this.d20 = {total: n, results: rolledDice.map(v => ({result: v, active: v === n}))}; this.total = n + 4; this.isCritical = n >= 20; this.isFumble = n === 1; this.evaluated = (this.evaluated ?? 0) + 1; }
  static async buildPost(rolls, cfg, msg) { const doc = {id: `m${posted.length + 2}`, system: {origin: {id: msg.data?.system?.origin ?? 'card1'}}}; posted.push({rolls, msg, doc}); rolls.forEach(r => { r.parent = doc; }); return doc; }
}
class FakeDamage { static fromConfig(c) { const r = new FakeDamage(); r.options = {...c.options}; r.data = c.data; r.parts = c.parts; r.formula = c.parts.join(' + ') + (c.options.isCritical ? ' (crit)' : ''); r.total = 7; r.isCritical = c.options.isCritical === true; return r; } }
class AttackDlg { static async configure() { return ['dnd5e-attack']; } }
class DamageDlg { static async configure() { return ['dnd5e-damage']; } }
globalThis.dnd5e = {applications: {dice: {AttackRollConfigurationDialog: AttackDlg, DamageRollConfigurationDialog: DamageDlg}}};
globalThis.CONFIG = {Dice: {D20Roll: Object.assign(FakeD20, {DefaultConfigurationDialog: AttackDlg}), DamageRoll: FakeDamage, BasicRoll: {getMessageMode: () => 'public'}},
  ChatMessage: {modes: {public: {label: 'Public'}, gm: {label: 'GM'}}}, DND5E: {damageTypes: {slashing: {label: 'Slashing'}, necrotic: {label: 'Necrotic'}}, healingTypes: {}, conditionTypes: {}, statusEffects: {coverHalf: {coverBonus: 2}, coverThreeQuarters: {coverBonus: 5}}}, statusEffects: []};
const P = await import('../scripts/attack-panel.mjs');
const reset = () => { P.resetForTests(); hooks.clear(); store.clear(); P.registerAttackPanelSettings(); store.set('attackPanelRollChoice', 'attack'); game.user.targets = new Set(); rolledDice = [15]; posted.length = 0; };
console.warn = () => {};
globalThis.fromUuidSync = uuid => (uuid === 'T1' ? {name: 'Orc', actor: {statuses: new Set(['coverHalf'])}, parent: null} : null);
const settle = () => new Promise(r => setTimeout(r, 5));
function mkActor(o = {}) {
  const updates = [];
  const a = actorWith({update: async u => { updates.push(['actor', u]); }, effects: new Map(), ...o});
  a.updates = updates; for (const e of a.appliedEffects) { e.update = async u => { updates.push(['effect', e.id, u]); Object.assign(e, u); }; a.effects.set(e.id, e); }
  return a;
}
function mkActivity(actor, extra = {}, itemExtra = {}) {
  const item = {name: 'Longsword', actor, system: {properties: new Set(), isVersatile: true, range: {}}, getRollData: () => ({}), ...itemExtra};
  const rollsFor = mode => [{parts: [mode === 'twoHanded' ? '1d10' : '1d8'], data: {}, options: {type: 'slashing', types: ['slashing']}}];
  const activity = {type: 'attack', name: 'Longsword', item, actor, damage: {parts: [1]}, criticalThreshold: 20, getActionType: () => 'mwak',
    getDamageConfig: cfg => ({...cfg, rolls: rollsFor(cfg.attackMode)}),
    async rollDamage(cfg, dlg, msg) {
      const config = {...cfg, ...activity.getDamageConfig(cfg), subject: activity, hookNames: ['damage', ''], critical: {}};
      const dialog = {options: {buildConfig: (p, c) => c}, ...dlg}; const message = {data: {}, ...msg};
      Hooks.call('dnd5e.preRollDamageV2', config, dialog, message);
      const rolls = await (dialog.applicationClass ?? DamageDlg).configure(config, dialog, message);
      activity.last = {config, message}; return rolls;
    }, ...extra};
  return activity;
}
async function rollAttack(activity, targets = []) {
  const config = {subject: activity, hookNames: ['attack', ''], attackMode: 'oneHanded', rolls: [{parts: ['@mod'], data: {}, options: {}}]};
  const dialog = {applicationClass: AttackDlg, options: {abilityOptions: [], ammunitionOptions: [], attackModeOptions: [], masteryOptions: [], buildConfig: () => {}}};
  const message = {data: {flavor: 'Longsword - Attack Roll', speaker: {}, system: {targets: []}}};
  Hooks.call('dnd5e.preRollAttackV2', config, dialog, message);
  const ctl = {config, dialog, message, targets};
  ctl.promise = (async () => {
    const rolls = await dialog.applicationClass.configure(config, dialog, message);
    if (!rolls.length) return rolls;
    for (const r of rolls) await r.evaluate();
    const msg = {id: 'm1', speaker: {}, system: {targets: ctl.targets, origin: {id: 'card1'}}};
    rolls.forEach(r => { r.parent = msg; });
    Hooks.callAll('dnd5e.postRollAttack', rolls, {subject: activity});
    return rolls;
  })();
  await settle();
  if (P.currentSession()?.step === 'attack') P.currentSession().ui.fold = true;
  return ctl;
}

test('wiring: Bless chip adds its die to the formula; unticked adds nothing; hidden group removes the chip', async () => {
  reset(); P.installAttackPanel();
  const actor = mkActor({appliedEffects: [eff('Bless')]});
  const ctl = await rollAttack(mkActivity(actor));
  const s = P.currentSession();
  assert.match(P.__panel.html(), /Bless \+1d4/); assert.match(P.__panel.html(), /type="checkbox"/);
  assert.doesNotMatch(P.__panel.html(), /1d20 \+ @mod \+ 1d4/);
  s.form.toggles['bonusDiceAttack:bless'] = true; P.__panel.updatePreview();
  assert.match(P.__panel.html(), /<code data-agp-formula>1d20 \+ @mod \+ 1d4<\/code>/, 'the formula shows the die');
  P.__panel.submitAttack(); const rolls = await ctl.promise;
  assert.deepEqual(rolls[0].parts, ['@mod', '1d4']);
  P.__panel.cancel();
  store.set('attackPanelHiddenOptions', {bonusDice: true});
  const again = await rollAttack(mkActivity(actor)); assert.doesNotMatch(P.__panel.html(), /Bless/); P.__panel.cancel(); await again.promise;
});
test('wiring: Bardic Inspiration is switched off once after the roll, never twice', async () => {
  reset(); P.installAttackPanel();
  const actor = mkActor({appliedEffects: [eff('Bardic Inspiration (d8)')]});
  const ctl = await rollAttack(mkActivity(actor)); const s = P.currentSession();
  assert.match(P.__panel.html(), /Bardic Inspiration \+1d8/);
  s.form.toggles['bonusDiceAttack:bardicInspiration'] = true;
  P.__panel.submitAttack(); const rolls = await ctl.promise; await settle();
  assert.deepEqual(rolls[0].parts, ['@mod', '1d8']);
  assert.deepEqual(actor.updates.filter(u => u[0] === 'effect'), [['effect', 'e-Bardic Inspiration (d8)', {disabled: true}]]);
  P.__panel.startDamage(); await settle(); P.__panel.backToResult(); await settle();
  assert.equal(actor.updates.filter(u => u[0] === 'effect').length, 1);
});
test('wiring: unknown bonus die asks for a size and remembers the choice per character', async () => {
  reset(); P.installAttackPanel();
  const actor = mkActor({appliedEffects: [eff('Bardic Inspiration')]});
  const ctl = await rollAttack(mkActivity(actor)); const s = P.currentSession();
  assert.match(P.__panel.html(), /Bonus die/); assert.match(P.__panel.html(), /<select name="die:bardicInspiration"/);
  s.form.fields['die:bardicInspiration'] = 'd10'; s.form.toggles['bonusDiceAttack:bardicInspiration'] = true;
  P.__panel.submitAttack(); assert.deepEqual((await ctl.promise)[0].parts, ['@mod', '1d10']);
});
test('wiring: cover shows a line and changes the hit test only; the manual choice is applied to the hit calculation, the roll is unchanged', async () => {
  reset(); P.installAttackPanel(); rolledDice = [12];
  const actor = mkActor();
  const tokens = [{name: 'Orc', ac: 17, token: 'T1', actor: 'x'}];
  game.user.targets = new Set([{document: {name: 'Orc', uuid: 'T1'}, actor: {statuses: new Set(['coverHalf']), system: {attributes: {ac: {value: 17}}}, uuid: 'x'}}]);
  const ctl = await rollAttack(mkActivity(actor), tokens);
  assert.match(P.__panel.html(), /name="cover:T1"/); assert.match(P.__panel.html(), /As on the token \(half\)/);
  const s = P.currentSession(); s.form.fields['cover:T1'] = 'threeQuarters';
  P.__panel.submitAttack(); const rolls = await ctl.promise; await settle();
  assert.equal(rolls[0].parts.length, 1, 'the roll is unchanged');
  assert.equal(s.attack.hit.rows[0].ac, 20); assert.equal(s.attack.hit.rows[0].hit, false);
  assert.match(P.__panel.html(), /Cover: three-quarters \(\+5 AC, set by you\)/);
  assert.doesNotMatch(P.__panel.html(), /AC 20|15 \+ 5 cover/, 'a miss does not show AC');
});
test('wiring: reroll with Heroic Inspiration asks once in the inline bar, posts a marked roll, spends once, and cannot be repeated', async () => {
  reset(); P.installAttackPanel(); rolledDice = [3];
  const actor = mkActor({system: {attributes: {inspiration: true}}});
  actor.system.attributes.inspiration = true;
  const ctl = await rollAttack(mkActivity(actor), [{name: 'Orc', ac: 15, token: 'T1', actor: 'x'}]);
  P.__panel.submitAttack(); await ctl.promise; await settle();
  const s = P.currentSession(); assert.equal(s.step, 'result'); assert.equal(s.attack.hit.overall, 'miss');
  assert.match(P.__panel.html(), /data-action="agp-reroll-open">Reroll…</);
  P.__panel.action('agp-reroll-open');
  assert.match(P.__panel.html(), /Reroll this attack\?/); assert.match(P.__panel.html(), /Reroll with Inspiration/);
  rolledDice = [18];
  const first = P.__panel.action('agp-reroll-yes'); const second = P.__panel.action('agp-reroll-yes');
  await Promise.all([first, second]); await settle();
  assert.equal(posted.length, 1, 'only one reroll is posted even with two clicks');
  assert.match(posted[0].msg.data.flavor, /Reroll: Heroic Inspiration/); assert.equal(posted[0].msg.data.flags[ID].reroll.source, 'inspiration');
  assert.deepEqual(actor.updates.filter(u => u[0] === 'actor'), [['actor', {'system.attributes.inspiration': false}]], 'spent exactly once');
  assert.equal(s.attack.total, 22); assert.equal(s.attack.hit.overall, 'hit');
  assert.doesNotMatch(P.__panel.html(), /data-action="agp-reroll-open"/);
  assert.match(P.__panel.html(), /Rerolled with Heroic Inspiration: the new total 22 is used/);
  P.__panel.cancel();
});
test('wiring: a failed reroll spends nothing and leaves the offer usable', async () => {
  reset(); P.installAttackPanel(); rolledDice = [3];
  const actor = mkActor(); actor.system.attributes.inspiration = true;
  const ctl = await rollAttack(mkActivity(actor), [{name: 'Orc', ac: 15, token: 'T1', actor: 'x'}]);
  P.__panel.submitAttack(); await ctl.promise; await settle();
  const keep = FakeD20.buildPost; FakeD20.buildPost = async () => { throw Error('chat down'); };
  P.__panel.action('agp-reroll-open'); await P.__panel.action('agp-reroll-yes'); await settle();
  FakeD20.buildPost = keep;
  assert.equal(actor.updates.filter(u => u[0] === 'actor').length, 0); assert.match(P.__panel.html(), /nothing was spent/); assert.match(P.__panel.html(), /data-action="agp-reroll-open">Reroll…</);
  P.__panel.cancel();
});
test('wiring: Keep roll rolls nothing; Do not ask again hides the offer and the setting turns it back on', async () => {
  reset(); P.installAttackPanel(); rolledDice = [3];
  const actor = mkActor(); actor.system.attributes.inspiration = true;
  const ctl = await rollAttack(mkActivity(actor), [{name: 'Orc', ac: 15, token: 'T1', actor: 'x'}]);
  P.__panel.submitAttack(); await ctl.promise; await settle();
  P.__panel.action('agp-reroll-open'); P.__panel.action('agp-reroll-no'); assert.equal(posted.length, 0); assert.equal(actor.updates.length, 0);
  assert.doesNotMatch(P.__panel.html(), /Reroll this attack\?/);
  P.__panel.action('agp-reroll-open'); P.__panel.action('agp-reroll-dontask', {checked: true});
  assert.equal(store.get('attackPanelRerollOffer'), true, '0.4.0: Don\'t ask again is never saved'); assert.doesNotMatch(P.__panel.html(), /data-action="agp-reroll-open"/);
  assert.equal(P.rerollSnoozedNow(), true);
  P.snoozeReroll(false); assert.match(P.__panel.html(), /data-action="agp-reroll-open"/, 'a new Foundry load brings it back');
  P.__panel.action('agp-reroll-open'); P.__panel.action('agp-reroll-dontask', {checked: true}); store.set('attackPanelRerollOffer', false); P.snoozeReroll(false);
  assert.doesNotMatch(P.__panel.html(), /data-action="agp-reroll-open"/, 'the option stays the permanent switch');
  P.__panel.cancel();
});
test('wiring: Lucky keeps the higher roll and spends a Luck Point once; one bar offers Lucky and Inspiration together', async () => {
  reset(); P.installAttackPanel(); rolledDice = [18];
  const lucky = {name: 'Lucky', system: {identifier: 'lucky', uses: {max: '3', spent: 0, value: 3}}, update: async u => { lucky.u = u; }};
  const actor = mkActor({items: [lucky]}); actor.system.attributes.inspiration = true;
  const ctl = await rollAttack(mkActivity(actor), [{name: 'Orc', ac: 30, token: 'T1', actor: 'x'}]);
  P.__panel.submitAttack(); await ctl.promise; await settle();
  P.__panel.action('agp-reroll-open');
  const bar = P.__panel.html(); assert.equal((bar.match(/Reroll this attack\?/g) ?? []).length, 1);
  assert.match(bar, /Inspiration · 1 left/); assert.match(bar, /Lucky · 3 left/);
  P.__panel.action('agp-reroll-source', {dataset: {agpSource: 'lucky'}}); assert.match(P.__panel.html(), /Reroll with Lucky/); assert.match(P.__panel.html(), /the higher roll is kept/);
  rolledDice = [4];
  await P.__panel.action('agp-reroll-yes'); await settle();
  const s = P.currentSession();
  assert.equal(s.attack.total, 22, 'the earlier, higher roll is kept'); assert.deepEqual(lucky.u, {'system.uses.spent': 1});
  assert.equal(actor.system.attributes.inspiration, true, 'Inspiration was not spent');
  assert.match(P.__panel.html(), /earlier roll is kept/); P.__panel.cancel();
});
test('wiring: versatile toggle changes the damage formula and the damage extras (rider, Hex) build and are marked once', async () => {
  reset(); P.installAttackPanel(); rolledDice = [15];
  const sneak = {id: 'i1', name: 'Sneak Attack', system: {identifier: 'sneak-attack'}, flags: {[ID]: {oncePerTurn: {dice: '3d6'}}}};
  const actor = mkActor({items: [sneak], appliedEffects: [eff('Hex')], update: undefined});
  let marked = null; actor.update = async u => { marked = u; actor.updates.push(['actor', u]); };
  const ctl = await rollAttack(mkActivity(actor), [{name: 'Orc', ac: 10, token: 'T1', actor: 'x'}]);
  P.__panel.submitAttack(); await ctl.promise; await settle();
  const s = P.currentSession(); assert.equal(s.step, 'result');
  assert.match(P.__panel.html(), /Two-handed grip/, 'the damage options can be set before Roll damage');
  P.__panel.startDamage(); await settle(); assert.equal(s.step, 'damage'); s.ui.fold = true;
  const html = P.__panel.html();
  assert.match(html, /Two-handed grip/); assert.match(html, /Sneak Attack/); assert.match(html, /Hex \+1d6/);
  s.form.toggles.versatile = true; s.form.toggles['oncePerTurn:sneak-attack'] = true; s.form.toggles['bonusDiceDamage:hex'] = true;
  P.__panel.updatePreview();
  P.__panel.submitDamage(); await settle();
  const cfg = s.damageResult;
  assert.equal(s.step, 'rolled');
  assert.deepEqual(cfg.map(r => r.formula), ['1d10 + 3d6', '1d6'].map(f => f), 'versatile damage plus the rider, and the Hex die as its own roll');
  assert.deepEqual(cfg.map(r => r.type), ['slashing', 'necrotic']);
  assert.deepEqual(marked['flags.ashen-gate-combat-rolls.oncePerTurn.sneak-attack'] && Object.keys(marked), ['flags.ashen-gate-combat-rolls.oncePerTurn.sneak-attack']);
});
test('wiring: reminders show as short lines on the attack step; the hidden switch removes them', async () => {
  reset(); P.installAttackPanel();
  const actor = mkActor({statuses: new Set(['invisible'])});
  store.set('attackPanelAutoMode', false); // with automatic detection on (0.41.1) an Invisible attacker is applied, not reminded
  const ctl = await rollAttack(mkActivity(actor));
  assert.match(P.__panel.html(), /Reminder: you are Invisible/);
  P.__panel.cancel(); await ctl.promise;
  store.set('attackPanelHiddenOptions', {reminders: true});
  const again = await rollAttack(mkActivity(actor)); assert.doesNotMatch(P.__panel.html(), /Reminder:/); P.__panel.cancel(); await again.promise;
});
test('wiring: combat hooks clear the marker on the actor\'s next turn and when combat ends; only the active GM writes', async () => {
  reset(); P.installAttackPanel();
  assert.equal(hooks.get('updateCombat').length, 1); assert.equal(hooks.get('deleteCombat').length, 1);
  const writes = [];
  const actor = {id: 'a1', flags: {[ID]: {oncePerTurn: {'sneak-attack': {combat: 'c1', round: 1, turn: 0}}}}, update: async u => { writes.push(u); }};
  game.actors = [actor];
  const combat = {id: 'c1', combatants: [], combatant: {actorId: 'a1', actor}};
  await hooks.get('updateCombat')[0](combat, {turn: 1}); await settle();
  assert.deepEqual(writes, [{[`flags.${ID}.oncePerTurn.-=sneak-attack`]: null}]);
  writes.length = 0; combat.combatant = {actorId: 'zz'};
  await hooks.get('updateCombat')[0](combat, {turn: 2}); await settle(); assert.equal(writes.length, 0, 'someone else\'s turn');
  await hooks.get('deleteCombat')[0](combat); await settle(); assert.equal(writes.length, 1, 'combat end');
  writes.length = 0; game.user.isActiveGM = false;
  await hooks.get('deleteCombat')[0](combat); await settle(); assert.equal(writes.length, 0, 'players do not write'); game.user.isActiveGM = true;
});

/* ================= settings, structure, versions ================= */
test('settings: two new client settings with object defaults; panel options switch group in the Rolls card', () => {
  reset();
  assert.deepEqual(store.get('attackPanelHiddenOptions'), {}); assert.deepEqual(store.get('attackPanelBonusDice'), {});
  const main = readFileSync(new URL('../scripts/options.mjs', import.meta.url), 'utf8');
  assert.match(main, /Panel options/); assert.match(main, /data-agp-option/); assert.match(main, /OPTION_GROUPS/);
  assert.equal(X.OPTION_GROUPS.length, 6);
  assert.deepEqual(P.hiddenOptions(), []); store.set('attackPanelHiddenOptions', {cover: true}); assert.deepEqual(P.hiddenOptions(), ['cover']);
});
test('structure: version strings, changelog, README contract, accessibility, no status words', () => {
  const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
  const mod = JSON.parse(read('../module.json'));
  assert.equal(mod.version, MODULE_VERSION); assert.match(mod.download, new RegExp(String.raw`ashen-gate-combat-rolls-v${MODULE_VERSION_RE}\/ashen-gate-combat-rolls\.zip$`));
  assert.match(read('../scripts/constants.mjs'), new RegExp(String.raw`VERSION = '${MODULE_VERSION_RE}'`));
  assert.match(read('../CHANGELOG.md'), new RegExp(String.raw`^## ${MODULE_VERSION_RE}`));
  const readme = read('../README.md');
  for (const w of ['`kind`', '`group`', '`order`', '`always`', 'variants', 'oncePerTurn', 'Spend Heroic Inspiration and reroll?', 'Used this turn', 'panel-extras-core.mjs']) assert.ok(readme.includes(w), w);
  const panel = read('../scripts/attack-panel.mjs') + read('../scripts/panel-extras-core.mjs') + read('../scripts/panel-extras.mjs');
  assert.doesNotMatch(panel.replace(/\/\*[\s\S]*?\*\//g, ''), /\b(Alpha|Beta|Preview)\b/);
  assert.match(panel, /aria-live="polite"/); assert.match(panel, /type="checkbox"/); assert.match(panel, /<button|button\('agp-run'/);
  assert.doesNotMatch(panel.replace(/\/\*[\s\S]*?\*\//g, ''), /\.use\(|(?<![A-Za-z])rollAttack\(/, 'a reroll never calls Activity#use or rollAttack, so ammunition is used once');
  const css = read('../styles/combat-rolls.css').split('0.41.0 Combat Rolls panel extras')[1];
  assert.doesNotMatch(css, /#[0-9a-f]{3,6}\b|\d+px/i);
});

/* ================= 0.41.0 polish: icon, readout, AC only after a hit ================= */
test('header shows the item image with an empty alt, or a fallback icon', async () => {
  reset(); P.installAttackPanel();
  const act = mkActivity(mkActor()); act.item.img = 'icons/sword.webp';
  const ctl = await rollAttack(act);
  assert.match(P.__panel.html(), /<img class="agp-icon" src="icons\/sword.webp" alt=""/);
  P.__panel.cancel(); await ctl.promise;
  const bare = await rollAttack(mkActivity(mkActor())); assert.match(P.__panel.html(), /agp-icon--fallback/); P.__panel.cancel(); await bare.promise;
});
test('result readout: banner with text, d20 faces, big total, formula; AC only after a hit', async () => {
  reset(); P.installAttackPanel(); rolledDice = [3];
  let ctl = await rollAttack(mkActivity(mkActor()), [{name: 'Orc', ac: 12, token: 'Tx', actor: 'x'}]);
  P.__panel.submitAttack(); await ctl.promise; await settle();
  let html = P.__panel.html();
  assert.match(html, /agp-banner--miss[^>]*>.*MISS/s); assert.match(html, /class="agp-die is-kept">3</); assert.match(html, /class="agp-big">7</);   assert.doesNotMatch(html, /AC 12|natural 1 misses|under AC/, 'no AC on a miss');
  game.user.isGM = true;
  assert.match(P.__panel.html(), /AC 12/, 'the GM sees the AC');
  game.user.isGM = false; assert.doesNotMatch(P.__panel.html(), /AC 12/, 'never for players');
  P.__panel.cancel(); await settle();
  rolledDice = [15];
  ctl = await rollAttack(mkActivity(mkActor()), [{name: 'Orc', ac: 12, token: 'Tx', actor: 'x'}]);
  P.__panel.submitAttack(); await ctl.promise; await settle(); P.__panel.backToResult?.();
  const s = P.currentSession(); s.step = 'result'; html = P.__panel.html();
  assert.match(html, /agp-banner--hit[^>]*>.*HIT/s); assert.match(html, /AC 12/); assert.match(html, /role="status" aria-live="polite"/);
  s.attack.isCritical = true; assert.match(P.__panel.html(), /CRITICAL HIT/);
  s.attack.isCritical = false; s.attack.isFumble = true; assert.match(P.__panel.html(), /NATURAL 1: MISS/);
  P.__panel.cancel();
});
test('damage rolled summary stays in the panel with a big total and per-part breakdown', async () => {
  reset(); P.installAttackPanel(); rolledDice = [15];
  const ctl = await rollAttack(mkActivity(mkActor()), [{name: 'Orc', ac: 10, token: 'Tx', actor: 'x'}]);
  P.__panel.submitAttack(); await ctl.promise; await settle();
  P.__panel.startDamage(); await settle();
  P.__panel.submitDamage(); await settle();
  const html = P.__panel.html();
  assert.match(html, /agp-banner--hit/); assert.match(html, /class="agp-big">19</); assert.match(html, /<span class="t">Slashing<\/span><span class="f">1d8/); assert.match(html, /<strong>7<\/strong>/);
  P.__panel.cancel();
});
test('AC is never in the effects list or the live sentence for a miss', () => {
  const miss = C.resultSentence({total: 7, natural: 3, rows: [{name: 'Orc', ac: 12, hit: false}], overall: 'miss'});
  assert.doesNotMatch(miss, /AC/); assert.match(C.resultSentence({total: 20, natural: 15, rows: [{name: 'Orc', ac: 12, hit: true}], overall: 'hit'}), /AC 12/);
  assert.ok(C.PANEL_DEFAULT_WIDTH >= 420);
  assert.ok(!C.buildEffects({kind: 'attack', actor: actorWith(), targets: [{name: 'Orc', ac: 12, statuses: new Set(['prone'])}]}).some(r => /\bAC\b\s*\d/.test(r.what + r.name)));
});
