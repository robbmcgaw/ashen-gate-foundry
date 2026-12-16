// 0.42.0 Combat Rolls panel: heal, save-based and damage-only activities in the panel, the action history (ring buffer, storage, GM opt-in
// publication, card rendering) and the Petrified row. Mocked Foundry and a mocked dnd5e rolling pipeline (the call order of dnd5e 6.0.6 Activity#rollDamage ->
// BasicRoll.buildConfigure): these prove our logic and wiring, NOT dnd5e's real behaviour, the live window or the socket between two real clients.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as H from '../scripts/action-history-core.mjs';
import * as K from '../scripts/activity-kinds-core.mjs';
import * as C from '../scripts/attack-panel-core.mjs';
import * as G from '../scripts/roll-grants-core.mjs';
import {TARGET_CONDITION_GRANTS, APPLIED_STATUSES} from '../scripts/roll-grants-table.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const ID = 'ashen-gate-combat-rolls';
const deep = (a, b) => { for (const [k, v] of Object.entries(b ?? {})) a[k] = (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype && a[k] && typeof a[k] === 'object') ? deep(a[k], v) : v; return a; };
const clone = v => Array.isArray(v) ? v.map(clone) : (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v;
const hooks = new Map();
globalThis.Hooks = {on: (n, f) => { hooks.set(n, [...(hooks.get(n) ?? []), f]); }, call: (n, ...a) => { for (const f of hooks.get(n) ?? []) if (f(...a) === false) return false; return true; }, callAll: (n, ...a) => { for (const f of hooks.get(n) ?? []) f(...a); }};
class FakeApp { constructor(o = {}) { this.options = o; this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; this._onClose({}); } _onClose() {} }
globalThis.foundry = {applications: {api: {ApplicationV2: FakeApp}}, utils: {deepClone: clone, mergeObject: (a, b) => deep(clone(a), b)}};
const store = new Map();
class Users extends Array { get(id) { return this.find(u => u.id === id); } }
const PLAYER = {id: 'p1', name: 'Pat', isGM: false, active: true}, GM = {id: 'gm1', name: 'Robb', isGM: true, active: true}, PLAYER2 = {id: 'p2', name: 'Quinn', isGM: false, active: true};
globalThis.game = {system: {id: 'dnd5e'}, user: {targets: new Set(), ...PLAYER}, users: Users.from([GM, PLAYER, PLAYER2]), i18n: {localize: k => k},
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
  ChatMessage: {modes: {public: {label: 'Public'}, gm: {label: 'GM'}, blind: {label: 'Blind'}, self: {label: 'Self'}, ic: {label: 'IC'}}}, DND5E: {damageTypes: {slashing: {label: 'Slashing'}, fire: {label: 'Fire'}}, healingTypes: {healing: {label: 'Healing'}}, abilities: {dex: {label: 'Dexterity'}, con: {label: 'Constitution'}}, conditionTypes: {}}, statusEffects: []};

const P = await import('../scripts/attack-panel.mjs');
const HS = await import('../scripts/action-history.mjs');
const reset = (me = PLAYER) => { HS.resetHistoryForTests(); HS.registerHistorySettings(); Object.assign(game.user, me); P.resetForTests(); hooks.clear(); store.clear(); P.registerAttackPanelSettings(); store.set('attackPanelRollChoice', 'attack'); FakeD20.fail = false; AttackDlg.calls = 0; DamageDlg.calls = 0; game.user.targets = new Set(); natural = 15; rolledDice = [15]; };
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

/* ---------- helpers for heal / save / damage activities (the call order of Activity#rollDamage) ---------- */
const spy = {use: 0, publish: []};
/** True when an object has a key named ac anywhere, or any number equal to `value` (a clock-independent leak check). */
const hasAc = (o, value) => (o && typeof o === 'object' ? Object.entries(o).some(([k, v]) => /^ac$/i.test(k) || hasAc(v, value)) : o === value);
function mkRollable(type, {rolls, critical, targets = [{name: 'Ally'}], extra = {}} = {}) {
  const actor = {id: 'a', name: 'Sera', statuses: new Set(), system: {}, items: new Map()};
  const item = {name: type === 'heal' ? 'Cure Wounds' : 'Fireball', img: 'icons/spell.webp', actor, system: {properties: new Set()}};
  const activity = {type, name: item.name, item, actor, img: 'systems/dnd5e/icons/svg/activity/heal.svg', getActionType: () => type, use() { spy.use++; },
    save: type === 'save' ? {dc: {value: 15}, ability: new Set(['dex'])} : undefined, damage: type === 'save' ? {onSave: 'half', parts: [1]} : {parts: [1]},
    async rollDamage(cfg = {}, dlg = {}, msg = {}) {
      const config = {...cfg, subject: activity, hookNames: ['damage', ''], critical: critical ?? (type === 'heal' ? {allow: false} : {allow: true}),
        rolls: rolls ?? [{parts: [type === 'heal' ? '2d8' : '8d6'], data: {}, options: {type: type === 'heal' ? 'healing' : 'fire', types: [type === 'heal' ? 'healing' : 'fire']}}]};
      const dialog = {options: {buildConfig: (p, c) => c}, ...dlg};
      const message = {data: {system: {targets}, ...(type === 'heal' ? {type: 'healing'} : {})}, ...msg};
      Hooks.call('dnd5e.preRollDamageV2', config, dialog, message);
      const out = await (dialog.configure === false ? Promise.resolve(config.rolls.map(r => FakeDamage.fromConfig(r, config))) : (dialog.applicationClass ?? DamageDlg).configure(config, dialog, message));
      activity.last = {config, dialog, message};
      if (out?.[0] && typeof out[0] === 'object') Hooks.callAll('dnd5e.rollDamageV2', out, {subject: activity});
      return out;
    }, ...extra};
  return activity;
}

/* ================= panel: heal ================= */
test('heal: the panel takes over, step 1 has the formula, bonus, roll mode and no critical; step 2 shows a big healing total and the targets; dnd5e posts', async () => {
  reset(); P.installAttackPanel(); spy.use = 0;
  const a = mkRollable('heal'); const p = a.rollDamage({event: {}}, {}, {}); await settle();
  const s = P.currentSession();
  assert.equal(s.kind, 'damage'); assert.equal(s.type, 'heal'); assert.equal(s.step, 'damage'); assert.equal(s.allowCritical, false);
  let html = P.__panel.html();
  assert.match(html, /2d8/); assert.match(html, /Roll healing/); assert.doesNotMatch(html, /Roll damage/);
  s.ui.fold = true; html = P.__panel.html();
  assert.match(html, /Situational Bonus/); assert.match(html, /name="rollMode"/); assert.doesNotMatch(html, /Critical Hit/);
  assert.match(html, /aria-label="Healing"/); assert.match(html, /Ally/); assert.match(html, /aria-label="History"/);
  s.form.damageSituational[0] = '1d4'; s.form.rollMode = 'gm';
  P.__panel.submitDamage(); const rolls = await p; await settle();
  assert.equal(a.last.message.rollMode, 'gm'); assert.deepEqual(rolls[0].parts, ['2d8', '@situational']);
  assert.equal(a.last.message.data.type, 'healing', 'the message type dnd5e chose is untouched');
  html = P.__panel.html();
  assert.equal(s.step, 'rolled'); assert.match(html, /HEALING ROLLED/); assert.match(html, /class="agp-big">7</); assert.match(html, /Ally/);
  assert.doesNotMatch(html, /DAMAGE ROLLED|Critical/);
  assert.equal(spy.use, 0, 'Activity#use is never called'); assert.equal(DamageDlg.calls, 0, "dnd5e's dialog never opened");
});
test('heal: a type choice is offered where dnd5e offers one', async () => {
  reset(); P.installAttackPanel();
  const a = mkRollable('heal', {rolls: [{parts: ['1d8'], data: {}, options: {type: 'healing', types: ['healing', 'temphp']}}]});
  CONFIG.DND5E.healingTypes.temphp = {label: 'Temporary Hit Points'};
  const p = a.rollDamage({}, {}, {}); await settle();
  assert.match(P.__panel.html(), /Temporary Hit Points/); P.__panel.cancel(); await p; delete CONFIG.DND5E.healingTypes.temphp;
});
test('heal: weapon options (riders, bonus dice, grip) never show; only the critical tick can', () => {
  assert.deepEqual(C.optionToggles('damage', {type: 'heal', allowCritical: true}).map(t => t.id), ['critical']);
  assert.deepEqual(C.optionToggles('damage', {type: 'save', allowCritical: false}).map(t => t.id), []);
  assert.deepEqual(C.optionToggles('damage', {type: 'attack', allowCritical: true}).map(t => t.id), ['critical']);
  assert.equal(C.registerOptionToggle({id: 'test-solo', label: 'x', step: 'damage', activities: ['save'], apply() {}}), true);
  assert.deepEqual(C.optionToggles('damage', {type: 'save', allowCritical: false}).map(t => t.id), ['test-solo']);
  assert.deepEqual(C.optionToggles('damage', {type: 'heal', allowCritical: false}).map(t => t.id), []);
  C.unregisterOptionToggle('test-solo');
});

/* ================= panel: save and damage ================= */
test('save spell: DC and ability header, critical tick only because dnd5e allows it, big damage total, per-part breakdown, targets', async () => {
  reset(); P.installAttackPanel();
  const a = mkRollable('save', {targets: [{name: 'Orc'}, {name: 'Goblin'}]}); const p = a.rollDamage({}, {}, {}); await settle();
  const s = P.currentSession(); assert.equal(s.type, 'save');
  let html = P.__panel.html();
  assert.match(html, /<small>Save DC<\/small><b>15<\/b><small>Dexterity · half on save<\/small>/); assert.match(html, /Orc/); assert.match(html, /Goblin/); assert.match(html, /Roll damage/);
  s.ui.fold = true; assert.match(P.__panel.html(), /Critical Hit/); assert.match(html, /8d6/);
  P.__panel.submitDamage(); await p; await settle();
  html = P.__panel.html();
  assert.match(html, /DAMAGE ROLLED/); assert.match(html, /class="agp-big">7</); assert.match(html, /<span class="t">Fire<\/span><span class="f">8d6/); assert.match(html, /<b>15<\/b>/); assert.match(html, /Orc/); assert.match(html, /Goblin/);
});
test('damage activity with critical not allowed: no tick; allowed: tick', async () => {
  reset(); P.installAttackPanel();
  let a = mkRollable('damage', {critical: {allow: false}}); let p = a.rollDamage({}, {}, {}); await settle();
  P.currentSession().ui.fold = true; assert.doesNotMatch(P.__panel.html(), /Critical Hit/); P.__panel.cancel(); await p;
  a = mkRollable('damage'); p = a.rollDamage({}, {}, {}); await settle();
  P.currentSession().ui.fold = true; assert.match(P.__panel.html(), /Critical Hit/); assert.doesNotMatch(P.__panel.html(), /Save DC/); P.__panel.cancel(); await p;
});
test('targets do not roll saves through the panel: no save action is added to the panel', () => {
  const src = readFileSync(new URL('../scripts/attack-panel.mjs', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(src, /rollSave|\.rollSavingThrow|#rollSave/);
});

/* ================= not taken over ================= */
test('left alone: nothing to roll, other activity types, configure false, another dialog class, panel off', () => {
  reset(); P.installAttackPanel();
  const run = (activity, dialog = {}, cfg = {}) => { const d = {applicationClass: DamageDlg, ...dialog}; Hooks.call('dnd5e.preRollDamageV2', {subject: activity, ...cfg}, d, {}); return d.applicationClass; };
  const rolls = [{parts: ['1d6'], options: {}}];
  assert.notEqual(run(mkRollable('heal'), {}, {rolls}), DamageDlg, 'heal with a formula is taken');
  assert.notEqual(run(mkRollable('save'), {}, {rolls}), DamageDlg);
  assert.notEqual(run(mkRollable('damage'), {}, {rolls}), DamageDlg);
  assert.equal(run(mkRollable('heal'), {}, {rolls: []}), DamageDlg, 'a heal with no formula (rolls: []) opens dnd5e\'s own');
  assert.equal(run(mkRollable('save'), {}, {}), DamageDlg, 'a save with no damage');
  for (const type of ['utility', 'cast', 'summon', 'enchant', 'forward', 'check', 'order', 'teleport', 'transform']) assert.equal(run(mkRollable(type), {}, {rolls}), DamageDlg, type);
  assert.equal(run(mkRollable('heal'), {configure: false}, {rolls}), DamageDlg);
  class Other {} assert.equal(run(mkRollable('heal'), {applicationClass: Other}, {rolls}), Other);
  store.set('attackPanelEnabled', false); assert.equal(run(mkRollable('heal'), {}, {rolls}), DamageDlg); store.set('attackPanelEnabled', true);
  assert.equal(run({type: 'heal', item: {}}, {}, {rolls}), DamageDlg, 'no rollDamage');
});
test('a heal set to skip the dialog (configure false) rolls through dnd5e untouched and opens no panel', async () => {
  reset(); P.installAttackPanel();
  const a = mkRollable('heal'); const out = await a.rollDamage({}, {configure: false}, {});
  assert.equal(P.currentSession(), null); assert.equal(out.length, 1); assert.equal(HS.allEntries().length, 0);
});
test('fail-soft: an error while preparing a heal falls back to dnd5e\'s dialog with one warning; Use dnd5e\'s dialogs hands the roll back', async () => {
  reset(); P.installAttackPanel(); warns.length = 0;
  const bad = mkRollable('heal');
  const keep = CONFIG.Dice.DamageRoll.fromConfig; CONFIG.Dice.DamageRoll.fromConfig = () => { throw Error('boom'); };
  const out = await bad.rollDamage({}, {}, {}); CONFIG.Dice.DamageRoll.fromConfig = keep;
  assert.deepEqual(out, ['dnd5e-damage-rolls']); assert.equal(DamageDlg.calls, 1); assert.equal(warns.length, 1); assert.equal(P.currentSession(), null);
  reset(); P.installAttackPanel();
  const a = mkRollable('save'); const p = a.rollDamage({}, {}, {}); await settle(); P.__panel.fallbackNow(); await settle();
  assert.equal(DamageDlg.calls, 1); assert.deepEqual(await p, ['dnd5e-damage-rolls']); assert.equal(HS.allEntries().length, 0);
});
test('fallback when the hooks or dnd5e\'s dialog class are missing: install fails soft once; the roll is left alone', () => {
  reset(); warns.length = 0; const keep = CONFIG.Dice.DamageRoll; CONFIG.Dice.DamageRoll = undefined;
  assert.equal(P.installAttackPanel(), false); assert.equal(hooks.size, 0); assert.equal(warns.length, 1); CONFIG.Dice.DamageRoll = keep;
  reset(); const keepHooks = globalThis.Hooks; globalThis.Hooks = undefined;
  assert.equal(P.installAttackPanel(), false); globalThis.Hooks = keepHooks;
  reset(); const keepDlg = dnd5e.applications.dice.DamageRollConfigurationDialog; delete dnd5e.applications.dice.DamageRollConfigurationDialog; P.installAttackPanel();
  const d = {}; Hooks.call('dnd5e.preRollDamageV2', {subject: mkRollable('heal'), rolls: [{parts: ['1d4']}]}, d, {}); assert.equal(d.applicationClass, undefined, 'no dnd5e dialog class to stand in for: left alone');
  dnd5e.applications.dice.DamageRollConfigurationDialog = keepDlg;
});
test('works from a macro or the chat card button: the card\'s targets are used', async () => {
  reset(); P.installAttackPanel();
  const a = mkRollable('heal', {targets: []}); const p = a.rollDamage({event: {}}, {}, {data: {system: {targets: [{name: 'Dorn'}]}}}); await settle();
  assert.match(P.__panel.html(), /aria-label="Healing"/); assert.match(P.__panel.html(), /Dorn/); P.__panel.cancel(); await p;
});

/* ================= history wiring ================= */
test('history: a heal is recorded once with the healing total, target names and no AC; kept in the setting', async () => {
  reset(); P.installAttackPanel(); HS.setHistoryPublisher(null);
  const a = mkRollable('heal'); const p = a.rollDamage({}, {}, {}); await settle(); P.__panel.submitDamage(); await p; await settle();
  const list = HS.allEntries(); assert.equal(list.length, 1);
  const e = list[0]; assert.equal(e.kind, 'heal'); assert.equal(e.item.name, 'Cure Wounds'); assert.equal(e.actor, 'Sera'); assert.deepEqual(e.targets.map(t => t.name), ['Ally']);
  assert.equal(e.effect.kind, 'healing'); assert.equal(e.effect.total, 7); assert.equal(e.by, 'p1');
  assert.doesNotMatch(JSON.stringify(e), /"ac"/i); assert.equal(store.get('actionHistory').length, 1);
});
test('history: a save spell keeps its save line; cancelling records nothing', async () => {
  reset(); P.installAttackPanel(); HS.setHistoryPublisher(null);
  let a = mkRollable('save'); let p = a.rollDamage({}, {}, {}); await settle(); P.__panel.cancel(); await p;
  assert.equal(HS.allEntries().length, 0);
  a = mkRollable('save'); p = a.rollDamage({}, {}, {}); await settle(); P.__panel.submitDamage(); await p; await settle();
  const e = HS.allEntries()[0]; assert.deepEqual(e.save, {dc: 15, abilities: ['Dexterity'], onSave: 'half'}); assert.equal(e.effect.kind, 'damage');
});
test('history: an attack card is created at the result and filled in when the damage is rolled (live update, one card)', async () => {
  reset(); P.installAttackPanel(); HS.setHistoryPublisher(null); rolledDice = [15];
  const activity = mkActivity(); const ctl = await rollAttack(activity); ctl.targets = [{name: 'Orc', ac: 10}];
  let seen = 0; HS.subscribeHistory(() => seen++);
  P.__panel.submitAttack(); await ctl.promise; await settle();
  assert.equal(HS.allEntries().length, 1); let e = HS.allEntries()[0];
  assert.equal(e.kind, 'attack'); assert.equal(e.attack.outcome, 'hit'); assert.deepEqual(e.targets, [{name: 'Orc', hit: true}]); assert.equal(e.effect, null);
  assert.deepEqual(e.attack.rolls[0].dice, [{v: 15, kept: true}]); assert.equal(e.attack.rolls[0].total, 19);
  P.__panel.startDamage(); await settle(); P.__panel.submitDamage(); await settle();
  assert.equal(HS.allEntries().length, 1, 'same card'); e = HS.allEntries()[0]; assert.equal(e.effect.total, 7); assert.ok(seen >= 2);
  assert.ok(!hasAc(e, 10));
});
test('history: a miss never carries or shows an AC', async () => {
  reset(); P.installAttackPanel(); HS.setHistoryPublisher(null); rolledDice = [3];
  const ctl = await rollAttack(mkActivity()); ctl.targets = [{name: 'Orc', ac: 18}];
  P.__panel.submitAttack(); await ctl.promise; await settle();
  const e = HS.allEntries()[0]; assert.equal(e.attack.outcome, 'miss'); assert.equal(e.targets[0].hit, false);
  // The AC (18) is looked for as a value or key, never as raw digits: ids and timestamps are clock-dependent and may contain "18".
  assert.ok(!hasAc(e, 18)); assert.doesNotMatch(H.entryHTML(e), /\bAC\b/); assert.match(H.entryHTML(e), /MISS/);
  P.__panel.cancel();
});
test('history: a history failure never stops the roll', async () => {
  reset(); P.installAttackPanel(); warns.length = 0; HS.setHistoryPublisher(null);
  const keep = game.settings.set; game.settings.set = () => { throw Error('storage full'); };
  const a = mkRollable('heal'); const p = a.rollDamage({}, {}, {}); await settle(); P.__panel.submitDamage();
  const rolls = await p; game.settings.set = keep;
  assert.equal(rolls.length, 1); assert.equal(P.currentSession().step, 'rolled');
});
test('the History button is a real labelled button and opens the history window', async () => {
  reset(); P.installAttackPanel();
  const a = mkRollable('heal'); const p = a.rollDamage({}, {}, {}); await settle();
  const html = P.__panel.html();
  assert.match(html, /<button type="button" class="ag-btn ag-btn--ghost ag-btn--icon" data-action="agp-history" aria-label="History" aria-expanded="false" data-tooltip="History"/);
  P.__panel.cancel(); await p;
  const w = await HS.openHistory(); assert.equal(w.rendered, true); await w.close();
});

/* ================= publication to the GM ================= */
test('player client sends each recorded action to the GM users only, without who/AC; a GM client never sends', async () => {
  reset(PLAYER); P.installAttackPanel(); const sent = []; HS.setHistoryPublisher((entry, gmIds) => sent.push({entry, gmIds}));
  const a = mkRollable('heal'); const p = a.rollDamage({}, {}, {}); await settle(); P.__panel.submitDamage(); await p; await settle();
  assert.equal(sent.length, 1); assert.deepEqual(sent[0].gmIds, ['gm1']); assert.equal(sent[0].entry.by, undefined); assert.equal(sent[0].entry.byName, undefined);
  assert.equal(sent[0].entry.effect.total, 7); assert.doesNotMatch(JSON.stringify(sent[0]), /"ac"/i);
  reset(GM); P.installAttackPanel(); sent.length = 0; HS.setHistoryPublisher((entry, gmIds) => sent.push({entry, gmIds}));
  const b = mkRollable('heal'); const q = b.rollDamage({}, {}, {}); await settle(); P.__panel.submitDamage(); await q; await settle();
  assert.equal(sent.length, 0, 'a GM keeps their own rolls locally');
  reset(PLAYER); game.users.forEach(u => { if (u.isGM) u.active = false; }); HS.setHistoryPublisher((entry, gmIds) => sent.push({entry, gmIds}));
  assert.equal(HS.recordAction({id: 'x', ts: 1, kind: 'heal', item: {name: 'a'}}), true); assert.equal(sent.length, 0, 'no GM connected: nothing is sent');
  game.users.forEach(u => { if (u.isGM) u.active = true; });
});
test('GM client keeps a received summary only with the switch on, takes the sender from the socket, and ignores other clients', () => {
  reset(GM); const msg = {type: 'history-entry', entry: {id: 'e1', ts: Date.now(), kind: 'attack', item: {name: 'Bow'}, by: 'gm1', byName: 'Forged', ac: 17,
    targets: [{name: 'Orc', hit: false, ac: 17}], attack: {outcome: 'miss', ac: 17, rolls: [{dice: [{v: 4, kept: true}], total: 9}]}}};
  assert.equal(HS.receiveRemote(msg, 'p1'), false, 'switch off: dropped'); assert.equal(HS.allEntries().length, 0);
  store.set('actionHistoryShowAll', true);
  assert.equal(HS.receiveRemote(msg, undefined), false, 'no sender from the socket: dropped');
  assert.equal(HS.receiveRemote(msg, 'nobody'), false);
  assert.equal(HS.receiveRemote(msg, 'gm1'), false, 'never from itself');
  assert.equal(HS.receiveRemote(msg, 'p1'), true);
  const e = HS.allEntries()[0]; assert.equal(e.by, 'p1'); assert.equal(e.byName, 'Pat'); assert.ok(!hasAc(e, 17));
  assert.equal(HS.entries().length, 1); store.set('actionHistoryShowAll', false); assert.equal(HS.entries().length, 0, 'switch off hides what was kept');
  reset(PLAYER); store.set('actionHistoryShowAll', true);
  assert.equal(HS.receiveRemote(msg, 'p2'), false, 'a player client never keeps another player\'s summary');
  assert.equal(HS.showAllEnabled(), false, 'the switch does nothing for a player');
});
test('main wires the socket: GM-only handler, recipients are the GM ids, no receipt; labels', () => {
  const main = readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  const options = readFileSync(new URL('../scripts/options.mjs', import.meta.url), 'utf8');
  assert.match(main, /msg\.type === 'history-entry'\) \{\s*if \(isGM\(\) && typeof senderId === 'string'(?: && requestLimiter\.allow\([^)]*\))?\) \{\s*receiveRemote\(msg, senderId\);/);
  assert.match(main, /emitTo\(\{type: 'history-entry', entry\}, gmIds\)/);
  assert.match(main, /registerHistorySettings\(\)/); assert.match(options, /Show everyone\\'s rolls to me/);
  assert.match(options, /'Use the Combat Rolls panel'/); assert.doesNotMatch(options, /Use the Attack and Damage panel/);
  assert.match(options, /SETTING\.ENABLED/);
});

/* ================= history core ================= */
const mk = (n, extra = {}) => ({id: `e${n}`, ts: 1000 + n, kind: 'attack', item: {name: `Item ${n}`}, ...extra});
test('ring buffer: capped at 25, newest first, update in place', () => {
  let list = []; for (let i = 0; i < 40; i++) list = H.pushEntry(list, mk(i));
  assert.equal(list.length, 25); assert.equal(list[0].id, 'e39'); assert.equal(list.at(-1).id, 'e15');
  const updated = H.pushEntry(list, mk(20, {effect: {kind: 'damage', total: 9, parts: []}}));
  assert.equal(updated.length, 25); assert.equal(updated.findIndex(e => e.id === 'e20'), list.findIndex(e => e.id === 'e20')); assert.equal(updated.find(e => e.id === 'e20').effect.total, 9);
  assert.equal(H.pushEntry(list, {id: 'bad'}), list, 'junk is ignored');
  assert.equal(H.HISTORY_MAX, 25);
});
test('stored data: malformed values are ignored, bad items skipped, sorted, capped, de-duplicated', () => {
  for (const bad of [undefined, null, 'x', 5, {}, true]) assert.deepEqual(H.parseStored(bad), []);
  const stored = [mk(1), null, 'x', {id: 'n', ts: 'x', kind: 'attack'}, {id: 'k', ts: 5, kind: 'nope'}, mk(3), mk(2), mk(3)];
  assert.deepEqual(H.parseStored(stored).map(e => e.id), ['e3', 'e2', 'e1']);
  assert.equal(H.parseStored(Array.from({length: 60}, (_, i) => mk(i))).length, 25);
});
test('normalizeEntry drops unknown fields and caps/cleans strings; images only from safe paths', () => {
  const e = H.normalizeEntry({...mk(1), ac: 15, secret: 'gm note', item: {name: 'N'.repeat(500), img: 'javascript:alert(1)', ac: 3}, targets: [{name: 'Orc', hit: false, ac: 12, token: 'Scene.x'}],
    attack: {outcome: 'zzz', ac: 12, rolls: [{dice: [{v: 3, kept: false}, {v: 'x'}], total: 7, ac: 1}]}});
  assert.equal(e.item.name.length, 80); assert.equal(e.item.img, ''); assert.equal(e.attack.outcome, 'unknown'); assert.deepEqual(e.attack.rolls[0].dice, [{v: 3, kept: false}]);
  assert.doesNotMatch(JSON.stringify(e), /"ac"|secret|token|Scene/);
  assert.equal(H.safeImg('data:image/png;base64,AAA'), ''); assert.equal(H.safeImg('modules/x/y.webp'), 'modules/x/y.webp'); assert.equal(H.safeImg('https://a.b/c.png'), 'https://a.b/c.png');
});
test('acceptRemote rules', () => {
  const base = {payload: mk(1, {by: 'evil'}), sender: {id: 'p1', name: 'Pat'}, self: {id: 'gm1'}, isGM: true, enabled: true};
  assert.equal(H.acceptRemote(base).by, 'p1'); assert.equal(H.acceptRemote(base).byName, 'Pat');
  for (const off of [{isGM: false}, {enabled: false}, {enabled: undefined}, {sender: null}, {sender: {id: 'gm1'}}, {payload: 'x'}, {payload: {id: 'x'}}]) assert.equal(H.acceptRemote({...base, ...off}), null);
  assert.equal(H.toPublic(mk(1, {by: 'p1', byName: 'Pat', ac: 15})).by, undefined);
  const mine = [mk(1, {by: 'p1'}), mk(2, {by: 'p2'}), mk(3)];
  assert.deepEqual(H.visibleEntries(mine, {userId: 'p1'}).map(e => e.id), ['e1', 'e3']); assert.equal(H.visibleEntries(mine, {userId: 'p1', showAll: true}).length, 3);
});
test('time label and clock title', () => {
  const now = 10_000_000;
  assert.equal(H.timeAgo(now - 5_000, now), 'Just now'); assert.equal(H.timeAgo(now - 120_000, now), '2 min ago'); assert.equal(H.timeAgo(now - 3 * 3600_000, now), '3 h ago');
  assert.equal(H.timeAgo(now - 2 * 86400_000, now), '2 d ago'); assert.equal(H.timeAgo(now + 5000, now), 'Just now');
  const html = H.entryHTML(H.normalizeEntry(mk(1, {ts: now - 120_000})), {now});
  assert.match(html, /<time class="agh-time" datetime="[^"]+" title="[^"]+">2 min ago<\/time>/);
});
test('cards: attack with reroll shows both rolls, outcome, targets, damage parts; heal card; save line; escaping; list semantics', () => {
  const e = H.normalizeEntry({id: 'a', ts: 1, kind: 'attack', by: 'p1', byName: '<b>Pat</b>', actor: '<i>Hero</i>', item: {name: '<img src=x onerror=1>', img: 'a.webp'},
    targets: [{name: '<script>', hit: true}, {name: 'Orc', hit: false}],
    attack: {outcome: 'crit', rolls: [{label: 'First roll', dice: [{v: 3, kept: true}], total: 8, kept: false}, {label: 'Reroll', dice: [{v: 20, kept: true}, {v: 4, kept: false}], total: 25, kept: true}]},
    effect: {kind: 'damage', total: 19, crit: true, parts: [{formula: '2d6 + 4', total: 11, type: 'Piercing'}, {formula: '1d6', total: 8, type: 'Fire'}]}});
  const html = H.entryHTML(e, {showWho: true});
  assert.match(html, /CRITICAL HIT/); assert.match(html, /First roll \(not kept\)/); assert.match(html, /Reroll \(kept\)/); assert.match(html, /Total 8/); assert.match(html, /Total 25/);
  assert.match(html, /<s>4<\/s><span class="ag-sr-only"> \(not kept\)/); assert.match(html, /&lt;script&gt;: Hit/); assert.match(html, /Orc: Miss/);
  assert.match(html, /Damage \(critical\)/); assert.match(html, />19</); assert.match(html, /2d6 \+ 4 Piercing = 11/); assert.match(html, /1d6 Fire = 8/);
  assert.doesNotMatch(html, /<script>|<img src=x|<b>Pat|<i>Hero/); assert.match(html, /&lt;b&gt;Pat&lt;\/b&gt;/);
  const heal = H.entryHTML(H.normalizeEntry({id: 'h', ts: 1, kind: 'heal', item: {name: 'Cure Wounds'}, targets: [{name: 'Dorn'}], effect: {kind: 'healing', total: 9, parts: [{formula: '2d8', total: 9, type: 'Healing'}]}}));
  assert.match(heal, /Healing: Dorn/); assert.match(heal, /fa-heart-pulse/); assert.doesNotMatch(heal, /MISS|HIT/);
  const save = H.entryHTML(H.normalizeEntry({id: 's', ts: 1, kind: 'save', item: {name: 'Fireball'}, save: {dc: 15, abilities: ['Dexterity'], onSave: 'half'}, targets: [{name: 'Orc'}, {name: 'Goblin'}], effect: {kind: 'damage', total: 28, parts: []}}));
  assert.match(save, /Save DC 15 Dexterity · Half damage on a save/); assert.match(save, /Targets: Orc, Goblin/);
  const list = H.listHTML([e]); assert.match(list, /^<ul class="agh-list" aria-label="Recent actions"><li /); assert.doesNotMatch(list, /aria-live/);
  assert.match(H.listHTML([]), /No actions yet/);
});

/* ================= activity helpers, Petrified, settings, window, structure ================= */
test('activityKind / rollableConfig / saveInfo / targetNames', () => {
  assert.equal(K.activityKind(mkRollable('heal')), 'heal'); assert.equal(K.activityKind({type: 'utility', item: {}, rollDamage() {}}), null); assert.equal(K.activityKind({type: 'heal', item: {}}), null);
  assert.equal(K.rollableConfig({subject: mkRollable('attack'), rolls: [{parts: []}]}), false, 'attack goes through its own path');
  assert.equal(K.rollableConfig({subject: mkRollable('heal'), rolls: [{parts: ['1d4']}]}), true); assert.equal(K.rollableConfig({subject: mkRollable('heal'), rolls: []}), false);
  assert.deepEqual(K.saveInfo(mkRollable('save'), x => x.toUpperCase()), {dc: 15, abilities: ['DEX'], onSave: 'half'}); assert.equal(K.saveInfo(mkRollable('heal')), null);
  assert.deepEqual(K.targetNames({data: {system: {targets: [{name: 'A', ac: 9}, {name: ''}, {}]}}}), ['A']); assert.deepEqual(K.targetNames({system: {targets: [{name: 'B'}]}}), ['B']); assert.deepEqual(K.targetNames(null), []);
});
test('Petrified: attack rolls against it have Advantage (one table row, applied, not a reminder)', () => {
  const row = TARGET_CONDITION_GRANTS.find(r => r.id === 'target.petrified');
  assert.deepEqual({mode: row.mode, scope: row.scope, statuses: row.statuses, label: row.label}, {mode: 'advantage', scope: 'all', statuses: ['petrified'], label: 'Petrified'});
  assert.ok(APPLIED_STATUSES.target.includes('petrified'));
});
test('settings: two new client settings, the panel keeps its eight; the keys did not change', () => {
  reset(); const names = []; const reg = game.settings.register; game.settings.register = (ns, k, o) => { names.push([k, o.scope, o.config]); reg(ns, k, o); };
  HS.registerHistorySettings(); game.settings.register = reg;
  assert.deepEqual(names, [['actionHistory', 'client', false], ['actionHistoryShowAll', 'client', false]]);
  assert.equal(store.get('actionHistoryShowAll'), false); assert.deepEqual(store.get('actionHistory'), []);
  assert.equal(C.SETTING.ENABLED, 'attackPanelEnabled');
});
test('history window: read-only list, labelled Clear history, scroll and focus survive a re-render', async () => {
  reset(); HS.setHistoryPublisher(null);
  assert.equal(HS.recordAction(mk(1, {kind: 'heal'})), true);
  const html = HS.historyHTML();
  assert.match(html, /data-action="agh-clear"[^>]*>Clear history<\/button>/); assert.match(html, /class="agh-scroll"/); assert.match(html, /1 of 25 kept/); assert.doesNotMatch(html, /<input|<textarea|<select/);
  const w = await HS.openHistory(); const scroll = {scrollTop: 123}; const nextScroll = {scrollTop: 0};
  let first = true, focused = null; const btn = {disabled: false, focus: () => { focused = 'clear'; }};
  const content = {contains: () => true, set innerHTML(v) { this.html = v; first = false; }, querySelector: sel => (sel === '.agh-scroll' ? (first ? scroll : nextScroll) : sel.includes('agh-clear') ? btn : null), querySelectorAll: () => [], addEventListener() {}};
  globalThis.document = {activeElement: {id: '', tagName: 'BUTTON', attributes: [{name: 'data-action', value: 'agh-clear'}], getAttribute: () => null}};
  w._replaceHTML(HS.historyHTML(), content); delete globalThis.document;
  assert.equal(nextScroll.scrollTop, 123, 'scroll kept'); assert.equal(focused, 'clear', 'focus kept'); await w.close();
});
test('clear history empties the list and persists', async () => {
  reset(); HS.setHistoryPublisher(null); HS.recordAction(mk(1)); HS.recordAction(mk(2)); assert.equal(HS.allEntries().length, 2);
  await HS.clearHistory(); assert.equal(HS.allEntries().length, 0); assert.deepEqual(store.get('actionHistory'), []);
  assert.match(HS.historyHTML(), /data-action="agh-clear"[^>]* disabled/);
});
test('malformed stored history in the setting renders as an empty list', () => {
  reset(); store.set('actionHistory', {broken: true}); assert.deepEqual(HS.allEntries(), []);
  reset(); store.set('actionHistory', [mk(1), 7, {id: 'x'}]); assert.equal(HS.allEntries().length, 1);
});
test('structure: version strings, docs, kit classes, no status words, tokens-only css, no AC in the history', () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(JSON.parse(read('../module.json')).version, MODULE_VERSION); assert.match(JSON.parse(read('../module.json')).download, new RegExp(String.raw`ashen-gate-combat-rolls-v${MODULE_VERSION_RE}\/ashen-gate-combat-rolls\.zip$`));
  assert.match(read('../scripts/constants.mjs'), new RegExp(String.raw`VERSION = '${MODULE_VERSION_RE}'`)); assert.match(read('../CHANGELOG.md'), new RegExp(String.raw`^## ${MODULE_VERSION_RE}`));
  const readme = read('../README.md');
  for (const w of ['Healing, save spells and damage-only activities', 'dnd5e.preRollDamageV2', 'HealActivity#rollDamage', 'actionHistory', 'actionHistoryShowAll', 'recipients', 'Petrified', '`activities`']) assert.ok(readme.includes(w), w);
  const main = read('../scripts/help.mjs'); assert.match(main, /Healing \(a Heal activity/); assert.match(main, /<em>History<\/em> button \(clock\) in the panel header/);
  for (const f of ['action-history.mjs', 'action-history-core.mjs', 'activity-kinds-core.mjs']) assert.doesNotMatch(strip(read(`../scripts/${f}`)), /\b(Alpha|Beta|Preview)\b/, f);
  assert.doesNotMatch(strip(read('../scripts/action-history-core.mjs')), /\.ac\b|\bac:/, 'the history core never reads or writes an AC');
  assert.doesNotMatch(read('../styles/combat-rolls.css').split('0.42.0 healing, save spells')[1], /#[0-9a-f]{3,6}\b|\d+px/i);
});
