// 0.5.2 The Situational Bonus boxes (attack, result and damage faces), pending rolls and the close question, Reopen last roll, bracketed averages and the roll history entries.
// Mocked Foundry and a mocked dnd5e rolling pipeline: these prove our logic and wiring, NOT the live window, focus or dnd5e's own dialogs.
// BasicRoll.buildConfigure): these prove our logic and wiring, NOT dnd5e's real behaviour, the live window or the socket between two real clients.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as H from '../scripts/action-history-core.mjs';
import * as K from '../scripts/activity-kinds-core.mjs';
import * as C from '../scripts/attack-panel-core.mjs';
import * as G from '../scripts/roll-grants-core.mjs';
import {TARGET_CONDITION_GRANTS, APPLIED_STATUSES} from '../scripts/roll-grants-table.mjs';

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

import * as PC from '../scripts/pending-core.mjs';
import * as S from '../scripts/surface-core.mjs';
import * as CR from '../scripts/closed-roll.mjs';
import {DOCK_ENTRIES} from '../scripts/dock-entries.mjs';

const html = () => P.__panel.html();
const click = async (a, el = null) => { await P.__panel.action(a, el); await settle(); };
const asked = []; let answer = false;
foundry.applications.api.DialogV2 = {wait: async o => { asked.push(o); return answer; }};
const fresh = () => { reset(); P.installAttackPanel(); asked.length = 0; answer = false; HS.resetHistoryForTests(); HS.registerHistorySettings(); };
/** Wraps rollDamage so a test can read the rolls the panel made. */
function spyDamage(a) { const orig = a.rollDamage; a.out = null; a.rollDamage = async (...x) => { a.out = await orig(...x); return a.out; }; return a; }
const withTarget = (ctl, ac) => { ctl.targets = [{name: 'Orc', ac, token: 'Token.Orc', actor: 'Actor.Orc'}]; };
/** A stand-in for the panel's content element that remembers the listeners the panel binds. */
function fakeContent() {
  const form = {listeners: {}, addEventListener(n, f) { this.listeners[n] = f; }};
  const c = {listeners: {}, dataset: {}, innerHTML: '', addEventListener(n, f) { this.listeners[n] = f; }, contains: () => false, querySelector: sel => (sel === '[data-agp-form]' ? form : null), querySelectorAll: () => []};
  return {c, form};
}
const hasBonus = rolls => rolls.some(r => r.parts.includes('@situational'));

/* ================= (1) the Situational Bonus is always in view ================= */
test('attack face: Attack roll and Damage boxes sit outside the collapsed fold, labelled, with a placeholder', async () => {
  fresh(); const ctl = await rollAttack(mkActivity()); const s = P.currentSession();
  assert.equal(s.ui.fold, false);
  const h = html();
  assert.match(h, /<legend>Situational Bonus<\/legend>/);
  assert.match(h, /<label class="ag-field">Attack roll<input type="text" name="situational"[^>]*placeholder="\+1d4 or \+2"/);
  assert.match(h, /<label class="ag-field">Damage<input type="text" name="roll\.0\.situational"[^>]*placeholder="\+1d4 or \+2"/);
  assert.doesNotMatch(h, /agp-fold-in/, 'the fold is closed and the boxes are still there');
  s.ui.fold = true; const open = html();
  assert.equal((open.match(/name="situational"/g) ?? []).length, 1, 'one attack box, not a copy in the fold');
  assert.equal((open.match(/name="roll\.0\.situational"/g) ?? []).length, 1);
  P.__panel.cancel(); await ctl.promise;
});
test('an attack with no damage has one box, for the attack roll', async () => {
  fresh(); const a = mkActivity({damage: {parts: []}}); const ctl = await rollAttack(a);
  const h = html(); assert.match(h, /name="situational"/); assert.doesNotMatch(h, /roll\.0\.situational/); assert.doesNotMatch(h, /<legend>Situational/);
  P.__panel.cancel(); await ctl.promise;
});
test('Roll attack and damage: the Damage bonus typed on the attack face reaches the damage that rolls by itself, and the Attack bonus the d20', async () => {
  fresh(); store.set('attackPanelRollChoice', 'both');
  const a = spyDamage(mkActivity()); const ctl = await rollAttack(a); withTarget(ctl, 10); const s = P.currentSession();
  const { c, form } = fakeContent();
  P.__panel.swapContent(c, html());
  form.listeners.input({target: {name: 'situational', value: '+2', dataset: {}}});
  form.listeners.input({target: {name: 'roll.0.situational', value: '+1d4', dataset: {}}});
  assert.equal(s.form.situational, '+2'); assert.equal(s.form.damageSituational[0], '+1d4');
  assert.match(html(), /name="roll\.0\.situational" value="\+1d4"/, 'a re-render keeps what was typed');
  await click('agp-roll-both'); const attackRolls = await ctl.promise; await settle();
  assert.equal(attackRolls[0].data.situational, '+2'); assert.ok(attackRolls[0].parts.includes('@situational'));
  assert.equal(s.step, 'rolled');
  assert.ok(hasBonus(a.out), 'the damage that rolled without a damage step carries @situational');
  assert.equal(a.out[0].data.situational, '+1d4');
  P.__panel.cancel();
});
test('nothing typed: no @situational part (unchanged)', async () => {
  fresh(); store.set('attackPanelRollChoice', 'both');
  const a = spyDamage(mkActivity()); const ctl = await rollAttack(a); withTarget(ctl, 10);
  await click('agp-roll-both'); const rolls = await ctl.promise; await settle();
  assert.ok(!hasBonus(rolls)); assert.ok(!hasBonus(a.out)); P.__panel.cancel();
});
test('attack only, then Roll damage and Roll damage as a critical hit: the result face has the Damage box and both buttons apply it', async () => {
  for (const button of ['agp-continue', 'agp-continue-crit']) {
    fresh(); store.set('attackPanelRollChoice', 'attack');
    const a = spyDamage(mkActivity()); const ctl = await rollAttack(a); await click('agp-roll-attack'); await ctl.promise; await settle();
    const s = P.currentSession(); assert.equal(s.step, 'result');
    const h = html(); assert.match(h, /Situational Bonus \(damage\)<input type="text" name="roll\.0\.situational"/); assert.doesNotMatch(h, /name="situational"/);
    s.form.damageSituational[0] = '+3';
    await click(button); await settle();
    assert.ok(hasBonus(a.out), button); assert.equal(a.out[0].data.situational, '+3'); assert.equal(a.out[0].isCritical, button === 'agp-continue-crit');
    P.__panel.cancel();
  }
});
test('a miss then Roll damage anyway still has the box', async () => {
  fresh(); store.set('attackPanelRollChoice', 'attack');
  const a = spyDamage(mkActivity()); const ctl = await rollAttack(a); withTarget(ctl, 30); await click('agp-roll-attack'); await ctl.promise; await settle();
  const s = P.currentSession(); assert.equal(s.attack.hit.overall, 'miss'); assert.match(html(), /name="roll\.0\.situational"/);
  s.form.damageSituational[0] = '+2'; await click('agp-continue'); assert.equal(a.out[0].data.situational, '+2'); P.__panel.cancel();
});
test('the typed Damage bonus survives Back from the damage step and is not lost when the damage step opens', async () => {
  fresh(); store.set('attackPanelRollChoice', 'attack');
  const a = mkActivity(); const ctl = await rollAttack(a); await click('agp-roll-attack'); await ctl.promise; await settle();
  const s = P.currentSession(); s.form.damageSituational[0] = '+1d4';
  // a choice makes the damage step wait for the player: simulate the step directly
  s.autoDamage = false; P.__panel.startDamage(); await settle();
  assert.equal(s.step, 'damage'); assert.match(html(), /name="roll\.0\.situational" value="\+1d4"/);
  P.__panel.backToResult(); await settle(); assert.equal(s.form.damageSituational[0], '+1d4'); P.__panel.cancel();
});
for (const type of ['heal', 'save', 'damage']) {
  test(`${type}: the damage face shows one bonus box outside the fold and it is applied`, async () => {
    fresh(); const a = mkRollable(type); const p = a.rollDamage({}, {}, {}); await settle();
    const s = P.currentSession(); assert.equal(s.ui.fold, false);
    assert.match(html(), /<label class="ag-field">Situational Bonus<input type="text" name="roll\.0\.situational"[^>]*placeholder="\+1d4 or \+2"/); assert.doesNotMatch(html(), /agp-fold-in/);
    s.ui.fold = true; assert.equal((html().match(/name="roll\.0\.situational"/g) ?? []).length, 1, 'no second copy in the fold');
    s.form.damageSituational[0] = '1d4'; P.__panel.submitDamage(); const rolls = await p; await settle();
    assert.equal(rolls[0].data.situational, '1d4'); assert.ok(rolls[0].parts.includes('@situational'));
  });
}
test('save spell cast then Roll damage: the damage face that opens has the box', async () => {
  fresh(); const a = mkRollable('save'); const p = a.rollDamage({isCritical: false}, {}, {}); await settle();
  assert.match(html(), /name="roll\.0\.situational"/); P.__panel.cancel(); await p;
});
test('two damage parts: the first box is outside the fold with its type, later parts stay in the fold', async () => {
  fresh(); const a = mkRollable('damage', {rolls: [{parts: ['1d8'], data: {}, options: {type: 'fire'}}, {parts: ['1d6'], data: {}, options: {type: 'slashing'}}]});
  const p = a.rollDamage({}, {}, {}); await settle(); const s = P.currentSession();
  assert.match(html(), /Situational Bonus \(Fire\)<input type="text" name="roll\.0\.situational"/); assert.doesNotMatch(html(), /roll\.1\.situational/);
  s.ui.fold = true; assert.match(html(), /Situational Bonus \(Slashing\)<input type="text" name="roll\.1\.situational"/);
  s.form.damageSituational[1] = '+1'; P.__panel.submitDamage(); const rolls = await p; assert.equal(rolls[1].data.situational, '+1'); assert.ok(!rolls[0].parts.includes('@situational'));
});
test('the bonus is kept for this roll only: it is not saved, and the next roll starts empty', async () => {
  fresh(); store.set('attackPanelRollChoice', 'attack');
  let ctl = await rollAttack(mkActivity()); P.currentSession().form.situational = '+9'; P.currentSession().form.damageSituational[0] = '+9';
  assert.ok(![...store.values()].some(v => JSON.stringify(v ?? '').includes('+9')), 'no setting holds it');
  P.__panel.cancel(); await ctl.promise;
  ctl = await rollAttack(mkActivity()); assert.equal(P.currentSession().form.situational, ''); assert.deepEqual(P.currentSession().form.damageSituational, {}); assert.doesNotMatch(html(), /\+9/);
  P.__panel.cancel(); await ctl.promise;
});

/* ================= (2) pending rolls ================= */
test('pendingReasons: each pending case and the cases that are not pending', () => {
  const r = f => PC.pendingReasons({kind: 'attack', hasDamage: true, overall: 'hit', ...f});
  assert.deepEqual(r({step: 'result'}), ['hit']);
  assert.deepEqual(r({step: 'result', overall: 'unknown'}), ['hit'], 'AC not known counts: the panel offers Roll damage');
  assert.deepEqual(r({step: 'result', overall: 'mixed'}), ['hit']);
  assert.deepEqual(r({step: 'result', overall: 'miss'}), [], 'a miss has nothing to roll');
  assert.deepEqual(r({step: 'result', hasDamage: false}), []);
  assert.deepEqual(r({step: 'damage'}), ['damage']);
  assert.deepEqual(r({kind: 'damage', step: 'damage', overall: 'unknown'}), ['damage']);
  assert.deepEqual(r({kind: 'cast', step: 'done', canRollDamage: true}), ['save']);
  assert.deepEqual(r({kind: 'cast', step: 'done', canRollDamage: false}), []);
  assert.deepEqual(r({kind: 'cast', step: 'cast'}), [], 'the Cast step is a choice, not a roll');
  assert.deepEqual(r({step: 'rolled', damageRolled: true}), []);
  assert.deepEqual(r({step: 'rolling'}), []);
  assert.deepEqual(r({step: 'result', overall: 'miss', rerollOpen: true}), ['reroll']);
  assert.deepEqual(r({step: 'rolled', damageRolled: true, effectsOpen: true}), ['effects']);
  assert.deepEqual(r({step: 'result', rerollOpen: true, effectsOpen: true}), ['hit', 'reroll', 'effects']);
  assert.deepEqual(PC.pendingReasons(null), []); assert.deepEqual(PC.pendingReasons({kind: 'multi', step: 'result'}), []);
});
test('the close question words: damage, healing, reroll, effects; Keep is first', () => {
  assert.deepEqual(PC.closeCopy(['hit']), {title: 'Close without rolling damage?', body: PC.closeCopy(['hit']).body, keep: 'Keep rolling', close: 'Close without rolling'});
  assert.match(PC.closeCopy(['hit']).body, /Reopen last roll/);
  assert.equal(PC.closeCopy(['damage'], {healing: true}).title, 'Close without rolling healing?');
  assert.equal(PC.closeCopy(['reroll']).title, 'Close without rerolling?');
  assert.equal(PC.closeCopy(['effects']).keep, 'Keep open');
});
test('Close on an attack that hit: asks, Keep rolling leaves everything as it was, nothing is discarded', async () => {
  fresh(); store.set('attackPanelRollChoice', 'attack');
  const ctl = await rollAttack(mkActivity()); await click('agp-roll-attack'); await ctl.promise; await settle();
  const s = P.currentSession(); assert.equal(s.step, 'result'); s.form.damageSituational[0] = '+1';
  answer = false; const closed = await P.requestClose(s); await settle();
  assert.equal(closed, false); assert.equal(P.currentSession(), s); assert.equal(asked.length, 1);
  const o = asked[0]; assert.equal(o.window.title, 'Close without rolling damage?');
  assert.deepEqual(o.buttons.map(b => [b.label, b.default === true]), [['Keep rolling', true], ['Close without rolling', false]]);
  assert.ok(o.classes.includes('ag-dialog--danger'), 'the second button is the danger one'); assert.equal(o.modal, true);
  assert.equal(P.__panel.window()?.rendered, true, 'the window is still open'); assert.equal(s.form.damageSituational[0], '+1');
  assert.equal(CR.reopenInfo().available, false, 'nothing was closed');
  P.__panel.cancel();
});
test('Close without rolling closes, and the roll can be reopened at Result with Roll damage and the bonus kept', async () => {
  fresh(); store.set('attackPanelRollChoice', 'attack');
  const a = spyDamage(mkActivity()); const ctl = await rollAttack(a); await click('agp-roll-attack'); await ctl.promise; await settle();
  const s = P.currentSession(); s.form.damageSituational[0] = '+2';
  answer = true; assert.equal(await P.requestClose(s), true); await settle();
  assert.equal(P.currentSession(), null); assert.equal(P.__panel.window(), null);
  const info = CR.reopenInfo(); assert.equal(info.available, true); assert.equal(info.pending, true); assert.match(info.label, /Longsword: damage not rolled yet/);
  assert.equal(await CR.reopenLast(), true); await settle();
  assert.equal(P.currentSession(), s); assert.equal(s.step, 'result'); assert.match(html(), /data-action="agp-continue"[^>]*>Roll damage</); assert.equal(CR.reopenInfo().available, false);
  await click('agp-continue'); await settle(); assert.equal(a.out[0].data.situational, '+2'); assert.equal(s.step, 'rolled');
  P.__panel.cancel();
});
test('Done from the menu asks too; Esc asks; the window X asks; one question at a time', async () => {
  fresh(); store.set('attackPanelRollChoice', 'attack');
  const ctl = await rollAttack(mkActivity()); await click('agp-roll-attack'); await ctl.promise; await settle(); const s = P.currentSession();
  await click('agp-done'); assert.equal(asked.length, 1); assert.equal(P.currentSession(), s);
  const { c } = fakeContent(); P.__panel.swapContent(c, html());
  let prevented = 0; await c.listeners.keydown({key: 'Escape', defaultPrevented: false, preventDefault() { prevented++; }}); await settle();
  assert.equal(prevented, 1); assert.equal(asked.length, 2); assert.equal(P.currentSession(), s, 'Esc did not discard');
  await P.__panel.window().close(); await settle(); assert.equal(asked.length, 3); assert.equal(P.currentSession(), s); assert.equal(P.__panel.window().rendered, true, 'the X kept the window');
  // two closes at once share one question
  let release; foundry.applications.api.DialogV2.wait = o => { asked.push(o); return new Promise(r => { release = r; }); };
  const one = P.requestClose(s), two = P.requestClose(s); release(false); await Promise.all([one, two]); assert.equal(asked.length, 4);
  foundry.applications.api.DialogV2.wait = async o => { asked.push(o); return answer; };
  answer = true; await P.__panel.window().close(); await settle(); assert.equal(P.currentSession(), null, 'confirmed X closes');
  assert.equal(CR.reopenInfo().available, true);
});
test('the close timer never closes a roll with something pending', async t => {
  fresh(); store.set('attackPanelRollChoice', 'attack'); rolledDice = [15];
  const ins = {id: 'a', name: 'A', statuses: new Set(), system: {attributes: {inspiration: true}}, items: new Map(), isOwner: true, update: async () => {}};
  const a = mkActivity({actor: ins}); const ctl = await rollAttack(a); withTarget(ctl, 30); await click('agp-roll-attack'); await ctl.promise; await settle();
  t.mock.timers.enable({apis: ['setTimeout']});
  const s = P.currentSession(); assert.equal(s.attack.hit.overall, 'miss'); assert.deepEqual(PC.pendingReasons(P.pendingFacts(s)), [], 'a miss alone is finished');
  P.__panel.syncCloser(); assert.equal(P.__panel.closer.armed, true, 'a finished miss closes by itself');
  P.__panel.closer.stop(); s.ui.ask = true;
  assert.deepEqual(P.pendingOf(s), ['reroll'], 'the open reroll bar is pending');
  P.__panel.syncCloser(); assert.equal(P.__panel.closer.armed, false, 'the timer is not armed for a pending roll');
  P.__panel.closer.onClose(); assert.equal(P.currentSession(), s, 'even if it fired');
  t.mock.timers.tick(60000); assert.equal(P.currentSession(), s); assert.doesNotMatch(html(), /Closes in/);
  s.ui.ask = false; P.__panel.syncCloser(); assert.equal(P.__panel.closer.armed, true); t.mock.timers.tick(5000); assert.equal(P.currentSession(), null, 'closes once nothing is pending');
  assert.equal(CR.reopenInfo().pending, false); assert.equal(CR.reopenInfo().available, true, 'a finished roll can be reopened to show its result');
});
test('a finished roll closes without a question; reopening shows the result and stays open', async () => {
  fresh(); store.set('attackPanelRollChoice', 'both');
  const ctl = await rollAttack(mkActivity()); withTarget(ctl, 10); await click('agp-roll-both'); await ctl.promise; await settle(); const s = P.currentSession();
  assert.equal(s.step, 'rolled'); assert.equal(await P.requestClose(s, {via: 'done'}), true); assert.equal(asked.length, 0); assert.equal(P.currentSession(), null);
  assert.equal(CR.reopenInfo().pending, false); assert.equal(await CR.reopenLast(), true); await settle();
  assert.equal(P.currentSession(), s); assert.match(html(), /class="agp-big">19</); assert.equal(P.__panel.closer.kept, true); assert.match(html(), /Stays open until you close it/);
  P.__panel.cancel();
});
test('Reopen does not replace a roll that is open now', async () => {
  fresh(); store.set('attackPanelRollChoice', 'attack');
  let ctl = await rollAttack(mkActivity()); await click('agp-roll-attack'); await ctl.promise; await settle(); const first = P.currentSession();
  answer = true; await P.requestClose(first); await settle();
  const ctl2 = await rollAttack(mkActivity()); const second = P.currentSession();
  assert.equal(await CR.reopenLast(), false); assert.equal(P.currentSession(), second); assert.equal(CR.reopenInfo().available, true, 'still kept');
  P.__panel.cancel(); await ctl2.promise;
});
test('a damage roll that was set up (healing) and closed comes back as a new damage step with the bonus', async () => {
  fresh(); const a = mkRollable('heal'); const p = a.rollDamage({}, {}, {}); await settle(); const s = P.currentSession();
  s.form.damageSituational[0] = '+4'; assert.deepEqual(P.pendingOf(s), ['damage']);
  answer = true; await P.requestClose(s); await settle(); assert.deepEqual(await p, [], "dnd5e's roll ended with no rolls");
  assert.equal(P.currentSession(), null); assert.equal(CR.reopenInfo().pending, true); assert.match(CR.reopenInfo().label, /healing not rolled yet/);
  delete a.last; /* the mock's own back-reference would make the test's clone loop */
  assert.equal(await CR.reopenLast(), true); await settle();
  const again = P.currentSession(); assert.notEqual(again, s); assert.equal(again.step, 'damage'); assert.match(html(), /name="roll\.0\.situational" value="\+4"/);
  P.__panel.submitDamage(); await settle(); assert.equal(again.step, 'rolled');
});
test('a save spell with its damage not rolled is pending (and one with no damage is not)', async () => {
  fresh(); const a = mkRollable('save');
  const s = {kind: 'cast', type: 'save', step: 'done', activity: a, item: a.item, actor: a.actor, ui: {menu: false, hist: false, ask: false}, form: {damageSituational: {}}, cast: {lines: []}, effects: [], grantNotes: [], hist: null};
  assert.deepEqual(P.pendingOf(s), ['save']);
  assert.deepEqual(P.pendingOf({...s, activity: {...a, damage: {parts: []}}}), []);
});
test('window menus: Reopen last roll in the panel menu and the History window, Roll history in the panel menu; the History button follows what is kept', async () => {
  fresh(); store.set('attackPanelRollChoice', 'attack');
  const ctl = await rollAttack(mkActivity()); await P.__panel.window().render();
  const ctrls = P.__panel.window().constructor.DEFAULT_OPTIONS.window.controls;
  assert.ok(ctrls.some(c => c.action === 'agpHistory' && c.label === 'Roll history')); const re = ctrls.find(c => c.action === 'agpReopen'); assert.equal(re.label, 'Reopen last roll');
  assert.equal(re.visible(), false, 'nothing closed yet');
  let h = HS.historyHTML(); assert.match(h, /data-action="agh-reopen"[^>]*disabled/); assert.match(h, /Nothing closed to reopen/);
  await click('agp-roll-attack'); await ctl.promise; await settle(); answer = true; await P.requestClose(P.currentSession()); await settle();
  h = HS.historyHTML(); assert.doesNotMatch(h, /data-action="agh-reopen"[^>]*disabled/); assert.match(h, /Longsword: damage not rolled yet/); assert.equal(re.visible(), true);
  const win = await HS.openHistory(); assert.ok(win.constructor.DEFAULT_OPTIONS.window.controls.some(c => c.action === 'aghReopen' && c.label === 'Reopen last roll'));
  assert.equal(typeof win.constructor.DEFAULT_OPTIONS.actions.aghReopen, 'function');
});
test('focus: Keep rolling puts focus back on the control that was used (the primary button when it is gone)', async () => {
  fresh(); store.set('attackPanelRollChoice', 'attack');
  const ctl = await rollAttack(mkActivity()); await click('agp-roll-attack'); await ctl.promise; await settle(); const s = P.currentSession();
  const focused = []; const primary = {disabled: false, focus: () => focused.push('primary')}, opener = {attributes: [{name: 'data-action', value: 'agp-cancel'}], tagName: 'BUTTON', getAttribute: () => 'agp-cancel', focus: () => focused.push('opener')};
  const content = {dataset: {}, listeners: {}, addEventListener() {}, contains: el => el === opener, querySelectorAll: () => [], querySelector: sel => (sel === '[data-agp-form]' ? {addEventListener() {}} : sel.includes('data-action="agp-cancel"') ? opener : sel.includes('data-agp-primary') ? primary : null)};
  P.__panel.swapContent(content, html()); focused.length = 0;
  globalThis.document = {activeElement: opener};
  answer = false; await P.requestClose(s); await new Promise(r => setTimeout(r, 120));
  delete globalThis.document;
  assert.ok(focused.length > 0 && focused[0] === 'opener', `focused ${focused.join(',')}`);
  P.__panel.cancel();
});
test('the 0.5.1 empty-panel fix still holds: a session with nothing to show closes the window, and a guarded close never keeps an empty panel', async () => {
  fresh(); const a = mkRollable('heal'); const p = a.rollDamage({}, {}, {}); await settle();
  P.__panel.cancel(); await p; assert.equal(P.currentSession(), null); assert.equal(P.__panel.html(), '');
  assert.equal(await P.requestClose(null), true); assert.equal(asked.length, 0);
});

/* ================= average healing ================= */
test('averageFormula: bracketed counts and sums, healing has no crit tile', () => {
  const avg = f => S.averageFormula(f);
  assert.deepEqual(avg('(1)d8 + 4'), {avg: 8.5, critAvg: 13}, 'the formula from the Channel Divinity screenshot');
  assert.deepEqual(avg('(1)d8+4'), {avg: 8.5, critAvg: 13});
  assert.deepEqual(avg('  (2+1)d6  '), {avg: 10.5, critAvg: 21});
  assert.deepEqual(avg('(2 * 2)d4 + 1'), {avg: 11, critAvg: 21});
  assert.deepEqual(avg('2d6 + (1)d4 + 3'), {avg: 12.5, critAvg: 22});
  assert.deepEqual(avg('(1)d8 + (2)d6 + 4'), {avg: 15.5, critAvg: 27}, 'a sum of several dice terms');
  assert.deepEqual(avg('1d8 + (3)'), {avg: 7.5, critAvg: 12});
  assert.deepEqual(avg('(1d8 + 4)'), {avg: 8.5, critAvg: 13});
  assert.deepEqual(avg('1d8 + (1d4 + 1)'), {avg: 8, critAvg: 15});
  assert.deepEqual(avg('1d(6) + 2'), {avg: 5.5, critAvg: 9});
  assert.deepEqual(avg('((1))d8'), {avg: 4.5, critAvg: 9});
  for (const bad of ['(@scale.x)d8 + 4', '@mod + 1d4', 'floor(1d4)', '1d8 * 2', '(1d4)d8', '2 * (1d8)', '- (1d4 + 1)']) assert.equal(avg(bad).avg, null, bad);
  assert.equal(S.toHitParts('1d20 + (1)d4 + 5').text, '+1d4 + 5');
});
test('averageReason: plain words for why', () => {
  assert.equal(S.averageReason('(1)d8 + 4'), '');
  assert.equal(S.averageReason('(@scale.x)d8 + 4'), '@scale.x has no value yet');
  assert.equal(S.averageReason('floor(1d4)'), 'the formula uses a function');
  assert.equal(S.averageReason('1d8 * 2'), 'the formula multiplies or divides');
  assert.equal(S.averageReason('(1d4)d8'), 'the formula has a bracket it cannot read');
  assert.equal(S.averageReason(''), 'there is no formula');
});
test('the Average healing tile for (1)d8 + 4 shows a number, no crit; an unreadable formula says why instead of a bare dash', () => {
  const ok = S.effectTiles({kind: 'heal', targets: [], damage: {avg: 8.5, critAvg: 13}}).find(t => t.id === 'damage');
  assert.deepEqual([ok.label, ok.value, ok.sub], ['Average healing', '8.5', '']);
  const bad = S.effectTiles({kind: 'heal', targets: [], damage: {avg: null, reason: '@scale.x has no value yet'}}).find(t => t.id === 'damage');
  assert.deepEqual([bad.value, bad.sub], ['-', 'Average not shown: @scale.x has no value yet']);
  const atk = S.attackTiles({toHit: {text: '+5', flat: 5, extra: 0}, mode: 0, targets: [], damage: {avg: null, reason: 'the formula uses a function'}}).find(t => t.id === 'damage');
  assert.equal(atk.sub, 'Average not shown: the formula uses a function');
});
test('a healing activity whose formula has a bracketed count shows Average healing in the panel; an unreadable one says why', async () => {
  fresh();
  let a = mkRollable('heal', {rolls: [{parts: ['(1)d8', '4'], data: {}, options: {type: 'healing', types: ['healing']}}]}); let p = a.rollDamage({}, {}, {}); await settle();
  assert.match(html(), /<small>Average healing<\/small><b>8\.5<\/b>/); P.__panel.cancel(); await p;
  a = mkRollable('heal', {rolls: [{parts: ['(@scale.x)d8'], data: {}, options: {type: 'healing', types: ['healing']}}]}); p = a.rollDamage({}, {}, {}); await settle();
  assert.match(html(), /<small>Average healing<\/small><b>-<\/b><small>Average not shown: @scale\.x has no value yet<\/small>/); P.__panel.cancel(); await p;
});

/* ================= roll history for players ================= */
test('the Dock entry carries the History window\'s own title, offered to players and the GM with no gating, and opens the History through the api', async () => {
  const e = DOCK_ENTRIES[0]; const windowTitle = readFileSync(new URL('../scripts/action-history.mjs', import.meta.url), 'utf8').match(/window: \{title: '([^']+)'/)[1]; assert.equal(e.label, windowTitle); assert.equal(e.audience, 'both'); assert.equal(e.gating, 'none'); assert.equal(e.id, 'combat-rolls');
});
test('a player sees only their own rolls; the GM sees only their own unless the show-everyone switch is on', () => {
  fresh(); Object.assign(game.user, PLAYER);
  HS.allEntries().push({id: 'm', by: 'p1', ts: 1, kind: 'attack', item: {name: 'Mine'}, targets: [], actor: 'A'}, {id: 'o', by: 'p2', ts: 2, kind: 'attack', item: {name: 'Theirs'}, targets: [], actor: 'B'});
  assert.deepEqual(HS.entries().map(x => x.id), ['m'], 'a player never sees another player');
  store.set('actionHistoryShowAll', true); assert.deepEqual(HS.entries().map(x => x.id), ['m'], 'a player cannot turn the switch on for themselves');
  Object.assign(game.user, GM); store.set('actionHistoryShowAll', false); assert.deepEqual(HS.entries().map(x => x.id), [], 'the GM, switch off: own only');
  store.set('actionHistoryShowAll', true); assert.deepEqual(HS.entries().map(x => x.id).sort(), ['m', 'o']);
  Object.assign(game.user, PLAYER); store.set('actionHistoryShowAll', false);
});
test('0.8.2 Esc closes only the open menu first, whichever element has focus; the second Esc takes the normal close path and asks', async () => {
  fresh(); store.set('attackPanelRollChoice', 'attack');
  const seen = []; globalThis.addEventListener = (type, fn, capture) => seen.push([type, fn, capture]); globalThis.removeEventListener = (type, fn) => { const i = seen.findIndex(x => x[1] === fn); if (i >= 0) seen.splice(i, 1); };
  try {
    const ctl = await rollAttack(mkActivity()); await click('agp-roll-attack'); await ctl.promise; await settle(); const s = P.currentSession();
    const { c } = fakeContent(); P.__panel.swapContent(c, html());
    assert.equal(seen.length, 1); assert.deepEqual([seen[0][0], seen[0][2]], ['keydown', true], 'one capture-phase key listener while the panel is open');
    const esc = () => { const ev = {key: 'Escape', defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }}; seen[0][1](ev); return ev; };
    await click('agp-menu'); assert.equal(s.ui.menu, true);
    const first = esc(); await settle();
    assert.equal(s.ui.menu, false, 'the menu closed'); assert.equal(first.stopped, true, "Foundry's own Esc handler never saw it");
    assert.equal(P.currentSession(), s); assert.equal(P.__panel.window().rendered, true, 'the panel is still open'); assert.equal(asked.length, 0, 'no close question yet');
    const second = esc(); assert.equal(second.stopped, false, 'with nothing open the key goes on to the normal close path');
    // the panel's own handler (focus inside) does the same, and its second Esc asks first because a roll is pending
    await click('agp-menu'); assert.equal(s.ui.menu, true);
    let stopped = 0; const key = () => c.listeners.keydown({key: 'Escape', defaultPrevented: false, preventDefault() {}, stopPropagation() { stopped++; }});
    await key(); await settle(); assert.equal(s.ui.menu, false); assert.equal(asked.length, 0); assert.equal(P.currentSession(), s);
    await key(); await settle(); assert.equal(asked.length, 1, 'the second Esc asks, it does not discard'); assert.equal(stopped, 2); assert.equal(P.currentSession(), s);
    P.__panel.cancel();
    assert.equal(seen.length, 0, 'the key listener is removed when the panel closes');
  } finally { delete globalThis.addEventListener; delete globalThis.removeEventListener; }
});
