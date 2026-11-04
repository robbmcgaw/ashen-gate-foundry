// 0.40.0 Combat Rolls panel. Mocked Foundry and a mocked dnd5e rolling pipeline (the same call order as dnd5e 6.0.6 BasicRoll.buildConfigure /
// Activity#rollAttack / Activity#rollDamage): proves our logic and wiring, NOT dnd5e's real behaviour or the live window.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as C from '../scripts/attack-panel-core.mjs';

/* ================= pure core ================= */
test('clampPosition keeps the header on screen and ignores junk', () => {
  assert.equal(C.clampPosition(null, {}), null);
  assert.equal(C.clampPosition({left: 'x', top: 3}, {}), null);
  assert.deepEqual(C.clampPosition({left: 5000, top: 5000, width: 400}, {width: 1000, height: 600}), {left: 904, top: 552, width: 400});
  assert.deepEqual(C.clampPosition({left: -50, top: -9, width: 10}, {width: 1000, height: 600}), {left: 0, top: 0, width: C.PANEL_MIN_WIDTH});
  assert.deepEqual(C.positionToSave({left: 10.4, top: 20.6, width: 360, height: 99, junk: 1}), {left: 10, top: 21, width: 360});
});
test('roll modes: dnd5e modes without ic; remembered choice only if it still exists', () => {
  const ch = C.rollModeChoices({public: {label: 'P'}, gm: {label: 'G'}, blind: {label: 'B'}, self: {label: 'S'}, ic: {label: 'IC'}});
  assert.deepEqual(ch.map(c => c.value), ['public', 'gm', 'blind', 'self']);
  assert.equal(C.pickRollMode('blind', ch, 'public'), 'blind');
  assert.equal(C.pickRollMode('ic', ch, 'gm'), 'gm');
  assert.equal(C.pickRollMode('', ch, 'zzz'), 'public');
});
test('preselectMode mirrors dnd5e: one side only', () => {
  const r = o => ({options: o});
  assert.equal(C.preselectMode([r({advantageMode: 1})]), 1);
  assert.equal(C.preselectMode([r({advantageMode: -1})]), -1);
  assert.equal(C.preselectMode([r({advantage: true, disadvantage: true})]), 0);
  assert.equal(C.preselectMode([r({advantage: true})]), 1);
  assert.equal(C.preselectMode([r({advantageMode: 1}), r({advantageMode: -1})]), 0);
  assert.equal(C.preselectMode([]), 0);
});
test('modeReason names sources', () => {
  const fx = [{name: 'Bless', adv: 1}, {name: 'Poisoned', adv: -1}];
  assert.match(C.modeReason(fx, 0), /cancel out/);
  assert.match(C.modeReason([fx[0]], 1), /Advantage from Bless/);
  assert.match(C.modeReason([], 1), /Set by dnd5e/);
  assert.equal(C.modeReason([], 0), '');
});
test('triple advantage: elvenAccuracy only with advantage, explicit off otherwise', () => {
  const r = () => ({options: {}});
  assert.equal(C.applyAdvantageChoice(r(), {mode: 1, triple: true}).options.elvenAccuracy, true);
  assert.equal(C.applyAdvantageChoice(r(), {mode: 0, triple: true}).options.elvenAccuracy, false);
  assert.equal(C.applyAdvantageChoice(r(), {mode: -1, triple: true}).options.elvenAccuracy, false);
  assert.equal(C.applyAdvantageChoice(r(), {mode: 1, triple: false}).options.elvenAccuracy, false);
  assert.equal(C.applyAdvantageChoice(r(), {mode: 1, triple: true}).options.advantageMode, 1);
});
test('applyCriticalChoice sets process, options and roll data', () => {
  const p = {rolls: [{data: {x: 1}}, {options: {}, data: {roll: {a: 1}}}]};
  C.applyCriticalChoice(p, true);
  assert.equal(p.isCritical, true);
  assert.deepEqual(p.rolls.map(r => [r.options.isCritical, r.data.roll.isCritical]), [[true, true], [true, true]]);
  C.applyCriticalChoice(p, false); assert.equal(p.rolls[0].options.isCritical, false);
  assert.equal(p.rolls[1].data.roll.a, 1);
});
test('evaluateHit: crit hits, natural 1 misses, AC compares, unknown stays unknown', () => {
  const t = [{name: 'A', ac: 15}, {name: 'B', ac: 20}];
  const h = C.evaluateHit({total: 17, natural: 13, targets: t});
  assert.deepEqual(h.rows.map(r => r.hit), [true, false]); assert.equal(h.overall, 'mixed');
  assert.equal(C.evaluateHit({total: 5, natural: 20, isCritical: true, targets: t}).overall, 'hit');
  assert.equal(C.evaluateHit({total: 30, natural: 1, isFumble: true, targets: t}).overall, 'miss');
  assert.equal(C.evaluateHit({total: 30, natural: 10, targets: [{name: 'C', ac: null}]}).overall, 'unknown');
  assert.equal(C.evaluateHit({total: 30, natural: 10, targets: []}).overall, 'unknown');
  assert.equal(C.evaluateHit({total: 10, natural: 10, targets: [{ac: 15}]}).overall, 'miss');
});
test('d20Summary keeps the active die', () => {
  const s = C.d20Summary({d20: {total: 17, results: [{result: 17, active: true}, {result: 4, active: false, discarded: true}]}});
  assert.equal(s.natural, 17); assert.equal(s.count, 2); assert.deepEqual(s.results.map(r => r.kept), [true, false]);
});
test('tokensAdjacent: touching squares only, square 5 ft grids only', () => {
  const g = {size: 100, distance: 5, square: true};
  const tok = (x, y, w = 100, h = 100) => ({x, y, width: w, height: h});
  assert.equal(C.tokensAdjacent(tok(0, 0), tok(100, 0), g), true);
  assert.equal(C.tokensAdjacent(tok(0, 0), tok(100, 100), g), true);
  assert.equal(C.tokensAdjacent(tok(0, 0), tok(200, 0), g), false);
  assert.equal(C.tokensAdjacent(tok(0, 0, 200, 200), tok(200, 100), g), true);
  assert.equal(C.tokensAdjacent(tok(0, 0), tok(100, 0), {...g, square: false}), null);
  assert.equal(C.tokensAdjacent(tok(0, 0), tok(100, 0), {...g, distance: 10}), null);
  assert.equal(C.tokensAdjacent(null, tok(0, 0), g), null);
});
test('critDecision: ticks only what is rules-correct, explains the rest', () => {
  assert.deepEqual(C.critDecision({}).checked, false);
  const a = C.critDecision({attackCritical: true, threshold: '19-20'});
  assert.equal(a.checked, true); assert.match(a.reasons[0], /19-20/);
  const para = adj => C.critDecision({attackHit: true, targets: [{name: 'Orc', statuses: ['paralyzed'], adjacent: adj, hit: true}]});
  assert.equal(para(true).checked, true); assert.match(para(true).reasons[0], /Paralyzed.*within 5 feet/);
  assert.equal(para(null).checked, false); assert.match(para(null).hints[0], /Paralyzed/);
  assert.equal(para(false).checked, false);
  const unc = C.critDecision({attackHit: true, targets: [{name: 'Orc', statuses: ['unconscious'], adjacent: true, hit: true}]});
  assert.equal(unc.checked, true); assert.match(unc.reasons[0], /Unconscious/);
  const missed = C.critDecision({attackHit: false, targets: [{name: 'Orc', statuses: ['paralyzed'], adjacent: true, hit: false}]});
  assert.equal(missed.checked, false); assert.match(missed.hints[0], /missed/);
  const many = C.critDecision({attackHit: true, targets: [{name: 'A', statuses: ['paralyzed'], adjacent: true, hit: true}, {name: 'B', statuses: [], adjacent: true, hit: true}]});
  assert.equal(many.checked, false, 'several targets: only a note');
  assert.equal(C.critDecision({attackHit: true, targets: [{name: 'Orc', statuses: ['prone'], adjacent: true, hit: true}]}).checked, false);
});
test('state machine and auto-advance', () => {
  assert.equal(C.afterAttack({overall: 'hit', auto: true}), 'damage');
  assert.equal(C.afterAttack({overall: 'mixed', auto: true}), 'damage');
  assert.equal(C.afterAttack({overall: 'hit', auto: false}), 'result');
  assert.equal(C.afterAttack({overall: 'miss', auto: true}), 'result');
  assert.equal(C.afterAttack({overall: 'unknown', auto: true}), 'result');
  assert.equal(C.afterAttack({overall: 'hit', auto: true, hasDamage: false}), 'result');
  assert.equal(C.transition('attack', 'rolled'), 'rolling');
  assert.equal(C.transition('rolling', 'result'), 'result');
  assert.equal(C.transition('result', 'continue'), 'damage');
  assert.equal(C.transition('damage', 'rolled'), 'rolled');
  assert.equal(C.transition('damage', 'cancel'), 'closed');
  assert.equal(C.transition('attack', 'bogus'), 'attack');
});
test('describeMode and changeAppliesTo', () => {
  assert.equal(C.describeMode('1').adv, 1); assert.equal(C.describeMode('-1').adv, -1);
  assert.equal(C.describeMode('=1').what, 'Always advantage'); assert.equal(C.describeMode('<=0').what, 'Cannot have advantage');
  assert.equal(C.describeMode('1', 'override').what, 'Always advantage'); assert.equal(C.describeMode('7'), null);
  const ctx = {actionType: 'mwak', ability: 'str'};
  assert.deepEqual(C.changeAppliesTo('system.rolls.attack.mode', 'attack', ctx), {field: 'mode'});
  assert.deepEqual(C.changeAppliesTo('system.rolls.attack.mwak.bonus', 'attack', ctx), {field: 'bonus'});
  assert.equal(C.changeAppliesTo('system.rolls.attack.rwak.bonus', 'attack', ctx), null);
  assert.equal(C.changeAppliesTo('system.abilities.dex.attack.roll.bonus', 'attack', ctx), null);
  assert.deepEqual(C.changeAppliesTo('system.abilities.str.attack.roll.mode', 'attack', ctx), {field: 'mode'});
  assert.deepEqual(C.changeAppliesTo('system.bonuses.mwak.damage', 'damage', ctx), {field: 'bonus'});
  assert.equal(C.changeAppliesTo('system.bonuses.mwak.damage', 'attack', ctx), null);
  assert.deepEqual(C.changeAppliesTo('attack', 'attack', ctx), {field: 'rule'});
});
test('buildEffects on a fake actor: applied effects, bonuses, conditions, reminders; nothing -> empty', () => {
  const actor = {
    appliedEffects: [
      {name: 'Bless', changes: [{key: 'system.rolls.attack.bonus', value: '1d4', type: 'add'}]},
      {name: 'Reckless', changes: [{key: 'system.rolls.attack.mwak.mode', value: '1', type: 'add'}]},
      {name: 'Off', disabled: true, changes: [{key: 'system.rolls.attack.mode', value: '1'}]},
      {name: 'Rule', changes: [{key: 'attack', type: 'dnd5e.advantage', value: '-1'}, {key: 'd20', type: 'dnd5e.bonus', value: '2'}]},
      {name: 'Ranged only', changes: [{key: 'system.rolls.attack.rwak.bonus', value: '9'}]}
    ],
    system: {rolls: {attack: {bonus: '', mwak: {bonus: '+2'}}}}, statuses: new Set(['poisoned']), flags: {dnd5e: {elvenAccuracy: true}},
    conditionRollReductions: {exhaustion: -2}
  };
  const rows = C.buildEffects({kind: 'attack', actor, actionType: 'mwak', ability: 'str', targets: [{name: 'Orc', statuses: new Set(['prone', 'paralyzed'])}], statusName: s => s.toUpperCase()});
  const has = (n, w) => rows.some(r => r.name === n && r.what === w);
  assert.ok(has('Bless', '+1d4')); assert.ok(has('Reckless', 'Advantage')); assert.ok(has('Rule', 'Disadvantage')); assert.ok(has('Rule', '+2'));
  assert.ok(has('Attack bonus (character)', '+2')); assert.ok(has('EXHAUSTION', '-2')); assert.ok(has('Elven Accuracy', 'Third d20 when rolling with advantage'));
  assert.ok(!rows.some(r => r.name === 'Off' || r.name === 'Ranged only'));
  const rem = rows.filter(r => r.source === 'reminder'); assert.ok(rem.some(r => /POISONED/.test(r.name)) && rem.some(r => /Orc: PARALYZED/.test(r.name)));
  assert.ok(rem.every(r => r.adv === undefined), 'reminders never count as applied advantage');
  assert.equal(C.sortEffects(rows).at(-1).source, 'reminder');
  assert.deepEqual(C.buildEffects({kind: 'attack', actor: {}, targets: []}), []);
  assert.deepEqual(C.buildEffects({kind: 'damage', actor: null}), []);
  const dmg = C.buildEffects({kind: 'damage', actor: {appliedEffects: [{name: 'Rage', changes: [{key: 'system.bonuses.mwak.damage', value: '2'}]}], system: {rolls: {damage: {mwak: {bonus: '1d6'}}}}}, actionType: 'mwak'});
  assert.ok(dmg.some(r => r.name === 'Rage' && r.what === '+2') && dmg.some(r => r.what === '+1d6'));
  assert.doesNotThrow(() => C.buildEffects({kind: 'attack', actor: {get appliedEffects() { throw Error('x'); }, get statuses() { throw Error('y'); }}}));
});
test('FormValues mimics FormDataExtended and drops blanks', () => {
  const f = new C.FormValues({a: '1', b: '', c: undefined});
  assert.equal(f.get('a'), '1'); assert.equal(f.has('b'), false); assert.equal(f.get('c'), undefined);
  f.set('b', 'x'); assert.equal(f.get('b'), 'x'); f.set('b', ''); assert.equal(f.has('b'), false);
});
test('buildRolls follows dnd5e: finalize on a clone, situational part, hooks, buildConfig, fromConfig(process)', () => {
  const calls = [];
  const process = {hookNames: ['attack', ''], rolls: [{parts: ['@mod'], data: {mod: 4}, options: {}}]};
  const RollType = {fromConfig: (c, p) => { calls.push(['from', p === process]); return {parts: [...c.parts], data: c.data, options: c.options}; }};
  const Hooks = {callAll: (n, ...a) => calls.push([n])};
  const form = new C.FormValues({'roll.0.situational': '1d4'});
  const out = C.buildRolls({process, RollType, form, deps: {Hooks}, buildConfig: (p, c, f, i) => { c.options.built = i; }, finalize: w => { w.rolls[0].options.advantageMode = 1; }});
  assert.deepEqual(out[0].parts, ['@mod', '@situational']); assert.equal(out[0].data.situational, '1d4');
  assert.equal(out[0].options.advantageMode, 1); assert.equal(out[0].options.built, 0);
  assert.equal(process.rolls[0].options.advantageMode, undefined, 'the original process is not mutated');
  assert.deepEqual(calls.filter(c => c[0] !== 'from').map(c => c[0]), ['dnd5e.buildAttackRollConfig', 'dnd5e.buildRollConfig', 'dnd5e.postBuildAttackRollConfig', 'dnd5e.postBuildRollConfig']);
  assert.deepEqual(calls.at(-1), ['from', true]);
  const again = C.buildRolls({process, RollType, form: new C.FormValues({}), deps: {Hooks}});
  assert.deepEqual(again[0].parts, ['@mod'], 'no situational: no part');
  const typed = C.buildRolls({process: {rolls: [{parts: ['1d8'], options: {type: 'slashing'}}]}, RollType, form: new C.FormValues({'roll.0.damageType': 'piercing'}), deps: {Hooks}});
  assert.equal(typed[0].options.type, 'piercing');
});
test('damageRows: type choice only when several types', () => {
  const rows = C.damageRows([{formula: '1d8', options: {type: 'slashing', types: ['slashing', 'piercing']}, data: {}}, {formula: '1d6', options: {type: 'fire', types: ['fire']}, data: {}}], {slashing: {label: 'Slashing'}, piercing: {label: 'Piercing'}, fire: {label: 'Fire'}});
  assert.equal(rows[0].choices.length, 2); assert.equal(rows[1].choices.length, 0); assert.equal(rows[1].typeLabel, 'Fire');
});
test('option registry contract: shipped entries, validation, step both, detect metadata, throwing detect', () => {
  assert.deepEqual(C.optionToggles('attack', {}).map(t => t.id), ['tripleAdvantage']);
  assert.deepEqual(C.optionToggles('damage', {allowCritical: true}).map(t => t.id), ['critical']);
  assert.deepEqual(C.optionToggles('damage', {allowCritical: false}).map(t => t.id), []);
  assert.equal(C.registerOptionToggle({id: 'critical', label: 'x', step: 'damage', apply() {}}), false, 'duplicate id');
  assert.equal(C.registerOptionToggle({id: 'bad', label: 'x', step: 'nope', apply() {}}), false);
  assert.equal(C.registerOptionToggle({id: 'bad2', label: 'x', step: 'attack'}), false, 'apply required');
  assert.equal(C.registerOptionToggle({id: 'test-both', label: 'Bless', step: 'both', remember: true, detect: ctx => ctx.actor?.has ? {die: 'd4'} : false, apply: (ctx, p, on) => p.rolls.forEach(r => r.parts.push('1d4')), text: () => 'Adds 1d4'}), true);
  assert.equal(C.optionToggles('attack', {actor: {}}).some(t => t.id === 'test-both'), false);
  const hit = C.optionToggles('damage', {actor: {has: true}}).find(t => t.id === 'test-both');
  assert.deepEqual(hit.detail, {die: 'd4'}); assert.equal(hit.remember, true); assert.equal(C.toggleText(hit, {}), 'Adds 1d4');
  const p = {rolls: [{parts: []}]}; hit.apply({}, p, true); assert.deepEqual(p.rolls[0].parts, ['1d4']);
  assert.equal(C.registerOptionToggle({id: 'test-throw', label: 'T', step: 'attack', detect() { throw Error('x'); }, apply() {}}), true);
  assert.equal(C.optionToggles('attack', {}).some(t => t.id === 'test-throw'), false, 'a throwing detect hides only that toggle');
  C.unregisterOptionToggle('test-both'); C.unregisterOptionToggle('test-throw');
  assert.deepEqual(C.optionToggles('attack', {}).map(t => t.id), ['tripleAdvantage']);
  assert.deepEqual(C.toggleInitial(C.optionToggles('damage', {allowCritical: true})[0], {crit: {attackCritical: true}}).checked, true);
});

/* ================= wiring against a mocked dnd5e pipeline ================= */
const ID = 'ashen-gate-combat-rolls';
const deep = (a, b) => { for (const [k, v] of Object.entries(b ?? {})) a[k] = (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype && a[k] && typeof a[k] === 'object') ? deep(a[k], v) : v; return a; };
const clone = v => Array.isArray(v) ? v.map(clone) : (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v;
const hooks = new Map();
globalThis.Hooks = {on: (n, f) => { hooks.set(n, [...(hooks.get(n) ?? []), f]); }, call: (n, ...a) => { for (const f of hooks.get(n) ?? []) if (f(...a) === false) return false; return true; }, callAll: (n, ...a) => { for (const f of hooks.get(n) ?? []) f(...a); }};
class FakeApp { constructor(o = {}) { this.options = o; this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; this._onClose({}); } _onClose() {} }
globalThis.foundry = {applications: {api: {ApplicationV2: FakeApp}}, utils: {deepClone: clone, mergeObject: (a, b) => deep(clone(a), b)}};
const store = new Map();
globalThis.game = {system: {id: 'dnd5e'}, user: {targets: new Set()}, i18n: {localize: k => k},
  settings: {register: (ns, k, o) => store.set(k, o.default), get: (ns, k) => store.get(k), set: async (ns, k, v) => { store.set(k, v); }}};
let natural = 15, rolledDice = [15];
class FakeD20 {
  static ADV_MODE = {NORMAL: 0, ADVANTAGE: 1, DISADVANTAGE: -1};
  static fromConfig(c, p) {
    if (FakeD20.fail) throw Error('boom');
    const r = new FakeD20(); r.options = {...c.options}; r.parts = c.parts; r.data = c.data;
    const adv = r.options.advantageMode, ea = r.options.elvenAccuracy;
    r.formula = `1d20${adv === 1 ? (ea ? 'adv2' : 'adv') : adv === -1 ? 'dis' : ''} + ${c.parts.length}`;
    return r;
  }
  evaluate() { this.d20 = {total: Math.max(...rolledDice), results: rolledDice.map((v, i) => ({result: v, active: v === Math.max(...rolledDice) && i === rolledDice.indexOf(v)}))}; this.total = this.d20.total + 4; this.isCritical = this.d20.total >= 20 || this.d20.total >= (this.options.criticalSuccess ?? 20); this.isFumble = this.d20.total === 1; }
}
class FakeDamage {
  static fromConfig(c, p) { const r = new FakeDamage(); r.options = {...c.options}; r.data = c.data; r.parts = c.parts; r.formula = c.parts.join(' + ') + (c.options.isCritical ? ' (crit)' : ''); r.total = 7; r.isCritical = c.options.isCritical === true; return r; }
}
class AttackDlg { static async configure() { AttackDlg.calls++; return ['dnd5e-attack-rolls']; } } AttackDlg.calls = 0;
class DamageDlg { static async configure() { DamageDlg.calls++; return ['dnd5e-damage-rolls']; } } DamageDlg.calls = 0;
globalThis.dnd5e = {applications: {dice: {AttackRollConfigurationDialog: AttackDlg, DamageRollConfigurationDialog: DamageDlg}}};
globalThis.CONFIG = {Dice: {D20Roll: Object.assign(FakeD20, {DefaultConfigurationDialog: AttackDlg}), DamageRoll: FakeDamage, BasicRoll: {getMessageMode: () => 'public'}},
  ChatMessage: {modes: {public: {label: 'Public'}, gm: {label: 'GM'}, blind: {label: 'Blind'}, self: {label: 'Self'}, ic: {label: 'IC'}}}, DND5E: {damageTypes: {slashing: {label: 'Slashing'}}, healingTypes: {}, conditionTypes: {}}, statusEffects: []};

const P = await import('../scripts/attack-panel.mjs');
const reset = () => { P.resetForTests(); hooks.clear(); store.clear(); P.registerAttackPanelSettings(); store.set('attackPanelRollChoice', 'attack'); FakeD20.fail = false; AttackDlg.calls = 0; DamageDlg.calls = 0; game.user.targets = new Set(); natural = 15; rolledDice = [15]; };
const warns = []; console.warn = (...a) => warns.push(a.join(' '));
const logs = {use: 0, damage: 0};
function mkActivity(extra = {}) {
  const actor = {id: 'a', statuses: new Set(), system: {}, items: new Map()};
  const item = {name: 'Longsword', actor, system: {properties: new Set()}};
  const activity = {type: 'attack', name: 'Longsword', item, actor, damage: {parts: [1]}, criticalThreshold: 20, getActionType: () => 'mwak', use() { logs.use++; },
    async rollDamage(cfg, dlg, msg) {
      logs.damage++;
      const config = {...cfg, subject: activity, hookNames: ['damage', ''], critical: {}, rolls: [{parts: ['1d8'], data: {}, options: {type: 'slashing', types: ['slashing']}}]};
      const dialog = {options: {buildConfig: (p, c) => c}, ...dlg}; const message = {data: {}, ...msg};
      Hooks.call('dnd5e.preRollDamageV2', config, dialog, message);
      const rolls = await (dialog.applicationClass ?? DamageDlg).configure(config, dialog, message);
      activity.lastDamage = {config, message};
      return rolls;
    }, ...extra};
  return activity;
}
/** Mimics Activity#rollAttack + BasicRoll.buildConfigure/buildEvaluate/buildPost for one attack. */
async function rollAttack(activity, {dialogExtra = {}, cfgExtra = {}} = {}) {
  const config = {subject: activity, hookNames: ['attack', 'd20Test', ''], rolls: [{parts: ['@mod'], data: {}, options: {advantage: false, criticalSuccess: activity.criticalThreshold}}], ...cfgExtra};
  const dialog = {applicationClass: AttackDlg, options: {abilityOptions: [{value: 'str', label: 'Strength'}, {value: 'dex', label: 'Dexterity'}], attackModeOptions: [], ammunitionOptions: [], masteryOptions: [], buildConfig: (p, c, f) => { c.options.ability = f?.get('ability') ?? 'str'; return c; }}, ...dialogExtra};
  const message = {data: {system: {targets: []}}};
  Hooks.call('dnd5e.preRollAttackV2', config, dialog, message);
  const ctl = {config, dialog, message};
  ctl.promise = (async () => {
    const rolls = await (dialog.configure === false ? Promise.resolve(config.rolls.map(r => FakeD20.fromConfig(r, config))) : dialog.applicationClass.configure(config, dialog, message));
    if (!rolls.length || typeof rolls[0] === 'string') return rolls;
    rolls.forEach(r => r.evaluate());
    const msg = {id: 'm1', speaker: {}, system: {targets: ctl.targets ?? [], origin: {id: 'card1'}}};
    rolls.forEach(r => { r.parent = msg; });
    Hooks.callAll('dnd5e.postRollAttack', rolls, {subject: activity});
    return rolls;
  })();
  await Promise.resolve(); await Promise.resolve();
  return ctl;
}
const settle = () => new Promise(r => setTimeout(r, 5));

test('install registers the four hooks once and settings are client-side with the right defaults', () => {
  reset();
  assert.equal(P.installAttackPanel(), true); assert.equal(P.installAttackPanel(), true);
  for (const n of ['dnd5e.preRollAttackV2', 'dnd5e.preRollDamageV2', 'dnd5e.postRollAttack', 'dnd5e.rollDamageV2']) assert.equal(hooks.get(n).length, 1);
  assert.equal(P.panelEnabled(), true); assert.equal(P.autoCloseOn(), true); assert.equal(P.visibilityLevel(), 'hit'); assert.equal(P.autoReveal(), true);
  const src = readFileSync(new URL('../scripts/attack-panel.mjs', import.meta.url), 'utf8');
  assert.equal((src.match(/scope: 'client'/g) ?? []).length, 10);
  assert.equal((src.match(/scope: 'world'/g) ?? []).length, 2, 'the two GM settings are world settings');
});
test('install is fail-soft when dnd5e lacks what it needs: one warning, no hooks', () => {
  reset(); warns.length = 0;
  const keep = CONFIG.Dice.DamageRoll; CONFIG.Dice.DamageRoll = undefined;
  assert.equal(P.installAttackPanel(), false); assert.equal(hooks.size, 0);
  assert.equal(warns.length, 1); P.warnOnce('again'); assert.equal(warns.length, 1);
  CONFIG.Dice.DamageRoll = keep;
});
test('left alone: setting off, configure false, other module class, save/heal activities, already-handled marker', () => {
  reset(); P.installAttackPanel();
  const run = (activity, dialog, cfg = {}) => { const d = {applicationClass: AttackDlg, ...dialog}; Hooks.call('dnd5e.preRollAttackV2', {subject: activity, ...cfg}, d, {}); return d.applicationClass; };
  assert.notEqual(run(mkActivity(), {}), AttackDlg, 'normal attack is taken over');
  assert.equal(run(mkActivity(), {configure: false}), AttackDlg);
  class Other {} assert.equal(run(mkActivity(), {applicationClass: Other}), Other);
  assert.equal(run(mkActivity({type: 'save'}), {}), AttackDlg);
  assert.equal(run(mkActivity(), {}, {agPanel: 'x'}), AttackDlg);
  store.set('attackPanelEnabled', false); assert.equal(run(mkActivity(), {}), AttackDlg);
  store.set('attackPanelEnabled', true);
  const d = {}; Hooks.call('dnd5e.preRollDamageV2', {subject: mkActivity({type: 'save'})}, d, {}); assert.equal(d.applicationClass, undefined);
  const e = {configure: false}; Hooks.call('dnd5e.preRollDamageV2', {subject: mkActivity()}, e, {}); assert.equal(e.applicationClass, undefined);
});
test('attack -> triple advantage -> result (hit) -> auto-advance to damage -> crit pre-tick -> damage posted; never calls use()', async () => {
  reset(); P.installAttackPanel(); logs.use = 0; logs.damage = 0;
  const activity = mkActivity(); rolledDice = [20, 7, 11];
  const ctl = await rollAttack(activity); ctl.targets = [{name: 'Orc', ac: 15}];
  const s = P.currentSession(); assert.equal(s.step, 'attack'); assert.equal(s.form.mode, 0);
  s.ui.fold = true;
  assert.match(P.__panel.html(), /Roll attack/); assert.match(P.__panel.html(), /Triple advantage/);
  s.form.mode = 1; s.form.touched.mode = true; s.form.toggles.tripleAdvantage = true; s.form.situational = '1d4'; s.form.rollMode = 'gm';
  P.__panel.submitAttack(); await settle();
  assert.equal(ctl.message.rollMode, 'gm'); assert.equal(store.get('attackPanelRollMode'), 'gm');
  const rolls = await ctl.promise;
  assert.equal(rolls[0].options.advantageMode, 1); assert.equal(rolls[0].options.elvenAccuracy, true); assert.match(rolls[0].formula, /adv2/);
  assert.deepEqual(rolls[0].parts, ['@mod', '@situational']);
  await settle();
  assert.equal(s.step, 'result', 'attack only: a hit waits for Roll damage');
  assert.match(P.__panel.html(), /Roll damage/);
  P.__panel.startDamage(); await settle();
  assert.equal(s.step, 'damage');
  assert.equal(logs.damage, 1); assert.equal(s.form.crit, true); assert.match(s.crit.reasons[0], /Critical hit/);
  assert.match(P.__panel.html(), /Roll damage/); assert.match(P.__panel.html(), /1d8/);
  s.form.damageSituational[0] = '2';
  P.__panel.submitDamage(); await settle();
  assert.equal(s.step, 'rolled'); assert.equal(s.damageResult[0].critical, true);
  const { config, message } = activity.lastDamage;
  assert.equal(config.isCritical, true); assert.equal(message.data.system.origin, 'card1', 'linked to the usage card of the attack');
  assert.equal(logs.use, 0, 'Activity#use is never called, so nothing is consumed twice');
  assert.equal(DamageDlg.calls + AttackDlg.calls, 0, 'dnd5e dialogs never opened');
});
test('miss: stays on the result; Roll damage anyway works and crit is not ticked', async () => {
  reset(); P.installAttackPanel(); logs.damage = 0; rolledDice = [3];
  const activity = mkActivity(); const ctl = await rollAttack(activity); ctl.targets = [{name: 'Orc', ac: 18}];
  P.__panel.submitAttack(); await ctl.promise; await settle();
  const s = P.currentSession(); assert.equal(s.step, 'result'); assert.equal(logs.damage, 0);
  P.currentSession().ui.menu = true;
  const html = P.__panel.html(); assert.match(html, /Miss/); assert.match(html, /Roll damage anyway/); assert.match(html, />Done</);
  P.__panel.startDamage(); await settle();
  assert.equal(s.step, 'damage'); assert.equal(s.form.crit, false);
  P.__panel.backToResult(); await settle(); assert.equal(s.step, 'result');
});
test('attack only waits on the result with Roll damage; with no target "Roll attack and damage" also waits', async () => {
  reset(); P.installAttackPanel();
  let ctl = await rollAttack(mkActivity()); ctl.targets = [{name: 'Orc', ac: 10}];
  P.__panel.submitAttack(); await ctl.promise; await settle();
  let s = P.currentSession(); assert.equal(s.step, 'result'); assert.match(P.__panel.html(), /data-action="agp-continue"[^>]*>Roll damage</);
  store.set('attackPanelRollChoice', 'both');
  ctl = await rollAttack(mkActivity()); P.__panel.submitAttack(); await ctl.promise; await settle();
  s = P.currentSession(); assert.equal(s.step, 'result', 'no target: nothing to compare, so it waits');
  assert.match(P.__panel.html(), /No target is selected/);
  P.__panel.startDamage(); await settle(); assert.equal(P.currentSession().step, 'damage');
});
test('activity with no damage ends on the result', async () => {
  reset(); P.installAttackPanel();
  const ctl = await rollAttack(mkActivity({damage: {parts: []}})); ctl.targets = [{name: 'Orc', ac: 5}];
  P.__panel.submitAttack(); await ctl.promise; await settle();
  assert.equal(P.currentSession().step, 'result'); assert.doesNotMatch(P.__panel.html(), /agp-continue/);
});
test('cancel resolves with no rolls, so nothing is rolled', async () => {
  reset(); P.installAttackPanel();
  const ctl = await rollAttack(mkActivity()); P.__panel.cancel();
  assert.deepEqual(await ctl.promise, []); assert.equal(P.currentSession(), null);
});
test('Use dnd5e\'s dialogs hands this one roll to dnd5e', async () => {
  reset(); P.installAttackPanel();
  const ctl = await rollAttack(mkActivity()); P.__panel.fallbackNow(); await settle();
  assert.equal(AttackDlg.calls, 1); assert.deepEqual(await ctl.promise, ['dnd5e-attack-rolls']);
  assert.equal(P.currentSession(), null);
});
test('a new attack replaces an open panel session and cancels the pending one', async () => {
  reset(); P.installAttackPanel();
  const first = await rollAttack(mkActivity()); const second = await rollAttack(mkActivity());
  assert.deepEqual(await first.promise, []); assert.equal(P.currentSession().step, 'attack');
  P.__panel.cancel(); await second.promise;
});
test('fail-soft: an error while preparing the panel falls back to dnd5e\'s dialog with one warning', async () => {
  reset(); P.installAttackPanel(); warns.length = 0; FakeD20.fail = true;
  const ctl = await rollAttack(mkActivity()); await settle();
  assert.deepEqual(await ctl.promise, ['dnd5e-attack-rolls']); assert.equal(AttackDlg.calls, 1); assert.equal(warns.length, 1);
  assert.equal(P.currentSession(), null);
});
test('the same config object is never configured twice (no double roll)', async () => {
  reset(); P.installAttackPanel();
  const ctl = await rollAttack(mkActivity());
  const again = await ctl.dialog.applicationClass.configure(ctl.config, ctl.dialog, ctl.message);
  assert.deepEqual(again, ['dnd5e-attack-rolls']); assert.equal(AttackDlg.calls, 1);
  P.__panel.cancel(); await ctl.promise;
});
test('damage from the chat card button opens the panel on the damage step; critical from the card is ticked', async () => {
  reset(); P.installAttackPanel(); const activity = mkActivity();
  const p = activity.rollDamage({isCritical: true, event: {}}, {}, {}); await settle();
  const s = P.currentSession(); assert.equal(s.kind, 'damage'); assert.equal(s.step, 'damage'); assert.equal(s.form.crit, true);
  assert.match(P.__panel.html(), /Cancel/);
  s.form.crit = false; P.__panel.submitDamage(); const rolls = await p;
  assert.equal(rolls[0].options.isCritical, false, 'always manually flippable');
});
test('Paralyzed target: not ticked without a measured adjacency, with a visible note', async () => {
  reset(); P.installAttackPanel(); rolledDice = [12];
  const ctl = await rollAttack(mkActivity()); ctl.targets = [{name: 'Orc', ac: 10, actor: 'x'}];
  P.__panel.submitAttack(); await ctl.promise; await settle();
  const s = P.currentSession(); s.attack.hit.rows[0].statuses = new Set(['paralyzed']); s.attack.hit.rows[0].adjacent = null;
  const d = P.__panel.critFor(); assert.equal(d.checked, false); assert.match(d.hints[0], /Paralyzed/);
  s.attack.hit.rows[0].adjacent = true; assert.equal(P.__panel.critFor().checked, true);
});

/* ================= structure ================= */
test('structure: settings, hooks, help, README contract, no status words, kit classes', () => {
  const main = readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../scripts/attack-panel.mjs', import.meta.url), 'utf8');
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(main, /registerAttackPanelSettings\(\)/); assert.match(main, /installAttackPanel\(\)/);
  const options = readFileSync(new URL('../scripts/options.mjs', import.meta.url), 'utf8');
  assert.match(options, /data-agp-setting/); assert.match(options, /Applies now/);
  for (const w of ['detect(ctx)', 'apply(ctx, process, on)', '`remember`', 'bonus-die chips', 'dnd5e.preRollAttackV2']) assert.ok(readme.includes(w), w);
  assert.doesNotMatch(panel.replace(/\/\*[\s\S]*?\*\//g, ''), /\b(Alpha|Beta|Preview)\b/);
  const view = readFileSync(new URL('../scripts/surface-view.mjs', import.meta.url), 'utf8');
  assert.match(view, /aria-expanded/); assert.match(view, /role="status"/); assert.match(view, /aria-live="polite"/); assert.match(panel, /role="radiogroup"/);
  assert.match(panel, /'Escape'/); assert.doesNotMatch(panel, /\.use\(/);
  assert.doesNotMatch(readFileSync(new URL('../styles/combat-rolls.css', import.meta.url), 'utf8').split('0.40.0 Combat Rolls panel')[1], /#[0-9a-f]{3,6}\b|\d+px/i);
});
test('html escapes names', async () => {
  reset(); P.installAttackPanel();
  const a = mkActivity(); a.item.name = '<img onerror=x>'; const ctl = await rollAttack(a);
  assert.doesNotMatch(P.__panel.html(), /<img onerror/); P.__panel.cancel(); await ctl.promise;
});
