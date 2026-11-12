// 0.9.0 Maneuver prompt for Fighters after a hit. Mocked Foundry and a mocked dnd5e rolling pipeline: these prove our logic and wiring, NOT the live window or dnd5e's own Item use.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as H from '../scripts/action-history-core.mjs';
import * as K from '../scripts/activity-kinds-core.mjs';
import * as C from '../scripts/attack-panel-core.mjs';
import * as G from '../scripts/roll-grants-core.mjs';
import * as M from '../scripts/maneuver-core.mjs';
import {TARGET_CONDITION_GRANTS, APPLIED_STATUSES} from '../scripts/roll-grants-table.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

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

/* ================= helpers ================= */
class Coll extends Map { [Symbol.iterator]() { return this.values(); } get contents() { return [...this.values()]; } }
const uses = {use: []};
/** A maneuver Item. `act` is its activity's activation type; `pool` the id of the Item it consumes uses from. */
function maneuver(id, name, {act = 'special', pool = 'pool', how = 'subtype', ret = {message: 'card'}, throws = false} = {}) {
  const item = {id, name, type: 'feat', flags: {}, system: {type: {value: 'class'}, identifier: '', activities: new Coll([[`${id}a`, {activation: {type: act}, consumption: {targets: pool ? [{type: 'itemUses', target: pool}] : []}}]])},
    async use(...args) { uses.use.push({id, args}); if (throws) throw Error('boom'); return ret; }};
  if (how === 'subtype') item.system.type.subtype = 'maneuver';
  if (how === 'identifier') item.system.identifier = `maneuver-${id}`;
  return item;
}
const poolItem = (left, max = 4) => ({id: 'pool', name: 'Superiority Dice', type: 'feat', system: {identifier: 'superiority-dice', uses: {max, spent: max - left, value: left}}});
const fighterClass = {id: 'cls', name: 'Fighter', type: 'class', system: {identifier: 'fighter'}};
const trip = () => maneuver('trip', 'Maneuver: Trip Attack'), parry = () => maneuver('parry', 'Maneuver: Parry', {act: 'reaction'}), riposte = () => maneuver('rip', 'Maneuver: Riposte', {act: 'reaction'}), menace = () => maneuver('men', 'Maneuver: Menacing Attack', {act: 'bonus'});
function mkActor(items, extra = {}) {
  return {id: 'fa', name: 'Brannoch', type: 'character', isOwner: true, statuses: new Set(), system: {}, items: new Coll(items.map(i => [i.id, i])), ...extra};
}
const battleMaster = (left = 3, extra = {}) => mkActor([fighterClass, poolItem(left), trip(), parry(), riposte()], extra);
/** An attack activity used by `actor`; the first attack is a hit (AC 10 against 19) unless `ac` says otherwise. */
function attackBy(actor, extra = {}) { const a = spyDamage(mkActivity(extra)); a.actor = actor; a.item.actor = actor; return a; }
async function attackAndHit(actor, {choice = 'attack', ac = 10} = {}) {
  store.set('attackPanelRollChoice', choice);
  const a = attackBy(actor); const ctl = await rollAttack(a); withTarget(ctl, ac);
  await click(choice === 'both' ? 'agp-roll-both' : 'agp-roll-attack'); await ctl.promise; await settle();
  return a;
}
const buttons = h => [...h.matchAll(/<button[^>]*data-action="agp-mv-use"[^>]*>/g)].map(m => m[0]);
const prompt = h => /Use a maneuver\?/.test(h);
const fresh2 = () => { fresh(); uses.use.length = 0; };

/* ================= detection ================= */
test('isManeuver follows the Character Hub rule order; a name alone counts only on a Fighter', () => {
  const feat = (id, name, x = {}) => ({id, name, type: 'feat', system: {type: {value: 'class'}, ...(x.system ?? {})}, flags: x.flags});
  const mo = feat('mo', 'Maneuver Options', {system: {identifier: 'maneuver-options'}});
  const actor = mkActor([fighterClass, mo]);
  actor.items.set('g', feat('g', 'Granted', {flags: {dnd5e: {advancementOrigin: 'mo.adv'}}}));
  assert.equal(M.isManeuver(feat('s', 'X', {system: {type: {value: 'class', subtype: 'maneuver'}}}), actor), true, 'subtype');
  assert.equal(M.isManeuver(actor.items.get('g'), actor), true, 'granted by maneuver-options');
  assert.equal(M.isManeuver(mo, actor), false, 'the parent is not a maneuver');
  assert.equal(M.isManeuver(feat('i', 'Y', {system: {identifier: 'maneuver-riposte'}}), actor), true, 'identifier prefix');
  assert.equal(M.isManeuver(feat('n', 'Maneuver: Named'), actor, true), true, 'name fallback on a Fighter');
  assert.equal(M.isManeuver(feat('n', 'Maneuver: Named'), actor, false), false, 'no name fallback otherwise');
  assert.equal(M.isManeuver({type: 'weapon', name: 'Maneuver: x', system: {identifier: 'maneuver-x'}}, actor, true), false, 'only feats');
  for (const bad of [null, undefined, {}, {type: 'feat', system: null}]) assert.doesNotThrow(() => M.isManeuver(bad, null));
});
test('activationTag: Reaction, Bonus Action, Action, else empty', () => {
  const tag = act => M.activationTag(maneuver('t', 't', {act}));
  assert.deepEqual(['reaction', 'bonus', 'action', 'special', '', 'minute'].map(tag), ['Reaction', 'Bonus Action', 'Action', '', '', '']);
  assert.equal(M.activationTag({system: {}}), ''); assert.equal(M.activationTag(null), '');
});
test('superiorityPool: the Item the maneuver consumes, else an Item called Superiority Dice; unknown is null, not zero', () => {
  const a = battleMaster(2); assert.deepEqual({...M.superiorityPool(a, [a.items.get('trip')]), item: undefined}, {item: undefined, left: 2, max: 4});
  const b = mkActor([fighterClass, poolItem(1), maneuver('x', 'Maneuver: X', {pool: ''})]); assert.equal(M.superiorityPool(b, [b.items.get('x')]).left, 1, 'found by name');
  const c = mkActor([fighterClass, maneuver('x', 'Maneuver: X', {pool: ''})]); assert.equal(M.superiorityPool(c, [c.items.get('x')]).left, null);
  assert.equal(M.diceLine({left: 3, max: 4}), '3 of 4 Superiority Dice left'); assert.equal(M.diceLine({left: null, max: null}), ''); assert.equal(M.diceLine({left: 1, max: null}), '1 Superiority Die left');
});

/* ================= eligibility ================= */
test('maneuverOffer: who is asked', () => {
  const ok = {actor: battleMaster(3), owner: true};
  const offer = M.maneuverOffer(ok);
  assert.deepEqual(offer.options.map(o => [o.name, o.tag]), [['Trip Attack', 'On hit']]); assert.deepEqual(offer.reactions, ['Parry', 'Riposte']);
  assert.equal(offer.left, 3); assert.equal(offer.disabled, false);
  assert.equal(M.maneuverOffer({...ok, actor: battleMaster(3, {type: 'npc'})}), null, 'an NPC never');
  assert.equal(M.maneuverOffer({...ok, owner: false}), null, 'only the owner');
  assert.equal(M.maneuverOffer({...ok, enabled: false}), null, 'setting off');
  assert.equal(M.maneuverOffer({...ok, snoozed: true}), null, 'muted this session');
  assert.equal(M.maneuverOffer({...ok, actor: mkActor([poolItem(3), trip()])}), null, 'not a Fighter');
  assert.equal(M.maneuverOffer({...ok, actor: mkActor([fighterClass, poolItem(3)])}), null, 'a Fighter with no maneuvers');
  assert.equal(M.maneuverOffer({...ok, actor: mkActor([fighterClass, poolItem(3), parry()])}), null, 'only reactions: nothing to offer on a hit');
  assert.equal(M.maneuverOffer({}), null); assert.equal(M.maneuverOffer({actor: {type: 'character', items: null}, owner: true}), null);
  const none = M.maneuverOffer({...ok, actor: battleMaster(0)}); assert.equal(none.disabled, true); assert.equal(none.reason, M.NO_DICE_REASON);
  const three = M.maneuverOffer({...ok, actor: mkActor([fighterClass, poolItem(3), menace(), trip()])}); assert.deepEqual(three.options.map(o => o.name), ['Menacing Attack', 'Trip Attack'], 'sorted by name');
});

/* ================= the panel ================= */
test('a hit by the owner of a Battle Master: the prompt shows after the attack, before the damage', async () => {
  fresh2(); const actor = battleMaster(3); const a = await attackAndHit(actor);
  const s = P.currentSession(); assert.equal(s.step, 'result'); assert.equal(a.out, null, 'no damage yet');
  const h = html(); assert.ok(prompt(h)); assert.match(h, /3 of 4 Superiority Dice left/);
  assert.equal(buttons(h).length, 1); assert.match(h, />Use Trip Attack <span class="agp-mv-tag">On hit<\/span><\/button>/);
  assert.match(h, /Parry and Riposte are Reactions, used on the enemy&#39;s turn\./); assert.doesNotMatch(h, /Use Parry|Use Riposte/);
  assert.match(h, /data-action="agp-mv-skip"[^>]*>No maneuver</);
  assert.match(h, /<h3 class="agp-mv-q" id="agp-mv-q">Use a maneuver\?<\/h3><p class="agp-mv-sub">Spend a Superiority Die on this hit, or skip\./); assert.match(h, /fa-circle-question/);
  assert.match(h, /<section class="agp-sec agp-mv is-new" role="group" aria-labelledby="agp-mv-q">/, 'a labelled group, highlighted on its first draw'); assert.match(h, /Don't ask again/);
  assert.ok(h.indexOf('Use a maneuver?') < h.indexOf('data-agp-primary'), 'inside the body, above the footer');
  assert.match(h, /data-action="agp-continue"[^>]*>Roll damage</, 'Roll damage is still the primary button');
  P.__panel.cancel();
});
test('a miss, an NPC, a non-owner, a non-Fighter: no prompt', async () => {
  fresh2(); await attackAndHit(battleMaster(3), {ac: 30}); assert.equal(P.currentSession().attack.hit.overall, 'miss'); assert.ok(!prompt(html()), 'miss'); P.__panel.cancel();
  fresh2(); await attackAndHit(battleMaster(3, {type: 'npc'})); assert.ok(!prompt(html()), 'npc'); P.__panel.cancel();
  fresh2(); await attackAndHit(battleMaster(3, {isOwner: false})); assert.ok(!prompt(html()), 'not the owner'); P.__panel.cancel();
  fresh2(); await attackAndHit(mkActor([poolItem(3), trip()])); assert.ok(!prompt(html()), 'not a Fighter'); P.__panel.cancel();
  fresh2(); await attackAndHit(mkActor([fighterClass, poolItem(3)])); assert.ok(!prompt(html()), 'no maneuvers'); P.__panel.cancel();
  fresh2(); const a = attackBy(mkActor([])); const ctl = await rollAttack(a); withTarget(ctl, 10); await click('agp-roll-attack'); await ctl.promise; await settle(); assert.ok(!prompt(html()), 'no items at all'); P.__panel.cancel();
});
test('no Superiority Dice left: the buttons are disabled and the reason is text, not hidden; No maneuver still works', async () => {
  fresh2(); await attackAndHit(battleMaster(0)); const h = html();
  assert.ok(prompt(h)); assert.match(h, /No Superiority Dice left\. They come back after a rest\./); assert.match(h, /0 of 4 Superiority Dice left/);
  assert.ok(buttons(h).every(b => /\sdisabled/.test(b)) && buttons(h).length === 1);
  assert.doesNotMatch(h.match(/<button[^>]*agp-mv-skip[^>]*>/)[0], /disabled/);
  await click('agp-mv-use', {dataset: {agpMv: 'trip'}}); assert.equal(uses.use.length, 0, 'a disabled maneuver cannot be used even by a stray call');
  P.__panel.cancel();
});
test('clicking a maneuver uses the Item through dnd5e (no dialog), once, and says so; the panel does not roll damage by itself after "attack only"', async () => {
  fresh2(); const actor = battleMaster(3); const a = await attackAndHit(actor);
  await click('agp-mv-use', {dataset: {agpMv: 'trip'}});
  assert.equal(uses.use.length, 1); assert.equal(uses.use[0].id, 'trip'); assert.deepEqual(uses.use[0].args, [{}, {configure: false}, {}]);
  const s = P.currentSession(); assert.equal(s.step, 'result'); assert.equal(a.out, null);
  const h = html(); assert.match(h, /Used Trip Attack\. It is posted to chat\./); assert.equal(buttons(h).length, 0);
  await click('agp-mv-use', {dataset: {agpMv: 'trip'}}); assert.equal(uses.use.length, 1, 'a second click does nothing');
  await click('agp-continue'); assert.ok(a.out, 'Roll damage then rolls as before');
  P.__panel.cancel();
});
test('Roll attack and damage: the damage waits for the choice when the prompt shows, then goes on after a used maneuver', async () => {
  fresh2(); const a = await attackAndHit(battleMaster(3), {choice: 'both'});
  assert.equal(P.currentSession().step, 'result', 'held'); assert.equal(a.out, null); assert.ok(prompt(html()));
  await click('agp-mv-use', {dataset: {agpMv: 'trip'}}); await settle();
  assert.equal(uses.use.length, 1); assert.ok(a.out, 'the damage rolled after the maneuver'); P.__panel.cancel();
});
test('Roll attack and damage: No maneuver continues to the damage; Roll damage skips the prompt without using anything', async () => {
  fresh2(); let a = await attackAndHit(battleMaster(3), {choice: 'both'});
  await click('agp-mv-skip'); await settle(); assert.ok(a.out, 'No maneuver continues'); assert.equal(uses.use.length, 0); P.__panel.cancel();
  fresh2(); a = await attackAndHit(battleMaster(3), {choice: 'both'});
  await click('agp-continue'); await settle(); assert.ok(a.out, 'Roll damage skips it'); assert.equal(uses.use.length, 0); assert.ok(!prompt(html()), 'gone'); P.__panel.cancel();
});
test('Roll attack and damage with no dice left: the damage goes on at once, as before (never slowed)', async () => {
  fresh2(); const a = await attackAndHit(battleMaster(0), {choice: 'both'}); assert.ok(a.out); assert.equal(uses.use.length, 0); P.__panel.cancel();
});
test('a Roll all remaining attacks run is never held (the sequence goes on by itself)', async () => {
  fresh2(); store.set('attackPanelRollChoice', 'both'); const s0 = {isRollAll: P.__panel.multi.isRollAll}; const orig = P.__panel.multi.isRollAll;
  const actor = battleMaster(3), a = attackBy(actor); const ctl = await rollAttack(a); withTarget(ctl, 10); const s = P.currentSession();
  s.multi = {}; P.__panel.multi.isRollAll = () => true; P.__panel.multi.finishAttack = () => true;
  await click('agp-roll-both'); await ctl.promise; await settle();
  assert.ok(a.out, 'damage rolled with no prompt in between'); assert.equal(s.mv?.state, 'open', 'the prompt exists for the hit but did not hold');
  P.__panel.multi.isRollAll = orig; P.__panel.cancel();
});
test('the setting off: no prompt and the chain goes straight to damage as before', async () => {
  fresh2(); store.set('attackPanelManeuverOffer', false); const a = await attackAndHit(battleMaster(3), {choice: 'both'});
  assert.ok(a.out, 'damage rolled'); assert.ok(!prompt(html())); P.__panel.cancel();
  fresh2(); assert.equal(store.get('attackPanelManeuverOffer'), true, 'default on'); assert.equal(P.maneuverSetting(), true);
  store.set('attackPanelManeuverOffer', false); assert.equal(P.maneuverSetting(), false);
});
test('Don\'t ask again lasts the Foundry session: it hides the prompt now and for the next attacks, is not saved, and resetForTests (a reload) clears it', async () => {
  fresh2(); const a = await attackAndHit(battleMaster(3), {choice: 'both'});
  await click('agp-mv-dontask', {checked: true}); await settle();
  assert.equal(P.maneuversSnoozedNow(), true); assert.ok(a.out, 'it continues like No maneuver'); assert.equal(uses.use.length, 0);
  assert.equal(store.get('attackPanelManeuverOffer'), true, 'the setting itself is untouched'); P.__panel.cancel();
  const b = await attackAndHit(battleMaster(3), {choice: 'both'}); assert.ok(b.out, 'next attack: no hold'); assert.ok(!prompt(html())); P.__panel.cancel();
  fresh2(); assert.equal(P.maneuversSnoozedNow(), false, 'a reload brings it back');
  const c = await attackAndHit(battleMaster(3)); assert.ok(prompt(html())); P.__panel.cancel(); assert.ok(c);
});
test('dnd5e does not use it (cancelled) or it throws: the prompt stays, says so, nothing else changes', async () => {
  fresh2(); let actor = mkActor([fighterClass, poolItem(3), maneuver('trip', 'Maneuver: Trip Attack', {ret: null}), parry()]); await attackAndHit(actor);
  await click('agp-mv-use', {dataset: {agpMv: 'trip'}}); let h = html(); assert.equal(uses.use.length, 1); assert.ok(prompt(h)); assert.match(h, /dnd5e did not use Trip Attack/); assert.equal(buttons(h).length, 1); P.__panel.cancel();
  fresh2(); actor = mkActor([fighterClass, poolItem(3), maneuver('trip', 'Maneuver: Trip Attack', {throws: true})]); await attackAndHit(actor);
  const before = warns.length; await click('agp-mv-use', {dataset: {agpMv: 'trip'}}); h = html(); assert.match(h, /Trip Attack could not be used\./); assert.ok(warns.length > before); assert.equal(P.currentSession().step, 'result'); P.__panel.cancel();
});
test('Esc/Close are unchanged: an open prompt is not a menu; the hit is already pending and asks first, Keep rolling leaves the prompt', async () => {
  fresh2(); await attackAndHit(battleMaster(3)); const s = P.currentSession();
  assert.deepEqual(P.pendingOf(s), ['hit']); answer = false; const closed = await P.requestClose(s); await settle();
  assert.equal(closed, false); assert.equal(asked.length, 1); assert.equal(asked[0].window.title, 'Close without rolling damage?'); assert.ok(prompt(html()));
  assert.equal(uses.use.length, 0); P.__panel.cancel();
});
test('the prompt is plain markup: real buttons, verbs first, no popover, the tag is text', async () => {
  fresh2(); await attackAndHit(battleMaster(3)); const h = html(); const sec = h.match(/<section class="agp-sec agp-mv[^"]*"[\s\S]*?<\/section>/)[0];
  assert.doesNotMatch(sec, /role="menu"|popover|agp-pop|role="dialog"|aria-modal/); assert.match(sec, /role="group" aria-labelledby="agp-mv-q"/);
  assert.match(sec, /<div class="agp-mv-answers">.*Use Trip Attack.*No maneuver<\/button><\/div>/, 'the answers are one row, No maneuver last');
  assert.ok([...sec.matchAll(/<button[^>]*>([^<]*)/g)].every(m => /^(Use |No maneuver)/.test(m[1].trim()))); assert.match(sec, /role="status" aria-live="polite"/);
  P.__panel.cancel();
});
test('the options window has the switch, and the source registers a client setting that defaults on', () => {
  const opt = readFileSync(new URL('../scripts/options.mjs', import.meta.url), 'utf8');
  assert.match(opt, /box\(SETTING\.MANEUVER_OFFER, get\(SETTING\.MANEUVER_OFFER\) !== false, 'Offer maneuvers on a hit'/);
  assert.match(readFileSync(new URL('../scripts/attack-panel.mjs', import.meta.url), 'utf8'), /register\(ID, SETTING\.MANEUVER_OFFER, \{[^}]*scope: 'client'[^}]*default: true\}/);
  assert.equal(C.SETTING.MANEUVER_OFFER, 'attackPanelManeuverOffer');
  assert.equal(JSON.parse(readFileSync(new URL('../module.json', import.meta.url), 'utf8')).version, MODULE_VERSION);
});

test('the highlight plays once: a re-render of the same open prompt is not "new" again; reduced motion turns it off; the styles use tokens only', async () => {
  fresh2(); await attackAndHit(battleMaster(3));
  assert.match(html(), /agp-mv is-new/); assert.doesNotMatch(html(), /agp-mv is-new/, 'second draw');
  const css = readFileSync(new URL('../styles/combat-rolls.css', import.meta.url), 'utf8');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\.agp-mv\.is-new \{animation:none;\}\}/);
  const block = css.slice(css.indexOf('/* 0.9.0 Maneuver prompt'));
  assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b|rgba?\(|\binfinite\b/, 'no raw colours and no looping animation');
  assert.match(block, /\.agp-mv-q \{[^}]*font-size:var\(--ag-text-lg\)/);
  P.__panel.cancel();
});
test('the focus fallback after a re-render never lands on the prompt\'s Don\'t ask again box (the prompt does not take focus)', () => {
  const src = readFileSync(new URL('../scripts/attack-panel.mjs', import.meta.url), 'utf8');
  // every focus-fallback selector that reaches for a form input (however the selector list is split) must skip the prompt's box
  const fallbacks = src.match(/form input[^,'`]*/g) ?? [];
  assert.ok(fallbacks.length >= 2, 'both focus fallbacks (post-render retry and restore) still exist');
  assert.ok(fallbacks.every(f => f.includes('form input:not([data-action="agp-mv-dontask"])')), 'each skips the Don\'t ask again box');
});

/* ================= 0.10.0: the standing Superiority Dice count ================= */
test('superiorityStatus: dice left of max and the die size; null for a non-Fighter, an NPC or no maneuvers', () => {
  const scale = faces => ({scale: {'battle-master': {'superiority-die': {die: `d${faces}`, faces}}}});
  assert.deepEqual(M.superiorityStatus(battleMaster(3, {system: scale(8)})), {left: 3, max: 4, die: 'd8', text: 'Superiority Dice 3 of 4 · d8'});
  assert.equal(M.superiorityStatus(battleMaster(0, {system: scale(10)})).text, 'Superiority Dice 0 of 4 · d10');
  assert.equal(M.superiorityStatus(battleMaster(2)).text, 'Superiority Dice 2 of 4', 'no scale value: the size is left out');
  assert.equal(M.superiorityStatus(battleMaster(2, {type: 'npc'})), null);
  assert.equal(M.superiorityStatus(mkActor([poolItem(2), trip()])), null, 'not a Fighter');
  assert.equal(M.superiorityStatus(mkActor([fighterClass])), null, 'a Fighter without maneuvers or dice');
  assert.equal(M.superiorityDie({system: {scale: {'battle-master': {'superiority-die': 'd12'}}}}), 'd12');
  for (const bad of [null, {}, {system: {scale: {'battle-master': {'superiority-die': {die: 'x'}}}}}]) assert.equal(M.superiorityDie(bad), '');
});
test('the attack panel shows the count before any roll, and after spending one', async () => {
  fresh2();
  const actor = battleMaster(3, {system: {scale: {'battle-master': {'superiority-die': {die: 'd8', faces: 8}}}}});
  store.set('attackPanelRollChoice', 'attack');
  const a = attackBy(actor); const ctl = await rollAttack(a);
  assert.match(html(), /<p class="agp-facts">[^]*Superiority Dice 3 of 4 · d8/);
  P.__panel.cancel(); await ctl.promise.catch(() => {});
  fresh2(); await rollAttack(attackBy(mkActor([fighterClass, {id: 'w', name: 'Sword', type: 'weapon', system: {}}])));
  assert.doesNotMatch(html(), /Superiority Dice/, 'a Fighter without maneuvers sees nothing');
  P.__panel.cancel();
});
